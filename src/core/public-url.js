/**
 * Resolve a file that lives in `public/` (vendored runtimes, proxy engine) at
 * runtime.
 *
 * Vite copies `public/` verbatim and refuses to resolve those paths through its
 * module graph, and newer versions constant-fold a variable that is initialised
 * with a string literal — so `const entry = "/pyodide/pyodide.mjs"; import(entry)`
 * still gets statically resolved and fails with "This file is in /public…".
 * Building the URL at runtime keeps it out of the bundler's reach.
 */
export function publicUrl(path) {
  const clean = String(path).replace(/^\/+/, "");
  const base = typeof document !== "undefined" ? document.baseURI : `${location.origin}/`;
  return new URL(clean, base).href;
}

/**
 * The path the app is mounted at — "/" when it owns the origin, "/VeltrionOS/"
 * when GitHub Pages serves it from a project subfolder. Values baked in at build
 * time with `BASE_PATH`, so the same source ships to both.
 */
export const BASE = (import.meta.env?.BASE_URL || "/").replace(/\/?$/, "/");

/** An app path ("scram/service/", "appfs/<id>/index.html") under the mount. */
export function appRoute(path) {
  return `${BASE}${String(path).replace(/^\/+/, "")}`;
}
