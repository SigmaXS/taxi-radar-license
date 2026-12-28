'use strict';
const { adminNav } = require('./admin_nav');

module.exports = (nonce, telegram) => `<!doctype html>
<html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Чат водителей · Taxi Radar</title>
</head><body class="tr-dashboard">
${adminNav('/admin/chat')}
<style>
html body.tr-dashboard{padding-bottom:0!important}
main{max-width:850px;height:calc(100vh - 114px);height:calc(100dvh - 114px);min-height:380px;margin:0 auto;border:1px solid var(--line);border-radius:18px;background:#fff;display:flex;flex-direction:column;overflow:hidden}
header,footer{padding:16px 20px}
header{border-bottom:1px solid var(--line)}
.row{display:flex;align-items:center;gap:12px;justify-content:space-between}
h1{font-size:22px;line-height:1.15;letter-spacing:-.4px;margin:0}
h1 span{font-size:14px;font-weight:650;color:var(--brand)}
header a,small,.stamp{font-size:13px;color:var(--muted)}
#feed{overflow:auto;overscroll-behavior:contain;padding:0 20px 10px;flex:1;overflow-anchor:none}
.action{border:none;border-radius:10px;padding:8px 13px;font:inherit;font-weight:650;color:var(--brand);background:#eaf1fb}
button:hover{filter:brightness(.96)}
#older{display:block;margin:12px auto}
[hidden]{display:none!important}
#empty{text-align:center;color:var(--muted);padding:16px}
article{display:flex;gap:12px;margin:16px 0}
.avatar{width:38px;height:38px;display:grid;place-items:center;border-radius:50%;font-size:16px;background:#e9f1fc;color:var(--brand);font-weight:700;flex-shrink:0}
.admin .avatar{background:var(--accent);color:var(--ink)}
.copy{min-width:0;overflow-wrap:anywhere}
.copy b{margin-right:8px}
.copy p{margin:3px 0 0;white-space:pre-wrap}
blockquote{margin:5px 0;padding:3px 9px;border-left:3px solid var(--line);color:var(--muted);font-size:14px}
footer{border-top:1px solid var(--line)}
form{display:flex;gap:10px;align-items:end}
textarea{font:inherit;min-height:46px;max-height:150px;resize:vertical;border-radius:10px;border:1px solid #9eafc3;padding:10px 12px;flex:1;min-width:0}
#publish{min-height:46px;background:var(--accent);color:var(--ink)}
#publish:disabled{cursor:default}
#feedback,#notice{display:block;color:var(--red);font-size:14px}
#feedback:not(:empty){margin:8px 0 0}
#notice:not(:empty){margin:5px 0}
#alerts{display:flex;align-items:center;gap:6px;color:var(--brand);background:none;border:0;font:inherit;font-weight:600;padding:5px 0}
#alerts svg{flex:none}
#alerts:disabled{cursor:default;color:var(--muted)}
#state{font-size:13px;color:var(--muted)}
#latest{margin:0 auto 6px}
@media(max-width:540px){
  main{height:calc(100vh - 88px);height:calc(100dvh - 88px);border-radius:14px}
  header,footer{padding:10px 12px}
  #feed{padding:0 12px}
  .row{gap:6px}
  h1{font-size:19px}
  .avatar{width:30px;height:30px;font-size:14px}
  article{gap:9px}
  #alerts,#publish{font-size:14px}
  #publish{padding:8px 11px}
}
</style>
<main>
<header>
  <div class="row"><h1>Чат водителей <span id="counter"></span></h1><a href="/admin/community#chat">Модерация</a></div>
  <div class="row">
    <button type="button" id="alerts">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 0 1 12 0v4l2 4H4l2-4zM10 20a2.5 2.5 0 0 0 4 0"/></svg>
      <span id="permission">Уведомления</span>
    </button>
    <span id="state" role="status">Загрузка…</span>
  </div>
  <small>${telegram ? 'Telegram включён. Администратору приходит только оповещение со ссылкой.' : 'Telegram не подключён. Браузер может уведомлять, пока вкладка открыта.'}</small>
  <span id="notice" role="status"></span>
</header>
<section id="feed" aria-label="Переписка" tabindex="0">
  <button type="button" class="action" id="older" hidden>Загрузить предыдущие</button>
  <div id="empty" hidden>Здесь появятся сообщения водителей.</div>
  <div id="entries"></div>
</section>
<button type="button" id="latest" class="action" hidden>К новым сообщениям ↓</button>
<footer>
  <form id="compose">
    <textarea id="message" rows="1" maxlength="500" aria-label="Сообщение всем водителям" placeholder="В общий чат" required></textarea>
    <button type="submit" class="action" id="publish" disabled>Отправить</button>
  </form>
  <small>От имени Taxi Radar. Ответ увидят все участники.</small>
  <div id="feedback" role="alert"></div>
</footer>
</main>
<script nonce="${nonce}">
'use strict';
const el = id => document.getElementById(id);
const feed = el('feed');
const entries = el('entries');
const draft = el('message');
const older = el('older');
const alerts = el('alerts');
const title = document.title;
const time = new Intl.DateTimeFormat('ru', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
let busy = false, started = false, timer, first = 0, last = 0, unread = 0, published = false;
function active(){
  try { return localStorage.getItem('trChatNotify') === '1' && 'Notification' in window && Notification.permission === 'granted'; }
  catch { return false; }
}

function syncPermission(){
  alerts.disabled = !('Notification' in window) || Notification.permission === 'denied';
  el('permission').textContent = alerts.disabled ? 'Уведомления недоступны' : active() ? 'Отключить уведомления' : 'Уведомлять в браузере';
  alerts.setAttribute('aria-pressed', String(active()));
}
alerts.onclick = async () => {
  try {
    const enabled = !active() && await Notification.requestPermission() === 'granted';
    localStorage.setItem('trChatNotify', enabled ? '1' : '0');
    el('notice').textContent = enabled ? 'Оставьте вкладку открытой для получения уведомлений.' : '';
    syncPermission();
  } catch { el('notice').textContent = 'Проверьте разрешения браузера.'; }
};
async function notify(id){
  if(!active()) return;
  const options = { tag: 'tr-chat-' + id, body: 'Новое сообщение в чате водителей' };
  if ('serviceWorker' in navigator) {
    try {
      const worker = await navigator.serviceWorker.register('/admin/chat/notifications.js');
      if (worker.active) return await worker.showNotification('Taxi Radar', options);
      const installing = worker.installing || worker.waiting;
      if (installing) {
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(reject, 5000);
          installing.onstatechange = () => {
            if (installing.state === 'activated') { clearTimeout(timeout); resolve(); }
          };
        });
        return await worker.showNotification('Taxi Radar', options);
      }
    } catch {}
  }
  try { const entry = new Notification('Taxi Radar', options); entry.onclick = () => window.focus(); }
  catch { el('notice').textContent = 'Браузер не смог показать уведомление.'; }
}
function node(type, text, name){
  const n = document.createElement(type);
  n.textContent = text;
  if (name) n.className = name;
  return n;
}
function row(m){
  const item = document.createElement('article');
  item.id = 'm-' + m.id;
  if(m.admin) item.className = 'admin';
  const icon = node('span', [...m.nickname][0]?.toUpperCase() || '•', 'avatar');
  icon.setAttribute('aria-hidden','true');
  const copy = node('div', '', 'copy');
  copy.append(node('b',m.nickname),node('span',(m.admin ? 'Админ · ' : '') + time.format(new Date(m.ts)) + (m.edited ? ' · изм.' : ''),'stamp'));
  if (m.reply_to) copy.append(node('blockquote', m.reply_text ? m.reply_nick + ' · ' + m.reply_text : 'Ответ на удалённое сообщение'));
  copy.append(node('p',m.text));
  item.append(icon,copy);
  return item;
}
function atEnd(){ return feed.scrollHeight - feed.scrollTop - feed.clientHeight < 32; }
function updateBadge(){
  if (!document.hidden && atEnd()) unread = 0;
  document.title = unread ? '(' + unread + ') ' + title : title;
  el('counter').textContent = unread ? '· ' + unread : '';
  el('latest').hidden = !unread || atEnd();
}
el('latest').onclick = () => { feed.scrollTop = feed.scrollHeight; updateBadge(); };
feed.onscroll = updateBadge;
async function request(path, options){
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('/admin/chat/' + path, { cache: 'no-store', redirect:'error', signal:controller.signal, ...options });
    if (res.status === 401) throw Error('Войдите снова');
    const result = await res.json();
    if (!result.ok) throw Error(result.message);
    return result;
  } finally { clearTimeout(timeout); }
}
function schedule(ms){
  clearTimeout(timer);
  timer = setTimeout(() => load(false), ms);
}
async function load(previous){
  if(busy) return;
  busy = true;
  older.disabled = true;
  let delay = 5000;
  try {
    const data = await request('history?' + (previous ? 'before=' + first : 'after=' + last));
    const follow = !started || atEnd() || published;
    const top = feed.scrollTop, height = feed.scrollHeight;
    const batch = document.createDocumentFragment();
    for(const m of data.changed || []){
      const current = el('m-' + m.id);
      if(!current) continue;
      if(m.deleted) current.remove();
      else {
        const updated = row(m);
        if(!current.isEqualNode(updated)) current.replaceWith(updated);
      }
    }
    for(const m of data.messages){
      if (started && !previous && !m.mine) {
        if(document.hidden || !follow) unread++;
        notify(m.id);
      }
      batch.append(row(m));
      first = Math.min(first || m.id, m.id);
      last = Math.max(last, m.id);
    }
    if(previous || !started || !entries.childElementCount) older.hidden = !data.has_more;
    else if (data.has_more) delay = 100;
    if(previous) {
      entries.prepend(batch);
      feed.scrollTop = top + feed.scrollHeight - height;
    } else {
      entries.append(batch);
      if(follow) feed.scrollTop = feed.scrollHeight;
      published = false;
    }
    started = true;
    el('empty').hidden = !!entries.childElementCount;
    updateBadge();
    el('state').textContent = 'На связи';
  } catch {
    el('state').textContent = 'Повтор через 10 с';
    delay = 10000;
    published = false;
  } finally {
    busy = false;
    older.disabled = false;
    schedule(published ? 50 : delay);
  }
}
older.onclick = () => load(true);
draft.oninput = () => { el('publish').disabled = !draft.value.trim(); };
draft.onkeydown = e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) el('compose').requestSubmit();
};
el('compose').onsubmit = async e => {
  e.preventDefault();
  if(draft.disabled || !draft.value.trim()) return;
  draft.disabled = el('publish').disabled = true;
  el('feedback').textContent = '';
  try {
    await request('send', { method:'POST', headers:{'Content-Type':'application/json','X-Chat':'1'},
      body: JSON.stringify({text: draft.value.trim()}) });
    draft.value = '';
    published = true;
    schedule(0);
  } catch { el('feedback').textContent = 'Проверьте, появилось ли сообщение в чате, прежде чем отправлять снова.'; }
  finally { draft.disabled = false; draft.oninput(); }
};
document.addEventListener('visibilitychange', () => { updateBadge(); if (!document.hidden) schedule(0); });
syncPermission();
load(false);
</script></body></html>`;
