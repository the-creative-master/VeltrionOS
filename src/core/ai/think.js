/**
 * Qwen 3 is a reasoning model: it writes a scratchpad between <think> tags before
 * it writes the answer. Streaming that verbatim makes a chat look like it is
 * rambling, so the visible text is derived from the raw stream with the
 * scratchpad removed — and, while it is still thinking, held back entirely.
 *
 * The filter is deliberately a pure function of the text-so-far rather than a
 * stateful token machine: a chunk can split `</think>` in half, and re-deriving
 * the visible string from the whole raw buffer is the only thing that stays
 * correct when it does.
 */
const OPEN = "think";

/** Longest partial closing tag we might have to hold back. */
const HOLDBACK = OPEN.length + 4;

export function stripThinking(raw) {
  const text = String(raw ?? "");
  let out = "";
  let index = 0;
  while (index < text.length) {
    if (text[index] === "<") {
      const open = matchTag(text, index, OPEN);
      if (open !== null) {
        const close = findClose(text, index + open);
        if (close === -1) return out;
        index = close;
        if (text[index] === "\n") index += 1;
        continue;
      }
    }
    out += text[index];
    index += 1;
  }
  return out;
}

/** Did a `<think>` (any capitalisation, with or without attributes) start here? */
function matchTag(text, at, name) {
  const head = text.slice(at, at + 1 + name.length + 1).toLowerCase();
  if (!head.startsWith("<" + name)) return null;
  const after = text[at + 1 + name.length];
  if (after === ">") return name.length + 2;
  if (after === " " || after === "\t") {
    const end = text.indexOf(">", at);
    return end === -1 ? null : end - at + 1;
  }
  return null;
}

function findClose(text, from) {
  const lower = text.toLowerCase();
  const needle = "</" + OPEN;
  const at = lower.indexOf(needle, from);
  if (at === -1) return -1;
  const end = text.indexOf(">", at);
  return end === -1 ? -1 : end + 1;
}

/**
 * While streaming, hide a trailing fragment that could still grow into a tag —
 * otherwise `<thi` reaches the screen for one frame and then disappears.
 */
export function visibleWhileStreaming(raw) {
  const text = String(raw ?? "");
  const stripped = stripThinking(text);
  if (!stillThinking(text)) {
    for (let size = Math.min(HOLDBACK, stripped.length); size > 0; size -= 1) {
      const tail = stripped.slice(-size).toLowerCase();
      if (tail.startsWith("</think")) {
        return stripped.slice(0, -size);
      }
      if (tail === "<" || "<think".startsWith(tail)) {
        return stripped.slice(0, -size);
      }
      if (tail.startsWith("<think")) return stripped.slice(0, -size);
    }
  }
  return stripped;
}

/** True when the model has opened a scratchpad it has not closed yet. */
export function stillThinking(raw) {
  const text = String(raw ?? "");
  const lower = text.toLowerCase();
  const open = lower.lastIndexOf("<think");
  if (open === -1) return false;
  const close = lower.indexOf("</think", open);
  return close === -1;
}

/**
 * The same question asked of a finished reply. Closed blocks are removed; an
 * unclosed one is dropped with everything after it, because a reply that never
 * closed its scratchpad never got to the answer.
 */
export function finalText(raw) {
  return stripThinking(raw).replace(/[ \t]+\n/g, "\n").trim();
}
