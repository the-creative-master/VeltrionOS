/**
 * Calculator — a real expression parser (no eval), scientific mode, history.
 */
import { h } from "../core/dom.js";
import { icon } from "../core/icons.js";

/* ------------------------------------------------------------- parser --- */
function tokenize(input) {
  const tokens = [];
  let index = 0;
  const source = input.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/π/g, "pi");
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) {
      index++;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      let number = "";
      while (index < source.length && /[0-9._]/.test(source[index])) {
        if (source[index] !== "_") number += source[index];
        index++;
      }
      if (source[index] === "e" && /[0-9+-]/.test(source[index + 1] || "")) {
        number += "e";
        index++;
        if (source[index] === "+" || source[index] === "-") number += source[index++];
        while (index < source.length && /[0-9]/.test(source[index])) number += source[index++];
      }
      tokens.push({ type: "number", value: Number(number) });
      continue;
    }
    if (/[a-zA-Z]/.test(char)) {
      let name = "";
      while (index < source.length && /[a-zA-Z]/.test(source[index])) name += source[index++];
      tokens.push({ type: "ident", value: name.toLowerCase() });
      continue;
    }
    if ("+-*/%^()!,".includes(char)) {
      tokens.push({ type: "op", value: char });
      index++;
      continue;
    }
    throw new Error(`Unexpected character “${char}”`);
  }
  return tokens;
}

const FACTORIAL = (n) => {
  if (n < 0 || !Number.isInteger(n)) throw new Error("Factorial needs a non-negative integer");
  if (n > 170) return Infinity;
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
};

export function evaluate(expression, { degrees = false } = {}) {
  const tokens = tokenize(expression);
  let position = 0;
  const peek = () => tokens[position];
  const eat = (value) => {
    const token = tokens[position];
    if (!token) throw new Error("Unexpected end of expression");
    if (value && token.value !== value) throw new Error(`Expected “${value}”`);
    position++;
    return token;
  };

  const angle = (value) => (degrees ? (value * Math.PI) / 180 : value);
  const unangle = (value) => (degrees ? (value * 180) / Math.PI : value);

  const FUNCTIONS = {
    sin: (x) => Math.sin(angle(x)),
    cos: (x) => Math.cos(angle(x)),
    tan: (x) => Math.tan(angle(x)),
    asin: (x) => unangle(Math.asin(x)),
    acos: (x) => unangle(Math.acos(x)),
    atan: (x) => unangle(Math.atan(x)),
    log: (x) => Math.log10(x),
    ln: (x) => Math.log(x),
    sqrt: (x) => Math.sqrt(x),
    cbrt: (x) => Math.cbrt(x),
    abs: (x) => Math.abs(x),
    round: (x) => Math.round(x),
    floor: (x) => Math.floor(x),
    ceil: (x) => Math.ceil(x),
    exp: (x) => Math.exp(x),
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
  };
  const CONSTANTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2, phi: (1 + Math.sqrt(5)) / 2 };

  function parseExpression() {
    let value = parseTerm();
    while (peek() && peek().type === "op" && ["+", "-"].includes(peek().value)) {
      const op = eat().value;
      const right = parseTerm();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }

  function parseTerm() {
    let value = parseUnary();
    while (peek() && peek().type === "op" && ["*", "/", "%"].includes(peek().value)) {
      const op = eat().value;
      const right = parseUnary();
      if (op === "*") value *= right;
      else if (op === "/") {
        if (right === 0) throw new Error("Division by zero");
        value /= right;
      } else {
        if (right === 0) throw new Error("Modulo by zero");
        value %= right;
      }
    }
    return value;
  }

  function parseUnary() {
    const token = peek();
    if (token && token.type === "op" && token.value === "-") {
      eat();
      return -parseUnary();
    }
    if (token && token.type === "op" && token.value === "+") {
      eat();
      return parseUnary();
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePostfix();
    const token = peek();
    if (token && token.type === "op" && token.value === "^") {
      eat();
      return base ** parseUnary();
    }
    return base;
  }

  function parsePostfix() {
    let value = parsePrimary();
    while (peek() && peek().type === "op" && peek().value === "!") {
      eat();
      value = FACTORIAL(value);
    }
    return value;
  }

  function parsePrimary() {
    const token = peek();
    if (!token) throw new Error("Incomplete expression");
    if (token.type === "number") {
      eat();
      return token.value;
    }
    if (token.type === "ident") {
      const name = eat().value;
      if (name === "ans") return state.ans ?? 0;
      if (name in CONSTANTS) return CONSTANTS[name];
      if (name in FUNCTIONS) {
        if (peek()?.value === "(") {
          eat("(");
          const argument = parseExpression();
          eat(")");
          return FUNCTIONS[name](argument);
        }
        return FUNCTIONS[name](parsePostfix());
      }
      throw new Error(`Unknown name “${name}”`);
    }
    if (token.value === "(") {
      eat("(");
      const value = parseExpression();
      eat(")");
      return value;
    }
    throw new Error(`Unexpected “${token.value}”`);
  }

  if (!tokens.length) return 0;
  const result = parseExpression();
  if (position < tokens.length) throw new Error(`Unexpected “${tokens[position].value}”`);
  if (Number.isNaN(result)) throw new Error("Not a number");
  return result;
}

const state = { ans: 0 };

const format = (value) => {
  if (!Number.isFinite(value)) return value > 0 ? "∞" : "-∞";
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  const abs = Math.abs(value);
  if (abs !== 0 && (abs < 1e-6 || abs >= 1e12)) return value.toExponential(6).replace(/e\+?/, "e");
  return String(Math.round(value * 1e10) / 1e10);
};

/* --------------------------------------------------------------- view --- */
export function mount({ body }) {
  const display = h("div", { class: "calc-display" }, h("div", { class: "calc-history" }), h("div", { class: "calc-value" }, "0"));
  const historyEl = display.firstElementChild;
  const valueEl = display.lastElementChild;
  const pad = h("div", { class: "calc-pad basic" });
  let expression = "";
  let degrees = false;
  let scientific = false;
  let lastResult = null;

  function refresh() {
    valueEl.textContent = expression || "0";
    if (expression.length > 18) valueEl.style.fontSize = "24px";
    else if (expression.length > 12) valueEl.style.fontSize = "30px";
    else valueEl.style.fontSize = "";
  }

  function commit() {
    if (!expression.trim()) return;
    try {
      const result = evaluate(expression, { degrees });
      state.ans = result;
      historyEl.textContent = `${expression} =`;
      expression = format(result).replace(/,/g, "");
      lastResult = result;
      refresh();
    } catch (error) {
      historyEl.textContent = error.message;
      valueEl.classList.add("shake");
      setTimeout(() => valueEl.classList.remove("shake"), 400);
    }
  }

  function press(key) {
    if (key === "AC") {
      expression = "";
      historyEl.textContent = "";
    } else if (key === "DEL") {
      expression = expression.slice(0, -1);
    } else if (key === "=") {
      commit();
      return refresh();
    } else if (key === "±") {
      expression = expression.startsWith("-") ? expression.slice(1) : `-${expression}`;
    } else if (["sin", "cos", "tan", "log", "ln", "√", "abs"].includes(key)) {
      const map = { "√": "sqrt", abs: "abs" };
      expression += `${map[key] || key}(`;
    } else if (key === "π") expression += "pi";
    else if (key === "DEG") {
      degrees = !degrees;
      buildKeys();
      return refresh();
    } else if (key === "x²") expression += "^2";
    else if (key === "xʸ") expression += "^";
    else expression += key;
    refresh();
  }

  function keyButton(label, kind = "", action = null) {
    return h(
      "button",
      {
        class: `calc-key ${kind}`,
        type: "button",
        onclick: () => (action ? action() : press(label)),
      },
      label,
    );
  }

  function buildKeys() {
    pad.className = `calc-pad ${scientific ? "sci" : "basic"}`;
    const keys = scientific
      ? [
          "DEG", "sin(", "cos(", "tan(", "AC",
          "x²", "xʸ", "log(", "ln(", "DEL",
          "π", "7", "8", "9", "÷",
          "√(", "4", "5", "6", "×",
          "abs(", "1", "2", "3", "−",
          "( )", "0", ".", "±", "+",
          "ans", ")", "%", "!", "=",
        ]
      : ["AC", "DEL", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "±", "0", ".", "="];

    pad.replaceChildren(
      ...keys.map((key) => {
        let label = key;
        if (key === "DEG") label = degrees ? "DEG" : "RAD";
        if (key === "( )") {
          return h(
            "button",
            {
              class: "calc-key fn",
              type: "button",
              onclick: () => {
                const open = (expression.match(/\(/g) || []).length;
                const close = (expression.match(/\)/g) || []).length;
                press(open > close ? ")" : "(");
              },
            },
            "( )",
          );
        }
        const kind =
          key === "=" ? "eq" : ["÷", "×", "−", "+", "%", "!"].includes(key) ? "op" : "x²xʸπ√(log(ln(abs(sin(cos(tan(ans)DEGx²".includes(key) && key.length > 1 ? "fn" : "";
        return keyButton(label, kind, key === "=" ? () => press("=") : null);
      }),
    );
  }

  function toggleScientific() {
    scientific = !scientific;
    buildKeys();
    sciBtn.classList.toggle("active", scientific);
  }

  const sciBtn = h(
    "button",
    { class: "btn small ghost", type: "button", onclick: toggleScientific },
    icon("layers"),
    "Scientific",
  );

  body.append(
    h(
      "div",
      { class: "calc" },
      display,
      h("div", { class: "row between" }, sciBtn, h("span", { class: "hint" }, "Enter = calculate")),
      pad,
    ),
  );

  refresh();
  buildKeys();

  const onKey = (event) => {
    if (event.target instanceof HTMLInputElement) return;
    const key = event.key;
    if (/^[0-9.]$/.test(key)) return press(key);
    if (["+", "-", "*", "/", "%", "^", "(", ")", "!"].includes(key)) return press(key);
    if (key === "Enter" || key === "=") {
      event.preventDefault();
      return press("=");
    }
    if (key === "Backspace") return press("DEL");
    if (key === "Escape") return press("AC");
  };
  window.addEventListener("keydown", onKey);

  return () => window.removeEventListener("keydown", onKey);
}
