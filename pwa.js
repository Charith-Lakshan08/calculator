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

  // 2. Installed-app shell. Move existing controls instead of duplicating math.
  function setupStandaloneAppUI() {
    const header = document.getElementById("app-shell-header");
    const dialog = document.getElementById("app-menu-dialog");
    const opener = document.getElementById("app-menu-open");
    if (!header || !dialog || !opener) {
      return { setMode() {}, setUpdateChecker() {} };
    }
    const notes = document.querySelector(".calculator-notes");
    if (!notes) {
      return { setMode() {}, setUpdateChecker() {} };
    }
    const closeButton = document.getElementById("app-menu-close");
    const backButton = document.getElementById("app-menu-back");
    const home = document.getElementById("app-menu-home");
    const title = document.getElementById("app-menu-heading");
    const actions = [...home.querySelectorAll("[data-app-panel]")];
    const panels = [...dialog.querySelectorAll(".app-menu-panel")];
    const more = document.getElementById("app-more-functions");
    const shortcut = document.getElementById("app-update-shortcut");
    const announcement = document.getElementById("app-update-announcement");
    const manualStatus = document.getElementById("app-manual-update-status");
    const checkButton = document.getElementById("app-check-updates");
    const notice = document.getElementById("app-update");
    const noticeMessage = document.getElementById("app-update-message");
    const review = document.getElementById("app-update-review");
    const help = document.getElementById("expression-help");
    const originalHelp = help ? help.textContent : "";
    const calculatorToolbar = document.querySelector(".calculator-toolbar");
    const angleSlot = document.getElementById("app-angle-slot");
    const moved = [];
    const alternateListeners = [];
    let active = false;
    let updateChecker = null;
    let viewportFrame = 0;
    let currentPanel = "";
    let logoLoaded = false;
    let toolbarMarker = null;
    const modalSupported = typeof dialog.showModal === "function";

    function restoreToolbar() {
      if (toolbarMarker) {
        toolbarMarker.replaceWith(calculatorToolbar);
        toolbarMarker = null;
      }
    }

    function placeToolbar() {
      const shortLandscape = typeof window.matchMedia === "function" && window.matchMedia("(min-width: 30rem) and (max-height: 32rem)").matches;
      if (shortLandscape && calculatorToolbar && angleSlot) {
        if (!toolbarMarker) {
          toolbarMarker = document.createComment("InfiniCalc portrait toolbar position");
          calculatorToolbar.before(toolbarMarker);
        }
        angleSlot.append(calculatorToolbar);
      } else restoreToolbar();
    }

    function move(node, destination) {
      if (!node || !destination) return;
      const marker = document.createComment("InfiniCalc website position");
      node.before(marker);
      destination.append(node);
      moved.push({ node, marker });
    }

    function updateViewport() {
      viewportFrame = 0;
      if (!active) return;
      placeToolbar();
      const viewport = window.visualViewport;
      // Pinch zoom magnifies the current layout; it must not shrink its height.
      if (viewport && Math.abs(viewport.scale - 1) > 0.05) return;
      const height = viewport ? viewport.height : window.innerHeight;
      document.documentElement.style.setProperty("--app-viewport-height", Math.round(height) + "px");
    }

    function queueViewport() {
      if (active && !viewportFrame) viewportFrame = window.requestAnimationFrame(updateViewport);
    }

    function refreshUpdateIndicator() {
      if (!active) return;
      const visible = Boolean((notice && !notice.hidden) || (review && !review.hidden));
      shortcut.hidden = !visible;
      const text = visible && noticeMessage ? noticeMessage.textContent : "";
      if (announcement.textContent !== text) announcement.textContent = text;
    }

    function showPanel(name = "") {
      currentPanel = name;
      home.hidden = Boolean(name);
      panels.forEach(panel => { panel.hidden = panel.id !== "app-panel-" + name; });
      backButton.hidden = !name;
      title.textContent = name
        ? actions.find(action => action.dataset.appPanel === name)?.textContent || "Application menu"
        : "Application menu";
      dialog.scrollTop = 0;
    }

    function openMenu(name = "") {
      if (!active) return;
      showPanel(name);
      if (!dialog.open) {
        if (modalSupported) dialog.showModal();
        else {
          dialog.setAttribute("open", "");
          dialog.setAttribute("aria-modal", "true");
          document.querySelector("main").setAttribute("inert", "");
        }
      }
      closeButton.focus({ preventScroll: true });
    }

    function closeMenu(focusTarget = opener) {
      if (dialog.open) {
        if (modalSupported) dialog.close();
        else {
          dialog.removeAttribute("open");
          dialog.removeAttribute("aria-modal");
          document.querySelector("main").removeAttribute("inert");
        }
      }
      if (active && focusTarget) focusTarget.focus({ preventScroll: true });
    }

    async function checkUpdates() {
      openMenu("updates");
      if (review && !review.hidden) review.click();
      if (!updateChecker) {
        manualStatus.textContent = "Update checks require a supported browser and a secure connection.";
        return;
      }
      checkButton.disabled = true;
      manualStatus.textContent = "Checking for updates…";
      try {
        const result = await updateChecker();
        const messages = {
          starting: "Offline setup is still starting. Try again shortly.",
          offline: "You are offline. Connect to the internet to check for updates.",
          checking: "An update check is already running.",
          downloading: "An update is downloading. Keep the app online; it will be offered when ready.",
          available: "An update is ready. Choose Update Now or Later below.",
          checked: "Check completed. No update is ready to install.",
          failed: "Could not check for updates. Your cached calculator remains available."
        };
        manualStatus.textContent = messages[result] || messages.failed;
      } catch (error) {
        manualStatus.textContent = "Could not check for updates. Your current calculator remains available.";
      } finally {
        checkButton.disabled = false;
        refreshUpdateIndicator();
      }
    }

    opener.addEventListener("click", () => openMenu());
    closeButton.addEventListener("click", () => closeMenu());
    backButton.addEventListener("click", () => {
      const previous = currentPanel;
      showPanel();
      actions.find(action => action.dataset.appPanel === previous)?.focus();
    });
    actions.forEach(action => action.addEventListener("click", () => {
      if (action === checkButton) checkUpdates();
      else { showPanel(action.dataset.appPanel); backButton.focus(); }
    }));
    shortcut.addEventListener("click", () => {
      openMenu("updates");
      if (review && !review.hidden) review.click();
    });
    if (review) review.addEventListener("click", () => { if (active) openMenu("updates"); });
    document.getElementById("app-update-later")?.addEventListener("click", () => { if (active) closeMenu(); });
    dialog.addEventListener("cancel", event => { event.preventDefault(); closeMenu(); });
    dialog.addEventListener("keydown", event => {
      event.stopPropagation();
      if (!modalSupported && event.key === "Escape") { event.preventDefault(); closeMenu(); }
      if (!modalSupported && event.key === "Tab") {
        const focusable = [...dialog.querySelectorAll("button, select, [href]")].filter(node => !node.disabled && node.getClientRects().length);
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    header.addEventListener("keydown", event => event.stopPropagation());
    if (typeof MutationObserver === "function") {
      const observer = new MutationObserver(refreshUpdateIndicator);
      if (notice) observer.observe(notice, { attributes: true, childList: true, characterData: true, subtree: true });
      if (review) observer.observe(review, { attributes: true, attributeFilter: ["hidden"] });
    }
    window.addEventListener("resize", queueViewport);
    window.addEventListener("pageshow", queueViewport);
    window.visualViewport?.addEventListener("resize", queueViewport);

    return {
      setUpdateChecker(checker) { updateChecker = checker; },
      setMode(standalone) {
        if (active === standalone) return;
        active = standalone;
        header.hidden = !active;
        if (active) {
          if (!logoLoaded) {
            const logo = document.createElement("img");
            logo.src = "assets/icons/icon-192.png";
            logo.alt = "";
            logo.width = 28; logo.height = 28;
            document.getElementById("app-brand-mark").append(logo);
            logoLoaded = true;
          }
          move(notes, document.getElementById("app-panel-instructions"));
          move(notes.querySelector(".app-version"), document.getElementById("app-about-version"));
          move(document.getElementById("pwa-update-test-label"), document.getElementById("app-about-marker"));
          move(notice, document.getElementById("app-update-controls"));
          if (help) help.textContent = "Type directly or use the on-screen keys. Choose a mode with MENU; find alternate key actions in the application menu under More functions.";
          document.querySelectorAll("#calculator .alternate-select").forEach(select => {
            const primary = select.parentElement.querySelector("button");
            const label = document.createElement("label");
            label.className = "app-function-choice";
            const name = document.createElement("span");
            name.textContent = primary ? primary.getAttribute("aria-label") || primary.textContent : "Alternate function";
            label.append(name);
            more.append(label);
            move(select, label);
            const choose = () => closeMenu(primary || opener);
            select.addEventListener("change", choose);
            alternateListeners.push({ select, choose });
          });
          updateViewport();
          refreshUpdateIndicator();
        } else {
          closeMenu(null);
          restoreToolbar();
          alternateListeners.forEach(({ select, choose }) => select.removeEventListener("change", choose));
          alternateListeners.length = 0;
          for (let index = moved.length - 1; index >= 0; index--) {
            const { node, marker } = moved[index];
            marker.replaceWith(node);
          }
          moved.length = 0;
          more.replaceChildren();
          if (help) help.textContent = originalHelp;
          document.documentElement.style.removeProperty("--app-viewport-height");
        }
      }
    };
  }

  // Standalone CSS is selected by its HTML media query. JavaScript handles the
  // iOS fallback and enables edge-to-edge layout only in an application window.
  function setupStandaloneUI(updateInstallMode, appUI) {
    if (typeof window.matchMedia !== "function") {
      updateInstallMode(navigator.standalone === true);
      appUI.setMode(navigator.standalone === true);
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
      appUI.setMode(standalone);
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
  const appUI = setupStandaloneAppUI();
  setupStandaloneUI(setupInstallUI(), appUI);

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

  async function checkForUpdates(force = false) {
    if (!registration) return "starting";
    if (navigator.onLine === false) return "offline";
    if (checking) return "checking";
    if (!force && Date.now() - lastCheck < checkInterval) return "throttled";
    checking = true;
    lastCheck = Date.now();
    let failed = false;
    try {
      await registration.update();
    } catch (error) {
      failed = true;
      lastCheck = 0;
      console.info("InfiniCalc is keeping its working offline version; the update check could not reach the server.");
    } finally {
      checking = false;
      await inspectWaitingWorker();
    }
    if (failed) return "failed";
    if (registration.waiting && waitingRelease) return "available";
    if (registration.installing) return "downloading";
    return "checked";
  }
  // Manual app-menu checks bypass the foreground interval, never activation.
  appUI.setUpdateChecker(() => checkForUpdates(true));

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
