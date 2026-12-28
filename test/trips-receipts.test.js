const test = require('node:test');
const assert = require('node:assert/strict');
const register = require('../community');
const { explain, diagnose, fareSql } = require('../trips');

const key = '1f77e722-e9f0-45c0-98c0-ccab39c1e089';
const start = { client_id: key, receipt: true, est_price: 60, tariff: 'test', from: 'A', to: 'B' };
const receipt = { client_id: key, receipt: true, yandex_bani: 6620, income_bani: 7120,
  received_bani: 7120, pro_bonus_bani: 500, options_bani: 0, meter_bani: 6575, real_price: 66, payment: 'cash' };

// No real server, no durable storage. Test the registered handlers, bound arguments and SQL guards.
function fixture() {
  const routes = new Map(), queries = [], trips = [];
  const result = rows => ({ rows, rowCount: rows.length });
  const pool = { async query(sql, args = []) {
    sql = sql.trim().replace(/\s+/g, ' ');
    queries.push({ sql, args });
    if (sql.startsWith('SELECT status')) return result([{ status: 'active', expires: new Date(Date.now() + 60000) }]);
    if (sql.startsWith('SELECT id FROM trip_reports WHERE device_id')) {
      return result(trips.filter(t => t.device_id === args[0] && t.client_id === args[1] &&
        (!sql.includes('finished IS NOT NULL') || t.finished)));
    }
    if (sql.startsWith('INSERT INTO trip_reports')) {
      const [tariff, stops, surge, est_price, est_km, est_min, nav_km, nav_min, nav_price, device_id, route_from, route_to, client_id] = args;
      if (client_id && trips.some(t => t.device_id === device_id && t.client_id === client_id)) return result([]);
      const row = { id: trips.length + 1, tariff, stops, surge, est_price, est_km, est_min, nav_km, nav_min, nav_price,
        device_id, route_from, route_to, client_id, created: new Date(), finished: null, received_manual: false };
      trips.push(row);
      return result([row]);
    }
    if (sql.startsWith('UPDATE trip_reports SET real_price = $3')) {
      const [owner, uuid, real_price, real_min, note, , receipt, yandex_bani, income_bani, meter_bani, pro_bonus_bani, options_bani, payment, received_bani] = args;
      const t = trips.find(r => r.device_id === owner && r.client_id === uuid && !r.finished);
      if (!t) return result([]);
      Object.assign(t, { real_price, real_min, note, receipt, yandex_bani, income_bani, received_bani,
        meter_bani, pro_bonus_bani, options_bani, payment, finished: new Date() });
      return result([t]);
    }
    if (sql.startsWith('UPDATE trip_reports SET received_bani')) {
      const t = trips.find(r => r.device_id === args[0] && r.client_id === args[1] && r.finished);
      if (!t) return result([]);
      Object.assign(t, { received_bani: args[2], received_manual: true });
      return result([t]);
    }
    if (sql.startsWith('SELECT id, created, tariff')) return result(trips.filter(t => t.device_id === args[0]));
    if (sql.startsWith('SELECT * FROM trip_reports ORDER BY')) return result(trips);
    if (sql.startsWith('SELECT COUNT(*) AS n, AVG(')) return result([{ n: '0' }]);
    return result([]);
  } };
  const later = global.setTimeout, interval = global.setInterval;
  global.setTimeout = global.setInterval = () => ({ unref() {} });
  const route = (path, cb) => routes.set(path, cb);
  try {
    register({ locals: {}, get: route, post: route }, pool, {
      isValidDeviceId: id => id === 'owner' || id === 'other',
      escapeHtml: value => String(value).replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    });
  } finally {
    global.setTimeout = later;
    global.setInterval = interval;
  }
  async function call(name, values = {}, device_id = 'owner') {
    const res = { statusCode: 200, status(n) { this.statusCode = n; return this; },
      json(x) { this.out = x; return this; }, send(x) { this.out = x; return this; } };
    const path = name.startsWith('/') ? name : '/api/trips/' + name;
    await routes.get(path)({ body: { device_id, ...values }, query: {} }, res);
    assert.ok(res.statusCode < 500);
    return res.out;
  }
  return { call, trips, queries, mine: async () => (await call('mine')).trips[0] };
}

test('receipt without estimate stores sentinel only internally, all exact amounts returned; extra metadata ignored', async () => {
  const f = fixture();
  assert.equal((await f.call('start', { ...start, est_price: null, phone: 'do-not-transmit', memo: 'private' })).ok, true);
  assert.equal(f.trips[0].est_price, 0);
  assert.equal((await f.call('finish', receipt)).ok, true);
  const row = await f.mine();
  assert.equal(row.est_price, null);
  assert.match(row.reasons[0].ru, /Нет оценки/);
  for (const field of Object.keys(receipt).filter(k => k !== 'client_id')) assert.equal(row[field], receipt[field]);
  assert.equal(row.key, key);
  assert.doesNotMatch(JSON.stringify(f.queries.map(q => q.args)), /do-not-transmit|private/);
  const migration = f.queries.find(q => q.sql.includes('ADD COLUMN IF NOT EXISTS income_bani')).sql;
  assert.doesNotMatch(migration, /\b(?:DROP|TRUNCATE|DELETE|UPDATE)\b/);
});

test('payment of zero and no income are distinct; a manual confirmation keeps the original null values', async () => {
  const f = fixture();
  await f.call('start', start);
  await f.call('finish', { client_id: key, receipt: true, yandex_bani: 0, income_bani: null, payment: 'card', real_price: 80 });
  const row = await f.mine();
  assert.equal(row.yandex_bani, 0);
  assert.equal(row.real_price, null);
  assert.equal(row.income_bani, null);
  assert.equal(row.received_bani, null);
  assert.match(row.reasons[0].ru, /нулю/);
  assert.equal((await f.call('received', { client_id: key, received_bani: 0 })).ok, true);
  assert.equal((await f.mine()).income_bani, null);
  assert.equal((await f.mine()).received_bani, 0);
});

test('conflicting reading keeps the printed income but remains unconfirmed until a manual correction', async () => {
  const f = fixture();
  await f.call('start', start);
  await f.call('finish', { ...receipt, pro_bonus_bani: 0, received_bani: null, note: 'на проверку' });
  const row = await f.mine();
  assert.equal(row.income_bani, 7120);
  assert.equal(row.received_bani, null);
  assert.equal(row.real_price, null);
  assert.equal(row.yandex_bani, 6620);
  assert.match(row.reasons[0].ru, /проверки/);
  assert.match(f.queries.find(q => q.sql.startsWith('UPDATE trip_reports SET real_price =')).sql,
    /received_bani = CASE WHEN received_manual THEN received_bani ELSE \$14 END/);
  assert.match(fareSql.valid, /received_bani IS NOT NULL/);
});

test('manual correction requires owner and completed journey; replay cannot rewrite receipt or correction', async () => {
  const f = fixture(), edit = { client_id: key, received_bani: 6701 };
  await f.call('start', start);
  assert.equal((await f.call('received', edit)).ok, false);
  assert.equal((await f.call('finish', receipt, 'other')).ok, false);
  assert.equal((await f.call('finish', receipt)).ok, true);
  assert.equal((await f.call('received', edit, 'unknown')).ok, false);
  assert.equal((await f.call('received', edit, 'other')).ok, false);
  assert.equal((await f.call('received', edit)).ok, true);
  assert.equal((await f.call('finish', { ...receipt, yandex_bani: 1 })).ok, true);
  assert.equal((await f.call('start', start)).ok, true);
  assert.equal(f.trips.length, 1);
  const row = await f.mine();
  assert.equal(row.received_bani, 6701);
  assert.equal(row.received_manual, true);
  assert.equal(row.yandex_bani, 6620);
  assert.equal(row.income_bani, 7120);
  assert.deepEqual((await f.call('mine', {}, 'other')).trips, []);
  const guard = f.queries.find(q => q.sql.startsWith('UPDATE trip_reports SET received_bani')).sql;
  assert.match(guard, /WHERE device_id = \$1 AND client_id = \$2 AND finished IS NOT NULL/);
  assert.doesNotMatch(guard, /yandex_bani|income_bani|real_price/);
  assert.match(f.queries.find(q => q.sql.startsWith('UPDATE trip_reports SET real_price =')).sql,
    /WHERE device_id = \$1 AND client_id = \$2 AND finished IS NULL/);
});

test('legacy clients keep whole lei, duplicate starts are idempotent within each device', async () => {
  const f = fixture();
  assert.equal((await f.call('start', { client_id: key, est_price: null })).ok, false);
  const legacy = { client_id: key, est_price: 82 };
  await Promise.all([f.call('start', legacy), f.call('start', legacy)]);
  await f.call('start', legacy, 'other');
  assert.equal(f.trips.length, 2);
  assert.match(f.queries.find(q => q.sql.startsWith('INSERT INTO trip_reports')).sql, /ON CONFLICT \(device_id, client_id\).*DO NOTHING/);
  await f.call('finish', { client_id: key, real_price: 83, real_min: 5 });
  const row = await f.mine();
  assert.equal(row.receipt, false);
  assert.equal(row.real_price, 83);
  assert.equal(row.yandex_bani, null);
  assert.match(row.reasons[0].ru, /совпала/);
});

test('negative, oversized, fractional and malformed amounts are rejected', async () => {
  const f = fixture();
  await f.call('start', start);
  for (const amount of [-1, 2000001, 3.14, false, [], '260']) {
    assert.equal((await f.call('finish', { ...receipt, yandex_bani: amount })).ok, false);
  }
  assert.equal((await f.call('finish', { ...receipt, payment: 'other' })).ok, false);
  assert.equal((await f.call('finish', { ...receipt, received_bani: 10 })).ok, false);
  assert.equal((await f.call('finish', { ...receipt, client_id: '' })).ok, false);
  assert.equal((await f.call('finish', receipt)).ok, true);
  for (const amount of [null, -1, 10000001, 3.14, '260', {}, true]) {
    assert.equal((await f.call('received', { client_id: key, received_bani: amount })).ok, false);
  }
  assert.equal((await f.call('received', { client_id: key, received_bani: 10000000 })).ok, true);
});

test('legacy record id completion still receives the old price and is scoped to the device', async () => {
  const f = fixture();
  const r = await f.call('start', { est_price: 73, tariff: 'test' });
  assert.equal(r.ok, true);
  assert.equal((await f.call('finish', { id: r.id, real_price: 72, real_km: 3.1, real_min: 12 })).ok, true);
  const query = f.queries.find(q => q.sql.startsWith('UPDATE trip_reports SET real_price = $2'));
  assert.deepEqual(query.args, [1, 72, 3.1, 12, null, 'owner']);
  assert.match(query.sql, /device_id = \$6/);
});

test('replaying a known start does not consume the trip budget for a new ride', async () => {
  const f = fixture();
  for (let i = 0; i < 24; i++) assert.equal((await f.call('start', start)).ok, true);
  assert.equal((await f.call('start', { ...start, client_id: 'second-trip' })).ok, true);
  assert.equal(f.trips.length, 2);
});

test('accuracy uses passenger amount including decimals, never income, options or personal corrections', async () => {
  const t = { ...receipt, est_price: 61, finished: true, nav_price: 61 };
  assert.equal(diagnose(t).code, 'review');
  assert.equal(diagnose({ ...t, est_price: 0 }).code, 'no_estimate');
  assert.equal(diagnose({ ...t, pro_bonus_bani: 0, options_bani: 100 }).code, 'review');
  assert.doesNotMatch(explain({ ...t, pro_bonus_bani: null })[0].ru, /совпала/);
  assert.match(explain({ ...t, pro_bonus_bani: 0, est_price: 66 })[0].ru, /0,2 L/);
  assert.match(fareSql.valid, /finished IS NOT NULL AND note IS NULL AND est_price > 0/);
  assert.match(fareSql.valid, /yandex_bani > 0/);
  assert.match(fareSql.valid, /COALESCE\(pro_bonus_bani, 0\) = 0/);
  assert.match(fareSql.valid, /COALESCE\(options_bani, 0\) = 0/);
  assert.doesNotMatch(fareSql.passenger, /income|received/);
});

test('admin uses exact values, escaped route, responsive rows and shared filter in all three statistics', async () => {
  const f = fixture();
  await f.call('start', { ...start, from: '<test>' });
  await f.call('finish', receipt);
  await f.call('received', { client_id: key, received_bani: 7601 });
  const html = await f.call('/admin/trips');
  assert.match(html, /name="viewport"/);
  assert.match(html, /class="admin-cards"/);
  assert.match(html, /data-label="Итог"/);
  assert.match(html, /66,20 L/);
  assert.match(html, /71,20 L/);
  assert.match(html, /76,01 L/);
  assert.match(html, /вручную/);
  assert.match(html, /&lt;test&gt;/);
  assert.doesNotMatch(html, /<test>/);
  assert.equal(f.queries.filter(q => q.sql.includes(fareSql.valid.replace(/\s+/g, ' '))).length, 3);
});
