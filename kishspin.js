'use strict';

const { randomBytes, createHash } = require('node:crypto');
const page = require('./kishspin_page');

const base = '/admin/kishspin';
const api = 'https://activation-production-0604b333.up.railway.app/admin/kishspin/';
const digest = value => createHash('sha256').update(value).digest('hex');
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const isTime = value => Number.isSafeInteger(value) && value > 0 && value <= 253402300799;
const isDays = value => Number.isInteger(value) && value >= 1 && value <= 365;
const displayText = (value, max) => typeof value === 'string'
  ? value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) || null
  : null;

// Only mount after the existing /admin authentication middleware.
// The link is generated per installation. Only its fingerprint goes to the
// activation server configuration. The browser never gets the bearer token.
module.exports = function kishspin(app, pool, { adminNav, fetchImpl = globalThis.fetch }) {
  let ready;
  async function link() {
    await pool.query(`CREATE TABLE IF NOT EXISTS kishspin_link (
      singleton boolean PRIMARY KEY CHECK (singleton), token text NOT NULL
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS kishspin_labels (
      id text PRIMARY KEY, label text NOT NULL DEFAULT '', hint text NOT NULL DEFAULT ''
    )`);
    await pool.query('INSERT INTO kishspin_link (singleton, token) VALUES (true, $1) ON CONFLICT DO NOTHING',
      [randomBytes(32).toString('hex')]);
    const { rows } = await pool.query('SELECT token FROM kishspin_link WHERE singleton = true');
    if (rows.length !== 1 || !isDigest(rows[0].token)) throw Error('Missing connection');
    return rows[0].token;
  }
  const token = () => ready || (ready = link().catch(err => { ready = undefined; throw err; }));

  async function remote(method, endpoint, payload) {
    const bearer = await token();
    const options = {
      method, redirect: 'error', signal: AbortSignal.timeout(9000),
      headers: { Authorization: 'Bearer ' + bearer, Accept: 'application/json' }
    };
    if (payload !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(payload);
    }
    const result = await fetchImpl(api + endpoint, options);
    if (!result.ok) throw Error('Service unavailable');
    return result.json();
  }

  app.use(base, (req, res, next) => {
    res.locals.kishNonce = randomBytes(18).toString('base64');
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${res.locals.kishNonce}'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`
    });
    next();
  });
  app.get(base, (_req, res) => res.type('html').send(page(adminNav, res.locals.kishNonce)));

  app.get(base + '/link', async (_req, res) => {
    try { res.type('text').send(digest(await token())); }
    catch { res.status(503).type('text').send('Подключение недоступно'); }
  });

  function protect(req, res, next) {
    if (req.get('X-Kishspin') !== '1' ||
        (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site') !== 'same-origin')) {
      return res.status(403).json({ error: 'Откройте вкладку КишСпин в админке.' });
    }
    if (req.method === 'POST') {
      if (req.get('Origin') !== req.protocol + '://' + req.get('Host') || !req.is('application/json')) {
        return res.status(403).json({ error: 'Запрос отклонён.' });
      }
    }
    next();
  }

  app.get(base + '/data', protect, async (_req, res) => {
    try {
      const { now, codes } = await remote('GET', 'list');
      if (!isTime(now) || !Array.isArray(codes)) throw Error('Bad list');
      const { rows } = await pool.query('SELECT id, label, hint FROM kishspin_labels');
      const info = new Map(rows.map(r => [r.id, r]));
      const data = codes.map(({ id, created, start, device, hint, batchNumber, days = 1, model, android_version }) => {
        if (!isDigest(id) || !isTime(created) || !isDays(days) || !(start === null && device === null ||
            isTime(start) && isDigest(device))) throw Error('Bad record');
        const notes = info.get(id);
        const suffix = notes?.hint || hint;
        return {
          id, created, start, days, device: device && device.slice(0, 12),
          model: device ? displayText(model, 90) : null,
          android_version: device ? displayText(android_version, 25) : null,
          hint: typeof suffix === 'string' && /^[A-Z2-9]{4}$/.test(suffix) ? suffix : '',
          label: notes?.label || '',
          batchNumber: Number.isInteger(batchNumber) && batchNumber >= 1 && batchNumber <= 10 ? batchNumber : null
        };
      });
      res.json({ now, codes: data });
    } catch {
      res.status(502).json({ error: 'Не удалось загрузить статусы КишСпина. Обновите список чуть позже.' });
    }
  });

  app.post(base + '/label', protect, async (req, res) => {
    const { id, label } = req.body || {};
    if (!isDigest(id) || typeof label !== 'string' || label.length > 64 || /[\x00-\x1f\x7f]/.test(label)) {
      return res.status(400).json({ error: 'Проверьте ключ и подпись. Максимум 64 символа.' });
    }
    try {
      await token();
      await pool.query(`INSERT INTO kishspin_labels (id, label) VALUES ($1, $2)
        ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label`, [id, label.trim()]);
      res.json({ ok: true });
    } catch {
      res.status(503).json({ error: 'Не удалось сохранить подпись.' });
    }
  });

  app.post(base + '/issue', protect, async (req, res) => {
    // Tabs opened before the duration picker was introduced still send {}.
    const body = req.body;
    const days = body && Object.hasOwn(body, 'days') ? body.days : 1;
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => key !== 'days') || !isDays(days)) {
      return res.status(400).json({ error: 'Укажите целое число суток от 1 до 365.' });
    }
    try {
      const { code, valid_hours, redeem_before } = await remote('POST', 'issue', { days });
      if (typeof code !== 'string' || !/^[A-Z2-9]{11}$/.test(code) || valid_hours !== days * 24 ||
          !isTime(redeem_before)) throw Error('Bad issue response');
      // Issuance is final. A missing display hint must never prompt a retry.
      try {
        await pool.query(`INSERT INTO kishspin_labels (id, hint) VALUES ($1, $2)
          ON CONFLICT (id) DO UPDATE SET hint = EXCLUDED.hint`, [digest(code), code.slice(-4)]);
      } catch { console.warn('Could not save KishSpin display hint'); }
      res.json({ code, valid_hours, redeem_before });
    } catch {
      res.status(502).json({ error: 'Нет подтверждения выдачи. Проверьте список перед повторной попыткой.' });
    }
  });
};
