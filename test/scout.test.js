const test = require('node:test');
const assert = require('node:assert/strict');
const register = require('../scout');

function fixture(env = { SCOUT_DEVICE_IDS: 'scout-1' }) {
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

test('driver point is queued, scout checks it, driver gets the surge', async () => {
  const f = fixture();
  const first = await f.call('/api/scout/near', { lat: 46.9939, lon: 28.8505 });
  assert.equal(first.surge, null);
  const tasks = await f.call('/api/scout/tasks', {}, 'scout-1');
  assert.equal(tasks.points.length, 1);
  assert.ok(Math.abs(tasks.points[0].lat - 46.994) < 1e-9);
  await f.call('/api/scout/result', { ...tasks.points[0], values: { econom: null, comfort: 55, comfortplus: 55 } }, 'scout-1');
  f.tick(30e3);
  const again = await f.call('/api/scout/near', { lat: 46.9941, lon: 28.8507 });
  assert.equal(again.surge, 55); // нет машин Эконома — берём Комфорт: надбавка одна на все тарифы
});

test('far from Chisinau: 0 at once, no scouting', async () => {
  const f = fixture();
  const r = await f.call('/api/scout/near', { lat: 47.30, lon: 28.60 });
  assert.equal(r.surge, 0); assert.equal(r.far, true);
  assert.equal((await f.call('/api/scout/tasks', {}, 'scout-1')).points.length, 0);
});

test('only listed scouts get tasks or post results', async () => {
  const f = fixture();
  assert.equal((await f.call('/api/scout/tasks', {}, 'driver-1')).status, 403);
  assert.equal((await f.call('/api/scout/result', { lat: 47, lon: 28.8, values: {} }, 'driver-1')).status, 403);
});

test('no cars on any tariff is no data, not zero; old results expire', async () => {
  const f = fixture();
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 });
  await f.call('/api/scout/result', { lat: 47.0, lon: 28.85, values: { econom: null, comfort: null, comfortplus: null } }, 'scout-1');
  assert.equal((await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 })).surge, null);
  await f.call('/api/scout/result', { lat: 47.0, lon: 28.85, values: { econom: 15, comfort: 15, comfortplus: 15 } }, 'scout-1');
  assert.equal((await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 })).surge, 15);
  f.tick(6 * 60e3);
  assert.equal((await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 })).surge, null);
});

test('a point handed to the scout is not handed out again for a minute', async () => {
  const f = fixture();
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 });
  assert.equal((await f.call('/api/scout/tasks', {}, 'scout-1')).points.length, 1);
  assert.equal((await f.call('/api/scout/tasks', {}, 'scout-1')).points.length, 0);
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
  await f.call('/api/scout/result', { ...p, values: { express: 30 } }, 'scout-1');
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

test('point B is checked after driver points and at most every 2.5 minutes', async () => {
  const f = fixture();
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85, b_lat: 47.05, b_lon: 28.80 });
  const t1 = await f.call('/api/scout/tasks', {}, 'scout-1');
  assert.equal(t1.points.length, 2);
  assert.ok(Math.abs(t1.points[0].lat - 47.0) < 1e-9, 'driver point first');
  await f.call('/api/scout/result', { lat: 47.05, lon: 28.80, values: { econom: 35, comfort: 35, comfortplus: 35 } }, 'scout-1');
  await f.call('/api/scout/result', { lat: 47.0, lon: 28.85, values: { econom: 15, comfort: 15, comfortplus: 15 } }, 'scout-1');
  const r = await f.call('/api/scout/near', { lat: 47.0, lon: 28.85, b_lat: 47.05, b_lon: 28.80 });
  assert.equal(r.surge, 15); assert.equal(r.surge_b, 35);
  f.tick(90e3);
  const t2 = await f.call('/api/scout/tasks', {}, 'scout-1');
  assert.equal(t2.points.length, 1, 'after 90 s only the driver point is due');
});

test('few driver points are rechecked every 20 s, many every minute', async () => {
  const f = fixture();
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 });
  await f.call('/api/scout/tasks', {}, 'scout-1');
  await f.call('/api/scout/result', { lat: 47.0, lon: 28.85, values: { econom: 15, comfort: 15, comfortplus: 15 } }, 'scout-1');
  f.tick(25e3);
  assert.equal((await f.call('/api/scout/tasks', {}, 'scout-1')).points.length, 1, 'one driver: due again after 20 s');
  for (let i = 0; i < 6; i++) await f.call('/api/scout/near', { lat: 47.01 + i * 0.01, lon: 28.85 }, 'driver-' + (i + 2));
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 });
  await f.call('/api/scout/result', { lat: 47.0, lon: 28.85, values: { econom: 15, comfort: 15, comfortplus: 15 } }, 'scout-1');
  f.tick(25e3);
  const t = await f.call('/api/scout/tasks', {}, 'scout-1');
  assert.ok(!t.points.some(p => Math.abs(p.lat - 47.0) < 1e-9), 'seven drivers: not due after 25 s');
});

test('a driver who moved: the old point leaves the queue at once', async () => {
  const f = fixture();
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 }, 'driver-1');
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 }, 'driver-2');
  await f.call('/api/scout/near', { lat: 47.02, lon: 28.85 }, 'driver-1'); // уехал
  let t = await f.call('/api/scout/tasks', {}, 'scout-1');
  assert.equal(t.points.length, 2, 'driver-2 still stands at the old point');
  f.tick(30e3);
  await f.call('/api/scout/near', { lat: 47.04, lon: 28.85 }, 'driver-2'); // и этот уехал
  await f.call('/api/scout/near', { lat: 47.02, lon: 28.85 }, 'driver-1');
  f.tick(30e3);
  t = await f.call('/api/scout/tasks', {}, 'scout-1');
  assert.ok(!t.points.some(p => Math.abs(p.lat - 47.0) < 1e-9), 'nobody at the old point any more');
});

test('driver on the move: a fresh check within 1.2 km is used until the new point is checked', async () => {
  const f = fixture();
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 });
  await f.call('/api/scout/result', { lat: 47.0, lon: 28.85, values: { econom: 15, comfort: 15, comfortplus: 15 } }, 'scout-1');
  const moved = await f.call('/api/scout/near', { lat: 47.008, lon: 28.85 }); // ~0.9 км
  assert.equal(moved.surge, 15);
  const far = await f.call('/api/scout/near', { lat: 47.03, lon: 28.85 }, 'driver-9'); // ~3.3 км
  assert.equal(far.surge, null);
  f.tick(4 * 60e3);
  assert.equal((await f.call('/api/scout/near', { lat: 47.008, lon: 28.85 }, 'driver-8')).surge, null, 'too old for the fallback');
});

test("scout phones' own location is not queued", async () => {
  const f = fixture();
  await f.call('/api/scout/tasks', {}, 'scout-1'); // разведчик за работой
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 }, 'scout-1');
  assert.equal((await f.call('/api/scout/tasks', {}, 'scout-1')).points.length, 0);
});



test('a listed scout phone that is not scouting is queued like a driver', async () => {
  const f = fixture();
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 }, 'scout-1');
  assert.equal((await f.call('/api/scout/tasks', {}, 'scout-1')).points.length, 1);
  f.tick(30e3);
  await f.call('/api/scout/near', { lat: 47.01, lon: 28.86 }, 'scout-1'); // разведывает — своё место не ставим
  assert.equal((await f.call('/api/scout/queue', {}, 'scout-1')).points.length, 1);
});

test('tap on the widget: driver point goes first even if checked 40 s ago', async () => {
  const f = fixture();
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85 }, 'd1');
  await f.call('/api/scout/near', { lat: 47.01, lon: 28.86 }, 'd2');
  await f.call('/api/scout/result', { lat: 47.0, lon: 28.85, values: { econom: 15, comfort: 15, comfortplus: 15 } }, 'scout-1');
  f.tick(40e3);
  await f.call('/api/scout/near', { lat: 47.0, lon: 28.85, urgent: true }, 'd1');
  const pts = (await f.call('/api/scout/tasks', { limit: 1 }, 'scout-1')).points;
  assert.ok(Math.abs(pts[0].lat - 47.0) < 1e-9);
});

test('map flag: probe queues the point urgently and answers exact after the check', async () => {
  const f = fixture();
  const first = await f.call('/api/scout/probe', { lat: 47.02, lon: 28.83 }, 'd1');
  assert.equal(first.surge, null); assert.equal(first.exact, false);
  const pts = (await f.call('/api/scout/tasks', {}, 'scout-1')).points;
  assert.equal(pts.length, 1);
  await f.call('/api/scout/result', { ...pts[0], values: { econom: 35, comfort: 35, comfortplus: 35 } }, 'scout-1');
  const again = await f.call('/api/scout/probe', { lat: 47.0201, lon: 28.8301 }, 'd1');
  assert.equal(again.surge, 35); assert.equal(again.exact, true);
  assert.equal((await f.call('/api/scout/tasks', {}, 'scout-1')).points.length, 0); // флажок — не место водителя
});

test('drivers share surge: report from one, around for another, no scout needed', async () => {
  const f = fixture({ SCOUT_DEVICE_IDS: '' });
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
