'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { IncomingMessage, ServerResponse } = require('node:http');
const { PassThrough } = require('node:stream');
const express = require('express');
const register = require('../kishspin');

const host = 'admin.example.test';
const origin = 'https://' + host;
const base = '/admin/kishspin';
const token = 'c'.repeat(64);
const digest = value => createHash('sha256').update(value).digest('hex');
const issued = { code: 'ABCDEF23456', valid_hours: 24, redeem_before: 1900000000 + 7 * 86400 };
const id = digest(issued.code);
const device = '0123456789abcdef'.repeat(4);
const active = { id, created: 1899999900, start: 1899999950, device, hint: 'XY29', batchNumber: 10 };
const unused = { id: 'b'.repeat(64), created: 1899999980, start: null, device: null, hint: '', batchNumber: null };
const list = { now: 1900000000, codes: [active, unused] };

// Exercise the real Express router and JSON parser without opening a listening socket.
function request(app, path, { body, admin = true, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.encrypted = true;
    const req = new IncomingMessage(socket);
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    req.method = payload ? 'POST' : 'GET';
    req.url = base + path;
    req.headers = {
      host, 'x-kishspin': '1',
      ...(admin && { 'x-test-admin': 'yes' }),
      ...(payload && { origin, 'content-type': 'application/json', 'content-length': String(payload.length) }),
      ...headers
    };
    const res = new ServerResponse(req);
    res.end = function (chunk) {
      const text = chunk == null ? '' : chunk.toString();
      const type = String(res.getHeader('Content-Type') || '');
      resolve({ status: res.statusCode, text, headers: res.getHeaders(),
        json: type.startsWith('application/json') ? JSON.parse(text) : undefined });
      return res;
    };
    app.handle(req, res, err => reject(err || Error('Unhandled route ' + req.url)));
    if (payload) req.push(payload);
    req.push(null);
  });
}

function fixture({ upstream, failHint = false } = {}) {
  const app = express();
  const labels = new Map();
  const calls = [];
  const sql = [];
  const pool = {
    async query(text, args = []) {
      const q = text.replace(/\s+/g, ' ').trim();
      sql.push(q);
      if (/^CREATE TABLE IF NOT EXISTS kishspin_(link|labels)\b/i.test(q) ||
          /^INSERT INTO kishspin_link\b/i.test(q)) return { rows: [] };
      if (/^SELECT token FROM kishspin_link\b/i.test(q)) return { rows: [{ token }] };
      if (/^SELECT id, label, hint FROM kishspin_labels\b/i.test(q)) return { rows: [...labels.values()] };
      const insert = q.match(/^INSERT INTO kishspin_labels\s*\(id,\s*(label|hint)\)/i);
      if (!insert || args.length !== 2) throw Error('Unexpected SQL: ' + q);
      const [key, value] = args;
      const field = insert[1].toLowerCase();
      if (field === 'hint' && failHint) throw Error('Local storage unavailable');
      const old = labels.get(key) || { id: key, label: '', hint: '' };
      labels.set(key, { ...old, [field]: value });
      return { rows: [] };
    }
  };
  async function fetchImpl(url, init) {
    calls.push({ url: new URL(url), ...init });
    if (upstream) return upstream(init);
    return { ok: true, json: async () => init.method === 'POST' ? issued : list };
  }
  app.use(express.json({ limit: '10kb' }));
  app.use('/admin', (req, res, next) => {
    if (req.get('X-Test-Admin') === 'yes') return next();
    res.sendStatus(401);
  });
  register(app, pool, { fetchImpl, adminNav: active => '<nav>' + active + '</nav>' });
  return { call: (path, opts) => request(app, path, opts), labels, calls, sql };
}

test('all KishSpin routes use the existing admin middleware before SQL or fetch', async () => {
  const { call, calls, sql } = fixture();
  for (const path of ['', '/link', '/data', '/label', '/issue', '/change', '/device']) {
    const body = ['/label', '/issue', '/change', '/device'].includes(path) ? {} : undefined;
    assert.equal((await call(path, { admin: false, body })).status, 401);
  }
  assert.deepEqual(sql, []);
  assert.deepEqual(calls, []);
});

test('the page and fingerprint never disclose the bearer, parallel first requests share setup', async () => {
  const { call, calls, sql } = fixture();
  const page = await call('');
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('<nav>' + base + '</nav>'));
  assert.ok(!page.text.includes(token));
  for (const result of await Promise.all([call('/link'), call('/link')])) {
    assert.equal(result.status, 200);
    assert.equal(result.text, digest(token));
    assert.match(result.headers['cache-control'], /no-store/);
  }
  assert.equal(sql.filter(q => /^SELECT token FROM kishspin_link/i.test(q)).length, 1);
  assert.deepEqual(calls, []);
});

test('page keeps per-request CSP nonce, one-day default, presets and bounded manual input', async () => {
  const { call } = fixture();
  const nonces = new Set();
  for (const response of [await call(''), await call('')]) {
    const nonce = response.headers['content-security-policy'].match(/script-src 'nonce-([^']+)'/)[1];
    nonces.add(nonce);
    assert.ok(response.text.includes('<script nonce="' + nonce + '">'));
    assert.match(response.text, /id="days"[^>]*min="1" max="365" step="1" required value="1"/);
    assert.deepEqual([...response.text.matchAll(/data-days="(\d+)"/g)].map(m => Number(m[1])), [1, 7, 30]);
    assert.doesNotMatch(response.text, /\.innerHTML|\.outerHTML|insertAdjacentHTML/);
  }
  assert.equal(nonces.size, 2);
});

test('missing header, foreign origin and non-JSON writes fail before any side effect', async () => {
  const { call, calls, sql } = fixture();
  for (const path of ['/data', '/label', '/issue', '/change', '/device']) {
    const body = path === '/data' ? undefined : path === '/label' ? { id, label: 'А' } : {};
    const invalid = [{ 'x-kishspin': undefined }, { 'x-kishspin': '0' }, { 'sec-fetch-site': 'cross-site' }];
    if (body) invalid.push({ origin: undefined }, { origin: 'https://other.example.test' },
      { origin: 'http://' + host }, { 'content-type': 'text/plain' });
    for (const headers of invalid) assert.equal((await call(path, { body, headers })).status, 403);
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(sql, []);
});

test('list exposes a 12-character device prefix and supports unbound codes', async () => {
  const { call, calls } = fixture();
  const result = await call('/data');
  assert.equal(result.status, 200);
  const legacy = { days: 1, model: null, android_version: null, label: '' };
  assert.deepEqual(result.json, { now: list.now, codes: [
    { ...active, ...legacy, device: device.slice(0, 12) }, { ...unused, ...legacy }
  ] });
  assert.match(result.headers['cache-control'], /no-store/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].body, undefined);
  assert.equal(calls[0].url.pathname, '/admin/kishspin/list');
  assert.equal(calls[0].headers.Authorization, 'Bearer ' + token);
  assert.equal(calls[0].redirect, 'error');
  assert.ok(!calls[0].url.href.includes(token));
});

test('list preserves independent terms and exposes device metadata only for bound keys', async () => {
  const rows = [
    { ...active, days: 30, model: '  Pixel\n8 ', android_version: '15', android_id: 'private' },
    { ...unused, days: 365, model: 'ignored', android_version: 'ignored' }
  ];
  const { call } = fixture({ upstream: () => ({ ok: true, json: async () => ({ ...list, codes: rows }) }) });
  const result = await call('/data');
  assert.equal(result.status, 200);
  assert.deepEqual(result.json.codes, [
    { ...active, days: 30, label: '', device: device.slice(0, 12), model: 'Pixel 8', android_version: '15' },
    { ...unused, days: 365, label: '', model: null, android_version: null }
  ]);
  assert.ok(!result.text.includes(device));
  assert.ok(!result.text.includes('private'));
});

test('issue returns one 24-hour code, labels preserve its display suffix without storing the code', async () => {
  const { call, calls, labels } = fixture();
  const result = await call('/issue', { body: {} });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, issued);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url.pathname, '/admin/kishspin/issue');
  assert.deepEqual(JSON.parse(calls[0].body), { days: 1 });
  assert.equal(calls[0].headers.Authorization, 'Bearer ' + token);
  assert.equal(calls[0].redirect, 'error');
  const label = 'Я'.repeat(64);
  assert.deepEqual((await call('/label', { body: { id, label } })).json, { ok: true });
  assert.equal(calls.length, 1);
  assert.deepEqual([...labels.values()], [{ id, hint: '3456', label }]);
  const data = await call('/data');
  assert.equal(data.json.codes[0].label, label);
  assert.equal(data.json.codes[0].hint, '3456');
  assert.ok(!data.text.includes(issued.code));
});

test('manual and preset terms are sent as JSON and confirmed in hours, first use remains seven days', async () => {
  for (const days of [30, 1, 7, 42, 365]) {
    const { call, calls } = fixture({ upstream: init => ({
      ok: true, json: async () => ({ ...issued, valid_hours: JSON.parse(init.body).days * 24 })
    }) });
    const result = await call('/issue', { body: { days } });
    assert.equal(result.status, 200);
    assert.deepEqual(result.json, { ...issued, valid_hours: days * 24 });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(calls[0].body), { days });
    assert.equal(calls[0].headers.Authorization, 'Bearer ' + token);
    assert.equal(calls[0].redirect, 'error');
    assert.ok(calls[0].signal instanceof AbortSignal);
  }
});

test('invalid terms are rejected before storage or issuance, without type coercion', async () => {
  const { call, calls, sql } = fixture();
  const values = [0, -1, 366, 1.5, 1e20, '30', '1', null, true, [], {}];
  for (const body of [...values.map(days => ({ days })), [], { day: 30 }, { days: 7, extra: 1 }]) {
    assert.equal((await call('/issue', { body })).status, 400);
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(sql, []);
});

test('a stale one-day response never confirms a requested 30-day term and is not retried', async () => {
  const { call, calls, labels } = fixture();
  const reply = await call('/issue', { body: { days: 30 } });
  assert.equal(reply.status, 502);
  assert.ok(!reply.text.includes(issued.code));
  assert.equal(calls.length, 1);
  assert.equal(labels.size, 0);
});

test('a label can be the first request on a fresh installation', async () => {
  const { call, sql, labels, calls } = fixture();
  const result = await call('/label', { body: { id, label: '  Телефон  ' } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, { ok: true });
  const create = sql.findIndex(q => /^CREATE TABLE IF NOT EXISTS kishspin_labels/i.test(q));
  const write = sql.findIndex(q => /^INSERT INTO kishspin_labels/i.test(q));
  assert.ok(create >= 0 && write > create);
  assert.equal(labels.get(id).label, 'Телефон');
  assert.deepEqual(calls, []);
  assert.deepEqual((await call('/label', { body: { id, label: '' } })).json, { ok: true });
  assert.equal(labels.get(id).label, '');
});

test('invalid IDs, control characters and oversized labels never reach storage', async () => {
  const { call, labels, calls } = fixture();
  for (const body of [{ id: 'bad', label: 'ok' }, { id, label: 'x'.repeat(65) },
    { id, label: 'x\ny' }, { id, label: 42 }]) {
    assert.equal((await call('/label', { body })).status, 400);
  }
  assert.equal(labels.size, 0);
  assert.deepEqual(calls, []);
});

test('a local hint failure does not cause duplicate issuance', async () => {
  const { call, calls } = fixture({ failHint: true });
  const result = await call('/issue', { body: {} });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, issued);
  assert.equal(calls.length, 1);
});

test('invalid or unavailable upstream responses fail without retry or leaked details', async () => {
  for (const [path, reply] of [
    ['/data', { ...list, codes: [{ ...active, device: null }] }],
    ...[null, '30', 0, 366, 1.5].map(days => ['/data', { ...list, codes: [{ ...active, days }] }]),
    ['/issue', { ...issued, code: 'SHORT' }], ['/issue', { ...issued, valid_hours: 48 }],
    ['/issue', { ...issued, valid_hours: '24' }], ['/issue', { ...issued, redeem_before: 1e15 }],
    ['/issue', { ...issued, redeem_before: null }], ['/issue', null]
  ]) {
    const { call, calls, labels } = fixture({ upstream() {
      if (!reply) throw Error('Upstream failure ' + token);
      return { ok: true, json: async () => reply };
    } });
    const result = await call(path, path === '/issue' ? { body: {} } : {});
    assert.equal(result.status, 502);
    assert.ok(!result.text.includes(token) && !result.text.includes(issued.code));
    assert.equal(calls.length, 1);
    assert.equal(labels.size, 0);
  }
});

test('full device digest requires a separate explicit read and contains no Android ID, credential or other keys', async () => {
  const { call, calls } = fixture();
  assert.equal((await call('/device', { body: { id, other: 1 } })).status, 400);
  assert.equal((await call('/device', { body: { id: 'xyz' } })).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await call('/device', { body: { id: unused.id } })).status, 404);
  const result = await call('/device', { body: { id } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, { id, device });
  assert.match(result.headers['cache-control'], /no-store/);
  assert.equal(calls.at(-1).url.pathname, base + '/list');
});

test('new list and view expose the period separately from the original activation date', async () => {
  const row = { ...active, days: 8, version: 5, blocked: true, period_start: active.start + 12 };
  const { call } = fixture({ upstream: () => ({ ok: true, json: async () => ({ ...list, codes: [row] }) }) });
  const data = await call('/data');
  assert.equal(data.status, 200);
  assert.deepEqual(data.json.codes, [{ ...row, device: device.slice(0, 12), label: '', model: null, android_version: null }]);
  const html = (await call('')).text;
  for (const label of ['Заблокировать', 'Разблокировать', 'Добавить дни', 'Убрать дни', 'Показать ID']) {
    assert(html.includes(label));
  }
  assert.doesNotThrow(() => new Function(html.match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)[1]));
  for (const fields of [{ version: '5' }, { version: 2 }, { blocked: 'false' }, { period_start: list.now + 1 },
    { period_start: 123 }, { period_start: null }]) {
    const { call } = fixture({ upstream: () => ({ ok: true, json: async () => ({ ...list, codes: [{ ...row, ...fields }] }) }) });
    assert.equal((await call('/data')).status, 502);
  }
});

test('term and status mutations are restricted to an exact revision and confirmed once per request', async () => {
  for (const [action, delta] of [['days', 30], ['days', -2], ['block', 0], ['unblock', 0]]) {
    const request = { id, action, version: 1, delta };
    const reply = { ok: true, version: 3, id };
    const { call, calls } = fixture({ upstream: () => ({ ok: true, json: async () => ({ ...reply, extra: 'private' }) }) });
    const result = await call('/change', { body: request });
    assert.equal(result.status, 200);
    assert.deepEqual(result.json, reply);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].url.pathname, base + '/change');
    assert.equal(calls[0].headers.Authorization, 'Bearer ' + token);
    assert.deepEqual(JSON.parse(calls[0].body), request);
  }
});

test('invalid changes never reach the database or activation server', async () => {
  const { call, calls, sql } = fixture();
  for (const fields of [{ id: 'x' }, { version: -1 }, { version: 1.5 }, { version: '0' }, { delta: 0 }, { delta: -366 },
    { delta: true }, { delta: '1' }, { delta: 1.5 }, { delta: 366 }, { action: 'unblock' }, { action: 'bad' }, { blocked: false }]) {
    assert.equal((await call('/change', { body: { id, version: 1, action: 'days', delta: 1, ...fields } })).status, 400);
  }
  assert.equal(calls.length, 0);
  assert.equal(sql.length, 0);
});

test('stale or ambiguous changes are never retried or implicitly accepted', async () => {
  for (const code of [200, 404, 409, 410, 422, 429, 503]) {
    const { call, calls } = fixture({ upstream: () => ({
      ok: code === 200, status: code, json: async () => ({ id, version: 2, ok: true, message: token })
    }) });
    const result = await call('/change', { body: { id, version: 1, action: 'days', delta: 7 } });
    assert.equal(result.status, code === 200 || code === 503 ? 502 : code);
    assert(!result.text.includes(token));
    assert.equal(calls.length, 1);
  }
});
