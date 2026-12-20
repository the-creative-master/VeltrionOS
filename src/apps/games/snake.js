/**
 * Snake — the other game every desktop ships.
 *
 * Canvas, fixed-step logic (the snake moves on a tick, not per frame), arrow keys
 * or WASD, and a queue of turns so two fast key presses in one tick cannot fold
 * the snake into itself. Walls kill, the score is the length you grew, and the
 * best score survives a reload.
 */
import { h } from "../../core/dom.js";
import { icon } from "../../core/icons.js";

const COLS = 22;
const ROWS = 22;
const TICK_MS = 118;
const BEST_KEY = "veltrion.snake.best.v1";

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };

export function mount({ body, desktop }) {
  const canvas = h("canvas", { class: "snake-canvas", width: String(COLS * 24), height: String(ROWS * 24) });
  const scoreEl = h("b", {}, "0");
  const bestEl = h("b", {}, String(readBest()));
  const lengthEl = h("b", {}, "3");
  const overlay = h("div", { class: "snake-overlay" });
  const statusEl = h("span", { class: "snake-status" }, "Ready");

  const root = h(
    "div",
    { class: "snake" },
    h(
      "div",
      { class: "snake-bar" },
      h("button", { class: "btn small", type: "button", onclick: () => start() }, icon("refresh"), "New game"),
      h("button", { class: "btn small", type: "button", onclick: () => togglePause() }, icon("pause"), "Pause"),
      h("span", { class: "snake-stats" },
        h("span", {}, "score ", scoreEl),
        h("span", {}, "best ", bestEl),
        h("span", {}, "length ", lengthEl),
      ),
      h("span", { class: "snake-spacer" }),
      statusEl,
    ),
    h("div", { class: "snake-stage" }, canvas, overlay),
    h(
      "div",
      { class: "snake-pad" },
      ...["up", "left", "down", "right"].map((direction) =>
        h(
          "button",
          { class: `snake-key is-${direction}`, type: "button", "aria-label": direction, onclick: () => turn(direction) },
          { up: "↑", left: "←", down: "↓", right: "→" }[direction],
        ),
      ),
    ),
  );
  body.append(root);

  const ctx = canvas.getContext("2d");
  let snake = [];
  let food = { x: 4, y: 4 };
  let dir = "right";
  let queue = [];
  let timer = null;
  let running = false;
  let paused = false;
  let dead = false;
  let score = 0;
  let best = readBest();
  let tick = 0;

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
      /* ignore */
    }
  }

  function start() {
    clearInterval(timer);
    snake = [
      { x: 8, y: 11 },
      { x: 7, y: 11 },
      { x: 6, y: 11 },
    ];
    dir = "right";
    queue = [];
    score = 0;
    dead = false;
    paused = false;
    running = true;
    tick = 0;
    placeFood();
    overlay.replaceChildren();
    overlay.hidden = true;
    statusEl.textContent = "Running";
    paintStats();
    draw();
    timer = setInterval(step, TICK_MS);
  }

  function placeFood() {
    const free = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (!snake.some((cell) => cell.x === x && cell.y === y)) free.push({ x, y });
      }
    }
    food = free[Math.floor(Math.random() * free.length)] || { x: 0, y: 0 };
  }

  function turn(direction) {
    if (!running || paused || dead) return;
    const reference = queue.length ? queue[queue.length - 1] : dir;
    if (direction === reference || direction === OPPOSITE[reference]) return;
    if (queue.length >= 2) return;
    queue.push(direction);
  }

  function step() {
    if (!running || paused) return;
    tick += 1;
    if (queue.length) dir = queue.shift();
    const head = snake[0];
    const delta = DIRS[dir];
    const next = { x: head.x + delta.x, y: head.y + delta.y };

    if (next.x < 0 || next.y < 0 || next.x >= COLS || next.y >= ROWS) return die("wall");
    if (snake.some((cell, index) => index < snake.length - 1 && cell.x === next.x && cell.y === next.y)) return die("self");

    snake.unshift(next);
    if (next.x === food.x && next.y === food.y) {
      score += 10;
      placeFood();
      if (score > best) {
        best = score;
        writeBest(best);
      }
      desktop?.toasts?.info?.("Nice", `Score ${score}`, { duration: 1200 });
    } else {
      snake.pop();
    }
    paintStats();
    draw();
  }

  function die(cause) {
    running = false;
    dead = true;
    clearInterval(timer);
    statusEl.textContent = cause === "wall" ? "Hit the wall" : "Ate itself";
    overlay.hidden = false;
    overlay.replaceChildren(
      h("div", { class: "snake-over" },
        h("b", {}, "Game over"),
        h("span", {}, cause === "wall" ? "You hit the wall." : "You ran into yourself."),
        h("span", { class: "snake-final" }, `score ${score} · best ${best}`),
        h("button", { class: "btn primary small", type: "button", onclick: () => start() }, icon("play"), "Play again"),
      ),
    );
  }

  function togglePause() {
    if (!running || dead) return;
    paused = !paused;
    statusEl.textContent = paused ? "Paused" : "Running";
    overlay.hidden = !paused;
    overlay.replaceChildren(
      ...(paused
        ? [h("div", { class: "snake-over" }, h("b", {}, "Paused"), h("span", {}, "Space or Enter to continue."))]
        : []),
    );
  }

  function paintStats() {
    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
    lengthEl.textContent = String(snake.length);
  }

  function draw() {
    const size = canvas.width / COLS;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    /* board */
    ctx.fillStyle = "#0a1020";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if ((x + y) % 2 === 0) {
          ctx.fillStyle = "rgba(255,255,255,0.016)";
          ctx.fillRect(x * size, y * size, size, size);
        }
      }
    }

    /* food */
    const pulse = 1 + Math.sin(tick / 3) * 0.08;
    ctx.fillStyle = "#f43f5e";
    ctx.beginPath();
    ctx.arc(food.x * size + size / 2, food.y * size + size / 2, (size / 2 - 2) * pulse, 0, Math.PI * 2);
    ctx.fill();

    /* snake */
    snake.forEach((cell, index) => {
      const head = index === 0;
      ctx.fillStyle = head ? "#a855f7" : `rgba(168, 85, 247, ${0.9 - index * 0.012})`;
      roundRect(ctx, cell.x * size + 1, cell.y * size + 1, size - 2, size - 2, head ? 6 : 4);
      if (head) {
        ctx.fillStyle = "#e9d5ff";
        const eye = Math.max(1.6, size * 0.09);
        const cx = cell.x * size + size / 2;
        const cy = cell.y * size + size / 2;
        const offsetX = dir === "left" ? -size * 0.16 : dir === "right" ? size * 0.16 : 0;
        const offsetY = dir === "up" ? -size * 0.16 : dir === "down" ? size * 0.16 : 0;
        ctx.beginPath();
        ctx.arc(cx + offsetX - (dir === "up" || dir === "down" ? size * 0.14 : 0), cy + offsetY - (dir === "left" || dir === "right" ? size * 0.14 : 0), eye, 0, Math.PI * 2);
        ctx.arc(cx + offsetX + (dir === "up" || dir === "down" ? size * 0.14 : 0), cy + offsetY + (dir === "left" || dir === "right" ? size * 0.14 : 0), eye, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function roundRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
    context.fill();
  }

  function onKey(event) {
    const key = event.key;
    const map = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right" };
    if (map[key]) {
      event.preventDefault();
      if (!running && !dead) start();
      turn(map[key]);
    } else if (key === " " || key === "Enter") {
      if (!running || paused) {
        event.preventDefault();
        if (dead) start();
        else togglePause();
      }
    }
  }

  window.addEventListener("keydown", onKey);
  start();

  return () => {
    clearInterval(timer);
    window.removeEventListener("keydown", onKey);
  };
}
