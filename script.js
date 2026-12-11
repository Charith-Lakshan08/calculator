// 1. Find the expression editor, result, and existing calculator controls.
const expressionInput = document.getElementById("expression");
const display = document.getElementById("display");
const operationDisplay = document.getElementById("operation");
const degreesButton = document.getElementById("degrees-button");
const radiansButton = document.getElementById("radians-button");
const gradiansButton = document.getElementById("gradians-button");
const buttons = document.querySelectorAll("button.calculator-button");

const MAX_EXPRESSION_LENGTH = 1000;
const MAX_EVALUATION_STEPS = 50000;
const operatorSymbols = { add: "+", subtract: "-", multiply: "*", divide: "/", power: "^" };
const functionNames = {
  sine: "sin", cosine: "cos", tangent: "tan",
  arcsine: "asin", arccosine: "acos", arctangent: "atan",
  "square-root": "sqrt", "cube-root": "cbrt", logarithm: "log",
  "natural-log": "ln", exponential: "exp", absolute: "abs", "power-ten": "10^",
  sinh: "sinh", cosh: "cosh", tanh: "tanh", asinh: "asinh", acosh: "acosh", atanh: "atanh",
  "nth-root": "root", "log-base": "log", combination: "ncr", permutation: "npr",
  "degree-to-radian": "rad", "radian-to-degree": "deg", round: "round", gcd: "gcd", lcm: "lcm",
  "random-integer": "randint"
};
const postfixSymbols = { square: "²", cube: "³", reciprocal: "⁻¹", factorial: "!", percent: "%" };

// The editor's value is the expression. Results are stored separately.
let angleMode = "degrees";
let lastAnswer = 0;
let currentResult = null;
let calculationCompleted = false;
let errorMessage = "";
let previousAnswer = 0;
let displayFormat = "decimal";
let overwriteMode = false;
let poweredOff = false;
let editHistory = [""];
let editHistoryIndex = 0;
let calculationHistory = [];
let calculationHistoryIndex = 0;
const calculatorVariables = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, x: 0, y: 0, M: 0 };

function formatResult(number) {
  if (typeof number !== "number" || (typeof AdvancedTools !== "undefined" && AdvancedTools.activeMode === "base")) return AdvancedTools.formatValue(number);
  if (displayFormat === "engineering" && number !== 0) {
    const parts = number.toExponential().split("e");
    const exponent = Number(parts[1]);
    const engineeringExponent = Math.floor(exponent / 3) * 3;
    return formatNumber(Number(parts[0]) * 10 ** (exponent - engineeringExponent)) + " ×10^" + engineeringExponent;
  }
  if (["fraction", "mixed"].includes(displayFormat) && Number.isSafeInteger(number)) return String(number);
  if (["fraction", "mixed"].includes(displayFormat)) {
    let value = Math.abs(number), h0 = 0, h1 = 1, k0 = 1, k1 = 0;
    for (let i = 0; i < 30; i += 1) {
      const whole = Math.floor(value), h = whole * h1 + h0, k = whole * k1 + k0;
      if (k > 1000000 || !Number.isSafeInteger(h)) break;
      [h0, h1, k0, k1] = [h1, h, k1, k];
      if (Math.abs(h / k - Math.abs(number)) < 1e-12 * Math.max(1, Math.abs(number)) || value === whole) break;
      value = 1 / (value - whole);
    }
    if (k1 !== 0) {
      const sign = number < 0 ? "−" : "";
      if (displayFormat === "mixed" && h1 > k1) return "≈ " + sign + Math.floor(h1 / k1) + " " + (h1 % k1) + "/" + k1;
      return "≈ " + sign + h1 + "/" + k1;
    }
  }
  if (displayFormat === "dms") {
    const seconds = requireFinite(Math.round(Math.abs(number) * 3600 * 1e6) / 1e6);
    const degrees = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60);
    return (number < 0 ? "−" : "") + degrees + "° " + minutes + "′ " + formatNumber(seconds % 60) + "″";
  }
  if (displayFormat === "factorized") {
    if (!Number.isInteger(number) || number < 2 || number > 1e9) throw new Error("Factorization needs a whole number from 2 to 1000000000.");
    let remaining = number;
    const factors = [];
    for (let divisor = 2; divisor * divisor <= remaining; divisor += divisor === 2 ? 1 : 2) {
      let power = 0;
      while (remaining % divisor === 0) { remaining /= divisor; power += 1; }
      if (power) factors.push(String(divisor) + (power > 1 ? "^" + power : ""));
    }
    if (remaining > 1) factors.push(String(remaining));
    return factors.join(" × ");
  }
  return formatNumber(number);
}

// 2. Update the display without changing the expression or moving its cursor.
function formatNumber(number) {
  // Rounding affects visible text only, not the stored answer.
  return String(Number(requireFinite(number).toPrecision(12)));
}

function updateDisplay() {
  let resultText;
  if (errorMessage) {
    resultText = errorMessage;
    operationDisplay.textContent = "Edit the expression to correct it, or press AC.";
  } else if (calculationCompleted) {
    resultText = formatResult(currentResult);
    operationDisplay.textContent = "Calculated in " + angleMode + ". The expression above remains editable.";
  } else {
    resultText = expressionInput.value.trim() ? "—" : "0";
    operationDisplay.textContent = "Enter an expression, then press =. " + (overwriteMode ? "Overwrite" : "Insert") + " mode · " + ({ degrees: "DEG", radians: "RAD", gradians: "GRAD" }[angleMode]) + ".";
  }

  // Avoid repeated live-region announcements when only the expression changes.
  if (display.textContent !== resultText) {
    display.textContent = resultText;
  }
  display.setAttribute("aria-label", "Calculation result " + resultText);
  display.classList.toggle("is-error", Boolean(errorMessage));
  expressionInput.setAttribute("aria-invalid", String(Boolean(errorMessage)));
  degreesButton.setAttribute("aria-pressed", String(angleMode === "degrees"));
  radiansButton.setAttribute("aria-pressed", String(angleMode === "radians"));
  gradiansButton.setAttribute("aria-pressed", String(angleMode === "gradians"));
  if (globalThis.calculatorDisplay) globalThis.calculatorDisplay.update();
}

function markAsEditing() {
  calculationCompleted = false;
  currentResult = null;
  errorMessage = "";
  displayFormat = "decimal";
}

function clearCalculator() {
  expressionInput.value = "";
  expressionInput.setSelectionRange(0, 0);
  lastAnswer = 0;
  previousAnswer = 0;
  rememberEdit();
  markAsEditing();
  updateDisplay();
}

function showError(message) {
  markAsEditing();
  errorMessage = message;
  updateDisplay();
}

// 3. Edit text at the cursor, including selected text and previous results.
function cursorIsAtEnd() {
  return expressionInput.selectionStart === expressionInput.value.length &&
    expressionInput.selectionEnd === expressionInput.value.length;
}

function prepareForInput(continueFromAnswer) {
  if (calculationCompleted && cursorIsAtEnd()) {
    expressionInput.value = continueFromAnswer ? "Ans" : "";
    const end = expressionInput.value.length;
    expressionInput.setSelectionRange(end, end);
  }
}

function replaceSelection(text) {
  const start = expressionInput.selectionStart;
  let end = expressionInput.selectionEnd;
  if (overwriteMode && start === end && text) end = Math.min(expressionInput.value.length, end + text.length);
  const next = expressionInput.value.slice(0, start) + text + expressionInput.value.slice(end);

  if (next.length > MAX_EXPRESSION_LENGTH) {
    showError("Keep the expression within 1000 characters.");
    return;
  }

  expressionInput.value = next;
  const cursor = start + text.length;
  expressionInput.setSelectionRange(cursor, cursor);
  markAsEditing();
  rememberEdit();
  updateDisplay();

  if (cursor === next.length) {
    expressionInput.scrollTop = expressionInput.scrollHeight;
  }
}

function insertText(text, continueFromAnswer = false) {
  prepareForInput(continueFromAnswer);
  replaceSelection(text);
}

function prefixEndsWithValue(prefix) {
  return /[0-9)π!%²³¹A-FxyM]$/.test(prefix) || /(?:Ans|pi|e)$/i.test(prefix);
}

function insertAtom(text) {
  prepareForInput(false);
  const prefix = expressionInput.value.slice(0, expressionInput.selectionStart);
  replaceSelection((prefixEndsWithValue(prefix) ? "*" : "") + text);
}

function inputDigit(digit) {
  prepareForInput(false);
  const start = expressionInput.selectionStart;
  const end = expressionInput.selectionEnd;
  const prefix = expressionInput.value.slice(0, start);

  if (start === end && /(?:[)π!%²³¹A-FxyM]|Ans|pi|e)$/.test(prefix)) {
    replaceSelection("*" + digit);
  } else {
    // Replace a lone leading zero, but preserve fractional zeros such as 0.005.
    const number = prefix.match(/[0-9.]+$/);
    if (start === end && number && number[0] === "0") {
      expressionInput.setSelectionRange(start - 1, end);
    }
    replaceSelection(digit);
  }
}

function inputDecimal() {
  prepareForInput(false);
  const start = expressionInput.selectionStart;
  const end = expressionInput.selectionEnd;
  const prefix = expressionInput.value.slice(0, start);
  const suffix = expressionInput.value.slice(end);
  const leftNumber = prefix.match(/[0-9.]*$/)[0];
  const rightNumber = suffix.match(/^[0-9.]*/)[0];

  if (leftNumber.includes(".") || rightNumber.includes(".")) {
    return;
  }

  if (leftNumber === "" && prefixEndsWithValue(prefix)) {
    replaceSelection("*0.");
  } else {
    replaceSelection(leftNumber === "" ? "0." : ".");
  }
}

function insertOperator(symbol) {
  prepareForInput(true);
  const start = expressionInput.selectionStart;
  const end = expressionInput.selectionEnd;
  const prefix = expressionInput.value.slice(0, start);

  if (prefix.trim() === "" && symbol !== "-" && symbol !== "+") {
    replaceSelection("Ans" + symbol);
    return;
  }

  // An operator can be replaced; minus can also begin a negative operand.
  const trailingOperators = prefix.match(/[+\-*/^]+$/);
  if (start === end && trailingOperators && symbol !== "-") {
    const beforeOperators = prefix.slice(0, -trailingOperators[0].length);
    if (prefixEndsWithValue(beforeOperators)) {
      expressionInput.setSelectionRange(start - trailingOperators[0].length, end);
    }
  }
  replaceSelection(symbol);
}

function insertFunction(name) {
  if (calculationCompleted && cursorIsAtEnd()) {
    expressionInput.value = name + "(Ans)";
    expressionInput.setSelectionRange(expressionInput.value.length, expressionInput.value.length);
    markAsEditing();
    rememberEdit();
    updateDisplay();
    return;
  }

  const selected = expressionInput.value.slice(expressionInput.selectionStart, expressionInput.selectionEnd);
  if (selected) {
    replaceSelection(name + "(" + selected + ")");
  } else {
    insertAtom(name + "(");
  }
}

function insertPostfix(symbol) {
  const selected = expressionInput.value.slice(expressionInput.selectionStart, expressionInput.selectionEnd);
  if (selected) {
    replaceSelection("(" + selected + ")" + symbol);
  } else {
    const empty = !expressionInput.value.trim();
    insertText((empty ? "0" : "") + symbol, true);
  }
}

function insertClosingParenthesis() {
  const prefix = expressionInput.value.slice(0, expressionInput.selectionStart);
  const opens = (prefix.match(/\(/g) || []).length;
  const closes = (prefix.match(/\)/g) || []).length;
  if (opens > closes) {
    insertText(")");
  }
}

function negateExpression() {
  if (calculationCompleted && cursorIsAtEnd()) {
    expressionInput.value = "-Ans";
    expressionInput.setSelectionRange(4, 4);
    markAsEditing();
    rememberEdit();
    updateDisplay();
    return;
  }

  const selected = expressionInput.value.slice(expressionInput.selectionStart, expressionInput.selectionEnd);
  if (selected) {
    replaceSelection("-(" + selected + ")");
  } else if (!expressionInput.value.trim() || /[+\-*/^(]\s*$/.test(expressionInput.value)) {
    insertText("-");
  } else {
    const text = "-(" + expressionInput.value + ")";
    expressionInput.setSelectionRange(0, expressionInput.value.length);
    replaceSelection(text);
  }
}

function backspace() {
  let start = expressionInput.selectionStart;
  const end = expressionInput.selectionEnd;

  if (start === end && start > 0) {
    const prefix = expressionInput.value.slice(0, start);
    // A function template inserted by one key can be removed by one backspace.
    const template = prefix.match(/(?:asin|acos|atan|sqrt|cbrt|sin|cos|tan|log|ln|exp|abs|inv|10\^)\($/);
    start -= template ? template[0].length : (prefix.endsWith("⁻¹") ? 2 : 1);
  }
  expressionInput.setSelectionRange(start, end);
  replaceSelection("");
}

function moveCursor(direction) {
  const start = expressionInput.selectionStart;
  const end = expressionInput.selectionEnd;
  const cursor = start === end ? start + direction : (direction < 0 ? start : end);
  const position = Math.max(0, Math.min(expressionInput.value.length, cursor));
  expressionInput.setSelectionRange(position, position);
  expressionInput.focus({ preventScroll: true });
  markAsEditing();
  updateDisplay();
}

// 4. Mathematical helpers validate their inputs and return numbers.
function requireFinite(number) {
  if (!Number.isFinite(number)) {
    throw new Error("The number or result is out of range.");
  }
  return number;
}

function createEvaluationBudget() {
  return { remaining: MAX_EVALUATION_STEPS };
}

function calculatePower(base, exponent) {
  if (base === 0 && exponent <= 0) {
    throw new Error("Zero needs a positive exponent.");
  }
  if (base < 0 && !Number.isInteger(exponent)) {
    throw new Error("Use a whole-number exponent for a negative base, or use cbrt().");
  }
  return requireFinite(Math.pow(base, exponent));
}

function calculateFactorial(number) {
  if (!Number.isInteger(number) || number < 0 || number > 170) {
    throw new Error("Factorial needs a whole number from 0 to 170.");
  }
  let result = 1;
  for (let factor = 2; factor <= number; factor += 1) {
    result *= factor;
  }
  return result;
}

function calculateTrigonometry(number, name, mode) {
  const radians = mode === "degrees" ? (number % 360) * Math.PI / 180 : mode === "gradians" ? (number % 400) * Math.PI / 200 : number;
  const quarterTurns = (radians % (2 * Math.PI)) / (Math.PI / 2);

  if (Number.isInteger(quarterTurns)) {
    const quadrant = ((quarterTurns % 4) + 4) % 4;
    if (name === "sin") return [0, 1, 0, -1][quadrant];
    if (name === "cos") return [1, 0, -1, 0][quadrant];
    if (quadrant % 2 !== 0) {
      throw new Error("Tangent is undefined at this angle.");
    }
    return 0;
  }

  if (name === "sin") return Math.sin(radians);
  if (name === "cos") return Math.cos(radians);
  return Math.tan(radians);
}

function combination(n, r, permutation = false) {
  if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n || n > 10000) {
    throw new Error("Use whole numbers with 0 ≤ r ≤ n ≤ 10000.");
  }
  let result = 1;
  const count = permutation ? r : Math.min(r, n - r);
  for (let i = 1; i <= count; i += 1) result = requireFinite(result * (n - i + 1) / (permutation ? 1 : i));
  return Math.round(result);
}

const SUPPORTED_FUNCTION_NAMES = [
  "sin", "cos", "tan", "asin", "acos", "atan", "sqrt", "cbrt", "log", "ln", "exp", "abs", "inv",
  "sinh", "cosh", "tanh", "asinh", "acosh", "atanh", "root", "ncr", "npr", "gcd", "lcm",
  "rad", "deg", "round", "floor", "ceil", "rand", "randint", "sum", "mean", "min", "max",
  "frac", "mix", "integral", "diff", "sumx", "prodx", "det", "trn", "rank", "trace", "identity",
  "dot", "cross", "norm", "unit", "angle", "conj", "re", "im", "arg", "pol", "rec", "and", "or", "xor", "not", "shl", "shr", "convert"
];

function calculateFunction(name, args, mode) {
  if (typeof AdvancedTools !== "undefined") {
    const value = AdvancedTools.functionValue(name, args);
    if (value !== undefined) return checkedValue(value);
  }
  args.forEach(requireFinite);
  if (name === "rand") {
    if (args.length) throw new Error("rand() takes no arguments.");
    return Math.random();
  }
  if (["sum", "mean", "min", "max"].includes(name)) {
    if (!args.length) throw new Error(name + "() needs at least one value.");
    if (name === "min") return Math.min(...args);
    if (name === "max") return Math.max(...args);
    const sum = args.reduce((total, value) => total + value, 0);
    if (name === "mean") {
      // Keep ordinary arithmetic (including exact Base-N integer means).
      // Scale only when the intermediate sum exceeds the numerical range.
      if (Number.isFinite(sum)) return sum / args.length;
      const scale = Math.max(...args.map(Math.abs));
      return args.reduce((total, value) => total + value / scale, 0) / args.length * scale;
    }
    return sum;
  }
  const twoArguments = ["root", "ncr", "npr", "gcd", "lcm", "randint"];
  if ((twoArguments.includes(name) && args.length !== 2) ||
      (["log", "round"].includes(name) && ![1, 2].includes(args.length)) ||
      (!twoArguments.includes(name) && !["log", "round"].includes(name) && args.length !== 1)) {
    throw new Error("Check the number of arguments for " + name + "().");
  }
  const [number, second] = args;
  switch (name) {
    case "sin":
    case "cos":
    case "tan":
      return calculateTrigonometry(number, name, mode);
    case "asin":
    case "acos":
    case "atan": {
      if (name !== "atan" && (number < -1 || number > 1)) throw new Error("asin() and acos() need a value from -1 to 1.");
      let angle;
      if (name === "asin") angle = Math.asin(number);
      else if (name === "acos") angle = Math.acos(number);
      else angle = Math.atan(number);
      return angle * (mode === "degrees" ? 180 / Math.PI : mode === "gradians" ? 200 / Math.PI : 1);
    }
    case "sqrt":
      if (number < 0) throw new Error("Cannot square root a negative number.");
      return Math.sqrt(number);
    case "cbrt": return Math.cbrt(number);
    case "log":
      if (number <= 0) throw new Error("Logarithms need a positive number.");
      if (second !== undefined && (second <= 0 || second === 1)) throw new Error("A logarithm base must be positive and different from 1.");
      return second === undefined ? Math.log10(number) : Math.log(number) / Math.log(second);
    case "ln":
      if (number <= 0) throw new Error("Logarithms need a positive number.");
      return Math.log(number);
    case "exp": return Math.exp(number);
    case "abs": return Math.abs(number);
    case "inv":
      if (number === 0) throw new Error("Cannot divide by zero.");
      return 1 / number;
    case "sinh": return Math.sinh(number);
    case "cosh": return Math.cosh(number);
    case "tanh": return Math.tanh(number);
    case "asinh": return Math.asinh(number);
    case "acosh":
      if (number < 1) throw new Error("acosh() needs a value of at least 1.");
      return Math.acosh(number);
    case "atanh":
      if (Math.abs(number) >= 1) throw new Error("atanh() needs a value strictly between -1 and 1.");
      return Math.atanh(number);
    case "root":
      if (second === 0) throw new Error("The root index cannot be zero.");
      if (number < 0 && (!Number.isInteger(second) || Math.abs(second % 2) !== 1)) throw new Error("A negative value needs an odd whole-number root index.");
      if (number === 0 && second < 0) throw new Error("A zero root cannot have a negative index.");
      return number < 0 ? -Math.pow(-number, 1 / second) : Math.pow(number, 1 / second);
    case "ncr": return combination(number, second);
    case "npr": return combination(number, second, true);
    case "gcd":
    case "lcm": {
      if (!Number.isSafeInteger(number) || !Number.isSafeInteger(second)) throw new Error("Use safe whole-number arguments for gcd() and lcm().");
      let a = Math.abs(number), b = Math.abs(second);
      while (b !== 0) [a, b] = [b, a % b];
      const result = name === "gcd" ? a : a === 0 ? 0 : Math.abs(number / a * second);
      if (!Number.isSafeInteger(result)) throw new Error("This integer result is too large to represent exactly.");
      return result;
    }
    case "rad": return number * Math.PI / 180;
    case "deg": return number * 180 / Math.PI;
    case "round": {
      const places = second === undefined ? 0 : second;
      if (!Number.isInteger(places) || Math.abs(places) > 12) throw new Error("Round to a whole-number place from -12 to 12.");
      // An integer already has no decimal fraction to round. Avoid multiplying
      // a very large integer by a decimal scale that would overflow.
      if (places >= 0 && Number.isInteger(number)) return number;
      return Math.round(number * 10 ** places) / 10 ** places;
    }
    case "floor": return Math.floor(number);
    case "ceil": return Math.ceil(number);
    case "randint":
      if (!Number.isSafeInteger(number) || !Number.isSafeInteger(second) || number > second || second - number > 1e9) throw new Error("Use whole-number random bounds, lower first, no more than 1000000000 apart.");
      return number + Math.floor(Math.random() * (second - number + 1));
    default: throw new Error("Unknown function: " + name + ".");
  }
}

// 5. Tokenize the expression into numbers, names, operators, and parentheses.
// This reads only supported mathematical syntax: no JavaScript is executed.
function tokenize(text) {
  if (text.length > MAX_EXPRESSION_LENGTH) {
    throw new Error("Keep the expression within 1000 characters.");
  }
  const source = text.replace(/×/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-")
    .replace(/(sin|cos|tan)⁻¹/gi, "a$1").replace(/√/g, "sqrt").replace(/∛/g, "cbrt");
  const tokens = [];
  let index = 0;

  while (index < source.length) {
    const rest = source.slice(index);
    if (/^\s/.test(rest)) {
      index += 1;
      continue;
    }

    const inBase = typeof AdvancedTools !== "undefined" && AdvancedTools.activeMode === "base";
    const number = inBase ? rest.match(/^[0-9A-F]+(?![A-Za-z0-9])/i) : rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
    if (number) {
      tokens.push({ type: "number", value: inBase ? 0 : requireFinite(Number(number[0])), raw: number[0] });
      index += number[0].length;
    } else if (rest.startsWith("⁻¹")) {
      tokens.push({ type: "symbol", value: "⁻¹" });
      index += 2;
    } else {
      const name = rest.match(/^[a-zA-Z]+/);
      if (name) {
        tokens.push({ type: "name", value: name[0].toLowerCase(), raw: name[0] });
        index += name[0].length;
      } else if (source[index] === "π") {
        tokens.push({ type: "name", value: "pi" });
        index += 1;
      } else if ("+-*/^()!%²³,".includes(source[index])) {
        tokens.push({ type: "symbol", value: source[index] });
        index += 1;
      } else {
        throw new Error("Unsupported character: " + source[index] + ".");
      }
    }

    if (tokens.length > 512) {
      throw new Error("This expression has too many parts. Split it into smaller calculations.");
    }
  }
  tokens.push({ type: "end", value: "" });
  return tokens;
}

// 6. A small recursive-descent parser handles precedence and nested expressions.
// Each function reads one level: sums -> products -> signs -> powers -> values.
function evaluateExpression(text, mode, answer, variables = calculatorVariables,
    budget = createEvaluationBudget()) {
  const tokens = tokenize(text);
  // Nested numerical callbacks share this object instead of starting over.
  // Charge for expression size as well as the number of callback evaluations.
  budget.remaining -= tokens.length;
  if (budget.remaining < 0) {
    throw new Error("This calculation is too complex. Use fewer terms or simpler nested functions.");
  }
  let position = 0;
  let bracketDepth = 0;
  const names = SUPPORTED_FUNCTION_NAMES;

  function peek() {
    return tokens[position];
  }

  function match(symbol) {
    if (peek().value === symbol && peek().type === "symbol") {
      position += 1;
      return true;
    }
    return false;
  }

  function readBrackets() {
    bracketDepth += 1;
    if (bracketDepth > 64) throw new Error("Use fewer nested brackets.");
    const value = readSum();
    if (!match(")")) throw new Error("Close the bracket with ).");
    bracketDepth -= 1;
    return value;
  }

  function readValue() {
    const token = peek();
    if (token.type === "number") {
      position += 1;
      return typeof AdvancedTools !== "undefined" ? AdvancedTools.numberValue(token.raw, token.value) : token.value;
    }
    if (match("(")) return readBrackets();

    if (token.type === "name") {
      position += 1;
      if (typeof AdvancedTools !== "undefined") {
        const named = AdvancedTools.namedValue(token.raw || token.value);
        if (named !== undefined) return checkedValue(named);
      }
      const variable = token.raw && token.raw.length === 1 ? token.raw : token.value;
      if (Object.hasOwn(variables, variable)) return requireFinite(variables[variable]);
      if (token.value === "pi") return Math.PI;
      if (token.value === "e") return Math.E;
      if (token.value === "ans") return checkedValue(answer);
      if (token.value === "preans") return checkedValue(previousAnswer);
      if (!names.includes(token.value)) throw new Error("Unknown name: " + token.value + ".");
      if (!match("(")) throw new Error("Write " + token.value + "(...) with brackets.");
      bracketDepth += 1;
      if (bracketDepth > 64) throw new Error("Use fewer nested brackets.");
      if (["integral", "diff", "sumx", "prodx"].includes(token.value)) {
        // The first argument is a function of x, evaluated only by the numerical tool.
        const start = position;
        let depth = 0;
        while (peek().type !== "end") {
          if (peek().value === "," && depth === 0) break;
          if (peek().value === "(" ) depth += 1;
          if (peek().value === ")") { if (depth === 0) break; depth -= 1; }
          position += 1;
        }
        const body = tokens.slice(start, position).map(part => part.raw || String(part.value)).join(" ");
        if (!body || !match(",")) throw new Error("Complete the function and its bounds.");
        const bounds = [];
        do { bounds.push(readSum()); } while (match(","));
        if (!match(")")) throw new Error("Close the template with ).");
        bracketDepth -= 1;
        return checkedValue(AdvancedTools.boundFunction(token.value, body, bounds, mode, answer, variables, budget));
      }
      const args = [];
      if (!match(")")) {
        do { args.push(readSum()); } while (match(","));
        if (!match(")")) throw new Error("Close the bracket with ).");
      }
      bracketDepth -= 1;
      return checkedValue(calculateFunction(token.value, args, mode));
    }

    if (token.type === "end") throw new Error("Complete the expression with a number.");
    throw new Error("Enter a number or function before " + token.value + ".");
  }

  function readPostfix() {
    let value = readValue();
    while (true) {
      if (match("!")) value = calculateFactorial(value);
      else if (match("%")) value /= 100;
      else if (match("²")) value = binaryValue("^", value, 2);
      else if (match("³")) value = binaryValue("^", value, 3);
      else if (match("⁻¹")) {
        if (value === 0) throw new Error("Cannot divide by zero.");
        value = binaryValue("^", value, -1);
      } else break;
      value = checkedValue(value);
    }
    return value;
  }

  function readPower() {
    const base = readPostfix();
    // Reading the exponent through readSign also allows 2^-3 and 2^3^2.
    return match("^") ? binaryValue("^", base, readSign()) : base;
  }

  function readSign() {
    if (match("+")) return readSign();
    if (match("-")) return binaryValue("*", -1, readSign());
    return readPower();
  }

  function readImplicitProduct() {
    let value = readSign();
    while (peek().type === "name" || peek().type === "number" || peek().value === "(") {
      // Two numeric literals cannot be joined by a missing operator.
      if (peek().type === "number" && tokens[position - 1].type === "number") {
        throw new Error("Check the decimal point or add an operator between numbers.");
      }
      value = binaryValue("*", value, readSign());
    }
    return value;
  }

  function readProduct() {
    let value = readImplicitProduct();
    while (true) {
      if (match("*")) {
        value = binaryValue("*", value, readImplicitProduct());
      } else if (match("/")) {
        const divisor = readImplicitProduct();
        if (divisor === 0) throw new Error("Cannot divide by zero.");
        value = binaryValue("/", value, divisor);
      } else break;
    }
    return value;
  }

  function readSum() {
    let value = readProduct();
    while (true) {
      if (match("+")) value = binaryValue("+", value, readProduct());
      else if (match("-")) value = binaryValue("-", value, readProduct());
      else break;
    }
    return value;
  }

  const result = readSum();
  if (peek().type !== "end") {
    throw new Error("Unexpected " + peek().value + ". Check the brackets and operators.");
  }
  return checkedValue(result);
}

function checkedValue(value) {
  return typeof AdvancedTools !== "undefined" ? AdvancedTools.checked(value) : requireFinite(value);
}

function binaryValue(operator, left, right) {
  if (typeof AdvancedTools !== "undefined") return AdvancedTools.binary(operator, left, right);
  if (operator === "^") return calculatePower(left, right);
  return requireFinite(operator === "+" ? left + right : operator === "-" ? left - right : operator === "*" ? left * right : left / right);
}

// 7. Equals evaluates the whole expression and keeps it visible for correction.
function calculateEquals() {
  const text = expressionInput.value.trim();
  if (!text) return;
  if (text.includes("□")) { showError("Complete the highlighted template."); const slot = text.indexOf("□"); expressionInput.setSelectionRange(slot, slot + 1); if (typeof MathDisplay !== "undefined") MathDisplay.update(); return; }

  // Like a scientific calculator, allow omitted closing brackets at the end.
  const opens = (text.match(/\(/g) || []).length;
  const closes = (text.match(/\)/g) || []).length;
  const completedText = text + ")".repeat(Math.max(0, opens - closes));

  try {
    const result = evaluateExpression(completedText, angleMode, lastAnswer);
    expressionInput.value = completedText;
    expressionInput.setSelectionRange(completedText.length, completedText.length);
    currentResult = result;
    previousAnswer = lastAnswer;
    lastAnswer = result;
    calculationCompleted = true;
    errorMessage = "";
    rememberEdit();
    if (calculationHistory[calculationHistory.length - 1] !== completedText) {
      calculationHistory.push(completedText);
      if (calculationHistory.length > 50) calculationHistory.shift();
    }
    calculationHistoryIndex = calculationHistory.length;
  } catch (error) {
    markAsEditing();
    errorMessage = error.message;
  }
  updateDisplay();
}

// Editor history and hardware-style memory controls.
function rememberEdit() {
  const text = expressionInput.value;
  if (editHistory[editHistoryIndex] === text) return;
  editHistory = editHistory.slice(0, editHistoryIndex + 1);
  editHistory.push(text);
  if (editHistory.length > 100) editHistory.shift();
  editHistoryIndex = editHistory.length - 1;
}

function undoEdit(direction) {
  editHistoryIndex = Math.max(0, Math.min(editHistory.length - 1, editHistoryIndex + direction));
  expressionInput.value = editHistory[editHistoryIndex];
  expressionInput.setSelectionRange(expressionInput.value.length, expressionInput.value.length);
  markAsEditing();
  updateDisplay();
}

function recallCalculation(direction) {
  if (!calculationHistory.length) return;
  calculationHistoryIndex = Math.max(0, Math.min(calculationHistory.length - 1, calculationHistoryIndex + direction));
  expressionInput.value = calculationHistory[calculationHistoryIndex];
  expressionInput.setSelectionRange(expressionInput.value.length, expressionInput.value.length);
  markAsEditing(); rememberEdit(); updateDisplay();
}

function insertFraction(mixed = false) {
  if (calculationCompleted && cursorIsAtEnd()) {
    expressionInput.setSelectionRange(0, expressionInput.value.length);
    replaceSelection(mixed ? "(Ans+(/))" : "(Ans/)");
    const cursor = expressionInput.value.length - (mixed ? 3 : 1);
    expressionInput.setSelectionRange(cursor, cursor);
    return;
  }
  const start = expressionInput.selectionStart;
  const selected = expressionInput.value.slice(start, expressionInput.selectionEnd);
  const prefix = expressionInput.value.slice(0, start);
  const multiplication = !selected && prefixEndsWithValue(prefix) ? "*" : "";
  const text = mixed ? "(" + (selected || "0") + "+(/))" : "(" + selected + "/)";
  replaceSelection(multiplication + text);
  const cursor = start + multiplication.length + (mixed ? (selected ? selected.length + 3 : 1) : (selected ? selected.length + 2 : 1));
  // Select the placeholder zero so the next digit replaces it.
  expressionInput.setSelectionRange(cursor, cursor + (mixed && !selected ? 1 : 0));
}

function readCurrentValue() {
  const value = calculationCompleted ? currentResult : expressionInput.value.trim() ? evaluateExpression(expressionInput.value, angleMode, lastAnswer) : 0;
  if (typeof value !== "number") throw new Error("Variable memory requires a real scalar result.");
  return requireFinite(value);
}

function storeVariable(name) {
  if (!Object.hasOwn(calculatorVariables, name)) throw new Error("Choose an available variable.");
  calculatorVariables[name] = readCurrentValue();
  synchronizeVariableFields([name]);
  updateDisplay();
  operationDisplay.textContent = name + " = " + formatNumber(calculatorVariables[name]) + " stored.";
}

function synchronizeVariableFields(names) {
  if (typeof AdvancedTools !== "undefined") AdvancedTools.synchronizeVariables(names);
}

function acceptToolAnswer(value) {
  requireFinite(value);
  previousAnswer = lastAnswer;
  lastAnswer = value;
  currentResult = value;
  expressionInput.value = "Ans";
  expressionInput.setSelectionRange(3, 3);
  calculationCompleted = true;
  errorMessage = "";
  displayFormat = "decimal";
  rememberEdit();
  updateDisplay();
}

function setResultFormat(format) {
  if (!calculationCompleted) calculateEquals();
  if (!calculationCompleted) return;
  if (typeof currentResult !== "number") throw new Error("Select a real scalar result to change this format.");
  displayFormat = format === "fraction" && displayFormat === "fraction" ? "decimal" : format;
  try {
    formatResult(currentResult);
    updateDisplay();
    if (displayFormat === "fraction") operationDisplay.textContent = "Fraction approximation, denominator at most 1000000. S↔D returns to decimal.";
  } catch (error) { showError(error.message); }
}

function resetApplication() {
  setPoweredOff(false);
  for (const name of Object.keys(calculatorVariables)) calculatorVariables[name] = 0;
  angleMode = "degrees"; overwriteMode = false;
  editHistory = [""]; editHistoryIndex = 0;
  calculationHistory = []; calculationHistoryIndex = 0;
  if (typeof AdvancedTools !== "undefined") AdvancedTools.reset();
  clearCalculator();
}

function setPoweredOff(value) {
  poweredOff = value;
  const casing = document.getElementById("calculator");
  casing.classList.toggle("is-off", value);
  casing.querySelectorAll("button, select, textarea, input").forEach(control => {
    if (control.dataset.action !== "power-on") control.disabled = value;
  });
}

function runEquals() {
  if (typeof AdvancedTools !== "undefined") AdvancedTools.run();
  else calculateEquals();
}

// 8. Primary keys and dropdown alternatives share one action dispatcher.
function handleButtonClick(button) {
  const action = button.dataset.action;
  const digit = button.dataset.value;
  if (poweredOff && action !== "power-on") return;
  try {
    if (typeof AdvancedTools !== "undefined" && AdvancedTools.handleKey(button)) return;
    if (digit !== undefined) inputDigit(digit);
    else if (action === "clear") clearCalculator();
    else if (action === "equals") runEquals();
    else if (action === "decimal") inputDecimal();
    else if (action === "backspace") backspace();
    else if (action === "cursor-left") moveCursor(-1);
    else if (action === "cursor-right") moveCursor(1);
    else if (action === "history-prev") recallCalculation(-1);
    else if (action === "history-next") recallCalculation(1);
    else if (action === "open-parenthesis") insertAtom("(");
    else if (action === "close-parenthesis") insertClosingParenthesis();
    else if (action === "toggle-sign") negateExpression();
    else if (action === "negative-sign") insertText("-");
    else if (action === "answer") insertAtom("Ans");
    else if (action === "previous-answer") insertAtom("PreAns");
    else if (action === "pi") insertAtom("π");
    else if (action === "euler") insertAtom("e");
    else if (action === "variable-x") insertAtom("x");
    else if (action === "comma") insertText(",");
    else if (action === "equation-sign") insertText("=");
    else if (action === "random") insertAtom("rand()");
    else if (action === "fraction") insertFraction();
    else if (action === "mixed-fraction") insertFraction(true);
    else if (action === "scientific-exponent") {
      if (calculationCompleted && cursorIsAtEnd()) insertText("*10^(", true);
      else if (prefixEndsWithValue(expressionInput.value.slice(0, expressionInput.selectionStart))) insertText("*10^(");
      else insertAtom("10^(");
    } else if (["degrees", "radians", "gradians"].includes(action)) {
      angleMode = action; markAsEditing(); updateDisplay();
      if (typeof AdvancedTools !== "undefined") AdvancedTools.angleChanged();
    } else if (action === "power-on") {
      setPoweredOff(false);
      if (typeof AdvancedTools !== "undefined") AdvancedTools.selectMode("calculate");
      clearCalculator();
    } else if (action === "power-off") {
      if (typeof AdvancedTools !== "undefined") AdvancedTools.selectMode("calculate");
      clearCalculator();
      setPoweredOff(true);
      display.textContent = "OFF";
      operationDisplay.textContent = "Press ON to return to the calculator.";
    } else if (action === "variables" && typeof AdvancedTools !== "undefined") AdvancedTools.selectMode("variables");
    else if (action === "integral" && typeof AdvancedTools !== "undefined") AdvancedTools.selectMode("calculus", "integral");
    else if (action === "undo") undoEdit(-1);
    else if (action === "redo") undoEdit(1);
    else if (action === "toggle-overwrite") { overwriteMode = !overwriteMode; updateDisplay(); }
    else if (action === "reset-app") resetApplication();
    else if (action === "memory-clear-all") {
      for (const name of Object.keys(calculatorVariables)) calculatorVariables[name] = 0;
      synchronizeVariableFields();
      updateDisplay(); operationDisplay.textContent = "Variables cleared.";
    } else if (action === "memory-clear") {
      calculatorVariables.M = 0;
      synchronizeVariableFields(["M"]);
      updateDisplay();
    }
    else if (action === "memory-add" || action === "memory-subtract") {
      calculatorVariables.M = requireFinite(calculatorVariables.M + (action === "memory-add" ? 1 : -1) * readCurrentValue());
      synchronizeVariableFields(["M"]);
      updateDisplay(); operationDisplay.textContent = "M = " + formatNumber(calculatorVariables.M);
    } else if (action === "format-fraction") setResultFormat("fraction");
    else if (action === "format-mixed") setResultFormat("mixed");
    else if (action === "format-decimal") setResultFormat("decimal");
    else if (action === "format-engineering") setResultFormat("engineering");
    else if (action === "format-dms") setResultFormat("dms");
    else if (action === "factorize") setResultFormat("factorized");
    else if (Object.hasOwn(operatorSymbols, action)) insertOperator(operatorSymbols[action]);
    else if (Object.hasOwn(functionNames, action)) insertFunction(functionNames[action]);
    else if (Object.hasOwn(postfixSymbols, action)) insertPostfix(postfixSymbols[action]);
  } catch (error) {
    if (typeof AdvancedTools !== "undefined" && AdvancedTools.activeMode !== "calculate") AdvancedTools.reportError(error.message);
    else showError(error.message);
  }
}

// 9. Listen for direct editing, keypad activation, and physical keyboard input.
buttons.forEach(function (button) {
  button.addEventListener("pointerdown", function (event) {
    // Preserve the editor's cursor when the user clicks a calculator key.
    if (document.activeElement === expressionInput) event.preventDefault();
  });
  button.addEventListener("click", function () {
    handleButtonClick(button);
  });
});

expressionInput.addEventListener("input", function () {
  markAsEditing();
  rememberEdit();
  updateDisplay();
});

document.addEventListener("keydown", function (event) {
  if (event.defaultPrevented) return;
  if (poweredOff) return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  const inEditor = event.target === expressionInput;
  const inOtherField = !inEditor && event.target.closest("input, textarea, select, [contenteditable='true']");
  if (inOtherField) return;

  if (typeof AdvancedTools !== "undefined" && ["menu", "result", "grid", "entry", "table"].includes(AdvancedTools.phase)) {
    const arrows = { ArrowLeft: "cursor-left", ArrowRight: "cursor-right", ArrowUp: "history-prev", ArrowDown: "history-next" };
    if (arrows[event.key]) { event.preventDefault(); handleButtonClick({dataset:{action:arrows[event.key]}}); return; }
    if (AdvancedTools.phase === "menu" && /^\d$/.test(event.key)) { event.preventDefault(); handleButtonClick({dataset:{value:event.key}}); return; }
  }

  if (event.key === "Escape") {
    event.preventDefault();
    handleButtonClick({ dataset: { action: "clear" } });
  } else if (event.key === "=" || (event.key === "Enter" && !event.shiftKey)) {
    // Enter on a focused button keeps its normal native button activation.
    if (!inEditor && event.key === "Enter" && event.target.closest("button")) return;
    event.preventDefault();
    runEquals();
  } else if (inEditor) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); handleButtonClick({dataset:{action:event.key === "ArrowRight" ? "cursor-right" : "cursor-left"}}); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); handleButtonClick({dataset:{action:event.key === "ArrowDown" ? "history-next" : "history-prev"}}); return; }
    if (event.key.length === 1 && ((calculationCompleted && cursorIsAtEnd()) || overwriteMode)) {
      event.preventDefault();
      insertText(event.key, /^[+\-*/^!%²³]$/.test(event.key));
    }
    // Other editing keys use the textarea's native cursor and selection behavior.
  } else if (event.key === "Backspace") {
    event.preventDefault();
    handleButtonClick({ dataset: { action: "backspace" } });
  } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    handleButtonClick({ dataset: { action: event.key === "ArrowLeft" ? "cursor-left" : "cursor-right" } });
  } else if (event.key.length === 1 && /^[0-9a-zA-Z.+\-*/^()%!π²³]$/.test(event.key)) {
    event.preventDefault();
    insertText(event.key, /^[+\-*/^!%²³]$/.test(event.key));
  }
});

updateDisplay();
