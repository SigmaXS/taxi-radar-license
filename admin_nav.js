'use strict';

const primary = [
  ['/admin/view-devices', 'Радар'],
  ['/admin/kishspin', 'Кишинёв'],
  ['/admin/trips', 'Поездки'],
];
const sections = [
  ['Оплата', [['/admin/payments', 'Заявки MIA'], ['/admin/ledger', 'Журнал оплат']]],
  ['Общение', [['/admin/support', 'Поддержка'], ['/admin/chat', 'Чат водителей'], ['/admin/community', 'Сообщество'], ['/admin/events', 'События'], ['/admin/messages', 'Сообщения'], ['/admin/contest', 'Конкурс']]],
  ['Контроль', [['/admin/analytics', 'Водители'], ['/admin/weekly', 'Сводка'], ['/admin/crashes', 'Ошибки'], ['/admin/apk', 'Обновление']]],
  ['Другие приложения', [['/admin/cancel', 'Отмена Pro']]],
];

// Decorative line icons. The corresponding control always supplies its own accessible label.
const paths = {
  plus: 'M12 5v14M5 12h14',
  key: 'M13 5a5.8 5.8 0 1 1 1.6 9.4L11 18H8v3H3v-4.3l7-7A5.8 5.8 0 0 1 13 5ZM17 8.6h.1',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM16 16l5 5',
  filter: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
  stats: 'M4 4v16h16M8 15v-4m5 4V5m5 10V8',
  arrow: 'm9 5 7 7-7 7',
  transfer: 'M4 7h16l-4-4M20 17H4l4 4',
  refresh: 'M20 9a8.25 8.25 0 0 0-14-3L3 9m0-5v5h5m-4 6a8.25 8.25 0 0 0 14 3l3-3m0 5v-5h-5',
  copy: 'M8 8h12v13H8zM4 16V3h12',
  close: 'M6 6l12 12M18 6 6 18',
  edit: 'M4 16v4h4L21 7l-4-4ZM14 6l4 4',
  device: 'M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2ZM11 18h2',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
};
function icon(name) {
  if (!Object.hasOwn(paths, name)) throw new Error('Missing admin icon');
  return `<svg class="tr-icon i-${name}" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

// Native details keeps navigation available under the strict script policy.
const style = `<style>
:root{--ink:#132338;--muted:#52657a;--line:#d6dfe9;--pale:#edf2f7;--brand:#174c90;--accent:#ffcd25;--green:#096446;--red:#a62336;--gutter:clamp(12px,3vw,32px);scroll-padding-top:92px}
html body{margin:0 auto!important;padding:0 var(--gutter) 48px!important;background:#f2f5f9;color:var(--ink);font:15px/1.48 system-ui,-apple-system,"Segoe UI",sans-serif;max-width:1350px}
body *,body *::before,body *::after{box-sizing:border-box}
body a{color:var(--brand);text-underline-offset:3px}
body :focus-visible{outline:3px solid #2076d4;outline-offset:3px}
body :is(input,select,textarea,button){max-width:100%}
body :is(button,select,summary){cursor:pointer;touch-action:manipulation}
body button:disabled{cursor:wait;opacity:.65}
body :is(input:not([type=checkbox]):not([type=radio]):not([type=hidden]),button,select){min-height:44px}
body .card{border:1px solid var(--line);border-radius:16px;box-shadow:0 2px 4px #152e4a06;max-width:100%;min-width:0;overflow-wrap:anywhere}
body .card>h2:first-child{margin-top:0}
.admin-table{overflow:auto;max-width:100%;overscroll-behavior-x:contain}
nav.tr-nav{isolation:isolate;position:sticky;top:0;z-index:20;background:#102035;color:white;margin:0 calc(-1 * var(--gutter)) 24px;padding:0 var(--gutter);display:flex;align-items:center;gap:clamp(16px,5vw,72px);font-size:15px}
.tr-nav :is(a,summary){color:#dce7f5;min-height:46px;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:4px 15px;font-weight:600;white-space:nowrap;border-radius:9px;border:0;background:transparent}
.tr-nav .tr-brand{color:white;font-weight:750;font-size:18px;letter-spacing:-.4px;padding:0;gap:9px}
.tr-nav :is(a,summary):hover,.tr-nav details[open] summary{background:#233853;color:white}
.tr-nav :is(a,summary):focus-visible{outline-color:#ffdf80}
.tr-nav .tr-bar{display:flex;gap:8px;align-items:center;padding:10px 0}
.tr-nav .tr-bar>[aria-current],.tr-nav .tr-more{background:var(--accent);color:#182336}
.tr-nav .tr-bar>[aria-current]:hover,.tr-nav .tr-more:hover{background:#ffda58;color:#172234}
.tr-nav details summary{list-style:none}
.tr-nav details summary::-webkit-details-marker{display:none}
.tr-nav details summary::after{content:'';display:inline-block;width:7px;height:7px;border:solid currentColor;border-width:0 1.8px 1.8px 0;transform:rotate(45deg);margin:-3px 0 0 4px}
.tr-nav details[open] summary::after{transform:rotate(225deg);margin-top:4px}
.tr-nav .tr-menu{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));position:absolute;top:100%;left:var(--gutter);right:var(--gutter);background:white;box-shadow:0 18px 32px #192d4833;border:1px solid var(--line);border-radius:0 0 14px 14px;padding:18px;gap:16px;overflow:auto;max-height:75vh}
.tr-menu .tr-group{display:grid;align-content:start;gap:4px;min-width:0}
.tr-menu .tr-group span{font-size:13px;color:var(--muted);font-weight:700;margin:0 9px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.tr-menu .tr-group a{color:var(--ink);justify-content:start;padding:6px 9px;white-space:normal;font-size:15px}
.tr-menu .tr-group a:is(:hover,[aria-current]){color:#143b73;background:#e7effd}
.tr-menu .tr-group a:focus-visible{outline-color:#2076d4}
.tr-nav .tr-current{margin-left:auto;font-size:14px;color:#dce7f5}
@media(max-width:900px){
  html body{font-size:15px}
  nav.tr-nav{gap:10px;margin-bottom:16px}
  .tr-nav .tr-current,.tr-nav .tr-brand span{display:none}
  .tr-nav .tr-bar{flex:1;justify-content:space-evenly}
  .tr-nav .tr-menu{grid-template-columns:repeat(2,minmax(0,1fr));padding:14px 8px;gap:12px 4px}
  .tr-menu .tr-group a{font-size:14px}
  body :is(input,select,textarea){font-size:16px!important;min-width:0}
  body .card{padding:14px;margin-bottom:14px;overflow-x:auto}
  body:not(.tr-dashboard) table:not(.admin-cards){display:block;overflow:auto;max-width:100%}
  /* Keep readable column widths. Only the table region scrolls, including with a long address. */
  body:not(.tr-dashboard) :is(.admin-table,.wrap)>table:not(.admin-cards){display:table;max-width:none;overflow-wrap:normal}
  body:not(.tr-dashboard) table:not(.admin-cards) th{white-space:nowrap;overflow-wrap:normal}
  body:not(.tr-dashboard) table:not(.admin-cards) td{word-break:normal;overflow-wrap:break-word;max-width:19rem}
  body:not(.tr-dashboard) .admin-table table:not(.admin-cards) td:has(form){min-width:min(14rem,70vw);white-space:normal!important}
  body:not(.tr-dashboard) .admin-table table:not(.admin-cards) td form{display:inline-flex!important;gap:6px}
  body:not(.tr-dashboard) form{max-width:100%;flex-wrap:wrap!important}
  body:not(.tr-dashboard) :is(pre,code){overflow-wrap:anywhere;white-space:pre-wrap}
  body table.admin-cards,body .admin-cards tbody{display:block;width:100%}
  body .admin-cards thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap}
  body .admin-cards tr{display:block;margin-block:12px;border:1px solid var(--line);border-radius:12px;padding:8px 12px;background:white}
  body .admin-cards td{display:block;width:auto;white-space:normal;overflow-wrap:anywhere;padding:8px 0;border:0;text-align:left}
  body .admin-cards td[data-label]::before{content:attr(data-label);display:block;font-size:12px;color:var(--muted);font-weight:600;margin-bottom:3px}
}
@media(max-width:540px){
  nav.tr-nav{gap:5px;padding:0 8px}
  .tr-nav .tr-brand svg{width:26px;height:26px}
  .tr-nav .tr-bar{gap:2px;padding:7px 0}
  .tr-nav .tr-bar>:is(a,details),.tr-nav details summary{flex:1}
  .tr-nav .tr-bar>a,.tr-nav details summary{min-height:44px;padding:4px clamp(5px,1.65vw,10px);font-size:clamp(13px,3.55vw,15px);font-weight:650}
  .tr-nav details summary{width:100%;gap:3px}
}
@media(max-width:355px){.tr-nav .tr-brand{display:none}}
@media(max-width:300px){.tr-nav .tr-bar{flex-wrap:wrap}}
@media(max-height:470px){nav.tr-nav{position:relative}}
</style>`;

function adminNav(active) {
  const link = ([path, title]) => `<a href="${path}"${active === path ? ' aria-current="page"' : ''}>${title}</a>`;
  const current = sections.flatMap(([, list]) => list).find(([path]) => active === path);
  return `${style}
<nav class="tr-nav" aria-label="Разделы управления">
  <a class="tr-brand" href="/admin/view-devices" aria-label="Taxi Radar, устройства">
    <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="none"><circle cx="16" cy="16" r="14" stroke="#ffcd25" stroke-width="2"/><circle cx="16" cy="16" r="8" stroke="#ffcd25" stroke-width="1.5"/><path d="M16 16 26 6" stroke="#ffcd25" stroke-width="2.5" stroke-linecap="round"/><circle cx="16" cy="16" r="3" fill="#ffcd25"/><circle cx="8" cy="21" r="2.4" fill="white"/></svg>
    <span>Taxi Radar</span>
  </a>
  <div class="tr-bar">${primary.map(link).join('')}
    <details><summary${current ? ' class="tr-more"' : ''}>Ещё</summary>
      <div class="tr-menu">${sections.map(([label, list]) => `<div class="tr-group"><span>${label}</span>${list.map(link).join('')}</div>`).join('')}</div>
    </details>
  </div>
  ${current ? `<span class="tr-current">${current[1]}</span>` : ''}
</nav>`;
}

module.exports = { adminNav, icon };
