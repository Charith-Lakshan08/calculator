// Keep offline setup separate from the shared calculator's mathematical logic.
(() => {
  // 1. Installation is optional UI, separate from calculation and offline setup.
  function setupInstallUI() {
    const panel = document.getElementById("app-install");
    const button = document.getElementById("download-app");
    const status = document.getElementById("install-status");
    const dialog = document.getElementById("install-dialog");
    const closeButton = document.getElementById("install-close");
    const platform = document.getElementById("install-platform");
    if (!panel || !button || !status || !dialog || !closeButton || !platform) {
      return () => {};
    }

    const guides = [...dialog.querySelectorAll("[data-install-guide]")];
    let installPrompt = null;
    let standalone = false;
    let installationConfirmed = false;
    let prompting = false;

    // These hints choose help text only. Native installation always depends on
    // a real browser event, never a guessed browser name or operating system.
    function suggestedPlatform() {
      const agent = navigator.userAgent || "";
      const system = navigator.userAgentData?.platform || navigator.platform || "";
      if (/iPhone|iPad|iPod/.test(agent) || (/mac/i.test(system) && navigator.maxTouchPoints > 1)) return "ios";
      if (/Android/.test(agent)) return "android";
      if (/mac/i.test(system) && /Safari/.test(agent) && !/Chrome|Chromium|CriOS|Edg|OPR|FxiOS/.test(agent)) return "mac";
      if (/Chrome|Chromium|Edg|OPR/.test(agent)) return "desktop";
      return "other";
    }

    function updateGuide() {
      guides.forEach(guide => {
        guide.hidden = guide.getAttribute("data-install-guide") !== platform.value;
      });
    }

    function closeHelp() {
      if (dialog.open) dialog.close();
      if (!standalone && !button.hidden) button.focus();
    }

    function showHelp() {
      if (standalone || installationConfirmed) return;
      updateGuide();
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        // Older browsers still get user-requested instructions in a native box.
        const guide = guides.find(item => !item.hidden);
        window.alert("Install InfiniCalc\n\n" + (guide ? guide.textContent.replace(/\s+/g, " ").trim() : "Check your browser's menu for installation options.") + "\n\nOpen the installed app online and allow its first download to finish before offline use.");
      }
    }

    platform.value = suggestedPlatform();
    updateGuide();
    platform.addEventListener("change", updateGuide);
    closeButton.addEventListener("click", closeHelp);
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      closeHelp();
    });
    // Keep calculator shortcuts out of installation controls. Native Tab,
    // Enter, Space and the dialog's Escape behaviour remain available.
    button.addEventListener("keydown", event => event.stopPropagation());
    dialog.addEventListener("keydown", event => event.stopPropagation());

    window.addEventListener("beforeinstallprompt", event => {
      if (typeof event.prompt !== "function") return;
      event.preventDefault();
      if (!standalone && !installationConfirmed) installPrompt = event;
      // Never open a prompt automatically, even when a new event becomes ready.
    });

    button.addEventListener("click", async () => {
      if (standalone || installationConfirmed || prompting) return;
      if (!installPrompt) {
        showHelp();
        return;
      }

      // A prompt event is single-use. Consume it before awaiting any promises.
      const availablePrompt = installPrompt;
      installPrompt = null;
      prompting = true;
      button.disabled = true;
      status.textContent = "";
      try {
        // Call directly from this click to preserve the browser's user gesture.
        const result = await availablePrompt.prompt();
        const choice = availablePrompt.userChoice ? await availablePrompt.userChoice : result;
        if (!installationConfirmed) {
          status.textContent = choice?.outcome === "accepted"
            ? "Installation accepted. Follow your browser to finish setting up InfiniCalc."
            : "Installation was not completed. You can keep using InfiniCalc here.";
        }
      } catch (error) {
        if (!installationConfirmed) {
          status.textContent = "The browser's installation prompt is unavailable. Use the installation steps instead.";
          showHelp();
        }
      } finally {
        prompting = false;
        button.disabled = false;
      }
    });

    window.addEventListener("appinstalled", () => {
      installationConfirmed = true;
      installPrompt = null;
      button.hidden = true;
      status.textContent = "Your browser confirmed installation. Open InfiniCalc from your apps or Home Screen.";
      if (dialog.open) dialog.close();
    });

    // The existing display-mode observer supplies this value for standard and
    // legacy iOS standalone windows; installation code does not detect it again.
    return function updateInstallMode(isStandalone) {
      standalone = isStandalone;
      panel.hidden = standalone;
      if (standalone) {
        installPrompt = null;
        if (dialog.open) dialog.close();
      }
    };
  }

  // Standalone CSS is selected by its HTML media query. JavaScript handles the
  // iOS fallback and enables edge-to-edge layout only in an application window.
  function setupStandaloneUI(updateInstallMode) {
    if (typeof window.matchMedia !== "function") {
      updateInstallMode(navigator.standalone === true);
      return;
    }

    const displayMode = window.matchMedia("(display-mode: standalone)");
    const appStyles = document.getElementById("pwa-styles");
    const viewport = document.querySelector('meta[name="viewport"]');
    const websiteViewport = viewport ? viewport.content : "";

    function updateAppMode() {
      const iosStandalone = navigator.standalone === true;
      const standalone = displayMode.matches || iosStandalone;

      if (appStyles) {
        // Modern browsers use the CSS query; older iOS uses this same file.
        appStyles.media = iosStandalone && !displayMode.matches
          ? "all"
          : "(display-mode: standalone)";
      }

      if (viewport) {
        const appViewport = websiteViewport
          .split(",")
          .map(setting => setting.trim())
          .filter(setting => !setting.startsWith("viewport-fit="))
          .join(", ");
        viewport.content = standalone
          ? appViewport + ", viewport-fit=cover"
          : websiteViewport;
      }
      updateInstallMode(standalone);
    }

    updateAppMode();
    if (typeof displayMode.addEventListener === "function") {
      displayMode.addEventListener("change", updateAppMode);
    } else {
      // Older Safari exposes the original MediaQueryList listener method.
      displayMode.addListener(updateAppMode);
    }
    window.addEventListener("pageshow", updateAppMode);
  }

  // UI enhancement is independent of Service Worker support and registration.
  setupStandaloneUI(setupInstallUI());

  // One shared release number is shown in the existing help area.
  const release = globalThis.INFINICALC_RELEASE;
  const versionLabel = document.getElementById("app-version");
  if (versionLabel && release) versionLabel.textContent = "v" + release.version;

  // HTTPS and localhost are secure contexts; unsupported browsers use the website.
  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    return;
  }

  // Resolve from this script's location, supporting /calculator/ and Live Server.
  const workerURL = new URL("service-worker.js", document.currentScript.src);
  const scopeURL = new URL("./", workerURL);
  const stateKey = "infinicalc:" + scopeURL.href + "update-session";
  const checkInterval = 15 * 60 * 1000;
  const notice = document.getElementById("app-update");
  const message = document.getElementById("app-update-message");
  const updateNow = document.getElementById("app-update-now");
  const updateLater = document.getElementById("app-update-later");
  const reviewUpdate = document.getElementById("app-update-review");
  let registration;
  let waitingWorker;
  let waitingRelease;
  let dismissedVersion = "";
  let lastCheck = 0;
  let checking = false;
  let updateRequested = false;
  let reloadStarted = false;
  let activatedRelease;

  function showNotice(text) {
    if (!notice || !message) return;
    message.textContent = text;
    notice.hidden = false;
  }

  function setBusy(busy) {
    if (updateNow) updateNow.disabled = busy;
    if (updateLater) updateLater.disabled = busy;
  }

  // A reply port keeps requests separate and lets a failed worker time out.
  function askWorker(worker, data) {
    return new Promise((resolve, reject) => {
      if (!worker || typeof MessageChannel !== "function") {
        reject(new Error("This browser cannot request an immediate update. Close all InfiniCalc windows and reopen it instead."));
        return;
      }
      const channel = new MessageChannel();
      const timer = window.setTimeout(() => {
        channel.port1.close();
        reject(new Error("The update did not respond. Keep using the calculator and try again later."));
      }, 5000);
      channel.port1.onmessage = event => {
        window.clearTimeout(timer);
        channel.port1.close();
        resolve(event.data);
      };
      try {
        worker.postMessage(data, [channel.port2]);
      } catch (error) {
        window.clearTimeout(timer);
        channel.port1.close();
        reject(error);
      }
    });
  }

  // Temporary, per-tab storage survives the approved reload. Existing user
  // storage is never cleared, and other tabs receive their own session copies.
  function saveCalculation(targetVersion) {
    if (!globalThis.InfiniCalcSession) throw new Error("Finish your calculations and reopen InfiniCalc to update safely.");
    const saved = {
      fromVersion: release.version,
      toVersion: targetVersion,
      snapshot: InfiniCalcSession.capture(),
      scrollY: window.scrollY
    };
    const text = JSON.stringify(saved);
    if (text.length > 1000000) throw new Error("This calculation is too large to save for an immediate update. Finish it before updating.");
    window.sessionStorage.setItem(stateKey, text);
  }

  function restoreCalculation() {
    let hasBackup = false;
    try {
      const text = window.sessionStorage.getItem(stateKey);
      if (!text) return;
      hasBackup = true;
      const saved = JSON.parse(text);
      if (saved.toVersion !== release.version) return;
      if (!globalThis.InfiniCalcSession || !InfiniCalcSession.restore(saved.snapshot)) {
        throw new Error("The saved calculation has an unsupported format.");
      }
      // Remove only our consumed temporary copy, never general user storage.
      window.sessionStorage.removeItem(stateKey);
      window.addEventListener("load", () => {
        window.requestAnimationFrame(() => window.scrollTo(0, Number(saved.scrollY) || 0));
      }, { once: true });
    } catch (error) {
      console.warn("InfiniCalc kept the update backup because restoration was unavailable.", error);
      if (!hasBackup) return;
      showNotice("Your saved calculation could not be restored. It has been kept for recovery.");
      if (updateNow) updateNow.hidden = true;
      if (updateLater) updateLater.textContent = "Dismiss";
    }
  }

  async function inspectWaitingWorker() {
    if (!registration || !registration.active || !registration.waiting || updateRequested) return;
    const worker = registration.waiting;
    try {
      const available = await askWorker(worker, { type: "GET_RELEASE" });
      if (worker !== registration.waiting || available.version === release.version) return;
      waitingWorker = worker;
      waitingRelease = available;
      if (available.version === dismissedVersion) return;
      if (reviewUpdate) reviewUpdate.hidden = true;
      setBusy(false);
      if (updateNow) updateNow.hidden = false;
      if (updateLater) updateLater.textContent = "Later";
      showNotice("InfiniCalc " + available.version + " is ready. Update when you have finished your current work, or choose Later.");
    } catch (error) {
      // Keep the current page running if a waiting worker is replaced or fails.
      console.info("InfiniCalc will check for the update again later.");
    }
  }

  async function reportCurrentPageReady() {
    if (!navigator.serviceWorker.controller) return;
    try {
      if (!globalThis.InfiniCalcSession || !globalThis.calculatorDisplay ||
          typeof AdvancedTools === "undefined" || !AdvancedTools.screen ||
          typeof evaluateExpression !== "function") return;
      await askWorker(navigator.serviceWorker.controller, { type: "CLIENT_READY", version: release.version });
    } catch (error) {
      // Cache cleanup can wait; it must never interrupt the calculator.
    }
  }

  async function checkForUpdates() {
    if (!registration || navigator.onLine === false || checking || Date.now() - lastCheck < checkInterval) return;
    checking = true;
    lastCheck = Date.now();
    try {
      await registration.update();
    } catch (error) {
      lastCheck = 0;
      console.info("InfiniCalc is keeping its working offline version; the update check could not reach the server.");
    } finally {
      checking = false;
      await inspectWaitingWorker();
    }
  }

  async function applyUpdate() {
    if (reloadStarted) return;
    // Activation may have succeeded while a last-moment save was interrupted.
    // Let the user retry that save explicitly without requesting activation again.
    if (activatedRelease) {
      try {
        saveCalculation(activatedRelease.version);
        reloadStarted = true;
        setBusy(true);
        window.location.reload();
      } catch (error) {
        setBusy(false);
        showNotice(error.message);
      }
      return;
    }
    if (!waitingWorker || !waitingRelease || !registration || updateRequested) return;
    if (registration.waiting !== waitingWorker) {
      await inspectWaitingWorker();
      return;
    }
    if (waitingRelease.stateSchema !== release.stateSchema) {
      showNotice("Finish your calculations, then close all InfiniCalc windows and reopen the app to apply this update safely.");
      return;
    }
    try {
      saveCalculation(waitingRelease.version);
      updateRequested = true;
      if (reviewUpdate) reviewUpdate.hidden = true;
      setBusy(true);
      showNotice("Your calculation is saved. Checking whether the update can be applied safely…");
      const result = await askWorker(waitingWorker, {
        type: "APPLY_UPDATE", version: waitingRelease.version, stateSchema: release.stateSchema
      });
      if (result.status !== "activating") {
        updateRequested = false;
        setBusy(false);
        showNotice(result.reason === "other-windows"
          ? "Close the other InfiniCalc tabs or app windows, then choose Update Now again. Your current calculation is unchanged."
          : "The update is not ready to activate. Keep using this version and try again later.");
      }
    } catch (error) {
      if (reloadStarted) return;
      updateRequested = false;
      setBusy(false);
      showNotice(error.message || "The update could not be applied. Your current version is still available.");
    }
  }

  // Only the window that explicitly requested the update reloads, once.
  navigator.serviceWorker.addEventListener("controllerchange", async () => {
    if (!updateRequested || reloadStarted) return;
    reloadStarted = true;
    try {
      const current = await askWorker(navigator.serviceWorker.controller, { type: "GET_RELEASE" });
      if (!waitingRelease || current.version !== waitingRelease.version) throw new Error("The requested release is not active yet.");
      activatedRelease = current;
      saveCalculation(current.version);
      window.location.reload();
    } catch (error) {
      reloadStarted = false;
      updateRequested = false;
      setBusy(false);
      showNotice("Finish the current workflow, then choose Update Now again to complete the reload. Your saved calculation has been kept.");
    }
  });

  if (updateNow) updateNow.addEventListener("click", applyUpdate);
  if (updateLater) updateLater.addEventListener("click", () => {
    dismissedVersion = waitingRelease ? waitingRelease.version : "";
    if (notice) notice.hidden = true;
    if (reviewUpdate && waitingRelease) reviewUpdate.hidden = false;
  });
  if (reviewUpdate) reviewUpdate.addEventListener("click", async () => {
    dismissedVersion = "";
    await inspectWaitingWorker();
    if (notice && !notice.hidden) {
      notice.scrollIntoView({ block: "nearest" });
      if (updateNow) updateNow.focus({ preventScroll: true });
    }
  });

  restoreCalculation();
  window.addEventListener("pagehide", () => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(stateKey) || "null");
      if (saved && saved.fromVersion === release.version && saved.toVersion !== release.version) saveCalculation(saved.toVersion);
    } catch (error) {
      // Never block closing a page or overwrite an earlier usable backup.
    }
  });

  async function onForeground() {
    await inspectWaitingWorker();
    await checkForUpdates();
    await reportCurrentPageReady();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") onForeground();
  });
  window.addEventListener("pageshow", onForeground);
  window.addEventListener("online", onForeground);

  async function registerServiceWorker() {
    try {
      registration = await navigator.serviceWorker.register(workerURL.href, {
        scope: scopeURL.href,
        updateViaCache: "none"
      });
      function watchInstallingWorker() {
        const worker = registration.installing;
        if (!worker) return;
        const upgrading = Boolean(registration.active);
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed") inspectWaitingWorker();
          if (worker.state === "redundant" && upgrading && !registration.waiting) {
            waitingWorker = null;
            waitingRelease = null;
            showNotice("The update could not be downloaded. Your current version is still available; try again when online.");
            setBusy(false);
            if (updateNow) updateNow.disabled = true;
          }
        });
      }
      registration.addEventListener("updatefound", watchInstallingWorker);
      watchInstallingWorker();
      await inspectWaitingWorker();
      // First installation already downloads the application; do not repeat it.
      if (registration.active && !registration.installing && !registration.waiting) await checkForUpdates();
      await reportCurrentPageReady();
    } catch (error) {
      console.warn("InfiniCalc offline setup failed; the online calculator is still available.", error);
    }
  }

  if (document.readyState === "complete") {
    registerServiceWorker();
  } else {
    window.addEventListener("load", registerServiceWorker, { once: true });
  }
})();
