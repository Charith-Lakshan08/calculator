// A natural, two-dimensional view of the expression in the shared LCD.
// The textarea remains the accessible text/caret source; no HTML is evaluated.
const MathDisplay = {
  templates: [],
  initialize() {
    this.preview = document.getElementById("math-expression");
    this.preview.addEventListener("click", () => expressionInput.focus({ preventScroll: true }));
    expressionInput.addEventListener("keyup", () => this.update());
    expressionInput.addEventListener("select", () => this.update());
    this.update();
  },
  node(className, text = "") {
    const node = document.createElement("span");
    node.className = className;
    if (text) node.textContent = text;
    return node;
  },
  select(start, end = start) {
    expressionInput.setSelectionRange(start, end);
    expressionInput.focus({ preventScroll: true });
    this.update();
  },
  text(source, start, end) {
    const row = this.node("math-row");
    for (let index = start; index < end; index += 1) {
      const character = source[index];
      const selected = expressionInput.selectionStart <= index && expressionInput.selectionEnd > index;
      const glyph = this.node("math-glyph" + (character === "□" ? " math-slot" : "") + (selected ? " is-selected" : ""),
        ({ "*": "×", "/": "÷", "-": "−" }[character]) || character);
      if (index === expressionInput.selectionStart && !selected) glyph.classList.add("has-caret");
      glyph.setAttribute("data-position", String(index));
      glyph.addEventListener("click", () => this.select(character === "□" ? index : index + 1, index + 1));
      row.append(glyph);
    }
    return row;
  },
  closing(source, open, end) {
    let depth = 0;
    for (let i = open; i < end; i += 1) {
      if (source[i] === "(") depth += 1;
      if (source[i] === ")" && --depth < 0) return -1;
      if (source[i] === ")" && depth === 0) return i;
    }
    return -1;
  },
  arguments(source, open, close) {
    const ranges = [];
    let start = open + 1, depth = 0;
    for (let i = start; i < close; i += 1) {
      if (source[i] === "(") depth += 1;
      if (source[i] === ")") depth -= 1;
      if (source[i] === "," && depth === 0) { ranges.push([start, i]); start = i + 1; }
    }
    ranges.push([start, close]);
    return ranges;
  },
  range(source, start, end) {
    const row = this.node("math-row");
    let index = start;
    while (index < end) {
      const match = source.slice(index, end).match(/^([a-zA-Z]+)\(/);
      if (match) {
        const open = index + match[1].length, close = this.closing(source, open, end);
        if (close !== -1) {
          const ranges = this.arguments(source, open, close);
          this.templates.push({ name: match[1], start: index, end: close + 1, ranges });
          row.append(this.function(source, match[1], ranges, index));
          index = close + 1;
          continue;
        }
      }
      if (source[index] === "^") {
        let powerStart = index + 1, powerEnd = powerStart;
        if (source[powerStart] === "(") {
          const close = this.closing(source, powerStart, end);
          if (close !== -1) { powerStart += 1; powerEnd = close; }
        } else {
          const exponent = source.slice(powerStart, end).match(/^(?:[+-]?[\d.]+|[A-Za-z]+|□)/);
          if (exponent) powerEnd += exponent[0].length;
        }
        if (powerEnd > powerStart) {
          const power = this.node("math-power");
          power.append(this.range(source, powerStart, powerEnd)); row.append(power);
          const wrapped = source[index + 1] === "(";
          this.templates.push({ name: "power", start: index, end: powerEnd + (wrapped ? 1 : 0), ranges: [[powerStart, powerEnd]] });
          index = powerEnd + (wrapped ? 1 : 0);
          continue;
        }
      }
      row.append(this.text(source, index, index + 1));
      index += 1;
    }
    return row;
  },
  function(source, name, ranges, start) {
    const argument = index => ranges[index] ? this.range(source, ...ranges[index]) : this.node("math-slot", "□");
    if (name === "frac") {
      const fraction = this.node("math-fraction");
      const numerator = this.node("math-numerator"), denominator = this.node("math-denominator");
      numerator.append(argument(0)); denominator.append(argument(1)); fraction.append(numerator, denominator);
      return fraction;
    }
    if (name === "mix") {
      const mixed = this.node("math-row");
      const fraction = this.node("math-fraction"), top = this.node("math-numerator"), bottom = this.node("math-denominator");
      top.append(argument(1)); bottom.append(argument(2)); fraction.append(top, bottom); mixed.append(argument(0), fraction); return mixed;
    }
    if (name === "sqrt" || name === "cbrt" || name === "root") {
      const root = this.node("math-root"), body = this.node("math-radicand");
      if (name !== "sqrt") { const degree = this.node("math-root-degree"); degree.append(name === "cbrt" ? this.node("", "3") : argument(1)); root.append(degree); }
      body.append(argument(0)); root.append(this.node("math-radical", "√"), body); return root;
    }
    if (["integral", "sumx", "prodx"].includes(name)) {
      const expression = this.node("math-calculus"), limits = this.node("math-limits");
      const upper = this.node("math-upper"), lower = this.node("math-lower");
      upper.append(argument(2));
      if (name !== "integral") lower.append(this.node("", "x="));
      lower.append(argument(1));
      limits.append(upper, this.node("math-large-symbol", { integral: "∫", sumx: "Σ", prodx: "Π" }[name]), lower);
      expression.append(limits, argument(0));
      if (name === "integral") expression.append(this.node("math-differential", "dx"));
      return expression;
    }
    if (name === "diff") {
      const derivative = this.node("math-calculus");
      const fraction = this.node("math-fraction"); fraction.append(this.node("math-numerator", "d"), this.node("math-denominator", "dx"));
      const point = this.node("math-evaluation-point"); point.append(this.node("", "x="), argument(1));
      derivative.append(fraction, this.node("", "("), argument(0), this.node("", ")"), point); return derivative;
    }
    const expression = this.node("math-row");
    const labels = { asin:"sin⁻¹", acos:"cos⁻¹", atan:"tan⁻¹", trn:"Trn", det:"det", norm:"Abs" };
    const label = this.node("math-function-name", (labels[name] || name) + "(");
    label.addEventListener("click", () => this.select(ranges[0][0], ranges[0][1]));
    expression.append(label);
    ranges.forEach((range, index) => { if (index) expression.append(this.node("", ", ")); expression.append(argument(index)); });
    expression.append(this.node("", ")"));
    return expression;
  },
  update() {
    if (!this.preview) return;
    const source = expressionInput.value;
    this.templates = [];
    this.preview.replaceChildren();
    if (source) this.preview.append(this.range(source, 0, source.length));
    else this.preview.append(this.node("math-zero", "0"));
    if (source && expressionInput.selectionStart === source.length) this.preview.append(this.node("lcd-caret"));
    this.preview.setAttribute("aria-label", source || "0");
    const caret = this.preview.querySelector(".is-selected, .has-caret, .lcd-caret");
    if (document.activeElement === expressionInput && caret?.scrollIntoView) caret.scrollIntoView({block:"nearest", inline:"nearest"});
    if (globalThis.calculatorModes) globalThis.calculatorModes.decorateScreen();
  },
  // Move past an invisible template separator to its next editable part.
  move(direction, vertical = false) {
    this.update();
    const start = expressionInput.selectionStart, end = expressionInput.selectionEnd;
    const templates = this.templates.slice().sort((a, b) => (a.end - a.start) - (b.end - b.start));
    for (const template of templates) {
      const part = template.ranges.findIndex(([left, right]) => start >= left && end <= right);
      if (part === -1) continue;
      const range = template.ranges[part];
      if (!vertical && !(direction > 0 ? end >= range[1] : start <= range[0])) continue;
      let next = part + direction;
      if (vertical && ["integral", "sumx", "prodx"].includes(template.name)) next = direction < 0 ? 2 : 1;
      if (vertical && template.name === "root") next = direction < 0 ? 1 : 0;
      if (next >= 0 && next < template.ranges.length) {
        const [left, right] = template.ranges[next];
        const placeholder = expressionInput.value.slice(left, right) === "□";
        this.select(placeholder || direction > 0 ? left : right, placeholder ? right : direction > 0 ? left : right);
        return true;
      }
      if (!vertical) { this.select(direction > 0 ? template.end : template.start); return true; }
    }
    return false;
  },
  operandStart(source, end) {
    let index = end;
    if (source[index - 1] === ")") {
      let depth = 0;
      while (index > 0) { index -= 1; if (source[index] === ")") depth += 1; if (source[index] === "(" && --depth === 0) break; }
      while (index > 0 && /[A-Za-z]/.test(source[index - 1])) index -= 1;
      if (source[index - 1] === "^") return this.operandStart(source, index - 1);
      return index;
    }
    const value = source.slice(0, end).match(/(?:\d+(?:\.\d*)?(?:e[+-]?\d+)?|[A-Za-z]+|π)(?:⁻¹|[!%²³])*$/i);
    return value ? end - value[0].length : end;
  },
  backspace() {
    this.update();
    const source = expressionInput.value, start = expressionInput.selectionStart, end = expressionInput.selectionEnd;
    const templates = this.templates.slice().sort((a,b) => (a.end-a.start)-(b.end-b.start));
    for (const template of templates) {
      let index = template.ranges.findIndex(([left,right]) => start >= left && end <= right);
      if (start === end && start === template.end) index = template.ranges.length - 1;
      if (index === -1) continue;
      const [left,right] = template.ranges[index], text = source.slice(left,right);
      if (text === "□" && template.ranges.every(([a,b]) => source.slice(a,b) === "□")) {
        const parent = templates.find(item => item !== template && item.ranges.some(([a,b]) => a === template.start && b === template.end));
        expressionInput.setSelectionRange(template.start, template.end); replaceSelection(parent ? "□" : "");
        if (parent) this.select(template.start, template.start+1);
        return true;
      }
      if (text === "□" || start === left && start === end) {
        if (index > 0) this.select(template.ranges[index-1][1]);
        return true;
      }
      if (start === template.end) {
        this.select(right); return this.backspace();
      }
      if ((start === left && end === right) || (text.length === 1 && start === end && start === right)) {
        expressionInput.setSelectionRange(left,right); replaceSelection("□"); this.select(left,left+1); return true;
      }
      break;
    }
    return false;
  },
  insert(name, count = 1, wrapOperand = false) {
    const wasCompleted = calculationCompleted && cursorIsAtEnd();
    if (wasCompleted) { expressionInput.value = ""; expressionInput.setSelectionRange(0, 0); }
    let start = expressionInput.selectionStart, end = expressionInput.selectionEnd;
    let first = wasCompleted ? "Ans" : expressionInput.value.slice(start, end);
    if (first === "□") first = "";
    if (!first && wrapOperand && start === end) {
      start = this.operandStart(expressionInput.value, end);
      first = expressionInput.value.slice(start, end);
    }
    const args = Array.from({ length: count }, (_, i) => i === 0 && first ? first : "□");
    const text = name === "power" ? (first || "□") + "^(□)" : name + "(" + args.join(",") + ")";
    expressionInput.setSelectionRange(start, end);
    const prefix = expressionInput.value.slice(0, start);
    const multiplication = !wrapOperand && prefixEndsWithValue(prefix) ? "*" : "";
    replaceSelection(multiplication + text);
    const position = expressionInput.value.indexOf("□", start + multiplication.length);
    if (position !== -1) this.select(position, position + 1);
    else this.select(start + multiplication.length + text.length);
  },
  scientificExponent() {
    prepareForInput(true);
    const start = expressionInput.selectionStart;
    const prefix = expressionInput.value.slice(0, start);
    const text = (prefixEndsWithValue(prefix) ? "*" : "") + "10^(□)";
    replaceSelection(text);
    const slot = expressionInput.value.indexOf("□", start);
    this.select(slot, slot + 1);
  },
  fractionAnswer(text) {
    const match = text.match(/^≈ ([−-]?)(?:(\d+) )?(\d+)\/(\d+)$/);
    if (!match) return;
    const row = this.node("math-row"), fraction = this.node("math-fraction");
    row.append(this.node("math-approx", "≈ "), this.node("", match[1] + (match[2] ? match[2] + " " : "")));
    fraction.append(this.node("math-numerator", match[3]), this.node("math-denominator", match[4]));
    row.append(fraction); display.replaceChildren(row);
    display.setAttribute("aria-label", "Calculation result " + text);
  }
};
// Explicit references connect the deferred files regardless of load-time scope.
globalThis.calculatorDisplay = MathDisplay;
MathDisplay.initialize();
