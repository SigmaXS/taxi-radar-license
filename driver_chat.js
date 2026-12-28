'use strict';

const { randomBytes } = require('node:crypto');
const page = require('./driver_chat_page');
const base = '/admin/chat';
// A reserved author outside the Android ID alphabet. No driver device is impersonated.
const webAdmin = '@web-admin';
const cursor = value => Number.isSafeInteger(+value) && +value > 0 ? +value : 0;

// The delivery job is part of the message row, so an app retry, service restart
// or Telegram outage cannot detach an alert from its message. No chat text,
// nicknames, device identifiers or credentials go into Telegram or the logs.
function telegramAlerts(pool, env, fetchImpl) {
  const token = env.TELEGRAM_BOT_TOKEN;
  const admin = env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !admin) return null;
  let timer;
  let busy = false;
  let notBefore = 0;
  function wake(seconds = 0) {
    if (busy) return;
    clearTimeout(timer);
    timer = setTimeout(drain, Math.max(seconds * 1000, notBefore - Date.now()));
    timer.unref();
  }
  async function drain() {
    if (busy) return;
    busy = true;
    let next = 30;
    try {
      // Timed lease allows a replacement process to resume interrupted deliveries.
      const job = (await pool.query(`WITH candidate AS (
        SELECT id FROM chat_messages WHERE alert_due IS NOT NULL AND NOT deleted AND alert_due <= NOW()
        ORDER BY alert_due, id LIMIT 1 FOR UPDATE SKIP LOCKED
      ) UPDATE chat_messages m SET alert_due = NOW() + interval '90 seconds',
            alert_attempts = alert_attempts + 1
          FROM candidate c WHERE m.id = c.id RETURNING m.id, m.alert_attempts`)).rows[0];
      if (!job) return;
      next = 1.1; // Pace messages for a single Telegram chat.
      let ok = false;
      let wait = Math.min(3600, 15 * 2 ** Math.min(job.alert_attempts - 1, 8));
      try {
        const response = await fetchImpl('https://api.telegram.org/bot' + token + '/sendMessage', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          redirect: 'error', signal: AbortSignal.timeout(7500),
          body: JSON.stringify({
            chat_id: admin, disable_web_page_preview: true,
            text: 'Новое сообщение в чате водителей Taxi Radar\nhttps://taxi-radar-license-production.up.railway.app/admin/chat'
          })
        });
        const result = await response.json();
        ok = response.ok && result.ok === true;
        if (response.status === 429) {
          next = Math.max(10, Math.min(3600, Number(result.parameters?.retry_after) || 30));
          wait = next;
        }
      } catch { /* retry on a transient network error */ }
      notBefore = Date.now() + next * 1000;
      if (ok) {
        await pool.query('UPDATE chat_messages SET alert_due = NULL WHERE id=$1', [job.id]);
      } else {
        await pool.query(`UPDATE chat_messages SET alert_due=NOW() + $2::real * interval '1 second'
          WHERE id=$1 AND NOT deleted`, [job.id, wait]);
      }
    } catch {
      console.warn('Chat alert queue unavailable');
    } finally {
      busy = false;
      wake(next);
    }
  }
  return wake;
}

module.exports = function driverChat(app, pool, {
  ready, select, chatDto, env = process.env, fetchImpl = globalThis.fetch
}) {
  const wake = telegramAlerts(pool, env, fetchImpl);
  if (wake) ready.then(ok => { if (ok) wake(); });

  async function list(params, device) {
    const before = cursor(params.before);
    const after = before ? 0 : cursor(params.after);
    const limit = after ? 100 : 50;
    const where = before ? 'AND m.id < $1' : after ? 'AND m.id > $1' : '';
    const rows = (await pool.query(
      `${select} WHERE NOT m.deleted ${where} ORDER BY m.id ${after ? 'ASC' : 'DESC'} LIMIT ${limit + 1}`,
      before || after ? [before || after] : []
    )).rows;
    // In both directions the client displays oldest first.
    const batch = rows.slice(0, limit);
    if (!after) batch.reverse();
    return { after, has_more: rows.length > limit, messages: batch.map(m => chatDto(m, device)) };
  }

  async function send(device, nickname, text, replyTo) {
    if (!await ready) throw Error('Chat tables unavailable');
    const row = (await pool.query(`INSERT INTO chat_messages(device_id, nickname, text, reply_to, alert_due)
      VALUES ($1,$2,$3,$4,CASE WHEN $5 THEN NOW() END) RETURNING id`,
    [device, nickname, text, replyTo, !!wake])).rows[0];
    wake?.();
    return +row.id;
  }

  // All routes live behind server.js requireAdmin, including the notification worker.
  app.get(base, (req, res) => {
    const nonce = randomBytes(18).toString('base64');
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`
    });
    res.type('html').send(page(nonce, !!wake));
  });
  app.get(base + '/notifications.js', (req, res) => {
    res.set('Cache-Control', 'private, no-store').type('application/javascript').send(
      "self.onnotificationclick=e=>{e.notification.close();e.waitUntil(clients.openWindow('/admin/chat'));};"
    );
  });
  app.get(base + '/history', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const { messages, has_more, after } = await list(req.query, webAdmin);
      // Keep the visible end of the chat up to date even when nobody has
      // sent a new message. Redacted messages are represented by id only.
      const changed = after ? (await pool.query(
        `${select}
          WHERE m.id BETWEEN $1::bigint - 299 AND $1 AND
          (m.deleted OR m.edited_at IS NOT NULL OR r.deleted OR r.edited_at IS NOT NULL)`,
        [after])).rows.map(m => m.deleted ? { id: Number(m.id), deleted: true } : chatDto(m, webAdmin)) : [];
      res.json({ ok: true, messages, has_more, changed });
    } catch {
      res.status(503).json({ ok: false, message: 'Чат временно недоступен' });
    }
  });
  app.post(base + '/send', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!req.is('application/json') || req.get('X-Chat') !== '1' ||
        req.get('Origin') !== 'https://' + req.get('Host')) {
      return res.status(403).json({ ok: false, message: 'Откройте чат из админки' });
    }
    const text = typeof req.body?.text === 'string' && req.body.text.trim();
    if (!text || text.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) {
      return res.status(400).json({ ok: false, message: 'Напишите от 1 до 500 символов' });
    }
    try {
      // Messages posted from the admin panel appear in the public chat but do
      // not generate a Telegram alert back to that same administrator.
      const posted = await pool.query(`WITH author AS (
        INSERT INTO chat_users(device_id,nickname,is_admin) VALUES ($1,'Taxi Radar',true)
        ON CONFLICT (device_id) DO UPDATE SET is_admin=true RETURNING device_id,nickname
      ) INSERT INTO chat_messages(device_id,nickname,text)
        SELECT device_id,nickname,$2 FROM author RETURNING id`, [webAdmin, text]);
      res.json({ ok: true, id: +posted.rows[0].id });
    } catch {
      res.status(503).json({ ok: false, message: 'Не удалось отправить сообщение' });
    }
  });
  return { list, send };
};
