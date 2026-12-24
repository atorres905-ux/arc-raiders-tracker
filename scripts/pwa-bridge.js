/* ARC Raiders Tracker — iOS/iPadOS PWA Bridge
   Handles localStorage settings, #setup=<base64url> transfer, Keep Screen Awake (Wake Lock),
   Smart Background Pause, Pull-to-Refresh, Settings Sheet, Bottom Tab Bar, and Service Worker. */
(function () {
  "use strict";

  var LS_SETTINGS = "arcPwaSettings";
  var LS_REGION = "arcMapRegion";
  var LS_CLOCK = "arcMapClock";
  var DEFAULTS = {
    appKey: "",
    userKey: "",
    syncMode: "custom",
    customInterval: 60,
    region: "north-america",
    timeFormat: "12h",
    wakeLock: false
  };

  var pendingSetupToast = false;
  var wakeSentinel = null;
  var toastTimer = null;
  var lastFgSync = 0;

  function loadSettings() {
    var out = Object.assign({}, DEFAULTS);
    try {
      var raw = localStorage.getItem(LS_SETTINGS);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") Object.assign(out, parsed);
      }
      var r = localStorage.getItem(LS_REGION);
      if (r) out.region = r;
      var c = localStorage.getItem(LS_CLOCK);
      if (c === "12h" || c === "24h") out.timeFormat = c;
    } catch (e) {}
    out.appKey = sanitizeKey(out.appKey);
    out.userKey = sanitizeKey(out.userKey);
    out.syncMode = out.syncMode === "overlay" || out.syncMode === "link" ? out.syncMode : "custom";
    out.customInterval = Number(out.customInterval) || 60;
    out.timeFormat = out.timeFormat === "24h" ? "24h" : "12h";
    out.wakeLock = !!out.wakeLock;
    return out;
  }


  // v1.0.2: key sanitising. Strips whitespace/newlines (incl. zero-width chars), surrounding quotes,
  // and an accidental "Bearer " prefix, so pasted keys are stored exactly as ARC Tracker expects.
  function sanitizeKey(v) {
    var s = String(v == null ? "" : v);
    s = s.replace(/[\u200B-\u200D\uFEFF]/g, "");
    s = s.replace(/\s+/g, "");
    for (var i = 0; i < 3; i++) {
      s = s.replace(/^["'`\u201C\u201D\u2018\u2019]+|["'`\u201C\u201D\u2018\u2019]+$/g, "");
      s = s.replace(/^Bearer/i, "");
    }
    s = s.replace(/^["'`\u201C\u201D\u2018\u2019]+|["'`\u201C\u201D\u2018\u2019]+$/g, "");
    return s;
  }

  function saveSettings(s) {
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify(s));
      if (s.region) localStorage.setItem(LS_REGION, s.region);
      if (s.timeFormat) localStorage.setItem(LS_CLOCK, s.timeFormat);
    } catch (e) {}
  }

  // Base64URL helpers (UTF-8 safe)
  function b64uEncode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function b64uDecode(b64u) {
    var b64 = b64u.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // Import #setup=<base64url> BEFORE widget.js boots so first render/sync uses imported keys
  function importSetupHash() {
    try {
      var hash = location.hash || "";
      var m = hash.match(/^#setup=([A-Za-z0-9_-]+)$/);
      if (!m) return false;
      var payload = JSON.parse(b64uDecode(m[1]));
      if (!payload || typeof payload !== "object") return false;
      var cur = loadSettings();
      if (typeof payload.appKey === "string") cur.appKey = sanitizeKey(payload.appKey);
      if (typeof payload.userKey === "string") cur.userKey = sanitizeKey(payload.userKey);
      if (payload.syncMode === "overlay" || payload.syncMode === "link" || payload.syncMode === "custom") cur.syncMode = payload.syncMode;
      if (payload.customInterval) cur.customInterval = Number(payload.customInterval) || 60;
      if (typeof payload.region === "string" && payload.region) cur.region = payload.region;
      if (payload.timeFormat === "12h" || payload.timeFormat === "24h") cur.timeFormat = payload.timeFormat;
      if (typeof payload.wakeLock === "boolean") cur.wakeLock = payload.wakeLock;
      saveSettings(cur);
      // Immediately strip hash from URL so keys never linger in browser history/address bar
      if (history && history.replaceState) {
        history.replaceState(null, "", location.pathname + location.search);
      } else {
        location.hash = "";
      }
      pendingSetupToast = true;
      return true;
    } catch (e) {
      return false;
    }
  }

  function applyGlobals(s) {
    window.arcAppKey = s.appKey || "";
    window.arcUserKey = s.userKey || "";
    window.syncMode = s.syncMode || "custom";
    window.syncInterval = String(s.customInterval || 60);
    window.dataSourceMode = "auto";
  }

  importSetupHash();
  var cfg = loadSettings();
  applyGlobals(cfg);

  function showToast(msg, ms) {
    var el = document.getElementById("pwaToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, ms || 3200);
  }

  // ---------- Keep Screen Awake (Wake Lock API) ----------
  function updateWakeSub(text) {
    var el = document.getElementById("wakeLockSub");
    if (el) el.textContent = text;
  }

  function releaseWakeLock() {
    if (wakeSentinel) {
      try { wakeSentinel.release(); } catch (e) {}
      wakeSentinel = null;
    }
  }

  function requestWakeLock() {
    if (!cfg.wakeLock) {
      releaseWakeLock();
      updateWakeSub("Prevents auto-lock while open during raids");
      return Promise.resolve(false);
    }
    if (!("wakeLock" in navigator) || !navigator.wakeLock || typeof navigator.wakeLock.request !== "function") {
      updateWakeSub("Not supported in this browser (requires iOS 16.4+ / Safari)");
      return Promise.resolve(false);
    }
    if (document.hidden) return Promise.resolve(false);
    return navigator.wakeLock.request("screen").then(function (sentinel) {
      wakeSentinel = sentinel;
      updateWakeSub("Active — screen will stay awake while open");
      sentinel.addEventListener("release", function () {
        if (wakeSentinel === sentinel) wakeSentinel = null;
        if (!cfg.wakeLock) updateWakeSub("Prevents auto-lock while open during raids");
      });
      return true;
    }).catch(function () {
      updateWakeSub("Enabled — will activate when screen is focused");
      return false;
    });
  }

  // ---------- Smart Background Pause + Foreground Resume ----------
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      releaseWakeLock();
    } else {
      if (cfg.wakeLock) requestWakeLock();
      var now = Date.now();
      if (now - lastFgSync > 2000) {
        lastFgSync = now;
        if (window.__arcMapTab && typeof window.__arcMapTab.render === "function") {
          window.__arcMapTab.render();
        }
      }
    }
  });

  // ---------- Setup Link Builder ----------
  function buildSetupLink() {
    var s = loadSettings();
    var payload = {
      appKey: s.appKey,
      userKey: s.userKey,
      syncMode: s.syncMode,
      customInterval: s.customInterval,
      region: s.region,
      timeFormat: s.timeFormat,
      wakeLock: s.wakeLock
    };
    var base = location.origin + location.pathname;
    return base + "#setup=" + b64uEncode(JSON.stringify(payload));
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  // ---------- Onboarding Banner & Bottom Tab Bar Sync ----------
  function hasKeys() {
    return !!(cfg.appKey && cfg.userKey);
  }

  function updateOnboarding() {
    var ob = document.getElementById("pwaOnboard");
    if (!ob) return;
    var view = document.body.getAttribute("data-view") || "all";
    var hide = hasKeys() || view === "map";
    ob.classList.toggle("hidden", hide);
  }

  function syncBottomBar() {
    var bar = document.getElementById("mbBar");
    if (!bar) return;
    var view = document.body.getAttribute("data-view") || "all";
    var norm = view === "loadout" ? "all" : view;
    var btns = bar.querySelectorAll(".mbt");
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("on", btns[i].getAttribute("data-mtab") === norm);
    }
    updateOnboarding();
  }


  // ---------- v1.0.2: key warnings ----------
  function keysLookSwapped(a, u) {
    a = sanitizeKey(a).toLowerCase(); u = sanitizeKey(u).toLowerCase();
    return a.indexOf("arc_u1_") === 0 || u.indexOf("arc_k1_") === 0;
  }
  function pillIsAuthError() {
    var p = document.getElementById("syncPill");
    return !!(p && /AUTH ERROR/i.test(p.textContent || ""));
  }
  function updateKeyWarnings() {
    var ak = document.getElementById("setAppKey");
    var uk = document.getElementById("setUserKey");
    var warn = document.getElementById("setSwapWarn");
    var hint = document.getElementById("setAuthHint");
    var swapped = keysLookSwapped(ak ? ak.value : cfg.appKey, uk ? uk.value : cfg.userKey);
    if (warn) warn.classList.toggle("hidden", !swapped);
    if (hint) hint.classList.toggle("hidden", !pillIsAuthError());
  }
  function wireKeyWarnings() {
    ["setAppKey", "setUserKey"].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", updateKeyWarnings);
      el.addEventListener("blur", function () {
        var clean = sanitizeKey(el.value);
        if (clean !== el.value) el.value = clean;
        updateKeyWarnings();
      });
      el.addEventListener("paste", function () {
        setTimeout(function () {
          var clean = sanitizeKey(el.value);
          if (clean !== el.value) el.value = clean;
          updateKeyWarnings();
        }, 0);
      });
    });
    var swap = document.getElementById("setSwapKeys");
    if (swap) swap.addEventListener("click", function () {
      var ak = document.getElementById("setAppKey");
      var uk = document.getElementById("setUserKey");
      if (!ak || !uk) return;
      var t = ak.value; ak.value = uk.value; uk.value = t;
      updateKeyWarnings();
      showToast("Keys swapped");
    });
    var pill = document.getElementById("syncPill");
    if (pill && window.MutationObserver) {
      new MutationObserver(updateKeyWarnings).observe(pill, { childList: true, characterData: true, subtree: true, attributes: true });
    }
  }

  // ---------- Settings Sheet ----------
  function populateSettingsForm() {
    cfg = loadSettings();
    var ak = document.getElementById("setAppKey");
    var uk = document.getElementById("setUserKey");
    var lb = document.getElementById("setLinkedBadge");
    if (ak) ak.value = cfg.appKey;
    if (uk) uk.value = cfg.userKey;
    if (lb) lb.classList.toggle("hidden", !(cfg.appKey && cfg.userKey));
    updateKeyWarnings();

    var sbs = document.querySelectorAll("#setSyncMode button");
    for (var i = 0; i < sbs.length; i++) {
      sbs[i].classList.toggle("on", sbs[i].getAttribute("data-smode") === cfg.syncMode);
    }
    var ivWrap = document.getElementById("setCustomIvs");
    if (ivWrap) {
      ivWrap.classList.toggle("dim", cfg.syncMode !== "custom");
      var ivs = ivWrap.querySelectorAll("button");
      for (var j = 0; j < ivs.length; j++) {
        ivs[j].classList.toggle("on", Number(ivs[j].getAttribute("data-iv")) === cfg.customInterval);
      }
    }
    var reg = document.getElementById("setRegion");
    if (reg) reg.value = cfg.region || "north-america";
    var clks = document.querySelectorAll("#setClock button");
    for (var k = 0; k < clks.length; k++) {
      clks[k].classList.toggle("on", clks[k].getAttribute("data-clk") === cfg.timeFormat);
    }
    var wl = document.getElementById("setWakeLock");
    if (wl) wl.checked = !!cfg.wakeLock;
    if (!("wakeLock" in navigator)) {
      updateWakeSub("Not supported in this browser (requires iOS 16.4+ / Safari)");
    } else if (cfg.wakeLock && wakeSentinel) {
      updateWakeSub("Active — screen will stay awake while open");
    } else {
      updateWakeSub("Prevents auto-lock while open during raids");
    }

    // Standalone Home Screen status
    var standalone = (window.navigator && window.navigator.standalone === true) ||
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    var it = document.getElementById("setInstallTitle");
    var id = document.getElementById("setInstallDesc");
    if (it && id) {
      if (standalone) {
        it.textContent = "✓ Installed as Home Screen App";
        id.textContent = "Running full-screen. To install on another device: open in Safari → Share → Add to Home Screen.";
      } else {
        it.textContent = "Add to Home Screen";
        id.textContent = "In Safari on iPhone or iPad, tap Share → Add to Home Screen for full-screen app mode.";
      }
    }
  }

  function openSettings() {
    populateSettingsForm();
    var m = document.getElementById("settingsModal");
    if (!m) return;
    m.classList.remove("hidden");
    requestAnimationFrame(function () { m.classList.add("open"); });
  }

  function closeSettings() {
    var m = document.getElementById("settingsModal");
    if (!m) return;
    m.classList.remove("open");
    setTimeout(function () { if (!m.classList.contains("open")) m.classList.add("hidden"); }, 220);
  }

  function commitSettings(triggerSync) {
    var ak = document.getElementById("setAppKey");
    var uk = document.getElementById("setUserKey");
    var reg = document.getElementById("setRegion");
    var wl = document.getElementById("setWakeLock");
    var activeMode = document.querySelector("#setSyncMode button.on");
    var activeIv = document.querySelector("#setCustomIvs button.on");
    var activeClk = document.querySelector("#setClock button.on");

    cfg = {
      appKey: ak ? sanitizeKey(ak.value) : cfg.appKey,
      userKey: uk ? sanitizeKey(uk.value) : cfg.userKey,
      syncMode: activeMode ? activeMode.getAttribute("data-smode") : cfg.syncMode,
      customInterval: activeIv ? Number(activeIv.getAttribute("data-iv")) || 60 : cfg.customInterval,
      region: reg ? reg.value : cfg.region,
      timeFormat: activeClk ? activeClk.getAttribute("data-clk") : cfg.timeFormat,
      wakeLock: wl ? !!wl.checked : cfg.wakeLock
    };
    saveSettings(cfg);
    if (ak) ak.value = cfg.appKey;
    if (uk) uk.value = cfg.userKey;
    applyGlobals(cfg);
    requestWakeLock();
    updateKeyWarnings();

    if (window.__arcMapTab) {
      if (typeof window.__arcMapTab.setRegion === "function") window.__arcMapTab.setRegion(cfg.region);
      if (typeof window.__arcMapTab.setClock === "function") window.__arcMapTab.setClock(cfg.timeFormat);
    }
    if (window.icueEvents && typeof window.icueEvents.onDataUpdated === "function") {
      window.icueEvents.onDataUpdated();
    }
    if (triggerSync && hasKeys() && window.ARCWidget && typeof window.ARCWidget.syncNow === "function") {
      window.ARCWidget.syncNow();
    }
    updateOnboarding();
  }

  function clearKeys() {
    cfg.appKey = "";
    cfg.userKey = "";
    saveSettings(cfg);
    applyGlobals(cfg);
    populateSettingsForm();
    if (window.icueEvents && typeof window.icueEvents.onDataUpdated === "function") {
      window.icueEvents.onDataUpdated();
    }
    updateOnboarding();
    showToast("API keys cleared from this device");
  }

  // ---------- Pull-to-Refresh ----------
  function initPullToRefresh() {
    var ptr = document.getElementById("ptrBar");
    var ptrTxt = document.getElementById("ptrTxt");
    var main = document.getElementById("mainScroll");
    if (!ptr || !main) return;

    var startY = 0, pulling = false, dist = 0;

    function scrollTopNow() {
      return Math.max(window.scrollY || 0, document.documentElement.scrollTop || 0, main.scrollTop || 0);
    }
    function modalOpen() {
      var sm = document.getElementById("settingsModal");
      if (sm && !sm.classList.contains("hidden")) return true;
      var dm = document.getElementById("detailModal");
      if (dm && !dm.classList.contains("hidden")) return true;
      var pm = document.getElementById("pickModal");
      if (pm && !pm.classList.contains("hidden")) return true;
      // v1.0.3: never pull-to-refresh while Raid Intel / Item Detail is open
      if (document.querySelector(".dhost")) return true;
      return false;
    }
    function inSheet(t) {
      return !!(t && t.closest && t.closest(".dhost, .ri-docked, .set-backdrop, .sheet, .pick"));
    }

    document.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1 || modalOpen() || inSheet(e.target)) return;
      if (scrollTopNow() > 2) return;
      startY = e.touches[0].clientY;
      pulling = true;
      dist = 0;
    }, { passive: true });

    document.addEventListener("touchmove", function (e) {
      if (!pulling) return;
      var dy = e.touches[0].clientY - startY;
      if (dy <= 0 || scrollTopNow() > 2) {
        pulling = false;
        ptr.style.transform = "";
        ptr.classList.remove("ready", "active");
        return;
      }
      dist = Math.min(84, dy * 0.52);
      if (dist > 10) {
        ptr.classList.add("active");
        ptr.style.transform = "translateY(" + Math.round(dist - 48) + "px)";
        var ready = dist >= 56;
        ptr.classList.toggle("ready", ready);
        if (ptrTxt) ptrTxt.textContent = ready ? "Release to sync" : "Pull to sync";
      }
    }, { passive: true });

    function endPull() {
      if (!pulling) return;
      pulling = false;
      var fire = dist >= 56;
      dist = 0;
      if (fire) {
        ptr.classList.add("syncing");
        ptr.style.transform = "translateY(8px)";
        if (ptrTxt) ptrTxt.textContent = hasKeys() ? "Syncing ARC Tracker…" : "Refreshing…";
        if (hasKeys() && window.ARCWidget && typeof window.ARCWidget.syncNow === "function") {
          window.ARCWidget.syncNow();
        }
        if (window.__arcMapTab && typeof window.__arcMapTab.render === "function") {
          window.__arcMapTab.render();
        }
        if (!hasKeys()) {
          showToast("Map refreshed · Add API keys in Settings for live sync");
        }
        setTimeout(function () {
          ptr.classList.remove("active", "ready", "syncing");
          ptr.style.transform = "";
        }, 900);
      } else {
        ptr.classList.remove("active", "ready");
        ptr.style.transform = "";
      }
    }

    document.addEventListener("touchend", endPull, { passive: true });
    document.addEventListener("touchcancel", endPull, { passive: true });
  }

  // ---------- Swipe-down to dismiss Settings Sheet ----------
  function initSheetSwipe() {
    var sheet = document.getElementById("settingsSheet");
    var grab = document.getElementById("settingsGrab");
    if (!sheet || !grab) return;
    var y0 = 0, dy = 0, drag = false;
    grab.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) return;
      y0 = e.touches[0].clientY; dy = 0; drag = true;
      sheet.style.transition = "none";
    }, { passive: true });
    grab.addEventListener("touchmove", function (e) {
      if (!drag) return;
      dy = Math.max(0, e.touches[0].clientY - y0);
      sheet.style.transform = "translateY(" + dy + "px)";
    }, { passive: true });
    grab.addEventListener("touchend", function () {
      if (!drag) return;
      drag = false;
      sheet.style.transition = "";
      sheet.style.transform = "";
      if (dy > 70) { commitSettings(false); closeSettings(); }
    }, { passive: true });
  }


  // ---------- v1.0.3: Swipe-down to dismiss Raid Intel / Item Detail sheets ----------
  // Starts only from the sheet header, or from the content when it is scrolled to the top.
  // Never calls preventDefault, so inner scrolling is never blocked.
  function initDetailSwipe() {
    var card = null, y0 = 0, x0 = 0, dy = 0, active = false, fromHead = false;
    document.addEventListener("touchstart", function (e) {
      active = false;
      if (e.touches.length !== 1) return;
      var t = e.target;
      var host = t.closest && t.closest(".dhost");
      if (!host) return;
      card = host.querySelector(".dcard");
      if (!card) return;
      fromHead = !!(t.closest(".rihead, .dhead"));
      if (!fromHead && card.scrollTop > 0) return;
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; active = true;
    }, { passive: true });
    document.addEventListener("touchmove", function (e) {
      if (!active || !card) return;
      var d = e.touches[0].clientY - y0;
      var dx = e.touches[0].clientX - x0;
      if (!fromHead && (card.scrollTop > 0 || d < 0)) { active = false; card.style.removeProperty("transform"); card.classList.remove("pwa-dragging"); return; }
      if (Math.abs(dx) > Math.abs(d) && dy === 0) { active = false; return; }
      dy = Math.max(0, d);
      if (dy > 4) {
        card.classList.add("pwa-dragging");
        card.style.setProperty("transform", "translateY(" + Math.round(dy) + "px)", "important");
      }
    }, { passive: true });
    function end() {
      if (!active || !card) { active = false; return; }
      active = false;
      var c = card;
      c.classList.remove("pwa-dragging");
      c.style.removeProperty("transform");
      if (dy > 80) {
        var closeBtn = c.querySelector("[data-riclose], .dclose, [data-close]");
        if (closeBtn) closeBtn.click();
      }
      dy = 0;
    }
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", end, { passive: true });
  }

  // ---------- DOM Wire-up ----------

  // ==================== v1.1.1: landscape phone Overview, layout option C ====================
  // On landscape phones the Overview sections under the top row (Equipped Loadout | Backpack) are
  // grouped into two independent columns: left = Safe Pocket, Raid Status, Tracked Resources;
  // right = Quest Loot, Up Next. Each moved section gets a comment marker left in its original place,
  // so outside the landscape Overview (portrait, iPad, other tabs) every section is put back exactly
  // where it was. Runs again after every re-render / resize / rotation / tab change.
  var ovCMq = window.matchMedia ? window.matchMedia("(orientation: landscape) and (max-height: 560px)") : null;
  var ovCMarks = {};
  var ovCBusy = false;
  function ovCMark(key, el) {
    if (ovCMarks[key] && ovCMarks[key].parentNode) return;
    var m = document.createComment("ovc-" + key);
    el.parentNode.insertBefore(m, el);
    ovCMarks[key] = m;
  }
  function ovCRestore(key, el) {
    var m = ovCMarks[key];
    if (!el || !m || !m.parentNode) return;
    if (m.nextSibling !== el) m.parentNode.insertBefore(el, m.nextSibling);
  }
  function ovCCol(main, name) {
    var c = main.querySelector(":scope > .ovcol-" + name);
    if (!c) { c = document.createElement("div"); c.className = "ovcol ovcol-" + name; main.appendChild(c); }
    return c;
  }
  function ovCOrder(col, list) {
    // keep the sections in this order inside the column (Raid Status is created lazily, after the others)
    list = list.filter(Boolean);
    // in order (other nodes in the column, e.g. #o7wrap, are ignored); only move when needed, otherwise
    // every move would retrigger the observer and loop
    var kids = Array.prototype.slice.call(col.children), idx = -1, ok = true;
    list.forEach(function (e) { var i = kids.indexOf(e); if (i <= idx) ok = false; idx = i; });
    if (!ok) list.forEach(function (e) { col.appendChild(e); });
  }
  function overviewColumnsC() {
    if (ovCBusy || !document.body.classList.contains("pwa-app")) return;
    var main = document.querySelector(".main");
    var equip = document.getElementById("pEquip"), bag = document.getElementById("pBag");
    var safe = document.getElementById("pSafe"), wish = document.getElementById("pWish"), check = document.getElementById("pCheck");
    var status = document.getElementById("o7status"), up = document.getElementById("o7up");
    if (!main || !safe || !wish || !check || !equip || !bag) return;
    var on = !!(ovCMq && ovCMq.matches) && document.body.getAttribute("data-view") === "all";
    ovCBusy = true;
    try {
      if (on) {
        ovCMark("equip", equip); ovCMark("bag", bag);
        ovCMark("safe", safe); ovCMark("wish", wish); ovCMark("check", check);
        if (status) ovCMark("status", status);
        if (up) ovCMark("up", up);
        var L = ovCCol(main, "left"), R = ovCCol(main, "right");
        // the widget puts #o7wrap next to Safe Pocket; if that happened while Safe Pocket was grouped,
        // #o7wrap ended up inside a column. In landscape it belongs directly in .main.
        var wrap0 = document.getElementById("o7wrap");
        if (wrap0 && wrap0.parentElement && wrap0.parentElement.classList.contains("ovcol")) main.appendChild(wrap0);
          // v1.1.2: Equipped Loadout and Backpack go at the top of the left / right column, so each column is an
        // independent stack. Otherwise both columns start below row 1, whose height is the taller of the two
        // top panels, and a taller Backpack leaves a gap under Equipped Loadout.
        ovCOrder(L, [equip, safe, status, check]);
        ovCOrder(R, [bag, wish, up]);
      } else {
        ovCRestore("equip", equip); ovCRestore("bag", bag);
        ovCRestore("safe", safe); ovCRestore("wish", wish); ovCRestore("check", check);
        ovCRestore("status", status); ovCRestore("up", up);
        // In landscape the widget moves #o7wrap into .main; if it rotated back while the sections were
        // grouped, it may have put #o7wrap next to Safe Pocket inside a column. Put it back where the
        // widget keeps it in this orientation.
        var wrap = document.getElementById("o7wrap");
        var phonePortrait = window.innerWidth < 768 && window.innerHeight >= window.innerWidth;
        if (wrap && wrap.parentElement && (wrap.parentElement.classList.contains("ovcol") || (phonePortrait && wrap.parentElement === main))) {
          if (window.innerWidth >= 768 && window.innerHeight > window.innerWidth) document.getElementById("sideFull").insertAdjacentElement("beforebegin", wrap);
          else safe.insertAdjacentElement("afterend", wrap);
        }
        main.querySelectorAll(":scope > .ovcol").forEach(function (c) { if (!c.children.length) c.remove(); });
      }
    } finally { ovCBusy = false; }
  }
  // ==================== v1.1.2: Backpack columns after rotation ====================
  // widget.js picks the Backpack column count from the grid's current size, and the grid's height is its own
  // content height, which depends on the column count it already has. So the choice depends on where the layout
  // came from: loaded directly in landscape the Backpack ends up with more, shorter rows' worth of columns... see
  // below. Rotating from portrait keeps the portrait column count (or moves one step), leaving the Backpack much
  // taller than Equipped Loadout; row 1 of the landscape grid is as tall as the taller of the two, so Safe Pocket
  // and Quest Loot start far below Equipped Loadout (the gap). A sync re-renders and fixes part of it.
  // Fix: on the landscape phone Overview, re-run the widget's own column choice starting from a short grid
  // (many columns), which lands on the same stable result as a fresh landscape load, then render once more so it
  // settles. Done synchronously, before the frame is painted, so there is no flicker.
  var ovBagRotated = false;
  window.addEventListener("resize", function () { ovBagRotated = true; });
  window.addEventListener("orientationchange", function () { ovBagRotated = true; });
  var ovBagBusy = false, ovBagSelf = false, ovBagWasLand = false;
  function ovCBagReflow() {
    if (ovBagBusy || !document.body.classList.contains("pwa-app")) return;
    var g = document.getElementById("bagGrid");
    if (!(ovCMq && ovCMq.matches)) {
      // back in portrait: the rotation re-render starts from the landscape column count and can land on a
      // different portrait count (e.g. 2 instead of 3). One more plain re-render settles it on the portrait result.
      if (!g || !ovBagWasLand || document.body.getAttribute("data-view") !== "all") { ovBagWasLand = 0; return; }
      // keep settling for a short window: the rotation can deliver more than one resize, and a later one can
      // land on the wrong count again
      if (Date.now() - ovBagWasLand > 1500) { ovBagWasLand = 0; return; }
      ovBagBusy = true; ovBagSelf = true;
      try { window.dispatchEvent(new Event("resize")); } finally { ovBagBusy = false; setTimeout(function () { ovBagSelf = false; }, 0); }
      return;
    }
    if (document.body.getAttribute("data-view") !== "all") return;
    if (!g || !g.children.length || !g.style.gridTemplateColumns) return;
    ovBagWasLand = Date.now();
    ovBagBusy = true;
    ovBagSelf = true;
    try {
      // plain re-render at the settled landscape size: same result a sync gives
      window.dispatchEvent(new Event("resize"));
    } finally { ovBagBusy = false; setTimeout(function () { ovBagSelf = false; }, 0); }
  }
  function ovCBagSoon() {
    if (ovBagSelf) return; // resize events fired by the reflow itself
    if (!ovBagRotated) return; // only after the viewport changed size / orientation since load
    ovCBagReflow();
    if (window.requestAnimationFrame) requestAnimationFrame(function () { requestAnimationFrame(ovCBagReflow); });
    setTimeout(ovCBagReflow, 120);
    setTimeout(ovCBagReflow, 400);
  }
  function initOverviewColumnsC() {
    overviewColumnsC();
    if (ovCMq) {
      if (ovCMq.addEventListener) ovCMq.addEventListener("change", overviewColumnsC); else if (ovCMq.addListener) ovCMq.addListener(overviewColumnsC);
    }
    window.addEventListener("resize", function () { setTimeout(overviewColumnsC, 0); setTimeout(ovCBagSoon, 0); });
    window.addEventListener("orientationchange", function () { setTimeout(overviewColumnsC, 0); setTimeout(ovCBagSoon, 0); });
    if (ovCMq) {
      if (ovCMq.addEventListener) ovCMq.addEventListener("change", ovCBagSoon); else if (ovCMq.addListener) ovCMq.addListener(ovCBagSoon);
    }
    if (window.visualViewport) window.visualViewport.addEventListener("resize", function () { setTimeout(ovCBagSoon, 0); });
    if (window.MutationObserver) {
      new MutationObserver(function () { ovCBagSoon(); }).observe(document.body, { attributes: true, attributeFilter: ["data-view"] });
    }
    if (window.MutationObserver) {
      new MutationObserver(function () { overviewColumnsC(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-view"] });
    }
  }

  function init() {
    wireKeyWarnings();
    var sBtn = document.getElementById("settingsBtn");
    if (sBtn) sBtn.addEventListener("click", openSettings);

    var obBtn = document.getElementById("onboardOpenSettings");
    if (obBtn) obBtn.addEventListener("click", openSettings);

    var doneBtn = document.getElementById("settingsDone");
    if (doneBtn) doneBtn.addEventListener("click", function () { commitSettings(false); closeSettings(); });

    var modal = document.getElementById("settingsModal");
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target === modal) { commitSettings(false); closeSettings(); }
      });
    }

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        var m = document.getElementById("settingsModal");
        if (m && !m.classList.contains("hidden")) { commitSettings(false); closeSettings(); }
      }
    });

    // Global [data-opensettings] delegate + tapping Sync pill when no keys set
    document.addEventListener("click", function (e) {
      var os = e.target.closest && e.target.closest("[data-opensettings]");
      if (os) { openSettings(); return; }
      var pill = e.target.closest && e.target.closest("#syncPill");
      if (pill && !hasKeys()) { openSettings(); return; }
    });

    // Reveal password buttons
    var reveals = document.querySelectorAll("[data-reveal]");
    for (var i = 0; i < reveals.length; i++) {
      reveals[i].addEventListener("click", function () {
        var inp = document.getElementById(this.getAttribute("data-reveal"));
        if (!inp) return;
        var show = inp.type === "password";
        inp.type = show ? "text" : "password";
        this.textContent = show ? "HIDE" : "SHOW";
      });
    }

    // Sync mode segmented buttons
    var smWrap = document.getElementById("setSyncMode");
    if (smWrap) {
      smWrap.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-smode]");
        if (!b) return;
        smWrap.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
        var ivWrap = document.getElementById("setCustomIvs");
        if (ivWrap) ivWrap.classList.toggle("dim", b.getAttribute("data-smode") !== "custom");
      });
    }

    // Custom interval buttons
    var ivWrap = document.getElementById("setCustomIvs");
    if (ivWrap) {
      ivWrap.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-iv]");
        if (!b) return;
        ivWrap.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
        if (smWrap) {
          smWrap.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-smode") === "custom"); });
          ivWrap.classList.remove("dim");
        }
      });
    }

    // Clock toggle
    var clkWrap = document.getElementById("setClock");
    if (clkWrap) {
      clkWrap.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-clk]");
        if (!b) return;
        clkWrap.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
      });
    }

    // Wake lock live toggle
    var wl = document.getElementById("setWakeLock");
    if (wl) {
      wl.addEventListener("change", function () {
        cfg.wakeLock = !!wl.checked;
        saveSettings(cfg);
        requestWakeLock();
      });
    }

    // Copy Setup Link
    var copyBtn = document.getElementById("btnCopySetup");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        commitSettings(false);
        var url = buildSetupLink();
        copyText(url).then(function (ok) {
          showToast(ok ? "Setup Link copied! Open it on your iPad or iPhone to transfer." : "Could not access clipboard — check browser permissions.", 4000);
        });
      });
    }

    // Save & Sync Now
    var saveBtn = document.getElementById("btnSaveSync");
    if (saveBtn) {
      saveBtn.addEventListener("click", function () {
        commitSettings(true);
        closeSettings();
        showToast(hasKeys() ? "Settings saved · Syncing ARC Tracker…" : "Settings saved");
      });
    }

    // Clear Keys
    var clrBtn = document.getElementById("btnClearKeys");
    if (clrBtn) clrBtn.addEventListener("click", clearKeys);

    // Bottom Tab Bar navigation
    var mbBar = document.getElementById("mbBar");
    if (mbBar) {
      mbBar.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-mtab]");
        if (!b) return;
        var tab = b.getAttribute("data-mtab");
        if (window.ARCWidget && typeof window.ARCWidget.setTab === "function") {
          window.ARCWidget.setTab(tab);
        }
        window.scrollTo({ top: 0, behavior: "instant" });
      });
    }

    new MutationObserver(syncBottomBar).observe(document.body, { attributes: true, attributeFilter: ["data-view"] });
    initOverviewColumnsC();
    syncBottomBar();
    initPullToRefresh();
    initSheetSwipe();
    initDetailSwipe();

    if (cfg.wakeLock) requestWakeLock();
    if (pendingSetupToast) {
      pendingSetupToast = false;
      setTimeout(function () {
        showToast(hasKeys() ? "Setup Link imported! Syncing ARC Tracker…" : "Preferences imported from Setup Link!", 4000);
      }, 250);
    }

    // Register Service Worker for offline PWA caching
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.__arcPwa = {
    openSettings: openSettings,
    closeSettings: closeSettings,
    buildSetupLink: buildSetupLink,
    clearKeys: clearKeys,
    getSettings: loadSettings,
    showToast: showToast,
    hasKeys: hasKeys
  };
})();
