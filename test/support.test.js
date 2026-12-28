'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const register = require('../support');
const { adminNav } = require('../admin_nav');

const sample = {
  size:100, alpha:92, corner:24, plusSize:100, weight:2, overlap:50, order:100, value:100, detail:100,
  label:70, dimAlpha:45, theme:'light', surge:'white', price:'green', button:'auto', tariff:'auto',
  plus:true, labels:true, sign:true, row:false, dim:false, distance:true, minutes:true, pickup:false, stops:true,
  bonus:false, source:true, cityFamily:'auto', cityAfter:'yellow', cityPanel:'hidden', citySize:48,
  cityOpacity:92, cityDelay:0, cityDuration:25, cityRecovery:5, cityRearm:0, cityWait:1,
  cityLite:true, cityGroup:false, cityTimer:true, cityReturn:false, cityRecover:true
};
const approval = {device:'Test device · Android 14', diagnostic:'NONE', appCode:'READY', settings:sample};
const frame = Buffer.from([255,216,255,224,0,1,255,217]);

let instance = 0;
function setup(t) {
  let clock = Date.now(), license = {status:'active',expires:clock+86400000};
  const ip = '192.0.2.' + (++instance);
  const routes = {};
  const pool = {query: async (sql, params) => {
    assert.match(sql, /^SELECT status, expires FROM devices WHERE device_id = \$1$/);
    assert.equal(params.length, 1);
    if (license instanceof Error) throw license;
    return {rows:license ? [license] : []};
  }};
  const dispose = register({
    post: (path,fn) => { routes[path] = fn; },
    get: (path,fn) => { routes[path] = fn; }
  },pool,{
    now: () => clock,
    raw: (req,res,done) => req.body?.length > 240*1024 ? done({status:413}) : done()
  });
  t.after(dispose);
  async function call(admin,action,token,body={},extra={}) {
    let status = 200, data, type;
    const headers = Object.assign({
      'X-Support-Token':token, Host:'support.example', 'X-Support-UI':admin ? '1' : undefined,
      Origin:admin ? 'https://support.example' : undefined,
      'Content-Type':Buffer.isBuffer(body) ? 'image/jpeg' : 'application/json'
    },extra);
    const sent = {};
    const req = {ip, body, get:k=>headers[k], is:m=>m===headers['Content-Type']};
    const res = {
      status(s) { status=s; return this; },
      set(k,v) { Object.assign(sent,typeof k === 'object' ? k : {[k]:v}); return this; },
      json(v) { data=JSON.parse(JSON.stringify(v)); },
      type(m){ type=m; return this; },
      end(v){ data=v; }
    };
    await routes[(admin ? '/admin' : '/api') + '/support/' + action](req,res);
    assert.match(sent['Cache-Control'],/no-store/);
    if (status >= 400) assert.deepEqual(Object.keys(data),['error']);
    return {status,data,type};
  }
  const phone = (action,token,body,extra) => call(false,action,token,body,extra);
  const admin = (action,token,body,extra) => call(true,action,token,body,extra);
  const open = (id='phone-1') => phone('open',null,{device_id:id});
  const claim = code => admin('claim',null,{code});
  async function paired(id) {
    const invite = await open(id);
    assert.equal(invite.status,200);
    const answer = await claim(invite.data.code);
    assert.equal(answer.status,200);
    return {p:invite.data.token, a:answer.data.token, code:invite.data.code, verify:answer.data.verify};
  }
  async function active(id) {
    const s = await paired(id);
    assert.equal((await phone('allow',s.p,approval)).status,200);
    return s;
  }
  return {phone,admin,open,claim,paired,active,tick:ms=>{clock+=ms;},license:v=>{license=v;}};
}

test('one use invitation and explicit local approval before sharing anything',async t=>{
  const {open,phone,admin,claim}=setup(t);
  assert.match(adminNav('/admin/support'),/href="\/admin\/support" aria-current="page">Поддержка/);
  const {data:{code,token:p}}=await open();
  assert.match(code,/^\d{8}$/);
  assert.equal((await open()).status,409);
  assert.deepEqual((await phone('poll',p)).data,{state:'waiting'});
  assert.equal((await phone('allow',p,approval)).status,409);
  assert.equal((await phone('frame',p,frame)).status,409);
  const {data:{token:a,verify}}=await claim(code);
  assert.match(verify,/^\d{4}$/);
  assert.notEqual(a,p);
  assert.equal((await claim(code)).status,410);
  assert.deepEqual((await phone('poll',p)).data,{state:'pending',verify});
  assert.deepEqual((await admin('poll',a)).data,{state:'pending',seq:0,remaining:90,verify});
  assert.equal((await admin('frame',a)).status,409);
  assert.equal((await admin('propose',a,{changes:{weight:1}})).status,409);
  assert.equal((await phone('allow',p,{...approval,device:'<script>'})).status,400);
  assert.equal((await phone('allow',p,approval)).status,200);
  assert.equal((await phone('allow',p,approval)).status,409);
  assert.equal((await admin('frame',a)).status,204);
  const info=(await admin('poll',a)).data;
  assert.deepEqual(info,{...approval,state:'active',remaining:600,seq:0,verify});
});

test('active license required at invitation and approval, failure does not disclose internals',async t=>{
  const {license,open,paired,phone,admin}=setup(t);
  for (const row of [null,{status:'banned',expires:Date.now()+60000},{status:'disabled',expires:Date.now()+60000},
    {status:'active',expires:Date.now()-5000}]) {
    license(row);
    assert.equal((await open()).status,403);
  }
  license(new Error('unexpected internal details'));
  const r = await open();
  assert.equal(r.status,503);
  assert.doesNotMatch(r.data.error,/internal/);
  license({status:'active',expires:Date.now()+60000});
  const {p,a}=await paired();
  license(null);
  assert.equal((await phone('allow',p,approval)).status,410);
  assert.equal((await admin('poll',a)).status,410);
});

test('both roles, same origin and strict JSON are required, frames cannot cross sessions',async t=>{
  const {admin,phone,active}=setup(t);
  const {p,a}=await active();
  const other = await active('phone-2');
  assert.equal((await phone('end',a)).status,403);
  assert.equal((await admin('end',p)).status,403);
  assert.equal((await admin('poll',undefined)).status,403);
  for (const h of [{'X-Support-UI':undefined},{Origin:'https://other.example'},{Origin:undefined},{Origin:'http://support.example'}]) {
    assert.equal((await admin('claim',null,{code:'00000000'},h)).status,403);
    assert.equal((await admin('poll',a,{},h)).status,403);
  }
  assert.equal((await phone('poll',p,{},{Origin:'https://other.example'})).status,403);
  assert.equal((await admin('poll',a,{}, {'Content-Type':'text/plain'})).status,400);
  assert.equal((await phone('frame',p,Buffer.from('not jpeg'))).status,400);
  assert.equal((await phone('frame',p,Buffer.alloc(245761))).status,413);
  assert.equal((await phone('frame',p,frame)).status,200);
  const next = Buffer.from(frame); next[5]=2;
  assert.equal((await phone('frame',p,next)).status,200);
  assert.equal((await admin('poll',a)).data.seq,2);
  const image=await admin('frame',a);
  assert.equal(image.type,'image/jpeg');
  assert.deepEqual(image.data,next);
  assert.equal((await admin('frame',other.a)).status,204);
  assert.equal((await phone('end',p)).status,200);
  assert.equal((await admin('frame',a)).status,410);
  assert.equal((await phone('poll',p)).status,410);
  assert.equal((await admin('end',other.a)).status,200);
  assert.equal((await phone('poll',other.p)).status,410);
});

test('only known settings, no command channels, one proposal until explicit result',async t=>{
  const {admin,phone,active}=setup(t);
  const {p,a}=await active();
  for (const changes of [null,[],{}, {cityWait:3},{size:60},{cityDelay:'1000'},{cityLite:1},
     {order:125.5},{action:'click'},{cityFamily:'unknown'}, {price:'red',source:{text:''}},
     JSON.parse('{"__proto__":true}'), {constructor:true}]) {
    assert.equal((await admin('propose',a,{changes})).status,400);
  }
  const changes={weight:1,cityWait:2,tariff:'comfortplus'};
  const {data:{id}}=await admin('propose',a,{changes});
  assert.match(id,/^[a-f0-9]{16}$/);
  assert.equal((await admin('propose',a,{changes})).status,409);
  assert.deepEqual((await phone('poll',p)).data.proposal,{id,changes});
  assert.deepEqual((await admin('poll',a)).data.settings,sample);
  assert.equal((await phone('result',p,{...approval,id,accepted:false})).status,400);
  const result={id,accepted:false,settings:sample,diagnostic:'NOT_FOUND'};
  assert.equal((await phone('result',p,{...result,id:'bad'})).status,409);
  assert.equal((await phone('result',p,result)).status,200);
  assert.equal((await phone('result',p,result)).status,200);
  let status=(await admin('poll',a)).data;
  assert.deepEqual(status.result,{id,accepted:false});
  assert.equal(status.proposal,undefined);
  assert.deepEqual(status.settings,sample);
  const next=(await admin('propose',a,{changes})).data.id;
  assert.equal((await phone('result',p,result)).status,409);
  const revised={...sample,...changes};
  assert.equal((await phone('result',p,{...result,id:next,settings:revised,accepted:true})).status,200);
  assert.equal((await phone('poll',p,{diagnostic:'Free text'})).status,400);
  assert.equal((await phone('poll',p,{appCode:'Free text'})).status,400);
  assert.equal((await phone('poll',p,{diagnostic:'CHECK_OK',appCode:'STARTED'})).status,200);
  status=(await admin('poll',a)).data;
  assert.deepEqual(status.result,{id:next,accepted:true});
  assert.equal(status.diagnostic,'CHECK_OK');
  assert.equal(status.appCode,'STARTED');
  assert.deepEqual(status.settings,revised);
});

test('invitation, verification and active heartbeat deadlines are enforced on access',async t=>{
  const {tick,phone,admin,claim,open,paired,active}=setup(t);
  const first=(await open()).data;
  tick(180000);
  assert.equal((await claim(first.code)).status,410);
  const pending=await paired();
  tick(90000);
  assert.equal((await phone('allow',pending.p,approval)).status,410);
  const lostPhone=await active();
  tick(29000);
  assert.equal((await admin('poll',lostPhone.a)).status,200);
  tick(1000);
  assert.equal((await admin('poll',lostPhone.a)).status,410);
  const lostAdmin=await active();
  tick(29000);
  assert.equal((await phone('poll',lostAdmin.p)).status,200);
  tick(1000);
  assert.equal((await phone('frame',lostAdmin.p,frame)).status,410);
  const both=await active();
  for (let n=1;n<30;n++) {
    tick(20000);
    assert.equal((await phone('poll',both.p)).status,200);
    assert.equal((await admin('poll',both.a)).data.remaining,600-20*n);
  }
  tick(20000);
  assert.equal((await phone('poll',both.p)).status,410);
});

test('bounded capacity and rate limit apply even to authenticated clients',async t=>{
  const {open,admin,tick}=setup(t);
  for (let n=0;n<10;n++) assert.equal((await open('test-'+n)).status,200);
  assert.equal((await open('eleventh')).status,429);
  tick(180000);
  assert.equal((await open('next')).status,200);
  for (let n=0;n<12;n++) await admin('claim',null,{code:'00000000'});
  assert.equal((await admin('claim',null,{code:'00000000'})).status,429);
});
