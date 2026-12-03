/**
 * Veltrion OS icon set — hand-tuned 24×24 stroke glyphs.
 * `icon('name')` returns an <svg> element using currentColor.
 */
import { svg } from "./dom.js";

const P = (paths) => paths;

const ICONS = {
  /* ---- applications ------------------------------------------------- */
  files: P(`
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.2c.5 0 1 .2 1.4.6l1.2 1.2c.4.4.9.6 1.4.6h5.8A2.5 2.5 0 0 1 21 9.9v7.6A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z"/>
    <path d="M3 11h18" opacity=".45"/>`),
  calculator: P(`
    <rect x="4" y="3" width="16" height="18" rx="2.6"/>
    <path d="M7.6 7.4h8.8" />
    <path d="M8.2 11.6h.01M12 11.6h.01M15.8 11.6h.01M8.2 15h.01M12 15h.01M15.8 15h.01M8.2 18.2h.01M12 18.2h.01M15.8 18.2h.01" stroke-width="2.2"/>`),
  settings: P(`
    <circle cx="12" cy="12" r="3.1"/>
    <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.11a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.11A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6h.05A1.7 1.7 0 0 0 10.1 3V3a2 2 0 1 1 4 0v.11a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9v.05a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.11a1.7 1.7 0 0 0-1.49 1.02z"/>`),
  terminal: P(`
    <rect x="2.6" y="4" width="18.8" height="16" rx="2.6"/>
    <path d="M7 9.4l2.8 2.7L7 14.8M12.6 15.2h4.2"/>`),
  editor: P(`
    <path d="M15.2 3.9l4.9 4.9L9.4 19.5l-5.5 1.1 1.1-5.5z"/>
    <path d="M13.2 5.9l4.9 4.9"/>`),
  marketplace: P(`
    <path d="M4.6 8.4h14.8l-1.1 10.2a2.4 2.4 0 0 1-2.4 2.1H8.1a2.4 2.4 0 0 1-2.4-2.1z"/>
    <path d="M8.6 8.4V6.6a3.4 3.4 0 0 1 6.8 0v1.8"/>
    <path d="M9.4 12.4h5.2" opacity=".5"/>`),
  browser: P(`
    <circle cx="12" cy="12" r="9"/>
    <path d="M3.4 9.2h17.2M3.4 14.8h17.2"/>
    <path d="M12 3c2.4 2.4 3.6 5.6 3.6 9s-1.2 6.6-3.6 9c-2.4-2.4-3.6-5.6-3.6-9S9.6 5.4 12 3z"/>`),
  taskmanager: P(`
    <rect x="2.6" y="3.4" width="18.8" height="17.2" rx="2.6"/>
    <path d="M6.4 14.6l3-4.4 2.6 3 2.2-3.4 3.4 6"/>`),
  about: P(`
    <circle cx="12" cy="12" r="9"/>
    <path d="M12 10.8v6M12 7.6h.01" stroke-width="2.2"/>`),
  rocket: P(`
    <path d="M13.4 3.6c3.6.5 6.5 3.4 7 7l-4.4 4.4-7-7z"/>
    <path d="M9 8l-4.4 1.2-1.2 3.4 4 1.2M16 15l-1.2 4.4-3.4 1.2-1.2-4"/>
    <circle cx="15.2" cy="8.8" r="1.5"/>`),
  studio: P(`
    <path d="M8.4 6.4L3.6 12l4.8 5.6M15.6 6.4L20.4 12l-4.8 5.6"/>
    <path d="M13.6 4.4l-3.2 15.2"/>`),
  python: P(`
    <path d="M12 3c-3 0-3.6 1.3-3.6 3v2.2h7.2v1.4H7.2C5 9.6 3.6 11 3.6 14s1.4 4.4 3.6 4.4H9v-2.6c0-2.2 1.6-3.6 3.8-3.6h3.6"/>
    <path d="M12 21c3 0 3.6-1.3 3.6-3v-2.2H8.4v-1.4h8.4c2.2 0 3.6-1.4 3.6-4.4"/>
    <path d="M9.8 6h.01M14.2 18h.01" stroke-width="2.2"/>`),
  notes: P(`
    <path d="M5 4.6h14v11.2L14.8 20H5z"/>
    <path d="M18.6 15.6H14.6V19.8M8.4 9h7.2M8.4 12.4h4.4"/>`),
  music: P(`
    <circle cx="7" cy="17.4" r="2.6"/>
    <circle cx="17.4" cy="15.4" r="2.6"/>
    <path d="M9.6 17.4V7.2l10.4-2v10.2"/>`),
  paint: P(`
    <path d="M12 3a9 9 0 0 0 0 18c1.4 0 2.2-.9 2.2-2 0-1.6 1-2.2 2.4-2.2H18a3.6 3.6 0 0 0 3.6-3.6C21.6 6.6 17.4 3 12 3z"/>
    <path d="M7.6 10h.01M11 7.4h.01M15.4 8.6h.01" stroke-width="2.4"/>`),
  store: P(`
    <path d="M3.6 9.2l1.8-4.4h13.2l1.8 4.4"/>
    <path d="M3.6 9.2a2.6 2.6 0 0 0 5 1 2.6 2.6 0 0 0 5 0 2.6 2.6 0 0 0 5 0 2.6 2.6 0 0 0-2.8-1"/>
    <path d="M5 11.4v7.2a1.6 1.6 0 0 0 1.6 1.6h10.8a1.6 1.6 0 0 0 1.6-1.6v-7.2"/>`),

  /* ---- UI ----------------------------------------------------------- */
  search: P(`<circle cx="11" cy="11" r="6.6"/><path d="M16 16l4.2 4.2"/>`),
  close: P(`<path d="M6 6l12 12M18 6L6 18"/>`),
  minimize: P(`<path d="M5 12h14"/>`),
  maximize: P(`<rect x="5.2" y="5.2" width="13.6" height="13.6" rx="2"/>`),
  restore: P(`<rect x="4.4" y="7.6" width="11.6" height="11.6" rx="2"/><path d="M8.4 7.4V6.2a2 2 0 0 1 2-2h8.2a2 2 0 0 1 2 2v8.2a2 2 0 0 1-2 2h-1.4"/>`),
  back: P(`<path d="M15.4 5.4L8.6 12l6.8 6.6"/>`),
  forward: P(`<path d="M8.6 5.4L15.4 12l-6.8 6.6"/>`),
  refresh: P(`<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.4 4.4v4.8h-4.8"/>`),
  home: P(`<path d="M4 10.6L12 4l8 6.6V19a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 19z"/>`),
  star: P(`<path d="M12 3.8l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 17l-5.2 2.8 1-5.8L3.6 9.9l5.8-.8z"/>`),
  plus: P(`<path d="M12 5v14M5 12h14"/>`),
  pin: P(`<path d="M9.6 3.8h4.8l-.7 5 4.1 3v2.1H6.2v-2.1l4.1-3z"/><path d="M12 14v6.2"/>`),
  trash: P(`<path d="M4.6 6.6h14.8M9 6.6V4.8h6v1.8M6.4 6.6l.9 12.2a1.8 1.8 0 0 0 1.8 1.6h5.8a1.8 1.8 0 0 0 1.8-1.6l.9-12.2"/>`),
  chevron: P(`<path d="M9 6l6 6-6 6"/>`),
  chevronDown: P(`<path d="M6 9.5l6 6 6-6"/>`),
  lock: P(`<rect x="4.6" y="10.4" width="14.8" height="10.4" rx="2.4"/><path d="M8 10.4V7.8a4 4 0 0 1 8 0v2.6"/>`),
  power: P(`<path d="M12 3v8"/><path d="M7 5.8a8 8 0 1 0 10 0"/>`),
  volume: P(`<path d="M4.6 9.4h3.2L12.6 5v14L7.8 14.6H4.6z"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.4 6.6a7.6 7.6 0 0 1 0 10.8"/>`),
  mute: P(`<path d="M4.6 9.4h3.2L12.6 5v14L7.8 14.6H4.6z"/><path d="M16.4 9.6l4 4.8M20.4 9.6l-4 4.8"/>`),
  brightness: P(`<circle cx="12" cy="12" r="3.6"/><path d="M12 2.6v2.4M12 19v2.4M4.2 4.2l1.7 1.7M18.1 18.1l1.7 1.7M2.6 12H5M19 12h2.4M4.2 19.8l1.7-1.7M18.1 5.9l1.7-1.7"/>`),
  wifi: P(`<path d="M4 9.4a12 12 0 0 1 16 0M7 12.6a8 8 0 0 1 10 0M9.8 15.8a4 4 0 0 1 4.4 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/>`),
  grid: P(`<rect x="4" y="4" width="6.4" height="6.4" rx="1.8"/><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.8"/><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.8"/><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.8"/>`),
  dots: P(`<circle cx="12" cy="5.6" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="18.4" r="1.5" fill="currentColor"/>`),
  download: P(`<path d="M12 3.6v11M7.6 10.6L12 15l4.4-4.4M4.6 19.4h14.8"/>`),
  upload: P(`<path d="M12 15.4v-11M7.6 8.4L12 4l4.4 4.4M4.6 19.4h14.8"/>`),
  copy: P(`<rect x="8.6" y="8.6" width="11" height="11" rx="2"/><path d="M15.4 8.4V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.4a2 2 0 0 0 2 2h2.4"/>`),
  external: P(`<path d="M14 4.6h5.4V10M19.4 4.6L11 13"/><path d="M18 14v4.4a1.8 1.8 0 0 1-1.8 1.8H5.4a1.8 1.8 0 0 1-1.8-1.8V7.6a1.8 1.8 0 0 1 1.8-1.8H10"/>`),
  check: P(`<path d="M4.8 12.6l4.6 4.6 9.8-10.4"/>`),
  file: P(`<path d="M6 3.6h7.4L19 9.2v11.2H6z"/><path d="M13.2 3.8v5.6h5.6"/>`),
  folderPlus: P(`<path d="M3 7.6A2.4 2.4 0 0 1 5.4 5.2h3.2l2.2 2.2h7.8A2.4 2.4 0 0 1 21 9.8v7.6A2.4 2.4 0 0 1 18.6 19.8H5.4A2.4 2.4 0 0 1 3 17.4z"/><path d="M12 11.4v5M9.6 13.9h4.8"/>`),
  image: P(`<rect x="3.4" y="4.6" width="17.2" height="14.8" rx="2.4"/><circle cx="8.6" cy="9.8" r="1.6"/><path d="M4 16.4l4.8-4.4 3.6 3.2 3-2.6 4.6 4.2"/>`),
  bell: P(`<path d="M6.4 10.4a5.6 5.6 0 0 1 11.2 0c0 4 1.4 5.6 1.4 5.6H5s1.4-1.6 1.4-5.6z"/><path d="M10 19a2 2 0 0 0 4 0"/>`),
  user: P(`<circle cx="12" cy="8.4" r="3.8"/><path d="M4.8 20.4a7.2 7.2 0 0 1 14.4 0"/>`),
  shield: P(`<path d="M12 3.2l7.4 2.8v6c0 4.4-3 7.6-7.4 9-4.4-1.4-7.4-4.6-7.4-9v-6z"/><path d="M8.8 12.2l2.2 2.2 4.4-4.6"/>`),
  key: P(`<circle cx="8.4" cy="8.4" r="4.2"/><path d="M11.4 11.4l8 8M16 16l2-2M18.6 18.6l2-2"/>`),
  info: P(`<circle cx="12" cy="12" r="8.8"/><path d="M12 11v5.4M12 7.8h.01" stroke-width="2.2"/>`),
  cpu: P(`<rect x="6.4" y="6.4" width="11.2" height="11.2" rx="2.4"/><rect x="9.6" y="9.6" width="4.8" height="4.8" rx="1"/><path d="M10 3v3.4M14 3v3.4M10 17.6V21M14 17.6V21M3 10h3.4M3 14h3.4M17.6 10H21M17.6 14H21"/>`),
  palette: P(`<path d="M12 3a9 9 0 0 0 0 18c1.4 0 2.2-.9 2.2-2 0-1.6 1-2.2 2.4-2.2H18a3.6 3.6 0 0 0 3.6-3.6C21.6 6.6 17.4 3 12 3z"/><path d="M7.6 10h.01M11 7.4h.01M15.4 8.6h.01" stroke-width="2.4"/>`),
  play: P(`<path d="M8 5.4l10 6.6-10 6.6z"/>`),
  pause: P(`<rect x="7" y="5.4" width="3.4" height="13.2" rx="1.2"/><rect x="13.6" y="5.4" width="3.4" height="13.2" rx="1.2"/>`),
  cube: P(`<path d="M12 2.8l8 4.4v9.6l-8 4.4-8-4.4V7.2z"/><path d="M4 7.2l8 4.4 8-4.4M12 11.6V21" opacity=".55"/>`),
  history: P(`<path d="M3.6 12a8.4 8.4 0 1 0 2.6-6.1"/><path d="M3.4 4.6v4.8h4.8"/><path d="M12 7.8V12l3 1.8"/>`),
  bookmark: P(`<path d="M6.4 4.4h11.2v16L12 16.6 6.4 20.4z"/>`),
  layers: P(`<path d="M12 3.4l8.4 4.3-8.4 4.3L3.6 7.7z"/><path d="M3.6 12l8.4 4.3 8.4-4.3M3.6 16.3l8.4 4.3 8.4-4.3" opacity=".7"/>`),
  bundle: P(`<path d="M12 2.8l7.6 4v9.4l-7.6 4-7.6-4V6.8z"/><path d="M4.4 6.8L12 10.9l7.6-4.1M12 10.9V20" opacity=".75"/><path d="M8.2 4.8l7.6 4.1v4.3" opacity=".5"/>`),
  github: P(`<path d="M9 19.6c-4 1.2-4-2-5.4-2.4M15 21v-3.6c0-1 .1-1.6-.5-2.2 2.4-.3 4.4-1.2 4.4-5.2a4 4 0 0 0-1.1-2.8 3.7 3.7 0 0 0-.1-2.8s-1.4-.4-4.3 1.6a10.4 10.4 0 0 0-5.4 0C5.1 4 3.7 4.4 3.7 4.4a3.7 3.7 0 0 0-.1 2.8A4 4 0 0 0 2.5 10c0 3.9 2 4.9 4.4 5.2-.6.6-.6 1.2-.5 2.2V21"/>`),
  globe: P(`<circle cx="12" cy="12" r="8.8"/><path d="M3.4 9.4h17.2M3.4 14.6h17.2M12 3.2c2.4 2.4 3.6 5.6 3.6 8.8s-1.2 6.4-3.6 8.8c-2.4-2.4-3.6-5.6-3.6-8.8S9.6 5.6 12 3.2z"/>`),
  send: P(`<path d="M20.6 3.4L3.6 10.2l6.6 2.6 2.6 6.6z"/><path d="M10.2 12.8l4.8-4.8" opacity=".6"/>`),
  scan: P(`<path d="M4 9V6.2A2.2 2.2 0 0 1 6.2 4H9M15 4h2.8A2.2 2.2 0 0 1 20 6.2V9M20 15v2.8a2.2 2.2 0 0 1-2.2 2.2H15M9 20H6.2A2.2 2.2 0 0 1 4 17.8V15"/><path d="M7.4 12h9.2"/>`),
};

export function icon(name, props = {}) {
  const paths = ICONS[name] || ICONS.cube;
  return svg(
    "0 0 24 24",
    `<g stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`,
    props,
  );
}

export function hasIcon(name) {
  return Boolean(ICONS[name]);
}

export const iconNames = Object.keys(ICONS);
