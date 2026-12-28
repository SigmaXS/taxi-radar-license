'use strict';

module.exports = function page(adminNav, nonce = '') {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Кишинёв · Taxi Radar</title>
</head>
<body class="tr-dashboard">
${adminNav('/admin/kishspin')}
${require('./admin_licenses')}
<style>
dialog{width:min(420px,94vw);margin:auto;color:inherit;border:1px solid var(--line);border-radius:16px;padding:20px}
dialog::backdrop{background:#10203585}
#editor input{width:100%;margin-top:6px}
#days{width:90px}
#duration{margin-bottom:0}
#issue{margin-left:auto}
#output{margin-top:14px;background:#effaf4;border-radius:10px;padding:14px;border:1px solid #a4dcc0}
#value{font:bold 21px monospace;letter-spacing:.05em;max-width:264px}
#output p{margin-top:7px}
#search{flex:1 1 250px}
#tools,.space{margin-top:13px}
[role=alert]:not(:empty){margin:10px 0;color:var(--red);font-weight:bold;overflow-wrap:anywhere}
td:nth-child(2),td:nth-child(3){width:20%}
td:nth-child(3) b{display:block}
.tr-dashboard button.edit{text-align:left;font-size:14px;max-width:100%;padding:5px 0;border:0;overflow-wrap:anywhere;background:transparent;color:var(--brand)}
.tr-dashboard .edit small{color:var(--brand);font-weight:normal}
#empty{text-align:center;padding:25px 0 8px}
@media(max-width:900px){
  .tr-dashboard .admin-cards #rows td{display:grid;grid-template-columns:34% minmax(0,1fr);gap:8px;align-items:center}
  #rows td:before{content:attr(data-title);color:var(--muted);font-size:13px}
  #rows td>*{justify-self:start;min-width:0}
  #value{max-width:none;width:100%}
  #search{flex-basis:100%}
}
@media(max-width:720px){#issue{margin-left:0}}
@media(max-width:540px){#issue,#presets{width:100%}.row{gap:8px}}
</style>
<main>
<div class="page-title"><h1>Кишинёв</h1><span>Отдельная активация · время Кишинёва</span></div>
<section class="card">
 <div class="row"><h2>Новый ключ</h2><a class="action-link" href="#devices">К устройствам ↓</a></div>
 <p class="body-note">Ключ нужно ввести за 7 суток. Доступ начнётся с момента активации.</p>
 <div id="duration" class="toolbar">
  <label for="days">Срок в сутках</label>
  <input id="days" type="number" inputmode="numeric" min="1" max="365" step="1" required value="1" aria-describedby="range" autocomplete="off">
  <small id="range">от 1 до 365</small>
  <div id="presets" class="presets" role="group" aria-label="Быстрый выбор срока">
   <button data-days="1" aria-pressed="true">1 день</button>
   <button data-days="7" aria-pressed="false">7 дней</button>
   <button data-days="30" aria-pressed="false">30 дней</button>
  </div>
  <button class="primary" id="issue">Создать ключ</button>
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
 <details><summary>Что видно после активации</summary><p>Показаны первые 12 символов ID. Модель и версия Android появятся, если телефон их передал. Нажмите на метку, чтобы изменить её.</p></details>
</section>
<section class="card" id="devices">
 <div class="row"><h2>Ключи и устройства</h2><small id="updated">Загрузка…</small></div>
 <div id="tools" class="row">
  <input type="search" id="search" autocomplete="off" spellcheck="false" aria-label="Поиск по ключу, метке, модели или ID" placeholder="Ключ, метка, модель или ID">
  <button id="reset">Сбросить</button><button id="reload" class="blue">Обновить</button>
 </div>
 <p class="search-note" id="count" aria-live="polite"></p>
 <p role="alert" id="loadError"></p><p role="alert" id="searchError"></p>
 <table class="admin-cards">
  <thead><tr><th scope="col">Статус</th><th scope="col">Ключ и метка</th><th scope="col">Устройство</th><th scope="col">Выдан</th><th scope="col">Активирован</th><th scope="col">Срок и остаток</th></tr></thead>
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
  const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Europe/Chisinau' });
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
