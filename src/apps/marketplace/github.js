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

const TEXT_EXT = /\.(html?|css|js|mjs|cjs|jsx|ts|tsx|json|md|txt|py|lua|luau|svg|xml|yml|yaml|csv|toml|cfg|ini|sh|glsl|frag|vert)$/i;

export function isTextPath(path) {
  return TEXT_EXT.test(path);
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

  candidates = candidates.sort((a, b) => a.size - b.size);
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
      if (isTextPath(relative) || (node.size || 0) < 64 * 1024) {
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

/** Pick the most likely entry point for an imported tree. */
export function detectEntry(files) {
  const names = Object.keys(files);
  const htmlFiles = names.filter((name) => /\.html?$/i.test(name));
  const pick =
    htmlFiles.find((name) => /^index\.html?$/i.test(name)) ||
    htmlFiles.find((name) => /(^|\/)index\.html?$/i.test(name)) ||
    htmlFiles.sort((a, b) => a.split("/").length - b.split("/").length)[0];

  if (pick) return { entry: pick, language: "html" };

  const py = names.find((name) => /\.py$/i.test(name));
  if (py) return { entry: py, language: "python" };

  const luau = names.find((name) => /\.luau$/i.test(name));
  if (luau) return { entry: luau, language: "luau" };

  const lua = names.find((name) => /\.lua$/i.test(name));
  if (lua) return { entry: lua, language: "lua" };

  const md = names.find((name) => /readme\.md$/i.test(name));
  if (md) return { entry: md, language: "markdown" };

  if (names.includes("package.json")) {
    const js = names.find((name) => /(^|\/)(index|main|app)\.(js|mjs|cjs)$/i.test(name));
    return { entry: js || names.find((name) => /\.js$/i.test(name)), language: "node" };
  }

  const js = names.find((name) => /\.js$/i.test(name));
  if (js) return { entry: js, language: "js" };

  return { entry: names[0], language: "markdown" };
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
