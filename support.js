'use strict';

const { randomBytes, randomInt } = require('node:crypto');
const guard = require('./guard');
const { adminNav } = require('./admin_nav');

// Single Railway process. No session, screen, proposal or token is written to disk or SQL.
// A restart intentionally ends every session. Only the most recent frame is retained.
const inviteMs = 180_000, approvalMs = 90_000, sessionMs = 600_000, idleMs = 30_000;
const maxJpeg = 240 * 1024;
const secret = () => randomBytes(32).toString('base64url');
const numericCode = digits => String(randomInt(10 ** digits)).padStart(digits, '0');
const bool = v => typeof v === 'boolean';
const range = (min, max) => v => Number.isInteger(v) && v >= min && v <= max;
const oneOf = values => v => values.includes(v);
const colors = ['green','purple','gold','cyan','red','white'];
const diagnostics = oneOf(['NONE','CHECK_OK','SWITCH_OK','ACCESS','OPEN','WINDOW','NOT_FOUND',
  'MOVED','COVERED','STATE','REJECTED','UNCONFIRMED','CLOSE']);
const appCodes = oneOf(['NONE','READY','NO_LAUNCH','STOP_MISSING','CHECK_FAILED','STOPPED','STOP_FAILED',
  'STARTED','START_FAILED','RUNNING_CHECK','ACCESS']);
const traceEntry = /^(?:RUN|PICK|PROBE):(?:START|OPEN|PANEL|FOUND|STABLE|MISSING|LATE|CHANGED|COVERED|PIN|FOCUS|STATE|RECHECK|TAP|REJECTED|UNCONFIRMED|OK|CLOSE|ERROR):(?:0|[1-9]\d{0,5})$/;
const validTrace = trace => Array.isArray(trace) && trace.length <= 12 &&
  trace.every(line => typeof line === 'string' && traceEntry.test(line));

// No gestures, app launches, system settings, coordinates, scripts, credentials or arbitrary text.
const fields = {
  size:range(70,160), alpha:range(30,100), corner:range(0,48), plusSize:range(60,160),
  weight:range(1,5), overlap:range(0,100), order:range(70,150), value:range(70,150),
  detail:range(70,150), label:range(40,100), dimAlpha:range(20,90),
  theme:oneOf(['dark','navy','light','contrast']), surge:oneOf(colors), price:oneOf(colors),
  button:oneOf([...colors,'auto']), tariff:oneOf(['auto','econom','comfort','comfortplus','express']),
  plus:bool, labels:bool, sign:bool, row:bool, dim:bool, distance:bool, minutes:bool,
  pickup:bool, stops:bool, bonus:bool, source:bool,
  cityFamily:oneOf(['auto','XIAOMI','SAMSUNG','REALME','OPPO','ONEPLUS','VIVO','HONOR','HUAWEI','PIXEL','ANDROID']),
  cityAfter:oneOf(['green','yellow','off']), cityPanel:oneOf(['hidden','top','bottom']),
  citySize:range(28,76), cityOpacity:range(20,100), cityDelay:range(0,5000),
  cityDuration:range(1,300), cityRecovery:range(0,60), cityRearm:range(0,300), cityWait:range(0,2),
  cityLite:bool, cityGroup:bool, cityTimer:bool, cityReturn:bool, cityRecover:bool
};
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const valid = value => object(value) && Object.keys(value).length > 0 &&
  Object.entries(value).every(([key, v]) => Object.hasOwn(fields,key) && fields[key](v));
const guideId = id => typeof id === 'string' && /^[0-9a-f]{16}$/.test(id);
const cursorKind = oneOf(['move','pick','up','down']);
const cursorPosition = range(0,10000);
const guideMs = 3000, cursorMs = 1300;

// The phone alone can opt into its draft editor. This channel cannot address
// another app, activate a setting or decide a proposal for the driver.
function validGuide(g,settings) {
  return object(g) && Object.keys(g).length === 2 && guideId(g.id) && object(g.draft) &&
    Object.entries(g.draft).every(([key,value]) => Object.hasOwn(settings,key) && fields[key](value));
}
function forgetGuide(s) {
  delete s.guide;
  delete s.guideAt;
  delete s.frameGuide;
  delete s.cursor;
}
function guideActive(s,t) {
  return s.state === 'active' && !s.proposal && s.guide && t - s.guideAt <= guideMs;
}
function guidedFrame(s,t) {
  return guideActive(s,t) && s.frameGuide === s.guide.id && t - s.frameAt <= guideMs;
}

function protect(res) {
  res.set({
    'Cache-Control':'no-store, private, max-age=0',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY',
    'Cross-Origin-Resource-Policy':'same-origin',
    'Referrer-Policy':'no-referrer'
  });
}
const fail = (res,status,error) => res.status(status).json({error});
const deny = res => fail(res,403,'Доступ к сеансу запрещён.');
const gone = res => fail(res,410,'Сеанс завершён или код истёк.');
const invalid = res => fail(res,400,'Проверьте переданные значения.');
const busy = res => fail(res,429,'Слишком много запросов. Попробуйте позже.');
const conflict = res => fail(res,409,'Действие недоступно на этом этапе.');
const offline = res => fail(res,503,'Поддержка временно недоступна.');

module.exports = function registerSupport(app, pool, options = {}) {
  const now = options.now || Date.now;
  const raw = options.raw || require('express').raw({type:'image/jpeg', limit:maxJpeg, inflate:false});
  const sessions = new Set();
  const find = (key,value) => {
    for (const s of sessions) if (s[key] === value) return s;
  };
  function end(s) {
    sessions.delete(s);
    // Drop references even if an async request is still finishing.
    for (const k of Object.keys(s)) delete s[k];
  }
  function sweep() {
    const t = now();
    for (const s of sessions) {
      if (s.until <= t || s.licenseUntil <= t ||
          (s.state === 'active' && t - Math.min(s.phoneAt,s.adminAt) >= idleMs)) end(s);
      else if (s.guide && !guideActive(s,t)) forgetGuide(s);
      else if (s.cursor && t - s.cursor.at >= cursorMs) delete s.cursor;
    }
  }
  const cleanup = setInterval(sweep, 1000);
  cleanup.unref();

  async function license(deviceId) {
    const {rows} = await pool.query('SELECT status, expires FROM devices WHERE device_id = $1', [deviceId]);
    const row = rows[0];
    const expires = row?.status === 'active' ? +new Date(row.expires) : 0;
    return expires > now() ? expires : 0;
  }

  // This module must be mounted after requireAdmin. All admin actions also require
  // a same-origin request and a token held by the tab that consumed the invitation.
  app.get('/admin/support', (req,res) => {
    protect(res);
    const nonce = randomBytes(18).toString('base64');
    res.set('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src blob: data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`);
    res.type('html').send(require('./support_page')(adminNav, nonce));
  });

  function post(side, action, keys, handler) {
    const admin = side === 'admin';
    const jpeg = !admin && action === 'frame';
    app.post((admin ? '/admin/support/' : '/api/support/') + action, async (req,res) => {
      protect(res);
      try {
        const origin = req.get('Origin');
        if (admin ? (!req.get('Host') || origin !== 'https://' + req.get('Host') ||
                     req.get('X-Support-UI') !== '1') : !!origin) return deny(res);
        if (!req.is(jpeg ? 'image/jpeg' : 'application/json')) return invalid(res);
        if (!jpeg && (!object(req.body) || Object.keys(req.body).some(key => !keys.includes(key)))) return invalid(res);
        sweep();
        const ip = guard.clientIp(req);
        if (action === 'open' || action === 'claim') {
          if (guard.tooMany('support:' + action + ':' + ip, admin ? 12 : 20, 60_000) ||
              guard.tooMany('support:' + action, admin ? 40 : 160, 60_000)) return busy(res);
          return await handler(req.body,res);
        }
        if (guard.tooMany('support:requests:' + ip, 3000, 60_000)) return busy(res);
        const token = req.get('X-Support-Token');
        if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return deny(res);
        const s = find(side,token);
        if (!s) return find(admin ? 'phone' : 'admin',token) ? deny(res) : gone(res);
        if (action === 'end') {
          end(s);
          return res.json({ok:true});
        }
        if (action !== 'poll' && (action === 'allow' ? s.state !== 'pending' : s.state !== 'active')) return conflict(res);
        if (jpeg) {
          // Authenticate before buffering. A slow upload must not resurrect an expired session.
          const error = await new Promise(resolve => raw(req,res,resolve));
          if (error) return error.status === 413 ? fail(res,413,'Кадр слишком большой.') : invalid(res);
          sweep();
          if (!sessions.has(s)) return gone(res);
        }
        s[side + 'At'] = now();
        return await handler(req.body,res,s,req);
      } catch {
        if (!res.headersSent) return offline(res);
      }
    });
  }
  post('phone','open',['device_id'], async ({device_id:id},res) => {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) return invalid(res);
    const licenseUntil = await license(id);
    if (!licenseUntil) return fail(res,403,'Нужна действующая подписка Taxi Radar.');
    sweep();
    if (find('deviceId',id)) return fail(res,409,'Для этого телефона уже есть сеанс. Завершите его или дождитесь окончания.');
    if (sessions.size >= 10) return busy(res);
    let code;
    do { code = numericCode(8); } while (find('code',code));
    const s = {deviceId:id, licenseUntil, code, phone:secret(), state:'waiting', until:now()+inviteMs, seq:0};
    sessions.add(s);
    return res.json({token:s.phone,code});
  });
  post('admin','claim',['code'], ({code},res) => {
    if (typeof code !== 'string' || !/^\d{8}$/.test(code)) return invalid(res);
    const s = find('code',code);
    if (!s) return fail(res,410,'Код неверен, уже использован или истёк.');
    delete s.code;
    s.admin = secret();
    s.verify = numericCode(4);
    s.state = 'pending';
    s.until = now() + approvalMs;
    s.adminAt = now();
    return res.json({token:s.admin,verify:s.verify});
  });
  post('phone','allow',['settings','device','diagnostic','appCode'], async ({settings,device,diagnostic,appCode='NONE'},res,s) => {
    if (!valid(settings) || !diagnostics(diagnostic) || !appCodes(appCode) || typeof device !== 'string' || !device.trim() ||
        device.length > 80 || /[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(device)) return invalid(res);
    const licenseUntil = await license(s.deviceId);
    sweep();
    if (!sessions.has(s)) return gone(res);
    if (s.state !== 'pending') return conflict(res);
    if (!licenseUntil || now() - s.adminAt >= idleMs) {
      end(s);
      return gone(res);
    }
    Object.assign(s, {state:'active', device, settings, diagnostic, appCode, phoneAt:now(), until:now()+sessionMs, licenseUntil});
    return res.json({ok:true,guideVersion:1});
  });

  post('phone','poll',['diagnostic','appCode','trace','guide'], ({diagnostic,appCode,trace,guide},res,s) => {
    if ((diagnostic !== undefined && !diagnostics(diagnostic)) || (appCode !== undefined && !appCodes(appCode))) return invalid(res);
    if ((trace !== undefined || guide !== undefined) && s.state !== 'active') return conflict(res);
    if (trace !== undefined && !validTrace(trace)) return invalid(res);
    if (guide != null && !validGuide(guide,s.settings)) return invalid(res);
    let cursor;
    if (s.state === 'active') {
      if (diagnostic !== undefined) s.diagnostic = diagnostic;
      if (appCode !== undefined) s.appCode = appCode;
      // Replace the entire short report. Omission (RC8) and [] (revocation) clear the prior one.
      s.trace = trace?.slice();
      if (s.proposal || !guide || guide.id !== s.guide?.id) forgetGuide(s);
      if (guide && !s.proposal) {
        const t = now();
        s.guide = {id:guide.id, draft:{...guide.draft}};
        s.guideAt = t;
        if (s.cursor && s.cursor.data.id === guide.id && t - s.cursor.at < cursorMs) cursor = s.cursor.data;
        delete s.cursor;
      }
    }
    return res.json({state:s.state,verify:s.verify,proposal:s.proposal,cursor});
  });
  post('admin','poll',[], (_,res,s) => {
    const remaining = Math.ceil((Math.min(s.until,s.licenseUntil)-now())/1000);
    return res.json({state:s.state,verify:s.verify,seq:s.seq,remaining,
      device:s.device,diagnostic:s.diagnostic,appCode:s.appCode,trace:s.trace,
      guide:guideActive(s,now()) ? s.guide : undefined,
      settings:s.settings,proposal:s.proposal,result:s.result});
  });

  post('phone','frame',[], (data,res,s,req) => {
    const guide = req.get('X-Support-Guide');
    if (guide !== undefined && !guideId(guide)) return invalid(res);
    if (!Buffer.isBuffer(data) || data.length < 6 || data.length > maxJpeg ||
        data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff ||
        data[data.length-2] !== 0xff || data[data.length-1] !== 0xd9) return invalid(res);
    s.jpeg = data;
    s.seq++;
    s.frameAt = now();
    s.frameGuide = guideActive(s,s.frameAt) && s.guide.id === guide ? guide : undefined;
    if (!s.frameGuide) delete s.cursor;
    return res.json({ok:true});
  });
  post('admin','frame',[], (_,res,s) => {
    if (!s.jpeg) return res.status(204).end();
    if (guidedFrame(s,now())) res.set('X-Support-Guide',s.frameGuide);
    return res.type('image/jpeg').end(s.jpeg);
  });

  post('admin','guide',['id','kind','x','y'], ({id,kind,x,y},res,s) => {
    if (!guideId(id) || !cursorKind(kind) || !cursorPosition(x) || !cursorPosition(y)) return invalid(res);
    const t = now();
    if (!guidedFrame(s,t) || s.guide.id !== id) return conflict(res);
    const recent = (s.guideHits || []).filter(at => t - at < 1000);
    if (recent.length >= 10) return busy(res);
    recent.push(t);
    s.guideHits = recent;
    if (s.cursor && s.cursor.data.kind !== 'move') {
      if (kind !== 'move') return conflict(res);
    } else s.cursor = {at:t, data:{id,kind,x,y}};
    return res.json({ok:true});
  });

  post('admin','propose',['changes','guideId'], ({changes,guideId:id},res,s) => {
    if (s.proposal) return fail(res,409,'Дождитесь ответа водителя.');
    if (id !== undefined || s.guide) {
      // Only the exact draft currently visible on this driver's phone can be submitted.
      if (!guidedFrame(s,now()) || s.guide.id !== id || !object(changes) ||
          Object.keys(changes).length !== Object.keys(s.guide.draft).length ||
          !Object.entries(s.guide.draft).every(([key,value]) => Object.hasOwn(changes,key) && changes[key] === value))
        return fail(res,409,'Черновик изменился или редактор закрыт. Проверьте экран водителя.');
    }
    if (!valid(changes) || Object.keys(changes).some(key => !Object.hasOwn(s.settings,key))) return invalid(res);
    forgetGuide(s);
    s.proposal = {id:randomBytes(8).toString('hex'),changes};
    delete s.result;
    return res.json({id:s.proposal.id});
  });
  post('phone','result',['id','accepted','settings','diagnostic','appCode'], ({id,accepted,settings,diagnostic,appCode},res,s) => {
    if (!bool(accepted) || !valid(settings) || !diagnostics(diagnostic) || (appCode !== undefined && !appCodes(appCode))) return invalid(res);
    if (!s.proposal && s.result?.id === id && s.result?.accepted === accepted) return res.json({ok:true});
    if (!s.proposal || s.proposal.id !== id) return conflict(res);
    s.settings = settings;
    s.diagnostic = diagnostic;
    if (appCode !== undefined) s.appCode = appCode;
    s.result = {id,accepted};
    delete s.proposal;
    return res.json({ok:true});
  });
  post('phone','end',[],null);
  post('admin','end',[],null);
  return () => {
    clearInterval(cleanup);
    for (const s of sessions) end(s);
  };
};
