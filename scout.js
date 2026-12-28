'use strict';

// Данные водителей для карты. Совместимость старых сборок ограничена чтением.
const CENTER = { lat: 47.0245, lon: 28.8353 };
const CELL = 0.001;            // ~110 × 75 м: точки водителей ближе — одна проверка
const FRESH_MS = 5 * 60e3;     // результат годен 5 мин
const NEAR_KM = 0.3;           // результат соседней клетки годится, если ближе 300 м
// Новое место водителя ещё не проверено (едет) — до проверки отдаём ближайшую свежую проверку поблизости, а не «?»:
// надбавка меняется зонами в несколько кварталов.
const FALLBACK_KM = 1.2, FALLBACK_MS = 3 * 60e3;
function km(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const cellOf = (lat, lon) => `${Math.round(lat / CELL)}:${Math.round(lon / CELL)}`;
const okCoord = (lat, lon) => typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon) &&
  lat > 45 && lat < 49 && lon > 26 && lon < 31;
const okSurge = v => v === null || (Number.isInteger(v) && v >= 0 && v <= 500);

// Телефон уже вычел старт каждого тарифа. Нулевая надбавка — тоже результат.
// Доставка не заменяет недоступные пассажирские тарифы.
function passengerTariff(values) {
  return ['econom', 'comfort', 'comfortplus'].find(k => Number.isInteger(values?.[k]) && okSurge(values[k])) ?? null;
}
function single(values) {
  const tariff = passengerTariff(values);
  return tariff ? values[tariff] : null;
}
function readValues(v = {}) {
  return { econom: v.econom ?? null, comfort: v.comfort ?? v.business ?? null, comfortplus: v.comfortplus ?? null, express: v.express ?? null };
}

module.exports = function registerSurge(app, { member, pool }, options = {}) {
  const now = options.now || Date.now;
  const env = options.env || process.env;
  const radiusKm = () => { const n = parseFloat(env.SCOUT_RADIUS_KM); return Number.isFinite(n) && n > 0 ? n : 20; };
  const results = new Map();  // cell → { at, value, values, lat, lon }
  // Проверки — и в базе: перезапуск сервера (каждая заливка) не должен обнулять надбавку у всех водителей.
  if (pool) {
    pool.query(`CREATE TABLE IF NOT EXISTS scout_results (cell VARCHAR(30) PRIMARY KEY, at BIGINT NOT NULL, value INT, vals TEXT, lat DOUBLE PRECISION, lon DOUBLE PRECISION)`)
      .then(() => pool.query('SELECT * FROM scout_results WHERE at > $1', [now() - FRESH_MS]))
      .then(r => r.rows.forEach(x => {
        if (results.has(x.cell)) return;
        // Старый агрегат мог выбрать максимальную надбавку, пересчитываем из сохранённых тарифов.
        let values;
        try { values = readValues(JSON.parse(x.vals || '{}')); } catch { return; }
        if (!Object.values(values).every(okSurge)) return;
        results.set(x.cell, { at: Number(x.at), value: single(values), values, lat: x.lat, lon: x.lon });
      }))
      .catch(e => console.error('scout_results:', e.message));
  }
  function store(key, r) {
    results.set(key, r);
    if (pool) pool.query(`INSERT INTO scout_results (cell, at, value, vals, lat, lon) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (cell) DO UPDATE SET at = $2, value = $3, vals = $4, lat = $5, lon = $6`,
      [key, r.at, r.value, JSON.stringify(r.values), r.lat, r.lon]).catch(() => {});
  }

  function prune() {
    const t = now();
    for (const [k, r] of results) if (t - r.at > FRESH_MS * 3) results.delete(k);
  }

  function nearest(p, radius = NEAR_KM, maxAge = FRESH_MS) {
    const t = now();
    let best = null;
    for (const r of results.values()) {
      if (t - r.at > maxAge || r.value === null) continue;
      const d = km(p, r);
      if (d <= radius && (!best || d < best.d)) best = { d, r };
    }
    return best?.r || null;
  }
  const nearestOrAround = p => nearest(p) || nearest(p, FALLBACK_KM, FALLBACK_MS);

  // Сборки до 3.0 могут запрашивать прежние адреса. Они больше не получают задач.
  for (const name of ['tasks', 'result', 'status', 'queue']) {
    app.post('/api/scout/' + name, member(async (_req, res) =>
      res.status(410).json({ ok: false, code: 'retired', tasks: [] })));
  }
  const lookup = (lat, lon) => {
    if (km(CENTER, { lat, lon }) > radiusKm()) return { surge: 0, far: true, exact: true };
    const own = results.get(cellOf(lat, lon));
    const exact = Boolean(own && own.value !== null && now() - own.at <= 30e3);
    const r = exact ? own : nearestOrAround({ lat, lon });
    return r ? { surge: r.value, tariff: passengerTariff(r.values), values: r.values, exact,
        age_s: Math.round((now() - r.at) / 1000) } : { surge: null, exact: false };
  };
  for (const name of ['near', 'probe']) {
    app.post('/api/scout/' + name, member(async (req, res) => {
      const { lat, lon, b_lat, b_lon } = req.body;
      if (!okCoord(lat, lon)) return res.status(400).json({ ok: false, code: 'bad_point' });
      prune();
      const out = { ok: true, scouting: false, ...lookup(lat, lon) };
      if (name === 'near' && okCoord(b_lat, b_lon)) {
        const b = lookup(b_lat, b_lon);
        out.surge_b = b.surge;
        if (b.tariff) out.tariff_b = b.tariff;
      }
      return res.json(out);
    }));
  }
  const REPORT_MIN_MS = 20e3;
  const reportAt = new Map(); // device → когда последний раз присылал
  app.post('/api/surge/report', member(async (req, res, deviceId) => {
    const { lat, lon } = req.body;
    const v = req.body.values || {};
    const values = readValues(v);
    if (!okCoord(lat, lon) || !Object.values(values).every(okSurge)) return res.status(400).json({ ok: false, code: 'bad_result' });
    const t = now();
    if (t - (reportAt.get(deviceId) || 0) < REPORT_MIN_MS) return res.json({ ok: true, skipped: true });
    reportAt.set(deviceId, t);
    if (reportAt.size > 5000) for (const [d, at] of reportAt) if (t - at > FRESH_MS) reportAt.delete(d);
    if (km(CENTER, { lat, lon }) > radiusKm()) return res.json({ ok: true, far: true });
    const value = single(values);
    if (value === null) return res.json({ ok: true, skipped: true });
    const key = cellOf(lat, lon);
    prune();
    store(key, { at: t, value, values, lat, lon });
    res.json({ ok: true, value });
  }));

  app.post('/api/surge/around', member(async (req, res) => {
    const { lat, lon } = req.body;
    if (!okCoord(lat, lon)) return res.status(400).json({ ok: false, code: 'bad_point' });
    const radius = Math.min(Math.max(Number(req.body.km) || 1.5, 0.3), 5);
    const maxAge = Math.min(Math.max((Number(req.body.max_age_s) || 300) * 1000, 60e3), FRESH_MS);
    prune();
    const t = now(), p = { lat, lon };
    const points = [...results.values()]
      .filter(r => t - r.at <= maxAge && r.value !== null)
      .map(r => ({ r, d: km(p, r) }))
      .filter(x => x.d <= radius)
      .sort((a, b) => a.d - b.d)
      .slice(0, 60)
      .map(({ r, d }) => ({ lat: +r.lat.toFixed(5), lon: +r.lon.toFixed(5), km: +d.toFixed(2), value: r.value, tariff: passengerTariff(r.values), values: r.values, age_s: Math.round((t - r.at) / 1000) }));
    res.json({ ok: true, points });
  }));

};

module.exports.single = single;
module.exports.km = km;
