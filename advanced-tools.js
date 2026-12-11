// LCD menus and keypad-driven workflows for the fx-991EX-inspired keyboard.
// math-tools.js supplies numerical operations; script.js parses mathematical expressions.
const TOOL_MODES = {
  calculate: "Calculate", complex: "Complex", base: "Base-N", matrix: "Matrix", vector: "Vector",
  statistics: "Statistics", distribution: "Distribution", spreadsheet: "Spreadsheet", table: "Table",
  equations: "Equation / Function", inequality: "Inequality", ratio: "Ratio",
  calculus: "Calculus / SOLVE", variables: "Variables & memory", constants: "Scientific constants", conversions: "Unit conversions"
};
const TOOL_CONSTANTS = [
  ["Speed of light c", 299792458, "m/s"], ["Planck constant h", 6.62607015e-34, "J·s"],
  ["Elementary charge", 1.602176634e-19, "C"], ["Boltzmann constant", 1.380649e-23, "J/K"],
  ["Avogadro constant", 6.02214076e23, "mol⁻¹"], ["Molar gas constant R", 8.31446261815324, "J/(mol·K)"],
  ["Standard gravity", 9.80665, "m/s²"], ["Faraday constant", 96485.33212331002, "C/mol"],
  ["Pi π", Math.PI, ""], ["Euler's number e", Math.E, ""]
];
const TOOL_UNITS = {
  length: [["m",1],["km",1000],["cm",0.01],["mm",0.001],["in",0.0254],["ft",0.3048],["yd",0.9144],["mi",1609.344],["nmi",1852]],
  area: [["m²",1],["cm²",0.0001],["ft²",0.09290304],["acre",4046.8564224]],
  volume: [["m³",1],["L",0.001],["mL",0.000001],["US gal",0.003785411784]],
  mass: [["kg",1],["g",0.001],["mg",0.000001],["lb",0.45359237],["oz",0.028349523125]],
  speed: [["m/s",1],["km/h",1/3.6],["mph",0.44704],["knot",1852/3600]],
  pressure: [["Pa",1],["kPa",1000],["bar",100000],["atm",101325],["mmHg",133.322387415]],
  energy: [["J",1],["kJ",1000],["cal",4.184],["kcal",4184],["kWh",3600000],["eV",1.602176634e-19]],
  angle: [["rad",1],["deg",Math.PI/180],["grad",Math.PI/200]],
  temperature: [["°C",0],["°F",1],["K",2]]
};

function toolNode(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== "") node.textContent = text;
  return node;
}
function toolComplexText(value) {
  const real = Object.is(value.re, -0) ? 0 : value.re;
  const imaginary = Object.is(value.im, -0) ? 0 : value.im;
  if (!imaginary) return formatNumber(real);
  if (!real) return formatNumber(imaginary) + "i";
  return formatNumber(real) + (imaginary < 0 ? " − " : " + ") + formatNumber(Math.abs(imaginary)) + "i";
}

// Every mode shares the same LCD, expression editor, arrow keys and equals key.
const AdvancedTools = {
  activeMode: "calculate", phase: "expression", base: 10,
  matrices: {}, vectors: {}, sheet: {}, savedExpression: "", lastScalar: null,
  initialize() {
    this.screen = document.getElementById("expression-screen");
    this.context = document.getElementById("screen-context");
    this.modeName = document.getElementById("active-mode-name");
    this.label = document.querySelector("label[for='expression']");
    this.resultRow = document.querySelector(".result-row");
    this.initializeData();
    document.querySelectorAll("select[data-key-menu]").forEach(select => {
      select.addEventListener("change", () => {
        const action = select.value;
        select.selectedIndex = 0;
        try { this.menuAction(action); }
        catch (error) { this.reportError(error.message); }
        if (!poweredOff) expressionInput.focus({ preventScroll: true });
      });
    });
    this.updateOptions();
    this.decorateScreen();
  },
  initializeData() {
    this.matrices = {};
    this.vectors = {};
    this.sheet = {};
    this.statRows = Array.from({length: 5}, () => ["", ""]);
    this.regression = "one";
  },
  reset() {
    this.initializeData(); this.base = 10; this.savedExpression = "";
    this.expressionMode("calculate", true);
  },
  load(value = "", select = false) {
    expressionInput.value = String(value);
    expressionInput.setSelectionRange(select ? 0 : expressionInput.value.length, expressionInput.value.length);
    markAsEditing();
    editHistory = [expressionInput.value]; editHistoryIndex = 0;
    updateDisplay();
  },
  expressionMode(mode = this.activeMode, clear = false) {
    this.activeMode = mode; this.phase = "expression"; this.hint = "";
    this.context.replaceChildren();
    if (clear) this.load(); else { markAsEditing(); updateDisplay(); }
    this.updateOptions();
  },
  menuAction(action) {
    if (!action || poweredOff) return;
    if (action.startsWith("mode:")) {
      const [, mode, task] = action.split(":"); this.selectMode(mode, task);
    } else if (action.startsWith("var:")) this.insertName(action.slice(4));
    else if (action.startsWith("store:")) storeVariable(action.slice(6));
    else if (action.startsWith("insert:")) this.insertName(action.slice(7));
    else if (action.startsWith("function:")) { const name = action.slice(9); this.ensureExpression(); MathDisplay.insert(name, ["dot","cross","angle","pol","rec","and","or","xor","shl","shr"].includes(name) ? 2 : 1); }
    else if (action.startsWith("matrix:")) this.defineMatrix(action.slice(7));
    else if (action.startsWith("vector:")) this.defineVector(action.slice(7));
    else if (action.startsWith("base:")) this.changeBase(Number(action.slice(5)));
    else if (action === "stat-results") this.statResults();
    else if (action === "data-editor") this.openDataEditor();
    else handleButtonClick({ dataset: { action } });
  },
  ensureExpression() {
    if (this.phase !== "expression") {
      this.phase = "expression"; this.context.replaceChildren(); this.load(this.savedExpression);
    }
  },
  insertName(name) { this.ensureExpression(); if (this.activeMode === "base" && /^[A-F]$/.test(name)) insertText(name); else insertAtom(name); },
  template(task) {
    if (task === "solve") { this.solve(); return; }
    this.ensureExpression();
    if (!["calculate", "complex"].includes(this.activeMode)) this.activeMode = "calculate";
    const names = { integral: "integral", derivative: "diff", sum: "sumx", product: "prodx" };
    MathDisplay.insert(names[task] || "integral", task === "derivative" ? 2 : 3);
    this.updateOptions();
  },
  selectMode(mode, task) {
    if (!Object.hasOwn(TOOL_MODES, mode)) throw new Error("Choose a calculator mode.");
    if (this.phase === "expression") this.savedExpression = expressionInput.value;
    if (mode === "calculus") {
      if (task) this.template(task);
      else this.showMenu("Calculus", [
        ["∫ Definite integral", () => this.template("integral")], ["d/dx Derivative", () => this.template("derivative")],
        ["Σ Summation", () => this.template("sum")], ["Π Product", () => this.template("product")], ["SOLVE", () => this.solve()]
      ]);
      return;
    }
    if (mode === "constants") { this.constants(); return; }
    if (mode === "conversions") { this.conversions(); return; }
    this.activeMode = mode;
    if (["calculate", "complex", "base"].includes(mode)) { this.expressionMode(mode, true); if (task === "polar" || task === "rectangular") MathDisplay.insert(task === "polar" ? "pol" : "rec", 2); }
    else if (mode === "equations") this.equationsMenu();
    else if (mode === "matrix") this.defineMatrixMenu();
    else if (mode === "vector") this.defineVectorMenu();
    else if (mode === "statistics") this.statisticsMenu();
    else if (mode === "distribution") this.distributionMenu();
    else if (mode === "spreadsheet") this.spreadsheet();
    else if (mode === "table") this.functionTable();
    else if (mode === "inequality") this.inequalityMenu();
    else if (mode === "ratio") this.ratioMenu();
    else if (mode === "variables") this.variablesMenu();
    this.updateOptions();
  },
  updateOptions() {
    const select = document.getElementById("option-menu");
    if (!select) return;
    select.replaceChildren();
    const add = (value, label) => { const option = toolNode("option", "", label); option.value = value; select.append(option); };
    add("", "OPTN ▾");
    if (this.activeMode === "matrix") {
      for (const name of ["A", "B", "C", "D"]) add("matrix:" + name, "Define / edit Mat" + name);
      for (const name of ["A", "B", "C", "D"]) add("insert:Mat" + name, "Mat" + name);
      for (const [fn, label] of [["det","Determinant"],["trn","Transpose"],["rank","Rank"],["trace","Trace"],["identity","Identity matrix"]]) add("function:" + fn, label);
    } else if (this.activeMode === "vector") {
      for (const name of ["A", "B", "C", "D"]) add("vector:" + name, "Define / edit Vct" + name);
      for (const name of ["A", "B", "C", "D"]) add("insert:Vct" + name, "Vct" + name);
      for (const fn of ["dot", "cross", "norm", "unit", "angle"]) add("function:" + fn, fn);
    } else if (this.activeMode === "statistics") {
      add("data-editor", "Data editor"); add("stat-results", "Statistics / regression results"); add("mode:statistics", "Analysis type");
    } else if (this.activeMode === "base") {
      for (const [base, label] of [[10,"DEC"],[16,"HEX"],[2,"BIN"],[8,"OCT"]]) add("base:" + base, label);
      for (const fn of ["and", "or", "xor", "not", "shl", "shr"]) add("function:" + fn, fn.toUpperCase());
      for (const digit of ["A","B","C","D","E","F"]) add("insert:" + digit, "Hex digit " + digit);
    } else if (this.activeMode === "complex") {
      add("insert:i", "Imaginary unit i");
      for (const fn of ["conj", "re", "im", "arg", "pol", "rec"]) add("function:" + fn, fn);
    }
    for (const [value, label] of [["mode:calculus:integral","∫ Integral"],["mode:calculus:derivative","d/dx Derivative"],["mode:calculus:solve","SOLVE"],["mode:constants","Constants"],["mode:conversions","Conversions"]]) add(value, label);
  },
  decorateScreen() {
    if (!this.screen) return;
    this.modeName.textContent = (TOOL_MODES[this.activeMode] || "Calculate") + (this.activeMode === "base" ? " · " + ({2:"BIN",8:"OCT",10:"DEC",16:"HEX"}[this.base]) : "");
    this.screen.setAttribute("data-view", this.phase);
    this.context.hidden = this.phase === "expression";
    document.getElementById("math-expression").hidden = ["menu", "result", "table"].includes(this.phase);
    this.resultRow.hidden = ["menu", "entry", "grid", "table"].includes(this.phase);
    this.label.textContent = this.caption || "Expression";
    if (this.phase === "expression") this.label.textContent = "Expression";
    expressionInput.setAttribute("aria-label", this.phase === "expression" ? "Expression" : this.phase === "menu" ? this.menu.title + ". Use arrows or number keys." : this.caption || "Calculator entry");
    if (this.hint && !errorMessage) operationDisplay.textContent = this.hint;
    if (errorMessage) operationDisplay.textContent = "DEL edits · AC returns";
    if (calculationCompleted && currentResult !== null && typeof currentResult !== "number") this.drawValue(display, currentResult);
    else if (calculationCompleted && ["fraction", "mixed"].includes(displayFormat)) MathDisplay.fractionAnswer(formatResult(currentResult));
    else if (this.phase === "expression" && !calculationCompleted && !errorMessage) display.textContent = expressionInput.value ? "" : "0";
  },
  title(text) { this.context.append(toolNode("div", "lcd-title", text)); },
  showMenu(title, items, back) {
    if (this.phase === "expression") this.savedExpression = expressionInput.value;
    this.phase = "menu"; this.menu = { title, items, index: 0, back: back || (() => { this.expressionMode(this.activeMode); this.load(this.savedExpression); }) };
    this.caption = ""; this.hint = "↑ ↓ select · number or = confirm · AC back";
    this.load(); this.drawMenu();
  },
  drawMenu() {
    this.context.replaceChildren(); this.title(this.menu.title);
    const first = Math.floor(this.menu.index / 6) * 6;
    this.menu.items.slice(first, first + 6).forEach((item, offset) => {
      const index = first + offset;
      const row = toolNode("div", "lcd-menu-row" + (index === this.menu.index ? " is-current" : ""), (this.menu.numberKeys ? "" : (index + 1) + ": ") + item[0]);
      row.setAttribute("role", "button"); row.tabIndex = 0;
      row.addEventListener("click", () => this.chooseMenu(index));
      row.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); this.chooseMenu(index); } });
      this.context.append(row);
    });
    const selected = this.context.querySelector(".is-current");
    if (selected?.scrollIntoView) selected.scrollIntoView({block:"nearest", inline:"nearest"});
    this.decorateScreen();
  },
  chooseMenu(index = this.menu.index) {
    const item = this.menu.items[index];
    if (item) { try { item[1](); } catch (error) { this.reportError(error.message); } }
  },
  entries(title, fields, done, back) {
    this.phase = "entry"; this.entry = { title, fields, index: 0, done, back: back || (() => this.selectMode(this.activeMode)) };
    this.drawEntry();
  },
  drawEntry() {
    const field = this.entry.fields[this.entry.index];
    this.context.replaceChildren(); this.title(this.entry.title);
    this.context.append(toolNode("div", "lcd-step", (this.entry.index + 1) + " / " + this.entry.fields.length));
    this.caption = field.label; this.hint = "= confirm · ↑ ↓ previous / next · AC back";
    this.load(field.value || "", true);
  },
  commitEntry(advance = true) {
    const field = this.entry.fields[this.entry.index], text = expressionInput.value.trim();
    if (!field.formula && !field.optional) this.scalarValue(evaluateExpression(text || "0", angleMode, lastAnswer));
    if (!text && field.formula && !field.optional) throw new Error("Enter " + field.label + ".");
    field.value = text;
    if (advance && this.entry.index + 1 < this.entry.fields.length) { this.entry.index += 1; this.drawEntry(); }
    else if (advance) this.entry.done(Object.fromEntries(this.entry.fields.map(item => [item.key, item.value])));
  },
  startGrid(title, rows, columns, values, options = {}) {
    this.phase = "grid";
    this.grid = { title, rows, columns, values, index: 0, ...options };
    this.drawGrid();
  },
  drawGrid() {
    const grid = this.grid, row = Math.floor(grid.index / grid.columns), column = grid.index % grid.columns;
    this.context.replaceChildren(); this.title(grid.title);
    const table = toolNode("table", "lcd-grid");
    const head = toolNode("tr"); head.append(toolNode("th", "", ""));
    for (let col = 0; col < grid.columns; col += 1) head.append(toolNode("th", "", grid.headers ? grid.headers[col] : String(col + 1)));
    table.append(head);
    const first = Math.max(0, Math.min(row - 1, grid.rows - 4));
    for (let r = first; r < Math.min(grid.rows, first + 4); r += 1) {
      const tr = toolNode("tr"); tr.append(toolNode("th", "", String(r + 1)));
      for (let c = 0; c < grid.columns; c += 1) {
        const index = r * grid.columns + c, raw = grid.values[r]?.[c] || "";
        const cell = toolNode("td", index === grid.index ? "is-current" : "", grid.cellText ? grid.cellText(r, c) : raw || "0");
        cell.addEventListener("click", () => { try { this.commitGrid(false); grid.index = index; this.drawGrid(); } catch (error) { this.reportError(error.message); } });
        tr.append(cell);
      }
      table.append(tr);
    }
    this.context.append(table);
    this.caption = grid.cellLabel ? grid.cellLabel(row, column) : grid.title + " [" + (row + 1) + "," + (column + 1) + "]";
    this.hint = "= enter / next · arrows move · AC " + (grid.done ? "finish" : "back");
    this.load(grid.values[row]?.[column] || "", true);
  },
  commitGrid(advance = true) {
    const grid = this.grid, row = Math.floor(grid.index / grid.columns), column = grid.index % grid.columns;
    const text = expressionInput.value.trim();
    if (advance && grid.ready && grid.solve && text === grid.values[row][column]) { grid.done(); return; }
    if (!grid.raw) this.scalarValue(evaluateExpression(text || "0", angleMode, lastAnswer));
    grid.values[row][column] = text || (grid.raw ? "" : "0");
    if (grid.onChange) grid.onChange();
    if (!advance) return;
    if (grid.index + 1 < grid.rows * grid.columns) { grid.index += 1; this.drawGrid(); }
    else { grid.ready = true; this.drawGrid(); this.hint = grid.solve ? "= solve · arrows edit · AC clear" : "AC returns to calculation"; this.decorateScreen(); }
  },
  results(title, values, back) {
    this.phase = "result"; this.resultPages = { title, values, index: 0, back: back || (() => this.selectMode(this.activeMode)) };
    this.drawResult();
  },
  drawResult() {
    const pages = this.resultPages, [label, value] = pages.values[pages.index];
    this.context.replaceChildren(); this.title(pages.title);
    this.context.append(toolNode("div", "lcd-result-label", label));
    this.hint = "= next · ↑ ↓ review · AC back";
    if (typeof value === "number" || (value && value.kind)) {
      previousAnswer = lastAnswer; lastAnswer = value; currentResult = value; calculationCompleted = true;
      errorMessage = ""; displayFormat = "decimal"; updateDisplay();
    } else {
      markAsEditing(); updateDisplay(); display.textContent = String(value);
    }
    this.resultRow.hidden = false;
  },
  reportError(message) { showError(message); this.resultRow.hidden = false; },
  angleChanged() { if (this.phase === "expression") updateDisplay(); },
  synchronizeVariables(names = Object.keys(calculatorVariables)) {
    if (this.phase === "entry" && (this.entry.title === "CALC" || this.entry.title.startsWith("Set "))) {
      for (const field of this.entry.fields) if (names.includes(field.key)) field.value = String(calculatorVariables[field.key]);
      const field = this.entry.fields[this.entry.index];
      if (names.includes(field.key)) this.load(field.value, true);
    }
    if (this.phase === "menu" && this.menu.title === "Variable memory") this.variablesMenu();
  },
  scalarValue(value) { if (typeof value !== "number") throw new Error("This entry needs a real number."); return requireFinite(value); },
  value(text) { return this.scalarValue(evaluateExpression(text || "0", angleMode, lastAnswer)); },
  sizeMenu(title, choose, back, sizes = [2, 3, 4]) { this.showMenu(title, sizes.map(size => [String(size), () => choose(size)]), back); this.menu.numberKeys = sizes; this.drawMenu(); },
  equationsMenu() {
    this.showMenu("Equation / Function", [["Simultaneous equations", () => this.sizeMenu("Number of unknowns?", n => this.equationGrid(n), () => this.equationsMenu())],
      ["Polynomial", () => this.sizeMenu("Polynomial degree?", n => this.polynomialGrid(n), () => this.equationsMenu())]]);
  },
  equationGrid(size) {
    const values = Array.from({length:size}, () => Array(size + 1).fill("0"));
    const solve = () => {
      const a = values.map(row => row.slice(0, size).map(text => this.value(text))), b = values.map(row => this.value(row[size]));
      const solution = ScientificMath.solveLinearSystem(a, b);
      this.results("Simultaneous equations", solution.status === "unique" ? solution.solution.map((value,i) => ["x" + (i + 1) + " =", value]) : [["", solution.status === "none" ? "No solution" : "Infinitely many solutions"]], () => this.startGrid("Coefficients", size, size + 1, values, options));
    };
    const options = { headers: Array.from({length:size}, (_,i) => "x" + (i + 1)).concat("="), done: solve, solve: true, clear: () => { values.forEach(row => row.fill("0")); this.grid.index = 0; this.grid.ready = false; this.drawGrid(); }, back: () => this.equationsMenu() };
    this.startGrid("Coefficients", size, size + 1, values, options);
  },
  polynomialGrid(degree, relation) {
    const values = [Array(degree + 1).fill("0")];
    const done = () => {
      const coefficients = values[0].map(text => this.value(text));
      if (relation) {
        const endpoint = n => n === Infinity ? "∞" : n === -Infinity ? "−∞" : formatNumber(n);
        const intervals = ScientificMath.polynomialInequality(coefficients, relation);
        const text = intervals.map(i => i.left === i.right ? "{" + endpoint(i.left) + "}" : (i.leftClosed ? "[" : "(") + endpoint(i.left) + ", " + endpoint(i.right) + (i.rightClosed ? "]" : ")")).join(" ∪ ") || "No real solution";
        this.results("Solution set", [["x ∈", text]], back);
      } else this.results("Polynomial roots", ScientificMath.polynomialRoots(coefficients).map((z,i) => ["x" + (i + 1) + " =", z.im === 0 ? z.re : {kind:"complex", ...z}]), back);
    };
    const options = { headers: Array.from({length:degree + 1}, (_,i) => String.fromCharCode(97 + i)), done, solve: true, clear: () => { values[0].fill("0"); this.grid.index = 0; this.grid.ready = false; this.drawGrid(); }, back: () => relation ? this.inequalityMenu() : this.equationsMenu() };
    const back = () => this.startGrid("Coefficients · degree " + degree, 1, degree + 1, values, options);
    back();
  },
  defineMatrixMenu() { this.showMenu("Define matrix", ["A","B","C","D"].map(name => ["Mat" + name, () => this.defineMatrix(name)])); },
  defineMatrix(name) {
    const dimension = rows => this.sizeMenu("Mat" + name + " · Columns?", columns => {
      const old = this.matrices[name];
      const values = Array.from({length:rows}, (_,r) => Array.from({length:columns}, (_,c) => String(old?.[r]?.[c] ?? 0)));
      const done = () => { this.matrices[name] = values.map(row => row.map(text => this.value(text))); this.expressionMode("matrix", true); insertAtom("Mat" + name); };
      this.startGrid("Mat" + name + " · " + rows + "×" + columns, rows, columns, values, {done, back: () => this.defineMatrixMenu()});
    }, () => this.defineMatrix(name), [1,2,3,4]);
    this.sizeMenu("Mat" + name + " · Rows?", dimension, () => this.defineMatrixMenu(), [1,2,3,4]);
  },
  defineVectorMenu() { this.showMenu("Define vector", ["A","B","C","D"].map(name => ["Vct" + name, () => this.defineVector(name)])); },
  defineVector(name) {
    this.sizeMenu("Vct" + name + " · Dimensions?", size => {
      const values = [Array.from({length:size}, (_,i) => String(this.vectors[name]?.[i] ?? 0))];
      this.startGrid("Vct" + name, 1, size, values, {done: () => { this.vectors[name] = values[0].map(text => this.value(text)); this.expressionMode("vector", true); insertAtom("Vct" + name); }, back: () => this.defineVectorMenu()});
    }, () => this.defineVectorMenu(), [2,3]);
  },
  statisticsMenu() {
    const types = [["one","1-variable"],["linear","y = a + bx"],["quadratic","y = a + bx + cx²"],["log","y = a + b ln(x)"],["exponential","y = a exp(bx)"],["exponential-base","y = a b^x"],["power","y = a x^b"],["inverse","y = a + b/x"]];
    this.showMenu("Statistics · Type", types.map(([type,label]) => [label, () => { this.regression = type; this.openDataEditor(); }]));
  },
  openDataEditor() {
    if (this.activeMode !== "statistics") return;
    const columns = this.regression === "one" ? 1 : 2;
    this.startGrid("STAT data", this.statRows.length, columns, this.statRows, {raw:true, headers:columns === 1 ? ["x"] : ["x","y"], back: () => this.statResults(), extend:true});
  },
  statResults() {
    if (this.phase === "grid" && this.grid.title === "STAT data") this.commitGrid(false);
    const data = this.statRows.filter(row => row[0].trim());
    if (this.regression === "one") {
      const result = ScientificMath.describeStatistics(data.map(row => this.value(row[0])));
      const labels = {n:"n",sum:"Σx",sumSquares:"Σx²",mean:"x̄",populationVariance:"σ²x",populationSD:"σx",sampleVariance:"s²x",sampleSD:"sx",minimum:"min(x)",q1:"Q1",median:"Med",q3:"Q3",maximum:"max(x)"};
      this.results("1-variable statistics", Object.entries(result).map(([key,value]) => [labels[key] + " =", value ?? "Undefined"]), () => this.openDataEditor());
    } else {
      if (data.some(row => !row[1].trim())) throw new Error("Complete each x,y pair.");
      this.results("Regression", Object.entries(ScientificMath.regress(data.map(row => row.map(text => this.value(text))), this.regression)).map(([key,value]) => [key + " =", value ?? "Undefined"]), () => this.openDataEditor());
    }
  },
  distributionMenu() {
    const items = [["normal-pdf","Normal PD"],["normal-cdf","Normal CD"],["inverse-normal","Inverse Normal"],["binomial-pmf","Binomial PD"],["binomial-cdf","Binomial CD"],["poisson-pmf","Poisson PD"],["poisson-cdf","Poisson CD"]];
    this.showMenu("Distribution", items.map(([type,label]) => [label, () => {
      const pairs = type === "normal-cdf" ? [["lower","Lower",-1.96],["upper","Upper",1.96],["sd","σ",1],["mean","μ",0]] : type === "normal-pdf" ? [["x","x",0],["sd","σ",1],["mean","μ",0]] : type === "inverse-normal" ? [["probability","Area",0.975],["sd","σ",1],["mean","μ",0]] : type.startsWith("binomial") ? [["x","x",2],["n","n",5],["p","p",0.5]] : [["x","x",2],["lambda","λ",3]];
      const fields = pairs.map(([key,label,value]) => ({key,label,value:String(value)}));
      const open = () => this.entries(label, fields, values => this.results(label, [["=", ScientificMath.distribution(type, Object.fromEntries(Object.entries(values).map(([key,value]) => [key,this.value(value)])))]], open), () => this.distributionMenu());
      open();
    }]));
  },
  inequalityMenu() {
    this.sizeMenu("Inequality · Degree?", degree => this.showMenu("Compare p(x) with 0", [["p(x) < 0", () => this.polynomialGrid(degree,"lt")],["p(x) ≤ 0", () => this.polynomialGrid(degree,"le")],["p(x) > 0", () => this.polynomialGrid(degree,"gt")],["p(x) ≥ 0", () => this.polynomialGrid(degree,"ge")]], () => this.inequalityMenu()));
  },
  ratioMenu() {
    this.showMenu("Ratio", ["numerator","denominator"].map(position => [position === "numerator" ? "A:B = X:D" : "A:B = C:X", () => {
      const fields = [{key:"a",label:"A",value:"2"},{key:"b",label:"B",value:"3"},{key:"known",label:position === "numerator" ? "D" : "C",value:"9"}];
      const open = () => this.entries("Ratio", fields, v => this.results("Ratio", [["X =", ScientificMath.solveRatio(this.value(v.a),this.value(v.b),this.value(v.known),position)]], open));
      open();
    }]));
  },
  functionTable() {
    const fields = [{key:"f",label:"f(x) =",value:"",formula:true},{key:"g",label:"g(x) = (optional)",value:"",formula:true,optional:true},{key:"start",label:"Start",value:"0"},{key:"end",label:"End",value:"5"},{key:"step",label:"Step",value:"1"}];
    const open = () => this.entries("Table", fields, v => {
      const start = this.value(v.start), end = this.value(v.end), step = this.value(v.step);
      const count = Math.floor((end - start) / step + 1e-12) + 1;
      if (step === 0 || count < 1 || count > 45) throw new Error("Use a step toward End and at most 45 rows.");
      const budget = createEvaluationBudget();
      const rows = [];
      for (let i = 0; i < count; i += 1) {
        const x = start + i * step, row = [formatNumber(x)];
        for (const formula of v.g ? [v.f, v.g] : [v.f]) {
          try { row.push(formatNumber(this.valueAt(formula, x, budget))); }
          catch (error) {
            // A domain error affects one cell; exhausted work stops the task.
            if (budget.remaining < 0) throw error;
            row.push("Undefined");
          }
        }
        rows.push(row);
      }
      this.phase="table"; this.tableView={title:"Table",rows,headers:v.g?["x","f(x)","g(x)"]:["x","f(x)"],index:0,back:open}; this.load(); this.drawTable();
    });
    open();
  },
  drawTable() {
    const view=this.tableView; this.context.replaceChildren(); this.title(view.title);
    const table=toolNode("table","lcd-grid"), head=toolNode("tr"); view.headers.forEach(text=>head.append(toolNode("th","",text))); table.append(head);
    const first=Math.max(0,Math.min(view.index,view.rows.length-5));
    view.rows.slice(first,first+5).forEach((row,i)=>{const tr=toolNode("tr",first+i===view.index?"is-current":"");row.forEach(value=>tr.append(toolNode("td","",String(value))));table.append(tr);});
    this.context.append(table); this.hint="↑ ↓ scroll · AC back"; this.decorateScreen();
  },
  spreadsheet() {
    const values=Array.from({length:45},(_,r)=>Array.from({length:5},(_,c)=>this.sheet[String.fromCharCode(65+c)+(r+1)]||""));
    this.startGrid("Spreadsheet",45,5,values,{raw:true,headers:["A","B","C","D","E"],cellLabel:(r,c)=>String.fromCharCode(65+c)+(r+1),onChange:()=>{values.forEach((row,r)=>row.forEach((v,c)=>{this.sheet[String.fromCharCode(65+c)+(r+1)]=v;}));},cellText:(r,c)=>{const address=String.fromCharCode(65+c)+(r+1);try{return values[r][c]?formatNumber(this.sheetValue(address)):"";}catch{return "ERROR";}},back:()=>this.expressionMode("calculate",true)});
  },
  sheetValue(address, visiting = new Set(), cache = new Map()) {
    address=address.toUpperCase(); if(!/^[A-E](?:[1-9]|[1-3][0-9]|4[0-5])$/.test(address))throw new Error("Cell outside A1:E45.");
    if(cache.has(address))return cache.get(address); if(visiting.has(address))throw new Error("Circular reference: "+address);
    visiting.add(address);
    try {
      let formula=(this.sheet[address]||"").trim().replace(/^=/,"");
      if(!formula)return 0;
      formula=formula.replace(/\b(SUM|MEAN|MIN|MAX)\(([A-E]\d+):([A-E]\d+)\)/gi,(_,fn,from,to)=>{
        const first=from.toUpperCase(),last=to.toUpperCase(),r1=Number(first.slice(1)),r2=Number(last.slice(1)),c1=first.charCodeAt(0),c2=last.charCodeAt(0);
        if(r1>r2||c1>c2)throw new Error("Reverse range.");
        const items=[];for(let r=r1;r<=r2;r++)for(let c=c1;c<=c2;c++)items.push(this.sheetValue(String.fromCharCode(c)+r,visiting,cache));
        const value=fn.toLowerCase()==="min"?Math.min(...items):fn.toLowerCase()==="max"?Math.max(...items):items.reduce((a,b)=>a+b,0)/(fn.toLowerCase()==="mean"?items.length:1);
        return "("+requireFinite(value)+")";
      });
      formula=formula.replace(/\b[A-Z]+\d+\b/gi,ref=>"("+this.sheetValue(ref,visiting,cache)+")");
      const value=this.value(formula);cache.set(address,value);return value;
    } finally {visiting.delete(address);}
  },
  variablesMenu() {
    this.showMenu("Variable memory",Object.entries(calculatorVariables).map(([name,value])=>[name+" = "+formatNumber(value),()=>this.entries("Set "+name,[{key:name,label:name+" =",value:String(value)}],v=>{calculatorVariables[name]=this.value(v[name]);this.results("Stored",[[name+" =",calculatorVariables[name]]],()=>this.variablesMenu());},()=>this.variablesMenu())]));
  },
  calculateWithVariables() {
    const formula=expressionInput.value;
    const used=Object.keys(calculatorVariables).filter(name=>new RegExp("(?<![A-Za-z])"+name+"(?![A-Za-z])").test(formula));
    if(!used.length){calculateEquals();return;}
    this.entries("CALC",used.map(name=>({key:name,label:name+" =",value:String(calculatorVariables[name])})),v=>{for(const name of used)calculatorVariables[name]=this.value(v[name]);this.expressionMode("calculate",true);this.load(formula);calculateEquals();});
  },
  solve() {
    const formula=this.phase==="expression"?expressionInput.value:this.savedExpression;
    if(!formula.trim())throw new Error("Enter an equation, then choose SOLVE.");
    const parts=formula.split("=");if(parts.length>2)throw new Error("Use one equals sign.");
    const body=parts.length===2?"("+parts[0]+")-("+parts[1]+")":formula;
    this.entries("SOLVE · "+formula,[{key:"guess",label:"x = (starting value)",value:String(calculatorVariables.x||1)}],v=>{
      const budget = createEvaluationBudget();
      const guess=this.value(v.guess),fn=x=>this.valueAt(body,x,budget);
      let lower=guess,upper=guess;fn(guess);
      for (let i = 0; i < 20; i += 1) {
        const radius = Math.max(1, Math.abs(guess)) * 2 ** i;
        try { fn(guess - radius); lower = guess - radius; }
        catch (error) { if (budget.remaining < 0) throw error; }
        try { fn(guess + radius); upper = guess + radius; }
        catch (error) { if (budget.remaining < 0) throw error; }
      }
      const root=ScientificMath.solveNumerically(fn,guess,lower,upper);calculatorVariables.x=root;
      this.results("SOLVE",[["x =",root],["L − R =",fn(root)]],()=>{this.expressionMode("calculate",true);this.load(formula);});
    },()=>{this.expressionMode("calculate",true);this.load(formula);});
  },
  constants() {
    this.showMenu("Scientific constants",TOOL_CONSTANTS.map(([name,value,unit])=>[name+" "+unit,()=>{this.expressionMode("calculate",true);this.load(this.savedExpression);insertAtom("("+value+")");}]));
  },
  conversions() {
    this.conversionUsesAnswer = calculationCompleted;
    this.showMenu("Unit conversion", Object.entries(TOOL_UNITS).map(([category, units], index) => [category, () => {
      this.showMenu("From", units.map(([name], from) => [name, () => {
        this.showMenu("To", units.map(([label], to) => [label, () => this.insertConversion(index, from, to)]));
      }]));
    }]));
  },
  insertConversion(category, from, to) {
    this.expressionMode("calculate", true);
    this.load(this.conversionUsesAnswer ? "Ans" : this.savedExpression);
    const source = expressionInput.value, end = source.length;
    const start = MathDisplay.operandStart(source, end), operand = source.slice(start, end);
    const text = "convert(" + (operand || "□") + "," + category + "," + from + "," + to + ")";
    expressionInput.setSelectionRange(start, end);
    replaceSelection(text);
    const slot = expressionInput.value.indexOf("□", start);
    MathDisplay.select(slot < 0 ? expressionInput.value.length : slot, slot < 0 ? expressionInput.value.length : slot + 1);
  },
  changeBase(base) {
    const value=calculationCompleted&&typeof currentResult==="number"?currentResult:expressionInput.value?this.value(expressionInput.value):0;
    this.base=base;this.expressionMode("base",true);this.load(ScientificMath.baseOperation(String(value),"",10,"convert",0)[{2:"Binary",8:"Octal",10:"Decimal",16:"Hexadecimal"}[base]]);calculateEquals();
  },
  valueAt(formula,x,budget) { return this.scalarValue(evaluateExpression(formula,angleMode,lastAnswer,{...calculatorVariables,x},budget)); },
  boundFunction(name, body, args, mode, answer, variables, budget) {
    const fn=x=>this.scalarValue(evaluateExpression(body,mode,answer,{...variables,x},budget));
    args.forEach(value=>this.scalarValue(value));
    if(name==="diff"&&args.length===1)return ScientificMath.differentiateNumerically(fn,args[0]);
    if(name==="integral"&&args.length===2)return ScientificMath.integrateNumerically(fn,args[0],args[1]);
    if(["sumx","prodx"].includes(name)&&args.length===2)return ScientificMath.finiteSeries(fn,args[0],args[1],name==="prodx");
    throw new Error("Complete every part of the template.");
  },
  namedValue(name) {
    const lower=name.toLowerCase();
    if(this.activeMode==="base"&&/^[a-f]+$/i.test(name))return Number(ScientificMath.baseOperation(name,"",this.base,"convert",0).Decimal);
    if(lower==="i") {if(this.activeMode!=="complex")throw new Error("Select Complex mode to use i.");return {kind:"complex",re:0,im:1};}
    if(/^mat[a-d]$/.test(lower)){const data=this.matrices[lower.slice(-1).toUpperCase()];if(!data)throw new Error("Define "+name+" using OPTN first.");return {kind:"matrix",data:data.map(row=>row.slice())};}
    if(/^vct[a-d]$/.test(lower)){const data=this.vectors[lower.slice(-1).toUpperCase()];if(!data)throw new Error("Define "+name+" using OPTN first.");return {kind:"vector",data:data.slice()};}
    return undefined;
  },
  numberValue(raw, number) { if(this.activeMode==="base"&&this.base===10&&raw==="2147483648")return 2147483648;return this.activeMode==="base"?Number(ScientificMath.baseOperation(raw,"",this.base,"convert",0).Decimal):number; },
  checked(value) {
    if(typeof value==="number"){
      requireFinite(value);
      if(this.activeMode==="base"&&(!Number.isInteger(value)||value< -2147483648||value>2147483647))throw new Error("Base-N needs a signed 32-bit integer.");
      return value;
    }
    if(value?.kind==="complex"){requireFinite(value.re);requireFinite(value.im);return value;}
    if(value?.kind==="polar"){requireFinite(value.magnitude);requireFinite(value.angle);return value;}
    if(value?.kind==="matrix"){value.data.forEach(row=>row.forEach(requireFinite));return value;}
    if(value?.kind==="vector"){value.data.forEach(requireFinite);return value;}
    throw new Error("Unsupported mathematical value.");
  },
  binary(op,a,b) {
    if(typeof a==="number"&&typeof b==="number"){
      if(op==="+")return this.checked(a+b);if(op==="-")return this.checked(a-b);if(op==="*")return this.checked(a*b);
      if(op==="/"){if(b===0)throw new Error("Cannot divide by zero.");return this.checked(a/b);}
      return this.checked(calculatePower(a,b));
    }
    if(a?.kind==="complex"||b?.kind==="complex"){
      const left=typeof a==="number"?{re:a,im:0}:a,right=typeof b==="number"?{re:b,im:0}:b;
      if(a?.kind&&a.kind!=="complex"||b?.kind&&b.kind!=="complex")throw new Error("Incompatible operands.");
      const fn={"+":"complexAdd","-":"complexSubtract","*":"complexMultiply","/":"complexDivide"}[op];
      const value=op==="^"?ScientificMath.complexPower(left,this.scalarValue(b)):ScientificMath[fn](left,right);
      return this.checked({kind:"complex",...value});
    }
    if(a?.kind==="matrix"||b?.kind==="matrix"){
      if(op==="^"&&a?.kind==="matrix")return {kind:"matrix",data:ScientificMath.matrixPower(a.data,this.scalarValue(b))};
      if(op==="*"&&(typeof a==="number"||typeof b==="number"))return {kind:"matrix",data:ScientificMath.matrixScale((a?.data||b.data),typeof a==="number"?a:b)};
      if(a?.kind!=="matrix"||b?.kind!=="matrix")throw new Error("Use matrices with compatible dimensions.");
      if(op==="+"||op==="-")return {kind:"matrix",data:ScientificMath.matrixAdd(a.data,b.data,op==="-")};
      if(op==="*")return {kind:"matrix",data:ScientificMath.matrixMultiply(a.data,b.data)};
      throw new Error("Use the inverse key for matrix division.");
    }
    if(a?.kind==="vector"||b?.kind==="vector"){
      if(op==="*"&&(typeof a==="number"||typeof b==="number")){const vector=a?.data||b.data,scale=typeof a==="number"?a:b;return {kind:"vector",data:vector.map(value=>requireFinite(value*scale))};}
      if(a?.kind==="vector"&&b?.kind==="vector"&&["+","-"].includes(op))return {kind:"vector",data:ScientificMath.vectorOperation(a.data,b.data,op==="+"?"add":"subtract",angleMode)};
    }
    throw new Error("This operation does not accept these operands.");
  },
  functionValue(name,args) {
    const arities={frac:2,mix:3,det:1,trn:1,rank:1,trace:1,identity:1,dot:2,cross:2,norm:1,unit:1,angle:2,conj:1,re:1,im:1,arg:1,pol:2,rec:2,and:2,or:2,xor:2,not:1,shl:2,shr:2,convert:4};
    if(Object.hasOwn(arities,name)&&args.length!==arities[name])throw new Error("Complete every argument of "+name+"().");
    const a=args[0],b=args[1];
    if(name==="frac")return this.binary("/",a,b);
    if(name==="mix")return this.scalarValue(a)+this.binary("/",this.scalarValue(b),this.scalarValue(args[2]));
    if(name==="identity")return {kind:"matrix",data:ScientificMath.identityMatrix(this.scalarValue(a))};
    if(["det","trn","rank","trace"].includes(name)){
      if(a?.kind!=="matrix")throw new Error("Use a matrix argument.");
      if(name==="trn")return {kind:"matrix",data:ScientificMath.matrixTranspose(a.data)};
      if(name==="trace"){if(a.data.length!==a.data[0].length)throw new Error("Trace needs a square matrix.");return a.data.reduce((sum,row,i)=>sum+row[i],0);}
      return name==="det"?ScientificMath.matrixDeterminant(a.data):ScientificMath.matrixRank(a.data);
    }
    if(["dot","cross","norm","unit","angle"].includes(name)){
      if(a?.kind!=="vector"||(["dot","cross","angle"].includes(name)&&b?.kind!=="vector"))throw new Error("Use vector arguments.");
      const value=ScientificMath.vectorOperation(a.data,b?.data||a.data,name==="norm"?"magnitude":name,angleMode);
      return Array.isArray(value)?{kind:"vector",data:value}:value;
    }
    if(["conj","re","im","arg"].includes(name)){
      const z=typeof a==="number"?{re:a,im:0}:a;if(z?.re===undefined)throw new Error("Use a complex number.");
      if(name==="conj")return {kind:"complex",re:z.re,im:-z.im};if(name==="re")return z.re;if(name==="im")return z.im;
      if(z.re===0&&z.im===0)throw new Error("Zero has no defined argument.");return Math.atan2(z.im,z.re)*(angleMode==="degrees"?180/Math.PI:angleMode==="gradians"?200/Math.PI:1);
    }
    if(name==="rec")return {kind:"complex",re:this.scalarValue(a)*calculateTrigonometry(this.scalarValue(b),"cos",angleMode),im:a*calculateTrigonometry(b,"sin",angleMode)};
    if(name==="pol")return {kind:"polar",magnitude:Math.hypot(this.scalarValue(a),this.scalarValue(b)),angle:Math.atan2(b,a)*(angleMode==="degrees"?180/Math.PI:angleMode==="gradians"?200/Math.PI:1)};
    if(["and","or","xor","not","shl","shr"].includes(name))return Number(ScientificMath.baseOperation(String(this.scalarValue(a)),String(b??""),10,{shl:"left",shr:"right"}[name]||name,["shl","shr"].includes(name)?this.scalarValue(b):0).Decimal);
    if(name==="convert"){
      const value=this.scalarValue(a),category=Object.keys(TOOL_UNITS)[b],from=args[2],to=args[3],units=TOOL_UNITS[category];
      if(!units||!units[from]||!units[to])throw new Error("Invalid conversion units.");
      if(category!=="temperature")return value*units[from][1]/units[to][1];
      const kelvin=from===0?value+273.15:from===1?(value-32)*5/9+273.15:value;
      if(kelvin<0)throw new Error("Temperature below absolute zero.");return to===0?kelvin-273.15:to===1?(kelvin-273.15)*9/5+32:kelvin;
    }
    if(["sqrt","inv","abs"].includes(name)&&args.length!==1)throw new Error("Use one argument for "+name+"().");
    if(name==="sqrt"&&this.activeMode==="complex"&&(a?.kind==="complex"||typeof a==="number"&&a<0))return {kind:"complex",...ScientificMath.complexSquareRoot(typeof a==="number"?{re:a,im:0}:a)};
    if(name==="inv"&&a?.kind)return this.binary("^",a,-1);
    if(name==="abs"&&a?.kind==="complex")return Math.hypot(a.re,a.im);
    return undefined;
  },
  formatValue(value) {
    if(typeof value==="number")return this.activeMode==="base"?ScientificMath.baseOperation(String(value),"",10,"convert",0)[{2:"Binary",8:"Octal",10:"Decimal",16:"Hexadecimal"}[this.base]]:formatNumber(value);
    if(value.kind==="complex")return toolComplexText(value);
    if(value.kind==="polar")return formatNumber(value.magnitude)+" ∠ "+formatNumber(value.angle);
    if(value.kind==="vector")return "["+value.data.map(formatNumber).join(", ")+"]";
    if(value.kind==="matrix")return "["+value.data.map(row=>row.map(formatNumber).join(", ")).join("; ")+"]";
    throw new Error("Invalid result.");
  },
  drawValue(parent,value) {
    if(!["matrix","vector"].includes(value.kind)){parent.textContent=this.formatValue(value);return;}
    const matrix=toolNode("span","lcd-matrix"),rows=value.kind==="vector"?[value.data]:value.data;
    rows.forEach(values=>{const row=toolNode("span","lcd-matrix-row");values.forEach(number=>row.append(toolNode("span","lcd-matrix-cell",formatNumber(number))));matrix.append(row);});
    parent.replaceChildren(matrix);
  },
  run() {
    try {
      if(this.phase==="menu")this.chooseMenu();
      else if(this.phase==="entry")this.commitEntry();
      else if(this.phase==="grid")this.commitGrid();
      else if(this.phase==="result"){const pages=this.resultPages;if(pages.index+1<pages.values.length){pages.index++;this.drawResult();}else pages.back();}
      else if(this.phase==="expression")calculateEquals();
    } catch(error){this.reportError(error.message);}
  },
  handleKey(button) {
    const action=button.dataset.action,digit=button.dataset.value;
    if(action==="power-on"||action==="power-off"||action==="reset-app")return false;
    if(action==="equals"){this.run();return true;}
    if(this.phase==="menu"){
      if(digit!==undefined){this.chooseMenu(this.menu.numberKeys ? this.menu.numberKeys.indexOf(Number(digit)) : digit==="0"?9:Number(digit)-1);return true;}
      if(["history-prev","history-next","cursor-left","cursor-right"].includes(action)){const delta=["history-prev","cursor-left"].includes(action)?-1:1;this.menu.index=(this.menu.index+delta+this.menu.items.length)%this.menu.items.length;this.drawMenu();return true;}
      if(action==="clear"||action==="backspace"){this.menu.back();return true;}
      return ["degrees","radians","gradians","integral","variables","store-menu"].includes(action)?false:true;
    }
    if(this.phase==="result"){
      if(action==="clear"||action==="backspace"){this.resultPages.back();return true;}
      if(["history-prev","history-next","cursor-left","cursor-right"].includes(action)){this.resultPages.index=Math.max(0,Math.min(this.resultPages.values.length-1,this.resultPages.index+(["history-prev","cursor-left"].includes(action)?-1:1)));this.drawResult();return true;}
      if(Object.hasOwn(operatorSymbols,action)){this.expressionMode("calculate",true);this.load("Ans");return false;}
      if(digit!==undefined){this.expressionMode("calculate",true);return false;}
      return false;
    }
    if(this.phase==="table"){
      if(action==="clear"||action==="backspace"){this.tableView.back();return true;}
      if(["history-prev","history-next"].includes(action)){this.tableView.index=Math.max(0,Math.min(this.tableView.rows.length-1,this.tableView.index+(action==="history-prev"?-1:1)));this.drawTable();}return true;
    }
    if(this.phase==="grid"){
      if(action==="clear"){if(this.grid.clear)this.grid.clear();else{this.commitGrid(false);if(this.grid.done)this.grid.done();else if(this.grid.back)this.grid.back();}return true;}
      if(["history-prev","history-next","cursor-left","cursor-right"].includes(action)){
        this.commitGrid(false);const grid=this.grid,delta={"history-prev":-grid.columns,"history-next":grid.columns,"cursor-left":-1,"cursor-right":1}[action];
        if(grid.extend&&grid.index+delta>=grid.rows*grid.columns&&grid.rows<1000){grid.values.push(["",""]);grid.rows++;}
        grid.index=Math.max(0,Math.min(grid.rows*grid.columns-1,grid.index+delta));grid.ready=false;this.drawGrid();return true;
      }
    }
    if(this.phase==="entry"){
      if(action==="clear"){this.entry.back();return true;}
      if(action==="history-prev"||action==="history-next"){this.commitEntry(false);this.entry.index=Math.max(0,Math.min(this.entry.fields.length-1,this.entry.index+(action==="history-prev"?-1:1)));this.drawEntry();return true;}
    }
    if(action==="fraction"){MathDisplay.insert("frac",2,true);return true;}
    if(action==="backspace")return MathDisplay.backspace();
    if(action==="mixed-fraction"){MathDisplay.insert("mix",3,true);return true;}
    if(action==="power"){MathDisplay.insert("power",2,true);return true;}
    if(action==="scientific-exponent"){MathDisplay.scientificExponent();return true;}
    if(action==="integral"){this.template("integral");return true;}
    if(action==="variables"){this.calculateWithVariables();return true;}
    if(action==="store-menu"){this.showMenu("Store result →",Object.keys(calculatorVariables).map(name=>[name,()=>{this.expressionMode("calculate");this.load(this.savedExpression);storeVariable(name);}]));return true;}
    if(action==="cursor-left"||action==="cursor-right")return MathDisplay.move(action==="cursor-left"?-1:1);
    if(action==="history-prev"||action==="history-next")return MathDisplay.move(action==="history-prev"?-1:1,true);
    if(Object.hasOwn(functionNames,action)){
      const count=["log-base","nth-root","combination","permutation","gcd","lcm","round","random-integer"].includes(action)?2:1;
      MathDisplay.insert(functionNames[action],count);return true;
    }
    return false;
  }
};
globalThis.calculatorModes = AdvancedTools;
AdvancedTools.initialize();
