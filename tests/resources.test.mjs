// Run: node tests/resources.test.mjs
// File checks complement the real-browser image, font and offline tests.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const css = await readFile(new URL("style.css", root), "utf8");
const worker = await readFile(new URL("service-worker.js", root), "utf8");
const files = JSON.parse(worker.match(/const APP_FILES = (\[[\s\S]*?\]);/)[1]);
let count = 0;

async function test(name, check) {
  await check();
  count++;
  console.log("PASS", name);
}

await test("wallpaper is an actual WebP container", async () => {
  const image = await readFile(new URL("assets/pirates-wallpaper.webp", root));
  assert.equal(image.toString("ascii", 0, 4), "RIFF");
  assert.equal(image.toString("ascii", 8, 12), "WEBP");
  assert.equal(image.readUInt32LE(4) + 8, image.length);
});

await test("all three font weights reference valid WOFF2 files", async () => {
  for (const [name, weight] of [["Regular", 400], ["Bold", 700], ["Black", 900]]) {
    const path = `assets/fonts/Lato-${name}.woff2`;
    const font = await readFile(new URL(path, root));
    assert.equal(font.toString("ascii", 0, 4), "wOF2");
    assert.equal(font.readUInt32BE(8), font.length);
    assert.ok(css.includes(`url("${path}") format("woff2")`));
    assert.ok(css.includes(`font-weight: ${weight};`));
  }
});

await test("runtime CSS uses optimized assets without old-format fallbacks", () => {
  assert.ok(css.includes('url("assets/pirates-wallpaper.webp")'));
  assert.ok(!/pirates-wallpaper\.png|\.woff["')]/.test(css));
});

await test("precache contains each optimized asset exactly once", () => {
  for (const path of ["assets/pirates-wallpaper.webp", ...["Regular", "Bold", "Black"].map(name => `assets/fonts/Lato-${name}.woff2`)]) {
    assert.equal(files.filter(file => file === path).length, 1);
  }
  assert.equal(new Set(files).size, files.length);
});

await test("original wallpaper and fonts are excluded from the precache", () => {
  assert.ok(!files.some(file => /pirates-wallpaper\.png$|\.(woff|ttf)$/.test(file)));
});

await test("original source assets and font licence are retained", async () => {
  const originals = ["assets/pirates-wallpaper.png", "assets/fonts/OFL.txt"];
  for (const name of ["Regular", "Bold", "Black"]) {
    originals.push(`assets/fonts/Lato-${name}.woff`, `assets/fonts/Lato-${name}.ttf`);
  }
  for (const path of originals) await access(new URL(path, root));
});

await test("CSS local resources exist and use portable relative paths", async () => {
  for (const match of css.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    assert.ok(!/^(?:\/|[a-z]+:)/i.test(match[1]), match[1]);
    await access(new URL(match[1], root));
  }
});

await test("precache resources resolve inside root and GitHub Pages scopes", () => {
  for (const scope of ["http://localhost:5500/", "https://example.github.io/calculator/"]) {
    for (const path of files) assert.ok(new URL(path, scope).href.startsWith(scope));
  }
});

await test("temporary update-test label remains in the application", async () => {
  const html = await readFile(new URL("index.html", root), "utf8");
  assert.ok(html.includes("PWA Update Test – Version 2"));
});

console.log(JSON.stringify({ suite: "Optimized application resources", tests: count, passed: count }));
