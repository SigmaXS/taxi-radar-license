const test = require('node:test');
const assert = require('node:assert/strict');
const register = require('../scout');

function fixture(env = {}) {
  const routes = {};
  let t = 1800000000000;
  const stats = register({ post: (path, fn) => { routes[path] = fn; }, get: (path, fn) => { routes['GET ' + path] = fn; } }, {
    member: fn => (req, res) => fn(req, res, req.device)
  }, { env, now: () => t });
  const call = async (path, body, device = 'driver-1') => {
    let status = 200, result;
    const res = { status(v) { status = v; return this; }, json(v) { result = v; return this; } };
    await routes[path]({ body, device }, res);
    return { status, ...result };
  };
  return { call, stats, tick: ms => { t += ms; } };
}

test('legacy clients cannot dispatch tasks or overwrite shared observations', async () => {
  const f = fixture({ SCOUT_DEVICE_IDS: 'old' });
  const p = { lat: 47.01, lon: 28.86 };
  for (const name of ['tasks', 'queue', 'status', 'result']) {
    const reply = await f.call('/api/scout/' + name, { ...p, values: { econom: 50 } }, 'old');
    assert.equal(reply.status, 410);
    assert.deepEqual(reply.tasks, []);
  }
  assert.equal((await f.call('/api/scout/probe', p)).surge, null);
  assert.equal((await f.call('/api/scout/near', {lat: 48, lon: 28})).far, true);
  assert.equal((await f.call('/api/scout/near', {})).status, 400);
});

test('passenger fares use Economy, then Comfort, then Comfort+, including a real zero', () => {
  assert.equal(register.single({ econom: 15, comfort: 15, comfortplus: 35 }), 15);
  assert.equal(register.single({ econom: 15, comfort: 35, comfortplus: null }), 15);
  assert.equal(register.single({ econom: 15, comfort: 6, comfortplus: 6 }), 15, 'Econom wins over a comfort majority');
  assert.equal(register.single({ econom: null, comfort: 35, comfortplus: 15 }), 35);
  assert.equal(register.single({ econom: null, comfort: null, comfortplus: null }), null);
  assert.equal(register.single({ econom: null, comfort: 15, comfortplus: 30, express: 30 }), 15);
  assert.equal(register.single({ econom: 0, comfort: 15 }), 0);
  assert.equal(register.single({ econom: null, comfort: 0, comfortplus: 35 }), 0);
  assert.equal(register.single({ comfortplus: 35, express: 55 }), 35);
  assert.equal(register.single({ express: 55 }), null);
});

test('driver, destination, flag and nearby agree on the Comfort amount when Economy is unavailable', async () => {
  const f = fixture();
  const p = { lat: 47.01, lon: 28.86 };
  const values = { econom: null, business: 60 - 45, comfortplus: 30, express: 30 };
  const rep = await f.call('/api/surge/report', { ...p, values }, 'driver-a');
  assert.equal(rep.value, 15);
  const driver = await f.call('/api/scout/near', { ...p, b_lat: p.lat, b_lon: p.lon });
  assert.deepEqual([driver.surge, driver.surge_b, driver.tariff, driver.tariff_b], [15, 15, 'comfort', 'comfort']);
  const flag = await f.call('/api/scout/probe', p);
  assert.deepEqual([flag.surge, flag.tariff], [15, 'comfort']);
  const point = (await f.call('/api/surge/around', p)).points[0];
  assert.deepEqual([point.value, point.values.comfort, point.tariff], [15, 15, 'comfort']);
});

test('restart recomputes the saved aggregate without touching stored data', async () => {
  const routes = {};
  const p = { lat: 47.01, lon: 28.86 };
  const row = { ...p, at: Date.now(), cell: 'cell', value: 30, vals: '{"comfort":15,"comfortplus":30}' };
  const pool = { query: async sql => ({ rows: sql.startsWith('SELECT') ? [row] : [] }) };
  register({ post(path, fn) { routes[path] = fn; }, get() {} }, { pool, member: fn => fn }, { env: {} });
  await new Promise(resolve => setImmediate(resolve));
  let result;
  await routes['/api/surge/around']({ body: p }, { json: x => { result = x; } });
  assert.equal(result.points[0].value, 15);
  assert.equal(row.value, 30);
});

test('drivers share surge: report from one, around for another, no scout needed', async () => {
  const f = fixture();
  const rep = await f.call('/api/surge/report', { lat: 47.0100, lon: 28.8600, values: { econom: 35, comfort: 35, comfortplus: 55, express: null } }, 'driver-a');
  assert.equal(rep.value, 35);
  // Повтор раньше 20 с — пропускаем.
  assert.equal((await f.call('/api/surge/report', { lat: 47.0100, lon: 28.8600, values: { econom: 55 } }, 'driver-a')).skipped, true);
  f.tick(60e3);
  const around = await f.call('/api/surge/around', { lat: 47.0050, lon: 28.8600, km: 1.5 }, 'driver-b');
  assert.equal(around.points.length, 1);
  assert.equal(around.points[0].values.econom, 35);
  assert.ok(around.points[0].km > 0.4 && around.points[0].km < 0.7);
  // Тот же результат видит и обычный запрос надбавки рядом.
  assert.equal((await f.call('/api/scout/near', { lat: 47.0101, lon: 28.8601 }, 'driver-c')).surge, 35);
  // Старше 5 минут — не отдаём.
  f.tick(5 * 60e3);
  assert.equal((await f.call('/api/surge/around', { lat: 47.0050, lon: 28.8600 }, 'driver-b')).points.length, 0);
  // Мусор не принимаем.
  assert.equal((await f.call('/api/surge/report', { lat: 47.01, lon: 28.86, values: { econom: -5 } }, 'driver-z')).status, 400);
});
