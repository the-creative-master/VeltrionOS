#!/usr/bin/env node
/**
 * Veltrion OS production server.
 *
 * A browser desktop needs to own its origin root: the service worker registers
 * with scope "/", installs apps under /appfs/, serves raw files from /vfs/ and
 * proxies the web through /scram/. Static hosts that mount a project under a
 * subfolder cannot do that, so this server exists: `npm start` builds nothing,
 * it just serves ./dist correctly.
 *
 * Zero dependencies — Node 18+ only.
 *
 *   PORT=8080 HOST=0.0.0.0 node server.mjs
 */
import { createServer } from "node:http";
import { createReadStream, promises as fsp } from "node:fs";
import { stat } from "node:fs/promises";
import { createGzip, createBrotliCompress, constants as zlibConstants } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, process.env.DIST || "dist");
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "0.0.0.0";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".data": "application/octet-stream",
  ".unityweb": "application/octet-stream",
  ".whl": "application/octet-stream",
  ".br": "application/octet-stream",
};

const COMPRESSIBLE = /^(text\/|application\/(json|javascript|manifest\+json|xml|wasm)|image\/svg)/;
const IMMUTABLE = /^\/assets\//;

function mimeFor(file) {
  return MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
}

/** Resolve a URL path to a file inside ROOT, or null when it escapes. */
function resolveSafe(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const resolved = path.resolve(ROOT, `.${decoded}`);
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) return null;
  return resolved;
}

async function fileAt(target) {
  try {
    const info = await stat(target);
    if (!info.isFile()) return null;
    return info;
  } catch {
    return null;
  }
}

function headersFor(urlPath, file, size) {
  const headers = {
    "Content-Type": mimeFor(file),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };

  /* The worker must be allowed to control "/" even though it sits at the root
     of a page that may be served from a subdirectory of the server. */
  if (urlPath === "/sw.js") {
    headers["Service-Worker-Allowed"] = "/";
    headers["Cache-Control"] = "no-cache";
  } else if (IMMUTABLE.test(urlPath)) {
    headers["Cache-Control"] = "public, max-age=31536000, immutable";
  } else if (/\.(woff2?|png|jpe?g|svg|webp|avif|mp3|wav|mp4|webm|wasm)$/i.test(urlPath)) {
    headers["Cache-Control"] = "public, max-age=86400";
  } else {
    /* HTML, JS, manifests: always revalidate so a deploy is picked up. */
    headers["Cache-Control"] = "no-cache";
  }

  headers["Content-Length"] = String(size);
  return headers;
}

async function send(req, res, target, urlPath) {
  const info = await fileAt(target);
  if (!info) return false;

  const headers = headersFor(urlPath, target, info.size);
  const accepts = String(req.headers["accept-encoding"] || "");
  const type = headers["Content-Type"];
  const compress = COMPRESSIBLE.test(type) && info.size > 1024;

  if (compress && accepts.includes("br")) {
    headers["Content-Encoding"] = "br";
    headers["Vary"] = "Accept-Encoding";
    delete headers["Content-Length"];
  } else if (compress && accepts.includes("gzip")) {
    headers["Content-Encoding"] = "gzip";
    headers["Vary"] = "Accept-Encoding";
    delete headers["Content-Length"];
  }

  res.writeHead(200, headers);
  if (req.method === "HEAD") {
    res.end();
    return true;
  }

  const stream = createReadStream(target);
  if (headers["Content-Encoding"] === "br") {
    stream.pipe(createBrotliCompress({ params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } })).pipe(res);
  } else if (headers["Content-Encoding"] === "gzip") {
    stream.pipe(createGzip({ level: 6 })).pipe(res);
  } else {
    stream.pipe(res);
  }
  stream.on("error", () => res.destroy());
  return true;
}

const server = createServer(async (req, res) => {
  const started = Date.now();
  const urlPath = (req.url || "/").split("?")[0];

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end("Method Not Allowed");
    return;
  }

  if (urlPath === "/__health") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ ok: true, uptime: Math.round(process.uptime()), root: ROOT }));
    return;
  }

  const target = resolveSafe(urlPath);
  if (!target) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  /* Exact file, then `<dir>/index.html`, then the app shell for extensionless
     routes (files, windows and apps keep their state in the hash, but deep
     links should still boot). */
  if (await send(req, res, target, urlPath)) return;

  if (!/\.[a-z0-9]+$/i.test(urlPath)) {
    const indexPath = path.join(ROOT, "index.html");
    if (await fileAt(indexPath)) {
      await send(req, res, indexPath, "/index.html");
      return;
    }
  }

  const indexDir = path.join(target, "index.html");
  if (await send(req, res, indexDir, `${urlPath.replace(/\/$/, "")}/index.html`)) return;

  res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(
    `<!doctype html><meta charset="utf-8"><title>404</title>
     <body style="font:15px/1.6 system-ui;background:#0b0c12;color:#c9cfe4;display:grid;place-items:center;height:100vh;margin:0">
       <div style="text-align:center;max-width:440px">
         <h1 style="color:#fff;font-size:18px;margin:0 0 6px">Not found</h1>
         <p style="color:#8f96b3;margin:0 0 14px"><code style="color:#c9cfe4">${urlPath}</code> is not in <code>dist/</code>.</p>
         <p style="color:#8f96b3;margin:0">Did you run <code style="color:#c9cfe4">npm run build</code> after changing sources?</p>
       </div></body>`,
  );
  console.log(`${req.method} ${urlPath} 404 ${Date.now() - started}ms`);
});

server.on("clientError", (error, socket) => {
  if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
});

async function main() {
  const index = path.join(ROOT, "index.html");
  if (!(await fileAt(index))) {
    console.error(`\n  Veltrion OS: no build found at ${ROOT}\n\n  Run this first:\n    npm install\n    npm run build\n    npm start\n`);
    process.exit(1);
  }

  const lang = await fsp.readdir(path.join(ROOT, "scram").replace(/\/$/, "")).catch(() => []);
  server.listen(PORT, HOST, () => {
    console.log(`\n  Veltrion OS Beta 0.1 is serving ${ROOT}`);
    console.log(`  → http://localhost:${PORT}\n`);
    if (!lang.length) {
      console.log("  note: public/scram/ is missing from the build — re-run `npm run build` so the proxy engine is vendored.\n");
    }
    console.log("  Requires https:// (or localhost) in the browser: service workers only run in a secure context.");
    console.log("  Serving at the origin root. For a subfolder mount (GitHub Pages), build with BASE_PATH=/<repo>/\n");
  });
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

main();
