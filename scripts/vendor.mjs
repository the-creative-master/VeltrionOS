/**
 * Veltrion OS — asset vendor script.
 *
 * Copies the heavyweight browser bundles (proxy engine, transports, wasm
 * runtimes) out of node_modules and into public/, where they are served as
 * plain static files. Keeping them out of the Vite graph means the app bundle
 * stays small and the web workers / service worker can import them with
 * classic `importScripts()`.
 */
import { copyFile, mkdir, access, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(root, "public");

const { scramjetPath } = await import("@mercuryworkshop/scramjet/path");
const { epoxyPath } = await import("@mercuryworkshop/epoxy-transport");
const { baremuxPath } = await import("@mercuryworkshop/bare-mux/node");

async function copyList(from, to, files) {
  await mkdir(to, { recursive: true });
  let copied = 0;
  for (const file of files) {
    try {
      await copyFile(join(from, file), join(to, file));
      copied++;
    } catch (error) {
      console.warn(`  ! skipped ${file} (${error.code})`);
    }
  }
  console.log(`  ${copied}/${files.length} file(s) -> ${to.slice(root.length + 1)}/`);
}

async function copyMatching(from, to, pattern) {
  let entries = [];
  try {
    entries = await readdir(from);
  } catch {
    return;
  }
  await copyList(from, to, entries.filter((name) => pattern.test(name)));
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

console.log("Veltrion OS · vendoring browser bundles");

/* Web proxy engine (Scramjet) + the wisp transport stack. */
await copyList(scramjetPath, join(publicDir, "scram"), [
  "scramjet.all.js",
  "scramjet.sync.js",
  "scramjet.wasm.wasm",
]);
await copyList(baremuxPath, join(publicDir, "baremux"), ["worker.js", "index.js"]);
await copyList(epoxyPath, join(publicDir, "epoxy"), ["index.mjs"]);
/* libcurl.js transport — curl's own HTTP stack, so sites that reject epoxy's
 * HTTP/2 client (YouTube, Cloudflare) still load. */
const libcurlDist = join(root, "node_modules", "@mercuryworkshop", "libcurl-transport", "dist");
if (await exists(libcurlDist)) {
  await copyList(libcurlDist, join(publicDir, "libcurl"), ["index.mjs"]);
}

/* Python (Pyodide) — loaded lazily by the app runtime. */
const pyodideDir = join(root, "node_modules", "pyodide");
if (await exists(pyodideDir)) {
  await copyMatching(pyodideDir, join(publicDir, "pyodide"), /^(pyodide\.mjs|pyodide\.asm\.mjs|pyodide\.asm\.wasm|python_stdlib\.zip|pyodide-lock\.json)$/);
}

/* Luau — wasm bindings, loaded lazily by the app runtime. */
const luauDir = join(root, "node_modules", "luau-web", "src");
if (await exists(luauDir)) {
  await copyFile(join(luauDir, "index.js"), join(publicDir, "luau", "index.js")).catch(async () => {
    await mkdir(join(publicDir, "luau"), { recursive: true });
    await copyFile(join(luauDir, "index.js"), join(publicDir, "luau", "index.js"));
  });
  await copyMatching(join(luauDir, "lib"), join(publicDir, "luau", "lib"), /\.js$/);
}

/* fengari-web — the browser build of the Lua VM (its own process/os shims). */
const fengariWeb = join(root, "node_modules", "fengari-web", "dist", "fengari-web.js");
if (await exists(fengariWeb)) {
  await mkdir(join(publicDir, "fengari"), { recursive: true });
  await copyFile(fengariWeb, join(publicDir, "fengari", "fengari-web.js"));
  console.log("  1/1 file(s) -> public/fengari/");
}

console.log("Veltrion OS · assets ready");
