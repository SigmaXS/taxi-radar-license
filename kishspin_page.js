'use strict';

const { icon } = require('./admin_nav');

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
#output{margin-top:14px;background:#effaf4;border-radius:10px;padding:14px;border:1px solid #a4dcc0}
#value{font:bold 20px monospace;letter-spacing:.05em;max-width:264px}
#output p,.space{margin-top:10px}
#duration{margin-top:12px}
#empty{text-align:center;padding:16px}
#count{white-space:nowrap}
#reset{margin-top:8px}
#updated{margin-top:12px}
#editor .space,#editor .row,.tr-dashboard dialog p{margin-top:12px}
.tr-dashboard .stats{grid-template-columns:repeat(auto-fit,minmax(145px,1fr))}
.tr-dashboard dialog{max-height:90dvh;overscroll-behavior:contain}
.tr-dashboard dialog code{display:block;padding:10px 12px;background:var(--soft);border-radius:9px;margin-top:6px}
.tr-dashboard dialog .row{margin-top:16px}
.tr-dashboard dialog .row button{flex:auto}
.tr-dashboard .manage-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.tr-dashboard .manage-row button{padding-inline:11px}
.tr-dashboard .manage-row .danger{margin-left:auto}
.tr-dashboard .manage-row .edit{margin:0}
.tr-dashboard :is(.manage-row,dialog) button.blue{background:var(--blue);color:#fff;border-color:var(--blue)}
.tr-dashboard :is(.manage-row,dialog) button.blue:hover{background:#123c72;color:#fff}
.tr-dashboard :is(.manage-row,dialog) button.danger{color:#a22036}
.tr-dashboard :is(.manage-row,dialog) button:disabled{opacity:.55}
#term label{display:block;margin:14px 0 7px;font-size:14px;font-weight:600}
#term .presets{flex-wrap:nowrap}
#term .presets button{flex:1;padding-inline:6px}
#term input{width:88px}
.tr-dashboard #preview{padding:13px;border:1px solid #d2dfeb;border-radius:10px;background:#f1f6fb;color:#173e6a;line-height:1.5}
.tr-dashboard #changing{font-size:15px;font-weight:600;color:var(--ink);overflow-wrap:anywhere}
.tr-dashboard dialog p[role=alert]:empty{display:none}
.tr-dashboard .badge.blocked{color:#a22036;background:#fce7ea}
#notice{margin:12px var(--side)}
#notice:empty{display:none}
@media(max-width:520px){
  #value{width:100%;max-width:none}
  #range{font-size:12px}
  #output .row button{flex:auto}
  .tr-dashboard .stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .tr-dashboard .manage-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .tr-dashboard .manage-row button{font-size:13px;padding-inline:5px}
  .tr-dashboard .manage-row .danger{margin-left:0}
  .tr-dashboard .manage-row button:last-child:nth-child(odd){grid-column:1/-1}
  .tr-dashboard dialog{padding:16px}
}
</style>
<template id="chevron">${icon('arrow')}</template>
<template id="pen">${icon('edit')}</template>
<main>
<header class="page-title"><h1>Кишинёв</h1>
 <details class="new-key" id="keys"><summary>${icon('plus')}<span class="add-caption">Новый ключ</span><span class="close-caption">Свернуть</span></summary>
 <div class="issue-form">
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
 </div></details>
</header>
<section class="panel" id="devices">
 <div class="row panel-title"><h2>Ключи</h2><small class="count" id="count" aria-live="polite"></small></div>
 <div class="search-wrap">
  <div class="searchbar">
   <input type="search" id="search" autocomplete="off" spellcheck="false" aria-label="Поиск по ключу, метке, модели или ID" placeholder="Ключ, метка или ID">
   <button type="button" id="reload" class="icon-btn" aria-label="Обновить" title="Обновить">${icon('refresh')}</button>
  </div>
  <details class="filter-wrap" id="filters">
   <summary class="filter-icon" title="Фильтры" aria-label="Фильтры">${icon('filter')}</summary>
   <div class="stats" role="group" aria-label="Фильтр по статусу">
     <button data-state="all" aria-pressed="true">Все ключи <strong>—</strong></button>
     <button data-state="new" aria-pressed="false">Свободные <strong>—</strong></button>
     <button data-state="active" aria-pressed="false">Активные <strong>—</strong></button>
     <button data-state="expired" aria-pressed="false">Истекли <strong>—</strong></button>
     <button data-state="blocked" aria-pressed="false">Заблокированы <strong>—</strong></button>
   </div>
   <button id="reset">Сбросить фильтр и поиск</button>
  </details>
 </div>
 <p role="alert" id="loadError"></p><p role="alert" id="searchError"></p>
 <p class="notice" role="status" id="notice"></p>
 <div class="legend" aria-hidden="true"><span>Метка · ключ</span><span>Статус</span><span>Срок до</span><span class="other-date">Выдан</span></div>
 <div id="rows" class="record-list"></div>
 <p id="empty" hidden></p>
 <p class="footer-note" id="updated" role="status">Загрузка…</p>
</section>
<div class="panel">
 <details class="fold"><summary>${icon('clock')}Сроки и привязка${icon('arrow')}</summary>
  <div class="inside"><p>Время Кишинёва. Для свободного ключа показан срок активации, для активного — срок доступа.</p>
  <p>Откройте строку, чтобы изменить срок, заблокировать ключ или скопировать ID. Блокировка действует только на этот ключ и не замораживает срок.</p>
  <p>Изменения вступят в силу при следующей проверке на телефоне. После разблокировки или продления истёкшего ключа может потребоваться проверка вручную.</p>
  <p>Поиск по полному ключу выполняется в браузере. Для поиска телефона достаточно первых 12 символов его ID.</p></div>
 </details>
</div>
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
<dialog id="change" aria-labelledby="changeTitle">
 <form id="changeForm">
  <h2 id="changeTitle">Изменить срок</h2>
  <p id="changing"></p>
  <div id="term">
   <label for="delta">Количество суток</label>
   <div class="presets">
    <input id="delta" type="number" min="1" max="365" step="1" value="1" inputmode="numeric" autocomplete="off" required>
    <button type="button" data-term="1">1</button>
    <button type="button" data-term="7">7</button>
    <button type="button" data-term="30">30</button>
   </div>
  </div>
  <p id="preview" aria-live="polite"></p>
  <p id="changeNote"></p>
  <p id="changeError" role="alert"></p>
  <div class="row"><button type="button" id="discard">Отмена</button><button id="apply" class="blue">Подтвердить</button></div>
 </form>
</dialog>
<dialog id="details" aria-labelledby="detailsTitle">
 <h2 id="detailsTitle">Идентификаторы</h2>
 <p id="identity"></p>
 <p>ID ключа</p><code id="keyId"></code>
 <div id="deviceArea">
  <p>ID телефона · SHA-256</p><code id="deviceId"></code>
  <p>Для привязки хранится хеш Android ID. По нему можно найти другие ключи этого телефона.</p>
 </div>
 <p role="alert" id="idError"></p>
 <div class="row"><button type="button" id="finish">Закрыть</button><button type="button" id="copyId" class="blue">Скопировать ID</button></div>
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
  const names = { active: 'Активен', new: 'Свободен', expired: 'Истёк', blocked: 'Блок' };
  let records = [], state = 'all', query = '', hash = '', request = 0, editing = null;
  let serverTime = 0, fetchedAt = 0, nextChange = Infinity;
  const timers = new Map();
  const day = new Intl.DateTimeFormat('ru-RU', {day:'2-digit',month:'2-digit',timeZone:'Europe/Chisinau'});
  const now = () => serverTime + Math.floor((performance.now() - fetchedAt) / 1000);
  const status = (row, at) => row.blocked ? 'blocked' : row.end <= at ? 'expired' : row.start == null ? 'new' : 'active';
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
  function fillRecord(record, row, key) {
    const body = el('div', '', 'record-body');
    const fields = el('dl', '', 'record-fields');
    function field(label, value) {
      const group = document.createElement('div');
      const detail = document.createElement('dd');
      detail.append(value);
      group.append(el('dt', label), detail);
      fields.append(group);
      return detail;
    }
    const ident = field('Ключ и метка', el('b', title(row)));
    if (row.label) ident.append(el('small', row.label));
    const phone = field('Устройство', [row.model, row.android_version && 'Android ' + row.android_version].filter(Boolean).join(' · ') || '—');
    if (row.device) phone.append(el('code', row.device));
    const till = field(row.start == null ? 'Активировать до' : 'Доступ до', date(row.end));
    if (row.end > now()) {
      const time = el('strong', '');
      till.append(document.createElement('br'), time);
      timers.set(time, row.end);
      record.timer = time;
      countdown(now());
    }
    field('Выдан', date(row.created));
    field('Активирован', row.start == null ? '—' : date(row.start));
    field('Срок доступа', duration(row.days));
    if (row.period_start && row.period_start !== row.start) field('Начало периода', date(row.period_start));
    const edit = el('button', row.label ? 'Изменить метку' : 'Добавить метку', 'edit body-note');
    edit.prepend($('pen').content.cloneNode(true));
    edit.onclick = () => {
      editing = row.id;
      $('key').textContent = title(row);
      $('label').value = row.label || '';
      $('editError').textContent = '';
      $('editor').showModal();
    };
    const actions = el('div', '', 'manage-row');
    const action = (label, cls, click) => {
      const button = el('button', label, cls);
      button.type = 'button';
      button.onclick = click;
      actions.append(button);
    };
    const stale = row.start === null && row.end <= now();
    if (row.version !== undefined && !stale) {
      action('Добавить дни', 'blue', () => manage(row, 'add'));
      if (row.start ? row.end > now() + 86400 : row.days > 1) action('Убрать дни', '', () => manage(row, 'remove'));
    }
    action('Показать ID', '', () => showIds(row));
    actions.append(edit);
    if (row.version !== undefined) {
      if (row.blocked) action('Разблокировать', 'blue', () => manage(row, 'unblock'));
      else if (!stale) action('Заблокировать', 'danger', () => manage(row, 'block'));
    }
    body.append(fields, actions);
    if (row.version === undefined) body.append(el('p', 'Управление сроком станет доступно после обновления сервера активации.', 'body-note'));
    else if (stale) body.append(el('p', 'Срок первого ввода истёк. Создайте новый ключ.', 'body-note'));
    else if (row.blocked) body.append(el('p', 'Ключ заблокирован. Продление не снимает блокировку.', 'body-note'));
    record.append(body);
  }
  function render() {
    const at = now(), counts = { all: records.length, new: 0, active: 0, expired: 0, blocked: 0 };
    const fragment = document.createDocumentFragment();
    // Keep the selected item and keyboard position during automatic refresh.
    const open = new Set([...$('rows').querySelectorAll('details[open]')].map(item => item.keyId));
    const focused = document.activeElement;
    const focusedId = focused?.closest('#rows details')?.keyId;
    let restoreFocus;
    timers.clear();
    nextChange = Infinity;
    const today = date(at).slice(0, 8);
    for (const row of records) {
      const key = status(row, at);
      counts[key]++;
      if (row.end > at) nextChange = Math.min(nextChange, row.end);
      if (state !== 'all' && state !== key) continue;
      const digest = /^[A-F0-9]{64}$/.test(query);
      if (query && row.id !== hash && !(digest && row.device && query.startsWith(row.device.toUpperCase())) &&
        ![row.label, row.device, row.model, row.hint, title(row), row.id]
        .some(s => String(s || '').toUpperCase().includes(query))) continue;
      const record = el('details', '', 'record');
      record.keyId = row.id;
      const summary = el('summary', '', 'line');
      const model = (row.model || '').replace(/^(Xiaomi|Samsung|Google|Apple)\s+/i, '');
      const label = row.label || model || (row.batchNumber ? '№ ' + row.batchNumber : 'Ключ');
      const suffix = row.hint || String(row.id).slice(0, 4);
      const identity = el('span', '', 'identity');
      identity.append(el('span', label, 'name'), el('span', '· ' + suffix, 'suffix'));
      const full = date(row.end);
      const short = full.slice(0, 8) === today ? full.slice(-8, -3) : day.format(new Date(row.end * 1000));
      const end = el('span', '', 'end-date');
      end.title = (row.start == null ? 'Активировать до ' : 'Доступ до ') + full;
      end.append(el('span', full, 'date-long'), el('span', short, 'date-short'));
      summary.setAttribute('aria-label', [label, title(row), names[key], end.title].join(', '));
      summary.append(identity, el('span', names[key], 'badge ' + key), end, el('span', date(row.created), 'other-date'), $('chevron').content.cloneNode(true));
      record.append(summary);
      record.ontoggle = () => {
        if (!record.isConnected) return;
        if (record.open) {
          if (record.childElementCount === 1) fillRecord(record, row, key);
          else if (record.timer) { timers.set(record.timer, row.end); countdown(now()); }
        } else if (record.timer) timers.delete(record.timer);
      };
      if (open.has(row.id)) {
        record.open = true;
        fillRecord(record, row, key);
      }
      if (row.id === focusedId) restoreFocus = focused.matches('.edit') ? record.querySelector('.edit') : summary;
      fragment.append(record);
    }
    for (const button of filters) {
      button.setAttribute('aria-pressed', String(state === button.dataset.state));
      button.querySelector('strong').textContent = counts[button.dataset.state];
    }
    const found = fragment.childElementCount;
    $('rows').replaceChildren(fragment);
    if (restoreFocus) restoreFocus.focus({preventScroll:true});
    else if (focusedId) $('search').focus({preventScroll:true});
    $('count').textContent = (state === 'all' ? 'Показано' : names[state]) + ' ' + found + ' из ' + records.length;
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
        const end = row.start === null ? row.created + 7 * 86400 : (row.period_start ?? row.start) + days * 86400;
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
  const identity = row => [row.label || row.model, title(row), row.device].filter(Boolean).join(' · ');
  let showing;
  async function showIds(row) {
    showing = row;
    $('identity').textContent = identity(row);
    $('keyId').textContent = row.id;
    $('deviceArea').hidden = !row.device;
    $('deviceId').textContent = '';
    $('idError').textContent = '';
    $('copyId').textContent = row.device ? 'Скопировать ID телефона' : 'Скопировать ID ключа';
    $('copyId').disabled = Boolean(row.device);
    $('details').showModal();
    if (!row.device) return;
    try {
      const data = await api('device', { id: row.id });
      if (showing !== row) return;
      if (data.id !== row.id || !/^[0-9a-f]{64}$/.test(data.device) || !data.device.startsWith(row.device)) {
        throw Error('Проверьте привязку. Обновите список.');
      }
      $('deviceId').textContent = data.device;
      $('copyId').disabled = false;
    } catch (e) { if (showing === row) $('idError').textContent = e.message; }
  }
  $('copyId').onclick = async () => {
    const row = showing;
    if (!row || $('copyId').disabled) return;
    const target = row.device ? $('deviceId') : $('keyId');
    try {
      await navigator.clipboard.writeText(target.textContent);
      if (row === showing) $('copyId').textContent = 'Скопировано';
    } catch {
      if (row !== showing) return;
      window.getSelection()?.selectAllChildren(target);
      $('idError').textContent = 'Скопируйте выделенный ID вручную.';
    }
  };
  $('finish').onclick = () => $('details').close();
  $('details').onclose = () => { showing = null; $('deviceId').textContent = $('keyId').textContent = ''; };
  const terms = [...document.querySelectorAll('[data-term]')];
  let selected = null, saving = false;
  const actions = { add: 'Добавить дни', remove: 'Убрать дни', block: 'Заблокировать', unblock: 'Разблокировать' };
  function manage(row, mode) {
    if (saving) return;
    selected = { row, mode };
    const controls = mode === 'add' || mode === 'remove';
    $('term').hidden = !controls;
    $('delta').disabled = !controls;
    $('delta').value = '1';
    $('changeTitle').textContent = actions[mode] + (controls ? '' : ' ключ?');
    $('changing').textContent = identity(row);
    $('changeError').textContent = $('notice').textContent = '';
    $('apply').className = mode === 'remove' || mode === 'block' ? 'danger' : 'blue';
    $('apply').textContent = actions[mode];
    preview();
    $('change').showModal();
  }
  function preview() {
    if (!selected || saving) return false;
    const { row, mode } = selected;
    const at = now();
    const amount = $('delta').valueAsNumber;
    const controls = mode === 'add' || mode === 'remove';
    let error = '', text = '', note = 'Доступ обновится при следующей проверке в приложении.';
    for (const button of terms) button.setAttribute('aria-pressed', String(Number(button.dataset.term) === amount));
    if (!records.some(r => r.id === row.id && r.version === row.version)) {
      error = 'Данные изменились. Откройте ключ заново.';
    } else if (!controls) {
      text = mode === 'block' ? 'Этот ключ перестанет давать доступ. Срок продолжит идти.'
        : row.end <= at ? 'Блокировка снимется. Срок уже истёк.'
        : row.start ? 'Доступ восстановится до ' + date(row.end) + '.' : 'Ввести ключ можно до ' + date(row.end) + '.';
    } else if (!validDays(amount) || !/^[0-9]+$/.test($('delta').value)) {
      error = 'Укажите целое число от 1 до 365.';
    } else {
      const delta = mode === 'remove' ? -amount : amount;
      const next = Math.max(row.end, at) + delta * 86400;
      if (!row.start) {
        if (row.end <= at) error = 'Срок активации уже прошёл.';
        else if (!validDays(row.days + delta)) error = 'Срок после активации должен быть от 1 до 365 суток.';
        else text = 'После активации будет ' + duration(row.days + delta) + ' вместо ' + row.days + '.';
        note = 'Срок первого ввода прежний, до ' + date(row.end) + '.';
      } else if (next <= at) error = 'Доступ должен оставаться активным. Для отключения заблокируйте ключ.';
      else if (next > at + 365 * 86400) error = 'Можно оставить до 365 суток доступа с текущего момента.';
      else if (row.end <= at) text = 'Срок истёк. Добавим ' + duration(amount) + ' с момента подтверждения.';
      else text = 'Было до ' + date(row.end) + '. Станет до ' + date(next) + '.';
      if (row.blocked) note = 'Срок изменится, ключ останется заблокированным.';
    }
    $('preview').textContent = text || 'Изменения пока не применены.';
    $('changeNote').textContent = note;
    $('changeError').textContent = error;
    $('apply').disabled = Boolean(error);
    return !error;
  }
  $('delta').oninput = preview;
  for (const button of terms) button.onclick = () => { $('delta').value = button.dataset.term; preview(); };
  $('discard').onclick = () => $('change').close();
  $('change').oncancel = e => { if (saving) e.preventDefault(); };
  $('changeForm').onsubmit = async e => {
    e.preventDefault();
    if (!selected || !preview()) return;
    const { row, mode } = selected;
    const delta = (mode === 'add' ? 1 : mode === 'remove' ? -1 : 0) * $('delta').valueAsNumber;
    saving = true;
    for (const button of [$('apply'), $('discard'), $('delta'), ...terms]) button.disabled = true;
    try {
      const result = await api('change', { id: row.id, version: row.version, action: delta ? 'days' : mode, delta });
      if (result.id !== row.id || result.version !== row.version + 2 || result.ok !== true) {
        throw Error('Обновите список и проверьте срок.');
      }
      $('notice').textContent = title(row) + ' · ' + (delta ? 'Срок изменён на ' + (delta > 0 ? '+' : '−') + duration(Math.abs(delta))
        : mode === 'block' ? 'Ключ заблокирован' : 'Блокировка снята');
      $('change').close();
      await load();
    } catch (error) {
      $('changeError').textContent = error.message;
      // Require a fresh selection after a timeout. The server also rejects a duplicate revision.
      await load();
    } finally {
      selected = null;
      saving = false;
      $('discard').disabled = false;
      for (const button of terms) button.disabled = false;
    }
  };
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
      $('keys').open = true;
      $('output').hidden = false;
      $('copy').textContent = 'Скопировать';
      $('issued').textContent = 'Сохраните ключ сейчас. Он показан один раз. Срок доступа — ' +
        duration(days) + '. Активировать до ' + date(result.redeem_before) + '.';
      load();
    } catch (error) {
      $('keys').open = true;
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
  $('keys').ontoggle = () => {
    if (!$('keys').open && !$('output').hidden) $('hide').click();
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
