/**
 * GitHub helpers for the Marketplace.
 *
 * Tree listings come from the REST API (one request), file contents come from
 * raw.githubusercontent.com (no per-request API budget, CORS-enabled), so
 * importing a repository stays well inside the anonymous rate limit.
 */
const API = "https://api.github.com";

export function parseRepoInput(raw) {
  const input = String(raw || "").trim();
  if (!input) throw new Error("Type a repository, e.g. owner/repo");

  const clean = input.replace(/^https?:\/\/github\.com\//i, "").replace(/^github\.com\//i, "").replace(/\.git$/i, "");
  const [owner, rest, ...tail] = clean.split("/");
  if (!owner || !rest) throw new Error("Use the owner/repo form, e.g. sindresorhus/slugify");

  let repo = rest;
  let ref = null;
  if (repo.includes("@")) {
    const [name, branch] = repo.split("@");
    repo = name;
    ref = branch;
  }
  return { owner, repo, ref, subpath: tail.join("/") };
}

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    headers: { Accept: "application/vnd.github+json", ...(options.headers || {}) },
    ...options,
  });
  if (response.status === 403) throw new Error("GitHub rate limit reached — try again in a few minutes.");
  if (!response.ok) throw new Error(`GitHub: ${response.status} ${response.statusText}`);
  return response.json();
}

export async function getRepo(owner, repo) {
  return api(`/repos/${owner}/${repo}`);
}

export async function getTree(owner, repo, ref) {
  const tree = await api(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
  return (tree.tree || []).filter((node) => node.type === "blob");
}

export async function searchRepos(query, { sort = "stars", perPage = 12 } = {}) {
  const data = await api(`/search/repositories?q=${encodeURIComponent(query)}&sort=${sort}&order=desc&per_page=${perPage}`);
  return data.items || [];
}

const TEXT_EXT = /\.(html?|css|js|mjs|cjs|jsx|ts|tsx|json|map|md|txt|py|lua|luau|svg|xml|yml|yaml|csv|toml|cfg|ini|sh|glsl|frag|vert|webmanifest)$/i;
const BINARY_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|ico|woff2?|ttf|otf|eot|mp3|wav|ogg|oga|m4a|mp4|webm|mov|pdf|zip|gz|tar|wasm|glb|gltf|fbx|obj|psd|blend|ttc)$/i;

export function isTextPath(path) {
  if (BINARY_EXT.test(path)) return false;
  return TEXT_EXT.test(path);
}

export function isBinaryPath(path) {
  return BINARY_EXT.test(path);
}

async function fetchRaw(owner, repo, ref, path) {
  const url = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not fetch ${path}`);
  return response;
}

/**
 * Download a repo (or a subpath of it) into an in-memory file map.
 * Files are capped so a giant repository cannot wedge the browser.
 */
export async function downloadRepo({
  owner,
  repo,
  ref,
  subpath = "",
  maxFiles = 260,
  maxBytes = 9 * 1024 * 1024,
  onProgress = () => {},
}) {
  const meta = await getRepo(owner, repo);
  const branch = ref || meta.default_branch;
  onProgress({ stage: "tree", message: `Reading ${owner}/${repo}@${branch}…` });

  const tree = await getTree(owner, repo, branch);
  const prefix = subpath ? `${subpath.replace(/^\/+|\/+$/g, "")}/` : "";
  let candidates = tree.filter((node) => node.path.startsWith(prefix));
  if (!candidates.length) throw new Error(`No files under “${subpath}” in ${owner}/${repo}`);

  /* Smallest-first keeps the byte budget healthy but buries the files the app
     needs, so rank by kind first: markup/styles/scripts, then data and images. */
  const weight = (path) => {
    const ext = path.split(".").pop().toLowerCase();
    if (/^html?$/.test(ext)) return 0;
    if (/^(css|js|mjs|cjs|jsx|ts|tsx)$/.test(ext)) return 1;
    if (/^(json|webmanifest|map)$/.test(ext)) return 2;
    if (/^(svg|woff2?|ttf|otf)$/.test(ext)) return 3;
    if (/^(png|jpe?g|gif|webp|avif|ico)$/.test(ext)) return 4;
    return 5;
  };
  candidates = candidates.sort((a, b) => {
    const byKind = weight(a.path) - weight(b.path);
    if (byKind !== 0) return byKind;
    const byDepth = a.path.split("/").length - b.path.split("/").length;
    if (byDepth !== 0) return byDepth;
    return (a.size || 0) - (b.size || 0);
  });
  let total = 0;
  const chosen = [];
  for (const node of candidates) {
    if (chosen.length >= maxFiles) break;
    if (total + (node.size || 0) > maxBytes) continue;
    total += node.size || 0;
    chosen.push(node);
  }

  const files = {};
  let done = 0;
  for (const node of chosen) {
    const relative = prefix ? node.path.slice(prefix.length) : node.path;
    if (!relative) continue;
    onProgress({
      stage: "files",
      message: `Downloading ${relative}`,
      progress: done / chosen.length,
      done,
      total: chosen.length,
    });
    try {
      const response = await fetchRaw(owner, repo, branch, node.path);
      if (isBinaryPath(relative)) {
        files[relative] = await response.blob();
      } else if (isTextPath(relative) || (node.size || 0) < 64 * 1024) {
        files[relative] = await response.text();
      } else {
        files[relative] = await response.blob();
      }
    } catch (error) {
      console.warn("Veltrion: skipping", relative, error);
    }
    done++;
  }

  return {
    files,
    meta: {
      owner,
      repo,
      branch,
      subpath,
      fullName: meta.full_name,
      description: meta.description,
      stars: meta.stargazers_count,
      license: meta.license?.spdx_id || null,
      htmlUrl: meta.html_url,
      defaultBranch: meta.default_branch,
    },
  };
}

/** Directory part of a repo-relative path ("" for the root). */
export function dirOf(path) {
  const index = String(path || "").lastIndexOf("/");
  return index <= 0 ? "" : path.slice(0, index);
}

const ENTRY_PREFERENCE = [
  /^index\.html?$/i,
  /^(dist|build|out|public|www|site)\/index\.html?$/i,
  /^(src|app)\/index\.html?$/i,
];

/** A page that only mounts a framework root and loads a bundler entry. */
const BUILD_SHELL = /<div[^>]+id=["'](root|app|__next|__nuxt)["'][^>]*>\s*<\/div>/i;
const BUNDLER_SRC = /<script[^>]+type=["']module["'][^>]+src=["'][^"']*\/src\/[^"']+\.(t|j)sx?["']/i;

/**
 * Pick the most likely entry point and describe what it needs.
 * @returns {{entry: string, language: string, baseDir: string, warnings: string[]}}
 */
export function detectEntry(files) {
  const names = Object.keys(files);
  const htmlFiles = names.filter((name) => /\.html?$/i.test(name));

  const scoreHtml = (name) => {
    for (let i = 0; i < ENTRY_PREFERENCE.length; i++) {
      if (ENTRY_PREFERENCE[i].test(name)) return i;
    }
    return ENTRY_PREFERENCE.length + name.split("/").length;
  };
  const sortedHtml = [...htmlFiles].sort((a, b) => scoreHtml(a) - scoreHtml(b));
  const pick = sortedHtml[0];

  if (pick) {
    const result = { entry: pick, language: "html", baseDir: dirOf(pick), warnings: [] };
    return { ...result, ...analyzeEntry(files, pick) };
  }

  const byExt = (pattern) => names.filter((name) => pattern.test(name)).sort((a, b) => a.length - b.length)[0];
  const py = byExt(/\.py$/i);
  if (py) return { entry: py, language: "python", baseDir: dirOf(py), warnings: [] };

  const luau = byExt(/\.luau$/i);
  if (luau) return { entry: luau, language: "luau", baseDir: dirOf(luau), warnings: [] };

  const lua = byExt(/\.lua$/i);
  if (lua) return { entry: lua, language: "lua", baseDir: dirOf(lua), warnings: [] };

  const md = names.find((name) => /readme\.md$/i.test(name));
  if (md) return { entry: md, language: "markdown", baseDir: dirOf(md), warnings: [] };

  const pkg = files["package.json"];
  if (pkg) {
    let main = null;
    try {
      const parsed = typeof pkg === "string" ? JSON.parse(pkg) : null;
      main = parsed?.main || parsed?.browser || parsed?.module || null;
    } catch {
      /* ignore */
    }
    const resolved = main && names.includes(main.replace(/^\.\//, "")) ? main.replace(/^\.\//, "") : null;
    const js = resolved || byExt(/(^|\/)(index|main|app|cli)\.(js|mjs|cjs)$/i) || byExt(/\.js$/i);
    if (js) {
      return {
        entry: js,
        language: "node",
        baseDir: dirOf(js),
        warnings: ["Node app: runs in the Veltrion worker shim (no npm install, no native modules)."],
      };
    }
  }

  const js = byExt(/\.js$/i);
  if (js) return { entry: js, language: "js", baseDir: dirOf(js), warnings: [] };

  return { entry: names[0], language: "markdown", baseDir: dirOf(names[0]), warnings: [] };
}

/**
 * Look at the chosen entry and report anything that would stop it booting:
 * a bundler-only shell, references to files that were not downloaded, etc.
 */
export function analyzeEntry(files, entry) {
  const warnings = [];
  const html = files[entry];
  const baseDir = dirOf(entry);
  if (typeof html !== "string") return { baseDir, warnings };

  if (BUILD_SHELL.test(html) && BUNDLER_SRC.test(html)) {
    warnings.push("This page is a bundler shell (Vite/React/Next): the shipped sources need a build step, so it may render blank.");
  }

  /* Every src/href the page asks for, resolved against the entry's folder. */
  const refs = new Set();
  const attr = /(?:src|href)\s*=\s*["']([^"'#?]+)["']/gi;
  let match;
  while ((match = attr.exec(html))) {
    const value = match[1].trim();
    if (!value || /^(https?:|data:|blob:|mailto:|javascript:|\/\/|#)/i.test(value)) continue;
    refs.add(value.replace(/^\.\//, ""));
  }

  const missing = [];
  for (const ref of refs) {
    if (/\.(html?|css|js|mjs|json|png|jpe?g|svg|webp|gif|ico|woff2?)$/i.test(ref) === false) continue;
    const candidates = [
      ref.startsWith("/") ? ref.slice(1) : `${baseDir ? `${baseDir}/` : ""}${ref}`,
      `${baseDir ? `${baseDir}/` : ""}${ref}`,
    ].map((path) => path.replace(/^\.\//, ""));
    if (!candidates.some((path) => path in files)) missing.push(ref);
  }
  if (missing.length) {
    const list = missing.slice(0, 3).join(", ");
    warnings.push(`Entry refers to ${missing.length} file(s) that are not in the repo snapshot: ${list}${missing.length > 3 ? "…" : ""}.`);
  }

  return { baseDir, warnings };
}


/** Curated discovery shelves — small, self-contained, browser-friendly repos. */
export const CURATED = [
  {
    label: "Playable in the proxy browser",
    items: [
      { owner: "mrdoob", repo: "three.js", why: "3D scenes you can open in Veltriax" },
      { owner: "pixijs", repo: "pixi.js", why: "2D WebGL rendering engine" },
      { owner: "processing", repo: "p5.js", why: "Creative coding sketches" },
    ],
  },
  {
    label: "Tiny HTML apps",
    items: [
      { owner: "jakesgordon", repo: "javascript-tetris", why: "Canvas Tetris, plain JS" },
      { owner: "end3r", repo: "CyberArt", why: "Generative art playground" },
      { owner: "markmarkoh", repo: "dollar-bill", why: "Pointer-tracking demo" },
    ],
  },
  {
    label: "Learn from real code",
    items: [
      { owner: "sindresorhus", repo: "slugify", why: "Small, tidy Node utility" },
      { owner: "mafintosh", repo: "left-pad", why: "The classic 11-line module" },
      { owner: "kentcdodds", repo: "match-sorter", why: "Fuzzy matching in ~200 lines" },
    ],
  },
];
