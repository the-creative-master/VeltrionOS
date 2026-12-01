/**
 * A deliberately small markdown renderer: headings, emphasis, code, lists,
 * tables, quotes, links and task boxes. No dependency, no XSS (everything is
 * escaped before any markup is added).
 */
const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

function inline(text) {
  let output = escapeHtml(text);
  output = output.replace(/`([^`]+)`/g, "<code>$1</code>");
  output = output.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  output = output.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  output = output.replace(/(^|[\s(])_([^_\n]+)_/g, "$1<em>$2</em>");
  output = output.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  output = output.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return output;
}

export function renderMarkdown(source) {
  const lines = String(source).replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inCode = false;
  let codeBuffer = [];
  let listType = null;
  let inTable = false;

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };
  const closeTable = () => {
    if (inTable) {
      out.push("</tbody></table>");
      inTable = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine;
    if (/^```/.test(line.trim())) {
      if (inCode) {
        out.push(`<pre><code>${escapeHtml(codeBuffer.join("\n"))}</code></pre>`);
        codeBuffer = [];
        inCode = false;
      } else {
        closeList();
        closeTable();
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuffer.push(line);
      continue;
    }

    if (!line.trim()) {
      closeList();
      closeTable();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      closeList();
      closeTable();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      closeList();
      closeTable();
      out.push("<hr />");
      continue;
    }

    if (/^\s*>/.test(line)) {
      closeList();
      closeTable();
      out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ""))}</blockquote>`);
      continue;
    }

    const task = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);
    if (task) {
      if (listType !== "ul") {
        closeList();
        out.push('<ul class="task-list">');
        listType = "ul";
      }
      out.push(
        `<li class="task"><span class="box${task[1].toLowerCase() === "x" ? " checked" : ""}"></span>${inline(task[2])}</li>`,
      );
      continue;
    }

    const ordered = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ordered) {
      if (listType !== "ol") {
        closeList();
        closeTable();
        out.push("<ol>");
        listType = "ol";
      }
      out.push(`<li>${inline(ordered[1])}</li>`);
      continue;
    }

    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    if (bullet) {
      if (listType !== "ul") {
        closeList();
        closeTable();
        out.push("<ul>");
        listType = "ul";
      }
      out.push(`<li>${inline(bullet[1])}</li>`);
      continue;
    }

    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
      if (/^[-: ]+$/.test(cells.join(""))) continue;
      if (!inTable) {
        closeList();
        out.push("<table><tbody>");
        inTable = true;
      }
      out.push(`<tr>${cells.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`);
      continue;
    }

    closeList();
    closeTable();
    out.push(`<p>${inline(line)}</p>`);
  }

  if (inCode) out.push(`<pre><code>${escapeHtml(codeBuffer.join("\n"))}</code></pre>`);
  closeList();
  closeTable();
  return out.join("\n");
}

export const MARKDOWN_STYLE = `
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
`;

export function markdownDocument(source) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${MARKDOWN_STYLE}</style></head><body>${renderMarkdown(source)}</body></html>`;
}
