'use strict';

module.exports = `<style>
.tr-dashboard main{max-width:1230px;margin:0 auto}
.tr-dashboard :is(h1,h2,h3,p){margin:0}
.tr-dashboard h1{font-size:clamp(24px,3.2vw,30px);letter-spacing:-.65px;line-height:1.2}
.tr-dashboard h2{font-size:20px;letter-spacing:-.3px}
.tr-dashboard h3{font-size:16px}
.tr-dashboard .card{padding:clamp(14px,2vw,24px);margin:0 0 16px;background:#fff}
.tr-dashboard .page-title{display:flex;gap:10px;align-items:center;justify-content:space-between;margin:0 0 18px;flex-wrap:wrap}
.tr-dashboard .page-title span{font-size:14px;font-weight:550;color:var(--muted)}
.tr-dashboard :is(p,small){font-size:14px;color:var(--muted)}
.tr-dashboard small{display:block;font-size:13px}
.tr-dashboard code{font:14px/1.5 ui-monospace,Consolas,monospace;user-select:all;color:#213c60;overflow-wrap:anywhere}
.tr-dashboard :is(button,input,select,.action-link){border:1px solid #bccadd;border-radius:9px;font:inherit;background:white;color:var(--ink);padding:9px 13px;min-width:0;min-height:44px}
.tr-dashboard :is(input,select){font-size:16px;max-width:100%}
.tr-dashboard :is(button,.action-link){font-weight:650;font-size:14px;text-decoration:none;color:#1e426e;line-height:1.4}
.tr-dashboard .action-link{display:inline-flex;align-items:center;justify-content:center}
.tr-dashboard :is(button,.action-link):hover{background:#eef4fd;border-color:#90afd1}
.tr-dashboard :is(.green,.primary){background:var(--accent);color:var(--ink);border-color:#efbc15}
.tr-dashboard :is(.green,.primary):hover{background:#ffdc65;border-color:#e8b312}
.tr-dashboard .blue{background:var(--brand);color:white;border-color:var(--brand)}
.tr-dashboard .blue:hover{background:#123c72}
.tr-dashboard .danger{color:var(--red);background:#fff6f5;border-color:#ecc2c4}
.tr-dashboard .danger:hover{background:#fee9e6}
.tr-dashboard .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:space-between}
.tr-dashboard .row>*{min-width:0;max-width:100%}
.tr-dashboard .muted{color:var(--muted)}
.tr-dashboard .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0 0}
.tr-dashboard .stats button,.tr-dashboard .metric{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px;text-align:left;font-size:14px;color:var(--muted);font-weight:500;min-height:60px;background:#f7f9fc;border:1px solid var(--line);border-radius:12px;padding:12px 16px}
.tr-dashboard .stats strong{font-weight:700;color:var(--ink);font-size:24px;font-variant-numeric:tabular-nums;line-height:1.2}
.tr-dashboard .stats .ok strong,.tr-dashboard [data-state=active] strong{color:var(--green)}
.tr-dashboard button[aria-pressed=true],.tr-dashboard .stats button[aria-pressed=true]{background:#eaf2ff;color:#153e76;border-color:#174c90;box-shadow:inset 0 0 0 1px #174c90}
.tr-dashboard table{width:100%;border-collapse:collapse;text-align:left;font-size:14px;line-height:1.45;font-variant-numeric:tabular-nums;margin-top:16px}
.tr-dashboard th{font-size:13px;font-weight:650;background:var(--pale);color:#415369;padding:12px 10px}
.tr-dashboard th:first-child{border-radius:10px 0 0 10px}
.tr-dashboard th:last-child{border-radius:0 10px 10px 0}
.tr-dashboard td{vertical-align:top;overflow-wrap:anywhere;padding:15px 10px;border-bottom:1px solid #dce4ee}
.tr-dashboard tr:last-child td{border-bottom:0}
.tr-dashboard .badge{display:inline-block;font-size:13px;font-weight:650;color:#164b87;background:#eaf2fd;border-radius:8px;padding:4px 9px}
.tr-dashboard :is(.badge.online,.badge.active){color:#075b41;background:#dcf6e9}
.tr-dashboard :is(.badge.expired,.badge.offline){color:#425469;background:#edf1f8}
.tr-dashboard :is(.badge.banned,.badge.disabled){color:#9d2134;background:#fde8eb}
.tr-dashboard .body-note{margin-top:12px}
.tr-dashboard main summary{color:var(--brand);font-size:14px;font-weight:650;line-height:1.4;min-height:44px;padding:12px 0}
.tr-dashboard main summary:hover{color:#0d3565}
.tr-dashboard details.card{padding-block:8px}
.tr-dashboard details.card[open]{padding-bottom:20px}
.tr-dashboard .date{display:block;font-variant-numeric:tabular-nums}
.tr-dashboard .toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:14px 0}
.tr-dashboard .toolbar>*{max-width:100%;min-width:0}
.tr-dashboard .toolbar input[type=search]{flex:1 1 240px}
.tr-dashboard .toolbar select{flex:0 1 auto}
.tr-dashboard .toolbar label{font-weight:650}
.tr-dashboard .toolbar input[type=number]{width:86px}
.tr-dashboard .presets{display:flex;gap:8px;flex-wrap:wrap}
.tr-dashboard .presets button{white-space:nowrap}
.tr-dashboard .presets [aria-pressed=true]{background:#eaf2ff;border-color:var(--brand)}
.tr-dashboard .key-list{max-height:250px;overflow:auto;padding:3px}
.tr-dashboard .key-entry{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--line)}
.tr-dashboard .key-entry:last-child{border:0}
.tr-dashboard .key-entry code{font-weight:700;font-size:16px}
.tr-dashboard .key-entry .row{gap:8px}
.tr-dashboard .key-entry form{margin:0}
.tr-dashboard .key-options{display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start}
.tr-dashboard .key-options details[open]{flex:1 1 100%}
.tr-dashboard .key-options summary{padding-block:10px}
.tr-dashboard .notice{margin-bottom:14px;border-radius:10px;padding:12px 16px;color:#133c71;background:#dfebff}
.tr-dashboard .links{display:flex;flex-wrap:wrap;gap:8px}
.tr-dashboard .info-line{margin:8px 0;display:block}
.tr-dashboard .device-name{font-size:15px;line-height:1.4;margin-bottom:3px}
.tr-dashboard .device-actions{max-width:230px}
.tr-dashboard .device-actions form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:6px 0}
.tr-dashboard .device-actions form label{display:flex;align-items:center;justify-content:space-between;gap:8px;grid-column:1/-1}
.tr-dashboard .device-actions form label input{flex:0 1 80px}
.tr-dashboard .device-actions button{padding-inline:5px}
.tr-dashboard .copy-result:not(:empty){position:fixed;z-index:50;left:50%;transform:translateX(-50%);bottom:16px;background:#102035;color:white;border-radius:10px;padding:12px 18px;width:max-content;max-width:90vw}
.tr-dashboard #search .blue,.tr-dashboard #tools button{justify-content:center}
.tr-dashboard #tools{gap:10px}
.tr-dashboard .search-note{font-size:13px;margin-block:10px}
@media(max-width:900px){
  .tr-dashboard .stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .tr-dashboard .stats button,.tr-dashboard .metric{font-size:14px;min-height:54px;padding:10px}
  .tr-dashboard .stats strong{font-size:21px}
  .tr-dashboard .card{overflow:visible}
  .tr-dashboard .device-actions{max-width:100%;border-top:1px solid var(--line)}
  .tr-dashboard .device-actions summary{padding-block:13px}
  .tr-dashboard .admin-cards td:nth-child(n){width:100%;min-width:0}
  .tr-dashboard .admin-cards tr{background:#fbfcfe}
  .tr-dashboard .admin-cards td{padding-block:5px}
  .tr-dashboard td>div{max-width:100%}
  .tr-dashboard .toolbar select{flex:1 1 auto}
}
@media(max-width:540px){
  .tr-dashboard .toolbar input[type=search]{flex-basis:100%}
  .tr-dashboard .page-title{margin-bottom:12px;gap:5px}
  .tr-dashboard .page-title span{font-size:13px}
  .tr-dashboard .toolbar .presets,.tr-dashboard .toolbar .primary{flex:1 1 100%}
  .tr-dashboard .toolbar .presets button{flex:1;padding-inline:5px}
  .tr-dashboard form#search{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .tr-dashboard #search input,.tr-dashboard #search .blue:last-child{grid-column:1/-1}
  .tr-dashboard #search select{font-size:16px;padding-inline:6px;width:100%}
  .tr-dashboard #tools button{flex:1}
  .tr-dashboard .key-options{gap:8px;justify-content:space-between}
  .tr-dashboard .key-options summary{font-size:13px}
  .tr-dashboard .key-entry{align-items:start}
  .tr-dashboard .key-entry code{display:block}
  .tr-dashboard .key-entry .row{width:100%;justify-content:flex-start}
  .tr-dashboard .stats button,.tr-dashboard .metric{font-size:13px}
}
@media(max-width:355px){
  .tr-dashboard .card>.row>.action-link{font-size:13px;padding-inline:7px}
  .tr-dashboard .card h2{font-size:18px}
  .tr-dashboard .key-options{gap:2px}
}
</style>`;
