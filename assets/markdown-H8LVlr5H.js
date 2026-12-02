import{nt as e}from"./shell-BeDNUjDg.js";var t=e({markdownDocument:()=>o}),n=e=>String(e).replace(/[&<>"']/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`})[e]);function r(e){let t=n(e);return t=t.replace(/`([^`]+)`/g,`<code>$1</code>`),t=t.replace(/\*\*([^*]+)\*\*/g,`<strong>$1</strong>`),t=t.replace(/(^|[\s(])\*([^*\n]+)\*/g,`$1<em>$2</em>`),t=t.replace(/(^|[\s(])_([^_\n]+)_/g,`$1<em>$2</em>`),t=t.replace(/~~([^~]+)~~/g,`<del>$1</del>`),t=t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,`<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>`),t}function i(e){let t=String(e).replace(/\r\n/g,`
`).split(`
`),i=[],a=!1,o=[],s=null,c=!1,l=()=>{s&&=(i.push(`</${s}>`),null)},u=()=>{c&&=(i.push(`</tbody></table>`),!1)};for(let e of t){let t=e;if(/^```/.test(t.trim())){a?(i.push(`<pre><code>${n(o.join(`
`))}</code></pre>`),o=[],a=!1):(l(),u(),a=!0);continue}if(a){o.push(t);continue}if(!t.trim()){l(),u();continue}let d=t.match(/^(#{1,6})\s+(.*)$/);if(d){l(),u();let e=d[1].length;i.push(`<h${e}>${r(d[2])}</h${e}>`);continue}if(/^\s*([-*_])\1{2,}\s*$/.test(t)){l(),u(),i.push(`<hr />`);continue}if(/^\s*>/.test(t)){l(),u(),i.push(`<blockquote>${r(t.replace(/^\s*>\s?/,``))}</blockquote>`);continue}let f=t.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);if(f){s!==`ul`&&(l(),i.push(`<ul class="task-list">`),s=`ul`),i.push(`<li class="task"><span class="box${f[1].toLowerCase()===`x`?` checked`:``}"></span>${r(f[2])}</li>`);continue}let p=t.match(/^\s*\d+\.\s+(.*)$/);if(p){s!==`ol`&&(l(),u(),i.push(`<ol>`),s=`ol`),i.push(`<li>${r(p[1])}</li>`);continue}let m=t.match(/^\s*[-*+]\s+(.*)$/);if(m)s!==`ul`&&(l(),u(),i.push(`<ul>`),s=`ul`),i.push(`<li>${r(m[1])}</li>`);else if(/^\s*\|.*\|\s*$/.test(t)){let e=t.trim().replace(/^\||\|$/g,``).split(`|`).map(e=>e.trim());if(/^[-: ]+$/.test(e.join(``)))continue;c||=(l(),i.push(`<table><tbody>`),!0),i.push(`<tr>${e.map(e=>`<td>${r(e)}</td>`).join(``)}</tr>`)}else l(),u(),i.push(`<p>${r(t)}</p>`)}return a&&i.push(`<pre><code>${n(o.join(`
`))}</code></pre>`),l(),u(),i.join(`
`)}var a=`
:root { color-scheme: dark; }
body {
  margin: 0; padding: 38px clamp(20px, 6vw, 72px) 80px;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  background: #08090f; color: #e6e8ff; line-height: 1.68; font-size: 15px;
}
h1, h2, h3, h4 { letter-spacing: -0.02em; line-height: 1.25; margin: 1.6em 0 .6em; }
h1 { font-size: 2em; background: linear-gradient(90deg,#a855f7,#22d3ee); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
h2 { font-size: 1.45em; border-bottom: 1px solid rgba(255,255,255,.08); padding-bottom: .3em; }
h3 { font-size: 1.16em; }
p { margin: .8em 0; color: #c9cef2; }
a { color: #22d3ee; }
code { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-size: .88em;
  background: rgba(255,255,255,.07); padding: .15em .42em; border-radius: 6px; }
pre { background: rgba(0,0,0,.45); border: 1px solid rgba(255,255,255,.08);
  padding: 14px 16px; border-radius: 12px; overflow: auto; }
pre code { background: none; padding: 0; }
blockquote { margin: 1em 0; padding: .2em 1em; border-left: 3px solid #a855f7; color: #a2a8c6; background: rgba(168,85,247,.07); border-radius: 0 10px 10px 0; }
ul, ol { padding-left: 1.4em; color: #c9cef2; }
li { margin: .3em 0; }
hr { border: 0; border-top: 1px solid rgba(255,255,255,.1); margin: 2em 0; }
table { border-collapse: collapse; margin: 1em 0; }
td { border: 1px solid rgba(255,255,255,.1); padding: 7px 12px; }
.task-list { list-style: none; padding-left: 0; }
.task .box { display: inline-block; width: 13px; height: 13px; margin-right: 9px;
  border: 1px solid rgba(255,255,255,.35); border-radius: 4px; vertical-align: -1px; }
.task .box.checked { background: #34d399; border-color: #34d399; }
`;function o(e){return`<!doctype html><html><head><meta charset="utf-8"><style>${a}</style></head><body>${i(e)}</body></html>`}export{t as n,i as r,o as t};