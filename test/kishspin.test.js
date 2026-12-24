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
const issued = { code: 'ABCDEF23456', valid_hours: 24, redeem_before: 1900086400 };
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
    if (upstream) return upstream();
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
  for (const path of ['', '/link', '/data', '/label', '/issue']) {
    const body = path === '/label' || path === '/issue' ? {} : undefined;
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

test('missing header, foreign origin and non-JSON writes fail before any side effect', async () => {
  const { call, calls, sql } = fixture();
  for (const path of ['/data', '/label', '/issue']) {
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
  assert.deepEqual(result.json, { now: list.now, codes: [
    { ...active, device: device.slice(0, 12), label: '' }, { ...unused, label: '' }
  ] });
  assert.match(result.headers['cache-control'], /no-store/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url.pathname, '/admin/kishspin/list');
  assert.equal(calls[0].headers.Authorization, 'Bearer ' + token);
  assert.equal(calls[0].redirect, 'error');
  assert.ok(!calls[0].url.href.includes(token));
});

test('issue returns one 24-hour code, labels preserve its display suffix without storing the code', async () => {
  const { call, calls, labels } = fixture();
  const result = await call('/issue', { body: {} });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, issued);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url.pathname, '/admin/kishspin/issue');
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
    ['/issue', { ...issued, code: 'SHORT' }], ['/issue', { ...issued, valid_hours: 48 }],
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
