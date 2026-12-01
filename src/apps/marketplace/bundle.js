/**
 * Single-file bundler.
 *
 * Imported repositories are written as whole trees, but plenty of real repos
 * cannot boot from a tree: they import CSS from JS (Vite), import bare npm
 * packages, or spread one page across dozens of modules. This module walks the
 * *reachable* graph from an entry page and flattens it into one self-contained
 * index.html: stylesheets inline, ES modules resolved to data: URLs, images and
 * fonts as base64, assets fetched by string literal embedded as well.
 *
 * The output has no relative references left, so it runs from anywhere —
 * a single file, a zip, or a `file://` tab.
 */
import { BASE } from "../../core/public-url.js";

const JS_TEXT = /\.(m?js|cjs|jsx?)$/i;
const CSS_TEXT = /\.css$/i;
const JSON_TEXT = /\.(json|webmanifest)$/i;

const MIME = {
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  cjs: "text/javascript",
  json: "application/json",
  webmanifest: "application/manifest+json",
  map: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  eot: "application/vnd.ms-fontobject",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm",
  wasm: "application/wasm",
  txt: "text/plain",
  xml: "application/xml",
  csv: "text/csv",
};

const TEXTUAL = /^(text\/|application\/(json|javascript|manifest\+json|xml)|image\/svg)/;
const DEFAULT_LIMITS = { maxAsset: 8 * 1024 * 1024, maxTotal: 40 * 1024 * 1024 };

const dirOf = (path) => {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
};

/** Resolve `ref` against `fromDir`, collapsing . and .. — null when external. */
/* Routes the service worker answers itself — never fetch or inline these. */
function isInternalRoute(ref) {
  const path = BASE !== "/" && ref.startsWith(BASE) ? `/${ref.slice(BASE.length)}` : ref;
  return path.startsWith("/appfs") || path.startsWith("/vfs");
}

export function resolveRef(fromDir, ref) {
  if (!ref) return null;
  const clean = String(ref).trim().split("#")[0].split("?")[0];
  if (!clean) return null;
  if (/^(https?:|data:|blob:|mailto:|javascript:|tel:|about:|\/\/)/i.test(clean)) return null;
  const base = clean.startsWith("/") ? "" : fromDir;
  const stack = base ? base.split("/") : [];
  for (const part of clean.replace(/^\//, "").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack.join("/");
}

const mimeFor = (path) => MIME[path.toLowerCase().split(".").pop()] || "application/octet-stream";

function toBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Normalised view of a files map: path → text | bytes. */
function makeReader(files) {
  const index = new Map();
  for (const [path, value] of Object.entries(files)) {
    index.set(path.replace(/^\.?\//, ""), value);
  }
  const lookup = (path) => {
    if (index.has(path)) return path;
    /* Authors mix case between imports and filenames; match loosely. */
    const lower = path.toLowerCase();
    for (const key of index.keys()) if (key.toLowerCase() === lower) return key;
    return null;
  };
  return {
    has: (path) => lookup(path) !== null,
    existing(path) {
      if (!path) return null;
      if (lookup(path)) return path;
      /* Vite/Next/CRA keep static files under public/ or static/ and address
         them from the site root, so a page asking for ./fonts/x.css means
         public/fonts/x.css in the repo. */
      for (const prefix of ["public/", "static/", "assets/"]) {
        if (lookup(prefix + path)) return prefix + path;
      }
      return null;
    },
    async read(path, as = "text") {
      const key = lookup(path);
      if (!key) return null;
      const value = index.get(key);
      if (typeof value === "string") return value;
      if (value && typeof value.text === "function") return as === "text" ? value.text() : value.arrayBuffer();
      if (value && typeof value.content === "string") return value.content;
      if (value && value.blob) return as === "text" ? value.blob.text() : value.blob.arrayBuffer();
      return null;
    },
  };
}

/**
 * Flatten a repo tree into one runnable document.
 * @param {Record<string, string | Blob>} files repo-relative path → contents
 * @param {string} entry entry page path (repo relative)
 * @param {{limits?: {maxAsset: number, maxTotal: number}}} [options]
 * @returns {Promise<{html: string, entry: string, inlined: number, bytes: number, missing: string[], externals: string[], cycles: string[], notes: string[]}>}
 */
export async function bundleApp(files, entry = "index.html", options = {}) {
  const limits = { ...DEFAULT_LIMITS, ...(options.limits || {}) };
  const reader = makeReader(files);
  const missing = new Set();
  const externals = new Set();
  const cycles = new Set();
  const notes = [];
  let inlined = 0;
  let total = 0;
  let inflated = 0;

  const assetCache = new Map();
  const locate = (fromDir, ref) => reader.existing(resolveRef(fromDir, ref));

  async function dataUrlFor(rawPath) {
    if (assetCache.has(rawPath)) return assetCache.get(rawPath);
    const path = reader.existing(rawPath);
    if (!path) {
      missing.add(rawPath);
      assetCache.set(rawPath, null);
      return null;
    }
    const mime = mimeFor(path);
    if (!reader.has(path)) {
      missing.add(path);
      assetCache.set(path, null);
      return null;
    }
    if (!TEXTUAL.test(mime)) {
      const buffer = await reader.read(path, "bytes");
      if (!buffer) {
        missing.add(path);
        return null;
      }
      if (buffer.byteLength > limits.maxAsset || total + buffer.byteLength > limits.maxTotal) {
        inflated += buffer.byteLength;
        assetCache.set(path, null);
        return null;
      }
      total += buffer.byteLength;
      inlined += 1;
      const url = `data:${mime};base64,${toBase64(new Uint8Array(buffer))}`;
      assetCache.set(path, url);
      return url;
    }
    let text = await reader.read(path, "text");
    if (text == null) {
      missing.add(path);
      return null;
    }
    if (CSS_TEXT.test(path)) text = await processCssBody(text, path, new Set(), []);
    total += text.length;
    inlined += 1;
    const url = `data:${mime};charset=utf-8,${encodeURIComponent(text)}`;
    assetCache.set(path, url);
    return url;
  }

  /* --------------------------------------------------------------- css --- */
  async function processCssBody(text, path, seen, urls) {
    const dir = dirOf(path);
    let css = text == null ? "" : text;
    if (text == null) {
      missing.add(path);
      return "";
    }
    css = css.replace(/@charset\s+[^;]+;/gi, "");

    const imports = [];
    css = css.replace(
      /@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?\s*([^;]*);/gi,
      (whole, quote, ref, media) => {
        imports.push({ ref, media: media.trim() });
        return `__VELTRION_IMPORT_${imports.length - 1}__`;
      },
    );

    for (const [index, item] of imports.entries()) {
      const target = locate(dir, item.ref);
      let replacement = "";
      if (target && !seen.has(target)) {
        seen.add(target);
        const body = await processCssBody(await reader.read(target, "text"), target, seen, urls);
        replacement = item.media ? `@media ${item.media} {\n${body}\n}` : body;
      } else if (target) {
        missing.add(item.ref);
      }
      css = css.replace(`__VELTRION_IMPORT_${index}__`, replacement);
    }

    const refs = [];
    css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, quote, ref) => {
      refs.push(ref.trim());
      return `url(__VELTRION_URL_${refs.length - 1}__)`;
    });

    for (const [index, ref] of refs.entries()) {
      const target = locate(dir, ref);
      const url = target ? await dataUrlFor(target) : null;
      css = css.replace(`__VELTRION_URL_${index}__`, url || ref);
    }

    urls.push(css);
    return css;
  }

  /* ---------------------------------------------------------------- js --- */
  const moduleUrls = new Map();
  const moduleStack = new Set();

  async function moduleUrl(path) {
    if (moduleUrls.has(path)) return moduleUrls.get(path);
    if (moduleStack.has(path)) {
      cycles.add(path);
      return null;
    }
    moduleStack.add(path);
    try {
      const source = await reader.read(path, "text");
      if (source == null) {
        missing.add(path);
        return null;
      }
      const out = await rewriteJs(source, dirOf(path), path);
      total += out.length;
      inlined += 1;
      const url = `data:text/javascript;charset=utf-8,${encodeURIComponent(out)}`;
      moduleUrls.set(path, url);
      return url;
    } finally {
      moduleStack.delete(path);
    }
  }

  /** A css file imported from JS becomes a tiny module that injects it once. */
  async function cssModuleUrl(path) {
    const key = `${path}::style`;
    if (moduleUrls.has(key)) return moduleUrls.get(key);
    const css = await processCssBody(await reader.read(path, "text"), path, new Set(), []);
    const code = `const css = ${JSON.stringify(css)};
const id = ${JSON.stringify(path)};
if (typeof document !== "undefined" && !document.querySelector('style[data-veltrion-css="' + id + '"]')) {
  const tag = document.createElement("style");
  tag.dataset.veltrionCss = id;
  tag.textContent = css;
  document.head.append(tag);
}
export default css;`;
    total += code.length;
    inlined += 1;
    const url = `data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`;
    moduleUrls.set(key, url);
    return url;
  }

  /** Resolve one import specifier to something a data: module can load. */
  async function specifierUrl(spec, fromDir) {
    if (/^(data:|blob:|https?:|\/\/)/i.test(spec)) {
      externals.add(spec);
      return null;
    }
    /* Bare package names live in node_modules, which a repo never ships. */
    if (!/^\.{0,2}\//.test(spec)) {
      externals.add(spec);
      return null;
    }
    const target = locate(fromDir, spec);
    if (!target) {
      missing.add(spec);
      return null;
    }
    if (CSS_TEXT.test(target)) return cssModuleUrl(target);
    if (JS_TEXT.test(target)) return moduleUrl(target);
    return dataUrlFor(target);
  }

  async function rewriteJs(source, fromDir, selfPath) {
    let code = source;

    /* new URL('./thing.png', import.meta.url) */
    const assetUrls = [];
    code = code.replace(
      /new\s+URL\(\s*(['"])([^'"]+)\1\s*,\s*import\.meta\.url\s*\)/g,
      (whole, quote, ref) => {
        assetUrls.push(ref);
        return `__VELTRION_ASSET_${assetUrls.length - 1}__`;
      },
    );
    for (const [index, ref] of assetUrls.entries()) {
      const target = locate(fromDir, ref);
      const url = target ? await dataUrlFor(target) : null;
      code = code.replace(
        `__VELTRION_ASSET_${index}__`,
        url ? `new URL(${JSON.stringify(url)})` : `new URL(${JSON.stringify(ref)}, import.meta.url)`,
      );
    }

    /* fetch("./data.json") — the file ships inside the bundle */
    const fetchUrls = [];
    code = code.replace(/\bfetch\s*\(\s*(['"])(\.{1,2}\/[^'"]+)\1\s*\)/g, (whole, quote, ref) => {
      fetchUrls.push(ref);
      return `__VELTRION_FETCH_${fetchUrls.length - 1}__`;
    });
    for (const [index, ref] of fetchUrls.entries()) {
      const target = locate(fromDir, ref);
      const url = target ? await dataUrlFor(target) : null;
      code = code.replace(
        `__VELTRION_FETCH_${index}__`,
        url ? `fetch(${JSON.stringify(url)})` : `fetch(${JSON.stringify(ref)})`,
      );
    }

    /* Static / side-effect / dynamic imports, found with a real scanner so
       strings and comments never look like module syntax. */
    const found = [];
    scanImports(code, (item) => found.push(item));
    /* Apply back-to-front so earlier offsets stay valid. */
    for (const item of [...found].reverse()) {
      const url = await specifierUrl(item.spec, fromDir);
      if (!url) continue;
      const payload = item.kind === "dynamic" ? `(${JSON.stringify(url)})` : JSON.stringify(url);
      const text = code.slice(item.start, item.end);
      code = code.slice(0, item.start) + item.lead + payload + code.slice(item.end);
      void text;
    }

    return code;
  }

  /* -------------------------------------------------------------- html --- */
  const entryPath = reader.has(entry) ? entry : "index.html";
  let html = await reader.read(entryPath, "text");
  if (html == null) throw new Error(`Entry page not found: ${entry}`);
  const baseDir = dirOf(entryPath);

  /* <link rel="stylesheet"> → <style> */
  const styleLinks = [];
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) return tag;
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) return tag;
    styleLinks.push({ href, media: /media\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] || "" });
    return `__VELTRION_STYLELINK_${styleLinks.length - 1}__`;
  });
  for (const [index, link] of styleLinks.entries()) {
    const target = locate(baseDir, link.href);
    let css = "";
    if (target) {
      css = await processCssBody(await reader.read(target, "text"), target, new Set(), []);
    } else {
      missing.add(link.href);
    }
    const wrapped = link.media && link.media !== "all" ? `<style media="${link.media}">${css}</style>` : `<style>${css}</style>`;
    html = html.replace(`__VELTRION_STYLELINK_${index}__`, wrapped);
  }

  /* inline <style> blocks get their url() inlined too */
  const styleBlocks = [];
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (whole, attrs, body) => {
    styleBlocks.push({ attrs, body });
    return `__VELTRION_STYLEBLOCK_${styleBlocks.length - 1}__`;
  });
  for (const [index, block] of styleBlocks.entries()) {
    const css = await processCssBody(block.body, joinPath(baseDir, `inline-${index}.css`), new Set(), []);
    html = html.replace(`__VELTRION_STYLEBLOCK_${index}__`, `<style${block.attrs}>${css}</style>`);
  }

  /* <script src> — modules become inline data-URL-driven bodies */
  const scriptTags = [];
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (whole, attrs, body) => {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    const isModule = /\btype\s*=\s*["']module["']/i.test(attrs);
    if (!src && !isModule) return whole; /* classic inline script stays verbatim */
    scriptTags.push({ attrs, body, src, isModule });
    return `__VELTRION_SCRIPT_${scriptTags.length - 1}__`;
  });
  for (const [index, item] of scriptTags.entries()) {
    const cleanAttrs = item.attrs.replace(/\s*(src|type|integrity|crossorigin|defer|async)\s*=\s*("[^"]*"|'[^']*'|\S+)/gi, "");
    let replacement;
    if (item.src) {
      const target = locate(baseDir, item.src);
      if (!target) {
        missing.add(item.src);
        replacement = whole; /* keep the tag so the missing file is visible */
      } else if (item.isModule || JS_TEXT.test(target)) {
        const code = await rewriteJs(await reader.read(target, "text"), dirOf(target), target);
        replacement = `<script type="module"${cleanAttrs}>${code}</script>`;
        inlined += 1;
      } else {
        const code = await reader.read(target, "text");
        replacement = `<script${cleanAttrs}>${code}</script>`;
        inlined += 1;
      }
    } else {
      const code = await rewriteJs(item.body, baseDir, entryPath);
      replacement = `<script${cleanAttrs}>${code}</script>`;
    }
    html = html.replace(`__VELTRION_SCRIPT_${index}__`, replacement || "");
  }

  /* media / icon / manifest references */
  const mediaTags = [];
  html = html.replace(/<(img|source|video|audio|track|input|link|a)\b[^>]*>/gi, (tag, name) => {
    if (!/\b(src|href|poster|srcset)\s*=/i.test(tag)) return tag;
    if (name.toLowerCase() === "a") {
      /* other pages cannot be flattened into this one — flag them */
      const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
      const target = href ? resolveRef(baseDir, href) : null;
      if (target && /\.html?$/i.test(target)) notes.push(`links to ${target} (not inlined — only the entry page is flattened)`);
      return tag;
    }
    mediaTags.push(tag);
    return `__VELTRION_MEDIA_${mediaTags.length - 1}__`;
  });
  for (const [index, tag] of mediaTags.entries()) {
    let out = tag;
    if (/rel\s*=\s*["']?manifest/i.test(tag)) {
      html = html.replace(`__VELTRION_MEDIA_${index}__`, "");
      continue;
    }
    if (/rel\s*=\s*["']?(modulepreload|preload|prefetch|dns-prefetch|preconnect)/i.test(tag)) {
      const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
      const target = href ? locate(baseDir, href) : null;
      /* Preloads are pointless once everything is inline. */
      html = html.replace(`__VELTRION_MEDIA_${index}__`, target ? "" : tag);
      continue;
    }
    const attrs = [...tag.matchAll(/\b(src|href|poster)\s*=\s*["']([^"']+)["']/gi)];
    for (const [, attr, ref] of attrs) {
      const target = locate(baseDir, ref);
      if (!target) continue;
      const url = await dataUrlFor(target);
      if (!url) {
        missing.add(ref);
        continue;
      }
      out = out.replace(new RegExp(`\\b${attr}\\s*=\\s*["']${escapeRegex(ref)}["']`, "i"), `${attr}="${url}"`);
    }
    const srcset = /srcset\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (srcset) {
      const parts = [];
      for (const item of srcset.split(",")) {
        const [ref, ...descriptor] = item.trim().split(/\s+/);
        const target = resolveRef(baseDir, ref);
        const url = target ? await dataUrlFor(target) : null;
        parts.push([url || ref, ...descriptor].join(" "));
      }
      out = out.replace(/srcset\s*=\s*["'][^"']+["']/i, `srcset="${parts.join(", ")}"`);
    }
    html = html.replace(`__VELTRION_MEDIA_${index}__`, out);
  }

  /* Nothing relative should survive; report it instead of shipping a dud. */
  for (const match of html.matchAll(/\b(?:src|href|poster|action)\s*=\s*["'](?!data:|#|https?:|\/\/|mailto:|javascript:)([^"']+)["']/gi)) {
    const ref = match[1];
    if (isInternalRoute(ref)) continue;
    const target = locate(baseDir, ref);
    if (target) {
      const url = await dataUrlFor(target);
      if (url) html = html.replace(match[0], match[0].replace(ref, url));
    } else if (target) {
      missing.add(ref);
    }
  }

  if (externals.size) {
    notes.push(`${externals.size} bare import(s) left as-is (needs the network or node_modules): ${[...externals].slice(0, 4).join(", ")}`);
  }
  if (cycles.size) {
    notes.push(`${cycles.size} circular import(s) kept as relative URLs — those files are not inlined: ${[...cycles].slice(0, 3).join(", ")}`);
  }
  if (inflated) {
    notes.push(`${(inflated / 1048576).toFixed(1)} MB of large binaries skipped (over the per-file or total cap)`);
  }

  return {
    html,
    entry: entryPath,
    inlined,
    bytes: html.length,
    missing: [...missing],
    externals: [...externals],
    cycles: [...cycles],
    notes,
  };
}

function joinPath(dir, name) {
  return dir ? `${dir}/${name}` : name;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ----------------------------------------------------------- js scanner --- */
const IDENT = /[\w$.]/;

/**
 * Walk JavaScript and report real module specifiers only.
 * @param {string} code
 * @param {(spec: string, kind: "static"|"side"|"dynamic", start: number, end: number) => void} visit
 */
function scanImports(code, visit) {
  const length = code.length;
  let i = 0;

  while (i < length) {
    const char = code[i];
    const next = code[i + 1];

    if (char === "/" && next === "/") {
      while (i < length && code[i] !== "\n") i++;
      continue;
    }
    if (char === "/" && next === "*") {
      i += 2;
      while (i < length && !(code[i] === "*" && code[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      i = skipString(code, i);
      continue;
    }

    if ((char === "i" || char === "e") && !IDENT.test(code[i - 1] || "")) {
      const word = char === "i" ? "import" : "export";
      if (code.startsWith(word, i) && !IDENT.test(code[i + word.length] || "")) {
        const after = i + word.length;
        const result = readStatement(code, after, word === "export");
        if (result) {
          visit(result);
          i = result.end;
          continue;
        }
        i = after;
        continue;
      }
    }

    i++;
  }
}

function skipString(code, start) {
  const quote = code[start];
  if (quote === "`") return skipTemplate(code, start);
  let i = start + 1;
  while (i < code.length) {
    if (code[i] === "\\") {
      i += 2;
      continue;
    }
    if (code[i] === quote) return i + 1;
    i++;
  }
  return i;
}

/** Templates may contain `${ … }` expressions with nested strings/templates. */
function skipTemplate(code, start) {
  let i = start + 1;
  while (i < code.length) {
    const char = code[i];
    if (char === "\\") {
      i += 2;
      continue;
    }
    if (char === "`") return i + 1;
    if (char === "$" && code[i + 1] === "{") {
      i = skipExpression(code, i + 2);
      continue;
    }
    i++;
  }
  return i;
}

function skipExpression(code, start) {
  let depth = 1;
  let i = start;
  while (i < code.length) {
    const char = code[i];
    if (char === '"' || char === "'" || char === "`") {
      i = skipString(code, i);
      continue;
    }
    if (char === "/" && code[i + 1] === "/") {
      while (i < code.length && code[i] !== "\n") i++;
      continue;
    }
    if (char === "/" && code[i + 1] === "*") {
      i += 2;
      while (i < code.length && !(code[i] === "*" && code[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    if (char === "{") depth++;
    if (char === "}") {
      depth--;
      if (depth === 0) return i + 1;
    }
    i++;
  }
  return i;
}

function skipTrivia(code, i) {
  while (i < code.length) {
    const char = code[i];
    if (char === " " || char === "\t" || char === "\n" || char === "\r") {
      i++;
      continue;
    }
    if (char === "/" && code[i + 1] === "/") {
      while (i < code.length && code[i] !== "\n") i++;
      continue;
    }
    if (char === "/" && code[i + 1] === "*") {
      i += 2;
      while (i < code.length && !(code[i] === "*" && code[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    return i;
  }
  return i;
}

/** Module specifiers never contain whitespace, quotes or angle brackets. */
const VALID_SPEC = /^[^\s'"`<>]+$/;

function readStringAt(code, i) {
  const quote = code[i];
  if (quote !== '"' && quote !== "'") return null;
  let j = i + 1;
  while (j < code.length && code[j] !== quote) {
    if (code[j] === "\\") j++;
    j++;
  }
  const value = code.slice(i + 1, j);
  if (!VALID_SPEC.test(value)) return null;
  return { value, end: j + 1 };
}

/** Read the module specifier of an import/export statement, or null. */
function readStatement(code, after, isExport) {
  const start = skipTrivia(code, after);

  /* import.meta / import("x") */
  if (!isExport && code[start] === ".") return null;
  if (!isExport && code[start] === "(") {
    const inner = skipTrivia(code, start + 1);
    const literal = readStringAt(code, inner);
    if (!literal) return null;
    const close = skipTrivia(code, literal.end);
    if (code[close] !== ")") return null;
    return { spec: literal.value, kind: "dynamic", start: after, end: close + 1, lead: code.slice(after, start) };
  }

  /* export function/const/class/default … has no specifier */
  if (isExport) {
    const head = code.slice(start, start + 12);
    if (!/^\s*(\{|\*|from\b)/.test(head)) return null;
  }

  /* import "x" */
  const literal = readStringAt(code, start);
  if (literal && !isExport) {
    return { spec: literal.value, kind: "side", start: after, end: literal.end, lead: code.slice(after, start) };
  }

  /* Scan the clause for `from "x"`, tracking nesting. */
  let i = start;
  let depth = 0;
  const limit = Math.min(code.length, start + 4000);
  while (i < limit) {
    const char = code[i];
    if (char === '"' || char === "'" || char === "`") {
      i = skipString(code, i);
      continue;
    }
    if (char === "/" && (code[i + 1] === "/" || code[i + 1] === "*")) {
      i = skipTrivia(code, i);
      continue;
    }
    if (char === "{" || char === "(" || char === "[") depth++;
    if (char === "}" || char === ")" || char === "]") depth--;
    if (depth < 0) return null;
    if (char === ";" && depth === 0) return null;
    if ((char === "f" || char === "F") && depth === 0 && code.startsWith("from", i)) {
      const boundary = code[i - 1];
      const tail = code[i + 4];
      if ((boundary === " " || boundary === "\t" || boundary === "\n" || boundary === "}") && !IDENT.test(tail || "")) {
        const quoteAt = skipTrivia(code, i + 4);
        const spec = readStringAt(code, quoteAt);
        if (spec) {
          return {
            spec: spec.value,
            kind: "static",
            start: after,
            end: spec.end,
            lead: code.slice(after, quoteAt),
          };
        }
      }
    }
    i++;
  }
  return null;
}
