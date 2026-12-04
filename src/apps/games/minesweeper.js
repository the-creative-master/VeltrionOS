/**
 * Minesweeper — 9×9 with ten mines, the way it shipped with every desktop.
 *
 * Left click reveals (and flood-fills the empties), right click flags, the smiley
 * starts again. The first click is always safe: mines are placed after it.
 */
import { h } from "../../core/dom.js";
import { icon } from "../../core/icons.js";

const SIZE = 9;
const MINES = 10;

export function mount({ body, desktop }) {
  const gridEl = h("div", { class: "ms-grid" });
  const mineCount = h("span", { class: "ms-counter" }, String(MINES).padStart(2, "0"));
  const timerEl = h("span", { class: "ms-counter" }, "000");
  // Drawn with CSS rather than an emoji glyph: no font on the machine gets to
  // decide whether the smiley shows up.
  const mood = h(
    "span",
    { class: "ms-mood", "data-state": "play" },
    h("i", { class: "ms-eye is-left" }),
    h("i", { class: "ms-eye is-right" }),
    h("b", { class: "ms-mouth" }),
  );
  const face = h("button", { class: "ms-face", type: "button", title: "New game" }, mood);
  const root = h(
    "div",
    { class: "minesweeper" },
    h(
      "div",
      { class: "ms-bar" },
      mineCount,
      face,
      timerEl,
    ),
    gridEl,
  );
  body.append(root);

  let cells = [];
  let started = false;
  let over = false;
  let flags = 0;
  let seconds = 0;
  let tick = null;

  function index(x, y) {
    return y * SIZE + x;
  }

  function neighbours(cell) {
    const found = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (!dx && !dy) continue;
        const x = cell.x + dx;
        const y = cell.y + dy;
        if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
        found.push(cells[index(x, y)]);
      }
    }
    return found;
  }

  function placeMines(safe) {
    const banned = new Set([safe, ...neighbours(safe)].map((cell) => index(cell.x, cell.y)));
    const open = cells.filter((cell) => !banned.has(index(cell.x, cell.y)));
    for (let count = 0; count < MINES; count += 1) {
      const pick = Math.floor(Math.random() * open.length);
      open[pick].mine = true;
      open.splice(pick, 1);
    }
    for (const cell of cells) cell.around = neighbours(cell).filter((other) => other.mine).length;
  }

  function startTimer() {
    if (tick) return;
    tick = setInterval(() => {
      seconds = Math.min(999, seconds + 1);
      timerEl.textContent = String(seconds).padStart(3, "0");
    }, 1000);
  }

  function stopTimer() {
    clearInterval(tick);
    tick = null;
  }

  function reset() {
    stopTimer();
    cells = [];
    started = false;
    over = false;
    flags = 0;
    seconds = 0;
    timerEl.textContent = "000";
    mineCount.textContent = String(MINES).padStart(2, "0");
    mood.dataset.state = "play";
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) cells.push({ x, y, mine: false, around: 0, open: false, flag: false });
    }
    render();
  }

  function reveal(cell) {
    if (cell.open || cell.flag || over) return;
    if (!started) {
      started = true;
      placeMines(cell);
      startTimer();
    }
    cell.open = true;
    if (cell.mine) {
      lose(cell);
      return;
    }
    if (cell.around === 0) {
      for (const other of neighbours(cell)) if (!other.open && !other.flag) reveal(other);
    }
    checkWin();
    render();
  }

  function lose(hit) {
    over = true;
    stopTimer();
    mood.dataset.state = "lost";
    for (const cell of cells) if (cell.mine) cell.open = true;
    hit.exploded = true;
    desktop?.toasts?.error("Boom", "That one was a mine.");
    render();
  }

  function checkWin() {
    const safeLeft = cells.filter((cell) => !cell.mine && !cell.open).length;
    if (!safeLeft) {
      over = true;
      stopTimer();
      mood.dataset.state = "won";
      for (const cell of cells) if (cell.mine) cell.flag = true;
      desktop?.toasts?.success("Field cleared", `${seconds}s · ${MINES} mines.`);
      render();
    }
  }

  function toggleFlag(cell) {
    if (over || cell.open) return;
    if (!cell.flag && flags >= MINES) return;
    cell.flag = !cell.flag;
    flags += cell.flag ? 1 : -1;
    mineCount.textContent = String(Math.max(0, MINES - flags)).padStart(2, "0");
    render();
  }

  function render() {
    gridEl.replaceChildren(
      ...cells.map((cell) => {
        const node = h(
          "button",
          {
            class: `ms-cell${cell.open ? " is-open" : ""}${cell.flag ? " is-flag" : ""}${
              cell.mine && cell.open ? " is-mine" : ""
            }${cell.exploded ? " is-boom" : ""}${cell.open && cell.around ? ` n${cell.around}` : ""}`,
            type: "button",
          },
          cell.open
            ? cell.mine
              ? icon("minesweeper", { class: "ms-mine" })
              : cell.around || ""
            : cell.flag
              ? icon("flag", { class: "ms-flag" })
              : "",
        );
        node.addEventListener("click", () => reveal(cell));
        node.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          toggleFlag(cell);
        });
        return node;
      }),
    );
  }

  face.addEventListener("click", reset);
  reset();
  return () => stopTimer();
}
