/**
 * App installation. Everything an app needs lives in the virtual filesystem
 * under /apps/<id>/, with a small record in the `apps` store for metadata.
 */
import { idbPut, idbDelete, idbAll, uid } from "../../core/store.js";
import * as fs from "../../core/fs.js";
import { colorFor } from "../registry.js";

export function slugify(name) {
  return (
    String(name)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "app"
  );
}

/**
 * @param {object} opts
 * @param {string} opts.name
 * @param {string} opts.language one of LANGUAGES ids
 * @param {Record<string, string|Blob>} opts.files
 * @param {string} opts.entry
 */
export async function installApp({ desktop, name, language, files, entry, icon, color, glyph, source, description, baseDir, warnings }) {
  const id = `${slugify(name)}-${uid("").slice(1)}`;
  const root = `/apps/${id}`;

  await fs.mkdir("/apps");
  await fs.mkdir(root);

  for (const [filePath, content] of Object.entries(files)) {
    const absolute = fs.joinPath(root, filePath);
    await fs.writeFile(absolute, content, { appId: id, mime: fs.mimeFor(filePath) });
  }

  const record = {
    id,
    name,
    language,
    entry: entry || "index.html",
    baseDir: baseDir ?? (entry && entry.includes("/") ? entry.slice(0, entry.lastIndexOf("/")) : ""),
    warnings: warnings || [],
    icon: icon || "cube",
    glyph: glyph || name.slice(0, 1).toUpperCase(),
    color: color || colorFor(name),
    description: description || "",
    source: source || null,
    installedAt: Date.now(),
    size: Object.values(files).reduce((total, value) => total + (typeof value === "string" ? value.length : value?.size || 0), 0),
  };

  await idbPut("apps", record);
  await desktop?.refreshInstalled?.();
  return record;
}

export async function listApps() {
  const records = await idbAll("apps");
  return records.sort((a, b) => b.installedAt - a.installedAt);
}

export async function uninstallApp(desktop, id) {
  await idbDelete("apps", id);
  if (await fs.exists(`/apps/${id}`)) await fs.remove(`/apps/${id}`);
  await desktop?.refreshInstalled?.();
}

/** Every file under an app, keyed by its path relative to the app root. */
export async function walkAppFiles(id) {
  const root = `/apps/${id}`;
  const out = [];
  if (!(await fs.exists(root))) return out;

  async function walk(dir) {
    const children = await fs.list(dir);
    for (const child of children) {
      if (child.type === "dir") {
        await walk(child.path);
      } else {
        out.push({ ...child, relative: child.path.slice(root.length + 1) });
      }
    }
  }

  await walk(root);
  return out;
}

export async function readAppFiles(id) {
  const files = {};
  for (const record of await walkAppFiles(id)) {
    files[record.relative] = record.content ?? (record.blob ? await record.blob.text() : "");
  }
  return files;
}

/** Used by the Node runtime to give scripts a filesystem snapshot. */
export async function snapshotForApp(id) {
  const files = await readAppFiles(id);
  const tree = {};
  for (const record of await walkAppFiles(id)) {
    tree[record.path] = record.content ?? (record.blob ? await record.blob.text() : "");
  }
  return { files, tree };
}
