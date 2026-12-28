const test = require('node:test');
const assert = require('node:assert/strict');
const register = require('../analytics');

test('analytics is a read-only admin endpoint, shows aggregate trip counts and not private data', async () => {
  let get, html, cache;
  register({ get(path, handler) { assert.equal(path, '/admin/analytics'); get = handler; } }, {
    async query(sql) {
      assert.doesNotMatch(sql, /\b(?:UPDATE|DELETE|INSERT|last_seen|route_from|phone)\b/i);
      assert.match(sql, /received_bani IS NOT NULL ELSE real_price > 0/);
      return {rows:[{d1:7,d7:30,d30:110,previous:45,retained:12, trial_now:0,private_extra:'keep-private'}]};
    }
  });
  await get({}, { set(name,value){ if(name==='Cache-Control') cache=value; }, type(){return this;}, send(v){html=v;} });
  assert.match(cache, /no-store/);
  assert.match(html, /<strong>7<\/strong>/);
  assert.match(html, /12 из 45/);
  assert.match(html, /href="\/admin\/view-devices\?state=expired"/);
  assert.doesNotMatch(html, /NaN|undefined|keep-private|Разведчик|<form/);
});
test('empty cohorts do not imply a loss rate', () => {
  const html = register.render({});
  assert.match(html, /<dd>—<\/dd>/);
  assert.doesNotMatch(html, /0 из 0|NaN|Infinity/);
});
