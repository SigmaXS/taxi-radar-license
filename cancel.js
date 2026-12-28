// «Отмена» — отдельный продукт внутри Taxi Radar: свой пробный период,
// свои ключи и своя подписка. Радар и отмена не мешают друг другу.
//
// Таблицы: app_keys.product ('radar' | 'cancel'), devices.cancel_key,
// devices.cancel_expires, devices.cancel_trial_at, devices.cancel_banned.

const guard = require('./guard');
const signing = require('./signing');

const TRIAL_HOURS = 24;

module.exports = function registerCancel(app, pool, { isValidDeviceId, escapeHtml, generateCode, adminNav }) {
  pool.query(`
    ALTER TABLE app_keys ADD COLUMN IF NOT EXISTS product VARCHAR(20) NOT NULL DEFAULT 'radar';
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_key VARCHAR(50);
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_expires TIMESTAMP;
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_trial_at TIMESTAMP;
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_banned BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_active_at TIMESTAMP;
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_runs INT NOT NULL DEFAULT 0;
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_seen_at TIMESTAMP;
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_country VARCHAR(4);
    ALTER TABLE devices ADD COLUMN IF NOT EXISTS cancel_app VARCHAR(12);
    CREATE TABLE IF NOT EXISTS cancel_pause (id INT PRIMARY KEY DEFAULT 1, paused_at TIMESTAMP, CHECK (id = 1));
    CREATE TABLE IF NOT EXISTS cancel_installs (device_id VARCHAR(100) PRIMARY KEY, device_info VARCHAR(150),
      country VARCHAR(4), app VARCHAR(12), first_seen TIMESTAMP DEFAULT NOW(), last_seen TIMESTAMP DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS cancel_pause_log (id SERIAL PRIMARY KEY, paused_at TIMESTAMP, resumed_at TIMESTAMP, devices INT);
  `).catch(err => console.error('cancel schema error:', err));
  // Отдельно: таблицу referrals создаёт server.js.
  pool.query('ALTER TABLE referrals ADD COLUMN IF NOT EXISTS cancel_purchase_rewarded BOOLEAN NOT NULL DEFAULT false')
    .catch(err => console.error('cancel referral schema error:', err.message));

  // Пауза «Отмены» для всех: пока стоит — «Отмена» выключена и дни не идут; при снятии каждому, у кого подписка
  // была активна на момент паузы, срок продлевается на всё время паузы.
  let pauseCache = { at: 0, pausedAt: null };
  async function pausedAt() {
    if (Date.now() - pauseCache.at < 15000) return pauseCache.pausedAt;
    try {
      const r = await pool.query('SELECT paused_at FROM cancel_pause WHERE id = 1');
      pauseCache = { at: Date.now(), pausedAt: r.rows[0] && r.rows[0].paused_at ? new Date(r.rows[0].paused_at) : null };
    } catch (_) { /* таблицы ещё нет — паузы нет */ }
    return pauseCache.pausedAt;
  }
  const PAUSE_MSG = '«Отмена» на паузе: Яндекс что-то поменял, чиним. Дни подписки не идут — после паузы вернём все дни.';

  const nowIso = d => (d ? new Date(d).toISOString() : null);

  // Страна телефона (по SIM) и приложение: «cancel» — отдельное «Отмена Pro», «radar» — Taxi Radar.
  const countryOf = b => (b && typeof b.country === 'string' && /^[a-z]{2}$/i.test(b.country)) ? b.country.toUpperCase() : null;
  const appOf = b => (b && (b.app === 'cancel' || b.app === 'radar')) ? b.app : null;
  const FLAGS = { MD: '🇲🇩', KZ: '🇰🇿', RU: '🇷🇺', AM: '🇦🇲', UA: '🇺🇦', RO: '🇷🇴', BY: '🇧🇾', UZ: '🇺🇿', KG: '🇰🇬', GE: '🇬🇪', AZ: '🇦🇿' };
  const flag = c => (c ? (FLAGS[c] || '🌐') + ' ' + c : '');

  // Ответ «Отмены» с подписью (см. signing.js): приложение 2.5+ верит active:true только с ней.
  function reply(req, res, deviceId, body) {
    const out = { ...body };
    if (out.active === undefined) out.active = false;
    res.json(signing.signed(req, 'cancel', deviceId, out.active === true, out.expires || '', out));
  }

  async function readStatus(deviceId) {
    const r = await pool.query(
      'SELECT cancel_key, cancel_expires, cancel_trial_at, cancel_banned FROM devices WHERE device_id = $1',
      [deviceId]
    );
    const d = r.rows[0];
    const now = new Date();
    const banned = !!(d && d.cancel_banned);
    const paused = await pausedAt();
    if (paused && !banned) {
      return { banned: false, active: false, paused: true, paused_at: nowIso(paused), message: PAUSE_MSG,
        expires: d ? nowIso(d.cancel_expires) : null, hours_left: 0, trial_available: false, trial_started: !!(d && d.cancel_trial_at) };
    }
    const active = !banned && !!(d && d.cancel_expires && new Date(d.cancel_expires) > now);
    return {
      banned,
      active,
      expires: d ? nowIso(d.cancel_expires) : null,
      hours_left: active ? Math.max(0, Math.round((new Date(d.cancel_expires) - now) / 3600000)) : 0,
      // Бесплатного дня «Отмены» больше нет (с 01.12.2026) — пробный период только у радара.
      trial_available: false,
      trial_started: !!(d && d.cancel_trial_at)
    };
  }

  // Статус подписки «Отмена» для устройства.
  app.post('/api/cancel/status', guard.limitIp('cstatus', 600, 3600 * 1000), async (req, res) => {
    const deviceId = req.body && req.body.device_id;
    if (!isValidDeviceId(deviceId)) return res.status(400).json({ ok: false, message: 'Нет ID' });
    try {
      // Приложение раз в минуту шлёт running:true, пока скрипт «Отмена» включён: так видно, кто работает сейчас.
      // Любое обращение приложения «Отмены» — «на связи». Приложения 2.5.x, пока скрипт включён, спрашивают сервер раз в минуту
      // и без нашей новой отметки, так что видны и те, кто ещё не обновился.
      pool.query('UPDATE devices SET cancel_seen_at = NOW(), cancel_country = COALESCE($2, cancel_country), cancel_app = COALESCE($3, cancel_app) WHERE device_id = $1',
        [deviceId, countryOf(req.body), appOf(req.body)]).catch(() => {});
      // Телефон без ключа в devices нет — запоминаем отдельно, чтобы в админке найти его по ID и выдать дни.
      const info = typeof req.body.device_info === 'string' ? req.body.device_info.slice(0, 150) : null;
      pool.query(
        `INSERT INTO cancel_installs (device_id, device_info, country, app) VALUES ($1, $2, $3, $4)
         ON CONFLICT (device_id) DO UPDATE SET last_seen = NOW(), device_info = COALESCE($2, cancel_installs.device_info),
           country = COALESCE($3, cancel_installs.country), app = COALESCE($4, cancel_installs.app)`,
        [deviceId, info, countryOf(req.body), appOf(req.body)]).catch(() => {});
      let ping;
      if (req.body.running === true) {
        // runs — сколько раз скрипт сработал на этом телефоне (только растёт).
        const runs = Math.max(0, Math.min(10000000, parseInt(req.body.runs, 10) || 0));
        try {
          const u = await pool.query('UPDATE devices SET cancel_active_at = NOW(), cancel_runs = GREATEST(cancel_runs, $2::int) WHERE device_id = $1 AND cancel_banned = FALSE', [deviceId, runs]);
          ping = u.rowCount; // 1 — записано; 0 — такого устройства нет в базе
        } catch (e) { console.error('cancel ping error:', e.message); ping = -1; }
      }
      reply(req, res, deviceId, { ok: true, ...(await readStatus(deviceId)), ...(ping !== undefined ? { ping } : {}) });
    } catch (err) {
      console.error('cancel status error:', err);
      res.status(500).json({ ok: false, message: 'Ошибка базы данных' });
    }
  });

  // Пробный день: ровно один раз на устройство, отсчёт с первого включения.
  app.post('/api/cancel/trial', guard.limitIp('ctrial', 60, 3600 * 1000), async (req, res) => {
    const deviceId = req.body && req.body.device_id;
    if (!isValidDeviceId(deviceId)) return res.status(400).json({ ok: false, message: 'Нет ID' });
    try {
      const cur = await readStatus(deviceId);
      if (cur.paused) return reply(req, res, deviceId, { ok: false, active: false, paused: true, message: PAUSE_MSG });
      if (cur.banned) return reply(req, res, deviceId, { ok: false, active: false, banned: true, message: 'Устройство заблокировано' });
      if (cur.active) return reply(req, res, deviceId, { ok: true, active: true, already: true, expires: cur.expires, hours_left: cur.hours_left });
      if (!cur.trial_available) return reply(req, res, deviceId, { ok: false, active: false, message: 'Бесплатного дня у «Отмены» нет — активируйте ключ' });
      if (guard.tooMany('ctrialnew:' + guard.clientIp(req), parseInt(process.env.TRIAL_PER_IP_DAY || '30', 10), 24 * 3600 * 1000)) {
        return reply(req, res, deviceId, { ok: false, active: false, message: 'С этого подключения уже много новых устройств. Напишите нам.' });
      }

      const expires = new Date(Date.now() + TRIAL_HOURS * 3600 * 1000);
      await pool.query(
        `INSERT INTO devices (device_id, cancel_expires, cancel_trial_at, last_seen, status, type, cancel_country, cancel_app)
         VALUES ($1, $2, NOW(), NOW(), 'active', 'Отмена · тест', $3, $4)
         ON CONFLICT (device_id) DO UPDATE
         SET cancel_expires = $2, cancel_trial_at = NOW(), last_seen = NOW(),
             cancel_country = COALESCE($3, devices.cancel_country), cancel_app = COALESCE($4, devices.cancel_app)`,
        [deviceId, expires, countryOf(req.body), appOf(req.body)]
      );
      reply(req, res, deviceId, { ok: true, active: true, expires: expires.toISOString(), hours_left: TRIAL_HOURS });
    } catch (err) {
      console.error('cancel trial error:', err);
      res.status(500).json({ ok: false, message: 'Ошибка базы данных' });
    }
  });

  // Активация ключа «Отмена». Ключ удаляется, срок добавляется к текущему.
  app.post('/api/cancel/activate', guard.limitIp('cactivate', 60, 3600 * 1000), async (req, res) => {
    const deviceId = req.body && req.body.device_id;
    const rawKey = req.body && req.body.key;
    if (!isValidDeviceId(deviceId) || typeof rawKey !== 'string' || !rawKey.trim()) {
      return res.status(400).json({ ok: false, message: 'Введите ключ' });
    }
    const key = rawKey.trim().toUpperCase();
    try {
      if ((await readStatus(deviceId)).banned) {
        return reply(req, res, deviceId, { ok: false, active: false, banned: true, message: 'Устройство заблокировано' });
      }
      // Перебор ключей: 10 неверных на устройство и 60 на IP в час.
      if (guard.isBlocked('cbadkey:' + deviceId, 10, 3600 * 1000) || guard.isBlocked('cbadkeyip:' + guard.clientIp(req), 60, 3600 * 1000)) {
        return reply(req, res, deviceId, { ok: false, active: false, message: 'Слишком много неверных ключей. Подождите час.' });
      }
      const del = await pool.query(
        "DELETE FROM app_keys WHERE key_code = $1 AND product = 'cancel' RETURNING *",
        [key]
      );
      if (!del.rows.length) {
        guard.record('cbadkey:' + deviceId, 3600 * 1000);
        guard.record('cbadkeyip:' + guard.clientIp(req), 3600 * 1000);
        return reply(req, res, deviceId, { ok: false, active: false, message: 'Ключ неверный или уже активирован' });
      }
      const k = del.rows[0];
      const hours = Math.round(Number(k.duration_hours) || 0);
      if (!(hours > 0)) return reply(req, res, deviceId, { ok: false, active: false, message: 'У ключа нет срока' });

      const status = await readStatus(deviceId);
      const from = status.active && status.expires ? new Date(status.expires) : new Date();
      const expires = new Date(from.getTime() + hours * 3600 * 1000);

      await pool.query(
        `INSERT INTO devices (device_id, cancel_key, cancel_expires, last_seen, status, type)
         VALUES ($1, $2, $3, NOW(), 'active', $4)
         ON CONFLICT (device_id) DO UPDATE
         SET cancel_key = $2, cancel_expires = $3, last_seen = NOW()`,
        [deviceId, key, expires, k.type || 'Отмена']
      );
      // Друг купил «Отмену» (ключ от суток) — пригласившему +N дней «Отмены», один раз за друга.
      if (hours >= 24) await rewardCancelReferrer(pool, deviceId).catch(e => console.error('cancel referral error:', e.message));
      reply(req, res, deviceId, { ok: true, active: true, expires: expires.toISOString(), hours_left: Math.round(hours), type: k.type || '' });
    } catch (err) {
      console.error('cancel activate error:', err);
      res.status(500).json({ ok: false, message: 'Ошибка базы данных' });
    }
  });

  // ---- админка ----

  const back = msg => '/admin/cancel' + (msg ? '?msg=' + encodeURIComponent(msg) : '');
  const dateLabel = () => new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Chisinau', day: '2-digit', month: '2-digit' });
  const btn = (bg, extra = '') => `style="background:${bg};color:#fff;border:none;padding:5px 9px;border-radius:4px;cursor:pointer;font-weight:bold;${extra}"`;
  const fmt = d => (d ? new Date(d).toLocaleString('ru-RU', { timeZone: 'Europe/Chisinau', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');

  app.get('/admin/cancel', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const country = String(req.query.country || '').toUpperCase().replace(/[^A-Z?]/g, '').slice(0, 2);
      const keys = (await pool.query(
        "SELECT * FROM app_keys WHERE product = 'cancel' ORDER BY created DESC NULLS LAST LIMIT 200"
      )).rows;
      const all = (await pool.query(
        `SELECT device_id, device_info, cancel_key, cancel_expires, cancel_trial_at, cancel_banned, cancel_active_at, cancel_runs, cancel_seen_at,
                cancel_country, cancel_app
         FROM devices WHERE cancel_expires IS NOT NULL OR cancel_trial_at IS NOT NULL OR cancel_banned
         ORDER BY cancel_expires DESC NULLS LAST`
      )).rows;

      const now = new Date();
      const pausedNow = await pausedAt();
      const pauseLog = (await pool.query('SELECT * FROM cancel_pause_log ORDER BY id DESC LIMIT 5').catch(() => ({ rows: [] }))).rows;
      const pausedSubs = pausedNow ? all.filter(s => !s.cancel_banned && s.cancel_expires && new Date(s.cancel_expires) > pausedNow).length : 0;
      const isActive = s => !s.cancel_banned && s.cancel_expires && new Date(s.cancel_expires) > now;
      const activeN = all.filter(isActive).length;
      const bannedN = all.filter(s => s.cancel_banned).length;
      const trialN = all.filter(s => s.cancel_trial_at).length;
      const expiredN = all.length - activeN - bannedN;
      // «Работает сейчас»: пинг не старше 3 минут (приложение шлёт раз в минуту, пока скрипт включён).
      const runningNow = s => !s.cancel_banned && s.cancel_active_at && now - new Date(s.cancel_active_at) < 3 * 60000;
      const onlineNow = s => !s.cancel_banned && s.cancel_seen_at && now - new Date(s.cancel_seen_at) < 3 * 60000;
      const runningN = all.filter(s => runningNow(s) || onlineNow(s)).length;
      const dayAgo = all.filter(s => s.cancel_active_at && now - new Date(s.cancel_active_at) < 24 * 3600000).length;

      // По странам: сколько устройств и сколько активных подписок
      const byCountry = {};
      for (const s of all) {
        const c = s.cancel_country || '?';
        byCountry[c] = byCountry[c] || { n: 0, active: 0, pro: 0 };
        byCountry[c].n++; if (isActive(s)) byCountry[c].active++; if (s.cancel_app === 'cancel') byCountry[c].pro++;
      }
      const countryChips = Object.entries(byCountry).sort((a, b) => b[1].n - a[1].n).map(([c, v]) =>
        `<a href="/admin/cancel?country=${encodeURIComponent(c)}" style="display:inline-block;margin:4px;padding:8px 12px;border-radius:20px;text-decoration:none;border:1px solid #bee3f8;${country === c ? 'background:#2b6cb0;color:#fff;' : 'background:#ebf8ff;color:#2b6cb0;'}">
          ${c === '?' ? '❔ не известно' : flag(c)} · <b>${v.n}</b> · ✅ ${v.active}${v.pro ? ` · «Отмена Pro» ${v.pro}` : ''}</a>`).join('');

      let subs = country ? all.filter(s => (s.cancel_country || '?') === country) : all;
      if (q) {
        const ql = q.toLowerCase();
        subs = subs.filter(s => [s.device_id, s.device_info, s.cancel_key].some(v => String(v || '').toLowerCase().includes(ql)));
      }
      subs = subs.slice(0, 500);

      // Установили «Отмену», но подписки ещё не было — их нет в списке выше.
      const known = new Set(all.map(s => s.device_id));
      let fresh = (await pool.query('SELECT * FROM cancel_installs ORDER BY last_seen DESC LIMIT 1000').catch(() => ({ rows: [] }))).rows
        .filter(s => !known.has(s.device_id));
      if (q) {
        const ql = q.toLowerCase();
        fresh = fresh.filter(s => [s.device_id, s.device_info].some(v => String(v || '').toLowerCase().includes(ql)));
      }
      const freshN = fresh.length;
      fresh = fresh.slice(0, q ? 50 : 20);
      const grantForm = (id, compact) => `
        <form method="POST" action="/admin/cancel/grant" style="display:flex;gap:6px;align-items:center;margin:0;flex-wrap:wrap;">
          ${id ? `<input type="hidden" name="device_id" value="${escapeHtml(id)}">`
               : '<input name="device_id" placeholder="ID устройства (из «Отмены Pro»)" required style="flex:1;min-width:220px;padding:10px;font-size:15px;border:2px solid #9ae6b4;border-radius:8px;">'}
          <input type="number" name="days" min="1" max="3650" placeholder="дней" required style="width:${compact ? 60 : 80}px;padding:${compact ? 5 : 10}px;">
          <button ${btn('#38a169', compact ? '' : 'padding:10px 16px;font-size:15px;')}>+ Выдать</button>
        </form>`;
      const freshRows = fresh.map(s => `
        <tr><td>📲 Без подписки</td><td>${escapeHtml(s.device_info || '—')}<br><span style="font-size:12px;color:#718096;">${escapeHtml(s.device_id)}</span></td>
            <td>${s.country ? escapeHtml(flag(s.country.toUpperCase()) || s.country) : '—'}${s.app === 'cancel' ? '<br>«Отмена Pro»' : ''}</td>
            <td>был ${fmt(s.last_seen)}</td><td>${grantForm(s.device_id, true)}</td></tr>`).join('');

      const freeKeys = keys.map(k => `
        <div style="background:#f7fafc;padding:8px 12px;margin:5px 0;border-radius:6px;display:flex;justify-content:space-between;align-items:center;border:1px solid #e2e8f0;">
          <div><strong style="color:#2b6cb0;">${escapeHtml(k.key_code)}</strong> <span style="font-size:12px;color:#718096;">(${escapeHtml(k.type || '')}, создан ${fmt(k.created)})</span></div>
          <form method="POST" action="/admin/cancel/delete" style="margin:0;">
            <input type="hidden" name="key_code" value="${escapeHtml(k.key_code)}">
            <button ${btn('#e53e3e', 'padding:4px 8px;font-weight:normal;')}>Удалить</button>
          </form>
        </div>`).join('');

      const rows = subs.map(s => {
        const act = isActive(s);
        const status = s.cancel_banned
          ? '<b style="color:#e53e3e;">🚫 В БАНЕ</b>'
          : act ? '<b style="color:#2f855a;">✅ Активна</b>' : '<span style="color:#718096;">⏳ Истекла</span>';
        const lastAny = [s.cancel_active_at, s.cancel_seen_at].filter(Boolean).map(x => new Date(x)).sort((a, b) => b - a)[0];
        const live = runningNow(s)
          ? '<br><b style="color:#2f855a;">🟢 скрипт работает</b>'
          : onlineNow(s)
            ? '<br><b style="color:#2f855a;">🟢 онлайн</b>'
            : (lastAny ? `<br><span style="font-size:12px;color:#718096;">был ${fmt(lastAny)}</span>` : '');
        const runsHtml = s.cancel_runs > 0 ? `<br><span style="font-size:12px;color:#4a5568;">сработала ${s.cancel_runs} раз</span>` : '';
        const left = act ? `<br><span style="font-size:12px;font-weight:bold;color:#b7791f;">осталось ${Math.max(0, Math.floor((new Date(s.cancel_expires) - now) / 86400000))} дн.</span>` : '';
        return `<tr style="${act ? 'background:#fffff0;' : ''}">
          <td style="white-space:nowrap;">${status}${live}${runsHtml}</td>
          <td><div style="font-weight:bold;">${escapeHtml(s.cancel_key || '—')}</div><div style="font-size:12px;color:#718096;">${s.cancel_trial_at ? 'тест ' + fmt(s.cancel_trial_at) : ''}</div></td>
          <td><div style="font-weight:600;">${s.device_info ? escapeHtml(s.device_info) : '<span style="color:#a0aec0;">—</span>'}</div>
            <div style="font-size:12px;color:#4a5568;">${flag(s.cancel_country)}${s.cancel_app === 'cancel' ? ' · <b style="color:#c05621;">Отмена Pro</b>' : s.cancel_app === 'radar' ? ' · Taxi Radar' : ''}</div>
            <code style="background:#feebc8;color:#c05621;padding:2px 6px;border-radius:4px;font-size:12px;">${escapeHtml(s.device_id)}</code></td>
          <td>${fmt(s.cancel_expires)}${left}</td>
          <td style="white-space:nowrap;">
            <form method="POST" action="/admin/cancel/action" style="display:inline;">
              <input type="hidden" name="device_id" value="${escapeHtml(s.device_id)}">
              <input type="number" name="days" min="1" max="3650" placeholder="дней" style="width:62px;padding:4px;">
              <button name="action" value="add_days" ${btn('#38a169')}>+ Добавить</button>
              <button name="action" value="sub_days" onclick="return confirm('Убрать указанное число дней?')" ${btn('#c05621')}>− Убрать</button>
              ${act ? `<button name="action" value="disable" onclick="return confirm('Отключить подписку «Отмена» у этого устройства?')" ${btn('#718096', 'font-weight:normal;')}>Отключить</button>` : ''}
              ${s.cancel_banned ? `<button name="action" value="unban" ${btn('#38a169')}>Разбанить</button>` : `<button name="action" value="ban" ${btn('#e53e3e', 'font-weight:normal;')}>В БАН</button>`}
              <button name="action" value="unlink" onclick="return confirm('Стереть данные «Отмены» у этого устройства (радар не затрагивается)?')" ${btn('#dd6b20', 'font-weight:normal;')}>Удалить</button>
            </form>
          </td></tr>`;
      }).join('');

      res.send(`<!DOCTYPE html>
      <html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>«Отмена» — ключи и подписки</title>
      <style>
        body { font-family: sans-serif; background: #f0f2f5; padding: 25px; margin: 0; }
        .card { background: #fff; border-radius: 10px; padding: 20px; max-width: 1150px; margin: 0 auto 20px; box-shadow: 0 4px 12px rgba(0,0,0,0.06); }
        .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 15px; margin-bottom: 10px; }
        .stat-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px; text-align: center; }
        .stat-num { font-size: 24px; font-weight: bold; color: #2b6cb0; margin-top: 5px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th { background: #2b6cb0; color: #fff; padding: 10px; text-align: left; }
        td { padding: 10px; border-bottom: 1px solid #edf2f7; font-size: 14px; }
      </style></head>
      <body>
        ${adminNav('/admin/cancel')}
        <div class="card">
          <h2>🚫 «Отмена» — статистика</h2>
          ${req.query.msg ? `<p style="font-weight:bold;background:#ebf8ff;padding:10px;border-radius:6px;">${escapeHtml(req.query.msg)}</p>` : ''}
          <div class="stats-grid">
            <div class="stat-box" style="border-color:#9ae6b4;background:#f0fff4;"><div>🟢 Онлайн сейчас</div><div class="stat-num" style="color:#2f855a;">${runningN}</div></div>
            <div class="stat-box"><div>За 24 часа</div><div class="stat-num">${dayAgo}</div></div>
            <div class="stat-box"><div>Всего устройств</div><div class="stat-num">${all.length}</div></div>
            <div class="stat-box"><div>✅ Активных</div><div class="stat-num" style="color:#3182ce;">${activeN}</div></div>
            <div class="stat-box"><div>⏳ Истекли</div><div class="stat-num" style="color:#718096;">${expiredN}</div></div>
            <div class="stat-box"><div>🚫 В бане</div><div class="stat-num" style="color:#e53e3e;">${bannedN}</div></div>
            <div class="stat-box"><div>🎁 Взяли тест</div><div class="stat-num">${trialN}</div></div>
          </div>
          <div style="margin:6px 0 10px;">🌍 По странам: ${countryChips || '—'} ${country ? '<a href="/admin/cancel" style="margin-left:8px;">все страны</a>' : ''}</div>
          <p style="font-size:13px;color:#4a5568;">Ключи «Отмены» не подходят к радару и наоборот. Бан и дни здесь действуют только на «Отмену».</p>
        </div>
        <div class="card" style="${pausedNow ? 'border:3px solid #dd6b20;' : ''}">
          <h2>${pausedNow ? '⏸ «Отмена» на паузе' : '⏸ Пауза «Отмены» для всех'}</h2>
          ${pausedNow
            ? `<p>На паузе с <b>${fmt(pausedNow)}</b> (${Math.floor((now - pausedNow) / 3600000)} ч ${Math.floor((now - pausedNow) / 60000) % 60} мин). «Отмена» у всех выключена, дни не идут. Под паузой <b>${pausedSubs}</b> подписок.</p>
               <form method="POST" action="/admin/cancel/resume" onsubmit="return confirm('Снять паузу? Каждому из ${pausedSubs} добавится время паузы, «Отмена» снова заработает.');">
                 <button style="border:none;padding:10px 16px;border-radius:6px;color:#fff;font-weight:bold;cursor:pointer;background:#38a169;">▶ Снять паузу и вернуть дни</button>
               </form>`
            : `<p>Пауза выключает «Отмену» у всех и останавливает дни. При снятии каждому, у кого подписка была активна, срок продлевается на всё время паузы. Сейчас активных: <b>${activeN}</b>.</p>
               <form method="POST" action="/admin/cancel/pause" onsubmit="return confirm('Поставить «Отмену» на паузу у всех ${activeN} активных?');">
                 <button style="border:none;padding:10px 16px;border-radius:6px;color:#fff;font-weight:bold;cursor:pointer;background:#dd6b20;">⏸ Поставить на паузу</button>
               </form>`}
          ${pauseLog.length ? '<p style="font-size:13px;color:#4a5568;">Прошлые паузы: ' + pauseLog.map(l => `${fmt(l.paused_at)} → ${fmt(l.resumed_at)} (${l.devices} подп.)`).join('; ') + '</p>' : ''}
        </div>
        <div class="card">
          <h2>🛠 Создать ключ</h2>
          <form method="POST" action="/admin/cancel/generate" style="display:flex;gap:8px;align-items:center;">
            <input type="number" name="days" min="1" max="3650" placeholder="дней" required style="width:80px;padding:7px;">
            <button style="border:none;padding:8px 14px;border-radius:5px;color:#fff;font-weight:bold;cursor:pointer;background:#38a169;">Создать ключ</button>
          </form>
          <h3 style="margin-top:20px;font-size:16px;">Свободные ключи (${keys.length}):</h3>
          <div style="max-height:200px;overflow-y:auto;">${freeKeys || '<p style="color:#718096;">Нет свободных ключей</p>'}</div>
        </div>
        <div class="card" style="border:2px solid #9ae6b4;">
          <h2>🎁 Выдать дни «Отмены» по ID</h2>
          <p style="font-size:13px;color:#4a5568;">Водитель присылает ID из «Отмены Pro» (Профиль). Подходит и телефон, где ключа ещё не было.</p>
          ${grantForm(null, false)}
        </div>
        <div class="card">
          <h2>🔑 Устройства «Отмены»</h2>
          <form method="GET" action="/admin/cancel" style="display:flex;gap:8px;margin:6px 0 4px;">
            <input name="q" value="${escapeHtml(q)}" placeholder="Поиск: ID устройства, ключ или модель телефона" style="flex:1;padding:12px;font-size:16px;border:2px solid #bee3f8;border-radius:8px;">
            <button style="background:#2b6cb0;color:#fff;border:none;padding:12px 18px;border-radius:8px;font-weight:bold;font-size:16px;cursor:pointer;">Найти</button>
            ${country ? `<input type="hidden" name="country" value="${escapeHtml(country)}">` : ''}
            ${q ? '<a href="/admin/cancel" style="align-self:center;">сбросить</a>' : ''}
          </form>
          ${q || country ? `<p>Найдено: <b>${subs.length}</b> из ${all.length}${country ? ' · страна ' + escapeHtml(flag(country) || country) : ''}</p>` : ''}
          <table>
            <thead><tr><th>Статус</th><th>Ключ</th><th>Телефон / ID</th><th>Истекает</th><th>Действие</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5" align="center">Нет устройств</td></tr>'}</tbody>
          </table>
          <h3 style="margin-top:20px;font-size:16px;">📲 Установили «Отмену», подписки не было (${freshN})${q ? '' : ' — последние 20'}</h3>
          <table>
            <thead><tr><th>Статус</th><th>Телефон / ID</th><th>Страна</th><th>Последний раз</th><th>Дни</th></tr></thead>
            <tbody>${freshRows || '<tr><td colspan="5" align="center">Нет</td></tr>'}</tbody>
          </table>
        </div>
      </body></html>`);
    } catch (err) {
      console.error('admin cancel error:', err);
      res.status(500).send('Ошибка загрузки панели');
    }
  });

  app.post('/admin/cancel/pause', async (req, res) => {
    try {
      await pool.query(`INSERT INTO cancel_pause (id, paused_at) VALUES (1, NOW())
        ON CONFLICT (id) DO UPDATE SET paused_at = COALESCE(cancel_pause.paused_at, NOW())`);
      pauseCache.at = 0;
      return res.redirect(back('«Отмена» поставлена на паузу — у всех выключена, дни не идут'));
    } catch (err) {
      console.error('cancel pause error:', err);
      return res.redirect(back('Ошибка: пауза не поставлена'));
    }
  });

  // Снять паузу: всем, у кого подписка была активна на момент паузы, срок + время паузы. Одной транзакцией.
  app.post('/admin/cancel/resume', async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const p = await client.query('SELECT paused_at FROM cancel_pause WHERE id = 1 FOR UPDATE');
      const at = p.rows[0] && p.rows[0].paused_at;
      if (!at) { await client.query('ROLLBACK'); return res.redirect(back('Паузы нет')); }
      const u = await client.query(
        `UPDATE devices SET cancel_expires = cancel_expires + (NOW() - $1::timestamp)
         WHERE cancel_banned = FALSE AND cancel_expires > $1::timestamp`, [at]);
      await client.query('INSERT INTO cancel_pause_log (paused_at, resumed_at, devices) VALUES ($1, NOW(), $2)', [at, u.rowCount]);
      await client.query('UPDATE cancel_pause SET paused_at = NULL WHERE id = 1');
      await client.query('COMMIT');
      pauseCache.at = 0;
      const h = Math.round((Date.now() - new Date(at).getTime()) / 3600000 * 10) / 10;
      return res.redirect(back(`Пауза снята: ${u.rowCount} подпискам добавлено ${h} ч`));
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('cancel resume error:', err);
      return res.redirect(back('Ошибка: пауза не снята, дни не трогали'));
    } finally {
      client.release();
    }
  });

  app.post('/admin/cancel/generate', async (req, res) => {
    const days = parseInt(req.body && req.body.days, 10);
    if (!(days >= 1 && days <= 3650)) return res.redirect(back('Введите число дней от 1 до 3650'));
    try {
      const code = generateCode('CANC');
      await pool.query(
        "INSERT INTO app_keys (key_code, duration_hours, type, created, product) VALUES ($1, $2, $3, NOW(), 'cancel')",
        [code, days * 24, `Отмена ${days} дн.`]
      );
    } catch (err) {
      console.error('cancel generate error:', err);
    }
    res.redirect('/admin/cancel');
  });

  app.post('/admin/cancel/delete', async (req, res) => {
    const key = String((req.body && req.body.key_code) || '').toUpperCase();
    try {
      await pool.query("DELETE FROM app_keys WHERE key_code = $1 AND product = 'cancel'", [key]);
    } catch (err) {
      console.error('cancel delete error:', err);
    }
    res.redirect('/admin/cancel');
  });

  // Выдать дни «Отмены» по ID — и телефону, у которого ещё не было ключа (строки в devices нет).
  app.post('/admin/cancel/grant', async (req, res) => {
    const deviceId = String((req.body && req.body.device_id) || '').trim();
    const days = parseInt(req.body && req.body.days, 10);
    if (!isValidDeviceId(deviceId)) return res.redirect(back('Неверный ID устройства'));
    if (!(days >= 1 && days <= 3650)) return res.redirect(back('Введите число дней от 1 до 3650'));
    try {
      const seen = await pool.query('SELECT device_info FROM cancel_installs WHERE device_id = $1', [deviceId]).catch(() => ({ rows: [] }));
      const exists = (await pool.query('SELECT 1 FROM devices WHERE device_id = $1', [deviceId])).rows.length > 0;
      if (!exists && !seen.rows.length) return res.redirect(back('Такой ID ещё не заходил в «Отмену» — пусть откроет приложение с интернетом и попробуйте снова'));
      const r = await pool.query(
        `INSERT INTO devices (device_id, cancel_expires, last_seen, status, type, device_info)
         VALUES ($1, NOW() + ($2 || ' days')::INTERVAL, NOW(), 'active', 'Отмена', $3)
         ON CONFLICT (device_id) DO UPDATE
         SET cancel_expires = GREATEST(COALESCE(devices.cancel_expires, NOW()), NOW()) + ($2 || ' days')::INTERVAL
         RETURNING cancel_expires`,
        [deviceId, String(days), seen.rows.length ? seen.rows[0].device_info : null]);
      return res.redirect(back(`Выдано +${days} дн. «Отмены» → ${deviceId} (до ${fmt(r.rows[0].cancel_expires)})`));
    } catch (err) {
      console.error('cancel grant error:', err);
      return res.redirect(back('Ошибка базы данных'));
    }
  });

  // Действия над устройством: дни, отключение, бан, сброс. Радарную подписку не трогаем.
  app.post('/admin/cancel/action', async (req, res) => {
    const { device_id, action } = req.body || {};
    try {
      if (action === 'ban') {
        await pool.query('UPDATE devices SET cancel_banned = TRUE WHERE device_id = $1', [device_id]);
      } else if (action === 'unban') {
        await pool.query('UPDATE devices SET cancel_banned = FALSE WHERE device_id = $1', [device_id]);
      } else if (action === 'disable') {
        await pool.query('UPDATE devices SET cancel_expires = NOW() WHERE device_id = $1', [device_id]);
      } else if (action === 'unlink') {
        await pool.query(
          'UPDATE devices SET cancel_key = NULL, cancel_expires = NULL, cancel_trial_at = NULL, cancel_banned = FALSE WHERE device_id = $1',
          [device_id]
        );
      } else if (action === 'add_days' || action === 'sub_days') {
        const days = parseInt(req.body.days, 10);
        if (!(days >= 1 && days <= 3650)) return res.redirect(back('Введите число дней от 1 до 3650'));
        const r = action === 'add_days'
          ? await pool.query(
              `UPDATE devices SET cancel_expires = GREATEST(COALESCE(cancel_expires, NOW()), NOW()) + ($1 || ' days')::INTERVAL
               WHERE device_id = $2 RETURNING cancel_expires`,
              [String(days), device_id])
          : await pool.query(
              `UPDATE devices SET cancel_expires = COALESCE(cancel_expires, NOW()) - ($1 || ' days')::INTERVAL
               WHERE device_id = $2 RETURNING cancel_expires`,
              [String(days), device_id]);
        if (!r.rows.length) return res.redirect(back('Устройство не найдено'));
        return res.redirect(back((action === 'add_days' ? `Добавлено +${days} дн.` : `Убрано −${days} дн.`) + ` (${dateLabel()})`));
      }
    } catch (err) {
      console.error('cancel action error:', err);
    }
    res.redirect('/admin/cancel');
  });
};

/** Дней «Отмены» пригласившему, когда друг купит «Отмену» (CANCEL_REFERRAL_PURCHASE_DAYS, по умолчанию 3). */
function cancelReferralPurchaseDays() {
  const n = parseInt(process.env.CANCEL_REFERRAL_PURCHASE_DAYS || '3', 10);
  return Number.isFinite(n) && n >= 0 ? n : 3;
}

/**
 * Друг (deviceId) купил «Отмену»: пригласившему +N дней «Отмены», один раз за друга.
 * Срабатывает и когда код друга введён уже после покупки (см. /api/referral/apply).
 */
async function rewardCancelReferrer(pool, deviceId) {
  const days = cancelReferralPurchaseDays();
  if (!(days > 0)) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const claimed = await client.query(
      `UPDATE referrals SET cancel_purchase_rewarded = true
        WHERE device_id = $1 AND referred_by IS NOT NULL AND NOT cancel_purchase_rewarded RETURNING referred_by`, [deviceId]);
    if (!claimed.rows.length) { await client.query('ROLLBACK'); return false; }
    const up = await client.query(
      `UPDATE devices d SET cancel_expires = GREATEST(COALESCE(d.cancel_expires, NOW()), NOW()) + ($2 || ' days')::INTERVAL
         FROM referrals r WHERE r.code = $1 AND d.device_id = r.device_id AND d.cancel_banned = FALSE AND d.status <> 'banned'
       RETURNING d.device_id`, [claimed.rows[0].referred_by, String(days)]);
    if (!up.rows.length) { await client.query('ROLLBACK'); return false; }
    await client.query('COMMIT');
    return true;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports.rewardCancelReferrer = rewardCancelReferrer;
module.exports.cancelReferralPurchaseDays = cancelReferralPurchaseDays;
