const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const { Pool } = require('pg');

const guard = require('./guard');

// Ошибка в одном запросе не должна ронять весь сервер (иначе все водители получают 502).
process.on('unhandledRejection', e => console.error('unhandledRejection:', e && e.stack || e));
process.on('uncaughtException', e => console.error('uncaughtException:', e && e.stack || e));
const signing = require('./signing');

const app = express();
// Railway ставит один прокси перед приложением: берём IP клиента из X-Forwarded-For.
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
// API вызывает Android-приложение, а не браузер, — CORS нужен только ему.
app.use('/api', cors());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }
});

const TRIAL_HOURS = 168; // 7 дней

async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_keys (
        key_code VARCHAR(50) PRIMARY KEY,
        duration_hours REAL,
        type VARCHAR(50),
        created TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS devices (
        device_id VARCHAR(100) PRIMARY KEY,
        key_code VARCHAR(50),
        expires TIMESTAMP,
        last_seen TIMESTAMP,
        status VARCHAR(20),
        type VARCHAR(50)
      );
      CREATE TABLE IF NOT EXISTS trial_history (
        device_id VARCHAR(100) PRIMARY KEY
      );
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS device_info VARCHAR(150);
      -- Страна (по сети телефона) и вход в Яндекс для надбавки (с 2.6.8): сайт какой страны и сколько аккаунтов работает.
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS country VARCHAR(4);
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS ya_region VARCHAR(4);
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS ya_accounts INT;
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS ya_ok INT;
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS ya_err VARCHAR(40);
      -- Когда устройство впервые появилось на сервере: код друга можно ввести только в первые дни.
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS first_seen TIMESTAMP NOT NULL DEFAULT NOW();
      CREATE TABLE IF NOT EXISTS referrals (
        device_id VARCHAR(100) PRIMARY KEY,
        code VARCHAR(12) UNIQUE NOT NULL,
        referred_by VARCHAR(12),
        rewarded BOOLEAN NOT NULL DEFAULT false,
        created TIMESTAMP
      );
      ALTER TABLE referrals ADD COLUMN IF NOT EXISTS rewarded_at TIMESTAMP;
      -- Бонус «за установку» на проверке: free_bonus — дан без покупки; kept — друг пользуется, бонус навсегда;
      -- revoked — друг не пользовался, дни сняты.
      ALTER TABLE referrals ADD COLUMN IF NOT EXISTS free_bonus BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE referrals ADD COLUMN IF NOT EXISTS kept BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE referrals ADD COLUMN IF NOT EXISTS revoked BOOLEAN NOT NULL DEFAULT false;
      -- Сколько дней реально начислили за этого друга (могли уйти на погашение долга).
      ALTER TABLE referrals ADD COLUMN IF NOT EXISTS bonus_days NUMERIC;
      -- Бонус за покупку ключа другом выдан. Раньше бонус был только за покупку — переносим отметку.
      ALTER TABLE referrals ADD COLUMN IF NOT EXISTS purchase_rewarded BOOLEAN;
      UPDATE referrals SET purchase_rewarded = (rewarded AND NOT free_bonus) WHERE purchase_rewarded IS NULL;
      ALTER TABLE referrals ALTER COLUMN purchase_rewarded SET DEFAULT false;
      -- Долг за отменённые бонусы, которые не из чего было снять: гасится следующими бонусами за друзей.
      ALTER TABLE devices ADD COLUMN IF NOT EXISTS ref_debt_days NUMERIC NOT NULL DEFAULT 0;
      -- В какие дни устройство выходило на связь (для проверки «друг пользуется»).
      CREATE TABLE IF NOT EXISTS device_days (
        device_id VARCHAR(100) NOT NULL,
        day DATE NOT NULL,
        PRIMARY KEY (device_id, day)
      );
    `);
    console.log("Database initialized successfully.");
    await oneTimeJobs();
  } catch (err) {
    console.error("DB init error:", err);
  }
}

// Разовые правки данных: каждая выполняется ровно один раз (отметка в one_time_jobs), перезапуски не повторяют.
async function oneTimeJobs() {
  await pool.query('CREATE TABLE IF NOT EXISTS one_time_jobs (name VARCHAR(100) PRIMARY KEY, done_at TIMESTAMP NOT NULL DEFAULT NOW(), info TEXT)');
  // 2026-10-22: надбавка Яндекса не работала — +3 дня всем, у кого срок истёк, и всем на 2.2 / 2.3 / 2.3.1
  // (истёкшим — от сегодня, у кого срок идёт — к сроку).
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const job = await client.query("INSERT INTO one_time_jobs (name) VALUES ('2026-10-22 +3 days expired or 2.3') ON CONFLICT DO NOTHING RETURNING name");
    if (job.rows.length) {
      // Если успела выкатиться прошлая версия этой правки (только истёкшие на 2.3) — им второй раз не даём.
      const early = (await client.query("SELECT info FROM one_time_jobs WHERE name = '2026-10-22 +3 days expired 2.3'")).rows[0];
      const skip = early && early.info ? early.info.split(',') : [];
      const r = await client.query(
        `UPDATE devices SET expires = GREATEST(expires, NOW()) + INTERVAL '3 days'
          WHERE COALESCE(status, '') NOT IN ('banned', 'disabled') AND NOT (device_id = ANY($1))
            AND (expires < NOW() OR device_info ~ 'v2[.][23]([.]|$)') RETURNING device_id`, [skip]);
      await client.query("UPDATE one_time_jobs SET info = $1 WHERE name = '2026-10-22 +3 days expired or 2.3'", [r.rows.map(x => x.device_id).join(',')]);
      // Баннер на главной приложения — в ту же минуту, что и дни; висит 3 дня.
      await client.query(
        `INSERT INTO announcements (text, until) VALUES ($1, NOW() + INTERVAL '3 days')`,
        ['🎁 +3 дня в подарок! Несколько дней надбавка Яндекса работала с перебоями — Яндекс изменил свой сервис. ' +
         'Мы всё починили, а вам добавили 3 дня подписки. Извините за неудобства! · ' +
         '🎁 +3 zile cadou! Câteva zile adaosul Yandex a funcționat cu întreruperi. Am reparat totul și v-am adăugat 3 zile. Ne cerem scuze!']);
      console.log(`Разовая правка: +3 дня истёкшим и всем на 2.2/2.3 — ${r.rows.length} устройств`);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('one-time jobs:', e.message);
  } finally {
    client.release();
  }
}

initDB();

function generateCode(prefix = "VIP3") {
  const chars = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let r1 = "", r2 = "";
  for (let i = 0; i < 4; i++) r1 += chars[crypto.randomInt(chars.length)];
  for (let i = 0; i < 4; i++) r2 += chars[crypto.randomInt(chars.length)];
  return `${prefix}-${r1}-${r2}`;
}

// ANDROID_ID — 16 hex-символов; допускаем чуть шире, но без спецсимволов,
// чтобы ID нельзя было использовать для внедрения HTML в админку.
function isValidDeviceId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
}

// Модель телефона от приложения («Xiaomi M2007J3SG · Android 12 · v1.2»).
// Старые версии приложения её не присылают — тогда null и прежнее значение не трогаем.
function cleanDeviceInfo(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 150);
  return cleaned || null;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Вход в админку — логин/пароль из переменных Railway (ADMIN_USER, ADMIN_PASSWORD).
// Без ADMIN_PASSWORD админка закрыта полностью, а не открыта для всех.
function requireAdmin(req, res, next) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    return res.status(503).send('Админка отключена: задайте переменную ADMIN_PASSWORD в Railway.');
  }
  const user = process.env.ADMIN_USER || 'admin';

  const header = req.headers.authorization || '';
  const [scheme, encoded] = header.split(' ');
  const failKey = 'adminfail:' + guard.clientIp(req);
  if (guard.isBlocked(failKey, 8, 15 * 60 * 1000)) {
    return res.status(429).send('Слишком много неверных попыток входа. Подождите 15 минут.');
  }
  if (scheme === 'Basic' && encoded) {
    const decoded = Buffer.from(encoded, 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    if (sep !== -1 && safeEqual(decoded.slice(0, sep), user) && safeEqual(decoded.slice(sep + 1), password)) {
      // Браузер сам подставляет сохранённый пароль и в запросы с чужих сайтов —
      // поэтому действия (POST) принимаем только со страниц самой админки.
      if (req.method !== 'GET') {
        const origin = req.headers.origin || req.headers.referer;
        if (origin) {
          let originHost = null;
          try { originHost = new URL(origin).host; } catch (e) { /* некорректный заголовок */ }
          if (originHost !== req.headers.host) return res.status(403).send('Запрещено');
        }
      }
      return next();
    }
    // Неверный логин или пароль (а не просто первый запрос браузера без пароля).
    guard.record(failKey, 15 * 60 * 1000);
  }
  res.set('WWW-Authenticate', 'Basic realm="Taxi Radar admin", charset="UTF-8"');
  return res.status(401).send('Требуется вход');
}

// Ответ о лицензии: срок в ISO и подпись (см. signing.js). Приложение 2.5+ принимает «valid:true» только с ней.
function sendLicense(req, res, kind, deviceId, body) {
  const out = { ...body };
  if (out.expires) out.expires = new Date(out.expires).toISOString();
  res.json(signing.signed(req, kind, deviceId, out.valid === true, out.expires || '', out));
}

app.use('/admin', requireAdmin);
require('./support')(app, pool);
require('./analytics')(app, pool);

// КишСпин использует тот же вход, но отдельную базу активаций.
require('./kishspin')(app, pool, { adminNav: require('./admin_nav').adminNav });

// Обновление прямо из приложения (APK в базе, загрузка на /admin/apk).
const updates = require('./updates');
updates.setup(app, pool);
app.locals.latestVersion = updates.latestVersion;

// Ошибки приложения (/admin/crashes) и сообщения водителям (/admin/messages).
const notices = require('./notices')(app, pool, { isValidDeviceId, escapeHtml });
// Недельная сводка (/admin/weekly, в Telegram по понедельникам).
require('./weekly')(app, pool, { escapeHtml, latestVersion: updates.latestVersion });
// Оплата переводом MIA: «Я оплатил» → Telegram админу → «✓ Пришло» продлевает подписку (/admin/payments).
const payments = require('./payments')(app, pool, { isValidDeviceId, escapeHtml, parseTariffs, rewardReferrer });

// «Отмена» — отдельный продукт: свой тест, ключи и подписка.
require('./cancel')(app, pool, { isValidDeviceId, escapeHtml, generateCode, adminNav: require('./admin_nav').adminNav });

app.get('/', (req, res) => res.set('X-Taxi-Radar-Revision', 'simple-21').send('Taxi Radar License Server is running.'));

// Ссылка-приглашение: кнопка скачать APK и код друга, который ввести при первом запуске.
app.get('/invite/:code?', (req, res) => {
  const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  res.send(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Taxi Radar — приглашение</title>
<style>body{font-family:sans-serif;background:#0f1720;color:#fff;margin:0;padding:24px;text-align:center}
.c{max-width:460px;margin:0 auto}h1{font-size:26px;margin:18px 0 8px}p{color:#cbd5e0;line-height:1.5;font-size:16px}
a.b{display:block;background:#ffcc00;color:#111;font-weight:bold;font-size:20px;padding:18px;border-radius:14px;text-decoration:none;margin:22px 0}
.code{font-size:34px;font-weight:bold;letter-spacing:4px;color:#ffcc00;background:#1a2733;border:2px dashed #ffcc00;border-radius:12px;padding:14px;margin:10px 0}
ol{text-align:left;color:#cbd5e0;line-height:1.7;font-size:15px}</style></head><body><div class="c">
<h1>🚕 Taxi Radar</h1>
<p>Цена заказа, надбавка и карта — прямо поверх Яндекс Про. 7 дней бесплатно.</p>
<a class="b" href="/download/taxiradar.apk">⬇️ Скачать приложение</a>
${code ? `<p>Код друга — введите его при первом запуске:</p><div class="code">${code}</div>` : ''}
<ol><li>Скачайте и откройте файл (разрешите установку из браузера, если телефон спросит).</li>
<li>При первом запуске нажмите «У меня есть код друга»${code ? ' и введите код выше' : ''}.</li>
<li>Включите радар — и откройте Яндекс Про.</li></ol>
</div></body></html>`);
});

// Бонус пригласившему сразу за введённый код (на проверке).
function referralInstallDays() {
  const days = parseInt(process.env.REFERRAL_INSTALL_DAYS || '2', 10);
  return Number.isFinite(days) && days >= 0 ? days : 2;
}

// Бонус пригласившему, когда друг купил ключ (сверх бонуса за код).
function referralBonusDays() {
  const days = parseInt(process.env.REFERRAL_BONUS_DAYS || '3', 10);
  return Number.isFinite(days) && days > 0 ? days : 3;
}

// Контакты, ссылка на группу и ключ карты для приложения. Меняются переменными
// в Railway без выпуска новой версии; пустое значение прячет кнопку в приложении.
function parseTariffs() {
  try {
    const t = JSON.parse(process.env.TARIFFS || '');
    if (Array.isArray(t) && t.length) return t.filter(x => x && x.days > 0 && x.price >= 0);
  } catch (e) { /* по умолчанию ниже */ }
  return [{ days: 30, price: 99 }];
}

app.get('/api/app-config', (req, res) => {
  const phone = process.env.CONTACT_PHONE ?? '+37378293919';
  res.json({
    telegram: process.env.CONTACT_TELEGRAM ?? 'sigmalxl',
    whatsapp: process.env.CONTACT_WHATSAPP ?? phone,
    viber: process.env.CONTACT_VIBER ?? phone,
    phone,
    group_url: process.env.GROUP_URL ?? 'https://t.me/taxi_radar_chisinau',
    // Ключ Яндекс Tiles API для карты спроса (бесплатный, общий на всех).
    tiles_api_key: process.env.TILES_API_KEY || '',
    // Одна буквальная замена на строку: найдено => правильно. Общий словарь для клиентов Bolt.
    bolt_ocr_corrections: (process.env.BOLT_OCR_CORRECTIONS || '').slice(0, 10000),
    // Адреса ищет сервер (geocoder.js) — водителю не нужен свой ключ Яндекса.
    shared_geocoder: Object.keys(process.env).some(k => /^YANDEX_GEOCODER_KEY(_\d)?$/.test(k) && process.env[k].trim()),
    referral_bonus_days: referralBonusDays(),
    // Колокольчик «новая версия» в приложении: при выпуске новой версии поменяйте
    // LATEST_VERSION_CODE / LATEST_VERSION_NAME и UPDATE_URL (пост с APK в Telegram).
    latest_version_code: parseInt(process.env.LATEST_VERSION_CODE || '18', 10),
    latest_version_name: process.env.LATEST_VERSION_NAME || '1.16',
    // Ниже этой версии приложение пишет «⚠️ Обновите приложение» (с 1.16).
    // По умолчанию — последняя версия; MIN_VERSION_CODE в Railway — чтобы напоминать только совсем старым.
    min_version_code: parseInt(process.env.MIN_VERSION_CODE || process.env.LATEST_VERSION_CODE || '18', 10),
    // Общие пробки по часам (см. community.js): будни / выходные, null — мало данных.
    traffic: req.app.locals.trafficTable ? {
      wd: req.app.locals.trafficTable.wd,
      we: req.app.locals.trafficTable.we
    } : null,
    update_url: process.env.UPDATE_URL || process.env.GROUP_URL || 'https://t.me/taxi_radar_chisinau',
    update_notes: process.env.UPDATE_NOTES ||
      'Новое: цена заказа точнее (адрес до дома, без лишних остановок, пробки по поездкам всех водителей); карта как мини-Waze — отмечайте радары и полицию кнопкой «+» на кружке, предупреждение за 400 и 100 м; поиск адреса на карте; исправлены уведомления на Xiaomi.',
    // Тарифы на экране «Подписка»: JSON вида [{"days":30,"price":99}]
    tariffs: parseTariffs(),
    // Тарифы «Отмены» (дни и цена) и пакет «Радар + Отмена»: чем дольше срок, тем дешевле день.
    cancel_tariffs: require('./plans').cancelTariffs(),
    bundle_price: require('./plans').bundlePrice(),
    cancel_note: require('./plans').cancelNote(),
    currency: process.env.CURRENCY || 'лей',
    surge_base: surgeBase(),
    // Загруженный на /admin/apk файл: версия, «что нового» и ссылка на скачивание.
    ...updates.configFields('https://' + req.get('host')),
    // Сообщение водителям из админки (баннер на главной).
    ...notices.configFields(),
    // Номер и имя получателя для оплаты переводом MIA.
    ...payments.configFields()
  });
});

// Старт тарифа без надбавки: Эконом, Комфорт, Комфорт+, Доставка. Цена «от …» у Яндекса
// = старт + надбавка (+15 / +35 / +55), надбавка в виджете = цена − старт.
// Если Яндекс поменяет тарифы — SURGE_BASE в Railway, например «30,45,65,25»,
// без нового приложения.
function surgeBase() {
  const [econom, comfort, comfortplus, express] = String(process.env.SURGE_BASE || '30,45,65,24')
    .split(',').map(v => parseInt(v, 10));
  const ok = v => Number.isFinite(v) && v > 0;
  return {
    econom: ok(econom) ? econom : 30,
    comfort: ok(comfort) ? comfort : 45,
    comfortplus: ok(comfortplus) ? comfortplus : 65,
    // «Доставка» у Яндекса — класс «express».
    express: ok(express) ? express : 24
  };
}

async function ensureReferralCode(deviceId) {
  const existing = await pool.query('SELECT * FROM referrals WHERE device_id = $1', [deviceId]);
  if (existing.rows.length > 0) return existing.rows[0];
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode("R").slice(2).replace('-', '').slice(0, 6);
    const inserted = await pool.query(
      'INSERT INTO referrals (device_id, code, created) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING *',
      [deviceId, code, new Date()]
    );
    if (inserted.rows.length > 0) return inserted.rows[0];
    const again = await pool.query('SELECT * FROM referrals WHERE device_id = $1', [deviceId]);
    if (again.rows.length > 0) return again.rows[0];
  }
  throw new Error('Не удалось создать реферальный код');
}

async function deviceExists(deviceId) {
  const r = await pool.query('SELECT 1 FROM devices WHERE device_id = $1', [deviceId]);
  return r.rows.length > 0;
}

// Бонусы пригласившему, по разу на друга:
//  • REFERRAL_INSTALL_DAYS (2) — сразу, как друг ввёл код. На проверке: если за REFERRAL_CHECK_DAYS
//    друг не пользовался радаром — дни снимаются (защита от накрутки);
//  • REFERRAL_BONUS_DAYS (3) — ещё сверху, когда друг купит ключ (и бонус за код становится окончательным).
// [onPurchase] — вызов из активации ключа.
async function rewardReferrer(deviceId, onPurchase = true) {
  // Всё в одной транзакции: отметка «начислено» и продление вместе; срок пригласившего
  // блокируем (FOR UPDATE) — два друга одновременно не затрут бонусы друг друга.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const claimed = onPurchase
      ? await client.query(
        `UPDATE referrals SET purchase_rewarded = true, kept = true, rewarded = true, rewarded_at = COALESCE(rewarded_at, NOW())
          WHERE device_id = $1 AND referred_by IS NOT NULL AND NOT purchase_rewarded AND NOT revoked RETURNING referred_by`, [deviceId])
      : await client.query(
        `UPDATE referrals SET rewarded = true, rewarded_at = NOW(), free_bonus = true
          WHERE device_id = $1 AND referred_by IS NOT NULL AND rewarded = false RETURNING referred_by`, [deviceId]);
    if (!claimed.rows.length) { await client.query('ROLLBACK'); return false; }
    const days = onPurchase ? referralBonusDays() : referralInstallDays();
    const ref = (await client.query(
      `SELECT d.device_id, d.status, d.ref_debt_days FROM referrals r JOIN devices d ON d.device_id = r.device_id
        WHERE r.code = $1 FOR UPDATE OF d`, [claimed.rows[0].referred_by])).rows[0];
    if (!ref || ref.status === 'banned') { await client.query('ROLLBACK'); return false; }
    // Сначала гасим долг за прошлых «друзей», которые так и не стали пользоваться.
    const debt = Math.max(0, Number(ref.ref_debt_days) || 0);
    const give = Math.max(0, days - debt);
    await client.query(
      `UPDATE devices SET ref_debt_days = $2,
         expires = CASE WHEN $3 > 0 THEN GREATEST(expires, NOW()) + ($3 || ' days')::INTERVAL ELSE expires END
       WHERE device_id = $1`, [ref.device_id, Math.max(0, debt - days), give]);
    // Сколько начислили именно за код — столько и снимем, если друг не станет пользоваться.
    if (!onPurchase) await client.query('UPDATE referrals SET bonus_days = $2 WHERE device_id = $1', [deviceId, give]);
    // «Отмена» — только по подписке: за приглашение друга дней «Отмены» больше не даём (с 01.12.2026).
    await client.query('COMMIT');
    return true;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

function referralCheckDays() {
  const n = parseInt(process.env.REFERRAL_CHECK_DAYS || '7', 10);
  return Number.isFinite(n) && n > 0 ? n : 7;
}

// Раз в час: бонусы «за установку», у которых кончилась проверка. Друг пользуется
// (выходил на связь минимум 2 разных дня И радар увидел хотя бы одну его поездку) — бонус остаётся,
// иначе — снимаем эти дни у пригласившего.
async function checkReferralBonuses() {
  const due = (await pool.query(
    `SELECT device_id, referred_by FROM referrals
      WHERE rewarded AND free_bonus AND NOT kept AND NOT revoked
        AND rewarded_at < NOW() - ($1 || ' days')::INTERVAL`, [String(referralCheckDays())])).rows;
  for (const r of due) {
    const days = parseInt((await pool.query(
      `SELECT COUNT(*) AS n FROM device_days WHERE device_id = $1`, [r.device_id])).rows[0].n, 10);
    const trips = parseInt((await pool.query(
      `SELECT COUNT(*) AS n FROM trip_reports WHERE device_id = $1`, [r.device_id]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n, 10);
    if (days >= 2 && trips >= 1) {
      await pool.query('UPDATE referrals SET kept = true WHERE device_id = $1', [r.device_id]);
      continue;
    }
    // Снимаем столько, сколько реально начислили; чего нет в остатке подписки — в долг. Одной транзакцией.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const upd = await client.query('UPDATE referrals SET revoked = true WHERE device_id = $1 AND NOT revoked RETURNING bonus_days', [r.device_id]);
      if (!upd.rows.length) { await client.query('ROLLBACK'); continue; }
      const take = upd.rows[0].bonus_days != null ? Number(upd.rows[0].bonus_days) : referralInstallDays();
      const ref = (await client.query(
        `SELECT d.device_id, d.expires FROM referrals x JOIN devices d ON d.device_id = x.device_id WHERE x.code = $1 FOR UPDATE OF d`,
        [r.referred_by])).rows[0];
      if (ref && take > 0) {
        const leftDays = Math.max(0, (new Date(ref.expires).getTime() - Date.now()) / 86400e3);
        const fromSub = Math.min(take, leftDays);
        await client.query(
          `UPDATE devices SET expires = expires - ($1 || ' days')::INTERVAL, ref_debt_days = ref_debt_days + $2 WHERE device_id = $3`,
          [String(fromSub), take - fromSub, ref.device_id]);
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
    console.log(`Реферальный бонус снят: друг ${r.device_id} не пользовался (дней ${days}, поездок ${trips})`);
  }
}
setInterval(() => checkReferralBonuses().catch(e => console.error('referral check:', e.message)), 3600e3).unref();
setTimeout(() => checkReferralBonuses().catch(() => {}), 120e3).unref();

app.post('/api/referral/me', async (req, res) => {
  const { device_id } = req.body;
  if (!isValidDeviceId(device_id)) return res.status(400).json({ ok: false, message: "Нет ID" });
  try {
    if (!(await deviceExists(device_id))) return res.json({ ok: false, message: "Сначала активируйте доступ" });
    const ref = await ensureReferralCode(device_id);
    const stats = await pool.query(
      `SELECT COUNT(*) AS invited, COUNT(*) FILTER (WHERE rewarded AND NOT revoked) AS rewarded,
              COUNT(*) FILTER (WHERE rewarded AND free_bonus AND NOT kept AND NOT revoked) AS pending,
              COUNT(*) FILTER (WHERE revoked) AS revoked
         FROM referrals WHERE referred_by = $1`,
      [ref.code]
    );
    return res.json({
      ok: true,
      code: ref.code,
      referred_by: ref.referred_by,
      invited: parseInt(stats.rows[0].invited, 10),
      rewarded: parseInt(stats.rows[0].rewarded, 10),
      pending: parseInt(stats.rows[0].pending, 10),
      revoked: parseInt(stats.rows[0].revoked, 10),
      check_days: referralCheckDays(),
      bonus_days: referralBonusDays(),
      install_days: referralInstallDays(),
      cancel_days: 0, // за код друга «Отмена» не начисляется
      cancel_purchase_days: require('./cancel').cancelReferralPurchaseDays() // друг купил «Отмену» — пригласившему столько дней «Отмены»
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, message: "Ошибка базы данных" });
  }
});

app.post('/api/referral/apply', async (req, res) => {
  const { device_id, code } = req.body;
  if (!isValidDeviceId(device_id) || typeof code !== 'string') {
    return res.status(400).json({ ok: false, message: "Введите код" });
  }
  const cleanCode = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(cleanCode)) return res.json({ ok: false, message: "Код не найден" });

  try {
    if (!(await deviceExists(device_id))) return res.json({ ok: false, message: "Сначала активируйте доступ" });
    const own = await ensureReferralCode(device_id);
    if (own.referred_by) return res.json({ ok: false, message: "Код друга уже введён" });
    if (own.code === cleanCode) return res.json({ ok: false, message: "Нельзя ввести свой собственный код" });

    const referrer = await pool.query('SELECT device_id FROM referrals WHERE code = $1', [cleanCode]);
    if (referrer.rows.length === 0) return res.json({ ok: false, message: "Код не найден" });

    // 1–2. Нельзя вводить код того, кто сам (напрямую или через цепочку друзей) пришёл по нашему коду.
    let cur = referrer.rows[0].device_id;
    for (let step = 0; step < 20 && cur; step++) {
      if (cur === device_id) {
        return res.json({ ok: false, message: step === 1
          ? "Нельзя ввести код того, кого вы пригласили"
          : "Нельзя ввести код человека из вашей цепочки приглашений" });
      }
      const up = await pool.query(
        'SELECT p.device_id FROM referrals me JOIN referrals p ON p.code = me.referred_by WHERE me.device_id = $1', [cur]);
      cur = up.rows.length ? up.rows[0].device_id : null;
    }

    // 3. Код друга — только для новых устройств: в первые REFERRAL_ENTER_DAYS дней (0 — без ограничения).
    const enterDays = parseInt(process.env.REFERRAL_ENTER_DAYS || '3', 10);
    if (Number.isFinite(enterDays) && enterDays > 0) {
      const age = await pool.query(
        `SELECT LEAST(d.first_seen, COALESCE(r.created, d.first_seen)) AS since
           FROM devices d LEFT JOIN referrals r ON r.device_id = d.device_id WHERE d.device_id = $1`, [device_id]);
      const since = age.rows[0] && age.rows[0].since;
      if (since && Date.now() - new Date(since).getTime() > enterDays * 86400e3) {
        return res.json({ ok: false, message: `Код друга можно ввести только в первые ${enterDays} дн. после установки` });
      }
    }

    const updated = await pool.query(
      'UPDATE referrals SET referred_by = $1 WHERE device_id = $2 AND referred_by IS NULL RETURNING 1',
      [cleanCode, device_id]
    );
    if (updated.rows.length === 0) return res.json({ ok: false, message: "Код друга уже введён" });
    // «Отмена Pro»: дней радара за код не даём — только +N дней «Отмены», когда друг купит «Отмену»
    // (если уже купил — начисляем сейчас).
    if (req.body.app === 'cancel') {
      const cancelMod = require('./cancel');
      const paid = await pool.query("SELECT 1 FROM devices WHERE device_id = $1 AND cancel_key IS NOT NULL AND cancel_expires > NOW()", [device_id]);
      const now = paid.rows.length ? await cancelMod.rewardCancelReferrer(pool, device_id).catch(e => { console.error('cancel referral error:', e.message); return false; }) : false;
      const n = cancelMod.cancelReferralPurchaseDays();
      return res.json({ ok: true, rewarded: now, message: now
        ? `Код принят! Другу начислено +${n} дн. «Отмены».`
        : `Код принят! Когда купите «Отмену», другу начислится +${n} дн.` });
    }
    // Другу (пригласившему) — +N дней сразу, покупать ключ не обязательно.
    const now = await rewardReferrer(device_id, false).catch(e => { console.error('Referral reward error:', e); return false; });
    return res.json({ ok: true, rewarded: now, message: now
      ? `Код принят! Другу начислено +${referralInstallDays()} дн., а когда купите ключ — ещё +${referralBonusDays()} дн.`
      : `Код принят! Когда купите ключ, другу начислится +${referralBonusDays()} дн.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, message: "Ошибка базы данных" });
  }
});

// 1. Запрос триала на 7 дней — один раз на устройство, по времени сервера
app.post('/api/request-trial', guard.limitIp('trial', 60, 3600 * 1000), async (req, res) => {
  const { device_id } = req.body;
  if (!isValidDeviceId(device_id)) return res.status(400).json({ valid: false, force_lock: true, message: "Нет ID" });
  const deviceInfo = cleanDeviceInfo(req.body.device_info);

  try {
    const devQuery = await pool.query('SELECT * FROM devices WHERE device_id = $1', [device_id]);
    if (devQuery.rows.length > 0) {
      const dev = devQuery.rows[0];
      await pool.query('UPDATE devices SET device_info = COALESCE($1, device_info) WHERE device_id = $2', [deviceInfo, device_id]);
      if (dev.status === 'banned') {
        return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, is_banned: true, message: "Устройство заблокировано (БАН)!" });
      }
      const isExpired = new Date(dev.expires).getTime() < Date.now();
      if (isExpired) {
        return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, is_banned: false, message: "Пробный период завершен. Введите ключ." });
      }
      return sendLicense(req, res, 'radar', device_id, { valid: true, force_lock: false, expires: dev.expires, message: "Пробный период активен" });
    }

    const trialCheck = await pool.query('SELECT * FROM trial_history WHERE device_id = $1', [device_id]);
    if (trialCheck.rows.length > 0) {
      return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, message: "Пробный период на этом устройстве уже был использован. Введите ключ." });
    }

    if (guard.tooMany('trialnew:' + guard.clientIp(req), parseInt(process.env.TRIAL_PER_IP_DAY || '30', 10), 24 * 3600 * 1000)) {
      return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, message: "С этого подключения уже много новых устройств. Напишите нам — поможем." });
    }
    const expireDate = new Date(Date.now() + TRIAL_HOURS * 3600 * 1000);
    const trialKey = generateCode("TR7D");

    await pool.query(
      'INSERT INTO devices (device_id, key_code, expires, last_seen, status, type, device_info) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [device_id, trialKey, expireDate, new Date(), 'active', 'Пробный (7 дней)', deviceInfo]
    );
    await pool.query('INSERT INTO trial_history (device_id) VALUES ($1) ON CONFLICT DO NOTHING', [device_id]);

    return sendLicense(req, res, 'radar', device_id, {
      valid: true,
      force_lock: false,
      message: "Активирован бесплатный доступ на 7 дней!",
      expires: expireDate.toISOString()
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ valid: false, force_lock: true, message: "Ошибка сервера БД" });
  }
});

// 2. Активация ключа
app.post('/api/activate-device', guard.limitIp('activate', 60, 3600 * 1000), async (req, res) => {
  const { key, device_id } = req.body;
  if (typeof key !== 'string' || !key.trim() || !isValidDeviceId(device_id)) {
    return res.status(400).json({ valid: false, force_lock: true, message: "Введите ключ и ID" });
  }

  const cleanKey = key.trim().toUpperCase();
  if (guard.isBlocked('badkey:' + device_id, 10, 3600 * 1000) || guard.isBlocked('badkeyip:' + guard.clientIp(req), 60, 3600 * 1000)) {
    return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: false, message: "Слишком много неверных ключей. Подождите час." });
  }
  const deviceInfo = cleanDeviceInfo(req.body.device_info);

  try {
    const devCheck = await pool.query('SELECT * FROM devices WHERE device_id = $1', [device_id]);
    if (devCheck.rows.length > 0 && devCheck.rows[0].status === 'banned') {
      return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, is_banned: true, message: "Устройство в бане!" });
    }

    // Удаляем ключ в том же запросе, что и читаем: два устройства не смогут
    // активировать один ключ одновременно.
    const keyQuery = await pool.query("DELETE FROM app_keys WHERE key_code = $1 AND product = 'radar' RETURNING *", [cleanKey]);
    if (keyQuery.rows.length === 0) {
      guard.record('badkey:' + device_id, 3600 * 1000);
      guard.record('badkeyip:' + guard.clientIp(req), 3600 * 1000);
      return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, message: "Неверный ключ или уже активирован" });
    }
    const keyData = keyQuery.rows[0];

    // Ключ прибавляется к оставшемуся сроку (и к пробным дням), а не начинает подписку заново.
    const cur = devCheck.rows[0];
    const from = cur && cur.status !== 'disabled' && new Date(cur.expires) > new Date() ? new Date(cur.expires) : new Date();
    const expireDate = new Date(from.getTime() + Math.round(keyData.duration_hours * 3600 * 1000));

    await pool.query(`
      INSERT INTO devices (device_id, key_code, expires, last_seen, status, type, device_info)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (device_id) DO UPDATE
      SET key_code = $2, expires = $3, last_seen = $4, status = $5, type = $6,
          device_info = COALESCE($7, devices.device_info)
    `, [device_id, cleanKey, expireDate, new Date(), 'active', keyData.type, deviceInfo]);

    // Тестовые ключи на секунды/часы бонус пригласившему не дают.
    if (keyData.duration_hours >= 24) {
      try {
        await rewardReferrer(device_id);
      } catch (err) {
        console.error('Referral reward error:', err);
      }
    }

    return sendLicense(req, res, 'radar', device_id, {
      valid: true,
      force_lock: false,
      message: `Успешно! Доступ открыт (${keyData.type})`,
      expires: expireDate.toISOString()
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ valid: false, force_lock: true, message: "Ошибка базы данных" });
  }
});

// 3. Проверка при входе в приложение и фоновая — по времени сервера
app.post('/api/check-license', guard.limitIp('check', 600, 3600 * 1000), async (req, res) => {
  const { device_id } = req.body;
  if (!isValidDeviceId(device_id)) return res.status(400).json({ valid: false, force_lock: true, message: "Нет ID" });

  try {
    const devQuery = await pool.query('SELECT * FROM devices WHERE device_id = $1', [device_id]);
    if (devQuery.rows.length === 0) {
      return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, message: "Устройство не найдено" });
    }
    const dev = devQuery.rows[0];

    const serverNow = new Date();
    // Страна и вход в Яндекс — присылает приложение с 2.6.8 (старые версии — не трогаем).
    const b = req.body;
    const country = /^[a-z]{2}$/i.test(b.country || '') ? String(b.country).toUpperCase() : null;
    const yaRegion = ['md', 'kz', 'ru'].includes(b.ya_region) ? b.ya_region : null;
    const num = v => { const n = parseInt(v, 10); return Number.isInteger(n) && n >= 0 && n <= 50 ? n : null; };
    await pool.query(
      `UPDATE devices SET last_seen = $1, device_info = COALESCE($2, device_info), country = COALESCE($4, country),
         ya_region = COALESCE($5, ya_region), ya_accounts = COALESCE($6, ya_accounts), ya_ok = COALESCE($7, ya_ok),
         ya_err = CASE WHEN $7::int > 0 THEN NULL ELSE COALESCE($8, ya_err) END
       WHERE device_id = $3`,
      [serverNow, cleanDeviceInfo(b.device_info), device_id, country, yaRegion, num(b.ya_accounts), num(b.ya_ok),
       typeof b.ya_err === 'string' ? b.ya_err.slice(0, 40) : null]
    );
    pool.query(`INSERT INTO device_days (device_id, day) VALUES ($1, (NOW() AT TIME ZONE 'Europe/Chisinau')::date) ON CONFLICT DO NOTHING`,
      [device_id]).catch(() => {});

    if (dev.status === 'banned') {
      return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, is_banned: true, message: "Устройство заблокировано" });
    }
    if (dev.status === 'disabled') {
      return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, is_banned: false, message: "Подписка отключена. Введите ключ." });
    }

    const expireDate = new Date(dev.expires);

    if (serverNow > expireDate) {
      return sendLicense(req, res, 'radar', device_id, { valid: false, force_lock: true, is_banned: false, message: "Срок действия подписки истек" });
    }

    const diffHours = Math.max(0, Math.round((expireDate - serverNow) / 3600000));
    return sendLicense(req, res, 'radar', device_id, { valid: true, force_lock: false, expires: dev.expires, hours_left: diffHours });
  } catch (err) {
    console.error(err);
    res.status(500).json({ valid: false, force_lock: true, message: "Ошибка базы данных" });
  }
});

// Админ-панель (закрыта паролем — см. requireAdmin)
const renderDevices = require('./devices_page');
async function viewDevices(req, res) {
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});
  try {
    const devicesQuery = await pool.query('SELECT * FROM devices ORDER BY last_seen DESC NULLS LAST');
    const keysQuery = await pool.query('SELECT * FROM app_keys ORDER BY created DESC NULLS LAST');
    const trialsQuery = await pool.query('SELECT COUNT(*) FROM trial_history');
    const referralsQuery = await pool.query('SELECT device_id, code, referred_by, rewarded, kept, revoked, purchase_rewarded, rewarded_at FROM referrals');

    const query = req.method === 'POST' ? req.body : req.query;
    res.type('html').send(renderDevices({ devicesQuery, keysQuery, trialsQuery, referralsQuery,
      query: query || {}, latest: updates.latestVersion(), escapeHtml }));
  } catch (err) {
    console.error('Devices view unavailable', err.code);
    res.status(500).send('Не удалось открыть список устройств');
  }
}
// Новая форма не передаёт ключи в адресной строке. Сохранённые ссылки GET по-прежнему работают.
app.get('/admin/view-devices', viewDevices);
app.post('/admin/view-devices', viewDevices);

app.post('/admin/generate', async (req, res) => {
  const { type } = req.body;
  let hours, label;
  if (type === 'sub_1m') {
    hours = 1 / 60;
    label = "Тест 1 минута";
  } else {
    const days = parseInt(req.body.days, 10);
    if (!(days >= 1 && days <= 3650)) {
      return res.redirect('/admin/view-devices?msg=' + encodeURIComponent('Введите число дней от 1 до 3650'));
    }
    hours = days * 24;
    label = `${days} дн.`;
  }

  const newKey = generateCode(type === 'sub_1m' ? "TEST" : "VIP3");
  try {
    await pool.query(
      'INSERT INTO app_keys (key_code, duration_hours, type, created) VALUES ($1, $2, $3, $4)',
      [newKey, hours, label, new Date()]
    );
  } catch (err) {
    return res.redirect('/admin/view-devices?msg=' + encodeURIComponent('Не удалось подтвердить создание ключа. Сначала сверьте свободные ключи.'));
  }
  res.redirect('/admin/view-devices?issued=1#keys');
});

app.post('/admin/delete-key', async (req, res) => {
  const { key_code } = req.body;
  try {
    await pool.query('DELETE FROM app_keys WHERE key_code = $1', [key_code]);
  } catch (err) {
    console.error(err);
  }
  res.redirect('/admin/view-devices');
});

app.post('/admin/action', async (req, res) => {
  const { device_id, action } = req.body;
  try {
    if (action === 'ban') {
      await pool.query("UPDATE devices SET status = 'banned' WHERE device_id = $1", [device_id]);
    } else if (action === 'unban') {
      await pool.query("UPDATE devices SET status = 'active', expires = CASE WHEN expires < NOW() THEN NOW() + INTERVAL '1 day' ELSE expires END WHERE device_id = $1", [device_id]);
    } else if (action === 'disable') {
      // Снимаем подписку, но не баним: новым ключом устройство может вернуться.
      await pool.query("UPDATE devices SET status = 'disabled', expires = $1 WHERE device_id = $2", [new Date(), device_id]);
    } else if (action === 'unlink') {
      await pool.query("DELETE FROM devices WHERE device_id = $1", [device_id]);
    } else if (action === 'add_days') {
      // +N дней к текущему сроку; если подписка уже кончилась — от сегодня. Бан не снимаем.
      const days = parseInt(req.body.days, 10);
      if (!(days >= 1 && days <= 3650)) {
        return res.redirect('/admin/view-devices?msg=' + encodeURIComponent('Введите число дней от 1 до 3650'));
      }
      const r = await pool.query(
        `UPDATE devices SET expires = GREATEST(expires, NOW()) + ($1 || ' days')::INTERVAL,
           status = CASE WHEN status = 'banned' THEN status ELSE 'active' END,
           type = $3
         WHERE device_id = $2 RETURNING expires`,
        // В колонке «Тип» видно, что дни добавлены вручную, сколько и когда.
        [String(days), device_id, `Продлено +${days} дн. (${new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Chisinau', day: '2-digit', month: '2-digit' })})`]
      );
      if (!r.rows.length) return res.redirect('/admin/view-devices?msg=' + encodeURIComponent('Устройство не найдено'));
    } else if (action === 'sub_days') {
      // −N дней от текущего срока (ошиблись с продлением). Ушло в прошлое — подписка просто закончилась.
      const days = parseInt(req.body.days, 10);
      if (!(days >= 1 && days <= 3650)) {
        return res.redirect('/admin/view-devices?msg=' + encodeURIComponent('Введите число дней от 1 до 3650'));
      }
      const r = await pool.query(
        `UPDATE devices SET expires = expires - ($1 || ' days')::INTERVAL, type = $3 WHERE device_id = $2 RETURNING expires`,
        [String(days), device_id, `Убрано −${days} дн. (${new Date().toLocaleDateString('ru-RU', { timeZone: 'Europe/Chisinau', day: '2-digit', month: '2-digit' })})`]
      );
      if (!r.rows.length) return res.redirect('/admin/view-devices?msg=' + encodeURIComponent('Устройство не найдено'));
    }
  } catch (err) {
    console.error(err);
  }
  res.redirect('/admin/view-devices');
});

// Перенос подписки со старого ID телефона на новый (см. «Перенос» в админке).
// Всё в одной транзакции: либо переехало целиком, либо ничего.
app.post('/admin/transfer', async (req, res) => {
  const from = String(req.body.from || '').trim();
  const to = String(req.body.to || '').trim();
  let msg;
  if (!isValidDeviceId(from) || !isValidDeviceId(to) || from === to) {
    return res.redirect('/admin/view-devices?msg=' + encodeURIComponent('Нужны два разных ID'));
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const old = (await client.query('SELECT * FROM devices WHERE device_id = $1 FOR UPDATE', [from])).rows[0];
    const cur = (await client.query('SELECT * FROM devices WHERE device_id = $1 FOR UPDATE', [to])).rows[0];
    if (!old || !cur) {
      msg = 'Не найден ' + (!old ? 'старый' : 'новый') + ' ID';
      await client.query('ROLLBACK');
    } else if (old.status === 'banned') {
      msg = 'Старый ID в бане — не переносим';
      await client.query('ROLLBACK');
    } else {
      // Срок и тариф — лучший из двух; модель телефона — от новой версии.
      if (new Date(old.expires) > new Date(cur.expires)) {
        await client.query(
          `UPDATE devices SET key_code = $2, expires = $3, type = $4,
             status = CASE WHEN status = 'banned' THEN status ELSE 'active' END
           WHERE device_id = $1`,
          [to, old.key_code, old.expires, old.type]
        );
      }
      await client.query('DELETE FROM devices WHERE device_id = $1', [from]);
      await client.query('INSERT INTO trial_history (device_id) VALUES ($1) ON CONFLICT DO NOTHING', [to]);

      // Приглашения: старый код водитель уже раздал — оставляем его. Новый
      // (создаётся при первом запуске) убираем, если по нему никто не пришёл.
      const oldRef = (await client.query('SELECT * FROM referrals WHERE device_id = $1', [from])).rows[0];
      if (oldRef) {
        const newRef = (await client.query('SELECT * FROM referrals WHERE device_id = $1', [to])).rows[0];
        const newUsed = newRef && (await client.query('SELECT 1 FROM referrals WHERE referred_by = $1 LIMIT 1', [newRef.code])).rows.length > 0;
        if (!newRef || !newUsed) {
          await client.query('DELETE FROM referrals WHERE device_id = $1', [to]);
          await client.query(
            'UPDATE referrals SET device_id = $2, referred_by = COALESCE(referred_by, $3) WHERE device_id = $1',
            [from, to, newRef ? newRef.referred_by : null]
          );
        }
      }

      // Чат: ник, админка, заглушка и сообщения.
      const oldChat = (await client.query('SELECT * FROM chat_users WHERE device_id = $1', [from])).rows[0];
      if (oldChat) {
        await client.query('DELETE FROM chat_users WHERE device_id = $1', [to]);
        await client.query('UPDATE chat_users SET device_id = $2 WHERE device_id = $1', [from, to]);
      }
      await client.query('UPDATE chat_messages SET device_id = $2 WHERE device_id = $1', [from, to]);
      // Отметки о клиентах: одинаковые у старого и нового не дублируем.
      await client.query(
        `DELETE FROM client_tags o USING client_tags n
         WHERE o.device_id = $1 AND n.device_id = $2 AND n.phone_hash = o.phone_hash AND n.tag = o.tag`,
        [from, to]
      );
      await client.query('UPDATE client_tags SET device_id = $2 WHERE device_id = $1', [from, to]);
      await client.query(
        `DELETE FROM client_reviews o USING client_reviews n
         WHERE o.device_id = $1 AND n.device_id = $2 AND n.phone_hash = o.phone_hash`,
        [from, to]
      );
      await client.query('UPDATE client_reviews SET device_id = $2 WHERE device_id = $1', [from, to]);
      await client.query('UPDATE road_reports SET device_id = $2 WHERE device_id = $1', [from, to]);
      await client.query('COMMIT');
      const exp = new Date(Math.max(new Date(old.expires), new Date(cur.expires)));
      msg = `Перенесено на ${to}: подписка до ${exp.toLocaleString('ru-RU', { timeZone: 'Europe/Chisinau' })}`;
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    msg = 'Ошибка переноса — ничего не изменено';
  } finally {
    client.release();
  }
  res.redirect('/admin/view-devices?msg=' + encodeURIComponent(msg));
});

// Чат, отметки о клиентах, метки на дороге, аэропорт — см. community.js.
require('./community')(app, pool, { isValidDeviceId, escapeHtml });

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT} with PostgreSQL`));
