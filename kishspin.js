'use strict';

const { randomBytes, createHash } = require('node:crypto');
const page = require('./kishspin_page');

const base = '/admin/kishspin';
const api = 'https://activation-production-0604b333.up.railway.app/admin/kishspin/';
const digest = value => createHash('sha256').update(value).digest('hex');
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const isTime = value => Number.isSafeInteger(value) && value > 0 && value <= 253402300799;
const isDays = value => Number.isInteger(value) && value >= 1 && value <= 365;
const isRevision = value => Number.isSafeInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER - 2;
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
    if (!result.ok) throw Object.assign(Error('Service unavailable'), { upstream: result.status });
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
      const data = codes.map(({ id, created, start, device, hint, batchNumber, days = 1, model, android_version,
        version, blocked, period_start }) => {
        if (!isDigest(id) || !isTime(created) || !isDays(days) || !(start === null && device === null ||
            isTime(start) && isDigest(device))) throw Error('Bad record');
        // During a rolling upgrade the old service remains readable, with edits disabled.
        const managed = version !== undefined || blocked !== undefined || period_start !== undefined;
        if (managed && (!isRevision(version) || typeof blocked !== 'boolean' ||
          version % 2 !== Number(start !== null) ||
          (start === null ? period_start !== null : !isTime(period_start) || period_start < start || period_start > now))) {
          throw Error('Invalid subscription');
        }
        const notes = info.get(id);
        const suffix = notes?.hint || hint;
        return {
          id, created, start, days, device: device && device.slice(0, 12),
          ...(managed && { version, blocked, period_start }),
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

  app.post(base + '/device', protect, async (req, res) => {
    const { id } = req.body || {};
    if (!isDigest(id) || Object.keys(req.body).length !== 1) return res.status(400).json({ error: 'Проверьте ключ.' });
    try {
      const { codes } = await remote('GET', 'list');
      const row = codes.find(item => item.id === id);
      if (!isDigest(row?.device) || !isTime(row?.start)) return res.status(404).json({ error: 'Нет привязки к устройству.' });
      // Only this protected detail action returns the full pseudonymous ID.
      res.json({ id, device: row.device });
    } catch {
      res.status(502).json({ error: 'Не удалось получить ID устройства.' });
    }
  });

  app.post(base + '/change', protect, async (req, res) => {
    const { id, version, action, delta } = req.body || {};
    if (!isDigest(id) || !isRevision(version) || !['block', 'unblock', 'days'].includes(action) ||
        !Number.isInteger(delta) || Object.keys(req.body).length !== 4 ||
        (action === 'days' ? !isDays(Math.abs(delta)) : delta !== 0)) {
      return res.status(400).json({ error: 'Проверьте ключ, действие и количество дней.' });
    }
    try {
      const saved = await remote('POST', 'change', { id, version, action, delta });
      if (saved?.ok !== true || saved.id !== id || saved.version !== version + 2) throw Error('Missing confirmation');
      res.json({ ok: true, id, version: saved.version });
    } catch (e) {
      const errors = {
        404: 'Ключ не найден или управление пока недоступно. Обновите список.',
        409: 'Ключ уже изменился. Обновите список и проверьте новый срок.',
        410: 'Срок активации прошёл. Для этого телефона нужен новый ключ.',
        422: 'Срок должен оставаться положительным и не превышать 365 суток. Для остановки доступа заблокируйте ключ.',
        429: 'Слишком много действий. Повторите через минуту.'
      };
      if (Object.hasOwn(errors, e?.upstream)) return res.status(e.upstream).json({ error: errors[e.upstream] });
      // Do not retry financial operations on timeouts or ambiguous upstream errors.
      res.status(502).json({ error: 'Нет подтверждения. Сначала обновите список и проверьте срок и статус ключа.' });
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
