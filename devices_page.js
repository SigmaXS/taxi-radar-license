'use strict';

const {adminNav} = require('./admin_nav');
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
  const labels = {online:'Онлайн', offline:'Оффлайн', banned:'В бане', disabled:'Отключён', expired:'Истёк'};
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
  const copy = label => `<button type="button" data-copy aria-label="Скопировать ${label}">Копировать</button>`;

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
    return refParts.length ? `<details><summary>Приглашения</summary>${refParts.join('<br>')}</details>` : '';
  }

  function deviceRow(dev) {
    const state = status(dev);
    const hidden = `<input type="hidden" name="device_id" value="${esc(dev.device_id)}">`;
    const v = versionOf(dev.device_info);
    const ya = dev.ya_accounts == null ? '' : dev.ya_ok > 0 ? 'Яндекс ' + dev.ya_ok + ' из ' + dev.ya_accounts :
      'Нет входа в Яндекс' + (dev.ya_err ? ' · ' + dev.ya_err : '');
    return `<tr>
      <td><span class="badge ${state}">${labels[state]}</span><small class="info-line">${dev.last_seen ? 'В сети ' + shortDate(dev.last_seen) : 'Ещё не заходил'}</small></td>
      <td data-label="Телефон и ID">
       <div class="device-name"><b>${esc(phoneOf(dev.device_info) || 'Модель не передана')}</b> ${v ? '<small>v' + esc(v) + (outdated(dev) ? ' · можно обновить' : '') + '</small>' : ''}</div>
       <code>${esc(dev.device_id)}</code>
       <small>${esc([dev.country,ya,dev.ya_region && 'Сайт .' + dev.ya_region].filter(Boolean).join(' · '))}</small>
       ${referrals(dev)}
      </td>
      <td data-label="Ключ и тип"><code>${esc(dev.key_code || '—')}</code><small>${esc(dev.type || '')}</small></td>
      <td data-label="До"><b>${shortDate(dev.expires)}</b><small>${isActive(dev) ? timeLeft(dev) : ''}</small></td>
      <td class="device-actions"><details><summary>Управление</summary>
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
      </details></td>
    </tr>`;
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
  const transfer = `<details class="card"><summary>Перенести подписку на другой ID</summary>
    <p>Сначала сверьте оба ID. Совпадение модели само по себе не подтверждает владельца. При переносе сохраняется более длинный срок, ник в чате и приглашения. Старая запись удаляется.</p>
    ${transferPairs.map(([from,to])=>`<form method="post" action="/admin/transfer" class="toolbar">
      <input type="hidden" name="from" value="${esc(from.device_id)}"><input type="hidden" name="to" value="${esc(to.device_id)}">
      <div><b>${esc(phoneOf(to.device_info))}</b><br><code>${esc(from.device_id)}</code> · до ${shortDate(from.expires)} → <code>${esc(to.device_id)}</code> · до ${shortDate(to.expires)}</div>${submitTransfer}</form>`).join('')}
    <form class="toolbar" method="post" action="/admin/transfer"><label for="old">Старый ID</label><input id="old" name="from" required>
    <label for="new">Новый ID</label><input id="new" name="to" required>${submitTransfer}</form>
  </details>`;
  const free = keysQuery.rows.map(k => `<div class="key-entry">
   <div><code>${esc(k.key_code)}</code><small>${esc(k.type)} · ${shortDate(k.created)}</small></div>
   <div class="row">${copy('ключ')}
     <form method="post" action="/admin/delete-key">
       <input type="hidden" name="key_code" value="${esc(k.key_code)}">
       <button class="danger" data-confirm="Удалить этот свободный ключ? Он перестанет действовать.">Удалить</button>
     </form>
   </div></div>`).join('');
  const options = (items, value) => items.map(([key,label])=>`<option value="${esc(key)}"${value === key ? ' selected' : ''}>${esc(label)}</option>`).join('');
  const countryRows = [...countries.entries()].sort((a,b)=> b[1].active-a[1].active);
  const countryName = c => c === '?' ? 'Страна неизвестна' : c;
  const stat = (label, n, cls='') => `<div class="metric ${cls}">${label}<strong>${esc(n)}</strong></div>`;
  return `<!doctype html>
  <html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Устройства · Taxi Radar</title></head><body class="tr-dashboard">
  ${adminNav('/admin/view-devices')}${style}
  <main><div class="page-title"><h1>Taxi Radar</h1><span>Подписки · время Кишинёва</span></div>
  ${query.msg ? '<div role="status" class="notice">' + esc(query.msg) + '</div>' : ''}
  <section class="card" id="keys">
    <div class="row"><h2>Новый ключ</h2><a class="action-link" href="#devices">К устройствам ↓</a></div>
    <form class="toolbar" method="post" action="/admin/generate">
      <label for="days">Срок в сутках</label>
      <input id="days" name="days" type="number" inputmode="numeric" min="1" max="3650" required value="30">
      <div class="presets" role="group" aria-label="Быстрый выбор срока">
       ${[1,7,30].map(n=>`<button type="button" data-days="${n}" aria-pressed="${n === 30}">${n} ${n === 1 ? 'день' : 'дней'}</button>`).join('')}
      </div>
      <button class="primary" name="type" value="days">Создать ключ</button>
    </form>
    <div class="key-options">
    <details id="unused" ${query.issued ? 'open' : ''}><summary>Свободные ключи · ${keysQuery.rows.length}</summary>
      <div class="key-list">${free || '<p>Свободных ключей пока нет.</p>'}</div>
    </details>
    <details><summary>Тест на 1 мин</summary><form method="post" action="/admin/generate"><button name="type" value="sub_1m">Создать тестовый ключ на минуту</button></form></details>
    </div>
    <div class="stats">${stat('Устройств',counts.all)}${stat('Активных',counts.active,'ok')}${stat('Онлайн',counts.online)}${stat('Истекли',counts.expired)}</div>
    <details><summary>Страны, версии и статистика</summary>
       <p>Отключено ${counts.disabled} · В бане ${counts.banned} · Пробных доступов ${esc(trialsQuery.rows[0].count)} · По приглашению ${referredDevices}</p>
       <p class="body-note">Последняя версия ${esc(latest.name)}. Обновление доступно для ${oldCount} активных устройств. ${oldCount ? '<a href="/admin/messages">Сообщения водителям</a>' : ''}</p>
       <p>${[...versions].sort((a,b)=>byVersion(b[0],a[0])).map(([v,n])=>esc(v)+' × '+n).join(' · ')}</p>
       ${countryRows.map(([c,n])=>`<p class="info-line"><b>${esc(countryName(c))}</b> · активных ${n.active} · онлайн ${n.online} · с Яндексом ${n.ya}</p>`).join('')}
    </details>
  </section>
  <section class="card" id="devices">
    <div class="row"><h2>Устройства</h2><small>Найдено ${shown.length} из ${counts.all}</small></div>
    <form id="search" method="post" action="/admin/view-devices#devices" class="toolbar">
      <input type="search" name="q" value="${esc(q)}" aria-label="Поиск по ID, ключу, телефону или коду друга" placeholder="ID, ключ, модель, код" autocomplete="off" spellcheck="false">
      <select name="state" aria-label="Статус">${options([['all','Все статусы'],['active','Активные'],...Object.entries(labels)],filter)}</select>
      <select name="country" aria-label="Страна">${options([['','Все страны'],...countryRows.map(([c])=>[c,countryName(c)])],country)}</select>
      <button class="blue">Найти</button>
      ${q || country || filter !== 'all' ? '<a class="action-link" href="/admin/view-devices#devices">Сбросить</a>' : ''}
    </form>
    ${pageRows.length ? `<table class="admin-cards"><thead><tr><th scope="col">Статус</th><th scope="col">Телефон и ID</th><th scope="col">Ключ</th><th scope="col">Срок действия</th><th scope="col">Действия</th></tr></thead>
      <tbody>${pageRows.map(deviceRow).join('')}</tbody></table>` : '<p>Нет подходящих устройств. Проверьте фильтры или запрос.</p>'}
    ${pages > 1 ? `<div class="row body-note">
      <button form="search" name="page" value="${page-1}" ${page===1?'disabled':''}>Назад</button>
      <span>${page} из ${pages}</span><button form="search" name="page" value="${page+1}" ${page===pages?'disabled':''}>Далее</button>
    </div>` : ''}
  </section>${transfer}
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
