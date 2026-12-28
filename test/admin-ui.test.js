'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { adminNav } = require('../admin_nav');
const devicesPage = require('../devices_page');
const kishPage = require('../kishspin_page');

const now = Date.now();
const dev = (index, opts = {}) => ({
  device_id: 'test-device-' + index,
  key_code: 'sample-key-' + index,
  country: 'MD', device_info: 'Phone ' + index + ' · Android 12 · v3.0-test20',
  expires: new Date(now + 86400e3 * 21), last_seen: new Date(now - 60e3), ...opts
});
function render(rows, query = {}) {
  return devicesPage({
    query,
    devicesQuery: { rows },
    keysQuery: { rows: [{ key_code:'demo-key', created:now, type:'1 день' }] },
    trialsQuery: { rows:[{ count:'15' }] },
    referralsQuery: { rows: [{device_id:'test-device-1',code:'ARROW'}, {device_id:'test-device-2',referred_by:'ARROW'}] },
    escapeHtml: v => String(v || '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
    latest:{ name:'3.0-test20' }
  });
}

test('admin navigation includes both products, trips and the old standalone product under More', () => {
  const html = adminNav('/admin/kishspin');
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.ok(html.includes('href="/admin/kishspin" aria-current="page"'));
  assert.match(html, /view-devices[\s\S]+kishspin[\s\S]+\/admin\/trips[\s\S]+<details>[\s\S]+\/admin\/cancel/);
  assert.ok(adminNav('/admin/analytics').includes('href="/admin/analytics" aria-current="page">Водители</a>'));
  assert.doesNotMatch(html, /\/admin\/scout|Разведчик/);
});

test('the two primary panels have an accessible layout and keep issuance separate', () => {
  const radar = render([dev(1)], {issued:'1'});
  const city = kishPage(adminNav, 'example');
  for (const page of [city, radar]) {
    assert.match(page, /name="viewport" content="width=device-width,initial-scale=1"/);
    assert.match(page, /class="record-list"/);
    assert.match(page, /<details class="new-key" id="keys"><summary>/);
    assert.match(page, /<svg class="tr-icon .*?" aria-hidden="true"/);
    assert.match(page, /<summary class="filter-icon" [^>]+aria-label="Фильтры"/);
    assert.match(page, /id="devices"/);
    assert.doesNotMatch(page, /КишСпин|КишСпина|PostgreSQL|maximum-scale/);
    const script = page.match(/<script[^>]*>([\s\S]+?)<\/script>/)[1];
    assert.doesNotThrow(() => new Function(script));
  }
  assert.match(radar, /name="days"[^>]*min="1" max="3650"/);
  assert.match(radar, /id="unused" open/);
  assert.match(radar, /action="\/admin\/generate"/);
  assert.match(city, /<script nonce="example">/);
  assert.doesNotMatch(city, /action="\/admin\/generate"/);
});

test('collapsed records keep full IDs, key codes, notes and actions behind one tap', () => {
  const html = render([dev(1234, { device_info: 'Samsung Galaxy A16 · Android 13 · v3.0-test20' })]);
  const summaries = [...html.matchAll(/<summary class="line">([\s\S]*?)<\/summary>/g)].map(x=>x[1]);
  assert.equal(summaries.length, 2);
  for (const head of summaries) {
    assert.doesNotMatch(head, /<form|<button|<input|demo-key|sample-key|test-device/);
    assert.match(head, /class="badge/);
    assert.match(head, /class="end-date"/);
    assert.match(head, /class="tr-icon i-arrow"/);
  }
  assert.match(summaries[1], /Galaxy A16/);
  assert.match(summaries[1], /· 1234/);
  assert.match(html, /test-device-1234/);
  assert.doesNotMatch(html, /<details (?:class="record[^"]*"|id="unused") open/);
  assert.match(render([dev(1)], {issued:1}), /class="record key-entry" open/);
});

test('search, country, subscriptions and referral lookup using local device data', () => {
  const data = [dev(1),dev(2,{country:'RO',status:'disabled'}),dev(3,{status:'banned'}),dev(4,{expires:new Date(now - 60000)})];
  const list = render(data);
  assert.match(list, /Найдено 4 из 4/);
  assert.match(list, /Осталось/);
  assert.match(list, /value="unlink"[^>]+data-confirm/);
  assert.match(list, /value="ban"[^>]+data-confirm/);
  assert.match(list, /\/admin\/delete-key[\s\S]+?data-confirm/);
  assert.match(list, /id="search" method="post"/);
  assert.match(render(data,{q:'arrow'}), /Найдено 2 из 4/);
  assert.match(render(data,{q:'sample-key-1',state:'active'}), /Найдено 1 из 4/);
  assert.match(render(data,{country:'RO',state:'disabled'}), /Найдено 1 из 4/);
  assert.match(render(data,{state:'expired'}), /Найдено 1 из 4/);
  assert.match(render(data,{state:'banned'}), /Найдено 1 из 4/);
  assert.match(render(data,{country:'RO',q:'Phone 1'}), /Найдено 0 из 4/);
});

test('phone values and search parameters cannot insert HTML', () => {
  const hostile = '"><script>throw 42</script>';
  const data = [dev(1,{device_info:hostile,country:hostile,ya_accounts:1,ya_err:hostile,key_code:hostile})];
  const html = render(data,{q:hostile,msg:hostile});
  assert.doesNotMatch(html, /<script>throw 42/);
  assert.match(html, /&lt;script&gt;throw 42/);
  assert.equal((html.match(/<script>/g)||[]).length,1);
});

test('page size keeps large fleets mobile friendly and preserves full counts', () => {
  const data = Array.from({length:43},(_,i) => dev(i+1));
  const html = render(data,{page:2});
  assert.match(html,/Найдено 43 из 43/);
  assert.match(html,/2 из 2/);
  assert.equal((html.match(/class="device-actions"/g)||[]).length,3);
});
