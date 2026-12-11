// 1. The page and classic worker import the same release configuration.
importScripts("app-version.js");
const RELEASE = globalThis.INFINICALC_RELEASE;
const CACHE_VERSION = RELEASE.version;
const APP_URL = new URL("./", self.registration.scope);
const CACHE_PREFIX = `infinicalc:${APP_URL.href}shell:`;
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// 2. These local files contain the complete calculator, branding and typography.
// The worker itself stays on the network so the browser can discover updates.
const APP_FILES = [
  "index.html",
  "style.css",
  "pwa.css",
  "math-tools.js",
  "script.js",
  "math-display.js",
  "advanced-tools.js",
  "app-version.js",
  "calculator-session.js",
  "pwa.js",
  "manifest.json",
  "assets/favicon.png",
  "assets/pirates-wallpaper.webp",
  "assets/calculator-preview.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/apple-touch-icon.png",
  "assets/fonts/Lato-Regular.woff2",
  "assets/fonts/Lato-Bold.woff2",
  "assets/fonts/Lato-Black.woff2"
];
const APP_URLS = APP_FILES.map(file => new URL(file, APP_URL).href);
const INDEX_URL = new URL("index.html", APP_URL).href;

// Cached HTML/CSS pin local resource requests to the same release. This keeps
// in-flight pages coherent even if their controller changes during an update.
function pinResource(path, baseURL) {
  const url = new URL(path, baseURL);
  if (!APP_URLS.includes(url.href)) return path;
  return path + "?infinicalc-release=" + encodeURIComponent(CACHE_VERSION);
}

async function pinApplicationResources(cache) {
  for (const file of ["index.html", "style.css", "pwa.css"]) {
    const url = new URL(file, APP_URL).href;
    const response = await cache.match(url);
    const text = await response.text();
    const pinned = file === "index.html"
      ? text.replace(/\b(src|href)=(["'])(.*?)\2/g, (match, attribute, quote, path) =>
        attribute + "=" + quote + pinResource(path, url) + quote)
      : text.replace(/url\((["']?)([^"')]+)\1\)/g, (match, quote, path) =>
        "url(" + quote + pinResource(path.trim(), url) + quote + ")");
    const headers = new Headers(response.headers);
    // These network headers no longer describe the rewritten cached body.
    headers.delete("Content-Length");
    headers.delete("Content-Encoding");
    headers.delete("ETag");
    await cache.put(url, new Response(pinned, { status: response.status, headers }));
  }
}

// 3. Finish the entire download before installation can succeed.
async function precacheApplication() {
  // Never overwrite a cache that an older active worker might still be using.
  if (await caches.has(CACHE_NAME)) {
    throw new Error("InfiniCalc cache already exists. Increase the version in app-version.js before publishing changes.");
  }

  const cache = await caches.open(CACHE_NAME);
  try {
    const requests = APP_URLS.map(url => new Request(url, { cache: "reload" }));
    await cache.addAll(requests);
    // Detect a release configuration changing midway through the download.
    const versionURL = new URL("app-version.js", APP_URL).href;
    const versionSource = await (await cache.match(versionURL)).text();
    const downloadedVersion = versionSource.match(/"version"\s*:\s*"([^"]+)"/);
    if (!downloadedVersion || downloadedVersion[1] !== CACHE_VERSION) {
      throw new Error("The release changed during installation. The previous version is still safe.");
    }
    await pinApplicationResources(cache);
  } catch (error) {
    // A failed installation must leave the working version untouched.
    await caches.delete(CACHE_NAME);
    throw error;
  }
}

self.addEventListener("install", event => {
  event.waitUntil(precacheApplication());
  // Never skip waiting during installation. Activation needs a separate request.
});

// 4. Compare SemVer cache names, including numeric prerelease identifiers.
// Unknown names are kept. Legacy v1/v2 names were counters before SemVer.
function compareReleases(left, right) {
  const pattern = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
  const a = left.match(pattern), b = right.match(pattern);
  if (!a || !b) return null;
  for (let index = 1; index <= 3; index++) {
    if (Number(a[index]) !== Number(b[index])) return Number(a[index]) < Number(b[index]) ? -1 : 1;
  }
  if (a[4] === b[4]) return 0;
  if (!a[4]) return 1;
  if (!b[4]) return -1;
  const first = a[4].split("."), second = b[4].split(".");
  for (let index = 0; index < Math.max(first.length, second.length); index++) {
    if (first[index] === undefined) return -1;
    if (second[index] === undefined) return 1;
    if (first[index] === second[index]) continue;
    const numericA = /^\d+$/.test(first[index]), numericB = /^\d+$/.test(second[index]);
    if (numericA && numericB) return Number(first[index]) < Number(second[index]) ? -1 : 1;
    if (numericA !== numericB) return numericA ? -1 : 1;
    return first[index] < second[index] ? -1 : 1;
  }
  return 0;
}

async function removeOldApplicationCaches() {
  const names = await caches.keys();
  const outdated = names.filter(name => {
    if (!name.startsWith(CACHE_PREFIX) || name === CACHE_NAME) return false;
    const version = name.slice(CACHE_PREFIX.length);
    // Never remove a newer cache that an installing/waiting worker needs.
    return /^v\d+$/.test(version) || compareReleases(version, RELEASE.version) === -1;
  });
  await Promise.all(outdated.map(name => caches.delete(name)));
}

async function appWindows() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return windows.filter(client => {
    const url = new URL(client.url);
    return url.origin === APP_URL.origin && url.pathname.startsWith(APP_URL.pathname);
  });
}

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    // An explicitly approved update may still have the old page open briefly.
    // Keep its cache until the new page confirms a successful load.
    if ((await appWindows()).length === 0) await removeOldApplicationCaches();
  })());
  // No clients.claim(): first-time pages are not forcibly taken over.
});

// 5. Only an in-scope window can request an update, using a reply port.
let activationRequested = false;
async function handleMessage(event) {
  const port = event.ports && event.ports[0];
  const source = event.source;
  if (!port || !source || source.type !== "window") return;
  const sourceURL = new URL(source.url);
  if (sourceURL.origin !== APP_URL.origin || !sourceURL.pathname.startsWith(APP_URL.pathname)) return;

  const data = event.data || {};
  const reply = result => port.postMessage(result);
  if (data.type === "GET_RELEASE") {
    reply({ version: RELEASE.version, stateSchema: RELEASE.stateSchema });
  } else if (data.type === "APPLY_UPDATE") {
    if (data.version !== RELEASE.version || data.stateSchema !== RELEASE.stateSchema) {
      reply({ status: "rejected", reason: "version-mismatch" });
      return;
    }
    const cache = await caches.open(CACHE_NAME);
    const resources = await Promise.all(APP_URLS.map(url => cache.match(url)));
    if (!resources.every(response => response && response.ok)) {
      reply({ status: "rejected", reason: "incomplete-cache" });
      return;
    }
    // includeUncontrolled also catches other in-scope tabs that are loading.
    const windows = await appWindows();
    if (windows.length !== 1 || windows[0].id !== source.id) {
      reply({ status: "deferred", reason: "other-windows" });
      return;
    }
    reply({ status: "activating", version: RELEASE.version });
    if (!activationRequested) {
      activationRequested = true;
      await self.skipWaiting();
    }
  } else if (data.type === "CLIENT_READY" && data.version === RELEASE.version) {
    // A current-version page has fully loaded. Clean up only with one instance.
    const windows = await appWindows();
    if (windows.length === 1 && windows[0].id === source.id) {
      await removeOldApplicationCaches();
    }
    reply({ status: "ready", version: RELEASE.version });
  } else {
    reply({ status: "ignored" });
  }
}

self.addEventListener("message", event => {
  event.waitUntil(handleMessage(event).catch(error => {
    console.warn("InfiniCalc could not complete the update request.", error);
    if (event.ports && event.ports[0]) event.ports[0].postMessage({ status: "failed" });
  }));
});

// 6. Prefer this version's complete snapshot; do not update files individually.
async function cacheFirst(request, cacheURL, cacheName = CACHE_NAME, pinned = false) {
  try {
    const cache = await caches.open(cacheName);
    const cachedResponse = await cache.match(cacheURL);
    if (cachedResponse) {
      return cachedResponse;
    }
  } catch (error) {
    // Storage can be unavailable or removed; the online website can still load.
    console.warn("InfiniCalc could not read its offline cache.", error);
  }

  try {
    if (pinned) throw new Error("The matching release resource is unavailable.");
    // An uncached response is not written into the versioned application cache.
    return await fetch(request);
  } catch (error) {
    return new Response(
      "InfiniCalc's offline copy is unavailable. Connect to the internet and reload the calculator.",
      {
        status: 503,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store"
        }
      }
    );
  }
}

// 7. Intercept only known GET resources within this application's own directory.
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== APP_URL.origin || !url.pathname.startsWith(APP_URL.pathname)) {
    return;
  }

  // Both entry URLs use the same cached HTML, including links with query strings.
  // Unknown pages, sitemap.xml and the Google verification file use the network.
  let cacheURL = url.href;
  if (url.pathname === APP_URL.pathname || url.pathname === new URL(INDEX_URL).pathname) {
    cacheURL = INDEX_URL;
  } else if (url.searchParams.has("infinicalc-release")) {
    const version = url.searchParams.get("infinicalc-release");
    url.searchParams.delete("infinicalc-release");
    if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version) || !APP_URLS.includes(url.href)) return;
    // Never replace an older pinned asset with a newer network response.
    event.respondWith(cacheFirst(request, url.href, CACHE_PREFIX + version, true));
    return;
  } else if (!APP_URLS.includes(cacheURL)) {
    return;
  }

  event.respondWith(cacheFirst(request, cacheURL));
});
