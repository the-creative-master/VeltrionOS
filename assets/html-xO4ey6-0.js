import{$ as e,Z as t,c as n,v as r}from"./shell-zpQptQYk.js";var i=e({runHtmlFile:()=>c}),a=`allow-scripts allow-forms allow-modals allow-popups allow-downloads`;function o(e){return`/vfs${r(e)}`}function s({src:e,srcdoc:n,title:r=`Preview`,sameOrigin:i=!1}){let o=t(`iframe`,{class:`iframe-preview`,sandbox:i?`${a} allow-same-origin`:a,title:r,referrerpolicy:`no-referrer`});return n&&(o.srcdoc=n),e&&(o.src=e),o}async function c({body:e,win:r,args:i}){let a=i?.path;if(!a){e.append(t(`div`,{class:`empty-state`},`No page to open`));return}let c=s({src:o(a),title:n(a)});return e.append(c),r.setTitle(`${n(a)} — preview`),()=>c.remove()}function l(e){let t=`<script>
    (function () {
      const send = (level, args) => parent.postMessage({ __veltrion: "console", level, text: args.map(a => {
        try { return typeof a === "object" ? JSON.stringify(a) : String(a); } catch { return String(a); }
      }).join(" ") }, "*");
      ["log", "info", "warn", "error"].forEach((level) => {
        const original = console[level].bind(console);
        console[level] = (...args) => { send(level === "error" ? "err" : "out", args); original(...args); };
      });
      window.addEventListener("error", (event) => send("err", [event.message]));
    })();
  <\/script>`;return/<head[^>]*>/i.test(e)?e.replace(/<head[^>]*>/i,e=>e+t):t+e}export{o as a,c as i,i as n,l as r,s as t};