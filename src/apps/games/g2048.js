/**
 * 2048 — slide, merge, repeat.
 *
 * The whole game is two pure functions and a grid: `slide()` collapses one line
 * towards an edge and reports what it merged, and `move()` runs it over rows or
 * columns, spawns a tile only when something actually moved, and pushes the
 * previous board onto an undo stack. Because the rules live in those functions
 * rather than in the DOM, the interesting part is testable without a browser.
 *
 * Keyboard, swipe and the on-screen pad all funnel into the same `move()`.
 */
import { h } from "../../core/dom.js";
import { icon } from "../../core/icons.js";

const SIZE = 4;
const BEST_KEY = "veltrion.2048.best.v1";
const TARGET = 2048;

const DIRS = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

/* ---------------------------------------------------------------- rules --- */

export function emptyBoard() {
  return Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => 0));
}

/** Collapse one line towards index 0. Returns the new line and the score it made. */
export function slide(line) {
  const kept = line.filter((value) => value !== 0);
  const out = [];
  let gained = 0;
  for (let index = 0; index < kept.length; index += 1) {
    if (kept[index] === kept[index + 1]) {
      const merged = kept[index] * 2;
      out.push(merged);
      gained += merged;
      index += 1;
    } else {
      out.push(kept[index]);
    }
  }
  while (out.length < SIZE) out.push(0);
  return { line: out, gained };
}

/** Read a row or column as a line, top/left first. */
export function lineFor(board, direction, index) {
  if (direction === "left" || direction === "right") return board[index].slice();
  return board.map((row) => row[index]);
}

/** Write a line back into the board in the same orientation. */
function writeLine(board, direction, index, line) {
  if (direction === "left" || direction === "right") {
    board[index] = line.slice();
    return;
  }
  for (let row = 0; row < SIZE; row += 1) board[row][index] = line[row];
}

/**
 * Apply a direction to the whole board. Returns the number of cells that changed
 * and the score gained — the caller spawns a tile only when `changed` is true,
 * which is the rule that stops a rejected move from feeding the board for free.
 */
export function move(board, direction) {
  const reversed = direction === "right" || direction === "down";
  let gained = 0;
  let changed = 0;
  for (let index = 0; index < SIZE; index += 1) {
    const before = lineFor(board, direction, index);
    const source = reversed ? before.slice().reverse() : before;
    const result = slide(source);
    const line = reversed ? result.line.slice().reverse() : result.line;
    gained += result.gained;
    for (let cell = 0; cell < SIZE; cell += 1) if (line[cell] !== before[cell]) changed += 1;
    writeLine(board, direction, index, line);
  }
  return { changed, gained };
}

/** Every empty cell, as [row, col]. */
export function freeCells(board) {
  const cells = [];
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) if (!board[row][col]) cells.push([row, col]);
  }
  return cells;
}

/** Plant a 2 (90%) or a 4 (10%) — `random` is injectable so tests are stable. */
export function spawn(board, random = Math.random) {
  const cells = freeCells(board);
  if (!cells.length) return null;
  const [row, col] = cells[Math.floor(random() * cells.length) % cells.length];
  board[row][col] = random() < 0.9 ? 2 : 4;
  return [row, col];
}

export function canMove(board) {
  if (freeCells(board).length) return true;
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const value = board[row][col];
      if (col + 1 < SIZE && board[row][col + 1] === value) return true;
      if (row + 1 < SIZE && board[row + 1][col] === value) return true;
    }
  }
  return false;
}

export function highest(board) {
  return board.reduce((max, row) => Math.max(max, ...row), 0);
}

/* ------------------------------------------------------------ component --- */

export function mount({ body }) {
  let board = emptyBoard();
  let score = 0;
  let best = readBest();
  let undoStack = [];
  let over = false;
  let won = false;
  let keepGoing = false;

  const tilesHost = h("div", { class: "g2048-tiles" });
  const boardEl = h("div", { class: "g2048-board" }, h("div", { class: "g2048-grid" }, ...Array.from({ length: SIZE * SIZE }, () => h("i", {}))), tilesHost);
  const scoreEl = h("b", {}, "0");
  const bestEl = h("b", {}, String(best));
  const statusEl = h("span", { class: "g2048-status" }, "Slide to begin");
  const overlay = h("div", { class: "g2048-overlay", hidden: true });

  const undoButton = h("button", { class: "btn small", type: "button", onclick: () => undo() }, icon("refresh"), "Undo");

  const root = h(
    "div",
    { class: "g2048" },
    h(
      "div",
      { class: "g2048-bar" },
      h("button", { class: "btn small", type: "button", onclick: () => start() }, icon("plus"), "New game"),
      undoButton,
      h("span", { class: "g2048-stats" },
        h("span", {}, "score ", scoreEl),
        h("span", {}, "best ", bestEl),
      ),
      h("span", { class: "g2048-spacer" }),
      statusEl,
    ),
    h("div", { class: "g2048-stage" }, boardEl, overlay),
    h(
      "div",
      { class: "g2048-pad" },
      ...["up", "left", "down", "right"].map((direction) =>
        h(
          "button",
          { class: `g2048-key is-${direction}`, type: "button", "aria-label": direction, onclick: () => play(direction) },
          { up: "↑", left: "←", down: "↓", right: "→" }[direction],
        ),
      ),
    ),
  );
  body.append(root);

  function readBest() {
    try {
      return Number(localStorage.getItem(BEST_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  }

  function writeBest(value) {
    try {
      localStorage.setItem(BEST_KEY, String(value));
    } catch {
      /* private mode: the score simply does not survive the tab */
    }
  }

  function start() {
    board = emptyBoard();
    score = 0;
    undoStack = [];
    over = false;
    won = false;
    keepGoing = false;
    spawn(board);
    spawn(board);
    statusEl.textContent = "Slide to begin";
    paint();
  }

  function play(direction) {
    if (over) return;
    const before = board.map((row) => row.slice());
    const beforeScore = score;
    const result = move(board, direction);
    if (!result.changed) {
      // A rejected press should feel rejected, not silent.
      root.classList.remove("is-bumped");
      void root.offsetWidth;
      root.classList.add("is-bumped");
      return;
    }
    undoStack.push({ board: before, score: beforeScore });
    if (undoStack.length > 24) undoStack.shift();
    score += result.gained;
    spawn(board);
    if (score > best) {
      best = score;
      writeBest(best);
    }
    if (!won && highest(board) >= TARGET) {
      won = true;
      if (!keepGoing) showOverlay("win");
    }
    over = !canMove(board);
    statusEl.textContent = over ? "No moves left" : `${freeCells(board).length} free`;
    paint();
    if (over) showOverlay("over");
  }

  function undo() {
    const previous = undoStack.pop();
    if (!previous) {
      statusEl.textContent = "Nothing to undo";
      return;
    }
    board = previous.board;
    score = previous.score;
    over = false;
    overlay.hidden = true;
    statusEl.textContent = "Undone";
    paint();
  }

  function showOverlay(kind) {
    overlay.replaceChildren(
      h("div", { class: "g2048-card" },
        h("b", {}, kind === "win" ? "2048" : "No moves left"),
        h("p", {}, kind === "win" ? "You made the tile. Keep going if you like — the board is still alive." : `Score ${score}${score >= best ? " · a new best" : ""}.`),
        h("div", { class: "g2048-card-row" },
          h("button", { class: "btn primary small", type: "button", onclick: () => start() }, icon("refresh"), "New game"),
          kind === "win"
            ? h("button", { class: "btn ghost small", type: "button", onclick: () => { keepGoing = true; overlay.hidden = true; statusEl.textContent = "Still going"; } }, "Keep going")
            : h("button", { class: "btn ghost small", type: "button", onclick: () => { undoStack.pop(); undo(); } }, "Undo"),
        ),
      ),
    );
    overlay.hidden = false;
  }

  function paint() {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
    undoButton.disabled = undoStack.length === 0;
    const tiles = [];
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const value = board[row][col];
        if (!value) continue;
        const tile = h(
          "div",
          {
            class: `g2048-tile is-${value > 4096 ? "big" : value}`,
            style: { "--r": String(row), "--c": String(col) },
            "data-value": String(value),
          },
          String(value),
        );
        tiles.push(tile);
      }
    }
    tilesHost.replaceChildren(...tiles);
  }

  /* --- input ---------------------------------------------------------- */

  function onKey(event) {
    const map = {
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right",
    };
    const direction = map[event.key];
    if (!direction) return;
    event.preventDefault();
    play(direction);
  }

  let swipe = null;
  boardEl.addEventListener("pointerdown", (event) => {
    swipe = { x: event.clientX, y: event.clientY, id: event.pointerId };
    boardEl.setPointerCapture?.(event.pointerId);
  });
  boardEl.addEventListener("pointerup", (event) => {
    if (!swipe || event.pointerId !== swipe.id) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    play(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
  });

  window.addEventListener("keydown", onKey);
  start();

  return () => {
    window.removeEventListener("keydown", onKey);
  };
}
