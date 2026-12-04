/**
 * Veltrion OS icon set — real Material Symbols glyphs (rounded, filled 400).
 *
 * `icon('name')` returns an <svg> painted with currentColor. Material Symbols
 * draws on a 960-unit grid (`viewBox="0 -960 960 960"`), so that is the viewBox
 * used here; the CSS sizes the element. The path data
 * lives in `material-icons.js`, generated from the official Material Symbols
 * package, so the shapes are the genuine article rather than home-made strokes.
 * Unknown names fall back to `cube` so a typo degrades to a placeholder instead
 * of a hole in the UI.
 */
import { svg } from "./dom.js";
import { MATERIAL } from "./material-icons.js";

export const FALLBACK_ICON = "cube";

// Material Symbols coordinate space: 960 × 960, y running from -960 (top) to 0.
const VIEW_BOX = "0 -960 960 960";

export function icon(name, props = {}) {
  const key = MATERIAL[name] ? name : FALLBACK_ICON;
  const paths = MATERIAL[key].map((d) => `<path d="${d}"/>`).join("");
  // The `icon` class is what the size rules in the stylesheets hook onto, so
  // keep it even when a caller passes its own class.
  const className = ["icon", props.class].filter(Boolean).join(" ");
  return svg(VIEW_BOX, `<g fill="currentColor" stroke="none">${paths}</g>`, { ...props, class: className });
}

export function hasIcon(name) {
  return Boolean(MATERIAL[name]);
}

export const iconNames = Object.keys(MATERIAL);
