'use strict';

// Shared by both subscription panels. The summary is one full-width touch target.
// No action that can modify a subscription is part of the summary.
module.exports = `<style>
.tr-dashboard{--blue:#174c90;--soft:#f3f7fc;--side:18px;--slots:minmax(0,1fr) 115px 154px 165px 18px;--gap:16px}
.tr-dashboard main{max-width:1080px;margin:0 auto;color:var(--ink)}
.tr-dashboard :is(h1,h2,h3,p,dl,dd){margin:0}
.tr-dashboard :is(h1,h2){line-height:1.24;letter-spacing:-.45px}
.tr-dashboard h1{font-size:26px}
.tr-dashboard h2{font-size:18px}
.tr-dashboard :is(small,p,dt){font-size:14px;color:var(--muted)}
.tr-dashboard small{display:block;font-size:13px}
.tr-dashboard code{font:14px/1.5 ui-monospace,Consolas,monospace;color:#20395d;user-select:all;overflow-wrap:anywhere}
.tr-dashboard :is(button,input,select,.action-link){border:1px solid #bccbdf;border-radius:10px;font:inherit;background:white;color:var(--ink);padding:8px 13px;min-width:0;min-height:44px;max-width:100%}
.tr-dashboard :is(input,select){font-size:16px}
.tr-dashboard :is(button,.action-link,.new-key summary){font-size:14px;font-weight:650;text-decoration:none;color:#1e426e;line-height:1.35;display:inline-flex;align-items:center;justify-content:center;gap:7px}
.tr-dashboard :is(button,.action-link):hover{background:#eef4fd;border-color:#91abc8}
.tr-dashboard :is(.primary,.new-key summary){background:var(--accent);color:var(--ink);border-color:#f4c42b}
.tr-dashboard :is(.primary,.new-key summary):hover{background:#ffda56}
.tr-dashboard .blue{background:var(--blue);color:white;border-color:var(--blue)}
.tr-dashboard .blue:hover{background:#123c72}
.tr-dashboard .danger{color:var(--red);background:#fff9f9;border-color:#ecc2c4}
.tr-dashboard .danger:hover{background:#fee9e6}
.tr-dashboard summary{list-style:none;cursor:pointer;min-height:44px}
.tr-dashboard summary::-webkit-details-marker{display:none}
.tr-dashboard :is(summary,button,a):focus-visible{outline:3px solid #2076d4;outline-offset:-3px;border-radius:7px}
.tr-dashboard .tr-icon{flex:none;display:block}
.tr-dashboard .icon-btn{width:44px;flex:none;padding:0}
.tr-dashboard .i-arrow{color:#62758c;width:16px}
.tr-dashboard details[open]>summary>.i-arrow{transform:rotate(90deg);color:var(--blue)}
.tr-dashboard .row,.tr-dashboard .toolbar,.tr-dashboard .presets,.tr-dashboard .bar-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tr-dashboard .row{justify-content:space-between}
.tr-dashboard :is(.row,.toolbar,.bar-actions)>*{min-width:0;max-width:100%;overflow-wrap:anywhere}
.tr-dashboard .page-title{position:relative;margin-bottom:14px}
.tr-dashboard .page-title h1{position:absolute;inset:0 auto auto 2px;max-width:calc(100% - 146px);min-height:44px;display:flex;align-items:center}
.tr-dashboard .new-key summary{display:flex;width:max-content;margin-left:auto;padding:0 16px;border-radius:11px}
.tr-dashboard .new-key .close-caption,.tr-dashboard .new-key[open] .add-caption{display:none}
.tr-dashboard .new-key[open] .close-caption{display:inline}
.tr-dashboard .new-key[open] .i-plus{transform:rotate(45deg)}
.tr-dashboard .new-key[open] summary{background:#e1e9f4;color:#234465}
.tr-dashboard .issue-form{margin-top:12px;background:white;border:1px solid var(--line);border-radius:15px;padding:var(--side)}
.tr-dashboard .toolbar label{font-weight:600}
.tr-dashboard .toolbar input[type=number]{width:88px}
.tr-dashboard .toolbar .primary{margin-left:auto}
.tr-dashboard .presets button{white-space:nowrap}
.tr-dashboard .notice{margin-bottom:14px;border-radius:10px;padding:12px;color:#133c71;background:#dfebff;overflow-wrap:anywhere}
.tr-dashboard .panel{border:1px solid var(--line);border-radius:15px;background:white;box-shadow:0 2px 5px #15345405;min-width:0;margin:0 0 14px}
.tr-dashboard .bar-actions{padding:12px var(--side);gap:10px}
.tr-dashboard .bar-actions details{flex:1 1 auto}
.tr-dashboard .bar-actions summary,.tr-dashboard .fold>summary{display:flex;align-items:center;gap:8px;color:#233e60;line-height:1.3;font-size:14px;font-weight:650}
.tr-dashboard .bar-actions summary .i-arrow,.tr-dashboard .fold>summary .i-arrow{margin-left:auto}
.tr-dashboard .fold>summary{padding:5px var(--side)}
.tr-dashboard .fold>summary:hover,.tr-dashboard .line:hover{background:#f6f9fe}
.tr-dashboard .fold:first-child>summary{border-top-left-radius:14px;border-top-right-radius:14px}
.tr-dashboard .fold:last-child:not([open])>summary{border-bottom-left-radius:14px;border-bottom-right-radius:14px}
.tr-dashboard .fold>summary>:first-child{color:#27598b}
.tr-dashboard .fold+.fold{border-top:1px solid var(--line)}
.tr-dashboard summary .counter,.tr-dashboard .count{font-size:13px;font-weight:600;color:#46617d;font-variant-numeric:tabular-nums}
.tr-dashboard .counter{background:#edf2fa;border-radius:6px;padding:2px 7px}
.tr-dashboard .fold>.inside{margin:2px var(--side) 15px;overflow-wrap:anywhere}
.tr-dashboard .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:8px 0}
.tr-dashboard .stats :is(button,.metric){display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px;text-align:left;font-size:14px;font-weight:500;min-height:48px;background:#f7f9fc;border:1px solid var(--line);border-radius:10px;padding:8px 12px}
.tr-dashboard .stats strong{font-weight:700;font-size:20px;font-variant-numeric:tabular-nums;line-height:1.2}
.tr-dashboard .stats .ok strong,.tr-dashboard [data-state=active] strong{color:var(--green)}
.tr-dashboard button[aria-pressed=true],.tr-dashboard .stats button[aria-pressed=true]{background:#eaf2ff;color:#153e76;border-color:var(--blue);box-shadow:inset 0 0 0 1px var(--blue)}
.tr-dashboard .panel-title{padding:14px var(--side) 0}
.tr-dashboard .search-wrap{position:relative}
.tr-dashboard .searchbar{display:flex;align-items:center;gap:8px;padding:12px calc(var(--side) + 52px) 12px var(--side)}
.tr-dashboard .filter-icon{display:flex;align-items:center;justify-content:center;position:absolute;right:var(--side);top:12px;width:44px;border-radius:10px;background:#eff4fb;color:var(--blue);border:1px solid var(--line)}
.tr-dashboard .filter-wrap[open]>.filter-icon,.tr-dashboard .filter-icon:hover{background:#deebff;border-color:#4e74a9}
.tr-dashboard .searchbar input[type=search]{flex:1;min-width:0;width:100%}
.tr-dashboard .searchbar>.icon-btn{background:#eff4fb;border:1px solid #d6e0ee;color:var(--blue)}
.tr-dashboard .searchbar .icon-btn.blue{background:var(--blue);border-color:var(--blue);color:white}
.tr-dashboard .searchbar .icon-btn:hover{background:#dce8f9;color:#133d74}
.tr-dashboard .searchbar .icon-btn.blue:hover{background:#123c72;color:white}
.tr-dashboard .filter-wrap{padding:0 var(--side)}
.tr-dashboard .filter-wrap[open]{padding-bottom:12px}
.tr-dashboard .filter-wrap select{flex:1 1 140px}
.tr-dashboard .filter-wrap select,.tr-dashboard .filter-wrap button,.tr-dashboard .filter-wrap .action-link{min-height:44px}
.tr-dashboard .filter-wrap .stats{margin:0}
.tr-dashboard .line,.tr-dashboard .legend{display:grid;grid-template-columns:var(--slots);align-items:center;gap:var(--gap);padding:0 var(--side)}
.tr-dashboard .legend{min-height:35px;font-size:13px;font-weight:600;color:#4a6078;background:#edf2f8;border-block:1px solid #e0e8f0}
.tr-dashboard .record{min-width:0}
.tr-dashboard .record+.record{border-top:1px solid #e5ebf3}
.tr-dashboard .record:last-child:not([open])>.line{border-radius:0 0 14px 14px}
.tr-dashboard .line{min-height:48px;line-height:1.25;font-size:15px;color:var(--ink);font-variant-numeric:tabular-nums}
.tr-dashboard .record[open]>.line{background:#eaf2ff;box-shadow:inset 3px 0 0 var(--blue)}
.tr-dashboard .identity{display:flex;align-items:center;gap:8px;min-width:0;white-space:nowrap}
.tr-dashboard .name{min-width:0;text-overflow:ellipsis;white-space:nowrap;overflow:hidden;font-weight:650}
.tr-dashboard .suffix{font-size:13px;color:#566b83;white-space:nowrap;flex:none;font-weight:500;font-variant-numeric:tabular-nums}
.tr-dashboard .badge{display:inline-flex;white-space:nowrap;align-items:center;justify-self:start;font-weight:650;font-size:13px;padding:4px 8px;border-radius:7px;color:#174f90;background:#e9f1fd}
.tr-dashboard .badge.online:before{content:'';width:6px;height:6px;border-radius:50%;background:#0b7854;margin-right:5px}
.tr-dashboard :is(.badge.online,.badge.active){color:#086046;background:#def5eb}
.tr-dashboard .badge.offline{color:#435975;background:#eaf0f8}
.tr-dashboard .badge.expired{color:#954012;background:#fff0e3}
.tr-dashboard :is(.badge.banned,.badge.disabled){color:#a22036;background:#fce7ea}
.tr-dashboard .date-long{display:block}
.tr-dashboard .date-short{display:none}
.tr-dashboard .end-date,.tr-dashboard .other-date{white-space:nowrap;color:#253f5c;font-size:14px}
.tr-dashboard .other-date{color:#536880}
.tr-dashboard .legend .last-col{display:flex;align-items:center;gap:5px}
.tr-dashboard .record-body{padding:14px var(--side);background:#f9fbfe;overflow-wrap:anywhere}
.tr-dashboard .record:last-child .record-body{border-radius:0 0 14px 14px}
.tr-dashboard .record-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:0}
.tr-dashboard .record-fields>div{min-width:0;overflow-wrap:anywhere}
.tr-dashboard .record-fields dt{font-size:13px;font-weight:550;color:var(--muted)}
.tr-dashboard .record-fields dd{margin-top:2px;font-size:14px;color:var(--ink)}
.tr-dashboard .record-fields code{display:block}
.tr-dashboard .device-actions{padding-top:12px;margin-top:14px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;border-top:1px solid var(--line)}
.tr-dashboard .device-actions form,.tr-dashboard .device-actions label{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.tr-dashboard .device-actions label{min-width:0;font-size:14px}
.tr-dashboard .device-actions input{width:78px}
.tr-dashboard .key-list{max-height:min(60vh,460px);overflow:auto;overscroll-behavior:contain}
.tr-dashboard .key-list .legend{position:sticky;top:0}
.tr-dashboard .key-list .record-body code{font-size:17px;font-weight:700}
.tr-dashboard .key-list .end-date{text-overflow:ellipsis;overflow:hidden}
.tr-dashboard .key-list .bar-actions{padding:10px 0 0}
.tr-dashboard .copy-result:not(:empty){position:fixed;z-index:50;left:50%;transform:translateX(-50%);bottom:16px;background:#102035;color:white;border-radius:10px;padding:12px 18px;width:max-content;max-width:90vw}
.tr-dashboard .body-note{margin-top:10px}
.tr-dashboard .footer-note{font-size:13px;margin:6px var(--side) 14px}
.tr-dashboard .foot-controls{border-top:1px solid var(--line);padding:10px var(--side);font-size:14px}
.tr-dashboard .inside .toolbar{margin-top:12px}
.tr-dashboard .inside p+p{margin-top:6px}
.tr-dashboard .show-small{display:none}
.tr-dashboard .inline-disclosure summary{display:flex;align-items:center;gap:4px;font-size:14px;color:var(--blue)}
.tr-dashboard .inline-disclosure p{padding-bottom:10px}
.tr-dashboard .inline-disclosure[open] .i-arrow{transform:rotate(90deg)}
.tr-dashboard .inline-disclosure{font-size:14px}
.tr-dashboard [role=alert]:not(:empty){margin:10px var(--side);color:#9e1c35;font-weight:650;overflow-wrap:anywhere}
.tr-dashboard .visually-hidden{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.tr-dashboard [hidden]{display:none!important}
@media(max-width:800px){
  .tr-dashboard{--slots:minmax(0,1fr) 98px 124px 17px;--gap:10px;--side:14px}
  .tr-dashboard .other-date{display:none}
  .tr-dashboard .record-fields{grid-template-columns:repeat(2,minmax(0,1fr))}
  .tr-dashboard .stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .tr-dashboard .device-actions{gap:10px}
}
@media(max-width:570px){
  .tr-dashboard{--slots:minmax(0,1fr) 85px 63px 16px;--gap:7px;--side:12px}
  .tr-dashboard .page-title{margin-bottom:12px}
  .tr-dashboard .page-title h1{font-size:23px}
  .tr-dashboard .panel{margin-bottom:12px}
  .tr-dashboard .new-key summary{padding:0 13px}
  .tr-dashboard .identity{gap:4px}
  .tr-dashboard .name{font-size:14px}
  .tr-dashboard .badge{font-size:12px;padding:4px 6px}
  .tr-dashboard .suffix{font-size:12px}
  .tr-dashboard .date-short{display:block}
  .tr-dashboard .date-long{display:none}
  .tr-dashboard .line{min-height:46px}
  .tr-dashboard .legend{font-size:12px}
  .tr-dashboard .end-date{font-size:13px;font-weight:550}
  .tr-dashboard .stats :is(button,.metric){font-size:13px;padding:7px 9px}
  .tr-dashboard .toolbar .presets,.tr-dashboard .toolbar .primary{flex:1 1 100%}
  .tr-dashboard .toolbar .presets button{flex:1;padding-inline:5px}
  .tr-dashboard .filter-wrap .toolbar>*{flex:1 1 43%;padding-inline:6px}
  .tr-dashboard .device-actions form{width:100%;display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .tr-dashboard .device-actions form label{justify-content:space-between;grid-column:1/-1}
  .tr-dashboard .device-actions button{padding-inline:4px}
  .tr-dashboard .record-fields{gap:10px}
  .tr-dashboard .record-fields>div:first-child{grid-column:1/-1}
  .tr-dashboard .hide-small{display:none}
  .tr-dashboard .show-small{display:inline}
  .tr-dashboard .searchbar input{padding-inline:10px}
}
@media(max-width:400px){
  .tr-dashboard{--slots:minmax(0,1fr) 73px 54px 15px;--gap:5px;--side:10px}
  .tr-dashboard .page-title h1{font-size:21px}
  .tr-dashboard .badge{padding:4px 5px}
  .tr-dashboard .line .i-arrow{width:14px}
  .tr-dashboard .searchbar{gap:6px}
  .tr-dashboard .searchbar input{padding-inline:8px}
  .tr-dashboard .record-fields dd,.tr-dashboard .record-fields code{font-size:13px}
  .tr-dashboard .new-key summary{padding:0 11px}
}
@media(max-width:355px){
  .tr-dashboard{--side:8px;--gap:4px}
  .tr-dashboard .identity{gap:2px}
  .tr-dashboard .name{font-size:13px}
  .tr-dashboard .page-title h1{font-size:20px;max-width:calc(100% - 132px)}
}
</style>`;
