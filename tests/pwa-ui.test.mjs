// Run: node tests/pwa-ui.test.mjs
// These tests simulate display-mode changes; real iOS behaviour needs a device.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../pwa.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
let passed = 0;

function createPage({ standalone = false, ios = false, legacy = false, matchMedia = true } = {}) {
  const styles = { media: "(display-mode: standalone)" };
  const originalViewport = "width=device-width, initial-scale=1.0";
  const viewport = { content: originalViewport };
  const listeners = {};
  const query = { matches: standalone };
  query[legacy ? "addListener" : "addEventListener"] = (...args) => {
    listeners.change = args[args.length - 1];
  };
  const context = {
    URL,
    navigator: { standalone: ios },
    window: {
      isSecureContext: true,
      addEventListener(type, callback) { listeners[type] = callback; }
    },
    document: {
      getElementById(id) { return id === "pwa-styles" ? styles : null; },
      querySelector(selector) { return selector === 'meta[name="viewport"]' ? viewport : null; }
    }
  };
  if (matchMedia) context.window.matchMedia = value => {
    assert.equal(value, "(display-mode: standalone)");
    return query;
  };
  // No Service Worker API is provided: UI enhancement must work independently.
  new vm.Script(source, { filename: "pwa.js" }).runInNewContext(context);
  return { styles, viewport, originalViewport, query, context, listeners };
}

function test(name, run) {
  run();
  passed++;
  console.log("PASS", name);
}

test("normal browser mode preserves its viewport and uses the CSS media query", () => {
  const page = createPage();
  assert.equal(page.viewport.content, page.originalViewport);
  assert.equal(page.styles.media, "(display-mode: standalone)");
});

test("standard standalone mode enables safe-area viewport coverage", () => {
  const page = createPage({ standalone: true });
  assert.equal(page.viewport.content, page.originalViewport + ", viewport-fit=cover");
  assert.equal(page.styles.media, "(display-mode: standalone)");
});

test("legacy iOS enables the same app stylesheet without a standard mode match", () => {
  const page = createPage({ ios: true, legacy: true });
  assert.equal(page.styles.media, "all");
  assert.match(page.viewport.content, /viewport-fit=cover/);
});

test("switching back to browser mode restores the exact original viewport", () => {
  const page = createPage({ standalone: true });
  page.query.matches = false;
  page.listeners.change();
  assert.equal(page.viewport.content, page.originalViewport);
});

test("legacy iOS fallback can return to browser mode", () => {
  const page = createPage({ ios: true });
  page.context.navigator.standalone = false;
  page.listeners.change();
  assert.equal(page.styles.media, "(display-mode: standalone)");
  assert.equal(page.viewport.content, page.originalViewport);
});

test("repeated mode updates do not duplicate viewport-fit", () => {
  const page = createPage({ standalone: true });
  page.listeners.change();
  page.listeners.pageshow();
  assert.equal(page.viewport.content.match(/viewport-fit=cover/g).length, 1);
});

test("pageshow refreshes application mode after page restoration", () => {
  const page = createPage();
  page.query.matches = true;
  page.listeners.pageshow();
  assert.match(page.viewport.content, /viewport-fit=cover/);
});

test("missing JavaScript media-query support leaves the website usable", () => {
  assert.doesNotThrow(() => createPage({ matchMedia: false }));
});

test("viewport configuration keeps browser zoom controls available", () => {
  for (const options of [{}, { standalone: true }, { ios: true }]) {
    const page = createPage(options);
    assert.ok(!/user-scalable\s*=\s*no|maximum-scale|minimum-scale/.test(page.viewport.content));
  }
});

test("app CSS is linked after shared CSS and gated by standalone mode", () => {
  assert.match(html, /<link id="pwa-styles" rel="stylesheet" href="pwa.css" media="\(display-mode: standalone\)">/);
  assert.ok(html.indexOf('href="style.css"') < html.indexOf('href="pwa.css"'));
});

console.log(JSON.stringify({ suite: "PWA display-mode UI", tests: passed, passed }));
