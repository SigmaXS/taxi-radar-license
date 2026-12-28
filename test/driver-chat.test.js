'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const register = require('../community');
const page = require('../driver_chat_page');

test('admin chat uses the existing admin navigation and renders public text as text', () => {
  const html = page('example', true);
  assert.match(html, /<a href="\/admin\/chat" aria-current="page">Чат водителей/);
  assert.match(html, /уведомлени/i);
  assert.match(html, /Ответ увидят все участники/);
  assert.match(html, /Telegram включён/);
  assert.match(page('example', false), /Telegram не подключён/);
  assert.doesNotMatch(html, /innerHTML|insertAdjacentHTML|TELEGRAM_BOT_TOKEN/);
  assert.doesNotThrow(() => new Function(html.match(/<script nonce="example">([\s\S]+?)<\/script>/)[1]));
});

function setup(pool, options) {
  const routes = new Map();
  const app = { locals: {}, get: (p, fn) => routes.set(p, fn), post: (p, fn) => routes.set(p, fn) };
  const timeout = global.setTimeout;
  const interval = global.setInterval;
  global.setTimeout = global.setInterval = () => ({ unref() {} });
  try {
    register(app, pool, { isValidDeviceId: d => d === 'driver', escapeHtml: String, chatOptions: options });
  } finally {
    global.setTimeout = timeout;
    global.setInterval = interval;
  }
  return async (route, body, headers = {}) => {
    let status = 200, data;
    const res = {
      status(s) { status = s; return this; },
      set(){ return this; },
      json(json){ data = json; }
    };
    await routes.get(route)({ body, query: body, is: () => true, get: key => headers[key] }, res);
    return { status, data };
  };
}

test('no subscription or no admin origin prevents a send, no Telegram fallback to group or payments', async () => {
  let insert;
  const call = setup({ async query(sql, args) {
    if (sql.startsWith('SELECT status')) return { rows: [{ status:'active', expires: Date.now() + 85000 }] };
    if (sql.startsWith('SELECT nickname')) return { rows: [{ nickname:'Driver' }] };
    if (sql.startsWith('INSERT INTO chat_messages')) { insert = args; return { rows:[{ id:55 }] }; }
    return { rows: [] };
  } }, {
    env: { TELEGRAM_BOT_TOKEN: 'mock', TELEGRAM_GROUP_CHAT_ID:'public', TELEGRAM_PAY_CHAT_ID:'payments' },
    fetchImpl: () => assert.fail('Invalid alert destination')
  });
  assert.equal((await call('/admin/chat/send', { text:'test' })).status, 403);
  assert.equal((await call('/api/chat/send', { text:'test' })).status, 403);
  assert.equal(insert, undefined);
  const r = await call('/api/chat/send', { text:'hello', device_id:'driver', nickname:'spoofed' });
  assert.equal(r.data.id, 55);
  assert.deepEqual(insert, ['driver','Driver','hello',null,false]);
});

// Optional local PostgreSQL in WASM. No live database or network access.
let PGlite;
try { PGlite = require('@electric-sql/pglite').PGlite; } catch { /* test-only dependency */ }
test('PostgreSQL history, moderation, durable retries and web publishing', { skip: !PGlite }, async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE TABLE devices(device_id TEXT, status TEXT, expires TIMESTAMP);
    INSERT INTO devices VALUES ('driver','active',NOW() + INTERVAL '1 day')`);
  let ready;
  const pool = {
    async query(sql, args) {
      if (sql.includes('CREATE TABLE IF NOT EXISTS chat_users')) {
        ready = db.exec(sql);
        return ready;
      }
      if (!/chat_messages|chat_users|^SELECT status, expires FROM devices/.test(sql)) return { rows: [] };
      return db.query(sql, args);
    }
  };
  let drain;
  const timeout = global.setTimeout;
  global.setTimeout = (fn, ...args) => {
    if(fn.name !== 'drain') return timeout(fn, ...args);
    drain = fn;
    return { unref() {} };
  };
  t.after(() => { global.setTimeout = timeout; });
  const alerts = [];
  const call = setup(pool, {
    env: { TELEGRAM_BOT_TOKEN:'mock', TELEGRAM_ADMIN_CHAT_ID:'admin', TELEGRAM_GROUP_CHAT_ID:'public' },
    fetchImpl: async (_, req) => {
      alerts.push(JSON.parse(req.body));
      return { ok: alerts.length > 1, json: async () => ({ok: alerts.length > 1}) };
    }
  });
  await ready;
  const driver = (method, data) => call('/api/chat/' + method, {device_id:'driver', ...data}).then(r => r.data);
  await db.exec(`INSERT INTO chat_users(device_id,nickname) VALUES ('driver','Iulian');
      INSERT INTO chat_messages(device_id,nickname,text)
      SELECT 'driver','Iulian','archived-' || i FROM generate_series(1,57) i;
      UPDATE chat_messages SET deleted=true WHERE id=4`);
  const tail = await driver('list', {});
  assert.equal(tail.messages.length, 50);
  assert.equal(tail.messages[0].id, 8);
  assert.equal(tail.has_more, true);
  const earlier = await driver('list', {before: 8});
  assert.deepEqual(earlier.messages.map(m => m.id), [1,2,3,5,6,7]);
  assert.equal(earlier.has_more, false);
  const id = (await driver('send', { text:'driver-secret', reply_to: 5 })).id;
  assert.equal(id, 58);
  const received = await driver('list', {after: 57});
  assert.equal(received.messages[0].reply_text, 'archived-5');
  assert.equal(received.messages[0].mine, true);
  const pending = async () => (await db.query('SELECT id, alert_attempts FROM chat_messages WHERE alert_due IS NOT NULL')).rows;
  assert.deepEqual(await pending(), [{ id, alert_attempts: 0 }]);
  await drain();
  assert.deepEqual(await pending(), [{ id, alert_attempts: 1 }]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].chat_id, 'admin');
  assert.doesNotMatch(alerts[0].text, /driver-secret|Iulian/);
  await drain(); // retry not due yet
  assert.equal(alerts.length, 1);
  await db.exec('UPDATE chat_messages SET alert_due=NOW() WHERE alert_due IS NOT NULL');
  await drain();
  assert.equal(alerts.length, 2);
  assert.deepEqual(await pending(), []);
  const web = await call('/admin/chat/send', { text:'hello everyone' }, {
    'X-Chat':'1', Host:'admin.test', Origin:'https://admin.test'
  });
  assert.equal(web.data.ok, true);
  const newer = await driver('list', {after: id});
  assert.equal(newer.messages[0].admin, true);
  assert.equal(newer.messages[0].mine, false);
  assert.equal(newer.messages[0].text, 'hello everyone');
  assert.deepEqual(await pending(), []);
  assert.equal((await driver('delete', {id})).ok, true);
  const history = (await call('/admin/chat/history', {after:57})).data;
  assert.deepEqual(history.messages.map(m => m.id), [web.data.id]);
  assert.equal(history.messages[0].mine, true);
  const refresh = (await call('/admin/chat/history', {after:web.data.id})).data;
  assert.deepEqual(refresh.changed.find(m => m.id === id), { id, deleted:true });
});
