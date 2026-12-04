/**
 * Solitaire — Klondike, draw one, unlimited passes.
 *
 * Click the stock to deal, click a card to pick it up, click where it should go.
 * Double-click sends a card straight to its foundation. The whole run under a
 * face-up card travels with it, which is the only fiddly rule in Klondike.
 */
import { h } from "../../core/dom.js";
import { icon } from "../../core/icons.js";

const SUITS = [
  { id: "S", glyph: "♠", red: false },
  { id: "H", glyph: "♥", red: true },
  { id: "D", glyph: "♦", red: true },
  { id: "C", glyph: "♣", red: false },
];
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const rankValue = (rank) => RANKS.indexOf(rank) + 1;

const cardFace = (card) => `${RANKS.indexOf(card.rank)}${card.suit}`;

function shuffledDeck() {
  const deck = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ suit: suit.id, rank, up: false });
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[swap]] = [deck[swap], deck[index]];
  }
  return deck;
}

export function mount({ body, desktop }) {
  const state = {
    stock: [],
    waste: [],
    foundations: { S: [], H: [], D: [], C: [] },
    tableau: [[], [], [], [], [], [], []],
    moves: 0,
    won: false,
    selected: null,
  };

  const foundationRow = h("div", { class: "sol-foundations" });
  const columnRow = h("div", { class: "sol-columns" });
  const counter = h("span", { class: "sol-stat" }, "0 moves");
  const banner = h("div", { class: "sol-banner", hidden: true });
  const root = h(
    "div",
    { class: "solitaire" },
    h(
      "div",
      { class: "sol-top" },
      h("div", { class: "sol-deck-zone" }),
      h("div", { class: "sol-spacer" }),
      foundationRow,
    ),
    columnRow,
    h(
      "div",
      { class: "sol-bar" },
      counter,
      banner,
      h("button", { class: "btn small", type: "button", onclick: () => deal() }, icon("refresh"), "New game"),
    ),
  );
  body.append(root);
  const deckZone = root.querySelector(".sol-deck-zone");

  function deal() {
    const deck = shuffledDeck();
    state.stock = [];
    state.waste = [];
    state.foundations = { S: [], H: [], D: [], C: [] };
    state.tableau = [[], [], [], [], [], [], []];
    state.moves = 0;
    state.won = false;
    state.selected = null;
    for (let column = 0; column < 7; column += 1) {
      for (let row = 0; row <= column; row += 1) {
        const card = deck.pop();
        card.up = row === column;
        state.tableau[column].push(card);
      }
    }
    state.stock = deck;
    banner.hidden = true;
    render();
  }

  const isRed = (suit) => SUITS.find((entry) => entry.id === suit)?.red;
  const suitGlyph = (suit) => SUITS.find((entry) => entry.id === suit)?.glyph || "";

  function cardNode(card, { stacked = false } = {}) {
    const node = h(
      "div",
      { class: `sol-card${card.up ? "" : " is-down"}${isRed(card.suit) ? " red" : ""}` },
      card.up
        ? [
            h("span", { class: "sol-corner" }, card.rank, h("em", {}, suitGlyph(card.suit))),
            h("span", { class: "sol-pip" }, suitGlyph(card.suit)),
          ]
        : h("span", { class: "sol-back" }, h("i", {}), h("i", {})),
    );
    if (stacked) node.classList.add("is-stacked");
    return node;
  }

  function canDropOnTableau(card, column) {
    const target = state.tableau[column];
    if (!target.length) return rankValue(card.rank) === 13;
    const top = target[target.length - 1];
    if (!top.up) return false;
    return rankValue(card.rank) === rankValue(top.rank) - 1 && isRed(card.suit) !== isRed(top.suit);
  }

  function canDropOnFoundation(card, suit) {
    if (card.suit !== suit) return false;
    return rankValue(card.rank) === state.foundations[suit].length + 1;
  }

  function pickedCards() {
    if (!state.selected) return null;
    const { source, column, index } = state.selected;
    if (source === "waste") {
      const card = state.waste[state.waste.length - 1];
      return card ? [card] : null;
    }
    const pile = state.tableau[column];
    const cards = pile.slice(index);
    if (!cards.length || !cards[0].up) return null;
    return cards;
  }

  function clearSelection() {
    state.selected = null;
  }

  function tryFoundation(suit) {
    const cards = pickedCards();
    if (!cards || cards.length !== 1) return false;
    const card = cards[0];
    if (!canDropOnFoundation(card, suit)) return false;
    state.foundations[suit].push(card);
    removePicked();
    afterMove();
    return true;
  }

  function tryTableau(column) {
    const cards = pickedCards();
    if (!cards) return false;
    if (!canDropOnTableau(cards[0], column)) return false;
    if (state.selected.source === "tableau" && state.selected.column === column) return false;
    state.tableau[column].push(...cards.map((card) => ({ ...card, up: true })));
    removePicked();
    afterMove();
    return true;
  }

  function removePicked() {
    const { source, column, index } = state.selected;
    if (source === "waste") {
      state.waste.pop();
    } else {
      state.tableau[column] = state.tableau[column].slice(0, index);
      const pile = state.tableau[column];
      if (pile.length) pile[pile.length - 1].up = true;
    }
    clearSelection();
  }

  function autoFoundation(columnIndex, cardIndex) {
    const pile = state.tableau[columnIndex];
    if (cardIndex !== pile.length - 1) return false;
    state.selected = { source: "tableau", column: columnIndex, index: cardIndex };
    for (const suit of Object.keys(state.foundations)) {
      if (tryFoundation(suit)) return true;
    }
    clearSelection();
    return false;
  }

  function afterMove() {
    state.moves += 1;
    const done = SUITS.every((suit) => state.foundations[suit.id].length === 13);
    if (done) {
      state.won = true;
      banner.hidden = false;
      banner.textContent = `You won in ${state.moves} moves · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
      desktop?.toasts?.success("Solitaire solved", `${state.moves} moves.`);
    }
    render();
  }

  function drawFromStock() {
    if (state.stock.length) {
      const card = state.stock.pop();
      card.up = true;
      state.waste.push(card);
      state.moves += 1;
    } else if (state.waste.length) {
      state.stock = state.waste
        .reverse()
        .map((card) => ({ ...card, up: false }));
      state.waste = [];
    }
    clearSelection();
    render();
  }

  function render() {
    deckZone.replaceChildren();
    const stock = h(
      "button",
      { class: "sol-slot", type: "button", title: "Deal", onclick: drawFromStock },
      state.stock.length ? cardNode({ up: false }) : h("span", { class: "sol-refill" }, icon("refresh")),
    );
    deckZone.append(stock);
    if (state.waste.length) {
      const card = state.waste[state.waste.length - 1];
      const node = cardNode(card);
      node.classList.add("is-waste");
      const selected = state.selected?.source === "waste";
      node.classList.toggle("is-selected", selected);
      node.addEventListener("click", () => {
        state.selected = selected ? null : { source: "waste" };
        render();
      });
      node.addEventListener("dblclick", () => {
        state.selected = { source: "waste" };
        for (const suit of Object.keys(state.foundations)) if (tryFoundation(suit)) return;
        clearSelection();
        render();
      });
      deckZone.append(node);
    }

    foundationRow.replaceChildren(
      ...SUITS.map((suit) => {
        const pile = state.foundations[suit.id];
        const slot = h(
          "div",
          { class: "sol-slot foundation", "data-suit": suit.id },
          pile.length ? cardNode(pile[pile.length - 1]) : h("span", { class: "sol-suit" }, suit.glyph),
        );
        slot.addEventListener("click", () => {
          if (state.selected && tryFoundation(suit.id)) return;
          render();
        });
        return slot;
      }),
    );

    columnRow.replaceChildren(
      ...state.tableau.map((pile, column) => {
        const node = h("div", { class: "sol-column", "data-column": column });
        pile.forEach((card, index) => {
          const cardEl = cardNode(card, { stacked: index > 0 });
          cardEl.style.setProperty("--offset", `${index * 26}px`);
          if (card.up) {
            const selected =
              state.selected?.source === "tableau" &&
              state.selected.column === column &&
              index >= state.selected.index;
            cardEl.classList.toggle("is-selected", selected);
            cardEl.addEventListener("click", (event) => {
              event.stopPropagation();
              if (state.selected && tryTableau(column)) return;
              state.selected = { source: "tableau", column, index };
              render();
            });
            cardEl.addEventListener("dblclick", (event) => {
              event.stopPropagation();
              autoFoundation(column, index);
            });
          }
          node.append(cardEl);
        });
        node.addEventListener("click", () => {
          if (state.selected && tryTableau(column)) return;
          clearSelection();
          render();
        });
        return node;
      }),
    );
    counter.textContent = `${state.moves} move${state.moves === 1 ? "" : "s"}`;
  }

  deal();
  return () => {};
}
