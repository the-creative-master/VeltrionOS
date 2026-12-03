/**
 * Bringing files in from the host machine.
 *
 * Browsers hand a drop event directories as `FileSystemEntry` objects that have
 * to be walked by hand, and the virtual filesystem wants a Blob and a path. This
 * module bridges the two: it walks whatever was dropped, recreates the folder
 * structure under the user's home, and never overwrites an existing file.
 */
import * as fs from "./fs.js";
import { getAccount } from "./store.js";

export function uploadsDir() {
  const account = getAccount();
  const user = account?.username || "user";
  return `/home/${user}/Uploads`;
}

function readAllEntries(reader) {
  return new Promise((resolve) => {
    const found = [];
    const next = () => {
      reader.readEntries((batch) => {
        if (!batch.length) {
          resolve(found);
          return;
        }
        found.push(...batch);
        next();
      }, () => resolve(found));
    };
    next();
  });
}

async function freePath(path) {
  if (!(await fs.stat(path))) return path;
  const dot = path.lastIndexOf(".");
  const base = dot > path.lastIndexOf("/") ? path.slice(0, dot) : path;
  const extension = dot > path.lastIndexOf("/") ? path.slice(dot) : "";
  for (let index = 2; index < 500; index += 1) {
    const candidate = `${base} (${index})${extension}`;
    if (!(await fs.stat(candidate))) return candidate;
  }
  return `${base}-${Date.now()}${extension}`;
}

async function entryFile(entry) {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

async function walkEntry(entry, dir, tally) {
  if (entry.isFile) {
    const file = await entryFile(entry);
    const target = await freePath(`${dir}/${file.name}`);
    await fs.writeFile(target, file, { mime: file.type || undefined });
    tally.files += 1;
    tally.names.push(file.name);
    return;
  }
  if (entry.isDirectory) {
    const target = await freePath(`${dir}/${entry.name}`);
    await fs.mkdir(target).catch(() => {});
    const children = await readAllEntries(entry.createReader());
    for (const child of children) await walkEntry(child, target, tally);
  }
}

/**
 * Import everything in a drop event.
 * Returns `{ files, names, dir }` so the caller can report what happened.
 */
export async function importDrop(dataTransfer) {
  const dir = uploadsDir();
  await fs.mkdir(dir).catch(() => {});
  const tally = { files: 0, names: [], dir };

  const items = dataTransfer?.items ? [...dataTransfer.items] : [];
  const entries = items.map((item) => item.webkitGetAsEntry?.()).filter(Boolean);

  if (entries.length) {
    for (const entry of entries) await walkEntry(entry, dir, tally);
    return tally;
  }

  /* Safari and anything that only exposes `files`. */
  for (const file of [...(dataTransfer?.files || [])]) {
    const target = await freePath(`${dir}/${file.name}`);
    await fs.writeFile(target, file, { mime: file.type || undefined });
    tally.files += 1;
    tally.names.push(file.name);
  }
  return tally;
}

export function hasFiles(dataTransfer) {
  return [...(dataTransfer?.types || [])].includes("Files");
}
