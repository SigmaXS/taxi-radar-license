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

#screen{user-select:none;-webkit-user-drag:none;object-position:50% 50%;touch-action:manipulation}
#monitor[data-ready] #screen{cursor:crosshair}
#monitor:fullscreen,#monitor.wide{position:fixed;inset:0;width:100%;height:100%;max-width:none;z-index:40;top:0;display:flex;flex-direction:column;border-radius:0;overflow:auto;padding:max(6px,env(safe-area-inset-top)) 0 max(6px,env(safe-area-inset-bottom))}
#monitor:is(:fullscreen,.wide) #frame{min-height:120px;flex:1;height:auto}
#monitor:is(:fullscreen,.wide) #help{display:none}
#monitor .barActions{display:flex;align-items:center;gap:6px}
#monitor .barActions button{background:#203650;color:white;border-color:#48617e;min-width:44px}
#monitor .barActions button:disabled{cursor:default;opacity:.55}
#monitor[data-ready] #mode{color:#9eeacd}
#monitor #help{font-size:13px;color:#bdd0e7;line-height:1.5;margin:0 16px 14px}
#monitor #hint{color:#ffe899;font-size:13px;text-align:center;padding:10px;background:#213959}
#monitor #arrowKeys{display:flex;gap:6px}
#monitor #arrowKeys button{font-size:18px;font-weight:650;padding:6px}
#monitor #arrowKeys svg{vertical-align:middle}
#report{margin:14px 0 0;padding-top:6px;border-top:1px solid var(--line)}
#report summary{font-size:15px;gap:8px}
#report summary > span{flex:1;color:var(--muted);font-size:13px;font-weight:550}
#report h3{font-size:14px;margin:14px 0 5px}
#report ol{list-style:none;margin:4px 0 10px;padding:0}
#report li{display:grid;grid-template-columns:84px 1fr;gap:6px;padding:5px 0;font-size:14px;line-height:1.35}
#report li span{font-variant-numeric:tabular-nums;text-align:right;color:var(--muted);padding-right:5px}
#report .warn{color:#99520c}#report .ok{color:var(--green)}
#report .toolbar{margin-top:10px;align-items:center}
#report textarea{width:100%;margin-top:8px;font:inherit}
#reportTip{font-size:14px;color:#7b4005;padding:12px;margin-top:10px;background:#fff7e3;border-radius:10px}
#draftSummary{font-size:14px;line-height:1.45;display:grid;gap:4px}
#draftSummary:empty{display:none}
@media(max-width:755px){
 main #monitor{padding:0}
 #monitor .screenBar{padding:10px 12px;gap:8px}
 #monitor .barActions{margin-left:auto}
 #monitor #help{margin:0 12px 10px}
 #monitor #expand{font-size:13px;padding:8px}
 #monitor[data-guide] #frame{height:55dvh}
 main .toolbar #send{flex:1}
 #report li{font-size:13px;grid-template-columns:76px 1fr}
}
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
<div class="monitor card" id="monitor">
<div class="screenBar"><strong><i class="dot"></i><span id="caption">Экран водителя</span></strong><span id="age">Подключено</span></div>
<div id="frame"><span id="placeholder">Ожидаем первый кадр…</span><img id="screen" alt="Экран водителя" draggable="false" hidden></div>
<div id="hint" role="status" hidden></div>
<div class="screenBar"><strong id="mode">Только просмотр</strong><div class="barActions">
<div id="arrowKeys" hidden>
<button id="up" title="Прокрутить редактор вверх" aria-label="Вверх по редактору"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10l6-6 6 6M10 4v12"/></svg></button>
<button id="down" title="Прокрутить редактор вниз" aria-label="Вниз по редактору"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10l6 6 6-6M10 16V4"/></svg></button>
</div>
<button id="expand">Увеличить</button></div></div>
<p id="help"></p></div>
<div id="tools">
<section class="card"><h2>Последняя проверка на телефоне</h2><div id="checklist">
<div class="check" id="flight"><b>Режим полёта</b><span></span></div>
<div class="check" id="app"><b>Остановка и запуск приложения</b><span></span></div></div>
<p>Попросите водителя остановить VPN Кишинёва и открыть «Адаптация устройства». Сначала «Проверить шторку», затем «Проверить приложение». Обе проверки сохраняют связь.</p>
<p id="reportTip" hidden></p>
<details id="report"><summary>Отчёт об авиарежиме <span id="timing"></span></summary>
<p id="traceHelp">Водитель может нажать «Поделиться этапами сбоя и временем» в разделе поддержки RC9.</p>
<div id="timeline"></div>
<div class="toolbar" id="copyBar" hidden><span class="muted" id="copyStatus" role="status"></span><button id="copyReport">Скопировать отчёт</button></div>
<textarea id="copyFallback" aria-label="Скопируйте отчёт" hidden readonly rows="6"></textarea></details></section>
<section id="apply" class="card"><div class="flex"><h2>Настройки</h2><span id="count" class="muted"></span></div>
<p id="applyHelp">При включённом VPN изменения Кишинёва недоступны. Новые значения вступят в силу после согласия водителя.</p>
<div id="draftSummary"></div><div id="feedback" aria-live="polite"></div><div class="toolbar"><button id="revert">Сбросить</button><button id="send" class="cta" disabled>Отправить на телефон</button></div>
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
  if(path==='frame')return res.status===204?null:{blob:await res.blob(),id:res.headers.get('X-Support-Guide')||''};
  return await res.json();
 } finally {clearTimeout(timeout)}
}
function dropFrame(){
 clearTimeout(frameTimer);frameId='';press=null;
 el('screen').hidden=true;el('screen').removeAttribute('src');el('placeholder').hidden=false;
 if(url) URL.revokeObjectURL(url);
 url=null;seq=0;lastFrame=0;
}
function finish(msg,send=true){
 const key=token;
 closeWide();hint();guide=null;clickInFlight=moveInFlight=false;renderReport();el('draftSummary').replaceChildren();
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
 paintGuide();
 const count=Object.keys(edits()).length;
 el('count').textContent=count?'Изменено · '+count:'';
 el('revert').disabled=locked||count===0;el('send').disabled=locked||count===0||!!guide&&!ready()||el('monitor').hasAttribute('data-offline');
 for(const field of fields.values()) field.disabled=locked||!!guide;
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
// Only bounded stage codes are translated. Never copy session, driver or device data.
const phases = {
 START:'Начало', OPEN:'Запрошено открытие шторки', PANEL:'Показана панель быстрых настроек',
 FOUND:'Найдена плитка авиарежима', STABLE:'Положение плитки подтверждено',
 MISSING:'Плитка не распознана', LATE:'Ожидание затянулось', CHANGED:'Изменилась разметка шторки',
 COVERED:'Плитка перекрыта', PIN:'Не совпала привязка', FOCUS:'Сменилось активное окно',
 STATE:'Не удалось прочитать состояние авиарежима', RECHECK:'Повторная проверка перед нажатием',
 TAP:'Попытка нажатия', REJECTED:'Нажатие отклонено', UNCONFIRMED:'Переключение не подтверждено',
 CLOSE:'Шторка не закрылась', ERROR:'Проверка прервана'
};
const origins = {RUN:'Сценарий', PROBE:'Проверка шторки', PICK:'Привязка плитки'};
const successes = {RUN:'Android подтвердил состояние авиарежима',PROBE:'Плитка проверена без переключения',PICK:'Плитка привязана'};
let reportText='', reportKey='';
function renderReport(trace,diagnostic) {
 const rows = Array.isArray(trace) ? trace.slice(-12) : [];
 const signature=JSON.stringify([rows,diagnostic]);
 if(reportKey===signature)return;
 reportKey=signature;
 const blocks=[];
 for(const row of rows) {
  const result=typeof row==='string'&&/^(RUN|PICK|PROBE):([A-Z]+):(0|[1-9][0-9]{0,5})$/.exec(row);
  if(!result)continue;
  const [,origin,code,time]=result;
  if(code!=='OK'&&!Object.hasOwn(phases,code))continue;
  let block=blocks.at(-1);
  if(!block||origin!==block.origin||code==='START'||Number(time)<block.last) {
   block={origin,items:[]};blocks.push(block);
  }
  block.last=Number(time);
  block.items.push({time,code,label:code==='OK'?successes[origin]:phases[code]});
 }
 const latest=blocks.at(-1);
 const noTile=blocks.some(block=>block.origin==='RUN'&&
   (['MISSING','LATE'].includes(block.items.at(-1).code)||(latest===block&&diagnostic==='NOT_FOUND')));
 const tip=noTile?'При запуске не удалось вовремя найти плитку. В разделе «Кишинёв · Телефон и шторка» выберите «Ожидание шторки → Увеличенное». Затем попросите водителя проверить шторку.':'';
 el('reportTip').hidden=!tip;el('reportTip').textContent=tip;
 el('timing').textContent=latest?latest.last+' мс':'';
 el('traceHelp').textContent=latest?'Время от начала каждой операции. До 12 последних этапов.':
  'Водитель может нажать «Поделиться этапами сбоя и временем» в разделе поддержки RC9.';
 el('copyBar').hidden=!latest;
 el('copyStatus').textContent='';
 el('copyFallback').hidden=true;el('copyFallback').value='';
 el('timeline').replaceChildren();
 const lines=['Taxi Radar · Авиарежим'];
 blocks.forEach((block,index)=>{
  const previous=index<blocks.length-1;
  const title=block.origin==='RUN' && previous?'Последний сбой сценария':
    (previous?'Предыдущая операция · ':blocks.length>1?'Затем · ':'')+origins[block.origin];
  const h=document.createElement('h3'),list=document.createElement('ol');
  h.textContent=title;
  lines.push('',title);
  block.items.forEach(({time,code,label},n)=>{
   const li=document.createElement('li'),ms=document.createElement('span');
   ms.textContent=time+' мс';
   li.append(ms,document.createTextNode(label));
   if(code==='OK')li.className='ok';
   else if(n===block.items.length-1)li.className='warn';
   list.append(li);lines.push(ms.textContent+' · '+label);
  });
  el('timeline').append(h,list);
 });
 if(tip)lines.push('',tip);
 reportText=latest?lines.join('\\n'):'';
}
el('copyReport').onclick=async()=>{
 if(!token||!reportText)return;
 const current=reportText;
 try{
  await navigator.clipboard.writeText(current);
  if(current===reportText)el('copyStatus').textContent='Скопировано';
 }catch{
  if(current!==reportText)return;
  const input=el('copyFallback');input.value=current;input.hidden=false;input.focus();input.select();
  el('copyStatus').textContent='Скопируйте выделенный текст';
 }
};
let guide=null, frameId='', frameTimer, lastMove=-Infinity, lastStep=-Infinity;
let press=null, clickInFlight=false, moveInFlight=false, hintTimer;
function ready(){
 return !!(token && guide && !locked && !clickInFlight && frameId===guide.id && url && !document.hidden &&
    !el('monitor').hasAttribute('data-offline') && !el('screen').hidden &&
    Date.now()-lastFrame<2500 && Date.now()-lastSuccess<2500);
}
function hint(msg=''){
 clearTimeout(hintTimer);el('hint').textContent=msg;el('hint').hidden=!msg;
 if(msg)hintTimer=setTimeout(()=>hint(),2600);
}
function bindGuide(next,settings){
 const changed=next?.id!==guide?.id;
 if(!changed&&(!next||JSON.stringify(next.draft)===JSON.stringify(guide.draft)))return;
 const entered=!guide&&next;
 guide=next||null;
 if(changed){
   if(frameId!==guide?.id)dropFrame();
   press=null;clickInFlight=false;moveInFlight=false;hint();
 }
 if(!guide){
   fill(settings);el('draftSummary').replaceChildren();
   if(!locked)feedback('Совместный редактор закрыт. Предложения не отправляются автоматически.');
   return;
 }
 if(entered){fill(settings);feedback()}
 const summary=el('draftSummary');
 summary.replaceChildren();
 for(const [name,field] of fields){
   const edited=Object.hasOwn(guide.draft,name);
   const v=edited?guide.draft[name]:baseline[name];
   if(field.type==='checkbox')field.checked=v;
   else field.value=String(v);
   if(edited){
     const item=document.createElement('div');
     const value=field.type==='checkbox'?(v?'Да':'Нет'):field.selectedOptions?.[0]?.text||String(v);
     item.textContent=field.parentNode.firstChild.textContent+' · '+value;
     summary.append(item);
   }
 }
}
function paintGuide(){
 const can=ready();
 el('monitor').toggleAttribute('data-ready',can);
 el('monitor').toggleAttribute('data-guide',!!guide);
 el('caption').textContent=guide?'Общий редактор':'Экран водителя';
 el('arrowKeys').hidden=!guide;
 el('up').disabled=el('down').disabled=!can;
 el('mode').textContent=!guide?'Только просмотр':locked?'На подтверждении':clickInFlight?'Передаём…':can?'Мышь включена':'Ждём кадр';
 el('help').textContent=guide?'Выбирайте настройки на изображении. Для прокрутки используйте колесо или стрелки. Поменяется только черновик.':
   'В RC9 водитель может нажать «Разрешить мышь в редакторе». Остальные экраны доступны только для просмотра.';
 el('applyHelp').textContent=guide?'Проверьте черновик с телефона. После отправки водитель сам решит, что сохранить.':
   'При включённом VPN изменения Кишинёва недоступны. Новые значения вступят в силу после согласия водителя.';
 el('revert').hidden=!!guide;
}
async function showFrame(frame,run,nextSeq,started){
 const src=URL.createObjectURL(frame.blob);
 const image=new Image();
 image.alt=frame.id?'Общий редактор настроек':'Экран водителя';
 image.draggable=false;image.src=src;
 try{
   await image.decode();
   if(run!==round || document.hidden)return;
   // Atomically replace the decoded pixels and their ID. Never address the previous frame.
   const old=el('screen');
   image.id='screen';old.replaceWith(image);
   if(url)URL.revokeObjectURL(url);
   url=src;seq=nextSeq;lastFrame=started;frameId=frame.id;
   el('placeholder').hidden=true;
   clearTimeout(frameTimer);
   if(guide)frameTimer=setTimeout(()=>{if(run===round)update()},Math.max(1,2501-(Date.now()-lastFrame)));
 }finally{if(src!==url)URL.revokeObjectURL(src)}
}
function relative(event){
 const image=el('screen');
 if(!ready()||event.target!==image||!image.naturalWidth||!image.naturalHeight)return;
 const box=image.getBoundingClientRect();
 const ratio=Math.min(box.width/image.naturalWidth,box.height/image.naturalHeight);
 const w=image.naturalWidth*ratio, h=image.naturalHeight*ratio;
 const x=event.clientX-box.left-(box.width-w)/2;
 const y=event.clientY-box.top-(box.height-h)/2;
 if(x<0||x>=w||y<0||y>=h)return;
 return {x:Math.round(10000*x/w),y:Math.round(10000*y/h)};
}
async function guideAction(kind,point){
 if(!point||!ready())return;
 const t=performance.now(), move=kind==='move';
 if(move){
  if(moveInFlight||t-lastMove<230)return;
  lastMove=t;moveInFlight=true;
 }else{
  if(t-lastStep<(kind==='pick'?200:360))return;
  lastStep=t;clickInFlight=true;update();
 }
 const run=round, id=guide.id;
 try{
  await request('guide',{id,kind,...point});
 }catch(e){
  if(run!==round||guide?.id!==id)return;
  if([401,403,410].includes(e.status))return finish('Сеанс завершён.');
  if(e.status===409){
   frameId='';press=null;
   hint('Кадр изменился или предыдущее действие в пути. Дождитесь обновления.');
  }else if(e.status===429)hint('Прокручивайте медленнее.');
  else{
   el('monitor').setAttribute('data-offline','');
   hint('Действие не подтверждено. Проверьте соединение.');
  }
 }finally{
  if(run===round&&guide?.id===id){
   if(move)moveInFlight=false;
   else clickInFlight=false;
   update();
  }
 }
}
const frameBox=el('frame');
frameBox.addEventListener('pointermove',e=>{
 if(e.pointerType==='mouse'&&e.buttons===0)guideAction('move',relative(e));
});
frameBox.addEventListener('pointerdown',e=>{
 press=null;
 if(e.button!==0||!e.isPrimary||!relative(e))return;
 press={id:guide.id,pointer:e.pointerId,x:e.clientX,y:e.clientY};
});
frameBox.addEventListener('pointercancel',()=>{press=null});
frameBox.addEventListener('pointerup',e=>{
 const start=press;press=null;
 if(!start||start.pointer!==e.pointerId||start.id!==guide?.id||Math.hypot(start.x-e.clientX,start.y-e.clientY)>9)return;
 guideAction('pick',relative(e));
});
frameBox.addEventListener('wheel',e=>{
 if(!e.deltaY||e.ctrlKey)return;
 const point=relative(e);
 if(!point)return;
 e.preventDefault();guideAction(e.deltaY>0?'down':'up',point);
},{passive:false});
for(const kind of ['up','down'])el(kind).onclick=()=>guideAction(kind,{x:5000,y:5000});
document.addEventListener('visibilitychange',()=>{
 if(!token||!document.hidden)return;
 dropFrame();update();
});
function closeWide(){
 if(document.fullscreenElement===el('monitor'))document.exitFullscreen().catch(()=>{});
 el('monitor').classList.remove('wide');el('expand').textContent='Увеличить';
}
document.addEventListener('fullscreenchange',()=>{
 press=null;
 el('expand').textContent=document.fullscreenElement?'Свернуть':'Увеличить';
});
el('expand').onclick=async()=>{
 const monitor=el('monitor');
 if(document.fullscreenElement||monitor.classList.contains('wide'))return closeWide();
 try{await monitor.requestFullscreen()}catch{
  if(!token)return;
  monitor.classList.add('wide');el('expand').textContent='Свернуть';
 }
};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&el('monitor').classList.contains('wide'))closeWide()});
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
   renderReport(status.trace,status.diagnostic);
   if(status.proposal){
    locked=true;
    bindGuide(null,status.settings);
    feedback('Ожидаем подтверждения водителя. Предложение открывается на телефоне в «Удалённой поддержке».');
   }else{
    bindGuide(status.guide,status.settings);
    if(status.result&&previousResult!==status.result.id){
     previousResult=status.result.id;locked=false;fill(status.settings);
     feedback(status.result.accepted?'Водитель подтвердил изменения. Настройки сохранены.':'Изменения не применены. Проверьте, остановлен ли VPN Кишинёва.',!status.result.accepted);
    }
   }
   update();
   if(status.seq!==seq&&status.seq>0&&!document.hidden){
    const started=Date.now();
    const frame=await request('frame');
    if(run!==round)return;
    if(frame)await showFrame(frame,run,status.seq,started);
    else dropFrame();
    if(run!==round)return;
   }
   if(!status.seq&&seq)dropFrame();
   const age=lastFrame?Math.floor((Date.now()-lastFrame)/1000):null;
   el('age').textContent=age===null?'Подключено':age>3?'Кадр '+age+' с назад':'Сейчас';
   if(age>5)el('monitor').setAttribute('data-offline','');
   update();
  }
 }catch(e){
  if(run!==round)return;
  if([401,403,410].includes(e.status)||Date.now()-lastSuccess>30000)return finish('Соединение завершено. Для нового сеанса нужен новый код.');
  el('monitor').setAttribute('data-offline','');el('age').textContent='Пауза';
  notify('Связь временно прервана. Показан последний доступный кадр.',true);
  frameId='';press=null;update();
 }
 if(run===round&&token)timer=setTimeout(()=>poll(run),guide?300:950);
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
el('revert').onclick=()=>{if(!locked&&!guide){fill(baseline);feedback()}};
el('send').onclick=async()=>{
 if(!token||locked||el('send').disabled||guide&&!ready())return;
 for(const field of fields.values())if(!field.validity.valid){
  field.closest('details').open=true;field.reportValidity();return;
 }
 const changes=guide?guide.draft:edits();
 if(!Object.keys(changes).length)return;
 const run=round;
 locked=true;update();feedback('Отправляем…');
 try{
  await request('propose',guide?{changes,guideId:guide.id}:{changes});
  if(run===round&&locked)feedback('Отправлено. Водитель увидит изменения в разделе поддержки.');
 }catch(e){
  if(run!==round)return;
  locked=false;update();feedback(e.status?e.message:'Проверьте подключение.',true);
 }
};
el('finish').onclick=()=>finish('Сеанс завершён.');
window.addEventListener('pagehide',()=>finish('Сеанс завершён.'));
</script></body></html>`;
};
