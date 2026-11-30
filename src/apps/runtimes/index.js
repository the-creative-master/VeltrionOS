/**
 * Runtime dispatcher — one entry point for "execute this source".
 */
import { runPython, preloadPython } from "./python.js";
import { runLua, runLuau } from "./lua.js";
import { runWorkerScript, stripTypes } from "./workers.js";
import { markdownDocument } from "./markdown.js";
import { languageById } from "./languages.js";

export { LANGUAGES, languageById, languageForExtension } from "./languages.js";
export { runPython, preloadPython } from "./python.js";
export { runLua, runLuau } from "./lua.js";
export { runWorkerScript, stripTypes } from "./workers.js";
export { markdownDocument, renderMarkdown } from "./markdown.js";
export { createFrame, inlineDocument, runHtmlFile, vfsUrl } from "./html.js";

/**
 * @param {object} options
 * @param {string} options.lang language id
 * @param {string} [options.code]
 * @param {Record<string,string>} [options.files]
 * @param {string} [options.username]
 * @param {(text:string, kind?:"out"|"err")=>void} [options.onOutput]
 * @param {(doc:string)=>void} [options.onPreview] html/markdown output
 * @returns {Promise<{ok:boolean, error?:any}>}
 */
export async function runSource({ lang, code = "", files = {}, username = "user", onOutput = () => {}, onPreview }) {
  const language = languageById(lang);

  switch (language.kind) {
    case "web": {
      onPreview?.(code);
      return { ok: true };
    }
    case "web-bundle": {
      onPreview?.(code);
      return { ok: true };
    }
    case "markdown": {
      onPreview?.(markdownDocument(code));
      return { ok: true };
    }
    case "python":
      return runPython(code, { onOutput });
    case "lua":
      return runLua(code, { onOutput });
    case "luau":
      return runLuau(code, { onOutput });
    case "node": {
      const result = await runWorkerScript({
        code,
        mode: "node",
        files,
        username,
        onOutput,
      });
      return result;
    }
    case "worker":
    default: {
      const source = language.transforms?.includes("typescript") ? stripTypes(code) : code;
      return runWorkerScript({ code: source, mode: "js", onOutput });
    }
  }
}

export async function preloadRuntime(lang) {
  if (lang === "python") await preloadPython();
}
