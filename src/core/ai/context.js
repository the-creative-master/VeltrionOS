/**
 * Veltrion AI — grounding in the user's own files.
 *
 * A 0.6B model cannot hold a filesystem, and it cannot read one either: it gets
 * whatever text is put in front of it. So "what is in my notes?" only works if
 * Veltrion finds the two or three documents that matter first and hands them
 * over. That is all this module does — a small, deterministic index over the
 * home folder, a keyword ranker, and an excerpt that starts where the question's
 * words actually appear.
 *
 * No embeddings, no vector store: at this size a term-frequency ranker over a
 * few dozen personal files beats a similarity search whose index would have to
 * be rebuilt on every keystroke, and it can be reasoned about in a test.
 */
import * as fs from "../fs.js";

/** Folders worth reading. Anything deeper than this is a project, not a note. */
export function indexRoots(user) {
  const home = `/home/${user}`;
  return [`${home}/Documents`, `${home}/Projects`, `${home}/Notes`, home];
}

const STOPWORDS = new Set([
  "the", "and", "for", "you", "your", "with", "that", "this", "what", "whats", "who", "how",
  "why", "when", "where", "are", "was", "were", "does", "did", "can", "could", "would",
  "should", "have", "has", "had", "about", "from", "into", "them", "they", "there", "here",
  "all", "any", "but", "not", "now", "our", "out", "own", "say", "she", "tell", "than",
  "then", "these", "those", "too", "use", "very", "want", "will", "yes", "just", "like",
  "make", "many", "more", "most", "much", "must", "need", "only", "over", "some", "such",
  "take", "myself", "please", "help", "give", "summarise", "summarize", "summary", "list",
  "explain", "write", "read", "file", "files", "note", "notes", "document", "documents",
]);

/** Words that carry meaning in a search. Lowercase, unique, stopwords dropped. */
export function tokenize(query) {
  const words = String(query || "")
    .toLowerCase()
    .split(/[^a-z0-9_.-]+/)
    .map((word) => word.replace(/^[._-]+|[._-]+$/g, ""))
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word));
  return [...new Set(words)];
}

/**
 * Read the home folder into memory. Text only, clipped, and shallow — the point
 * is a working set small enough that ranking it costs nothing.
 */
export async function gatherFiles({ roots, maxFiles = 60, maxBytes = 24000, maxDepth = 3 } = {}) {
  const out = [];
  const seen = new Set();
  const walk = async (path, depth) => {
    if (out.length >= maxFiles || depth > maxDepth) return;
    let records = [];
    try {
      records = await fs.list(path);
    } catch {
      return;
    }
    for (const record of records) {
      if (out.length >= maxFiles) return;
      if (record.type === "dir") {
        if (/^\/\.|node_modules|\.git/i.test(record.name)) continue;
        await walk(record.path, depth + 1);
        continue;
      }
      if (seen.has(record.path)) continue;
      if (!fs.isTextual(record)) continue;
      if (record.size && record.size > 400_000) continue;
      seen.add(record.path);
      let text = "";
      try {
        text = await fs.readText(record.path);
      } catch {
        continue;
      }
      out.push({
        path: record.path,
        name: record.name,
        text: text.slice(0, maxBytes),
        size: record.size || text.length,
      });
    }
  };
  for (const root of roots || []) await walk(root, 0);
  return out;
}

/** How much a file looks like the answer to this question. */
export function scoreFile(file, terms) {
  if (!terms.length) return { score: 0, hits: [] };
  const name = String(file.name || "").toLowerCase();
  const body = String(file.text || "").toLowerCase();
  let score = 0;
  const hits = [];
  for (const term of terms) {
    let local = 0;
    if (name.includes(term)) local += 8;
    const occurrences = body.split(term).length - 1;
    if (occurrences > 0) {
      local += Math.min(6, occurrences);
      hits.push(term);
    }
    score += local;
  }
  // A short file that mentions the word twice is a better source than a long
  // one that mentions it twice, so density is worth a point or so.
  if (score > 0 && body.length) score += Math.min(3, (score * 800) / body.length);
  return { score, hits };
}

/** The window of text around the first place a question word appears. */
export function excerpt(text, terms, { radius = 420 } = {}) {
  const source = String(text || "");
  if (!source) return "";
  const lower = source.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const index = lower.indexOf(term);
    if (index !== -1 && (at === -1 || index < at)) at = index;
  }
  if (at === -1) return source.slice(0, radius * 2).trim();
  const start = Math.max(0, at - Math.floor(radius / 2));
  const end = Math.min(source.length, start + radius * 2);
  const slice = source.slice(start, end).trim();
  return `${start > 0 ? "…" : ""}${slice}${end < source.length ? "…" : ""}`;
}

/** The best few files for a question, in order, with excerpts attached. */
export function rankFiles(files, query, { limit = 3, minScore = 1 } = {}) {
  const terms = tokenize(query);
  if (!terms.length) return [];
  return files
    .map((file) => {
      const { score, hits } = scoreFile(file, terms);
      return { ...file, score, hits, excerpt: score >= minScore ? excerpt(file.text, hits.length ? hits : terms) : "" };
    })
    .filter((file) => file.score >= minScore)
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .slice(0, limit);
}

/**
 * The block that goes into the system prompt. Small on purpose: every character
 * here is a token the 0.6B model has to spend before it answers.
 */
export function buildGrounding(matches, { budget = 4200 } = {}) {
  if (!matches.length) return "";
  const parts = [];
  let spent = 0;
  for (const match of matches) {
    const header = `### ${match.path}`;
    const body = match.excerpt || "";
    const block = `${header}\n${body}`;
    if (spent + block.length > budget) {
      const room = Math.max(0, budget - spent - header.length - 8);
      if (room < 160) break;
      parts.push(`${header}\n${body.slice(0, room)}…`);
      break;
    }
    parts.push(block);
    spent += block.length;
  }
  if (!parts.length) return "";
  return [
    "These files from the user's VeltrionOS home folder matched their question:",
    "",
    ...parts,
    "",
    "Answer from these excerpts when they contain the answer, and name the file path you used. If they do not contain it, say so plainly instead of guessing.",
  ].join("\n");
}

/**
 * One call the app makes: index (cached), rank, format. The cache exists because
 * a conversation is several questions in a row against files that are not
 * changing, and re-reading every note per keystroke would be silly.
 */
const cache = new Map();
const CACHE_MS = 12_000;

export async function groundQuery(query, { user, limit = 3, force = false } = {}) {
  const roots = indexRoots(user);
  const key = roots.join("|");
  const now = Date.now();
  const entry = cache.get(key);
  let files;
  if (!force && entry && now - entry.at < CACHE_MS) {
    files = entry.files;
  } else {
    files = await gatherFiles({ roots });
    cache.set(key, { at: now, files });
  }
  const matches = rankFiles(files, query, { limit });
  return {
    files,
    matches: matches.map(({ path, name, score, excerpt }) => ({ path, name, score, excerpt })),
    text: buildGrounding(matches),
    scanned: files.length,
  };
}

/** Forget the cached index — after the user saves or deletes something. */
export function forgetIndex(user) {
  if (user) cache.delete(indexRoots(user).join("|"));
  else cache.clear();
}
