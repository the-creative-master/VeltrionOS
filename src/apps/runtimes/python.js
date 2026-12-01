/**
 * Python runtime — Pyodide (CPython compiled to wasm), served from /pyodide/.
 * Loaded lazily: the studio works with zero download until you press Run.
 */
import { publicUrl } from "../../core/public-url.js";

let runtimePromise = null;

export function preloadPython(onStatus) {
  onStatus?.("Downloading CPython runtime (~10 MB, cached afterwards)…");
  return loadRuntime(onStatus);
}

function loadRuntime(onStatus) {
  if (runtimePromise) return runtimePromise;
  runtimePromise = (async () => {
    /* publicUrl() keeps the specifier out of Vite's static analysis: `public/`
       is copied as-is and must never enter the module graph. */
    const entry = publicUrl("pyodide/pyodide.mjs");
    const module = await import(/* @vite-ignore */ entry);
    const pyodide = await module.loadPyodide({ indexURL: publicUrl("pyodide/") });
    return pyodide;
  })();
  runtimePromise.catch(() => {
    runtimePromise = null;
  });
  return runtimePromise;
}

export async function runPython(code, { onOutput = () => {}, onStatus } = {}) {
  let pyodide;
  try {
    pyodide = await loadRuntime(onStatus ? (text) => onStatus(text) : undefined);
  } catch (error) {
    onOutput(`Could not load Pyodide: ${error.message}\n`, "err");
    return { ok: false, error };
  }

  pyodide.setStdout({ batched: (text) => onOutput(text + "\n") });
  pyodide.setStderr({ batched: (text) => onOutput(text + "\n", "err") });

  try {
    await pyodide.runPythonAsync(code);
    return { ok: true };
  } catch (error) {
    onOutput(`${error.message}\n`, "err");
    return { ok: false, error };
  }
}
