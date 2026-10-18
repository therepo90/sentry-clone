/**
 * Dashboard stylesheet (light theme). Palette: paper white, ink blue-black text, cobalt for links and
 * selection, one "lamp" yellow accent (logo, active project), level colors for errors/warnings/info.
 */
export class DashboardStyles {
  public static readonly CSS = `
:root{
  --paper:#ffffff;--canvas:#f5f6f8;--line:#e2e5eb;--line-2:#eceef2;
  --ink:#1c2333;--ink-2:#454f63;--muted:#77809a;
  --cobalt:#2f5bea;--cobalt-ink:#2448c4;--cobalt-soft:#edf2ff;--lamp:#ffc83d;
  --fatal:#a3152a;--error:#e0384a;--error-soft:#fdeeef;--warning:#c27803;--warning-soft:#fff5e1;
  --info:#0f7f8c;--info-soft:#e4f5f6;--debug:#77809a;--ok:#1d8a4e;--ok-soft:#e5f6ec;
  --sans:"Instrument Sans",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;
  --mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --r:8px;--shadow:0 1px 2px rgba(28,35,51,.06),0 1px 1px rgba(28,35,51,.04);
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 var(--sans);font-feature-settings:"tnum" 1}
a{color:var(--cobalt);text-decoration:none}a:hover{color:var(--cobalt-ink);text-decoration:underline}
:focus-visible{outline:2px solid var(--cobalt);outline-offset:2px;border-radius:4px}
code,pre{font-family:var(--mono);font-size:13px}
h1,h2,h3{margin:0;font-weight:650;letter-spacing:-.01em}
h1{font-size:26px;line-height:1.2}h2{font-size:18px}h3{font-size:14px;margin-bottom:10px}
p{margin:0}.muted{color:var(--muted)}.tiny{font-size:12px}.small-print{font-size:13px;color:var(--ink-2);margin-top:6px}

/* shell */
.app{display:grid;grid-template-columns:240px minmax(0,1fr);min-height:100vh}
.side{background:var(--canvas);border-right:1px solid var(--line);padding:18px 12px;position:sticky;top:0;height:100vh;overflow-y:auto}
.brand{display:flex;align-items:center;gap:10px;padding:4px 8px 18px;color:var(--ink);font-weight:700;font-size:17px;letter-spacing:-.02em}
.brand:hover{text-decoration:none;color:var(--ink)}
.nav-group{display:flex;flex-direction:column;gap:2px;padding-bottom:14px;margin-bottom:14px;border-bottom:1px solid var(--line)}
.nav-group:last-child{border-bottom:0}
.nav-head{padding:6px 10px;color:var(--ink-2);font-weight:600;font-size:13px;border-radius:6px}
.nav-head.on,.nav-head:hover{background:var(--paper);color:var(--ink);text-decoration:none}
.nav-item{display:flex;align-items:center;gap:9px;padding:6px 10px;border-radius:6px;color:var(--ink-2);font-size:14px;position:relative}
.nav-item:hover{background:var(--paper);color:var(--ink);text-decoration:none}
.nav-item.on{background:var(--paper);color:var(--ink);font-weight:600;box-shadow:var(--shadow)}
.nav-item.on::before{content:"";position:absolute;left:-12px;top:7px;bottom:7px;width:3px;border-radius:0 3px 3px 0;background:var(--lamp)}
.nav-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nav-n{font-size:12px;color:var(--muted)}.nav-empty{padding:6px 10px;font-size:13px;color:var(--muted)}
.main{min-width:0;display:flex;flex-direction:column}
.topbar{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:14px 32px;border-bottom:1px solid var(--line-2);font-size:14px}
.crumbs{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}.crumbs span[aria-current]{color:var(--ink);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:420px}
.crumb-sep{color:var(--line)}.updated{color:var(--muted);font-size:13px;white-space:nowrap}
.content{padding:28px 32px 56px;max-width:1360px;width:100%}

/* common */
.page-head{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;margin-bottom:22px;flex-wrap:wrap}
.lede{color:var(--ink-2);margin-top:6px;max-width:72ch}
.title-row{display:flex;gap:14px;align-items:center}
.pmark{--h:220;display:inline-grid;place-items:center;width:30px;height:30px;border-radius:8px;flex:none;
  background:hsl(var(--h) 70% 94%);color:hsl(var(--h) 55% 32%);font-weight:700;font-size:14px}
.pmark.big{width:46px;height:46px;border-radius:12px;font-size:20px}.pmark.tiny{width:20px;height:20px;border-radius:5px;font-size:11px}
.btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border:1px solid var(--line);border-radius:var(--r);background:var(--paper);
  color:var(--ink);font:500 14px var(--sans);cursor:pointer;box-shadow:var(--shadow)}
.btn:hover{border-color:#cfd4dd;text-decoration:none;color:var(--ink)}
.panel{background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:18px 20px;margin-bottom:16px}
.code{background:var(--canvas);border:1px solid var(--line-2);border-radius:var(--r);padding:12px 14px;margin:8px 0 0;overflow-x:auto;white-space:pre;line-height:1.55}
.code.tiny{font-size:12px;padding:8px 10px;white-space:pre-wrap;word-break:break-word}
.empty-state{border:1px dashed var(--line);border-radius:14px;padding:44px 28px;text-align:center;color:var(--ink-2)}
.empty-state h2{margin-bottom:8px;color:var(--ink)}.empty-state p{max-width:60ch;margin:0 auto}.empty-state .code{text-align:left;max-width:720px;margin:16px auto 0}
.empty-state.slim{padding:22px}
.section-title{margin:28px 0 12px}
.dot{width:8px;height:8px;border-radius:50%;display:inline-block;background:var(--debug)}
.lvl-fatal .dot,.dot.lvl-fatal{background:var(--fatal)}.dot.lvl-error{background:var(--error)}.dot.lvl-warning{background:var(--warning)}.dot.lvl-info{background:var(--info)}

/* projects */
.pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}
.pcard{display:flex;flex-direction:column;gap:14px;padding:18px 20px;border:1px solid var(--line);border-radius:14px;color:var(--ink);background:var(--paper)}
.pcard:hover{text-decoration:none;color:var(--ink);border-color:#c9cfda;box-shadow:0 4px 14px rgba(28,35,51,.07)}
.pcard-head{display:flex;gap:12px;align-items:center}.pcard-name{display:block;font-weight:650;font-size:16px}.pcard-slug{display:block;color:var(--muted);font-size:13px}
.pcard-chart{width:100%;height:56px}
.pcard-stats{display:flex;gap:16px;flex-wrap:wrap;font-size:14px;color:var(--ink-2)}.pcard-stats b{color:var(--ink);font-size:16px}
.pcard-mail{font-size:13px;color:var(--muted);border-top:1px solid var(--line-2);padding-top:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
svg .bar{fill:var(--cobalt)}svg .bar.zero{fill:var(--line)}

/* filters */
.setup{position:relative}.setup>summary{list-style:none}.setup>summary::-webkit-details-marker{display:none}
.setup[open]>summary{background:var(--cobalt-soft);border-color:#c8d5ff}
.setup-body{position:absolute;right:0;top:calc(100% + 8px);z-index:5;width:min(640px,90vw);background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:16px 18px;box-shadow:0 12px 32px rgba(28,35,51,.14)}
.setup-body label{display:block;font-size:13px;font-weight:600;color:var(--ink-2);margin:12px 0 0}.setup-body label:first-child{margin-top:0}
.copy{display:flex;gap:8px;margin-top:6px}.copy input{flex:1;min-width:0;font:13px var(--mono);padding:7px 10px;border:1px solid var(--line);border-radius:var(--r);background:var(--canvas);color:var(--ink)}
.filters{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px}
.search{flex:1 1 320px;min-width:0;padding:9px 12px 9px 36px;border:1px solid var(--line);border-radius:var(--r);font:14px var(--sans);color:var(--ink);
  background:var(--paper) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%2377809a' stroke-width='2'%3E%3Ccircle cx='7' cy='7' r='5'/%3E%3Cpath d='m11 11 4 4'/%3E%3C/svg%3E") 12px 50% no-repeat}
.search:focus,select:focus{border-color:var(--cobalt);outline:none;box-shadow:0 0 0 3px var(--cobalt-soft)}
select{padding:9px 32px 9px 12px;border:1px solid var(--line);border-radius:var(--r);font:14px var(--sans);color:var(--ink);background:var(--paper);cursor:pointer}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border:1px solid var(--line);border-radius:999px;font-size:13px;color:var(--ink-2);background:var(--paper)}
.chip:hover{text-decoration:none;color:var(--ink);border-color:#cfd4dd}.chip.on{background:var(--ink);border-color:var(--ink);color:#fff}.chip-n{color:var(--muted)}.chip.on .chip-n{color:#c9cfdc}

/* issue list */
.ilist{border:1px solid var(--line);border-radius:12px;overflow:hidden}
.ilist ul{list-style:none;margin:0;padding:0}
.ilist-head,.irow{display:grid;grid-template-columns:minmax(0,1fr) 150px 80px 104px;gap:16px;align-items:center;padding:0 18px}
.ilist-head{background:var(--canvas);border-bottom:1px solid var(--line);font-size:13px;color:var(--muted);font-weight:500;height:40px}
.irow{border-bottom:1px solid var(--line-2);min-height:72px;position:relative;border-left:3px solid var(--debug)}
.irow:last-child{border-bottom:0}.irow:hover{background:#fafbfc}
.irow.lvl-fatal{border-left-color:var(--fatal)}.irow.lvl-error{border-left-color:var(--error)}.irow.lvl-warning{border-left-color:var(--warning)}.irow.lvl-info{border-left-color:var(--info)}
.ilist-head{border-left:3px solid transparent}
.irow-main{display:flex;flex-direction:column;gap:4px;padding:14px 0;color:var(--ink);min-width:0}
.irow-main:hover{text-decoration:none;color:var(--ink)}.irow-main:hover b{color:var(--cobalt)}
.irow-title{display:flex;gap:8px;align-items:baseline;min-width:0;font-size:15px}
.irow-title b{font-weight:650;flex:none;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.irow-value{color:var(--ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.irow-meta{display:flex;gap:14px;align-items:center;font-size:13px;color:var(--muted);min-width:0;flex-wrap:wrap}
.culprit{font-size:12.5px;color:var(--ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:520px}
.culprit.big{display:block;font-size:13.5px;margin-top:8px;max-width:none;white-space:normal;word-break:break-all}
.irow-chart{display:flex;align-items:center}.spark{width:150px;height:30px}
.irow-num{text-align:right;font-size:15px}.irow-when{text-align:right;font-size:13px;color:var(--ink-2)}
.ilist-head .irow-num,.ilist-head .irow-when{text-align:right}
.mail{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:500;padding:1px 8px;border-radius:999px;white-space:nowrap}
.mail::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.mail-sent{background:var(--ok-soft);color:var(--ok)}.mail-pending{background:var(--warning-soft);color:var(--warning)}
.mail-failed{background:var(--error-soft);color:var(--error)}.mail-skipped{background:var(--canvas);color:var(--muted)}
.pager{display:flex;gap:14px;align-items:center;justify-content:center;margin-top:18px;font-size:14px}

/* issue page */
.issue-head{padding:4px 0 22px;margin-bottom:22px;border-bottom:1px solid var(--line-2)}
.issue-badges{display:flex;gap:8px;align-items:center;margin-bottom:12px}
.level{font-size:12px;font-weight:600;padding:2px 9px;border-radius:6px;background:var(--canvas);color:var(--debug)}
.level.lvl-fatal{background:var(--fatal);color:#fff}.level.lvl-error{background:var(--error-soft);color:var(--error)}
.level.lvl-warning{background:var(--warning-soft);color:var(--warning)}.level.lvl-info{background:var(--info-soft);color:var(--info)}
.issue-title{font-size:30px;line-height:1.2;display:flex;flex-direction:column;gap:6px;max-width:1000px;word-break:break-word}
.issue-type{font-weight:700;letter-spacing:-.02em}.issue-value{font-weight:400;color:var(--ink-2);font-size:22px;letter-spacing:-.01em}
.issue-grid{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:24px;align-items:start}
.issue-side .panel{padding:16px 18px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.stat{display:flex;flex-direction:column}.stat-n{font-size:26px;font-weight:650;letter-spacing:-.02em;line-height:1.1}
.stat-n.small{font-size:16px;line-height:1.6}.stat-l{font-size:12px;color:var(--muted)}
.chart-fig{grid-column:1/-1;margin:6px 0 0}.issue-chart{width:100%;height:64px;display:block}
.chart-fig figcaption{display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-top:4px}
.event-head{display:flex;justify-content:space-between;gap:18px;flex-wrap:wrap;align-items:flex-start}
.event-id{display:flex;flex-direction:column;gap:2px}.event-id code{font-size:12px}
.facts{display:flex;flex-wrap:wrap;gap:6px 26px;margin:0}.facts div{display:flex;flex-direction:column}
.facts dt{font-size:12px;color:var(--muted)}.facts dd{margin:0;font-size:14px}
.exc{font-size:16px;display:flex;gap:8px;flex-wrap:wrap;align-items:baseline;margin-bottom:14px}.exc span{color:var(--ink-2);word-break:break-word}
.frames{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.frame{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;padding:10px 14px;border-bottom:1px solid var(--line-2);font-family:var(--mono);font-size:13px}
.frames>li:last-child,.frame-fold ol>li:last-child{border-bottom:0}
.frame-fn{font-weight:500;color:var(--ink)}.frame-file{color:var(--ink-2);word-break:break-all}.frame-pos{color:var(--muted)}
.frame.in-app{background:var(--paper)}.frame.top{background:var(--cobalt-soft);box-shadow:inset 3px 0 0 var(--cobalt)}
.frame.lib{background:var(--canvas)}.frame.lib .frame-fn,.frame.lib .frame-file{color:var(--muted)}
.frame-code{flex-basis:100%;color:var(--ink);background:var(--canvas);border-radius:6px;padding:4px 8px}
.frame-fold{border-bottom:1px solid var(--line-2);background:var(--canvas)}.frame-fold summary{padding:8px 14px;font-size:13px;color:var(--muted);cursor:pointer}
.frame-fold ol{list-style:none;margin:0;padding:0;border-top:1px solid var(--line-2)}
.raw{margin-top:12px}.raw summary,details>summary{cursor:pointer;color:var(--cobalt);font-size:13px}
.message{white-space:pre-wrap;word-break:break-word}
.request{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.request code{word-break:break-all}
.method{font:600 12px var(--mono);background:var(--ink);color:#fff;padding:2px 8px;border-radius:5px}
.kv{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 18px;margin:0;font-size:14px}.kv dt{color:var(--muted)}.kv dd{margin:0;word-break:break-word}
.tagline{display:flex;flex-wrap:wrap;gap:8px}
.tag{display:inline-flex;border:1px solid var(--line);border-radius:7px;overflow:hidden;font-size:13px}
.tag-k{background:var(--canvas);color:var(--ink-2);padding:3px 9px;border-right:1px solid var(--line)}.tag-v{padding:3px 9px}
.extra{margin-bottom:10px}.extra-k{font-size:13px;font-weight:600;color:var(--ink-2)}
.events{list-style:none;margin:0;padding:0;max-height:300px;overflow-y:auto}
.events a{display:flex;justify-content:space-between;gap:10px;padding:7px 10px;border-radius:7px;font-size:13px;color:var(--ink)}
.events a:hover{background:var(--canvas);text-decoration:none}.events li.on a{background:var(--cobalt-soft);font-weight:600}
.events .muted{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tagsum{margin-bottom:12px}.tagsum-k{font-size:13px;font-weight:600;margin-bottom:4px}
.tagsum-row{position:relative;display:flex;justify-content:space-between;gap:10px;font-size:12.5px;padding:3px 8px;border-radius:5px;overflow:hidden;margin-bottom:2px}
.tagsum-bar{position:absolute;inset:0 auto 0 0;background:var(--cobalt-soft)}.tagsum-v,.tagsum-p{position:relative}
.tagsum-v{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tagsum-p{color:var(--muted)}
.mailtext{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:14px}

/* queue */
.qgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:16px}
.qstates{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
.qstate{display:flex;flex-direction:column;padding:10px;border-radius:8px;background:var(--canvas)}
.qstate.zero{opacity:.55}.qstate.st-failed:not(.zero){background:var(--error-soft);color:var(--error)}
.qstate.st-retry:not(.zero){background:var(--warning-soft);color:var(--warning)}.qstate.st-active:not(.zero){background:var(--cobalt-soft);color:var(--cobalt)}
.plist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.prow{border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.prow-head{display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-size:14px}
.state{font-size:12px;font-weight:600;padding:2px 8px;border-radius:6px}.state.st-failed{background:var(--error-soft);color:var(--error)}
.state.st-retry{background:var(--warning-soft);color:var(--warning)}.err{color:var(--fatal);max-height:220px}

@media (max-width:1100px){.issue-grid{grid-template-columns:1fr}.qgrid{grid-template-columns:1fr}}
@media (max-width:860px){
  .app{grid-template-columns:1fr}.side{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)}
  .nav{display:flex;gap:10px;flex-wrap:wrap}.nav-group{border:0;margin:0;padding:0;flex-direction:row;flex-wrap:wrap}
  .nav-item.on::before{display:none}.topbar,.content{padding-left:16px;padding-right:16px}
  .ilist-head{display:none}.irow{grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:0 14px}
  .irow-chart{display:none}.irow-when{grid-column:2}.irow-num{grid-row:1;grid-column:2;align-self:end}
  .qstates{grid-template-columns:repeat(3,1fr)}.issue-title{font-size:24px}.issue-value{font-size:18px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;
}
