/**
 * Lua 5.3 through fengari, plus Luau through luau-web (wasm).
 *
 * fengari's npm build assumes Node (it reads `process.env` at import time), so
 * the browser needs the fengari-web bundle: we load it as a plain script from
 * /fengari/ the first time a Lua snippet runs. Both VMs capture `print` so
 * output lands in the app instead of the devtools console.
 */
import { publicUrl } from "../../core/public-url.js";

let fengariPromise = null;

function loadFengari() {
  if (fengariPromise) return fengariPromise;
  fengariPromise = new Promise((resolve, reject) => {
    if (globalThis.fengari?.lua) {
      resolve(globalThis.fengari);
      return;
    }
    if (typeof document === "undefined") {
      reject(new Error("fengari is only available in a browser"));
      return;
    }
    const script = document.createElement("script");
    script.src = publicUrl("fengari/fengari-web.js");
    script.async = true;
    script.onload = () => {
      if (globalThis.fengari?.lua) resolve(globalThis.fengari);
      else reject(new Error("fengari-web loaded but exposed no API"));
    };
    script.onerror = () => reject(new Error("could not load /fengari/fengari-web.js"));
    document.head.append(script);
  });
  return fengariPromise;
}

export async function runLua(code, { onOutput = () => {} } = {}) {
  let fengari;
  try {
    fengari = await loadFengari();
  } catch (error) {
    onOutput(`Lua runtime unavailable: ${error.message}\n`, "err");
    return { ok: false, error };
  }

  const { lua, lauxlib, lualib, to_luastring } = fengari;
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);

  const tostring = (state, index) => {
    lua.luaL_tolstring(state, index);
    const text = lua.lua_tojsstring(state, -1);
    lua.lua_pop(state, 1);
    return text;
  };

  lua.lua_pushjsfunction(L, (state) => {
    const count = lua.lua_gettop(state);
    const parts = [];
    for (let i = 1; i <= count; i++) {
      const type = lua.lua_type(state, i);
      if (type === lua.LUA_TSTRING) parts.push(lua.lua_tojsstring(state, i));
      else if (type === lua.LUA_TNUMBER) parts.push(String(lua.lua_tonumber(state, i)));
      else if (type === lua.LUA_TNIL) parts.push("nil");
      else if (type === lua.LUA_TBOOLEAN) parts.push(String(lua.lua_toboolean(state, i)));
      else parts.push(tostring(state, i));
    }
    onOutput(parts.join("\t") + "\n");
    return 0;
  });
  lua.lua_setglobal(L, to_luastring("print"));

  if (lauxlib.luaL_loadstring(L, to_luastring(code)) !== lua.LUA_OK) {
    const message = lua.lua_tojsstring(L, -1);
    onOutput(message + "\n", "err");
    lua.lua_close(L);
    return { ok: false, error: message };
  }

  const status = lua.lua_pcall(L, 0, 0, 0);
  const failed = status !== lua.LUA_OK;
  const message = failed ? lua.lua_tojsstring(L, -1) : "";
  if (failed) onOutput(message + "\n", "err");
  lua.lua_close(L);
  return failed ? { ok: false, error: message } : { ok: true };
}

/* ------------------------------------------------------------------ luau --- */
let luauModule = null;

async function loadLuau() {
  if (!luauModule) {
    /* See core/public-url.js: never hand Vite a literal /public path. */
    const entry = publicUrl("luau/index.js");
    luauModule = await import(/* @vite-ignore */ entry);
  }
  return luauModule;
}

export async function runLuau(code, { onOutput = () => {} } = {}) {
  let module;
  try {
    module = await loadLuau();
  } catch (error) {
    onOutput(`Luau runtime unavailable: ${error.message}\n`, "err");
    return { ok: false, error };
  }

  let state = null;
  try {
    const env = {
      print: (...args) => onOutput(args.map(formatValue).join("\t") + "\n"),
      warn: (...args) => onOutput(args.map(formatValue).join("\t") + "\n", "err"),
      task: { wait: () => {} },
    };
    state = await module.LuauState.createAsync(env);
    const chunk = state.loadstring(code, "=veltrion");
    if (typeof chunk === "string") {
      onOutput(chunk + "\n", "err");
      return { ok: false, error: chunk };
    }
    await chunk();
    return { ok: true };
  } catch (error) {
    onOutput(`${error?.message || error}\n`, "err");
    return { ok: false, error };
  } finally {
    try {
      state?.destroy();
    } catch {
      /* ignore */
    }
  }
}

function formatValue(value) {
  if (value === null || value === undefined) return "nil";
  if (typeof value === "object") {
    try {
      if (typeof value.keys === "function") {
        return `{ ${value
          .keys()
          .map((key) => `${formatValue(key)} = ${formatValue(value.get(key))}`)
          .join(", ")} }`;
      }
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}
