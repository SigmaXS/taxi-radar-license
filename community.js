// Всё «общее» для водителей Taxi Radar: чат, отметки о клиентах, метки на
// дороге (как в Waze) и очередь в аэропорту. Только для устройств с
// активной подпиской. Всё хранится в той же базе PostgreSQL.
const crypto = require('crypto');

// Метки о клиентах. Жалобы показываем, только когда их поставили минимум
// двое разных водителей: одна злая отметка ничего не решает.
const CLIENT_TAGS = {
  slow: { label: 'долго выходит', negative: true },
  noshow: { label: 'не вышел', negative: true },
  rude: { label: 'неадекватный', negative: true },
  unpaid: { label: 'не заплатил', negative: true },
  ok: { label: 'всё ок', negative: false },
  card: { label: 'оплата картой', negative: false },
  plus: { label: 'есть Яндекс Плюс', negative: false }
};
const CLIENT_TAG_DAYS = 180;
const NEGATIVE_MIN_DRIVERS = 2;

// Метки на карте и сколько минут они живут.
// Временные (полиция, радар, опасность, ДТП, пробка) живут час и продлеваются ответом
// «Ещё здесь». Остальные (перекрытие, яма, адреса) — пока водители их не уберут.
const REPORT_TYPES = {
  police: 60,
  radar: 60,
  danger: 60,
  accident: 60,
  closure: null,
  jam: 60,
  pothole: null,
  addr_noshow: null,
  addr_hard: null,
  addr_cancel: null
};

// Места водителей: где поесть, помыть машину, заправиться и т. д. Живут, пока
// их явно не удалит водитель или администратор. Оценки не удаляют место автоматически.
// pump — где есть насос (подкачать шины).
const PLACE_TYPES = ['food', 'wash', 'fuel', 'coffee', 'wc', 'tire', 'parking', 'pump'];

// Стоянка такси у аэропорта Кишинёва: «в очереди», если телефон пинговал недавно.
const AIRPORT_QUEUE_MINUTES = 5;

module.exports = function registerCommunity(app, pool, { isValidDeviceId, escapeHtml }) {
  const baseTables = pool.query(`
    CREATE TABLE IF NOT EXISTS chat_users (
      device_id VARCHAR(100) PRIMARY KEY,
      nickname VARCHAR(24) NOT NULL,
      muted BOOLEAN NOT NULL DEFAULT false,
      created TIMESTAMP NOT NULL DEFAULT NOW()
    );
    ALTER TABLE chat_users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;
    CREATE TABLE IF NOT EXISTS chat_messages (
      id BIGSERIAL PRIMARY KEY,
      device_id VARCHAR(100) NOT NULL,
      nickname VARCHAR(24) NOT NULL,
      text VARCHAR(500) NOT NULL,
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      deleted BOOLEAN NOT NULL DEFAULT false
    );
    CREATE INDEX IF NOT EXISTS chat_messages_created ON chat_messages (created);
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS reply_to BIGINT;
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP;
    CREATE TABLE IF NOT EXISTS client_tags (
      phone_hash CHAR(64) NOT NULL,
      device_id VARCHAR(100) NOT NULL,
      tag VARCHAR(20) NOT NULL,
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (phone_hash, device_id, tag)
    );
    CREATE TABLE IF NOT EXISTS traffic_samples (
      id BIGSERIAL PRIMARY KEY,
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      hour INT NOT NULL,
      weekend BOOLEAN NOT NULL,
      osrm_min REAL NOT NULL,
      yandex_min REAL NOT NULL,
      km REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS traffic_samples_created ON traffic_samples (created);
    CREATE TABLE IF NOT EXISTS places (
      id BIGSERIAL PRIMARY KEY,
      device_id VARCHAR(100) NOT NULL,
      type VARCHAR(20) NOT NULL,
      name VARCHAR(60) NOT NULL,
      note VARCHAR(200) NOT NULL DEFAULT '',
      lat DOUBLE PRECISION NOT NULL,
      lon DOUBLE PRECISION NOT NULL,
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      hidden BOOLEAN NOT NULL DEFAULT false
    );
    CREATE TABLE IF NOT EXISTS place_votes (
      place_id BIGINT NOT NULL,
      device_id VARCHAR(100) NOT NULL,
      good BOOLEAN NOT NULL,
      PRIMARY KEY (place_id, device_id)
    );
    -- Часы работы, примерная цена и когда место последний раз подтверждали.
    ALTER TABLE places ADD COLUMN IF NOT EXISTS hours VARCHAR(40) NOT NULL DEFAULT '';
    ALTER TABLE places ADD COLUMN IF NOT EXISTS price VARCHAR(40) NOT NULL DEFAULT '';
    ALTER TABLE place_votes ADD COLUMN IF NOT EXISTS at TIMESTAMP NOT NULL DEFAULT NOW();
    CREATE TABLE IF NOT EXISTS client_reviews (
      phone_hash CHAR(64) NOT NULL,
      device_id VARCHAR(100) NOT NULL,
      text VARCHAR(200) NOT NULL,
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (phone_hash, device_id)
    );
    CREATE TABLE IF NOT EXISTS road_reports (
      id BIGSERIAL PRIMARY KEY,
      device_id VARCHAR(100) NOT NULL,
      type VARCHAR(20) NOT NULL,
      lat DOUBLE PRECISION NOT NULL,
      lon DOUBLE PRECISION NOT NULL,
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      expires TIMESTAMP NOT NULL,
      votes_no INT NOT NULL DEFAULT 0
    );
    ALTER TABLE road_reports ALTER COLUMN expires DROP NOT NULL;
    UPDATE road_reports SET expires = NOW() + INTERVAL '60 minutes'
      WHERE expires IS NULL AND type IN ('police', 'radar', 'danger', 'accident', 'jam');
    CREATE INDEX IF NOT EXISTS road_reports_expires ON road_reports (expires);
    CREATE TABLE IF NOT EXISTS report_votes (
      report_id BIGINT NOT NULL,
      device_id VARCHAR(100) NOT NULL,
      still BOOLEAN NOT NULL,
      PRIMARY KEY (report_id, device_id)
    );
    -- Очередь в аэропорту с экрана Яндекс Про: тариф, ожидание, место водителя («31 - 35»).
    CREATE TABLE IF NOT EXISTS airport_queue (
      device_id VARCHAR(100) NOT NULL,
      tariff VARCHAR(20) NOT NULL,
      wait_min INT,
      place_from INT,
      place_to INT,
      at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (device_id, tariff)
    );
    CREATE TABLE IF NOT EXISTS airport_queue_raw (
      id BIGSERIAL PRIMARY KEY,
      text VARCHAR(3000) NOT NULL,
      at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS airport_presence (
      device_id VARCHAR(100) PRIMARY KEY,
      last_seen TIMESTAMP NOT NULL
    );
    CREATE TABLE IF NOT EXISTS trip_reports (
      id BIGSERIAL PRIMARY KEY,
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      tariff VARCHAR(20) NOT NULL,
      stops INT NOT NULL DEFAULT 0,
      surge INT NOT NULL DEFAULT 0,
      est_price INT NOT NULL,
      est_km REAL NOT NULL,
      est_min REAL NOT NULL,
      nav_km REAL,
      nav_min REAL,
      nav_price INT,
      real_price INT,
      real_km REAL,
      real_min REAL,
      finished TIMESTAMP
    );
    ALTER TABLE trip_reports ADD COLUMN IF NOT EXISTS note VARCHAR(40);
  `).then(() => true, err => {
    console.error('Community tables init error:', err);
    return false;
  });

  // ---------- общее ----------

  async function isLicensed(deviceId) {
    if (!isValidDeviceId(deviceId)) return false;
    const r = await pool.query('SELECT status, expires FROM devices WHERE device_id = $1', [deviceId]);
    if (r.rows.length === 0) return false;
    const d = r.rows[0];
    return d.status !== 'banned' && d.status !== 'disabled' && new Date(d.expires) > new Date();
  }

  // Обёртка для всех API сообщества: только подписчики, ошибки — в лог, не наружу.
  function member(handler) {
    return async (req, res) => {
      try {
        const deviceId = req.body && req.body.device_id;
        if (!(await isLicensed(deviceId))) {
          return res.status(403).json({ ok: false, message: 'Нужна активная подписка' });
        }
        await handler(req, res, deviceId);
      } catch (err) {
        console.error(err);
        res.status(500).json({ ok: false, message: 'Ошибка сервера' });
      }
    };
  }

  // Простое ограничение частоты в памяти: «не больше N за окно».
  const hits = new Map();
  function tooOften(key, max, windowMs) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter(t => now - t < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return true;
    }
    list.push(now);
    hits.set(key, list);
    return false;
  }

  function cleanText(value, max) {
    if (typeof value !== 'string') return '';
    return value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
  }

  // ---------- чат ----------

  app.post('/api/chat/profile', member(async (req, res, deviceId) => {
    const nickname = cleanText(req.body.nickname, 20).replace(/\s+/g, ' ');
    if (!/^[\p{L}\p{N} ._-]{2,20}$/u.test(nickname)) {
      return res.json({ ok: false, message: 'Ник: 2–20 букв или цифр' });
    }
    await pool.query(
      `INSERT INTO chat_users (device_id, nickname) VALUES ($1, $2)
       ON CONFLICT (device_id) DO UPDATE SET nickname = $2`,
      [deviceId, nickname]
    );
    res.json({ ok: true, nickname });
  }));

  // after — id последнего сообщения, что уже есть у приложения; без него — последние 50.
  const CHAT_COLS = `m.id, m.device_id, m.nickname, m.text, m.created, m.reply_to, m.edited_at,
           COALESCE(u.is_admin, false) AS admin, r.nickname AS reply_nick, r.text AS reply_text, r.deleted AS reply_deleted`;
  const CHAT_FROM = `FROM chat_messages m LEFT JOIN chat_users u ON u.device_id = m.device_id
           LEFT JOIN chat_messages r ON r.id = m.reply_to`;
  const chatDto = (m, deviceId) => ({
    id: Number(m.id),
    nickname: m.nickname,
    text: m.text,
    ts: new Date(m.created).toISOString(),
    mine: m.device_id === deviceId,
    admin: m.admin === true,
    edited: !!m.edited_at,
    reply_to: m.reply_to ? Number(m.reply_to) : null,
    reply_nick: m.reply_to && !m.reply_deleted ? m.reply_nick : null,
    reply_text: m.reply_to && !m.reply_deleted ? String(m.reply_text || '').slice(0, 80) : null
  });
  app.post('/api/chat/list', member(async (req, res, deviceId) => {
    const after = parseInt(req.body.after, 10);
    const rows = Number.isFinite(after) && after > 0
      ? (await pool.query(
        `SELECT ${CHAT_COLS} ${CHAT_FROM}
         WHERE m.id > $1 AND NOT m.deleted ORDER BY m.id LIMIT 100`, [after])).rows
      : (await pool.query(
        `SELECT * FROM (SELECT ${CHAT_COLS} ${CHAT_FROM}
         WHERE NOT m.deleted ORDER BY m.id DESC LIMIT 50) t ORDER BY id`)).rows;
    const me = (await pool.query('SELECT nickname, muted, is_admin FROM chat_users WHERE device_id = $1', [deviceId])).rows[0];
    // Удалённые админом сообщения приложение должно убрать у себя.
    const deleted = Number.isFinite(after) && after > 0
      ? (await pool.query(
        `SELECT id FROM chat_messages WHERE deleted AND id > $1 - 200`, [after])).rows.map(r => Number(r.id))
      : [];
    // Свежие правки уже показанных сообщений (приложение опрашивает раз в 4 секунды).
    const edits = Number.isFinite(after) && after > 0
      ? (await pool.query(
        `SELECT id, text FROM chat_messages WHERE NOT deleted AND edited_at > NOW() - INTERVAL '2 minutes' AND id <= $1 AND id > $1 - 300`, [after]))
        .rows.map(r => ({ id: Number(r.id), text: r.text }))
      : [];
    res.json({
      ok: true,
      me: me ? { nickname: me.nickname, muted: me.muted, admin: me.is_admin } : null,
      deleted,
      edits,
      messages: rows.map(m => chatDto(m, deviceId))
    });
  }));

  // Сколько новых сообщений после after (не своих) — для красного кружка на главном.
  // after = 0 (чат ещё не открывали) — считаем сообщения за последние сутки.
  app.post('/api/chat/unread', member(async (req, res, deviceId) => {
    const after = parseInt(req.body.after, 10) || 0;
    const r = (await pool.query(
      after > 0
        ? `SELECT COUNT(*) FILTER (WHERE device_id <> $2) AS n, MAX(id) AS last FROM chat_messages WHERE id > $1 AND NOT deleted`
        : `SELECT COUNT(*) FILTER (WHERE device_id <> $2) AS n, MAX(id) AS last FROM chat_messages
           WHERE created > NOW() - INTERVAL '1 day' AND NOT deleted AND $1 = 0`,
      [after, deviceId]
    )).rows[0];
    res.json({ ok: true, count: Math.min(Number(r.n) || 0, 999), last_id: Number(r.last) || after });
  }));

  // Админ чата прямо из приложения: удалить сообщение или заглушить автора.
  app.post('/api/chat/moderate', member(async (req, res, deviceId) => {
    const me = (await pool.query('SELECT is_admin FROM chat_users WHERE device_id = $1', [deviceId])).rows[0];
    if (!me || !me.is_admin) return res.json({ ok: false, message: 'Только для админа' });
    const id = parseInt(req.body.id, 10);
    const msg = (await pool.query('SELECT device_id FROM chat_messages WHERE id = $1', [id])).rows[0];
    if (!msg) return res.json({ ok: false, message: 'Сообщение не найдено' });
    if (req.body.action === 'delete') {
      await pool.query('UPDATE chat_messages SET deleted = true WHERE id = $1', [id]);
    } else if (req.body.action === 'mute') {
      if (msg.device_id === deviceId) return res.json({ ok: false, message: 'Себя заглушить нельзя' });
      await pool.query('UPDATE chat_users SET muted = true WHERE device_id = $1', [msg.device_id]);
      await pool.query('UPDATE chat_messages SET deleted = true WHERE device_id = $1', [msg.device_id]);
    } else {
      return res.json({ ok: false, message: 'Неизвестное действие' });
    }
    res.json({ ok: true });
  }));

  app.post('/api/chat/send', member(async (req, res, deviceId) => {
    const text = cleanText(req.body.text, 500);
    if (!text) return res.json({ ok: false, message: 'Пустое сообщение' });
    const me = (await pool.query('SELECT nickname, muted FROM chat_users WHERE device_id = $1', [deviceId])).rows[0];
    if (!me) return res.json({ ok: false, message: 'Сначала выберите ник' });
    if (me.muted) return res.json({ ok: false, message: 'Вам запрещено писать в чат' });
    if (tooOften('chat3s:' + deviceId, 1, 3000) || tooOften('chat10m:' + deviceId, 30, 10 * 60 * 1000)) {
      return res.json({ ok: false, message: 'Слишком часто — подождите немного' });
    }
    let replyTo = parseInt(req.body.reply_to, 10);
    if (Number.isFinite(replyTo) && replyTo > 0) {
      const target = (await pool.query('SELECT 1 FROM chat_messages WHERE id = $1 AND NOT deleted', [replyTo])).rows[0];
      if (!target) replyTo = null;
    } else replyTo = null;
    const r = await pool.query(
      'INSERT INTO chat_messages (device_id, nickname, text, reply_to) VALUES ($1, $2, $3, $4) RETURNING id, created',
      [deviceId, me.nickname, text, replyTo]
    );
    res.json({ ok: true, id: Number(r.rows[0].id) });
  }));

  // Свои сообщения: изменить (в течение суток) и удалить.
  app.post('/api/chat/edit', member(async (req, res, deviceId) => {
    const id = parseInt(req.body.id, 10);
    const text = cleanText(req.body.text, 500);
    if (!text) return res.json({ ok: false, message: 'Пустое сообщение' });
    const me = (await pool.query('SELECT muted FROM chat_users WHERE device_id = $1', [deviceId])).rows[0];
    if (!me || me.muted) return res.json({ ok: false, message: 'Вам запрещено писать в чат' });
    const r = await pool.query(
      `UPDATE chat_messages SET text = $3, edited_at = NOW()
        WHERE id = $1 AND device_id = $2 AND NOT deleted AND created > NOW() - INTERVAL '1 day' RETURNING id`, [id, deviceId, text]);
    if (!r.rows.length) return res.json({ ok: false, message: 'Это сообщение уже нельзя изменить' });
    res.json({ ok: true });
  }));

  app.post('/api/chat/delete', member(async (req, res, deviceId) => {
    const id = parseInt(req.body.id, 10);
    const r = await pool.query('UPDATE chat_messages SET deleted = true WHERE id = $1 AND device_id = $2 AND NOT deleted RETURNING id', [id, deviceId]);
    if (!r.rows.length) return res.json({ ok: false, message: 'Сообщение не найдено' });
    res.json({ ok: true });
  }));

  // Мне ответили или назвали по нику (@ник) после after — для уведомления. after = 0: только запомнить позицию.
  app.post('/api/chat/mentions', member(async (req, res, deviceId) => {
    const after = parseInt(req.body.after, 10) || 0;
    const last = Number((await pool.query('SELECT COALESCE(MAX(id), 0) AS n FROM chat_messages')).rows[0].n);
    if (after <= 0) return res.json({ ok: true, last_id: last, items: [] });
    const me = (await pool.query('SELECT nickname FROM chat_users WHERE device_id = $1', [deviceId])).rows[0];
    if (!me) return res.json({ ok: true, last_id: last, items: [] });
    const rows = (await pool.query(
      `SELECT m.id, m.nickname, m.text, (r.device_id = $2) AS is_reply
         FROM chat_messages m LEFT JOIN chat_messages r ON r.id = m.reply_to
        WHERE m.id > $1 AND NOT m.deleted AND m.device_id <> $2
          AND (r.device_id = $2 OR POSITION(LOWER('@' || $3) IN LOWER(m.text)) > 0)
        ORDER BY m.id DESC LIMIT 3`, [after, deviceId, me.nickname])).rows;
    res.json({ ok: true, last_id: last, items: rows.map(r => ({ id: Number(r.id), nickname: r.nickname, text: String(r.text).slice(0, 120), reply: r.is_reply === true })) });
  }));

  // ---------- клиенты ----------

  // Номер хранится только как HMAC-отпечаток с секретом сервера: по базе
  // без секрета номера не восстановить. Секрет — PHONE_PEPPER в Railway;
  // если не задан, берём производный от DATABASE_URL (он постоянный).
  const pepper = process.env.PHONE_PEPPER ||
    crypto.createHash('sha256').update('taxi-radar|' + (process.env.DATABASE_URL || '')).digest('hex');

  function phoneHash(phone) {
    return crypto.createHmac('sha256', pepper).update(phone).digest('hex');
  }

  // Приложение присылает номер уже в международном виде: +37378123456.
  function cleanPhone(value) {
    if (typeof value !== 'string') return null;
    const p = value.replace(/[^\d+]/g, '');
    return /^\+\d{8,15}$/.test(p) ? p : null;
  }

  async function clientSummary(hash, deviceId) {
    const rows = (await pool.query(
      `SELECT tag, COUNT(DISTINCT device_id) AS drivers,
              BOOL_OR(device_id = $2) AS mine,
              BOOL_OR(device_id = 'admin') AS by_admin
       FROM client_tags
       WHERE phone_hash = $1 AND created > NOW() - ($3 || ' days')::INTERVAL
       GROUP BY tag`,
      [hash, deviceId, String(CLIENT_TAG_DAYS)]
    )).rows;
    const tags = {};
    const mine = [];
    for (const r of rows) {
      const def = CLIENT_TAGS[r.tag];
      if (!def) continue;
      const drivers = Number(r.drivers);
      // Отметку админа показываем сразу — он проверил клиента сам.
      if (!def.negative || drivers >= NEGATIVE_MIN_DRIVERS || r.by_admin) tags[r.tag] = drivers;
      if (r.mine) mine.push(r.tag);
    }
    // Отзывы своими словами: по одному от водителя, свежие сверху.
    const reviews = (await pool.query(
      `SELECT text, created, device_id = $2 AS mine, device_id = 'admin' AS admin
       FROM client_reviews
       WHERE phone_hash = $1 AND created > NOW() - ($3 || ' days')::INTERVAL
       ORDER BY created DESC LIMIT 10`,
      [hash, deviceId, String(CLIENT_TAG_DAYS)]
    )).rows.map(r => ({ text: r.text, ts: r.created, mine: r.mine, admin: r.admin }));
    return { tags, mine, reviews };
  }

  // В отзыве не должно быть чужих номеров и ссылок — только слова о поездке.
  function cleanReview(value) {
    return cleanText(value, 200)
      .replace(/https?:\/\/\S+|www\.\S+|t\.me\/\S+/gi, '…')
      .replace(/\+?\d[\d\s()-]{6,}\d/g, '…')
      .replace(/\s+/g, ' ')
      .trim();
  }

  app.post('/api/clients/check', member(async (req, res, deviceId) => {
    const phone = cleanPhone(req.body.phone);
    if (!phone) return res.json({ ok: false, message: 'Неверный номер' });
    if (tooOften('check:' + deviceId, 120, 60 * 60 * 1000)) {
      return res.json({ ok: false, message: 'Слишком много проверок' });
    }
    res.json({ ok: true, ...(await clientSummary(phoneHash(phone), deviceId)) });
  }));

  // on=false снимает свою отметку (ошиблись кнопкой).
  app.post('/api/clients/tag', member(async (req, res, deviceId) => {
    const phone = cleanPhone(req.body.phone);
    const tag = req.body.tag;
    if (!phone || !CLIENT_TAGS[tag]) return res.json({ ok: false, message: 'Неверные данные' });
    const hash = phoneHash(phone);
    if (req.body.on === false) {
      await pool.query('DELETE FROM client_tags WHERE phone_hash = $1 AND device_id = $2 AND tag = $3', [hash, deviceId, tag]);
    } else {
      const today = await pool.query(
        "SELECT COUNT(*) AS n FROM client_tags WHERE device_id = $1 AND created > NOW() - INTERVAL '1 day'",
        [deviceId]
      );
      if (Number(today.rows[0].n) >= 30) return res.json({ ok: false, message: 'Не больше 30 отметок в сутки' });
      await pool.query(
        `INSERT INTO client_tags (phone_hash, device_id, tag) VALUES ($1, $2, $3)
         ON CONFLICT (phone_hash, device_id, tag) DO UPDATE SET created = NOW()`,
        [hash, deviceId, tag]
      );
    }
    res.json({ ok: true, ...(await clientSummary(hash, deviceId)) });
  }));

  // Свой отзыв о клиенте; пустой текст — удалить свой отзыв.
  app.post('/api/clients/review', member(async (req, res, deviceId) => {
    const phone = cleanPhone(req.body.phone);
    if (!phone) return res.json({ ok: false, message: 'Неверный номер' });
    const hash = phoneHash(phone);
    const text = cleanReview(req.body.text);
    if (!text) {
      await pool.query('DELETE FROM client_reviews WHERE phone_hash = $1 AND device_id = $2', [hash, deviceId]);
    } else {
      if (tooOften('review:' + deviceId, 20, 24 * 3600 * 1000)) {
        return res.json({ ok: false, message: 'Не больше 20 отзывов в сутки' });
      }
      await pool.query(
        `INSERT INTO client_reviews (phone_hash, device_id, text) VALUES ($1, $2, $3)
         ON CONFLICT (phone_hash, device_id) DO UPDATE SET text = $3, created = NOW()`,
        [hash, deviceId, text]
      );
    }
    res.json({ ok: true, ...(await clientSummary(hash, deviceId)) });
  }));

  // ---------- конкурс «кто больше добавит клиентов за неделю» ----------
  // Номер засчитывается, только если радар сам поймал его при звонке клиенту из Яндекс Про
  // (/api/clients/call). Вручную введённые номера не считаются. Защита от накрутки:
  //  - номер засчитывается один раз и только первому водителю (повтор и исправление — нет);
  //  - номер, который уже был в базе у другого водителя, — не новый;
  //  - только молдавские мобильные +373 6/7…;
  //  - не больше CONTEST_DAY_LIMIT номеров в сутки;
  //  - в таблицу идут только номера, рядом с которыми (±3 ч) у водителя есть настоящая поездка (trip_reports).
  // Неделя — с понедельника 00:00 по Кишинёву. Включается/выключается в /admin/contest.
  const CONTEST_DAY_LIMIT = 25;
  const contestReady = pool.query(`
    CREATE TABLE IF NOT EXISTS contest_numbers (
      phone_hash CHAR(64) PRIMARY KEY,
      device_id VARCHAR(100) NOT NULL,
      created TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS contest_numbers_device ON contest_numbers (device_id, created);
    CREATE TABLE IF NOT EXISTS admin_kv (k VARCHAR(40) PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS contest_prizes (
      id SERIAL PRIMARY KEY,
      week_start TIMESTAMPTZ NOT NULL,
      device_id VARCHAR(100) NOT NULL,
      place INT,
      radar_days INT NOT NULL DEFAULT 0,
      cancel_days INT NOT NULL DEFAULT 0,
      created TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `).catch(err => console.error('contest table', err));

  async function contestSettings() {
    await contestReady;
    const rows = (await pool.query(`SELECT k, v FROM admin_kv WHERE k IN ('contest_on', 'contest_prize', 'contest_from')`)).rows;
    const kv = Object.fromEntries(rows.map(r => [r.k, r.v]));
    // День запуска конкурса (полночь по Кишинёву). Нет — запускаем сегодня.
    let from = kv.contest_from ? new Date(kv.contest_from) : null;
    if (!from || isNaN(from)) {
      from = new Date((await pool.query(
        `SELECT (date_trunc('day', NOW() AT TIME ZONE 'Europe/Chisinau') AT TIME ZONE 'Europe/Chisinau') AS d`)).rows[0].d);
      await pool.query(`INSERT INTO admin_kv (k, v) VALUES ('contest_from', $1) ON CONFLICT (k) DO NOTHING`, [from.toISOString()]);
    }
    return {
      on: kv.contest_on !== '0',
      prize: kv.contest_prize || 'Радар на месяц + 7 дней «Отмены»',
      from
    };
  }

  // Неделя конкурса — с понедельника 00:00 до воскресенья 23:59 по Кишинёву.
  // Конкурс запустили ближе к концу недели (осталось меньше 3 дней) — первая неделя длиннее:
  // запуск в воскресенье 15.11 → считаем до воскресенья 22.11 включительно.
  const DAY = 86400000;
  async function contestPeriod(s) {
    const monday = new Date((await pool.query(
      `SELECT (date_trunc('week', NOW() AT TIME ZONE 'Europe/Chisinau') AT TIME ZONE 'Europe/Chisinau') AS m`)).rows[0].m);
    let start = monday;
    let end = new Date(monday.getTime() + 7 * DAY);
    const from = s.from;
    if (from && from > monday) {
      start = from;
      if (end - from < 3 * DAY) end = new Date(end.getTime() + 7 * DAY);
    } else if (from && monday - from > 0 && monday - from < 3 * DAY) {
      start = from;
    }
    return { start, end };
  }

  // Прошлая неделя: заканчивается там, где началась текущая. Запуск меньше чем за 3 дня до её
  // понедельника — она тоже начинается с запуска (как первая неделя 15.11–22.11).
  function contestPrevPeriod(s, cur) {
    const end = cur.start;
    let start = new Date(end.getTime() - 7 * DAY);
    if (s.from && (s.from > start || start - s.from < 3 * DAY)) start = s.from;
    return { start, end };
  }

  // «22.11.2026» — последний день недели (включительно), по Кишинёву.
  function contestLastDay(end) {
    return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Chisinau', day: '2-digit', month: '2-digit', year: 'numeric' })
      .format(new Date(end.getTime() - 1000));
  }

  // Таблица недели: только номера с настоящей поездкой рядом по времени.
  // trip_reports.created — TIMESTAMP без пояса (время сервера), поэтому сравниваем через ::timestamp.
  async function contestTop(limit, start, end = null) {
    return (await pool.query(
      `SELECT c.device_id, COUNT(*) AS n, MAX(u.nickname) AS nickname
       FROM contest_numbers c
       LEFT JOIN chat_users u ON u.device_id = c.device_id
       WHERE c.created >= $2 AND ($3::timestamptz IS NULL OR c.created < $3)
         AND EXISTS (SELECT 1 FROM trip_reports t WHERE t.device_id = c.device_id
                     AND t.created BETWEEN (c.created - INTERVAL '3 hours')::timestamp
                                       AND (c.created + INTERVAL '3 hours')::timestamp)
       GROUP BY c.device_id
       ORDER BY n DESC, MIN(c.created) ASC
       LIMIT $1`, [limit, start, end]
    )).rows.map(r => ({ device_id: r.device_id, n: Number(r.n), nickname: r.nickname }));
  }

  async function contestState(deviceId) {
    const s = await contestSettings();
    if (!s.on) return { on: false };
    const period = await contestPeriod(s);
    const top = await contestTop(500, period.start);
    const idx = top.findIndex(r => r.device_id === deviceId);
    const added = Number((await pool.query(
      `SELECT COUNT(*) AS n FROM contest_numbers WHERE device_id = $1 AND created >= $2`, [deviceId, period.start]
    )).rows[0].n);
    // Приложение показывает первые 10 знаков: «22.11.2026».
    const ends = contestLastDay(period.end);
    return {
      on: true,
      prize: s.prize,
      ends,
      mine: { n: idx >= 0 ? top[idx].n : 0, place: idx >= 0 ? idx + 1 : null, added },
      // Других показываем по нику из чата или «Водитель …abcd» — без номеров и ID целиком.
      top: top.slice(0, 5).map((r, i) => ({
        place: i + 1,
        name: r.nickname || ('Водитель …' + String(r.device_id).slice(-4)),
        n: r.n,
        me: r.device_id === deviceId
      }))
    };
  }

  // Радар поймал номер при звонке клиенту из Яндекс Про.
  app.post('/api/clients/call', member(async (req, res, deviceId) => {
    const phone = cleanPhone(req.body.phone);
    const s = await contestSettings();
    let counted = false;
    let reason = 'off';
    if (s.on && phone) {
      const hash = phoneHash(phone);
      if (!/^\+373[67]\d{7}$/.test(phone)) reason = 'not_md_mobile';
      else if ((await pool.query(
        'SELECT 1 FROM client_tags WHERE phone_hash = $1 AND device_id <> $2 LIMIT 1', [hash, deviceId]
      )).rows.length) reason = 'known';
      else {
        const today = Number((await pool.query(
          `SELECT COUNT(*) AS n FROM contest_numbers WHERE device_id = $1 AND created > NOW() - INTERVAL '1 day'`, [deviceId]
        )).rows[0].n);
        if (today >= CONTEST_DAY_LIMIT) reason = 'day_limit';
        else {
          const r = await pool.query(
            'INSERT INTO contest_numbers (phone_hash, device_id) VALUES ($1, $2) ON CONFLICT (phone_hash) DO NOTHING', [hash, deviceId]
          );
          counted = r.rowCount === 1;
          reason = counted ? 'new' : 'known';
        }
      }
    }
    res.json({ ok: true, counted, reason, contest: await contestState(deviceId) });
  }));

  app.post('/api/contest', member(async (req, res, deviceId) => {
    res.json({ ok: true, ...(await contestState(deviceId)) });
  }));

  app.get('/admin/contest', async (req, res) => {
    try {
      const s = await contestSettings();
      const cur = await contestPeriod(s);
      const prev = req.query.week === 'prev';
      const period = prev ? contestPrevPeriod(s, cur) : cur;
      const top = await contestTop(30, period.start, period.end);
      const raw = (await pool.query(
        `SELECT device_id, COUNT(*) AS n FROM contest_numbers WHERE created >= $1 AND created < $2
         GROUP BY device_id ORDER BY n DESC LIMIT 30`, [period.start, period.end]
      )).rows;
      const dfmt = d => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Chisinau', day: '2-digit', month: '2-digit' }).format(d);
      const weekLinks = prev
        ? `<p>Итоги прошлой недели: ${dfmt(period.start)} – ${dfmt(new Date(period.end.getTime() - 1000))}. <a href="/admin/contest">← текущая неделя</a></p>`
        : `<p><a href="/admin/contest?week=prev">Итоги прошлой недели →</a></p>`;
      const rawBy = Object.fromEntries(raw.map(r => [r.device_id, Number(r.n)]));
      // Выданные призы за эту неделю: «радар +30, отмена +7 (23.11)».
      const given = {};
      if (prev) {
        for (const g of (await pool.query(
          `SELECT device_id, radar_days, cancel_days, created FROM contest_prizes WHERE week_start = $1 ORDER BY created`, [period.start]
        )).rows) {
          (given[g.device_id] = given[g.device_id] || []).push(
            `✅ радар +${g.radar_days}, отмена +${g.cancel_days} (${dfmt(g.created)})`);
        }
      }
      const prizeCell = (r, i) => !prev ? '' : `<td>${(given[r.device_id] || []).join('<br>')}
        <form method="post" action="/admin/contest/prize" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0 0"
          onsubmit="return confirm('Выдать приз за ${i + 1} место?')">
          <input type="hidden" name="device_id" value="${escapeHtml(r.device_id)}">
          <input type="hidden" name="week_start" value="${period.start.toISOString()}">
          <input type="hidden" name="place" value="${i + 1}">
          радар <input name="radar_days" type="number" min="0" max="365" value="0" style="width:60px;padding:4px"> дн.
          отмена <input name="cancel_days" type="number" min="0" max="365" value="0" style="width:60px;padding:4px"> дн.
          <button style="background:#38a169;color:#fff;border:none;padding:5px 10px;border-radius:4px;cursor:pointer;font-weight:bold">🎁 Выдать</button>
        </form></td>`;
      const rows = top.map((r, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(r.nickname || '')}</td>
        <td>${escapeHtml(r.device_id)}</td><td><b>${r.n}</b></td><td>${rawBy[r.device_id] || 0}</td>${prizeCell(r, i)}</tr>`).join('');
      res.send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Конкурс</title><body style="font-family:sans-serif;padding:25px;background:#f0f2f5">
      ${require('./admin_nav').adminNav('/admin/contest')}
      <h2>🏆 Конкурс недели: ${s.on ? 'идёт до ' + contestLastDay(cur.end) + ' 23:59' : 'выключен'}</h2>
      ${weekLinks}
      <form method="post" action="/admin/contest" style="margin-bottom:16px">
        <input name="prize" value="${escapeHtml(s.prize)}" style="width:min(420px,90%);padding:8px">
        <button name="on" value="${s.on ? '1' : '0'}" style="padding:8px 14px">Сохранить приз</button>
        <button name="on" value="${s.on ? '0' : '1'}" style="padding:8px 14px">${s.on ? 'Выключить конкурс' : 'Включить конкурс'}</button>
      </form>
      <p>«Засчитано» — номера, рядом с которыми (±3 ч) у водителя есть поездка. «Всего» — все новые номера, пойманные радаром за неделю.
      Если «Всего» намного больше «Засчитано» — похоже на накрутку.
      ${prev ? 'Приз: впишите дни радара и «Отмены» и нажмите «Выдать» — дни прибавятся к сроку (кончился — от сегодня).' : 'Призы выдаются в «Итогах прошлой недели».'}</p>
      ${req.query.msg ? `<p style="color:#2f855a;font-weight:bold">${escapeHtml(String(req.query.msg))}</p>` : ''}
      <table border="1" cellpadding="6" style="border-collapse:collapse;background:#fff">
      <tr><th>#</th><th>Ник</th><th>Устройство</th><th>Засчитано</th><th>Всего</th>${prev ? '<th>Приз</th>' : ''}</tr>${rows || '<tr><td colspan="6">Пока никого</td></tr>'}</table>
      </body>`);
    } catch (err) {
      console.error(err);
      res.status(500).send('Ошибка');
    }
  });

  // Выдать приз за прошлую неделю: +N дней радара и/или «Отмены», запись в contest_prizes.
  app.post('/admin/contest/prize', require('express').urlencoded({ extended: false }), async (req, res) => {
    const back = msg => res.redirect('/admin/contest?week=prev&msg=' + encodeURIComponent(msg));
    const days = v => { const n = parseInt(v, 10); return n >= 0 && n <= 365 ? n : 0; };
    const deviceId = String(req.body.device_id || '');
    const radar = days(req.body.radar_days);
    const cancel = days(req.body.cancel_days);
    const weekStart = new Date(req.body.week_start);
    if (!deviceId || isNaN(weekStart)) return back('Нет устройства');
    if (!radar && !cancel) return back('Впишите дни радара или «Отмены»');
    const client = await pool.connect();
    try {
      await contestReady;
      await client.query('BEGIN');
      const today = new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Chisinau', day: '2-digit', month: '2-digit' });
      if (radar) {
        const r = await client.query(
          `UPDATE devices SET expires = GREATEST(expires, NOW()) + ($1 || ' days')::INTERVAL,
             status = CASE WHEN status = 'banned' THEN status ELSE 'active' END, type = $3
           WHERE device_id = $2`, [String(radar), deviceId, `Приз конкурса +${radar} дн. (${today})`]);
        if (!r.rowCount) { await client.query('ROLLBACK'); return back('Устройство не найдено'); }
      }
      if (cancel) {
        const r = await client.query(
          `UPDATE devices SET cancel_expires = GREATEST(COALESCE(cancel_expires, NOW()), NOW()) + ($1 || ' days')::INTERVAL
           WHERE device_id = $2`, [String(cancel), deviceId]);
        if (!r.rowCount) { await client.query('ROLLBACK'); return back('Устройство не найдено'); }
      }
      await client.query(
        `INSERT INTO contest_prizes (week_start, device_id, place, radar_days, cancel_days) VALUES ($1, $2, $3, $4, $5)`,
        [weekStart, deviceId, parseInt(req.body.place, 10) || null, radar, cancel]);
      await client.query('COMMIT');
      back(`Выдано: радар +${radar}, «Отмена» +${cancel} дн.`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error(err);
      res.status(500).send('Ошибка');
    } finally {
      client.release();
    }
  });

  app.post('/admin/contest', require('express').urlencoded({ extended: false }), async (req, res) => {
    try {
      await contestReady;
      const on = req.body.on === '0' ? '0' : '1';
      const prize = String(req.body.prize || '').slice(0, 120).trim();
      const wasOn = (await contestSettings()).on;
      await pool.query(`INSERT INTO admin_kv (k, v) VALUES ('contest_on', $1) ON CONFLICT (k) DO UPDATE SET v = $1`, [on]);
      if (on === '1' && !wasOn) await pool.query(`DELETE FROM admin_kv WHERE k = 'contest_from'`);
      if (prize) await pool.query(`INSERT INTO admin_kv (k, v) VALUES ('contest_prize', $1) ON CONFLICT (k) DO UPDATE SET v = $1`, [prize]);
      res.redirect('/admin/contest');
    } catch (err) {
      console.error(err);
      res.status(500).send('Ошибка');
    }
  });

  // ---------- метки на дороге ----------

  function validPoint(lat, lon) {
    return Number.isFinite(lat) && Number.isFinite(lon) && lat > 45.3 && lat < 48.7 && lon > 26.5 && lon < 30.3;
  }

  app.post('/api/reports/list', member(async (req, res, deviceId) => {
    const lat = Number(req.body.lat), lon = Number(req.body.lon);
    if (!validPoint(lat, lon)) return res.json({ ok: true, reports: [] });
    // ~30 км вокруг водителя.
    const rows = (await pool.query(
      `SELECT r.id, r.type, r.lat, r.lon, r.created, r.expires, r.device_id,
              v.still AS my_vote
       FROM road_reports r
       LEFT JOIN report_votes v ON v.report_id = r.id AND v.device_id = $5
       WHERE (r.expires IS NULL OR r.expires > NOW()) AND r.lat BETWEEN $1 AND $2 AND r.lon BETWEEN $3 AND $4
       ORDER BY r.created DESC LIMIT 300`,
      [lat - 0.27, lat + 0.27, lon - 0.4, lon + 0.4, deviceId]
    )).rows;
    res.json({
      ok: true,
      reports: rows.map(r => ({
        id: Number(r.id),
        type: r.type,
        lat: r.lat,
        lon: r.lon,
        created: new Date(r.created).toISOString(),
        mine: r.device_id === deviceId,
        voted: r.my_vote !== null
      }))
    });
  }));

  // История принадлежит только авторизованному устройству, включая снятые метки.
  app.post('/api/reports/mine', member(async (req, res, deviceId) => {
    const rows = (await pool.query(
      `SELECT id, type, lat, lon, created,
              (expires IS NULL OR expires > NOW()) AS active
       FROM road_reports WHERE device_id = $1 ORDER BY created DESC LIMIT 100`, [deviceId]
    )).rows;
    res.json({ ok: true, reports: rows.map(r => ({
      id: Number(r.id), type: r.type, lat: r.lat, lon: r.lon,
      created: new Date(r.created).toISOString(), mine: true, voted: false, active: r.active
    })) });
  }));

  app.post('/api/reports/add', member(async (req, res, deviceId) => {
    const type = req.body.type;
    const lat = Number(req.body.lat), lon = Number(req.body.lon);
    const ttl = REPORT_TYPES[type];
    if (!Object.hasOwn(REPORT_TYPES, type) || !validPoint(lat, lon)) return res.json({ ok: false, message: 'Неверная метка' });
    if (tooOften('report:' + deviceId, 10, 60 * 60 * 1000)) {
      return res.json({ ok: false, message: 'Не больше 10 меток в час' });
    }
    // Такая же метка рядом (~150 м) уже есть — продлеваем её, а не плодим копии.
    const near = await pool.query(
      `SELECT id FROM road_reports WHERE type = $1 AND (expires IS NULL OR expires > NOW())
       AND ABS(lat - $2) < 0.00135 AND ABS(lon - $3) < 0.002 LIMIT 1`,
      [type, lat, lon]
    );
    const expires = ttl === null ? null : new Date(Date.now() + ttl * 60 * 1000);
    if (near.rows.length) {
      await pool.query('UPDATE road_reports SET expires = CASE WHEN $1::timestamp IS NULL THEN NULL ELSE GREATEST(expires, $1) END, votes_no = 0 WHERE id = $2', [expires, near.rows[0].id]);
      return res.json({ ok: true, id: Number(near.rows[0].id), extended: true });
    }
    const r = await pool.query(
      'INSERT INTO road_reports (device_id, type, lat, lon, expires) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [deviceId, type, lat, lon, expires]
    );
    res.json({ ok: true, id: Number(r.rows[0].id) });
  }));

  // «Да» продлевает полицию/радар на час. Остальные метки бессрочные; «Нет» убирает метку.
  app.post('/api/reports/vote', member(async (req, res, deviceId) => {
    const id = Number(req.body.id);
    const still = req.body.still === true;
    if (!Number.isSafeInteger(id) || id <= 0 || typeof req.body.still !== 'boolean') return res.json({ ok: false, message: 'Неверное подтверждение' });
    const rep = (await pool.query('SELECT type, device_id FROM road_reports WHERE id = $1 AND (expires IS NULL OR expires > NOW())', [id])).rows[0];
    if (!rep) return res.json({ ok: false, message: 'Метка уже исчезла' });
    await pool.query(
      `INSERT INTO report_votes (report_id, device_id, still) VALUES ($1, $2, $3)
       ON CONFLICT (report_id, device_id) DO UPDATE SET still = $3`,
      [id, deviceId, still]
    );
    if (still) {
      const ttl = REPORT_TYPES[rep.type];
      const expires = ttl === null ? null : new Date(Date.now() + ttl * 60 * 1000);
      await pool.query('UPDATE road_reports SET expires = CASE WHEN $1::timestamp IS NULL THEN NULL ELSE GREATEST(expires, $1) END WHERE id = $2 AND (expires IS NULL OR expires > NOW())', [expires, id]);
    } else {
      const no = await pool.query('SELECT COUNT(*) AS n FROM report_votes WHERE report_id = $1 AND NOT still', [id]);
      const n = Number(no.rows[0].n);
      // Убираем, когда «Уже нет» сказали два разных водителя — или сам автор метки.
      // Одно «нет» от случайного водителя метку не стирает.
      if (n >= 2 || rep.device_id === deviceId) {
        await pool.query('UPDATE road_reports SET expires = NOW(), votes_no = $1 WHERE id = $2', [n, id]);
      } else {
        await pool.query('UPDATE road_reports SET votes_no = $1 WHERE id = $2', [n, id]);
      }
    }
    res.json({ ok: true });
  }));

  // ---------- помощь на дороге и «опасность» ----------
  // Водитель просит помощь (колесо, прикурить, бензин, буксир) с суммой, которую готов
  // заплатить, — радары водителей рядом раз в 30 секунд забирают заявки. Номер и точку
  // видит только тот, кто нажал «Помогу». «Опасность» — сразу всем в 10 км, с точкой и номером.
  // Деньги водители передают друг другу сами, сервер их не касается.
  const HELP_KINDS = ['tire', 'jump', 'fuel', 'tow', 'other', 'danger'];
  const HELP_MINUTES = 60;
  pool.query(`
    CREATE TABLE IF NOT EXISTS help_requests (
      id BIGSERIAL PRIMARY KEY,
      device_id VARCHAR(100) NOT NULL,
      kind VARCHAR(10) NOT NULL,
      price INT NOT NULL DEFAULT 0,
      phone VARCHAR(20) NOT NULL,
      note VARCHAR(120),
      lat DOUBLE PRECISION NOT NULL,
      lon DOUBLE PRECISION NOT NULL,
      status VARCHAR(8) NOT NULL DEFAULT 'open',
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      expires TIMESTAMP NOT NULL
    );
    CREATE INDEX IF NOT EXISTS help_requests_open ON help_requests (status, expires);
    CREATE TABLE IF NOT EXISTS help_helpers (
      request_id BIGINT NOT NULL,
      device_id VARCHAR(100) NOT NULL,
      phone VARCHAR(20),
      lat DOUBLE PRECISION,
      lon DOUBLE PRECISION,
      created TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (request_id, device_id)
    );
  `).catch(err => console.error('help init error:', err));

  function metersBetween(lat1, lon1, lat2, lon2) {
    const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
    return Math.round(6371000 * 2 * Math.asin(Math.sqrt(a)));
  }
  // Номер как набрал водитель: «078…» → «+37378…», чтобы по нему сразу звонили.
  const helpPhone = v => { const p = String(v || '').replace(/[^\d+]/g, '').slice(0, 16); return /^0\d{8}$/.test(p) ? '+373' + p.slice(1) : p; };
  // Сначала 5 км; никто не откликнулся за 3 минуты — 10 км. «Опасность» — сразу 10 км.
  const helpRadius = r => (r.kind === 'danger' || Date.now() - new Date(r.created).getTime() > 3 * 60 * 1000) ? 10000 : 5000;

  app.post('/api/help/create', member(async (req, res, deviceId) => {
    const b = req.body;
    const kind = b.kind, lat = Number(b.lat), lon = Number(b.lon);
    const phone = helpPhone(b.phone);
    const price = kind === 'danger' ? 0 : Math.max(0, Math.min(5000, parseInt(b.price, 10) || 0));
    if (!HELP_KINDS.includes(kind) || !validPoint(lat, lon)) return res.json({ ok: false, message: 'Нет точки GPS' });
    if (phone.replace(/\D/g, '').length < 8) return res.json({ ok: false, message: 'Укажите номер телефона' });
    if (tooOften('help:' + deviceId, 6, 24 * 60 * 60 * 1000)) return res.json({ ok: false, message: 'Не больше 6 заявок в сутки' });
    // Одна активная заявка на водителя: новая заменяет старую.
    await pool.query(`UPDATE help_requests SET status = 'cancel' WHERE device_id = $1 AND status = 'open'`, [deviceId]);
    const r = await pool.query(
      `INSERT INTO help_requests (device_id, kind, price, phone, note, lat, lon, expires)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() + ($8 || ' minutes')::INTERVAL) RETURNING id`,
      [deviceId, kind, price, phone, cleanText(b.note, 120) || null, lat, lon, String(HELP_MINUTES)]
    );
    res.json({ ok: true, id: Number(r.rows[0].id) });
  }));

  app.post('/api/help/nearby', member(async (req, res, deviceId) => {
    const lat = Number(req.body.lat), lon = Number(req.body.lon);
    if (!validPoint(lat, lon)) return res.json({ ok: true, requests: [] });
    const rows = (await pool.query(
      `SELECT h.*, (SELECT COUNT(*) FROM help_helpers x WHERE x.request_id = h.id) AS helpers,
              EXISTS (SELECT 1 FROM help_helpers x WHERE x.request_id = h.id AND x.device_id = $5) AS mine_help
       FROM help_requests h
       WHERE h.status = 'open' AND h.expires > NOW() AND h.device_id <> $5
         AND h.lat BETWEEN $1 AND $2 AND h.lon BETWEEN $3 AND $4
       ORDER BY h.created DESC LIMIT 30`,
      [lat - 0.1, lat + 0.1, lon - 0.14, lon + 0.14, deviceId]
    )).rows;
    res.json({
      ok: true,
      requests: rows.map(r => ({ r, dist: metersBetween(lat, lon, r.lat, r.lon) }))
        .filter(x => x.dist <= helpRadius(x.r))
        .map(({ r, dist }) => {
          const open = r.kind === 'danger' || r.mine_help;
          return {
            id: Number(r.id), kind: r.kind, price: r.price, note: r.note || '', dist,
            created: new Date(r.created).toISOString(), helpers: Number(r.helpers), accepted: r.mine_help,
            // Номер и точку — только тому, кто взялся помочь (и всем — при опасности).
            ...(open ? { phone: r.phone, lat: r.lat, lon: r.lon } : {})
          };
        })
    });
  }));

  app.post('/api/help/accept', member(async (req, res, deviceId) => {
    const id = Number(req.body.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.json({ ok: false, message: 'Неверная заявка' });
    const r = (await pool.query(`SELECT * FROM help_requests WHERE id = $1 AND status = 'open' AND expires > NOW()`, [id])).rows[0];
    if (!r) return res.json({ ok: false, message: 'Заявка уже закрыта' });
    if (r.device_id === deviceId) return res.json({ ok: false, message: 'Это ваша заявка' });
    const lat = Number(req.body.lat), lon = Number(req.body.lon);
    const here = validPoint(lat, lon);
    await pool.query(
      `INSERT INTO help_helpers (request_id, device_id, phone, lat, lon) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (request_id, device_id) DO UPDATE SET phone = COALESCE($3, help_helpers.phone), lat = $4, lon = $5`,
      [id, deviceId, helpPhone(req.body.phone) || null, here ? lat : null, here ? lon : null]
    );
    res.json({ ok: true, request: { id, kind: r.kind, price: r.price, note: r.note || '', phone: r.phone, lat: r.lat, lon: r.lon } });
  }));

  // Своя открытая заявка и кто откликнулся (с номером, если он его указал).
  app.post('/api/help/mine', member(async (req, res, deviceId) => {
    const r = (await pool.query(
      `SELECT * FROM help_requests WHERE device_id = $1 AND status = 'open' AND expires > NOW() ORDER BY created DESC LIMIT 1`, [deviceId]
    )).rows[0];
    if (!r) return res.json({ ok: true, request: null, helpers: [] });
    const helpers = (await pool.query(
      `SELECT h.phone, h.lat, h.lon, h.created, u.nickname FROM help_helpers h LEFT JOIN chat_users u ON u.device_id = h.device_id
       WHERE h.request_id = $1 ORDER BY h.created`, [r.id]
    )).rows;
    res.json({
      ok: true,
      request: { id: Number(r.id), kind: r.kind, price: r.price, note: r.note || '', created: new Date(r.created).toISOString(), expires: new Date(r.expires).toISOString() },
      helpers: helpers.map(h => ({
        phone: h.phone || '', nickname: h.nickname || '',
        dist: h.lat == null ? null : metersBetween(r.lat, r.lon, h.lat, h.lon),
        created: new Date(h.created).toISOString()
      }))
    });
  }));

  app.post('/api/help/close', member(async (req, res, deviceId) => {
    await pool.query(`UPDATE help_requests SET status = 'done' WHERE device_id = $1 AND status = 'open'`, [deviceId]);
    res.json({ ok: true });
  }));

  // ---------- общие пробки: обучение на поездках всех водителей ----------

  // Пример: сколько ехать по OSRM (пустые дороги) и сколько по Яндексу в этот час.
  app.post('/api/traffic/sample', member(async (req, res, deviceId) => {
    const hour = parseInt(req.body.hour, 10);
    const osrm = Number(req.body.osrm_min), yandex = Number(req.body.yandex_min), km = Number(req.body.km);
    const ratio = yandex / osrm;
    if (!(hour >= 0 && hour <= 23) || !(osrm >= 3 && osrm <= 300) || !(km > 0 && km < 500) || !(ratio >= 0.5 && ratio <= 3)) {
      return res.json({ ok: false });
    }
    if (tooOften('traffic:' + deviceId, 80, 24 * 3600 * 1000)) return res.json({ ok: false });
    await pool.query(
      'INSERT INTO traffic_samples (hour, weekend, osrm_min, yandex_min, km) VALUES ($1, $2, $3, $4, $5)',
      [hour, req.body.weekend === true, osrm, yandex, km]
    );
    res.json({ ok: true });
  }));

  // Поправка на каждый час (будни / выходные): медиана «Яндекс / OSRM» за 60 дней
  // по этому часу ±1, если примеров хотя бы 3. Пересчитываем раз в 10 минут.
  const median = a => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  async function rebuildTraffic() {
    try {
      const rows = (await pool.query(
        `SELECT hour, weekend, yandex_min / osrm_min AS r FROM traffic_samples WHERE created > NOW() - INTERVAL '60 days'`
      )).rows;
      const table = { wd: [], we: [], n_wd: [], n_we: [], total: rows.length };
      for (const weekend of [false, true]) {
        for (let h = 0; h < 24; h++) {
          const near = rows.filter(x => x.weekend === weekend && Math.min(Math.abs(x.hour - h), 24 - Math.abs(x.hour - h)) <= 1).map(x => Number(x.r));
          const v = near.length >= 3 ? Math.min(2.2, Math.max(0.8, median(near))) : null;
          table[weekend ? 'we' : 'wd'].push(v == null ? null : Math.round(v * 100) / 100);
          table[weekend ? 'n_we' : 'n_wd'].push(near.length);
        }
      }
      app.locals.trafficTable = table;
    } catch (err) {
      console.error('Traffic table:', err.message);
    }
  }
  setTimeout(rebuildTraffic, 5000);
  setInterval(rebuildTraffic, 10 * 60 * 1000);

  // ---------- места водителей ----------

  app.post('/api/places/list', member(async (req, res, deviceId) => {
    const lat = Number(req.body.lat), lon = Number(req.body.lon);
    if (!validPoint(lat, lon)) return res.json({ ok: true, places: [] });
    const rows = (await pool.query(
      `SELECT p.id, p.type, p.name, p.note, p.lat, p.lon, p.device_id, p.hours, p.price,
              FLOOR(EXTRACT(EPOCH FROM NOW() - GREATEST(p.created, MAX(v.at) FILTER (WHERE v.good))) / 86400) AS confirmed_age,
              COUNT(v.*) FILTER (WHERE v.good) AS up,
              COUNT(v.*) FILTER (WHERE NOT v.good) AS down,
              BOOL_OR(v.device_id = $5 AND v.good) AS my_up,
              BOOL_OR(v.device_id = $5 AND NOT v.good) AS my_down
       FROM places p LEFT JOIN place_votes v ON v.place_id = p.id
       WHERE NOT p.hidden AND p.lat BETWEEN $1 AND $2 AND p.lon BETWEEN $3 AND $4
       GROUP BY p.id ORDER BY p.created DESC LIMIT 500`,
      [lat - 0.27, lat + 0.27, lon - 0.4, lon + 0.4, deviceId]
    )).rows;
    res.json({
      ok: true,
      places: rows
        .map(r => ({
          id: Number(r.id), type: r.type, name: r.name, note: r.note, lat: r.lat, lon: r.lon,
          up: Number(r.up), down: Number(r.down), mine: r.device_id === deviceId,
          hours: r.hours || '', price: r.price || '',
          // Сколько дней назад место подтверждали (добавили или поставили «советую»).
          confirmed_days: r.confirmed_age == null ? null : Math.max(0, Number(r.confirmed_age)),
          vote: r.my_up ? 1 : r.my_down ? -1 : 0
        }))
    });
  }));

  app.post('/api/places/add', member(async (req, res, deviceId) => {
    const type = req.body.type;
    const lat = Number(req.body.lat), lon = Number(req.body.lon);
    const name = cleanText(req.body.name, 60);
    const note = cleanText(req.body.note, 200).replace(/https?:\/\/\S+|www\.\S+/gi, '…');
    const hours = cleanText(req.body.hours, 40);
    const price = cleanText(req.body.price, 40);
    if (!PLACE_TYPES.includes(type) || !validPoint(lat, lon) || !name) {
      return res.json({ ok: false, message: 'Укажите тип и название' });
    }
    if (tooOften('place:' + deviceId, 10, 24 * 3600 * 1000)) {
      return res.json({ ok: false, message: 'Не больше 10 мест в сутки' });
    }
    const r = await pool.query(
      'INSERT INTO places (device_id, type, name, note, lat, lon, hours, price) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
      [deviceId, type, name, note, lat, lon, hours, price]
    );
    // Автор — сразу «советую».
    await pool.query('INSERT INTO place_votes (place_id, device_id, good) VALUES ($1, $2, true)', [r.rows[0].id, deviceId]);
    res.json({ ok: true, id: Number(r.rows[0].id) });
  }));

  // vote: 1 — советую, -1 — не советую, 0 — убрать свой голос.
  app.post('/api/places/vote', member(async (req, res, deviceId) => {
    const id = parseInt(req.body.id, 10);
    const vote = Number(req.body.vote);
    if (!(await pool.query('SELECT 1 FROM places WHERE id = $1 AND NOT hidden', [id])).rows.length) {
      return res.json({ ok: false, message: 'Места уже нет' });
    }
    if (vote === 0) {
      await pool.query('DELETE FROM place_votes WHERE place_id = $1 AND device_id = $2', [id, deviceId]);
    } else {
      await pool.query(
        `INSERT INTO place_votes (place_id, device_id, good, at) VALUES ($1, $2, $3, NOW())
         ON CONFLICT (place_id, device_id) DO UPDATE SET good = $3, at = NOW()`,
        [id, deviceId, vote > 0]
      );
    }
    res.json({ ok: true });
  }));

  // Любой подписчик может подтвердить, что места уже нет. Удаление сохраняется в базе.
  app.post('/api/places/delete', member(async (req, res, deviceId) => {
    const id = Number(req.body.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.json({ ok: false });
    // «Ваши точки» удаляет только автор (и администратор — в админке).
    const r = await pool.query('UPDATE places SET hidden = true WHERE id = $1 AND device_id = $2 AND NOT hidden', [id, deviceId]);
    res.json({ ok: r.rowCount > 0, message: r.rowCount > 0 ? undefined : 'Удалить может только тот, кто добавил' });
  }));

  // ---------- аэропорт ----------

  // Приложение пингует, только пока телефон на стоянке такси у аэропорта.
  app.post('/api/airport/ping', member(async (req, res, deviceId) => {
    await pool.query(
      `INSERT INTO airport_presence (device_id, last_seen) VALUES ($1, NOW())
       ON CONFLICT (device_id) DO UPDATE SET last_seen = NOW()`,
      [deviceId]
    );
    res.json({ ok: true });
  }));

  // Водитель в аэропорту открыл «Ожидание в очереди» (или свернул Яндекс Про с этой строкой).
  app.post('/api/airport/queue', member(async (req, res, deviceId) => {
    if (tooOften('aq:' + deviceId, 40, 3600 * 1000)) return res.json({ ok: false });
    const list = Array.isArray(req.body.readings) ? req.body.readings.slice(0, 3) : [];
    for (const r of list) {
      if (!['econom', 'comfort', 'comfortplus'].includes(r.tariff)) continue;
      const wait = Number.isInteger(r.wait_min) && r.wait_min >= 0 && r.wait_min <= 720 ? r.wait_min : null;
      const from = Number.isInteger(r.place_from) && r.place_from > 0 && r.place_from < 1000 ? r.place_from : null;
      const to = Number.isInteger(r.place_to) && r.place_to >= (from || 0) && r.place_to < 1000 ? r.place_to : from;
      if (wait == null && from == null) continue;
      // Свёрнутый виджет даёт только время — место оставляем прежним, если оно свежее.
      await pool.query(
        `INSERT INTO airport_queue (device_id, tariff, wait_min, place_from, place_to, at) VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (device_id, tariff) DO UPDATE SET wait_min = COALESCE($3, airport_queue.wait_min),
           place_from = CASE WHEN $4::int IS NULL AND airport_queue.at > NOW() - INTERVAL '30 minutes' THEN airport_queue.place_from ELSE $4 END,
           place_to = CASE WHEN $5::int IS NULL AND airport_queue.at > NOW() - INTERVAL '30 minutes' THEN airport_queue.place_to ELSE $5 END,
           at = NOW()`,
        [deviceId, r.tariff, wait, from, to]);
    }
    if (req.body.raw) {
      await pool.query('INSERT INTO airport_queue_raw (text) VALUES ($1)', [cleanText(req.body.raw, 3000)]);
      await pool.query('DELETE FROM airport_queue_raw WHERE id NOT IN (SELECT id FROM airport_queue_raw ORDER BY id DESC LIMIT 20)');
    }
    res.json({ ok: true });
  }));

  /**
   * Сводка очереди по тарифам за последние 30 минут. Длина очереди ≈ самое дальнее место
   * среди свежих отметок (кто встал последним — в конце); ожидание — у той же отметки.
   */
  async function queueSummary() {
    const rows = (await pool.query(
      `SELECT tariff, wait_min, place_from, place_to, EXTRACT(EPOCH FROM NOW() - at) / 60 AS age
       FROM airport_queue WHERE at > NOW() - INTERVAL '30 minutes'`)).rows;
    const out = {};
    for (const t of ['econom', 'comfort', 'comfortplus']) {
      const mine = rows.filter(r => r.tariff === t);
      if (!mine.length) { out[t] = null; continue; }
      const withPlace = mine.filter(r => r.place_to != null).sort((a, b) => b.place_to - a.place_to);
      const top = withPlace[0] || mine.sort((a, b) => a.age - b.age)[0];
      out[t] = {
        cars_from: top.place_from, cars_to: top.place_to, wait_min: top.wait_min,
        // Возраст именно этой отметки, а не самой свежей у любого водителя.
        age_min: Math.round(Number(top.age)), drivers: mine.length
      };
    }
    return out;
  }

  app.post('/api/airport/status', member(async (req, res) => {
    const q = await pool.query(
      `SELECT COUNT(*) AS n FROM airport_presence WHERE last_seen > NOW() - ($1 || ' minutes')::INTERVAL`,
      [String(AIRPORT_QUEUE_MINUTES)]
    );
    res.json({ ok: true, queue: Number(q.rows[0].n), taxi_queue: await queueSummary(), flights: await airportBoard.flights() });
  }));

  // ---------- табло прилётов (см. airport.js) ----------

  const airportBoard = require('./airport')(pool);
  // Открыто: только состояние источников, без ключей и без самих рейсов.
  app.get('/api/airport/board-status', (req, res) => res.json(airportBoard.status()));

  // ---------- общий геокодер (см. geocoder.js) ----------

  const geocoder = require('./geocoder')(pool);
  app.locals.routeStats = require('./offer-routing')(app, { member, tooOften, geocoder, pool });
  // Разведчик (scout.js) — только для доставки: такси радар берёт с сайта Яндекса, а доставку сайт не отдаёт,
  // её читает телефон-разведчик в Яндекс Go. Водители без «Доставки» к нему не обращаются.
  app.locals.scoutStats = require('./scout')(app, { member, escapeHtml, pool });

  // События (концерты, матчи): /admin/events и /api/events/list.
  require('./events')(app, pool, { member, escapeHtml, geocoder });

  // Цена заказа по тексту снимка — для iPhone (фоновое действие «Быстрых команд»).
  require('./order_price')(app, {
    member, geocoder, clientSummary, phoneHash, tooOften,
    getTraffic: () => app.locals.trafficTable || null
  });

  app.post('/api/geocode', member(async (req, res, deviceId) => {
    // Одна карточка — 2–5 адресов; 200 за 10 минут хватит с запасом.
    if (tooOften('geo:' + deviceId, 200, 10 * 60 * 1000)) {
      return res.json({ ok: false, message: 'Слишком часто' });
    }
    const q = cleanText(req.body.q, 300);
    const r = await geocoder.lookup(q);
    if (!r) return res.json({ ok: false, message: 'Геокодер недоступен' });
    res.json({ ok: true, ...r });
  }));

  // Что по координатам (улица, дом, район) — для подсказки «рядом +35: Ботаника, ул. Дечебал 44».
  app.post('/api/geocode/reverse', member(async (req, res, deviceId) => {
    if (tooOften('grev:' + deviceId, 30, 10 * 60 * 1000)) return res.json({ ok: false, message: 'Слишком часто' });
    const place = await geocoder.reverse(Number(req.body.lat), Number(req.body.lon));
    if (!place) return res.json({ ok: false, message: 'Геокодер недоступен' });
    res.json({ ok: true, ...place });
  }));

  // Поиск адреса на карте: до 6 вариантов, ближайшие к водителю первыми.
  app.post('/api/geocode/search', member(async (req, res, deviceId) => {
    if (tooOften('gsearch:' + deviceId, 40, 10 * 60 * 1000)) {
      return res.json({ ok: false, message: 'Слишком часто' });
    }
    const list = await geocoder.search(cleanText(req.body.q, 300), { lat: Number(req.body.lat), lon: Number(req.body.lon) });
    if (!list) return res.json({ ok: false, message: 'Геокодер недоступен' });
    res.json({ ok: true, results: list });
  }));

  app.post('/api/geocode/miss', member(async (req, res, deviceId) => {
    if (tooOften('miss:' + deviceId, 60, 10 * 60 * 1000)) return res.json({ ok: false });
    await geocoder.miss(cleanText(req.body.q, 300));
    res.json({ ok: true });
  }));

  // Точка, где водитель забрал или высадил пассажира. Кто прислал — не храним.
  app.post('/api/geocode/learn', member(async (req, res, deviceId) => {
    if (tooOften('learn:' + deviceId, 30, 60 * 60 * 1000)) return res.json({ ok: false });
    const r = await geocoder.learn(cleanText(req.body.q, 300), Number(req.body.lat), Number(req.body.lon));
    res.json({ ok: r === 'ok', result: r });
  }));

  // ---------- точность цен: наш расчёт против Яндекса ----------

  const tripMember = handler => member(async (req, res, deviceId) => {
    if (!await tripTables) return res.status(503).json({ ok: false });
    return handler(req, res, deviceId);
  });
  // Ensure extensions to trip_reports run after the base table exists, including on a new server.
  const tripTables = require('./trips')(app, pool, { member: tripMember, escapeHtml, baseTables });
  const tripKey = b => typeof b.client_id === 'string' && /^[\w-]{8,40}$/.test(b.client_id) ? b.client_id : null;
  const bani = (value, max = 2_000_000) => Number.isSafeInteger(value) && value >= 0 && value <= max;
  const num = (v, min, max) => {
    if (v == null || v === '' || typeof v !== 'number' && typeof v !== 'string') return null;
    const x = Number(v);
    return Number.isFinite(x) && x >= min && x <= max ? x : null;
  };

  // Поездка началась: наш расчёт с карточки и что показал навигатор Яндекса.
  app.post('/api/trips/start', tripMember(async (req, res, deviceId) => {
    const b = req.body;
    const clientId = tripKey(b);
    if (b.receipt === true && !clientId) return res.json({ ok: false });
    // Existing installations have a NOT NULL column. Zero is internal only; mine exposes null.
    const estPrice = b.receipt === true && b.est_price == null ? 0 : num(b.est_price, 1, 20000);
    if (!Number.isInteger(estPrice)) return res.json({ ok: false });
    // client_id — номер поездки от телефона: телефон может прислать начало повторно
    // (очередь при плохой связи) — второй раз не записываем. at — когда это было на самом деле.
    const at = num(b.at, Date.now() - 3 * 86400e3, Date.now() + 60e3);
    const find = async () => (await pool.query(
      'SELECT id FROM trip_reports WHERE device_id = $1 AND client_id = $2', [deviceId, clientId])).rows[0];
    if (clientId) {
      const old = await find();
      if (old) return res.json({ ok: true, id: String(old.id) });
    }
    if (tooOften('trip:' + deviceId, 20, 60 * 60 * 1000)) return res.status(429).json({ ok: false });
    const r = await pool.query(
      `INSERT INTO trip_reports (tariff, stops, surge, est_price, est_km, est_min, nav_km, nav_min, nav_price, device_id, route_from, route_to, client_id, created)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, COALESCE(to_timestamp($14 / 1000.0) AT TIME ZONE 'UTC', NOW()))
       ON CONFLICT (device_id, client_id) WHERE client_id IS NOT NULL DO NOTHING RETURNING id`,
      [cleanText(b.tariff, 20) || '?', Math.round(num(b.stops, 0, 10) || 0), Math.round(num(b.surge, 0, 5000) || 0), estPrice,
        num(b.est_km, 0, 1000) || 0, num(b.est_min, 0, 1000) || 0,
        num(b.nav_km, 0, 1000), num(b.nav_min, 0, 1000), Math.round(num(b.nav_price, 1, 20000)) || null,
        // Для «Моих поездок» водителя (адреса хранятся 60 дней, см. trips.js).
        deviceId, cleanText(b.from, 120) || null, cleanText(b.to, 120) || null, clientId, at]
    );
    const saved = r.rows[0] || (clientId && await find());
    res.json(saved ? { ok: true, id: String(saved.id) } : { ok: false });
  }));

  // Поездка закончилась: цена, км и минуты, которые показал Яндекс Про.
  app.post('/api/trips/finish', tripMember(async (req, res, deviceId) => {
    const b = req.body;
    const clientId = tripKey(b);
    const receipt = b.receipt === true;
    const moneyFields = ['yandex_bani', 'income_bani', 'received_bani', 'meter_bani', 'pro_bonus_bani', 'options_bani'];
    if (receipt) {
      if (!clientId || moneyFields.some(k => b[k] != null && !bani(b[k])) ||
          (b.received_bani != null && b.received_bani !== b.income_bani) ||
          (b.payment != null && !['', 'cash', 'card'].includes(b.payment))) return res.json({ ok: false });
    } else if (moneyFields.some(k => b[k] != null)) return res.json({ ok: false });
    if (clientId) {
      // Из очереди телефона: могло прийти и через сутки — ищем поездку по её номеру.
      const at = num(b.at, Date.now() - 3 * 86400e3, Date.now() + 60e3);
      // Old clients understand only a positive, confirmed whole-lei passenger price.
      const real = receipt ? (b.received_bani != null && b.yandex_bani > 0 ? Math.round(b.yandex_bani / 100) || null : null)
        : Math.round(num(b.real_price, 1, 20000)) || null;
      const done = await pool.query(
        `UPDATE trip_reports SET real_price = $3, real_min = $4, note = $5,
           receipt = $7, yandex_bani = $8, income_bani = $9,
           received_bani = CASE WHEN received_manual THEN received_bani ELSE $14 END,
           meter_bani = $10, pro_bonus_bani = $11, options_bani = $12, payment = $13,
           finished = COALESCE(to_timestamp($6 / 1000.0) AT TIME ZONE 'UTC', NOW())
         WHERE device_id = $1 AND client_id = $2 AND finished IS NULL`,
        [deviceId, clientId, real, num(b.real_min, 0, 1000), cleanText(b.note, 40) || null, at,
          receipt, b.yandex_bani ?? null, b.income_bani ?? null, b.meter_bani ?? null,
          b.pro_bonus_bani ?? null, b.options_bani ?? null, receipt && b.payment || null, b.received_bani ?? null]);
      if (done.rowCount) return res.json({ ok: true });
      const replay = await pool.query(
        'SELECT id FROM trip_reports WHERE device_id = $1 AND client_id = $2 AND finished IS NOT NULL',
        [deviceId, clientId]);
      return res.json({ ok: replay.rows.length > 0 });
    }
    await pool.query(
      `UPDATE trip_reports SET real_price = $2, real_km = $3, real_min = $4, note = $5, finished = NOW()
       WHERE id = $1 AND finished IS NULL AND created > NOW() - INTERVAL '6 hours' AND (device_id IS NULL OR device_id = $6)`,
      // note — «маршрут менялся», «завершён не у Б»: такие поездки в среднюю ошибку не идут.
      [parseInt(b.id, 10) || 0, num(b.real_price, 1, 20000), num(b.real_km, 0, 1000), num(b.real_min, 0, 1000),
        cleanText(b.note, 40) || null, deviceId]
    );
    res.json({ ok: true });
  }));

  // Only the driver's amount can be edited. Preserve all receipt readings, including zero.
  app.post('/api/trips/received', tripMember(async (req, res, deviceId) => {
    const id = tripKey(req.body);
    const received = req.body.received_bani;
    if (!id || !bani(received, 10_000_000)) return res.json({ ok: false });
    const edited = await pool.query(
      `UPDATE trip_reports SET received_bani = $3, received_manual = true
       WHERE device_id = $1 AND client_id = $2 AND finished IS NOT NULL`,
      [deviceId, id, received]);
    res.json({ ok: edited.rowCount === 1 });
  }));

  // Раз в сутки сами ищем ненайденные адреса в OpenStreetMap (отели, кафе, ТЦ).
  setTimeout(() => geocoder.autoResolveMisses().catch(() => {}), 2 * 60e3).unref();
  setInterval(() => geocoder.autoResolveMisses().catch(() => {}), 24 * 3600e3).unref();

  // Открыто: счётчики без ключей и без адресов.
  app.get('/api/geocode-status', async (req, res) => {
    try {
      res.json(await geocoder.status());
    } catch (err) {
      res.status(500).json({ error: 'status failed' });
    }
  });

  // ---------- админка ----------

  app.get('/admin/community', async (req, res) => {
    try {
      const messages = (await pool.query(
        `SELECT m.id, m.device_id, m.nickname, m.text, m.created, m.deleted, u.muted, u.is_admin
         FROM chat_messages m LEFT JOIN chat_users u ON u.device_id = m.device_id
         ORDER BY m.id DESC LIMIT 100`
      )).rows;
      const reports = (await pool.query(
        'SELECT id, device_id, type, lat, lon, created, expires, votes_no FROM road_reports WHERE (expires IS NULL OR expires > NOW()) ORDER BY created DESC LIMIT 200'
      )).rows;
      const tagStats = (await pool.query(
        'SELECT tag, COUNT(*) AS n, COUNT(DISTINCT phone_hash) AS phones FROM client_tags GROUP BY tag ORDER BY n DESC'
      )).rows;
      const queue = (await pool.query(
        `SELECT COUNT(*) AS n FROM airport_presence WHERE last_seen > NOW() - ($1 || ' minutes')::INTERVAL`,
        [String(AIRPORT_QUEUE_MINUTES)]
      )).rows[0].n;
      const fmt = d => new Date(d).toLocaleString('ru-RU', { timeZone: 'Europe/Chisinau' });
      const taxiQueue = await queueSummary();
      const queueRaw = (await pool.query('SELECT text, at FROM airport_queue_raw ORDER BY id DESC LIMIT 10')).rows;
      const btn = 'border:none;padding:4px 8px;border-radius:4px;color:#fff;cursor:pointer;';
      const addr = await geocoder.adminData();
      const lei = v => v == null ? '—' : `${Math.round(Number(v))} L`;

      const missRows = addr.misses.map(m => `
        <tr>
          <td>${escapeHtml(m.text)}<br><a href="https://yandex.ru/maps/?text=${encodeURIComponent('Кишинёв ' + m.text)}" target="_blank" style="font-size:12px;">искать на карте</a></td>
          <td>${escapeHtml(m.n)}</td>
          <td style="white-space:nowrap;">${escapeHtml(fmt(m.last_seen))}</td>
          <td style="white-space:nowrap;">
            <form method="POST" action="/admin/community/address" style="display:inline;">
              <input type="hidden" name="q" value="${escapeHtml(m.text)}">
              <input type="text" name="point" placeholder="Настоящий адрес или 47.0105, 28.8638" style="width:230px;">
              <button name="action" value="set" style="${btn}background:#38a169;">Сохранить</button>
              <button name="action" value="auto" style="${btn}background:#3182ce;" title="Поискать этот текст у Яндекса и в OpenStreetMap">Найти сам</button>
              <button name="action" value="dismiss" style="${btn}background:#718096;">Скрыть</button>
            </form>
          </td>
        </tr>`).join('');
      const pointRows = addr.points.map(p => `
        <tr>
          <td>${escapeHtml(p.q)}</td>
          <td><a href="https://yandex.ru/maps/?pt=${p.lon},${p.lat}&z=17" target="_blank">${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</a></td>
          <td>${p.source === 'admin' ? 'админ' : `поездки: ${escapeHtml(p.n)}`}</td>
          <td>
            <form method="POST" action="/admin/community/address" style="display:inline;">
              <input type="hidden" name="q" value="${escapeHtml(p.q)}">
              <button name="action" value="remove" style="${btn}background:#e53e3e;">Удалить</button>
            </form>
          </td>
        </tr>`).join('');
      const countLine = addr.counts.map(c => `${c.source === 'admin' ? 'от админа' : 'с поездок'}: ${c.total}` +
        (c.source === 'gps' ? ` (подтверждено 2+ поездками: ${c.confirmed})` : '')).join(' · ');

      const chatRows = messages.map(m => `
        <tr style="${m.deleted ? 'opacity:.4' : ''}">
          <td style="white-space:nowrap;">${escapeHtml(fmt(m.created))}</td>
          <td><b>${escapeHtml(m.nickname)}</b>${m.is_admin ? ' <span style="color:#d69e2e;">★ админ</span>' : ''}${m.muted ? ' <span style="color:#e53e3e;">(заглушён)</span>' : ''}<br><code style="font-size:11px;">${escapeHtml(m.device_id)}</code></td>
          <td>${escapeHtml(m.text)}</td>
          <td style="white-space:nowrap;">
            <form method="POST" action="/admin/community/chat" style="display:inline;">
              <input type="hidden" name="id" value="${escapeHtml(m.id)}">
              <input type="hidden" name="device_id" value="${escapeHtml(m.device_id)}">
              ${m.deleted ? '' : `<button name="action" value="delete" style="${btn}background:#718096;">Удалить</button>`}
              ${m.is_admin
                ? `<button name="action" value="unadmin" style="${btn}background:#718096;">Снять админа</button>`
                : `<button name="action" value="admin" style="${btn}background:#d69e2e;" onclick="return confirm('Сделать этого водителя админом чата?')">Сделать админом</button>`}
              ${m.muted
                ? `<button name="action" value="unmute" style="${btn}background:#38a169;">Разрешить писать</button>`
                : `<button name="action" value="mute" style="${btn}background:#e53e3e;" onclick="return confirm('Запретить этому водителю писать в чат?')">Заглушить</button>`}
            </form>
          </td>
        </tr>`).join('');

      const reportRows = reports.map(r => `
        <tr>
          <td>${escapeHtml(r.type)}</td>
          <td><a href="https://yandex.ru/maps/?pt=${r.lon},${r.lat}&z=16" target="_blank">${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}</a></td>
          <td>${escapeHtml(fmt(r.created))}</td>
          <td>${r.expires === null ? 'До удаления' : escapeHtml(fmt(r.expires))}</td>
          <td><code style="font-size:11px;">${escapeHtml(r.device_id)}</code></td>
          <td>
            <form method="POST" action="/admin/community/report" style="display:inline;">
              <input type="hidden" name="id" value="${escapeHtml(r.id)}">
              <button style="${btn}background:#e53e3e;">Убрать</button>
            </form>
          </td>
        </tr>`).join('');

      const reviews = (await pool.query(
        `SELECT phone_hash, device_id, text, created FROM client_reviews ORDER BY created DESC LIMIT 30`
      )).rows;
      const reviewRows = reviews.map(r => `
        <tr>
          <td style="white-space:nowrap;">${escapeHtml(fmt(r.created))}</td>
          <td>${escapeHtml(r.text)}</td>
          <td><code style="font-size:11px;">${escapeHtml(r.device_id)}</code></td>
          <td>
            <form method="POST" action="/admin/community/review" style="display:inline;">
              <input type="hidden" name="phone_hash" value="${escapeHtml(r.phone_hash)}">
              <input type="hidden" name="device_id" value="${escapeHtml(r.device_id)}">
              <button style="${btn}background:#e53e3e;">Удалить</button>
            </form>
          </td>
        </tr>`).join('');
      const placesList = (await pool.query(
        `SELECT p.id, p.type, p.name, p.note, p.lat, p.lon, p.hidden,
                COUNT(v.*) FILTER (WHERE v.good) AS up, COUNT(v.*) FILTER (WHERE NOT v.good) AS down
         FROM places p LEFT JOIN place_votes v ON v.place_id = p.id
         GROUP BY p.id ORDER BY p.created DESC LIMIT 50`
      )).rows;
      const placeRows = placesList.map(p => `
        <tr style="${p.hidden ? 'opacity:.4' : ''}">
          <td>${escapeHtml(p.type)}</td>
          <td><b>${escapeHtml(p.name)}</b><br>${escapeHtml(p.note)}</td>
          <td><a href="https://yandex.ru/maps/?pt=${p.lon},${p.lat}&z=17" target="_blank">карта</a></td>
          <td>${escapeHtml(p.up)} / ${escapeHtml(p.down)}</td>
          <td>${p.hidden ? 'удалено' : `<form method="POST" action="/admin/community/place" style="display:inline;">
            <input type="hidden" name="id" value="${escapeHtml(p.id)}">
            <button style="${btn}background:#e53e3e;">Удалить</button></form>`}</td>
        </tr>`).join('');
      const tagRows = tagStats.map(t => `<li>${escapeHtml((CLIENT_TAGS[t.tag] || {}).label || t.tag)}: ${t.n} отметок, ${t.phones} номеров</li>`).join('');
      const notice = req.query.msg ? `<p style="background:#ebf8ff;padding:10px;border-radius:6px;">${escapeHtml(req.query.msg)}</p>` : '';

      res.send(`<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Сообщество — Taxi Radar</title>
        <style>
          body { font-family: sans-serif; background: #f0f2f5; padding: 25px; margin: 0; }
          .card { background: #fff; border-radius: 10px; padding: 20px; max-width: 1150px; margin: 0 auto 20px; box-shadow: 0 4px 12px rgba(0,0,0,0.06); }
          table { width: 100%; border-collapse: collapse; } td, th { padding: 8px; border-bottom: 1px solid #edf2f7; font-size: 14px; text-align: left; vertical-align: top; }
          th { background: #2b6cb0; color: #fff; } input[type=text] { padding: 6px; width: 260px; }
        </style></head><body>
        ${require('./admin_nav').adminNav('/admin/community')}
        ${notice ? `<div class="card">${notice}</div>` : ''}
        <div class="card"><h2>📍 Адреса, которые не нашлись (${addr.misses.length})</h2>
          <p style="font-size:13px;color:#4a5568;">Эти адреса не нашлись — цена по ним не показывалась. Впишите рядом настоящий адрес («Mitropolit Varlaam 7») или координаты с карты и нажмите «Сохранить» — дальше адрес будет находиться у всех. «Найти сам» — поискать этот текст у Яндекса и в OpenStreetMap (там есть отели, кафе, ТЦ). Бессмысленный текст (не адрес) — «Скрыть».</p>
          <div class="admin-table" tabindex="0" role="region" aria-label="Ненайденные адреса"><table><tr><th>Адрес с карточки</th><th>Раз</th><th>Последний</th><th></th></tr>${missRows || '<tr><td colspan="4">Все адреса находятся 👍</td></tr>'}</table></div>
          <h3 style="margin-top:20px;">Свои точки адресов ${countLine ? `<span style="font-weight:normal;font-size:13px;">— ${escapeHtml(countLine)}</span>` : ''}</h3>
          <form method="POST" action="/admin/community/address" style="margin-bottom:10px;">
            <input type="text" name="q" placeholder="Адрес, как на карточке заказа">
            <input type="text" name="point" placeholder="47.0105, 28.8638" style="width:150px;">
            <button name="action" value="set" style="${btn}background:#38a169;">Добавить точку</button>
          </form>
          <div class="admin-table" tabindex="0" role="region" aria-label="Свои точки адресов"><table><tr><th>Адрес</th><th>Точка</th><th>Откуда</th><th></th></tr>${pointRows || '<tr><td colspan="4">Пока нет</td></tr>'}</table></div>
        </div>
        <div class="card"><h2>🚕 Поездки и точность цены</h2><p>Перенесены на вкладку <a href="/admin/trips">«Поездки»</a>.</p></div>
        <div class="card"><h2>✈️ Аэропорт</h2><p>Сейчас в очереди водителей радара: <b>${escapeHtml(queue)}</b></p>
          ${(() => {
            const names = { econom: 'Эконом', comfort: 'Комфорт', comfortplus: 'Комфорт+' };
            return '<p>' + Object.entries(taxiQueue).map(([k, v]) => `${names[k]}: ${v ? `место ${v.cars_from ?? '?'}–${v.cars_to ?? '?'}, ожидание ${v.wait_min ?? '?'} мин, ${v.age_min} мин назад (${v.drivers} вод.)` : 'нет свежих данных'}`).join('<br>') + '</p>';
          })()}
          <h3>Тексты экрана очереди (последние)</h3>
          <p style="font-size:13px;color:#4a5568;">Что радар видел на экране «Ожидание в очереди» — по ним проверяем, правильно ли читаются цифры.</p>
          <div class="admin-table" tabindex="0" role="region" aria-label="События очереди"><table><tr><th>Когда</th><th>Текст</th></tr>${queueRaw.map(r => `<tr><td style="white-space:nowrap;">${escapeHtml(fmt(r.at))}</td><td style="font-size:12px;">${escapeHtml(r.text)}</td></tr>`).join('') || '<tr><td colspan="2">Пока не было</td></tr>'}</table></div>
        </div>
        <div class="card"><h2>👤 Клиенты</h2>
          <p>Номера в базе не хранятся — только зашифрованные отпечатки. Проверить или очистить номер можно, только введя его.</p>
          <ul>${tagRows || '<li>Отметок пока нет</li>'}</ul>
          <form method="POST" action="/admin/community/client" style="margin-top:10px;">
            <input type="text" name="phone" placeholder="+37378123456">
            <button name="action" value="check" style="${btn}background:#3182ce;">Проверить</button>
            <button name="action" value="clear" style="${btn}background:#e53e3e;" onclick="return confirm('Удалить все отметки этого номера?')">Очистить номер</button>
          </form>
          <form method="POST" action="/admin/community/client" style="margin-top:10px;">
            <input type="text" name="phone" placeholder="+37378123456 или 078123456">
            <select name="tag" style="padding:6px;">
              ${Object.entries(CLIENT_TAGS).map(([k, v]) => `<option value="${k}">${escapeHtml(v.label)}</option>`).join('')}
            </select>
            <button name="action" value="tag" style="${btn}background:#d69e2e;">Добавить метку от админа</button>
            <div style="font-size:12px;color:#718096;margin-top:4px;">Метка от админа видна водителям сразу, без правила «минимум 2 водителя». Удобно проверить на своём номере.</div>
          </form>
          <form method="POST" action="/admin/community/client" style="margin-top:10px;">
            <input type="text" name="device_id" placeholder="ID устройства водителя">
            <button name="action" value="clear_device" style="${btn}background:#e53e3e;" onclick="return confirm('Удалить все отметки, которые поставил этот водитель?')">Удалить все его отметки</button>
          </form>
        </div>
        <div class="card"><h2>✍ Отзывы о клиентах (последние 30)</h2>
          <p style="font-size:13px;color:#4a5568;">Водители видят отзыв сразу. Удаляйте оскорбления, личные данные и всё, что не о поездке.</p>
          <div class="admin-table" tabindex="0" role="region" aria-label="Отзывы о клиентах"><table><tr><th>Когда</th><th>Отзыв</th><th>Кто</th><th></th></tr>${reviewRows || '<tr><td colspan="4">Отзывов пока нет</td></tr>'}</table></div>
        </div>
        <div class="card"><h2>🚦 Общие пробки (по поездкам всех водителей)</h2>
          ${(() => {
            const t = req.app.locals.trafficTable;
            if (!t || !t.total) return '<p>Примеров пока нет — их присылают версии 1.16 и новее.</p>';
            const cell = (v, n) => v == null ? `<span style="color:#a0aec0;">— (${n})</span>` : `<b>×${v.toFixed(2)}</b> <span style="color:#718096;font-size:12px;">(${n})</span>`;
            const rows = Array.from({ length: 24 }, (_, h) => `<tr><td>${h}:00</td><td>${cell(t.wd[h], t.n_wd[h])}</td><td>${cell(t.we[h], t.n_we[h])}</td></tr>`).join('');
            return `<p style="font-size:13px;color:#4a5568;">Во сколько раз поездка дольше, чем по пустым дорогам. В скобках — сколько поездок (этот час ±1, за 60 дней). Нужно минимум 3. Всего примеров: <b>${t.total}</b>.</p>
              <div class="admin-table" tabindex="0" role="region" aria-label="Пробки по часам"><table><tr><th>Час</th><th>Будни</th><th>Выходные</th></tr>${rows}</table></div>`;
          })()}
        </div>
        <div class="card"><h2>📍 Места водителей (последние 50)</h2>
          <div class="admin-table" tabindex="0" role="region" aria-label="Места"><table><tr><th>Тип</th><th>Название и заметка</th><th>Где</th><th>👍/👎</th><th></th></tr>${placeRows || '<tr><td colspan="5">Мест пока нет</td></tr>'}</table></div>
        </div>
        <div class="card"><h2>🗺 Метки на дороге (активные: ${reports.length})</h2>
          <div class="admin-table" tabindex="0" role="region" aria-label="Дорожные метки"><table><tr><th>Тип</th><th>Где</th><th>Поставлена</th><th>До</th><th>Кто</th><th></th></tr>${reportRows || '<tr><td colspan="6">Нет активных меток</td></tr>'}</table></div>
        </div>
        <div class="card"><h2>💬 Чат (последние 100)</h2>
          <div class="admin-table" tabindex="0" role="region" aria-label="Чат"><table><tr><th>Время</th><th>Кто</th><th>Сообщение</th><th></th></tr>${chatRows || '<tr><td colspan="4">Сообщений пока нет</td></tr>'}</table></div>
        </div>
        <script>
          // Длинные таблицы свёрнуты: видно 2 строки, остальное — кнопкой «Развернуть».
          document.querySelectorAll('table').forEach(t => {
            const rows = [...t.querySelectorAll('tr')].filter(r => !r.querySelector('th'));
            if (rows.length <= 3) return;
            const hide = on => rows.slice(2).forEach(r => r.style.display = on ? 'none' : '');
            const b = document.createElement('button');
            b.style.cssText = 'margin-top:8px;border:0;padding:8px 14px;border-radius:6px;background:#2b6cb0;color:#fff;cursor:pointer;font-weight:bold;';
            let folded = true;
            const label = () => b.textContent = folded ? 'Развернуть — ещё ' + (rows.length - 2) : 'Свернуть';
            b.onclick = () => { folded = !folded; hide(folded); label(); };
            hide(true); label();
            (t.closest('.admin-table') || t).after(b);
          });
        </script>
      </body></html>`);
    } catch (err) {
      console.error(err);
      res.status(500).send('Ошибка загрузки');
    }
  });

  app.post('/admin/community/chat', async (req, res) => {
    const { id, device_id, action } = req.body;
    try {
      if (action === 'delete') await pool.query('UPDATE chat_messages SET deleted = true WHERE id = $1', [parseInt(id, 10)]);
      if (action === 'mute') await pool.query('UPDATE chat_users SET muted = true WHERE device_id = $1', [device_id]);
      if (action === 'unmute') await pool.query('UPDATE chat_users SET muted = false WHERE device_id = $1', [device_id]);
      if (action === 'admin') await pool.query('UPDATE chat_users SET is_admin = true, muted = false WHERE device_id = $1', [device_id]);
      if (action === 'unadmin') await pool.query('UPDATE chat_users SET is_admin = false WHERE device_id = $1', [device_id]);
    } catch (err) {
      console.error(err);
    }
    res.redirect('/admin/community');
  });

  app.post('/admin/community/address', async (req, res) => {
    const { action } = req.body;
    const q = cleanText(req.body.q, 300);
    let msg = '';
    try {
      if (!q) {
        msg = 'Нужен адрес';
      } else if (action === 'set' || action === 'auto') {
        // В поле — координаты, обычный адрес («Mitropolit Varlaam 7») или пусто (= «Найти сам»).
        const text = String(req.body.point || '').trim();
        const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/);
        let lat = NaN, lon = NaN, how = '';
        if (m && action === 'set') {
          lat = Number(m[1]); lon = Number(m[2]);
          // Скопировали «долгота, широта» (как в ссылках Яндекса) — переставим.
          if (lat < 40 && lon > 40) [lat, lon] = [lon, lat];
        } else {
          const p = await geocoder.findAny(action === 'auto' || !text ? q : text);
          if (p) { lat = p.lat; lon = p.lon; how = ` (нашлось по «${action === 'auto' || !text ? q : text}»)`; }
        }
        if (Number.isNaN(lat)) {
          msg = 'Не нашлось. Впишите настоящий адрес (например «Mitropolit Varlaam 7») или координаты с карты';
        } else if (!(lat > 45 && lat < 49 && lon > 26 && lon < 31)) {
          msg = 'Точка не похожа на Молдову. Пример: 47.0105, 28.8638';
        } else {
          await geocoder.setAdminPoint(q, lat, lon);
          msg = `Точка сохранена: ${q}${how} — ${lat.toFixed(5)}, ${lon.toFixed(5)}`;
        }
      } else if (action === 'remove') {
        await geocoder.removePoint(q);
        msg = 'Точка удалена';
      } else if (action === 'dismiss') {
        await geocoder.dismissMiss(q);
      }
    } catch (err) {
      console.error(err);
      msg = 'Ошибка';
    }
    const back = /^\/admin\/[a-z-]+$/.test(String(req.body.back || '')) ? req.body.back : '/admin/community';
    res.redirect(back + (msg ? '?msg=' + encodeURIComponent(msg) : ''));
  });

  app.post('/admin/community/review', async (req, res) => {
    try {
      await pool.query('DELETE FROM client_reviews WHERE phone_hash = $1 AND device_id = $2', [req.body.phone_hash, req.body.device_id]);
    } catch (err) {
      console.error(err);
    }
    res.redirect('/admin/community?msg=' + encodeURIComponent('Отзыв удалён'));
  });

  app.post('/admin/community/place', async (req, res) => {
    try {
      await pool.query('UPDATE places SET hidden = true WHERE id = $1', [parseInt(req.body.id, 10)]);
    } catch (err) {
      console.error(err);
    }
    res.redirect('/admin/community?msg=' + encodeURIComponent('Место удалено'));
  });

  app.post('/admin/community/report', async (req, res) => {
    try {
      await pool.query('UPDATE road_reports SET expires = NOW() WHERE id = $1', [parseInt(req.body.id, 10)]);
    } catch (err) {
      console.error(err);
    }
    res.redirect('/admin/community');
  });

  app.post('/admin/community/client', async (req, res) => {
    const { action } = req.body;
    let msg = '';
    try {
      if (action === 'clear_device') {
        const r = await pool.query('DELETE FROM client_tags WHERE device_id = $1', [req.body.device_id]);
        const rv = await pool.query('DELETE FROM client_reviews WHERE device_id = $1', [req.body.device_id]);
        msg = `Удалено отметок: ${r.rowCount}, отзывов: ${rv.rowCount}`;
      } else {
        const local = String(req.body.phone || '').replace(/[^\d+]/g, '');
        // Как в приложении: местный номер 0XXXXXXXX — молдавский.
        const phone = cleanPhone(/^0\d{8}$/.test(local) ? '+373' + local.slice(1) : local);
        if (!phone) {
          msg = 'Неверный номер';
        } else if (action === 'tag') {
          if (!CLIENT_TAGS[req.body.tag]) {
            msg = 'Неизвестная метка';
          } else {
            await pool.query(
              `INSERT INTO client_tags (phone_hash, device_id, tag) VALUES ($1, 'admin', $2)
               ON CONFLICT (phone_hash, device_id, tag) DO UPDATE SET created = NOW()`,
              [phoneHash(phone), req.body.tag]
            );
            msg = `Добавлено: ${CLIENT_TAGS[req.body.tag].label}`;
          }
        } else if (action === 'clear') {
          const r = await pool.query('DELETE FROM client_tags WHERE phone_hash = $1', [phoneHash(phone)]);
          const rv = await pool.query('DELETE FROM client_reviews WHERE phone_hash = $1', [phoneHash(phone)]);
          msg = `Удалено отметок: ${r.rowCount}, отзывов: ${rv.rowCount}`;
        } else {
          const rows = (await pool.query(
            'SELECT tag, COUNT(DISTINCT device_id) AS n FROM client_tags WHERE phone_hash = $1 GROUP BY tag',
            [phoneHash(phone)]
          )).rows;
          msg = rows.length
            ? rows.map(r => `${(CLIENT_TAGS[r.tag] || {}).label || r.tag}: ${r.n}`).join(', ')
            : 'Отметок нет';
          const rv = (await pool.query('SELECT text FROM client_reviews WHERE phone_hash = $1 ORDER BY created DESC', [phoneHash(phone)])).rows;
          if (rv.length) msg += ' · Отзывы: ' + rv.map(r => `«${r.text}»`).join(' ');
        }
      }
    } catch (err) {
      console.error(err);
      msg = 'Ошибка';
    }
    res.redirect('/admin/community?msg=' + encodeURIComponent(msg));
  });
};
