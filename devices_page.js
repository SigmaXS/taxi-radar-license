'use strict';

const {adminNav, icon} = require('./admin_nav');
const style = require('./admin_licenses');

module.exports = function devicesPage({devicesQuery, keysQuery, trialsQuery, referralsQuery, query, latest, escapeHtml}) {
  const esc = escapeHtml;
  const refByDevice = new Map(referralsQuery.rows.map(r => [r.device_id, r]));
  const ownerOfCode = new Map(referralsQuery.rows.map(r => [r.code, r.device_id]));
  const devById = new Map(devicesQuery.rows.map(d => [d.device_id, d]));
  const invitedByCode = new Map();
  let referredDevices = 0;
  for (const r of referralsQuery.rows) {
    if (!r.referred_by) continue;
    referredDevices++;
    const s = invitedByCode.get(r.referred_by) || { invited: 0, paid: 0, list: [] };
    s.invited++;
    if (r.purchase_rewarded) s.paid++;
    s.list.push(r);
    invitedByCode.set(r.referred_by, s);
  }
  // Кто это: модель телефона и начало ID (полный ID — в подсказке).
  const whoHtml = id => {
    const d = devById.get(id);
    return `<code title="${escapeHtml(id)}">${escapeHtml(String(id).slice(0, 8))}…</code>${d && d.device_info ? ' ' + escapeHtml(phoneOf(d.device_info)) : ''}`;
  };
  // Что с бонусом за этого друга.
  const bonusOf = r => r.purchase_rewarded ? 'купил ключ — бонус окончательный'
    : r.revoked ? 'бонус снят — не пользовался'
    : r.kept ? 'пользуется, +2 дн. остались'
    : r.rewarded ? `+2 дн. на проверке до ${escapeHtml(shortDate(new Date(new Date(r.rewarded_at).getTime() + 7 * 86400e3)))}`
    : 'ввёл код';

  const now = Date.now();
  const phoneOf = info => (info || '').replace(/\s*·\s*v[\d.]+(?:-[\w.-]+)?\s*$/, '').trim();
  const versionOf = info => (String(info || '').match(/(?:^|·)\s*v(\d+\.\d+(?:\.\d+)*(?:-[\w.-]+)?)/i) || [])[1] || '';
  const byVersion = (a,b) => a.split('-')[0].localeCompare(b.split('-')[0], 'en', {numeric:true});
  const fmt = new Intl.DateTimeFormat('ru-RU', {dateStyle:'short', timeStyle:'short', timeZone:'Europe/Chisinau'});
  const shortDate = v => v && Number.isFinite(+new Date(v)) ? fmt.format(new Date(v)) : '—';
  const daysLeftOf = d => (new Date(d.expires).getTime() - now) / 86400e3;
  const timeLeft = d => {
    const minutes = Math.ceil(daysLeftOf(d) * 1440);
    if (!(minutes > 0)) return 'Срок истёк';
    if (minutes < 60) return 'Осталось ' + minutes + ' мин';
    const hours = Math.floor(minutes / 60);
    return 'Осталось ' + (hours >= 24 ? Math.floor(hours / 24) + ' дн. ' + hours % 24 + ' ч' : hours + ' ч ' + minutes % 60 + ' мин');
  };
  const status = d => d.status === 'banned' ? 'banned' : d.status === 'disabled' ? 'disabled' :
    !(daysLeftOf(d) > 0) ? 'expired' : d.last_seen && now - new Date(d.last_seen).getTime() <= 5 * 60e3 ? 'online' : 'offline';
  const labels = {online:'Онлайн', offline:'Офлайн', banned:'В бане', disabled:'Отключён', expired:'Истёк'};
  const isActive = d => ['online','offline'].includes(status(d));
  const isPaid = d => isActive(d) && daysLeftOf(d) > 7;
  const countries = new Map(), versions = new Map(), legacy = new Map();
  const counts = {all:devicesQuery.rows.length,active:0,online:0,expired:0,banned:0,disabled:0,offline:0};
  const latestNumber = versionOf('v' + String(latest.name || '').replace(/^v/,''));
  const outdated = d => !!(latestNumber && versionOf(d.device_info) && byVersion(versionOf(d.device_info),latestNumber) < 0);
  let oldCount = 0;
  for (const d of devicesQuery.rows) {
    counts[status(d)]++;
    const c = d.country || '?';
    if (!countries.has(c)) countries.set(c, {active:0, online:0, ya:0});
    const v = versionOf(d.device_info);
    if (isActive(d)) {
      counts.active++;
      const n = countries.get(c);
      n.active++;
      if (status(d) === 'online') n.online++;
      if (d.ya_ok > 0) n.ya++;
      versions.set(v || '—', (versions.get(v || '—') || 0) + 1);
      if (outdated(d)) oldCount++;
    }
    if (d.device_info && status(d) !== 'banned' && (!v || byVersion(v,'1.9') < 0)) {
      const model = phoneOf(d.device_info);
      if (!legacy.has(model)) legacy.set(model, []);
      legacy.get(model).push(d);
    }
  }

  const q = String(query.q || '').slice(0,150).trim();
  const sought = q.toLowerCase();
  const country = String(query.country || '').toUpperCase().replace(/[^A-Z?]/g,'').slice(0,2);
  const filter = Object.hasOwn(counts,query.state) ? String(query.state) : 'all';
  const shown = devicesQuery.rows.filter(d => {
    if (country && (d.country || '?') !== country) return false;
    if (filter === 'active' ? !isActive(d) : filter !== 'all' && status(d) !== filter) return false;
    if (!sought) return true;
    const r = refByDevice.get(d.device_id);
    return [d.device_id,d.key_code,d.device_info,d.type,r?.code,r?.referred_by].some(x => String(x || '').toLowerCase().includes(sought));
  }).sort((a,b) => isPaid(b) - isPaid(a) || new Date(b.last_seen || 0) - new Date(a.last_seen || 0));
  const limit = 40;
  const pages = Math.max(1, Math.ceil(shown.length/limit));
  const page = Math.max(1, Math.min(pages, parseInt(query.page,10) || 1));
  const pageRows = shown.slice((page-1)*limit,page*limit);
  const compactDate = new Intl.DateTimeFormat('ru-RU', {day:'2-digit', month:'2-digit', timeZone:'Europe/Chisinau'});
  const today = shortDate(now).slice(0, 8);
  function endDate(value) {
    const full = shortDate(value);
    const short = full === '—' ? full : full.slice(0,8) === today ? full.slice(-5) : compactDate.format(new Date(value));
    return `<span class="end-date" title="${full}"><span class="date-long">${full}</span><span class="date-short" aria-label="${full}">${short}</span></span>`;
  }
  const copy = label => `<button type="button" data-copy aria-label="Скопировать ${label}">${icon('copy')}Копировать</button>`;
  const identify = (label, id) => `<span class="identity"><span class="name">${esc(label)}</span><span class="suffix">· ${esc(String(id || '').slice(-4))}</span></span>`;

  function referrals(dev) {
      const ref = refByDevice.get(dev.device_id);
      const refParts = [];
      if (ref) {
        const s = invitedByCode.get(ref.code) || { invited: 0, paid: 0, list: [] };
        refParts.push(`реф. код <b>${escapeHtml(ref.code)}</b> · пригласил ${s.invited} (купили ${s.paid})`);
        if (ref.referred_by) {
          const from = ownerOfCode.get(ref.referred_by);
          refParts.push(`пришёл по коду ${escapeHtml(ref.referred_by)}${from ? ' от ' + whoHtml(from) : ''} · ${bonusOf(ref)}`);
        }
        for (const f of s.list) refParts.push(`→ пригласил ${whoHtml(f.device_id)}: ${bonusOf(f)}`);
      }
    return refParts.length ? `<details class="inline-disclosure"><summary>${icon('arrow')}Приглашения</summary>${refParts.join('<br>')}</details>` : '';
  }

  function deviceRow(dev) {
    const state = status(dev);
    const hidden = `<input type="hidden" name="device_id" value="${esc(dev.device_id)}">`;
    const v = versionOf(dev.device_info);
    const ya = dev.ya_accounts == null ? '' : dev.ya_ok > 0 ? 'Яндекс ' + dev.ya_ok + ' из ' + dev.ya_accounts :
      'Нет входа в Яндекс' + (dev.ya_err ? ' · ' + dev.ya_err : '');
    const model = phoneOf(dev.device_info).split(/\s*·\s*/)[0] || 'Телефон';
    const shortModel = model.replace(/^(Xiaomi|Samsung|Google|Apple)\s+/i, '');
    return `<details class="record">
      <summary class="line">
        ${identify(shortModel,dev.device_id)}
        <span class="badge ${state}">${labels[state]}</span>
        ${endDate(dev.expires)}
        <span class="other-date">${shortDate(dev.last_seen)}</span>${icon('arrow')}
      </summary>
      <div class="record-body">
        <dl class="record-fields">
          <div><dt>Телефон и ID</dt><dd><b>${esc(phoneOf(dev.device_info) || 'Модель не передана')}</b>
           <code>${esc(dev.device_id)}</code></dd></div>
          <div><dt>Подписка до</dt><dd>${shortDate(dev.expires)}<small>${isActive(dev) ? timeLeft(dev) : labels[state]}</small></dd></div>
          <div><dt>Ключ и тип</dt><dd><code>${esc(dev.key_code || '—')}</code>${esc(dev.type || '')}</dd></div>
          <div><dt>Проверка лицензии</dt><dd>${shortDate(dev.last_seen)}</dd></div>
          <div><dt>Версия</dt><dd>${v ? 'v' + esc(v) + (outdated(dev) ? ' · можно обновить' : '') : '—'}</dd></div>
          <div><dt>Страна и Яндекс</dt><dd>${esc([dev.country,ya,dev.ya_region && 'Сайт .' + dev.ya_region].filter(Boolean).join(' · ') || '—')}</dd></div>
        </dl>
        ${referrals(dev)}
        <div class="device-actions">
        <form method="post" action="/admin/action">${hidden}
          <label>Дней <input name="days" type="number" inputmode="numeric" min="1" max="3650" required></label>
          <button name="action" value="add_days">Добавить</button>
          <button name="action" value="sub_days" data-confirm="Уменьшить срок подписки?">Убрать</button>
        </form>
        <form method="post" action="/admin/action">${hidden}
          ${isActive(dev) ? '<button name="action" value="disable" data-confirm="Остановить подписку? Устройство сможет активировать новый ключ.">Отключить</button>' : ''}
          ${state === 'banned' ? '<button name="action" value="unban" data-confirm="Разблокировать телефон? Если срок истёк, добавятся сутки.">Снять бан</button>' : '<button name="action" value="ban" data-confirm="Заблокировать этот телефон?">В бан</button>'}
          <button name="action" value="unlink" class="danger" data-confirm="Удалить устройство из базы вместе с текущей подпиской?">Удалить</button>
        </form>
        </div>
      </div>
    </details>`;
  }

  const transferPairs = [];
  for (const target of devicesQuery.rows) {
    const v = versionOf(target.device_info);
    if (!v || byVersion(v,'1.9') < 0 || status(target) === 'banned') continue;
    for (const from of legacy.get(phoneOf(target.device_info)) || []) {
      if (+new Date(from.expires) > +new Date(target.expires)) transferPairs.push([from,target]);
    }
  }
  const submitTransfer = '<button data-confirm="Перенести подписку, приглашения и данные чата? Старая запись будет удалена.">Перенести</button>';
  const transfer = `<details class="fold"><summary>${icon('transfer')}Перенос подписки${icon('arrow')}</summary><div class="inside">
    <p>Сначала сверьте оба ID. Совпадение модели само по себе не подтверждает владельца. При переносе сохраняется более длинный срок, ник в чате и приглашения. Старая запись удаляется.</p>
    ${transferPairs.map(([from,to])=>`<form method="post" action="/admin/transfer" class="toolbar">
      <input type="hidden" name="from" value="${esc(from.device_id)}"><input type="hidden" name="to" value="${esc(to.device_id)}">
      <div><b>${esc(phoneOf(to.device_info))}</b><br><code>${esc(from.device_id)}</code> · до ${shortDate(from.expires)} → <code>${esc(to.device_id)}</code> · до ${shortDate(to.expires)}</div>${submitTransfer}</form>`).join('')}
    <form class="toolbar" method="post" action="/admin/transfer"><label for="old">Старый ID</label><input id="old" name="from" required>
    <label for="new">Новый ID</label><input id="new" name="to" required>${submitTransfer}</form>
  </div></details>`;
  const free = keysQuery.rows.map((k,index) => `<details class="record key-entry" ${query.issued && !index ? 'open' : ''}>
    <summary class="line">
      ${identify('Ключ',k.key_code)}
      <span class="badge">Свободен</span>
      <span class="end-date">${esc(k.type || '—')}</span>
      <span class="other-date">${shortDate(k.created)}</span>${icon('arrow')}
    </summary>
    <div class="record-body">
     <code>${esc(k.key_code)}</code><small>${esc(k.type)} · выдан ${shortDate(k.created)}</small>
     <div class="bar-actions">${copy('ключ')}
       <form method="post" action="/admin/delete-key">
         <input type="hidden" name="key_code" value="${esc(k.key_code)}">
         <button class="danger" data-confirm="Удалить этот свободный ключ? Он перестанет действовать.">Удалить</button>
       </form>
     </div>
    </div>
  </details>`).join('');
  const options = (items, value) => items.map(([key,label])=>`<option value="${esc(key)}"${value === key ? ' selected' : ''}>${esc(label)}</option>`).join('');
  const countryRows = [...countries.entries()].sort((a,b)=> b[1].active-a[1].active);
  const countryName = c => c === '?' ? 'Страна неизвестна' : c;
  const stat = (label, n, cls='') => `<div class="metric ${cls}">${label}<strong>${esc(n)}</strong></div>`;
  return `<!doctype html>
  <html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Устройства · Taxi Radar</title></head><body class="tr-dashboard">
  ${adminNav('/admin/view-devices')}${style}
  <main>
  <header class="page-title"><h1>Taxi Radar</h1>
    <details class="new-key" id="keys"><summary>${icon('plus')}<span class="add-caption">Новый ключ</span><span class="close-caption">Свернуть</span></summary>
    <div class="issue-form">
    <form class="toolbar" method="post" action="/admin/generate">
      <label for="days">Срок в сутках</label>
      <input id="days" name="days" type="number" inputmode="numeric" min="1" max="3650" required value="30">
      <div class="presets" role="group" aria-label="Быстрый выбор срока">
       ${[1,7,30].map(n=>`<button type="button" data-days="${n}" aria-pressed="${n === 30}">${n} ${n === 1 ? 'день' : 'дней'}</button>`).join('')}
      </div>
      <button class="primary" name="type" value="days">Создать ключ</button>
    </form>
    <details class="inline-disclosure"><summary>${icon('arrow')}Тест на одну минуту</summary>
      <form method="post" action="/admin/generate"><button name="type" value="sub_1m">Создать тестовый ключ</button></form>
    </details>
    </div></details>
  </header>
  ${query.msg ? '<div role="status" class="notice">' + esc(query.msg) + '</div>' : ''}
  <section class="panel" aria-label="Ключи и статистика">
    <details class="fold" id="unused" ${query.issued ? 'open' : ''}><summary>${icon('key')}Свободные ключи <span class="counter">${keysQuery.rows.length}</span>${icon('arrow')}</summary>
      <div class="key-list">${free ? `<div class="legend" aria-hidden="true"><span>Ключ</span><span>Статус</span><span>Срок</span><span class="other-date">Выдан</span></div>` + free : '<p class="footer-note">Свободных ключей пока нет.</p>'}</div>
    </details>
    <details class="fold"><summary>${icon('stats')}Статистика <span class="counter">${counts.online} онлайн</span>${icon('arrow')}</summary>
      <div class="inside">
    <div class="stats">${stat('Устройств',counts.all)}${stat('Активных',counts.active,'ok')}${stat('Онлайн',counts.online)}${stat('Истекли',counts.expired)}</div>

       <p>Отключено ${counts.disabled} · В бане ${counts.banned} · Пробных доступов ${esc(trialsQuery.rows[0].count)} · По приглашению ${referredDevices}</p>
       <p class="body-note">Последняя версия ${esc(latest.name)}. Обновление доступно для ${oldCount} активных устройств. ${oldCount ? '<a href="/admin/messages">Сообщения водителям</a>' : ''}</p>
       <p>${[...versions].sort((a,b)=>byVersion(b[0],a[0])).map(([v,n])=>esc(v)+' × '+n).join(' · ')}</p>
       ${countryRows.map(([c,n])=>`<p class="info-line"><b>${esc(countryName(c))}</b> · активных ${n.active} · онлайн ${n.online} · с Яндексом ${n.ya}</p>`).join('')}
      </div></details>
  </section>
  <section class="panel" id="devices">
    <div class="row panel-title"><h2>Устройства</h2><small class="count">Найдено ${shown.length} из ${counts.all}</small></div>
    <form id="search" method="post" action="/admin/view-devices#devices" class="search-wrap">
      <div class="searchbar">
        <input type="search" name="q" value="${esc(q)}" aria-label="Поиск по ID, ключу, телефону или коду друга" placeholder="ID, ключ или модель" autocomplete="off" spellcheck="false">
        <button class="icon-btn blue" title="Найти" aria-label="Найти">${icon('search')}</button>
      </div>
      <details class="filter-wrap" ${q || country || filter !== 'all' ? 'open' : ''}>
        <summary class="filter-icon" title="Фильтры" aria-label="Фильтры">${icon('filter')}</summary>
        <div class="toolbar">
          <select name="state" aria-label="Статус">${options([['all','Все статусы'],['active','Активные'],...Object.entries(labels)],filter)}</select>
          <select name="country" aria-label="Страна">${options([['','Все страны'],...countryRows.map(([c])=>[c,countryName(c)])],country)}</select>
          <button class="blue">Применить</button>
          <a class="action-link" href="/admin/view-devices#devices">Сбросить</a>
        </div>
      </details>
    </form>
    ${pageRows.length ? `<div class="legend" aria-hidden="true"><span>Модель · ID</span><span>Статус</span><span>Срок до</span><span class="other-date">Проверка</span></div>
      <div class="record-list">${pageRows.map(deviceRow).join('')}</div>` : '<p class="footer-note">Нет подходящих устройств. Проверьте фильтры или запрос.</p>'}
    ${pages > 1 ? `<div class="row foot-controls">
      <button form="search" name="page" value="${page-1}" ${page===1?'disabled':''}>Назад</button>
      <span>${page} из ${pages}</span><button form="search" name="page" value="${page+1}" ${page===pages?'disabled':''}>Далее</button>
    </div>` : ''}
  </section>
  <div class="panel">${transfer}</div>
  <p class="footer-note">Время Кишинёва. Нажмите на строку, чтобы увидеть подробности.</p>
  <div role="status" class="copy-result"></div>
  </main><script>(${deviceClient.toString()})();</script></body></html>`;
};

function deviceClient() {
  const days = document.getElementById('days');
  const presets = document.querySelectorAll('[data-days]');
  days.oninput = () => presets.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.days === days.value)));
  presets.forEach(b => b.onclick = () => { days.value = b.dataset.days; days.oninput(); });
  document.addEventListener('submit', e => {
    const message = e.submitter?.dataset.confirm;
    if (message && !window.confirm(message)) e.preventDefault();
  });
  const note = document.querySelector('.copy-result');
  let clear;
  document.querySelectorAll('[data-copy]').forEach(button => {
    button.onclick = async () => {
      const code = button.closest('.key-entry').querySelector('code');
      try {
        await navigator.clipboard.writeText(code.textContent);
        note.textContent = 'Ключ скопирован';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        note.textContent = 'Ключ выделен. Скопируйте его вручную.';
      }
      clearTimeout(clear);
      clear = setTimeout(() => { note.textContent = ''; }, 3000);
    };
  });
}
