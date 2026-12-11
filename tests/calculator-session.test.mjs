// Run: node tests/calculator-session.test.mjs
import { createApp, assert } from "./dom-fixture.mjs";
let passed = 0;
function test(name, run) { run(); passed++; console.log("PASS", name); }
function enter(app, text) { app.fill("expression", text); app.click("equals"); }
function copy(value) { return JSON.parse(JSON.stringify(value)); }

test("an expression, result, answer memory and calculation history survive restoration", () => {
  const original = createApp();
  enter(original, "12+3*4");
  enter(original, "Ans/2");
  original.api.variables.M = 17;
  original.click("radians");
  const saved = original.api.session.capture();
  const restored = createApp();
  assert.equal(restored.api.session.restore(saved), true);
  assert.equal(restored.result(), original.result());
  assert.equal(JSON.stringify(restored.api.session.capture()), JSON.stringify(saved));
});

test("unfinished natural-expression templates keep their text and cursor", () => {
  const original = createApp();
  original.click("fraction"); original.click(1); original.click("cursor-right");
  const saved = original.api.session.capture();
  const restored = createApp();
  assert.equal(restored.api.session.restore(saved), true);
  assert.equal(restored.expression(), original.expression());
  assert.equal(JSON.stringify(restored.api.session.capture().selection), JSON.stringify(saved.selection));
});

test("scientific datasets remain available after a saved expression is restored", () => {
  const original = createApp();
  original.tools.matrices.A = [[1, 2], [3, 4]];
  original.tools.vectors.A = [1, 2, 3];
  original.tools.sheet.A1 = "=2+3";
  original.tools.statRows = [["1", "3"], ["2", "5"]];
  const restored = createApp();
  assert.equal(restored.api.session.restore(original.api.session.capture()), true);
  assert.equal(JSON.stringify(restored.tools.matrices.A), "[[1,2],[3,4]]");
  assert.equal(restored.tools.sheet.A1, "=2+3");
  assert.equal(JSON.stringify(restored.tools.statRows), '[["1","3"],["2","5"]]');
});

test("active scientific menus defer immediate updates", () => {
  const original = createApp();
  original.choose("mode-menu", "mode:equations");
  assert.throws(() => original.api.session.capture(), /Finish the current scientific/);
});

test("error state remains editable after restoration", () => {
  const original = createApp(); enter(original, "sqrt(-1)");
  const restored = createApp();
  assert.equal(restored.api.session.restore(original.api.session.capture()), true);
  assert.equal(restored.result(), original.result());
  enter(restored, "sqrt(81)"); assert.equal(restored.result(), "9");
});

test("saved data is detached from later edits", () => {
  const original = createApp(); original.api.variables.A = 7;
  const saved = original.api.session.capture();
  original.api.variables.A = 99;
  assert.equal(saved.variables.A, 7);
});

test("unknown schemas and non-finite stored values are rejected before mutation", () => {
  const app = createApp(); enter(app, "7*8");
  const saved = app.api.session.capture();
  const badSchema = copy(saved); badSchema.schema = 999;
  assert.equal(app.api.session.restore(badSchema), false);
  const badNumber = copy(saved); badNumber.lastAnswer = Infinity;
  assert.equal(app.api.session.restore(badNumber), false);
  assert.equal(app.result(), "56");
});

test("display-format preferences survive the approved reload", () => {
  const original = createApp(); enter(original, "7/3"); original.click("format-mixed");
  const saved = original.api.session.capture();
  const restored = createApp();
  assert.equal(restored.api.session.restore(saved), true);
  assert.equal(restored.result(), original.result());
});

test("the OFF view is restored without clearing saved memory a second time", () => {
  const original = createApp(); original.api.variables.M = 17;
  original.api.handle({ dataset: { action: "power-off" } });
  const restored = createApp();
  assert.equal(restored.api.session.restore(original.api.session.capture()), true);
  assert.equal(restored.result(), "OFF");
  assert.equal(restored.api.variables.M, 17);
  assert.equal(restored.document.querySelector('button[data-value="7"]').disabled, true);
  restored.api.handle({ dataset: { action: "power-on" } });
  assert.equal(restored.result(), "0");
});

// IC-03: every malformed snapshot must be rejected before changing live state.
for (const [name, change] of [
  ["untyped result", s => { s.currentResult = {}; }],
  ["missing result", s => { delete s.currentResult; }],
  ["missing answer", s => { delete s.lastAnswer; }],
  ["string answer", s => { s.lastAnswer = "56"; }],
  ["malformed previous answer", s => { s.previousAnswer = {}; }],
  ["null completed result", s => { s.currentResult = null; }],
  ["ragged matrix result", s => { s.currentResult = { kind: "matrix", data: [[1, 2], [3]] }; }],
  ["invalid vector result", s => { s.currentResult = { kind: "vector", data: [1] }; }],
  ["sparse vector result", s => { s.currentResult = { kind: "vector", data: Array(2) }; }],
  ["sparse matrix result", s => { s.currentResult = { kind: "matrix", data: [Array(2)] }; }],
  ["incomplete complex result", s => { s.currentResult = { kind: "complex", re: 2 }; }],
  ["invalid polar result", s => { s.currentResult = { kind: "polar", magnitude: -1, angle: 0 }; }],
  ["invalid matrix dataset", s => { s.tools.matrices.A = [[1, 2], [3]]; }],
  ["invalid vector dataset", s => { s.tools.vectors.A = [1, 2, 3, 4]; }],
  ["invalid dataset name", s => { s.tools.matrices.Z = [[1]]; }],
  ["invalid spreadsheet address", s => { s.tools.sheet.A46 = "1"; }],
  ["invalid spreadsheet value", s => { s.tools.sheet.A1 = 1; }],
  ["invalid statistics row", s => { s.tools.statRows = [["1"]]; }],
  ["unknown regression", s => { s.tools.regression = "unknown"; }],
  ["invalid last scalar", s => { s.tools.lastScalar = {}; }],
  ["invalid history entry", s => { s.editHistory = [{}]; }],
  ["oversized history", s => { s.calculationHistory = Array(51).fill("1"); }],
  ["reversed selection", s => { s.selection = [3, 0]; }],
  ["invalid factorization format", s => { s.currentResult = 1.5; s.displayFormat = "factorized"; }],
  ["overflowing DMS format", s => { s.currentResult = 1e308; s.displayFormat = "dms"; }],
  ["invalid base result", s => { s.tools.activeMode = "base"; s.currentResult = 0.5; }]
]) test("IC-03 rejects " + name + " without mutation", () => {
  const app = createApp(); enter(app, "7*8"); app.api.variables.M = 17;
  const before = JSON.stringify(app.api.session.capture());
  const saved = copy(app.api.session.capture()); change(saved);
  assert.equal(app.api.session.restore(saved), false);
  assert.equal(JSON.stringify(app.api.session.capture()), before);
  assert.equal(app.result(), "56");
});

for (const [name, value] of [
  ["matrix", { kind: "matrix", data: [[1, 2], [3, 4]] }],
  ["vector", { kind: "vector", data: [1, 2, 3] }],
  ["complex", { kind: "complex", re: 3, im: -4 }],
  ["polar", { kind: "polar", magnitude: 2, angle: 90 }]
]) test("IC-03 valid " + name + " answers still restore", () => {
  const original = createApp(); enter(original, "2+3");
  const saved = copy(original.api.session.capture());
  saved.lastAnswer = value; saved.previousAnswer = value; saved.currentResult = value;
  const restored = createApp();
  assert.equal(restored.api.session.restore(saved), true);
  assert.equal(JSON.stringify(restored.api.session.capture()), JSON.stringify(saved));
});

test("IC-03 restored datasets are detached from the supplied snapshot", () => {
  const original = createApp(); original.tools.matrices.A = [[1, 2], [3, 4]];
  const saved = original.api.session.capture(); const restored = createApp();
  assert.equal(restored.api.session.restore(saved), true);
  saved.tools.matrices.A[0][0] = 99; saved.variables.M = 99;
  assert.equal(restored.tools.matrices.A[0][0], 1);
  assert.equal(restored.api.variables.M, 0);
});

console.log(JSON.stringify({ suite: "Calculator update snapshots", tests: passed, passed }));
