// Run: node tests/service-worker.test.mjs
// These isolated tests check routing and failure handling, not browser lifecycle.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../service-worker.js", import.meta.url), "utf8");
const registrationSource = await readFile(new URL("../pwa.js", import.meta.url), "utf8");
const versionSource = await readFile(new URL("../app-version.js", import.meta.url), "utf8");
const htmlSource = '<html><head><link rel="stylesheet" href="style.css"><script src="script.js"></script></head></html>';
const cssSource = 'body { background: url("assets/pirates-wallpaper.webp"); }';
let count = 0;

function createWorker(scope = "https://example.test/calculator/") {
  const stores = new Map();
  const listeners = {};
  const requests = [];
  const state = { offline: false, missing: "", storageUnavailable: false, windows: [], skipped: 0, changedVersion: false };
  const caches = {
    async has(name) { return stores.has(name); },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
    async open(name) {
      if (state.storageUnavailable) throw new Error("Storage unavailable");
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        async match(url) { return entries.get(String(url))?.clone(); },
        async put(url, response) { entries.set(String(url), response); },
        async addAll(items) {
          const downloaded = await Promise.all(items.map(async request => {
            requests.push(request);
            if (state.offline || request.url.endsWith(state.missing || "not-missing")) {
              throw new Error("Download failed");
            }
            const body = request.url.endsWith("app-version.js") ? (state.changedVersion ? versionSource.replace(/"version"\s*:\s*"[^"]+"/, '"version": "99.0.0"') : versionSource)
              : request.url.endsWith("index.html") ? htmlSource
              : request.url.endsWith(".css") ? cssSource : "cached:" + request.url;
            return [request.url, new Response(body)];
          }));
          for (const [url, response] of downloaded) entries.set(url, response);
        }
      };
    }
  };
  const context = vm.createContext({
    URL, Request, Response, Headers, caches,
    console: { warn() {} },
    self: {
      registration: { scope },
      clients: { async matchAll() { return state.windows; } },
      async skipWaiting() { state.skipped++; },
      addEventListener(type, listener) { listeners[type] = listener; }
    },
    async fetch(request) {
      if (state.offline) throw new Error("Offline");
      return new Response("network:" + request.url);
    }
  });
  context.importScripts = () => new vm.Script(versionSource).runInContext(context);
  new vm.Script(source + "\nglobalThis.details = { CACHE_NAME, CACHE_PREFIX, APP_FILES, APP_URLS, compareReleases };", {
    filename: "service-worker.js"
  }).runInContext(context);
  return {
    ...context.details, stores, requests, state,
    async dispatch(type) {
      let pending;
      listeners[type]({ waitUntil(promise) { pending = promise; } });
      await pending;
    },
    async request(path, options = {}) {
      let response;
      const request = new Request(new URL(path, scope), options);
      listeners.fetch({ request, respondWith(promise) { response = promise; } });
      return response ? await response : undefined;
    },
    async message(data, client = { type: "window", id: "page", url: scope }, hasPort = true) {
      let pending;
      let reply;
      listeners.message({ data, source: client, ports: hasPort ? [{ postMessage(value) { reply = value; } }] : [], waitUntil(value) { pending = value; } });
      await pending;
      return reply;
    }
  };
}

async function test(name, run) {
  await run();
  count++;
  console.log("PASS", name);
}

await test("all precached files exist and refresh the HTTP cache during installation", async () => {
  const worker = createWorker();
  for (const file of worker.APP_FILES) await access(new URL("../" + file, import.meta.url));
  await worker.dispatch("install");
  assert.equal(worker.stores.get(worker.CACHE_NAME).size, worker.APP_FILES.length);
  assert.ok(worker.requests.every(request => request.cache === "reload"));
});

await test("failed installation removes only its new cache", async () => {
  const worker = createWorker();
  worker.stores.set(worker.CACHE_PREFIX + "v0", new Map());
  worker.stores.set("other-application", new Map());
  worker.state.missing = "style.css";
  await assert.rejects(worker.dispatch("install"), /Download failed/);
  assert.ok(!worker.stores.has(worker.CACHE_NAME));
  assert.equal(worker.stores.size, 2);
});

await test("reusing a version cannot overwrite an active application's cache", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  await assert.rejects(worker.dispatch("install"), /Increase the version/);
  assert.equal(worker.stores.get(worker.CACHE_NAME).size, worker.APP_FILES.length);
});

await test("activation preserves other applications and other InfiniCalc scopes", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  worker.stores.set(worker.CACHE_PREFIX + "v0", new Map());
  worker.stores.set("other-application", new Map());
  worker.stores.set("infinicalc:https://example.test/another-app/shell:v1", new Map());
  await worker.dispatch("activate");
  assert.ok(!worker.stores.has(worker.CACHE_PREFIX + "v0"));
  assert.ok(worker.stores.has(worker.CACHE_NAME));
  assert.equal(worker.stores.size, 3);
});

await test("every application resource remains readable offline", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  worker.state.offline = true;
  for (const url of worker.APP_URLS) {
    const response = await worker.request(url);
    assert.equal(response.status, 200);
    const text = await response.text();
    if (url.endsWith("index.html") || url.endsWith(".css")) assert.match(text, /infinicalc-release=/);
    else assert.equal(text, url.endsWith("app-version.js") ? versionSource : "cached:" + url);
  }
});

await test("directory, index.html and entry query strings share one HTML copy", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  worker.state.offline = true;
  const expected = await (await worker.request("index.html")).text();
  for (const path of ["./", "index.html", "./?source=homescreen", "index.html?example=1"]) {
    assert.equal(await (await worker.request(path)).text(), expected);
  }
});

await test("unrelated requests, non-GET requests and partial requests are not intercepted", async () => {
  const worker = createWorker();
  for (const path of ["https://third-party.test/style.css", "/other-app/style.css", "/calculator-other/style.css", "missing.html", "sitemap.xml", "google6a03dab7a8693388.html", "style.css?unexpected=1"]) {
    assert.equal(await worker.request(path), undefined, path);
  }
  assert.equal(await worker.request("script.js", { method: "POST", body: "test" }), undefined);
  assert.equal(await worker.request("script.js", { headers: { Range: "bytes=0-10" } }), undefined);
});

await test("a cache miss uses the network without mutating the versioned snapshot", async () => {
  const worker = createWorker();
  assert.equal(await (await worker.request("style.css")).text(), "network:https://example.test/calculator/style.css");
  assert.equal(worker.stores.get(worker.CACHE_NAME).size, 0);
});

await test("a missing offline copy returns an explanatory 503 response", async () => {
  const worker = createWorker();
  worker.state.offline = true;
  const response = await worker.request("./");
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.match(await response.text(), /Connect to the internet/);
});

await test("cache storage failure still permits the online website", async () => {
  const worker = createWorker();
  worker.state.storageUnavailable = true;
  assert.match(await (await worker.request("index.html")).text(), /^network:/);
});

await test("localhost root paths use a separate scope-specific cache", async () => {
  const worker = createWorker("http://localhost:5500/");
  await worker.dispatch("install");
  worker.state.offline = true;
  assert.match(await (await worker.request("./")).text(), /infinicalc-release=/);
  assert.ok(worker.APP_URLS.every(url => url.startsWith("http://localhost:5500/")));
});

async function runRegistration({ supported = true, secure = true, reject = false, complete = true } = {}) {
  const calls = [];
  const warnings = [];
  let onLoad;
  const context = {
    URL,
    navigator: supported ? { serviceWorker: { async register(...args) {
      calls.push(args);
      if (reject) throw new Error("Permission denied");
      return { addEventListener() {} };
    } } } : {},
    window: { isSecureContext: secure, addEventListener(type, callback) { if (type === "load") onLoad = callback; } },
    document: { currentScript: { src: "http://localhost:5500/calculator/pwa.js" }, readyState: complete ? "complete" : "loading" },
    console: { info() {}, warn(...args) { warnings.push(args); } }
  };
  context.INFINICALC_RELEASE = { version: "1.1.0", stateSchema: 1 };
  context.document.getElementById = () => null;
  context.document.addEventListener = () => {};
  context.window.sessionStorage = { getItem() { return null; } };
  if (supported) context.navigator.serviceWorker.addEventListener = () => {};
  new vm.Script(registrationSource, { filename: "pwa.js" }).runInNewContext(context);
  await Promise.resolve();
  await Promise.resolve();
  return { calls, warnings, onLoad };
}

await test("registration uses the script's directory and bypasses the worker HTTP cache", async () => {
  const { calls } = await runRegistration();
  assert.equal(calls[0][0], "http://localhost:5500/calculator/service-worker.js");
  assert.equal(calls[0][1].scope, "http://localhost:5500/calculator/");
  assert.equal(calls[0][1].updateViaCache, "none");
});

await test("unsupported and insecure browsers skip registration", async () => {
  assert.equal((await runRegistration({ supported: false })).calls.length, 0);
  assert.equal((await runRegistration({ secure: false })).calls.length, 0);
});

await test("registration failures are caught without throwing into calculator code", async () => {
  assert.equal((await runRegistration({ reject: true })).warnings.length, 1);
});

await test("registration waits for page load", async () => {
  const result = await runRegistration({ complete: false });
  assert.equal(result.calls.length, 0);
  await result.onLoad();
  assert.equal(result.calls.length, 1);
});

await test("first installation does not skip waiting", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  assert.equal(worker.state.skipped, 0);
});

await test("the shared release configuration supplies worker version and schema", async () => {
  const worker = createWorker();
  const release = await worker.message({ type: "GET_RELEASE" });
  assert.equal(release.version, worker.CACHE_NAME.split("shell:")[1]);
  assert.equal(release.stateSchema, 1);
});

await test("Update Now waits when another app window is open", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  worker.state.windows = [{ id: "page", url: "https://example.test/calculator/" }, { id: "another", url: "https://example.test/calculator/index.html" }];
  const release = await worker.message({ type: "GET_RELEASE" });
  const result = await worker.message({ type: "APPLY_UPDATE", ...release });
  assert.equal(result.status, "deferred");
  assert.equal(worker.state.skipped, 0);
});

await test("only a complete, matching release can activate on request", async () => {
  const worker = createWorker();
  worker.state.windows = [{ id: "page", url: "https://example.test/calculator/" }];
  const release = await worker.message({ type: "GET_RELEASE" });
  assert.equal((await worker.message({ type: "APPLY_UPDATE", ...release })).reason, "incomplete-cache");
  worker.stores.delete(worker.CACHE_NAME);
  await worker.dispatch("install");
  assert.equal((await worker.message({ type: "APPLY_UPDATE", ...release, version: "wrong" })).reason, "version-mismatch");
  assert.equal((await worker.message({ type: "APPLY_UPDATE", ...release })).status, "activating");
  assert.equal(worker.state.skipped, 1);
  await worker.message({ type: "APPLY_UPDATE", ...release });
  assert.equal(worker.state.skipped, 1);
});

await test("old caches survive activation until a new-version page is ready", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  const old = worker.CACHE_PREFIX + "1.0.0";
  worker.stores.set(old, new Map());
  worker.stores.set("unrelated-user-cache", new Map());
  worker.state.windows = [{ id: "page", url: "https://example.test/calculator/" }];
  await worker.dispatch("activate");
  assert.ok(worker.stores.has(old));
  await worker.message({ type: "CLIENT_READY", version: "previous" });
  assert.ok(worker.stores.has(old));
  const release = await worker.message({ type: "GET_RELEASE" });
  await worker.message({ type: "CLIENT_READY", version: release.version });
  assert.ok(!worker.stores.has(old));
  assert.ok(worker.stores.has("unrelated-user-cache"));
});

await test("ready messages never delete newer caches that are waiting to activate", async () => {
  const worker = createWorker();
  await worker.dispatch("install");
  const future = worker.CACHE_PREFIX + "99.0.0-test.1";
  worker.stores.set(future, new Map());
  worker.stores.set(worker.CACHE_PREFIX + "unknown-format", new Map());
  worker.state.windows = [{ id: "page", url: "https://example.test/calculator/" }];
  const release = await worker.message({ type: "GET_RELEASE" });
  await worker.message({ type: "CLIENT_READY", version: release.version });
  assert.ok(worker.stores.has(future));
  assert.ok(worker.stores.has(worker.CACHE_PREFIX + "unknown-format"));
});

await test("messages without a reply port or outside the app scope are ignored", async () => {
  const worker = createWorker();
  assert.equal(await worker.message({ type: "GET_RELEASE" }, undefined, false), undefined);
  assert.equal(await worker.message({ type: "GET_RELEASE" }, { type: "window", id: "foreign", url: "https://elsewhere.test/calculator/" }), undefined);
});

await test("cached HTML and CSS pin resources to the current release", async () => {
  const worker = createWorker(); await worker.dispatch("install");
  const release = await worker.message({ type: "GET_RELEASE" });
  const html = await (await worker.request("./")).text();
  assert.ok(html.includes('script.js?infinicalc-release=' + release.version));
  const css = await (await worker.request("style.css")).text();
  assert.ok(css.includes('assets/pirates-wallpaper.webp?infinicalc-release=' + release.version));
});

await test("an older pinned script comes from its own cache after activation", async () => {
  const worker = createWorker(); await worker.dispatch("install");
  const old = worker.CACHE_PREFIX + "1.0.0";
  worker.stores.set(old, new Map([["https://example.test/calculator/script.js", new Response("old-script")]]));
  const response = await worker.request("script.js?infinicalc-release=1.0.0");
  assert.equal(await response.text(), "old-script");
});

await test("missing pinned scripts never silently fall back to another release", async () => {
  const worker = createWorker(); await worker.dispatch("install");
  const response = await worker.request("script.js?infinicalc-release=0.0.1");
  assert.equal(response.status, 503);
});

await test("cache ordering follows major, minor, patch and prerelease precedence", async () => {
  const worker = createWorker();
  for (const [a, b, expected] of [["1.0.0", "2.0.0", -1], ["1.2.0", "1.1.99", 1], ["1.1.2", "1.1.10", -1], ["1.1.0-beta.2", "1.1.0-beta.10", -1], ["1.1.0", "1.1.0-beta", 1], ["1.1.0-beta", "1.1.0-beta.1", -1], ["unknown", "1.1.0", null]]) {
    assert.equal(worker.compareReleases(a, b), expected);
  }
});

await test("a release configuration changing during installation rejects the snapshot", async () => {
  const worker = createWorker();
  worker.state.changedVersion = true;
  worker.stores.set(worker.CACHE_PREFIX + "1.0.0", new Map());
  await assert.rejects(worker.dispatch("install"), /release changed during installation/);
  assert.ok(!worker.stores.has(worker.CACHE_NAME));
  assert.ok(worker.stores.has(worker.CACHE_PREFIX + "1.0.0"));
});

console.log(JSON.stringify({ suite: "Service Worker routing and registration", tests: count, passed: count }));
