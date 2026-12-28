'use strict';

// No third-party scripts, persistence, clipboard reads or URL tokens on the support page.
module.exports = function supportPage(adminNav, nonce) {
  return `<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Поддержка водителя · Taxi Radar</title>
<style>
[hidden]{display:none!important}
main{max-width:1060px;margin:auto}main h1,main h2,main p{margin:0}
main h1{font-size:clamp(23px,3vw,31px);letter-spacing:-.7px;line-height:1.2}
main h2{font-size:18px;letter-spacing:-.2px}
main p,.muted{color:var(--muted);font-size:14px}
main button,main input,main select{font:inherit;border-radius:10px;padding:9px 13px;color:inherit;border:1px solid #c7d3e1;background:white}
main button{font-weight:650}main button:enabled:hover{filter:brightness(.96)}
main .cta{background:var(--accent);color:#142136;border:1px solid #ecba14}
main .stop{color:var(--red);border-color:#efc1c8}
.head,.toolbar,.screenBar,.flex{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap}
.head{margin:30px 0 18px}.head small{display:block;font-size:13px;color:var(--muted);font-weight:530;margin-top:5px}
main .card{background:white;padding:20px}
#intro,#waiting{margin:clamp(20px,6vh,75px) auto;width:min(100%,590px);padding:clamp(18px,4vw,34px)}
main .eyebrow{font-size:12px;text-transform:uppercase;letter-spacing:1.3px;font-weight:720;color:var(--brand);margin-bottom:10px}
#intro h2,#waiting h2{font-size:24px;line-height:1.26;margin-bottom:12px}
#entry{display:flex;gap:10px;margin:22px 0 14px;align-items:stretch}
#code,#verify{font-variant-numeric:tabular-nums;letter-spacing:4px;font-weight:700;font-size:23px}
#code{min-width:0;width:100%;text-align:center;padding:12px 4px}#code::placeholder{color:#78899d}
#verify{font-size:34px;padding:14px 0 6px}
main .note{display:flex;gap:10px;border-top:1px solid var(--line);padding-top:16px;margin-top:22px}
.note svg{flex:none;margin-top:2px;color:var(--green)}
main .error{color:var(--red);font-weight:560}
#session{display:grid;grid-template-columns:minmax(285px,.83fr) minmax(360px,1.17fr);align-items:start;gap:18px}
main .monitor{position:sticky;top:88px;overflow:hidden;background:#101d30;color:white;padding:0;border-color:#20324b}
.screenBar{padding:13px 16px;font-size:13px;color:#d6e3f5}
#frame{height:min(64vh,720px);display:grid;place-items:center;background:#07111f;position:relative}
#screen{width:100%;height:100%;object-fit:contain;display:block;position:absolute}
#placeholder{color:#c3d2e7;margin:18px;text-align:center}
.screenBar strong{color:white}.dot{display:inline-block;width:9px;height:9px;background:#50da9b;border-radius:100%;margin-right:8px}
.monitor[data-offline] .dot{background:#ffd473}
#frame:fullscreen{height:100vh}
#expand{background:#1e314a;color:#eff6ff;border-color:#435572}
#checklist{display:grid;gap:8px;margin:12px 0}
.check{border-left:3px solid #c5d0df;padding:4px 10px;font-size:14px}
.check b{display:block;margin:0 0 3px} .check.ok{border-color:#138560}.check.warn{border-color:#e59a2a}
#tools{display:grid;gap:12px;min-width:0}
summary{font-weight:670;display:flex;align-items:center;justify-content:space-between;min-height:42px;list-style:none}
summary::-webkit-details-marker{display:none}
summary::after{content:'+';font-size:22px;font-weight:460;color:#415e81}
details[open]>summary::after{content:'−'}
main details.card{padding:7px 16px}
.field{border-top:1px solid #e7ecf2;display:grid;grid-template-columns:1fr minmax(120px,45%);gap:8px;align-items:center;font-size:14px;padding:7px 0;cursor:pointer}
.field[data-edited]{color:var(--brand);font-weight:650}
.field input,.field select{min-width:0;width:100%;padding:8px;font-size:15px}
.field input[type=checkbox]{width:22px;height:22px;justify-self:end;accent-color:var(--brand);margin:9px}
#apply{display:flex;flex-direction:column;gap:10px}
main .toolbar{justify-content:flex-end}
#feedback{font-size:14px;white-space:pre-line;color:var(--green);overflow-wrap:anywhere}
#feedback.error{color:var(--red)}
#time{font-variant-numeric:tabular-nums;font-weight:700}
#message{margin:12px 0}
@media(max-width:755px){#session{display:flex;flex-direction:column;align-items:stretch}main .monitor{position:static}#frame{height:48vh}.head{margin:16px 0}main .card{padding:15px}#entry{flex-direction:column}.field input,.field select{font-size:16px}.field:has(select){grid-template-columns:1fr;gap:4px}.field:has(select)>span{font-size:13px;color:var(--muted)}main .toolbar{justify-content:space-between}}
</style></head><body>${adminNav('/admin/support')}
<main>
<div class="head"><div><h1>Поддержка водителя</h1><small id="device">Taxi Radar и Кишинёв · Android</small></div>
<div id="actions" class="flex" hidden><span id="time"></span><button class="stop" id="finish">Завершить сеанс</button></div></div>
<div id="message" role="status" hidden></div>
<section class="card" id="intro"><div class="eyebrow">Разовое подключение</div><h2>Введите код с телефона</h2>
<p>Попросите водителя остановиться в безопасном месте и открыть в Taxi Radar раздел «Профиль → Удалённая поддержка → Получить код».</p>
<form id="entry" autocomplete="off"><input id="code" inputmode="numeric" required maxlength="9" placeholder="0000 0000" aria-label="Восемь цифр с телефона" autocomplete="off" spellcheck="false">
<button id="connect" class="cta">Подключиться</button></form>
<p>Код действует 3 минуты. Перед показом экрана сверите ещё четыре цифры.</p>
<div class="note"><svg width="20" height="21" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8"><path d="M12 2 3 6v6q1 7 9 10 8-3 9-10V6Z"/><path d="m8 12 3 3 5-6"/></svg><p>Водитель выбирает, что показать, и подтверждает изменения на телефоне. До 10 минут, без звука и архива кадров.</p></div></section>
<section id="waiting" class="card" hidden><div class="eyebrow">Подтверждение</div><h2>Назовите водителю эти цифры</h2>
<div id="verify"></div><p>Когда цифры совпадут, попросите водителя разрешить показ нужного окна. Ожидаем подтверждения…</p></section>
<section id="session" hidden>
<div class="monitor card" id="monitor"><div class="screenBar"><strong><i class="dot"></i>Экран водителя</strong><span id="age">Подключено</span></div>
<div id="frame"><span id="placeholder">Ожидаем первый кадр…</span><img id="screen" alt="Текущий экран с телефона водителя" hidden></div>
<div class="screenBar"><span>Только просмотр</span><button id="expand">Увеличить</button></div></div>
<div id="tools">
<section class="card"><h2>Последняя проверка на телефоне</h2><div id="checklist">
<div class="check" id="flight"><b>Режим полёта</b><span></span></div>
<div class="check" id="app"><b>Остановка и запуск приложения</b><span></span></div></div>
<p>Попросите водителя остановить VPN Кишинёва и открыть «Адаптация устройства». Сначала «Проверить шторку», затем «Проверить приложение». Обе проверки сохраняют связь.</p></section>
<section id="apply" class="card"><div class="flex"><h2>Настройки</h2><span id="count" class="muted"></span></div>
<p>При включённом VPN изменения Кишинёва недоступны. Новые значения вступят в силу после согласия водителя.</p>
<div id="feedback" aria-live="polite"></div><div class="toolbar"><button id="revert">Сбросить</button><button id="send" class="cta" disabled>Отправить на телефон</button></div>
</section>
<div id="groups"></div></div></section></main>
<script nonce="${nonce}">
'use strict';
const el = id => document.getElementById(id);
const labels = {
  NONE:'Пока нет данных.', ACCESS:'Проверьте службу специальных возможностей Taxi Radar.',
  CHECK_OK:'Плитка найдена. Само переключение не проверялось.', SWITCH_OK:'Android подтвердил переключение.',
  OPEN:'Панель быстрых настроек не открылась.',WINDOW:'При проверке сменилось окно.',
  NOT_FOUND:'Плитка не опознана. Проверьте профиль и укажите значок самолёта пальцем.',
  MOVED:'Расположение изменилось. Обновите привязку на телефоне.',
  COVERED:'Плитку перекрывает другое окно. Отодвиньте плавающие кнопки.',
  STATE:'Android не сообщает состояние авиарежима.',REJECTED:'Android отклонил нажатие. Проверьте доступность плитки вручную.',
  UNCONFIRMED:'Нет подтверждения изменения связи. Проверьте состояние вручную.',CLOSE:'Не удалось закрыть шторку.',
  READY:'Найдены кнопка остановки и возможность запуска. Приложение не закрывалось.',
  NO_LAUNCH:'Для выбранного приложения нет доступного запуска.', STOP_MISSING:'Не найдена кнопка остановки. Укажите её на системной карточке.',
  CHECK_FAILED:'Не удалось проверить системную карточку.',STOPPED:'Остановка подтверждена.',STOP_FAILED:'Остановка не подтверждена.',
  STARTED:'Запуск подтверждён.',START_FAILED:'Приложение не открылось.',RUNNING_CHECK:'Идёт проверка…'
};
const colors = {green:'Зелёный',purple:'Фиолетовый',gold:'Жёлтый',cyan:'Голубой',red:'Красный',white:'Чёрный / белый'};
const groups = [
 ['Кишинёв · Телефон и шторка',[
  ['cityFamily','Профиль',{auto:'Автоматически',XIAOMI:'Xiaomi / POCO',SAMSUNG:'Samsung · One UI',REALME:'realme',OPPO:'OPPO',ONEPLUS:'OnePlus',VIVO:'vivo',HONOR:'HONOR',HUAWEI:'Huawei',PIXEL:'Pixel',ANDROID:'Android'}],
  ['cityWait','Ожидание шторки',{0:'Автоматически',1:'Обычное',2:'Увеличенное'}], ['cityLite','Облегчённый режим']
 ]],
 ['Кишинёв · Таймер и кнопки',[
  ['cityDuration','Таймер, с',1,300],['cityDelay','Задержка окна, мс',0,5000],
  ['cityAfter','После таймера',{green:'Ожидание',yellow:'Жёлтый режим',off:'Выключить'}],
  ['cityRearm','Повторное ожидание, с',0,300],['cityRecover','Восстановление'],['cityRecovery','Восстановление, с',0,60],
  ['cityReturn','Вернуться в Кишинёв'],['cityPanel','Панель шагов',{hidden:'Скрыть',top:'Сверху',bottom:'Снизу'}],
  ['citySize','Диаметр, dp',28,76],['cityOpacity','Непрозрачность, %',20,100],['cityTimer','Показывать секунды'],['cityGroup','Кнопки вместе']
 ]],
 ['Радар · Цена и надбавка',[
  ['tariff','Тариф',{auto:'Автоматически',econom:'Эконом',comfort:'Комфорт',comfortplus:'Комфорт+',express:'Доставка'}],
  ['price','Цвет цены',colors],['order','Размер цены, %',70,150],['detail','Подписи, %',70,150],
  ['surge','Цвет надбавки',colors],['value','Размер надбавки, %',70,150],['label','Размер букв, %',40,100],
  ['labels','Буквы тарифа'],['sign','Плюс перед суммой'],['row','В одну строку'],
  ['distance','Километры'],['minutes','Минуты'],['pickup','Подача'],['stops','Заезды'],['bonus','Доплаты'],['source','Источник расчёта']
 ]],
 ['Радар · Виджет и кнопка',[
  ['theme','Тема',{dark:'Хвоя',navy:'Ночь',light:'Светлая',contrast:'Чёрная'}],['size','Размер, %',70,160],
  ['corner','Скругление, dp',0,48],['alpha','Непрозрачность, %',30,100],['dim','Приглушать без спроса'],['dimAlpha','Без спроса, %',20,90],
  ['plus','Кнопка «+»'],['button','Цвет кнопки',{auto:'По надбавке',...colors}],['weight','Толщина плюса',1,5],['plusSize','Диаметр, %',60,160],['overlap','Внутри плашки, %',0,100]
 ]]
];
let token='', round=0, timer, url, seq=0, previousResult, lastSuccess=0, lastFrame=0, locked=false, baseline=null;
const fields = new Map();
const notify = (msg='',bad=false) => {
 el('message').hidden=!msg; el('message').textContent=msg; el('message').className=bad?'error':'muted';
};
const feedback = (msg='',bad=false) => {
 el('feedback').textContent=msg;el('feedback').className=bad?'error':'';
};
async function request(path,body={},key=token,keep=false) {
 const ctrl=new AbortController(), timeout=setTimeout(()=>ctrl.abort(),7000);
 try {
  const headers={'Content-Type':'application/json','X-Support-UI':'1'};
  if(key) headers['X-Support-Token']=key;
  const res=await fetch('/admin/support/'+path,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',
      signal:ctrl.signal,credentials:'same-origin',redirect:'error',keepalive:keep});
  if(!res.ok) {
   const json=await res.json().catch(()=>({}));
   const error=new Error(json.error||'Ошибка подключения. Проверьте вход в админку.');
   error.status=res.status;throw error;
  }
  if(path==='frame')return res.status===204?null:await res.blob();
  return await res.json();
 } finally {clearTimeout(timeout)}
}
function dropFrame(){
 el('screen').hidden=true;el('screen').removeAttribute('src');el('placeholder').hidden=false;
 if(url) URL.revokeObjectURL(url);
 url=null;seq=0;lastFrame=0;
}
function finish(msg,send=true){
 const key=token;
 token='';round++;clearTimeout(timer);dropFrame();previousResult=null;baseline=null;locked=false;
 fields.clear();el('groups').replaceChildren();el('verify').textContent='';el('code').value='';
 el('device').textContent='Taxi Radar и Кишинёв · Android';el('actions').hidden=true;
 el('session').hidden=true;el('intro').hidden=false;el('waiting').hidden=true;
 el('connect').disabled=false;feedback();notify(msg);
 if(key&&send)request('end',{},key,true).catch(()=>{});
}
function edits(){
 const result={};
 for(const [name,f] of fields) {
   const v=f.type==='checkbox'?f.checked:typeof baseline[name]==='number'?Number(f.value):f.value;
   const changed=v!==baseline[name]||f.value==='';
   f.parentNode.toggleAttribute('data-edited',changed);
   if(changed)result[name]=v;
 }
 return result;
}
function update(){
 const count=Object.keys(edits()).length;
 el('count').textContent=count?'Изменено · '+count:'';
 el('revert').disabled=locked||count===0;el('send').disabled=locked||count===0;
 for(const field of fields.values()) field.disabled=locked;
}
function fill(settings) {
 baseline=settings;
 const open=[...el('groups').querySelectorAll('details')].map(section=>section.open);
 el('groups').replaceChildren();fields.clear();
 groups.forEach(([heading,options],i)=>{
   const section=document.createElement('details'),title=document.createElement('summary');
   section.className='card';section.style.marginBottom='10px';
   section.open=open[i]??(i===0); title.textContent=heading;section.append(title);
   options.forEach(([key,text,kind,max])=>{
    if(!Object.hasOwn(settings,key))return;
    const line=document.createElement('label'),name=document.createElement('span');
    line.className='field';name.textContent=text;
    const isMenu=typeof kind==='object';
    const input=document.createElement(isMenu?'select':'input');
    input.name=key;
    if(isMenu){
     for(const [v,label] of Object.entries(kind)) input.add(new Option(label,v));
     input.value=String(settings[key]);
    }else if(kind===undefined){
     input.type='checkbox';input.checked=settings[key];
    }else{
     input.type='number';input.min=kind;input.max=max;input.step=1;input.required=true;
     input.inputMode='numeric';input.value=settings[key];
    }
    fields.set(key,input);line.append(name,input);section.append(line);
    input.addEventListener('input',()=>{feedback();update()});
   });
   if(section.childElementCount>1)el('groups').append(section);
 });
 update();
}
function diagnosis(id,value) {
 const box=el(id);
 box.querySelector('span').textContent=labels[value]||labels.NONE;
 box.className='check '+(['READY','STARTED','STOPPED','CHECK_OK','SWITCH_OK'].includes(value)?'ok':value&&value!=='NONE'?'warn':'');
}
async function poll(run){
 if(!token||run!==round)return;
 try{
  const status=await request('poll');
  if(run!==round)return;
  lastSuccess=Date.now();
  const n=status.remaining;
  el('time').textContent='Осталось '+Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  notify();el('monitor').removeAttribute('data-offline');
  if(status.state==='active'){
   el('waiting').hidden=true;el('session').hidden=false;
   el('device').textContent=status.device;
   if(!baseline)fill(status.settings);
   diagnosis('flight',status.diagnostic);diagnosis('app',status.appCode);
   if(status.proposal){
    locked=true;update();feedback('Ожидаем подтверждения водителя. Предложение открывается на телефоне в «Удалённой поддержке».');
   }else if(status.result&&previousResult!==status.result.id){
    previousResult=status.result.id;locked=false;fill(status.settings);
    feedback(status.result.accepted?'Водитель подтвердил изменения. Настройки сохранены.':'Изменения не применены. Проверьте, остановлен ли VPN Кишинёва.',!status.result.accepted);
   }
   if(status.seq!==seq && status.seq>0 && !document.hidden){
    const frame=await request('frame');
    if(run!==round)return;
    if(frame){
     if(url)URL.revokeObjectURL(url);
     url=URL.createObjectURL(frame);el('screen').src=url;
     el('screen').hidden=false;el('placeholder').hidden=true;seq=status.seq;lastFrame=Date.now();
    }
   }
   const age=lastFrame?Math.floor((Date.now()-lastFrame)/1000):null;
   el('age').textContent=age===null?'Подключено':age>3?'Кадр '+age+' с назад':'Сейчас';
   if(age>5)el('monitor').setAttribute('data-offline','');
  }
 }catch(e){
  if(run!==round)return;
  if([401,403,410].includes(e.status)||Date.now()-lastSuccess>30000)return finish('Соединение завершено. Для нового сеанса нужен новый код.');
  el('monitor').setAttribute('data-offline','');el('age').textContent='Пауза';
  notify('Связь временно прервана. Показан последний доступный кадр.',true);
 }
 if(run===round&&token)timer=setTimeout(()=>poll(run),950);
}
el('entry').addEventListener('submit',async event=>{
 event.preventDefault();
 const code=el('code').value.replace(/\\s/g,'');
 if(!/^[0-9]{8}$/.test(code))return notify('Нужно восемь цифр с экрана поддержки.',true);
 const run=++round;
 el('connect').disabled=true;notify();
 try{
  const result=await request('claim',{code},'');
  if(run!==round)return;
  token=result.token;lastSuccess=Date.now();el('code').value='';
  el('intro').hidden=true;el('waiting').hidden=false;el('actions').hidden=false;
  el('verify').textContent=result.verify;poll(run);
 }catch(e){
  if(run!==round)return;
  el('connect').disabled=false;
  notify(e.status?e.message:'Не удалось подключиться. Проверьте сеть.',true);
 }
});
el('revert').onclick=()=>{fill(baseline);feedback()};
el('send').onclick=async()=>{
 if(!token||locked)return;
 for(const field of fields.values())if(!field.validity.valid){
  field.closest('details').open=true;field.reportValidity();return;
 }
 const changes=edits();
 if(!Object.keys(changes).length)return;
 const run=round;
 locked=true;update();feedback('Отправляем…');
 try{
  await request('propose',{changes});
  if(run===round)feedback('Отправлено. Водитель увидит изменения в разделе поддержки.');
 }catch(e){
  if(run!==round)return;
  locked=false;update();feedback(e.status?e.message:'Проверьте подключение.',true);
 }
};
el('finish').onclick=()=>finish('Сеанс завершён.');
el('expand').onclick=()=>{if(el('frame').requestFullscreen)el('frame').requestFullscreen().catch(()=>{});else el('frame').style.height='80vh'};
window.addEventListener('pagehide',()=>finish('Сеанс завершён.'));
</script></body></html>`;
};
