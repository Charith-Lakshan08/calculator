// Run: node tests/install.test.mjs
// Browser install events are simulated here; these are not OS installation tests.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../pwa.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
let passed = 0;

function page(options = {}) {
  const alerts = [];
  const listeners = {};
  const document = { activeElement: null };
  function element(id) {
    return {
      id, hidden: false, disabled: false, open: false, textContent: "", value: "", attributes: {}, listeners: {},
      addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); },
      getAttribute(name) { return this.attributes[name] ?? null; },
      focus() { document.activeElement = this; },
      close() { this.open = false; },
      showModal() { this.open = true; },
      async emit(type, event = {}) {
        event.preventDefault ||= () => { event.prevented = true; };
        event.stopPropagation ||= () => { event.stopped = true; };
        await Promise.all((this.listeners[type] || []).map(callback => callback(event)));
        return event;
      }
    };
  }
  const nodes = Object.fromEntries(["app-install", "download-app", "install-status", "install-dialog", "install-close", "install-platform"].map(id => [id, element(id)]));
  const guides = ["ios", "android", "mac", "desktop", "other"].map(name => {
    const guide = element(name);
    guide.attributes["data-install-guide"] = name;
    guide.textContent = name + " installation steps";
    return guide;
  });
  nodes["install-dialog"].querySelectorAll = () => guides;
  if (options.modal === false) delete nodes["install-dialog"].showModal;
  const query = { matches: options.standalone || false, addEventListener(type, callback) { listeners.modeChange = callback; } };
  const viewport = { content: "width=device-width, initial-scale=1.0" };
  document.getElementById = id => nodes[id] || null;
  document.querySelector = () => viewport;
  const navigator = { userAgent: options.agent || "Chrome/159", platform: options.platform || "Win32", maxTouchPoints: options.touch || 0, standalone: options.ios || false };
  if (options.userAgentData) navigator.userAgentData = options.userAgentData;
  const window = {
    isSecureContext: true,
    addEventListener(type, callback) { (listeners[type] ||= []).push(callback); },
    matchMedia() { return query; },
    alert(message) { alerts.push(message); }
  };
  if (options.matchMedia === false) delete window.matchMedia;
  // No worker API is supplied: installation UI must not depend on registration.
  new vm.Script(source, { filename: "pwa.js" }).runInNewContext({ window, document, navigator, URL });
  return {
    nodes, query, navigator, guides, alerts,
    button: nodes["download-app"], panel: nodes["app-install"], status: nodes["install-status"], dialog: nodes["install-dialog"],
    get activeElement() { return document.activeElement; },
    async emit(type, event = {}) {
      event.preventDefault ||= () => { event.prevented = true; };
      await Promise.all((listeners[type] || []).map(callback => callback(event)));
      return event;
    },
    mode(value) { query.matches = value; listeners.modeChange(); }
  };
}

function installEvent(outcome = "accepted") {
  return {
    calls: 0,
    userChoice: Promise.resolve({ outcome }),
    prompt() { this.calls++; return Promise.resolve({ outcome }); }
  };
}

async function test(name, run) {
  await run(); passed++; console.log("PASS", name);
}

await test("website offers installation without claiming an absent event means installed", () => {
  const p = page(); assert.equal(p.panel.hidden, false); assert.equal(p.button.hidden, false); assert.equal(p.status.textContent, "");
});
await test("an install event is deferred without opening a prompt", async () => {
  const p = page(), event = installEvent(); await p.emit("beforeinstallprompt", event); assert.equal(event.prevented, true); assert.equal(event.calls, 0);
});
await test("native prompt starts directly during the click handler", async () => {
  const p = page(), event = installEvent(); await p.emit("beforeinstallprompt", event); const click = p.button.emit("click"); assert.equal(event.calls, 1); await click;
});
await test("acceptance does not claim installation completion", async () => {
  const p = page(); await p.emit("beforeinstallprompt", installEvent()); await p.button.emit("click"); assert.match(p.status.textContent, /accepted/); assert.doesNotMatch(p.status.textContent, /confirmed/); assert.equal(p.button.hidden, false);
});
await test("cancellation leaves the website available without opening more prompts", async () => {
  const p = page(), event = installEvent("dismissed"); await p.emit("beforeinstallprompt", event); await p.button.emit("click"); assert.match(p.status.textContent, /not completed/); assert.equal(p.dialog.open, false); assert.equal(p.button.disabled, false); assert.equal(event.calls, 1);
});
await test("a consumed event cannot be reused", async () => {
  const p = page(), event = installEvent("dismissed"); await p.emit("beforeinstallprompt", event); await p.button.emit("click"); await p.button.emit("click"); assert.equal(event.calls, 1); assert.equal(p.dialog.open, true);
});
await test("duplicate clicks cannot open concurrent native prompts", async () => {
  const p = page(); let finish; const event = { calls: 0, prompt() { this.calls++; return new Promise(resolve => { finish = resolve; }); } };
  await p.emit("beforeinstallprompt", event); const click = p.button.emit("click"); assert.equal(p.button.disabled, true); await p.button.emit("click"); assert.equal(event.calls, 1); finish({ outcome: "dismissed" }); await click; assert.equal(p.button.disabled, false);
});
await test("a newly offered event becomes available only for another explicit click", async () => {
  const p = page(), a = installEvent("dismissed"), b = installEvent(); await p.emit("beforeinstallprompt", a); await p.button.emit("click"); await p.emit("beforeinstallprompt", b); assert.equal(b.calls, 0); await p.button.emit("click"); assert.equal(b.calls, 1);
});
await test("invalid install events are ignored", async () => {
  const p = page(); const event = await p.emit("beforeinstallprompt", {}); assert.equal(event.prevented, undefined); await p.button.emit("click"); assert.equal(p.dialog.open, true);
});
await test("a rejected prompt opens user-requested instructions and restores the button", async () => {
  const p = page(); await p.emit("beforeinstallprompt", { prompt() { return Promise.reject(new Error("Unavailable")); } }); await p.button.emit("click"); assert.equal(p.dialog.open, true); assert.equal(p.button.disabled, false); assert.match(p.status.textContent, /unavailable/);
});
await test("a synchronous prompt exception is handled", async () => {
  const p = page(); await p.emit("beforeinstallprompt", { prompt() { throw new Error("Unavailable"); } }); await p.button.emit("click"); assert.equal(p.dialog.open, true);
});
await test("userChoice is used with older prompt return values", async () => {
  const p = page(); await p.emit("beforeinstallprompt", { prompt() {}, userChoice: Promise.resolve({ outcome: "accepted" }) }); await p.button.emit("click"); assert.match(p.status.textContent, /accepted/);
});
await test("a rejected userChoice is handled", async () => {
  const p = page(); const event = { prompt() { this.userChoice = Promise.reject(new Error("Unavailable")); } }; await p.emit("beforeinstallprompt", event); await p.button.emit("click"); assert.equal(p.dialog.open, true);
});
await test("unknown outcomes never claim installation succeeded", async () => {
  const p = page(); await p.emit("beforeinstallprompt", installEvent("unknown")); await p.button.emit("click"); assert.match(p.status.textContent, /not completed/);
});
await test("appinstalled confirms installation and hides the button", async () => {
  const p = page(); await p.emit("appinstalled"); assert.equal(p.button.hidden, true); assert.match(p.status.textContent, /browser confirmed/); await p.button.emit("click"); assert.equal(p.dialog.open, false);
});
await test("appinstalled discards any saved prompt", async () => {
  const p = page(), event = installEvent(); await p.emit("beforeinstallprompt", event); await p.emit("appinstalled"); await p.button.emit("click"); assert.equal(event.calls, 0);
});
await test("appinstalled closes an open guidance dialog", async () => {
  const p = page(); await p.button.emit("click"); await p.emit("appinstalled"); assert.equal(p.dialog.open, false);
});
await test("a late prompt result cannot overwrite confirmed installation", async () => {
  const p = page(); let finish; await p.emit("beforeinstallprompt", { prompt() { return new Promise(resolve => { finish = resolve; }); } }); const click = p.button.emit("click"); await p.emit("appinstalled"); finish({ outcome: "accepted" }); await click; assert.match(p.status.textContent, /browser confirmed/); assert.equal(p.button.hidden, true);
});
await test("normal click opens guidance when a prompt is unavailable", async () => {
  const p = page(); await p.button.emit("click"); assert.equal(p.dialog.open, true); assert.equal(p.status.textContent, "");
});
await test("Close returns keyboard focus to Download App", async () => {
  const p = page(); await p.button.emit("click"); await p.nodes["install-close"].emit("click"); assert.equal(p.dialog.open, false); assert.equal(p.activeElement, p.button);
});
await test("dialog cancellation closes guidance and returns focus", async () => {
  const p = page(); await p.button.emit("click"); const event = await p.dialog.emit("cancel"); assert.equal(event.prevented, true); assert.equal(p.dialog.open, false); assert.equal(p.activeElement, p.button);
});
await test("installation keyboard events do not reach calculator shortcuts", async () => {
  const p = page(); for (const node of [p.button, p.dialog]) { const event = await node.emit("keydown", { key: "Escape" }); assert.equal(event.stopped, true); assert.equal(event.prevented, undefined); }
});
await test("standard standalone mode hides installation controls", () => { assert.equal(page({ standalone: true }).panel.hidden, true); });
await test("legacy iOS standalone mode hides installation controls", () => { assert.equal(page({ ios: true }).panel.hidden, true); });
await test("legacy iOS detection remains usable without matchMedia", () => { assert.equal(page({ ios: true, matchMedia: false }).panel.hidden, true); });
await test("switching to standalone closes guidance and clears old events", async () => {
  const p = page(), event = installEvent(); await p.button.emit("click"); await p.emit("beforeinstallprompt", event); p.mode(true); assert.equal(p.panel.hidden, true); assert.equal(p.dialog.open, false); p.mode(false); await p.button.emit("click"); assert.equal(event.calls, 0); assert.equal(p.dialog.open, true);
});
await test("standalone events never offer an installation prompt", async () => {
  const p = page({ standalone: true }), event = installEvent(); await p.emit("beforeinstallprompt", event); await p.button.emit("click"); assert.equal(event.calls, 0); assert.equal(p.dialog.open, false);
});
await test("returning to website mode makes guidance available again", () => { const p = page({ standalone: true }); p.mode(false); assert.equal(p.panel.hidden, false); });

for (const [name, options, expected] of [
  ["iPhone Safari", { agent: "iPhone Version/18 Safari/605", platform: "iPhone" }, "ios"],
  ["iPad Safari", { agent: "iPad Safari/605", platform: "iPad" }, "ios"],
  ["iPad desktop mode", { agent: "Macintosh Safari/605", platform: "MacIntel", touch: 5 }, "ios"],
  ["macOS platform hint casing", { agent: "Macintosh Safari/605", userAgentData: { platform: "macOS" }, touch: 5 }, "ios"],
  ["iPhone Chrome", { agent: "iPhone CriOS/159 Safari/605", platform: "iPhone" }, "ios"],
  ["Android Chrome", { agent: "Android Chrome/159", platform: "Linux" }, "android"],
  ["Android Edge", { agent: "Android EdgA/159", platform: "Linux" }, "android"],
  ["Mac Safari", { agent: "Version/27 Safari/605", platform: "MacIntel" }, "mac"],
  ["Mac Chromium", { agent: "Chrome/159 Safari/537", platform: "MacIntel" }, "desktop"],
  ["desktop Edge", { agent: "Chrome/159 Edg/159", platform: "Win32" }, "desktop"],
  ["Firefox", { agent: "Firefox/150", platform: "Win32" }, "other"],
  ["unknown browser", { agent: "Unknown", platform: "Unknown" }, "other"]
]) {
  await test(name + " selects appropriate optional guidance", () => {
    const p = page(options); assert.equal(p.nodes["install-platform"].value, expected); assert.equal(p.guides.filter(guide => !guide.hidden).length, 1); assert.equal(p.guides.find(guide => !guide.hidden).id, expected);
  });
}
await test("users can choose another platform's instructions", async () => {
  const p = page(); p.nodes["install-platform"].value = "ios"; await p.nodes["install-platform"].emit("change"); assert.equal(p.guides.find(guide => !guide.hidden).id, "ios");
});
await test("native capability wins over platform hints", async () => {
  const p = page({ agent: "iPhone Safari", platform: "iPhone" }), event = installEvent(); await p.emit("beforeinstallprompt", event); await p.button.emit("click"); assert.equal(event.calls, 1); assert.equal(p.dialog.open, false);
});
await test("browsers without modal dialog support still receive instructions", async () => {
  const p = page({ modal: false }); await p.button.emit("click"); assert.equal(p.alerts.length, 1); assert.match(p.alerts[0], /installation steps/);
});
await test("the exact visible button label and decorative icon are accessible", () => {
  assert.match(html, /id="download-app"[^>]*aria-describedby="app-install-help"/); assert.match(html, /<span>Download App<\/span>/); assert.match(html, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/); assert.match(html, /<dialog[^>]*aria-labelledby="install-dialog-heading"/);
});

console.log(JSON.stringify({ suite: "PWA installation (simulated browser events)", tests: passed, passed }));
