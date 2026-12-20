/**
 * Regenerate `src/core/material-icons.js` from the official Material Symbols
 * package (rounded, filled, 400 weight).
 *
 * The generated file is committed, so a normal install never needs this script;
 * run `npm run icons` after adding a name to MAP, and only when the icon set
 * actually changes. Coordinates are copied verbatim — nothing here redraws a
 * glyph, which is the point: these are Google's shapes, not approximations.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

/* Veltrion name -> Material Symbols name. */
const MAP = {
  about: "info", back: "arrow_back", bell: "notifications", bookmark: "bookmark",
  brightness: "light_mode", browser: "public", brush: "brush", bundle: "package_2",
  calculator: "calculate", check: "check", chevron: "chevron_right",
  chevronDown: "keyboard_arrow_down", close: "close", copy: "content_copy", cpu: "memory",
  cube: "view_in_ar", dots: "more_horiz", download: "download", editor: "edit_note",
  ellipse: "circle", eraser: "ink_eraser", external: "open_in_new", file: "description",
  fill: "format_color_fill", files: "folder", flag: "flag", folder: "folder",
  folderPlus: "create_new_folder", forward: "arrow_forward", github: "code", globe: "language",
  grid: "grid_view", history: "history", home: "home", image: "image", info: "info", key: "key",
  layers: "layers", line: "straighten", lock: "lock", mahjong: "casino",
  marketplace: "storefront", maximize: "fullscreen", minesweeper: "bomb", minimize: "remove",
  music: "music_note", mute: "volume_off", notes: "notes", paint: "palette", palette: "palette",
  pause: "pause", picker: "colorize", pin: "keep", play: "play_arrow", plus: "add",
  power: "power_settings_new", psychology: "psychology", python: "data_object", rect: "rectangle",
  refresh: "refresh", restore: "settings_backup_restore", rocket: "rocket_launch",
  scan: "qr_code_scanner", search: "search", send: "send", settings: "settings", shield: "shield",
  snake: "sports_esports",
  g2048: "grid_view", solitaire: "playing_cards", star: "star", store: "store", studio: "deployed_code",
  taskmanager: "dashboard", terminal: "terminal", trash: "delete", upload: "upload",
  user: "person", volume: "volume_up", wifi: "wifi",
};

const require = createRequire(import.meta.url);
const root = dirname(new URL(import.meta.url).pathname);
let pkgDir;
try {
  let dir = dirname(require.resolve("@material-symbols/svg-400/rounded/star.svg"));
  while (dir !== dirname(dir) && !dir.endsWith("svg-400")) dir = dirname(dir);
  pkgDir = dir;
} catch {
  console.error("Install @material-symbols/svg-400 first: npm i -D @material-symbols/svg-400");
  process.exit(1);
}

const entries = [];
const sources = [];
for (const name of Object.keys(MAP).sort()) {
  const file = join(pkgDir, "rounded", `${MAP[name]}.svg`);
  let raw;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    console.error(`  ! no such glyph: ${MAP[name]} (${name})`);
    process.exitCode = 1;
    continue;
  }
  const paths = [...raw.matchAll(/ d="([^"]+)"/g)].map((match) => match[1]);
  if (!paths.length) {
    console.error(`  ! glyph has no path: ${MAP[name]}`);
    process.exitCode = 1;
    continue;
  }
  entries.push(`  ${name}: [\n${paths.map((d) => `    "${d}",`).join("\n")}\n  ],`);
  sources.push(`  ${name}: "${MAP[name]}",`);
}

writeFileSync(
  join(root, "..", "src", "core", "material-icons.js"),
  `/**
 * Material Symbols (rounded, filled, 400 weight) path data, drawn on the 960-unit
 * grid (viewBox "0 -960 960 960"). The coordinates are vendored verbatim from
 * @material-symbols/svg-400 (Apache-2.0) rather than approximated by hand;
 * ICON_SOURCES records which upstream glyph each entry came from, so the set can
 * be regenerated with \`npm run icons\` without redrawing anything.
 */
export const MATERIAL = {
${entries.join("\n")}
};

export const ICON_SOURCES = Object.freeze({
${sources.join("\n")}
});
`,
);
console.log(`${entries.length} glyph(s) written to src/core/material-icons.js`);
