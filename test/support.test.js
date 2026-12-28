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
    return {status,data,type,headers:sent};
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

test('short diagnostic trace is opt-in after approval, replaceable and cleared on revocation or RC8 poll',async t=>{
  const {open,claim,phone,admin,active}=setup(t);
  const {data:{code,token:p}}=await open();
  const trace=['PROBE:START:0','RUN:FOUND:1032','PICK:UNCONFIRMED:999999'];
  assert.equal((await phone('poll',p,{trace})).status,409);
  const {data:{token:a}}=await claim(code);
  assert.equal((await phone('poll',p,{trace})).status,409);
  assert.equal((await phone('allow',p,{...approval,trace})).status,400);
  assert.deepEqual((await phone('allow',p,approval)).data,{ok:true,guideVersion:1});
  assert.equal(Object.hasOwn((await admin('poll',a)).data,'trace'),false);
  assert.equal((await admin('poll',a,{trace})).status,400);
  assert.equal((await phone('poll',p,{trace})).status,200);
  assert.deepEqual((await admin('poll',a)).data.trace,trace);
  const distinct=await active('another-device');
  assert.equal(Object.hasOwn((await admin('poll',distinct.a)).data,'trace'),false);
  assert.equal((await phone('poll',p,{trace:[]})).status,200);
  assert.deepEqual((await admin('poll',a)).data.trace,[]);
  await phone('poll',p,{trace});
  await phone('poll',p,{diagnostic:'CHECK_OK'});
  assert.equal(Object.hasOwn((await admin('poll',a)).data,'trace'),false);
  await phone('poll',p,{trace});
  await phone('end',p);
  assert.equal((await admin('poll',a)).status,410);
});

test('trace permits only known origins and stages with canonical milliseconds, no free text',async t=>{
  const {active,phone,admin}=setup(t);
  const {p,a}=await active();
  const events='START OPEN PANEL FOUND STABLE MISSING LATE CHANGED COVERED PIN FOCUS STATE RECHECK TAP REJECTED UNCONFIRMED OK CLOSE ERROR'.split(' ');
  for (const event of events) {
    const trace=Array(12).fill('RUN:'+event+':123');
    assert.equal((await phone('poll',p,{trace})).status,200);
    assert.deepEqual((await admin('poll',a)).data.trace,trace);
  }
  for (const trace of [null,{},'RUN:TAP:100',[null],[{}],[['PROBE:STATE:42']],Array(13).fill('RUN:OK:1'),
      ['UNKNOWN:OK:42'],['RUN:TEXT:1'],['RUN:TAP:1\n'],['PROBE:STATE:0:extra'],
      ['RUN:START:00'],['PICK:OK:01'],['RUN:STABLE:1000000'],['PICK:PIN:1.5'],['PROBE:OPEN:-1']]) {
    assert.equal((await phone('poll',p,{trace,diagnostic:'CLOSE'})).status,400);
  }
  const info=(await admin('poll',a)).data;
  assert.equal(info.diagnostic,'NONE');
  assert.deepEqual(info.trace,Array(12).fill('RUN:ERROR:123'));
});

const guide = { id:'abcdef9876543210', draft:{weight:3,cityWait:2} };
const nextGuide = { id:'abcdef9876543211', draft:{} };
const guideFrame = {'X-Support-Guide':guide.id};
const pick = {id:guide.id, kind:'pick', x:0, y:10000};
const move = {...pick,kind:'move'};

async function editing(t) {
  const api = setup(t);
  const {p,a} = await api.active();
  const poll = body => api.phone('poll',p,body);
  const update = body => api.admin('guide',a,body);
  const jpeg = headers => api.phone('frame',p,frame,headers);
  const read = async () => (await api.admin('poll',a)).data;
  const frameTag = async () => (await api.admin('frame',a)).headers['X-Support-Guide'];
  assert.equal((await poll({guide})).status,200);
  assert.equal((await jpeg(guideFrame)).status,200);
  return {...api,p,a,poll,update,jpeg,read,frameTag};
}

test('guide requires consent, an authenticated session and an explicitly tagged current frame',async t=>{
  const {phone,admin,paired}=setup(t);
  const {p,a}=await paired();
  assert.equal((await phone('poll',p,{guide})).status,409);
  assert.equal((await admin('guide',a,pick)).status,409);
  assert.equal((await phone('allow',p,{...approval,settings:{weight:3}})).status,200);
  assert.equal((await admin('guide',a,pick)).status,409);
  for (const bad of [{},false,[],guide,{id:guide.id},{...nextGuide,extra:true},
      {...guide,draft:null},{...nextGuide,id:'011'},{...nextGuide,id:guide.id.toUpperCase()},
      {...guide,draft:{weight:8}},{...guide,draft:{x:0}},{...guide,draft:{launch:true}}]) {
    assert.equal((await phone('poll',p,{guide:bad})).status,400);
  }
  const valid = {id:guide.id,draft:{}};
  assert.equal((await phone('poll',p,{guide:valid})).status,200);
  assert.deepEqual((await admin('poll',a)).data.guide,valid);
  assert.equal((await admin('guide',a,pick)).status,409);
  assert.equal((await phone('frame',p,frame,{'X-Support-Guide':'bad'})).status,400);
  assert.equal((await phone('frame',p,frame,{'X-Support-Guide':nextGuide.id})).status,200);
  assert.equal((await admin('frame',a)).headers['X-Support-Guide'],undefined);
  assert.equal((await admin('guide',a,pick)).status,409);
  await phone('frame',p,frame,guideFrame);
  assert.equal((await admin('frame',a)).headers['X-Support-Guide'],guide.id);
  assert.equal((await admin('guide',p,pick)).status,403);
  assert.equal((await admin('guide',a,pick,{Origin:'https://other.example'})).status,403);
  assert.equal((await admin('guide',a,{...pick,id:nextGuide.id})).status,409);
  for (const bad of [{...pick,x:-1},{...pick,y:10001},{...pick,x:'0'},{...pick,x:1.2},
      {...pick,kind:'tap'},{...pick,id:7},{...pick,app:'other'},{...pick,kind:null},{id:pick.id,kind:'move'}]) {
    assert.equal((await admin('guide',a,bad)).status,400);
  }
});

test('cursor keeps only the last movement, never overwrites discrete edits and delivers once',async t=>{
  const {poll,update,read}=await editing(t);
  assert.deepEqual((await read()).guide,guide);
  assert.equal((await update(move)).status,200);
  assert.equal((await update({...move,x:10000})).status,200);
  assert.deepEqual((await poll({guide})).data.cursor,{...move,x:10000});
  assert.equal((await poll({guide})).data.cursor,undefined);
  assert.equal((await update(move)).status,200);
  assert.equal((await update(pick)).status,200);
  assert.equal((await update({...pick,kind:'down'})).status,409);
  assert.equal((await update(move)).status,200);
  assert.deepEqual((await poll({guide})).data.cursor,pick);
  for (const kind of ['up','down']) {
    assert.equal((await update({...pick,kind})).status,200);
    assert.deepEqual((await poll({guide})).data.cursor,{...pick,kind});
    assert.equal((await poll({guide})).data.cursor,undefined);
  }
});

test('withdrawal, editor change, frame mismatch and pending proposals drop cursors immediately',async t=>{
  const {a,admin,poll,update,read,frameTag,jpeg}=await editing(t);
  for (const stop of [{guide:null},{},{guide:nextGuide}]) {
    assert.equal((await update(pick)).status,200);
    assert.equal((await poll(stop)).data.cursor,undefined);
    assert.equal(await frameTag(),undefined);
    assert.deepEqual((await read()).guide,stop.guide ?? undefined);
    assert.equal((await poll({guide})).data.cursor,undefined);
    assert.equal((await update(pick)).status,409);
    await jpeg(guideFrame);
  }
  await update(pick);
  await jpeg({});
  assert.equal(await frameTag(),undefined);
  assert.equal((await poll({guide})).data.cursor,undefined);
  await jpeg(guideFrame);
  await update(pick);
  const {id} = (await admin('propose',a,{changes:guide.draft,guideId:guide.id})).data;
  assert.equal((await read()).guide,undefined);
  assert.equal(await frameTag(),undefined);
  const r = (await poll({guide})).data;
  assert.equal(r.cursor,undefined);
  assert.equal(r.proposal.id,id);
  assert.equal((await read()).guide,undefined);
  assert.equal((await update(pick)).status,409);
});

test('editor consent and frame expire independently, stale pointer is never replayed',async t=>{
  const {poll,update,tick,read,frameTag,jpeg}=await editing(t);
  await update(pick);
  tick(1300);
  assert.equal((await poll({guide})).data.cursor,undefined);
  tick(1700);
  assert.equal(await frameTag(),guide.id);
  tick(1);
  assert.deepEqual((await read()).guide,guide);
  assert.equal(await frameTag(),undefined);
  assert.equal((await update(pick)).status,409);
  await jpeg(guideFrame);
  assert.equal(await frameTag(),guide.id);
  tick(1300);
  assert.equal((await read()).guide,undefined);
  assert.equal(await frameTag(),undefined);
  assert.equal((await update(pick)).status,409);
  await poll({guide});
  assert.equal(await frameTag(),undefined);
});

test('ten cursor requests per rolling second including across re-opened drafts',async t=>{
  const {poll,update,tick,jpeg}=await editing(t);
  for(let i=0;i<10;i++) assert.equal((await update({...move,x:i})).status,200);
  assert.equal((await update(pick)).status,429);
  await poll({guide:null});
  await poll({guide});
  await jpeg(guideFrame);
  tick(999);
  assert.equal((await update(pick)).status,429);
  tick(1);
  assert.equal((await update(pick)).status,200);
});

test('a proposal must match the live editor and the whole current draft in any field order',async t=>{
  const {a,admin,poll,read,tick,jpeg}=await editing(t);
  const submit=body=>admin('propose',a,body);
  const exact={guideId:guide.id,changes:{cityWait:2,weight:3}};
  for (const stale of [
    {changes:guide.draft}, {...exact,guideId:nextGuide.id}, {...exact,guideId:null},
    {...exact,changes:{cityWait:2}}, {...exact,changes:{...guide.draft,price:'red'}},
    {...exact,changes:{...guide.draft,weight:4}}, {...exact,changes:{cityWait:2,alpha:92}}
  ]) assert.equal((await submit(stale)).status,409);
  tick(2200);
  await poll({guide});
  tick(801);
  assert.equal((await submit(exact)).status,409);
  await jpeg(guideFrame);
  await poll({guide:null});
  assert.equal((await submit(exact)).status,409);
  await poll({guide});
  await jpeg(guideFrame);
  assert.equal((await submit(exact)).status,200);
  const status=await read();
  assert.equal(status.guide,undefined);
  assert.deepEqual(status.proposal.changes,guide.draft);
});
