'use strict';

module.exports = function page(adminNav, nonce = '') {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>КишСпин · Такси Радар</title>
<style>
body{font:15px/1.4 sans-serif;background:#f0f2f5;color:#1a365d;margin:0;padding:25px}
nav{position:sticky;top:0;z-index:10;background:#f0f2f5;margin:-25px -25px 18px}
#tabs>div{position:static!important;margin:0!important}
#menu{display:none}
main{max-width:1190px;margin:auto}
main *,dialog,dialog *{box-sizing:border-box}
.card,dialog{background:#fff;border:0;border-radius:10px;padding:20px;margin-bottom:20px;box-shadow:0 4px 12px #0000000f}
dialog{width:min(420px,94vw);margin:auto;color:inherit}
dialog::backdrop{background:#1a365d66}
h1,h2,p{margin:0}h1{font-size:24px}h2{font-size:19px}
p,small{font-size:14px;color:#4a5568}small{display:block}
button,input{font:inherit;border:1px solid #bed2e7;color:inherit;background:white;border-radius:8px;min-height:42px;padding:8px 13px}
button{cursor:pointer;color:#225b97;font-weight:bold;touch-action:manipulation}
button:hover{filter:brightness(.95)}
button:disabled{opacity:.6;cursor:wait}
:focus-visible{outline:3px solid #3182ce;outline-offset:2px}
input{font-size:16px;min-width:0;width:100%}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.blue,.green{background:#2b6cb0;border-color:transparent;color:white}
.green{background:#23794e}
#duration{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin-top:14px}
#duration label{font-weight:bold}
#days{width:90px}
#presets{display:flex;gap:6px}
#presets [aria-pressed=true]{background:#ebf8ff;border-color:#2b6cb0;box-shadow:inset 0 0 0 1px #2b6cb0}
#issue{margin-left:auto}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:16px 0 10px}
.stats button{display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap;background:#f8fafc;border-color:#e2e8f0;color:#4a5568;text-align:left;font-weight:normal}
.stats [aria-pressed=true]{background:#ebf8ff;color:#1a4d82;border-color:#2b6cb0;box-shadow:inset 0 0 0 1px #2b6cb0}
.stats strong{font-size:24px;color:#2b6cb0}
.stats [data-state=active] strong{color:#23794e}
#output{margin-top:14px;background:#effaf4;border-radius:8px;padding:14px;border:1px solid #b8e2c9}
#value{font:bold 21px monospace;letter-spacing:.05em;max-width:260px}
#output p{margin-top:7px}
#search{flex:1 1 250px}
#tools,.space{margin-top:13px}
[role=alert]:not(:empty){margin:10px 0;color:#a32727;font-weight:bold;overflow-wrap:anywhere}
table{border-collapse:collapse;width:100%;margin-top:12px;text-align:left;font-size:14px;font-variant-numeric:tabular-nums}
th,td{padding:11px 9px}th{background:#2b6cb0;color:white}
th:first-child{border-radius:7px 0 0 0}th:last-child{border-radius:0 7px 0 0}
td{border-bottom:1px solid #e2e8f0;vertical-align:middle}
td small{font-size:13px}
td:nth-child(2),td:nth-child(3){width:20%;overflow-wrap:anywhere}
td:nth-child(3) b{display:block}
.edit{text-align:left;font-size:14px;max-width:100%;padding:5px 0;border:0;overflow-wrap:anywhere}
.edit small{color:#2b6cb0;font-weight:normal}
code{font:15px monospace;color:#884710;user-select:all}
.badge{display:inline-block;background:#ebf8ff;color:#20588c;font-weight:bold;padding:4px 9px;border-radius:20px}
.active{background:#e2f7e9;color:#216744}.expired{background:#edf2f7;color:#536479}
#empty{text-align:center;padding:25px 0 8px}
@media(max-height:640px){nav{position:static}}
@media(max-width:900px){
 nav{position:static;padding:10px 12px;margin-bottom:0}
 #menu{display:flex;justify-content:space-between;width:100%}
 #menu[aria-expanded=false]+#tabs{display:none}
 #tabs>div>div{grid-template-columns:repeat(2,minmax(0,1fr))!important;padding:0!important}
 #tabs a{font-size:14px!important;padding:10px 3px!important}
 main{margin:0 -13px}
 .card{padding:14px;margin-bottom:12px}
 .stats{gap:7px;grid-template-columns:repeat(2,minmax(0,1fr))}
 .stats button{padding:6px 10px;font-size:14px}
 .stats strong{font-size:20px}
 table,tbody,tr,td{display:block}
 thead{display:none}
 tr{padding:10px 0;border-top:2px solid #e2e8f0}
 td,td:nth-child(2),td:nth-child(3){width:100%;display:grid;grid-template-columns:36% minmax(0,1fr);align-items:center;gap:6px;border:0;padding:5px 0}
 td:before{content:attr(data-title);color:#4a5568}
 td>*{justify-self:start}
 #value{max-width:none}
 #search{flex-basis:100%}
}
@media(max-width:720px){#issue{margin-left:0}#duration{justify-content:space-between}}
@media(max-width:540px){#issue,#presets{width:100%}#presets button{flex:1;padding:8px 4px}.row{gap:8px}}
</style>
</head>
<body>
<nav aria-label="Разделы админки">
<button id="menu" aria-controls="tabs" aria-expanded="false">Такси Радар · КишСпин <span>☰</span></button>
<div id="tabs">${adminNav('/admin/kishspin')}</div>
</nav>
<main>
<section class="card">
 <h1>🍇 КишСпин</h1>
 <p>На первый ввод ключа есть 7 суток. Срок доступа отсчитывается с момента активации.</p>
 <div id="duration">
  <label for="days">Срок в сутках</label>
  <input id="days" type="number" inputmode="numeric" min="1" max="365" step="1" required value="1" aria-describedby="range" autocomplete="off">
  <small id="range">от 1 до 365</small>
  <div id="presets" role="group" aria-label="Быстрый выбор срока">
   <button data-days="1" aria-pressed="true">1 день</button>
   <button data-days="7" aria-pressed="false">7 дней</button>
   <button data-days="30" aria-pressed="false">30 дней</button>
  </div>
  <button class="green" id="issue">＋ Создать ключ</button>
 </div>
 <p id="issueError" role="alert"></p>
 <div id="output" hidden>
  <div class="row"><input readonly id="value" aria-label="Новый ключ"><button class="green" id="copy">Скопировать</button><button id="hide">Скрыть ключ</button></div>
  <p id="issued" role="status"></p>
 </div>
 <div class="stats" aria-label="Фильтр по статусу">
  <button data-state="all" aria-pressed="true">Все ключи <strong>—</strong></button>
  <button data-state="new" aria-pressed="false">Свободные <strong>—</strong></button>
  <button data-state="active" aria-pressed="false">Активные <strong>—</strong></button>
  <button data-state="expired" aria-pressed="false">Истекли <strong>—</strong></button>
 </div>
 <p>Модель телефона и версия Android появятся после проверки из КишСпина 0.5. Старые версии их не передают. ID показывает первые 12 символов отпечатка устройства. Имя или заметку можно добавить вручную.</p>
</section>
<section class="card">
 <div class="row"><h2>Ключи и устройства</h2><small id="updated">Загрузка…</small></div>
 <div id="tools" class="row">
  <input type="search" id="search" autocomplete="off" spellcheck="false" aria-label="Поиск по ключу, метке, модели или ID" placeholder="Ключ, последние 4 символа, метка, модель или ID">
  <button id="reset">Сбросить</button><button id="reload" class="blue">Обновить</button>
 </div>
 <p class="space" id="count" aria-live="polite"></p>
 <p role="alert" id="loadError"></p><p role="alert" id="searchError"></p>
 <table>
  <thead><tr><th>Статус</th><th>Ключ и метка</th><th>Устройство</th><th>Выдан</th><th>Активирован</th><th>Срок и остаток</th></tr></thead>
  <tbody id="rows"></tbody>
 </table>
 <p id="empty" hidden></p>
</section>
</main>
<dialog id="editor" aria-labelledby="title">
 <form id="editForm">
  <h2 id="title">Метка ключа</h2><p id="key"></p>
  <label class="space" style="display:block">Имя или заметка · до 64 символов
   <input maxlength="64" id="label" autocomplete="off" autofocus>
  </label>
  <p role="alert" id="editError"></p>
  <div class="row space"><button id="cancel" type="button">Отмена</button><button class="blue" id="save">Сохранить</button></div>
 </form>
</dialog>
<script nonce="${nonce}">(${client.toString()})();</script>
</body></html>`;
};

function client() {
  const $ = id => document.getElementById(id);
  const filters = [...document.querySelectorAll('[data-state]')];
  const presets = [...document.querySelectorAll('[data-days]')];
  const validDays = days => Number.isInteger(days) && days >= 1 && days <= 365;
  const validTime = t => Number.isSafeInteger(t) && t > 0 && t <= 253402300799;
  const duration = days => days + ' ' + (days % 10 === 1 && days % 100 !== 11 ? 'день'
    : [2, 3, 4].includes(days % 10) && ![12, 13, 14].includes(days % 100) ? 'дня' : 'дней');
  const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'medium' });
  const date = t => dateFormat.format(new Date(t * 1000));
  const names = { active: 'Активен', new: 'Свободен', expired: 'Истёк' };
  let records = [], state = 'all', query = '', hash = '', request = 0, editing = null;
  let serverTime = 0, fetchedAt = 0, timers = [], nextChange = Infinity;
  const now = () => serverTime + Math.floor((performance.now() - fetchedAt) / 1000);
  const status = (row, at) => row.end <= at ? 'expired' : row.start == null ? 'new' : 'active';
  const title = row => [row.batchNumber ? '№ ' + row.batchNumber : '', row.hint ? '•••• ' + row.hint : '']
    .filter(Boolean).join(' · ') || 'ID ' + row.id.slice(0, 8);
  function el(tag, value, cls) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (cls) node.className = cls;
    return node;
  }
  async function api(path, data) {
    const options = { headers: { 'X-Kishspin': '1' }, cache: 'no-store', redirect: 'error', credentials: 'same-origin' };
    if (data) {
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(data);
    }
    const res = await fetch('/admin/kishspin/' + path, options).catch(() => null);
    if (!res) throw Error('Нет связи с сервером. Обновите список перед повторной попыткой.');
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || body.error) throw Error(body?.error || 'Не удалось получить ответ. Проверьте вход в админку.');
    return body;
  }
  function countdown(at) {
    for (const [node, end] of timers) {
      const left = Math.max(0, end - at);
      const time = [Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60]
        .map(n => String(n).padStart(2, '0')).join(':');
      node.textContent = (left >= 86400 ? Math.floor(left / 86400) + ' дн. ' : '') + time;
    }
  }
  function render() {
    const at = now(), counts = { all: records.length, new: 0, active: 0, expired: 0 };
    const fragment = document.createDocumentFragment();
    timers = [];
    nextChange = Infinity;
    for (const row of records) {
      const key = status(row, at);
      counts[key]++;
      if (row.end > at) nextChange = Math.min(nextChange, row.end);
      if (state !== 'all' && state !== key) continue;
      if (query && row.id !== hash && ![row.label, row.device, row.model, row.hint, title(row)]
        .some(s => String(s || '').toUpperCase().includes(query))) continue;
      const tr = document.createElement('tr');
      function cell(label, content) {
        const td = document.createElement('td');
        td.dataset.title = label;
        td.append(content);
        tr.append(td);
        return td;
      }
      cell('Статус', el('span', names[key], 'badge ' + key));
      const info = el('div', '');
      info.append(el('b', title(row)), document.createElement('br'));
      const edit = el('button', row.label || '＋ Добавить метку', 'edit');
      if (row.label) edit.append(el('small', 'Изменить метку'));
      edit.onclick = () => {
        editing = row.id;
        $('key').textContent = title(row);
        $('label').value = row.label;
        $('editError').textContent = '';
        $('editor').showModal();
      };
      info.append(edit);
      cell('Ключ', info);
      const phone = el('div', '');
      if (row.model) phone.append(el('b', row.model));
      if (row.android_version) phone.append(el('small', 'Android ' + row.android_version));
      phone.append(el('code', row.device || '—'));
      cell('Модель / ID', phone);
      cell('Выдан', date(row.created));
      cell('Активирован', row.start == null ? '—' : date(row.start));
      const detail = el('div', '');
      detail.append(el('b', duration(row.days)), el('small', row.start == null ? 'Активировать до' : 'Доступ до'), date(row.end));
      if (key !== 'expired') {
        const time = el('strong', '');
        detail.append(document.createElement('br'), time);
        timers.push([time, row.end]);
      }
      cell('Срок', detail);
      fragment.append(tr);
    }
    for (const button of filters) {
      button.setAttribute('aria-pressed', String(state === button.dataset.state));
      button.querySelector('strong').textContent = counts[button.dataset.state];
    }
    const found = fragment.childElementCount;
    $('rows').replaceChildren(fragment);
    $('count').textContent = 'Показано ' + found + ' из ' + records.length + ' · Полный ключ проверяется только в браузере.';
    $('empty').hidden = found > 0;
    $('empty').textContent = records.length ? 'Нет совпадений. Попробуйте сбросить фильтр.' : 'Ключей пока нет.';
    countdown(at);
  }
  async function load() {
    const n = ++request;
    $('reload').disabled = true;
    try {
      const result = await api('data');
      if (n !== request) return;
      if (!Array.isArray(result.codes) || !validTime(result.now)) throw Error('Некорректные данные сервера.');
      const updated = result.codes.map(row => {
        const days = row.days === undefined ? 1 : row.days;
        if (!validDays(days) || !validTime(row.created) || (row.start !== null && !validTime(row.start))) {
          throw Error('Не удалось проверить срок ключа. Обновите список.');
        }
        const end = row.start === null ? row.created + 7 * 86400 : row.start + days * 86400;
        return { ...row, days, end };
      }).sort((a, b) => b.created - a.created);
      serverTime = result.now;
      fetchedAt = performance.now();
      records = updated;
      $('updated').textContent = 'Обновлено ' + date(serverTime) + ' · раз в минуту';
      $('loadError').textContent = '';
      render();
    } catch (e) {
      if (n !== request) return;
      $('loadError').textContent = e.message;
      $('updated').textContent = serverTime ? 'Последние данные от ' + date(serverTime) : 'Нет данных';
    } finally {
      if (n === request) $('reload').disabled = false;
    }
  }
  $('menu').onclick = () => $('menu').setAttribute('aria-expanded', String($('menu').getAttribute('aria-expanded') !== 'true'));
  $('reload').onclick = load;
  filters.forEach(btn => btn.onclick = () => { state = btn.dataset.state; render(); });
  $('reset').onclick = () => {
    state = 'all'; query = hash = $('search').value = $('searchError').textContent = '';
    render();
  };
  $('search').oninput = async () => {
    const value = $('search').value.trim().toUpperCase();
    query = value;
    hash = $('searchError').textContent = '';
    if (/^[A-Z0-9]{10,11}$/.test(value)) {
      try {
        const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
        if (query !== value) return;
        hash = [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, '0')).join('');
      } catch {
        if (query !== value) return;
        $('searchError').textContent = 'Для поиска по полному ключу откройте страницу через HTTPS.';
      }
    }
    render();
  };
  $('cancel').onclick = () => $('editor').close();
  $('editor').oncancel = e => { if ($('save').disabled) e.preventDefault(); };
  $('editForm').onsubmit = async e => {
    e.preventDefault();
    if ($('save').disabled) return;
    $('save').disabled = $('cancel').disabled = true;
    try {
      const label = $('label').value.trim();
      const result = await api('label', { id: editing, label });
      if (!result.ok) throw Error('Не удалось сохранить метку.');
      const row = records.find(item => item.id === editing);
      if (row) row.label = label;
      $('editor').close();
      render();
      load();
    } catch (error) { $('editError').textContent = error.message; }
    finally { $('save').disabled = $('cancel').disabled = false; }
  };
  function updateDays() {
    const days = $('days').valueAsNumber;
    for (const button of presets) button.setAttribute('aria-pressed', String(Number(button.dataset.days) === days));
    $('days').removeAttribute('aria-invalid');
    $('issueError').textContent = '';
  }
  $('days').oninput = updateDays;
  for (const button of presets) button.onclick = () => {
    $('days').value = button.dataset.days;
    updateDays();
  };
  function lockIssue(locked) {
    for (const control of [$('issue'), $('days'), ...presets]) control.disabled = locked;
  }
  $('issue').onclick = async () => {
    if ($('issue').disabled) return;
    const days = $('days').valueAsNumber;
    if (!validDays(days) || !/^[0-9]+$/.test($('days').value)) {
      $('days').setAttribute('aria-invalid', 'true');
      $('issueError').textContent = 'Укажите целое число суток от 1 до 365.';
      $('days').focus();
      return;
    }
    lockIssue(true);
    $('issueError').textContent = '';
    try {
      const result = await api('issue', { days });
      if (typeof result.code !== 'string' || !/^[A-Z2-9]{11}$/.test(result.code) ||
          result.valid_hours !== days * 24 || !validTime(result.redeem_before)) {
        throw Error('Срок или ключ не подтверждён. Проверьте список перед повторной попыткой.');
      }
      $('value').value = result.code;
      $('output').hidden = false;
      $('copy').textContent = 'Скопировать';
      $('issued').textContent = 'Сохраните ключ сейчас. Он показан один раз. Срок доступа — ' +
        duration(days) + '. Активировать до ' + date(result.redeem_before) + '.';
      load();
    } catch (error) {
      $('issueError').textContent = error.message;
      lockIssue(false);
    }
  };
  $('copy').onclick = async () => {
    const value = $('value').value;
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      if ($('value').value === value) $('copy').textContent = 'Скопировано';
    } catch {
      $('value').select();
      $('copy').textContent = 'Скопируйте вручную';
    }
  };
  $('hide').onclick = () => {
    $('value').value = '';
    $('output').hidden = true;
    lockIssue(false);
  };
  window.addEventListener('pagehide', () => { $('hide').click(); $('reset').click(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  setInterval(() => { if (!document.hidden && !$('reload').disabled) load(); }, 60000);
  setInterval(() => {
    if (!serverTime || document.hidden) return;
    const at = now();
    if (at >= nextChange) render(); else countdown(at);
  }, 1000);
  load();
}
