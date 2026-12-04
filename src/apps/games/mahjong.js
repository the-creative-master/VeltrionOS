/**
 * Mahjong solitaire — the tile-matching game, turtle-style stacks.
 *
 * A tile is free when nothing sits on top of it and at least one side of it, on
 * its own layer, is open. Two free tiles of the same face cancel each other. The
 * board is rebuilt from a layout table so the number of tiles always divides by
 * four (every face appears four times, as in the real game).
 */
import { h } from "../../core/dom.js";
import { icon } from "../../core/icons.js";

/* Faces: dots, bamboo and characters 1-9, the four winds, three dragons and the
   flower tiles — 36 quads, which is the 144 tiles of the real game. */
const SUITS = ["dots", "bamboo", "chars"];
const WINDS = ["E", "S", "W", "N"];
const DRAGONS = [
  { id: "red", label: "中", color: "#e0596a" },
  { id: "green", label: "發", color: "#4ea87a" },
  { id: "white", label: "白", color: "#cfd4e6" },
];
const FLOWERS = ["梅", "蘭"];

const FACES = [
  ...SUITS.flatMap((suit) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((count) => ({ kind: "suit", suit, count, id: `${suit}${count}` }))),
  ...WINDS.map((wind) => ({ kind: "wind", label: wind, id: `wind${wind}` })),
  ...DRAGONS.map((dragon) => ({ kind: "dragon", label: dragon.label, color: dragon.color, id: `dragon${dragon.id}` })),
  ...FLOWERS.map((flower, index) => ({ kind: "flower", label: flower, color: index ? "#7fa8d8" : "#d89a7f", id: `flower${index}` })),
];

/* Layers, bottom first, as row spans — [first column, last column] per row. The
   ragged edges are what let edge tiles be free; a solid block has no legal move
   at all. Counts: 88 + 36 + 16 + 4 = 144 tiles. */
const LAYERS = [
  {
    rows: [
      [1, 10],
      [0, 11],
      [0, 11],
      [1, 10],
      [1, 10],
      [0, 11],
      [0, 11],
      [1, 10],
    ],
  },
  {
    rows: [
      [1, 9],
      [1, 9],
      [1, 9],
      [1, 9],
    ],
    xOffset: 0.5,
    yOffset: 0.5,
  },
  {
    rows: [
      [2, 5],
      [2, 5],
      [2, 5],
      [2, 5],
    ],
    yOffset: 1,
  },
  {
    rows: [
      [3, 4],
      [3, 4],
    ],
    xOffset: 0.5,
    yOffset: 1.5,
  },
];

const TILE_W = 46;
const TILE_H = 62;

/** Total tiles the layout table produces — the game's deck size. */
export const TILE_COUNT = LAYERS.reduce(
  (sum, layer) => sum + layer.rows.reduce((rowSum, [first, last]) => rowSum + (last - first + 1), 0),
  0,
);

export function buildLayout() {
  const tiles = [];
  LAYERS.forEach((layer, depth) => {
    layer.rows.forEach(([first, last], row) => {
      for (let col = first; col <= last; col += 1) {
        tiles.push({
          id: `${depth}-${col}-${row}`,
          layer: depth,
          x: col + (layer.xOffset || 0),
          y: (layer.yOffset || 0) + row,
        });
      }
    });
  });
  return tiles;
}

/** A face drawn with CSS shapes — no font has to be installed for this to read. */
function faceNode(face) {
  if (face.kind === "suit" && face.suit === "dots") {
    const dots = h("span", { class: "mj-dots" });
    for (let index = 0; index < face.count; index += 1) {
      dots.append(h("i", { class: `mj-dot tone-${index % 3}`, style: { gridArea: `${Math.floor(index / 3) + 1} / ${(index % 3) + 1}` } }));
    }
    return dots;
  }
  if (face.kind === "suit" && face.suit === "bamboo") {
    const bars = h("span", { class: "mj-bars" });
    for (let index = 0; index < face.count; index += 1) bars.append(h("i", {}));
    return bars;
  }
  if (face.kind === "suit") {
    return h("span", { class: "mj-chars" }, h("b", {}, String(face.count)), h("em", {}, "萬"));
  }
  if (face.kind === "wind") return h("span", { class: "mj-wind" }, face.label);
  return h("span", { class: "mj-dragon", style: { color: face.color } }, face.label);
}

/**
 * A tile is free when nothing rests on top of it and at least one of its own
 * layer's neighbouring slots is empty. Exported so the smoke test can play the
 * board without a browser.
 */
export function isTileFree(tiles, tile) {
  if (tile.removed) return false;
  const living = tiles.filter((entry) => !entry.removed);
  const covered = living.some(
    (other) => other.layer > tile.layer && Math.abs(other.x - tile.x) < 1 && Math.abs(other.y - tile.y) < 1,
  );
  if (covered) return false;
  const left = living.some(
    (other) => other.layer === tile.layer && Math.abs(other.x - (tile.x - 1)) < 0.01 && Math.abs(other.y - tile.y) < 0.01,
  );
  const right = living.some(
    (other) => other.layer === tile.layer && Math.abs(other.x - (tile.x + 1)) < 0.01 && Math.abs(other.y - tile.y) < 0.01,
  );
  return !left || !right;
}

/** Every legal pair currently on the board. */
/** Four of every face: the 144-tile deck, in a stable order. */
export function makeDeck() {
  return FACES.flatMap((face) => [face, face, face, face]);
}

/** Lay the deck out over the turtle and shuffle it. */
export function dealBoard(random = Math.random) {
  const tiles = buildLayout();
  const pool = makeDeck().slice(0, Math.floor(tiles.length / 4) * 4);
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap], pool[index]];
  }
  tiles.forEach((tile, index) => {
    tile.face = pool[index];
    tile.removed = false;
  });
  return tiles;
}

export function findPairs(tiles) {
  const free = tiles.filter((tile) => isTileFree(tiles, tile));
  const pairs = [];
  for (let i = 0; i < free.length; i += 1) {
    for (let j = i + 1; j < free.length; j += 1) {
      if (free[i].face.id === free[j].face.id) pairs.push([free[i], free[j]]);
    }
  }
  return pairs;
}

export function mount({ body, desktop }) {
  const board = h("div", { class: "mahjong-board" });
  const status = h("span", { class: "mj-status" }, "");
  const root = h(
    "div",
    { class: "mahjong" },
    h(
      "div",
      { class: "mj-bar" },
      h("button", { class: "btn small", type: "button", onclick: () => start() }, icon("refresh"), "New game"),
      h("button", { class: "btn small", type: "button", onclick: () => hint() }, icon("search"), "Hint"),
      h("button", { class: "btn small", type: "button", onclick: () => shuffle() }, icon("layers"), "Shuffle"),
      h("span", { class: "mj-spacer" }),
      status,
    ),
    h("div", { class: "mj-stage" }, board),
  );
  body.append(root);

  let tiles = [];
  let selected = null;
  let won = false;

  const key = (tile) => `${tile.layer}:${tile.x}:${tile.y}`;

  function remaining() {
    return tiles.filter((tile) => !tile.removed);
  }

  const isFree = (tile) => isTileFree(tiles, tile);
  const freeMatches = () => findPairs(tiles);

  function paintStatus() {
    const left = remaining().length;
    status.textContent = won ? "cleared" : `${left} tiles · ${left / 2} pairs`;
  }

  function render() {
    board.replaceChildren(
      ...tiles
        .slice()
        .sort((a, b) => a.layer - b.layer || a.y - b.y || a.x - b.x)
        .filter((tile) => !tile.removed)
        .map((tile) => {
          const node = h(
            "button",
            {
              class: `mj-tile${isFree(tile) ? " is-free" : ""}${selected === tile ? " is-selected" : ""}`,
              type: "button",
              "data-face": tile.face.id,
              style: {
                left: `${tile.x * (TILE_W - 6) + tile.layer * 7 + 10}px`,
                top: `${tile.y * (TILE_H - 14) + tile.layer * 8 + 10}px`,
                zIndex: String(tile.layer * 100 + Math.round(tile.y)),
              },
            },
            faceNode(tile.face),
          );
          node.addEventListener("click", () => pick(tile, node));
          return node;
        }),
    );
    paintStatus();
  }

  function pick(tile, node) {
    if (won || !isFree(tile)) return;
    if (!selected) {
      selected = tile;
      render();
      return;
    }
    if (selected === tile) {
      selected = null;
      render();
      return;
    }
    if (selected.face.id === tile.face.id) {
      selected.removed = true;
      tile.removed = true;
      selected = null;
      if (!remaining().length) {
        won = true;
        desktop?.toasts?.success("Mahjong cleared", "Every pair is gone.");
      }
      render();
      return;
    }
    node.classList.add("is-wrong");
    setTimeout(() => node.classList.remove("is-wrong"), 260);
    selected = tile;
    render();
  }

  function hint() {
    const [first, second] = freeMatches()[0] || [];
    if (!first) {
      desktop?.toasts?.info("No moves left", "Shuffle the board to keep going.");
      return;
    }
    const mark = (tile) => {
      const node = board.querySelector(`[data-face="${tile.face.id}"]`);
      node?.classList.add("is-hint");
      setTimeout(() => node?.classList.remove("is-hint"), 1400);
    };
    mark(first);
    mark(second);
  }

  function shuffle() {
    const living = remaining();
    const faces = living.map((tile) => tile.face);
    for (let index = faces.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [faces[index], faces[swap]] = [faces[swap], faces[index]];
    }
    living.forEach((tile, index) => {
      tile.face = faces[index];
    });
    selected = null;
    render();
    /* A shuffle that leaves no legal move is a broken board. */
    if (!freeMatches().length) setTimeout(shuffle, 120);
  }

  function start() {
    tiles = dealBoard();
    selected = null;
    won = false;
    render();
    if (!freeMatches().length) setTimeout(shuffle, 100);
  }

  start();
  return () => {};
}
