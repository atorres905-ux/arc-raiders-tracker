/* ARC Raiders Inventory v1.2.7: WORKSHOP tab (hideout stations).
   Station definitions + per-level upgrade requirements: resources/hideout-catalog.js (ARC Tracker public /api/hideout).
   Current station levels: GET /api/v2/user/hideout, synced by widget.js (exposed via window.ARCWidget).
   have counts: live stash + inventory (ARCWidget.owned()). */
(function () {
  "use strict";
  var ORDER = ["weapon_bench", "equipment_bench", "med_station", "explosives_bench", "utility_bench", "refiner", "scrappy", "stash"];
  var ALIAS = { "weapon-bench": "weapon_bench", gunsmith: "weapon_bench", "equipment-bench": "equipment_bench", gear_bench: "equipment_bench",
    "med-station": "med_station", medical_lab: "med_station", "explosives-bench": "explosives_bench", "utility-bench": "utility_bench",
    "research-station": "research_station" };
  var sec = null, lastHtml = "";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function isWork() { return document.body.getAttribute("data-view") === "workshop"; }
  function W() { return window.ARCWidget; }
  function cat() { return (window.ARC_HIDEOUT_CATALOG && window.ARC_HIDEOUT_CATALOG.modules) || {}; }

  function levels() {
    var w = W(), live = w ? w.live() : null;
    var h = live && live.hideout;
    if (!h) return null;
    var out = {};
    Object.keys(h).forEach(function (k) { var id = ALIAS[k] || k; out[id] = Number(h[k]); });
    return out;
  }

  function stationImg(id, lvl) {
    if (id === "stash") return "";
    var l = Math.max(1, lvl || 1);
    var maxImg = { scrappy: 1, refiner: 5, research_station: 5, weapon_bench: 4, equipment_bench: 3, med_station: 3, explosives_bench: 3, utility_bench: 3 }[id] || 3;
    if (id === "scrappy") l = 1;
    l = Math.min(l, maxImg);
    return "resources/hideout/" + id + "_" + l + ".webp";
  }

  function ensureSection() {
    if (sec && sec.parentNode) return sec;
    var main = document.querySelector(".main");
    if (!main) return null;
    sec = document.createElement("section");
    sec.className = "maptab worktab"; sec.id = "pWork";
    main.appendChild(sec);
    sec.addEventListener("click", function (ev) {
      var m = ev.target.closest && ev.target.closest("[data-witem]");
      if (m && W()) { W().openItemDetail(m.getAttribute("data-witem"), { count: Number(m.getAttribute("data-whave")) || 0 }); ev.stopPropagation(); }
    });
    return sec;
  }

  function fmtNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  // v1.0.7: unified station cards (opt3)
  function card(id, lv, owned, known) {
    var m = cat()[id];
    var name = m ? m.name : id.replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    var max = m ? m.maxLevel : 0;
    var cur = lv && lv[id] !== undefined && isFinite(lv[id]) ? lv[id] : null;
    var img = stationImg(id, cur);
    var imgH = img ? '<img alt="" src="' + img + '">' : '<span class="stashic">▦</span>';
    var head = function (badge, extra) {
      return '<div class="o3h"><div class="o3si">' + imgH + '</div><div class="o3name">' + esc(name) + "</div>" + (extra || "") + badge + "</div>";
    };
    var lvlLine = function (a, b) { return '<div class="o3lvl">LVL <b>' + a + "</b> <em>→</em> <b>" + b + "</b></div>"; };
    var wrap = function (cls, inner) { return '<div class="o3card' + cls + '" data-station="' + esc(id) + '">' + inner + "</div>"; };
    if (cur === null) {
      return wrap("", head('<span class="o3b none">' + (known ? "NOT BUILT?" : "NOT SYNCED") + "</span>") +
        '<div class="o3lvl">' + (known ? "LVL —" : "LVL ?") + (max ? " · MAX " + max : "") + "</div>" +
        '<div class="o3nomats">' + (known ? "No level reported for this station yet." : "Station levels sync from ARC Tracker. Tap the Sync pill.") + "</div>");
    }
    if (max && cur >= max) {
      return wrap(" slim", head('<span class="o3b maxed">MAXED</span>', '<span class="o3lv">MAX · LVL ' + cur + "</span>"));
    }
    var next = null;
    (m ? m.levels : []).forEach(function (l) { if (l.level === cur + 1) next = l; });
    var reqs = next ? next.req : [];
    if (!reqs.length) {
      var other = next && next.other && next.other.length ? next.other.join(", ") : "";
      var cm = other.match(/^(\d[\d,]*)\s*coins?$/i);
      if (cm) {
        var amt = fmtNum(Number(cm[1].replace(/,/g, "")));
        return wrap(" coinb", head('<span class="o3b coinb">COIN UPGRADE</span>') + lvlLine(cur, cur + 1) +
          '<div class="o3row one"><div class="o3t coin"><div class="o3i"><span>◉</span></div><div class="o3n">Upgrade cost</div><div class="o3c"><b>' + amt + "</b> coins</div></div></div>");
      }
      return wrap("", head('<span class="o3b none">' + (other ? esc(other.toUpperCase()) : "NO MATERIALS") + "</span>") + lvlLine(cur, cur + 1) +
        '<div class="o3nomats">' + (other ? "Upgrade cost: " + esc(other) : "No item requirements") + "</div>");
    }
    var met = 0;
    var tiles = reqs.map(function (r) {
      var iid = r[0], need = Number(r[1]) || 1;
      var have = 0;
      if (owned) { var k = W().qkey(iid); have = owned.byId[k]; if (have === undefined) have = owned.byName[W().qkey(W().itemName(iid))] || 0; }
      var ok = have >= need;
      if (ok) met++;
      var pct = Math.min(100, Math.round(have / need * 100));
      var nm = W() ? W().itemName(iid) : iid;
      var url = W() ? W().iconUrl(iid) : "";
      return '<div class="o3t' + (ok ? " ok" : "") + '" data-witem="' + esc(iid) + '" data-whave="' + have + '" role="button" title="' + esc(nm) + '">' +
        '<div class="o3i">' + (url ? '<img alt="" src="' + esc(url) + '" onerror="this.style.visibility=\'hidden\';">' : "") + "</div>" +
        '<div class="o3n">' + esc(nm) + '</div><div class="o3c"><b>' + fmtNum(have) + "</b> / " + fmtNum(need) + "</div>" +
        '<div class="o3p"><i style="width:' + pct + '%"></i></div></div>';
    }).join("");
    var ready = met === reqs.length;
    return wrap(ready ? " isready" : "", head(ready ? '<span class="o3b ready">READY TO UPGRADE</span>' : '<span class="o3b prog">IN PROGRESS</span>') +
      lvlLine(cur, cur + 1) + '<div class="o3row" data-m="' + reqs.length + '">' + tiles + "</div>");
  }

  var IPAD_PORTRAIT = "(min-width: 768px) and (orientation: portrait)";
  var IPAD_LANDSCAPE = "(min-width: 1024px) and (min-height: 600px) and (orientation: landscape) and (max-aspect-ratio: 2/1)";
  function ipadWorkshop() {
    try { return window.matchMedia(IPAD_PORTRAIT).matches || window.matchMedia(IPAD_LANDSCAPE).matches; } catch (e) { return false; }
  }
  function render() {
    if (!ensureSection()) return;
    if (!isWork()) return;
    var lv = levels();
    var w = W();
    var owned = w && w.live().stash ? w.owned() : null;
    var ids = ORDER.slice();
    // Extra stations from the catalog only appear once live data reports a level for them.
    Object.keys(cat()).forEach(function (k) { if (ids.indexOf(k) < 0 && lv && lv[k] !== undefined) ids.push(k); });
    if (lv) Object.keys(lv).forEach(function (k) { if (ids.indexOf(k) < 0) ids.push(k); });
    // v1.1.3: iPad Workshop option B - stations still being upgraded first (original order), maxed stations after.
    // Done here on every render, so the order follows live levels after each sync. Phones keep the original order.
    if (ipadWorkshop()) {
      var isMaxed = function (id) { var m = cat()[id]; return !!(lv && lv[id] !== undefined && m && m.maxLevel && lv[id] >= m.maxLevel); };
      ids = ids.filter(function (id) { return !isMaxed(id); }).concat(ids.filter(isMaxed));
    }
    var ready = 0, prog = 0, maxed = 0;
    ids.forEach(function (id) {
      var m = cat()[id]; if (!lv || lv[id] === undefined) return;
      if (m && m.maxLevel && lv[id] >= m.maxLevel) { maxed++; return; }
      var next = null; (m ? m.levels : []).forEach(function (l) { if (l.level === lv[id] + 1) next = l; });
      if (!next || !next.req.length) return;
      var ok = next.req.every(function (r) { if (!owned) return false; var have = owned.byId[w.qkey(r[0])]; if (have === undefined) have = owned.byName[w.qkey(w.itemName(r[0]))] || 0; return have >= r[1]; });
      if (ok) ready++; else prog++;
    });
    var live = w ? w.live() : null;
    var src = lv ? "STATION DATA · ARC TRACKER &nbsp;·&nbsp; HAVE = STASH + INVENTORY" : (live && live.hideoutError ? "HIDEOUT · " + esc(live.hideoutError) : "STATION DATA · ARC TRACKER");
    var html = '<div class="wbar"><div class="wtitle">WORKSHOP <span class="wsub">HIDEOUT STATIONS</span></div>' +
      (lv ? '<div class="wsum"><span class="ws ready">' + ready + ' READY TO UPGRADE</span><span class="ws">' + prog + ' IN PROGRESS</span><span class="ws">' + maxed + " MAXED</span></div>" : '<div class="wsum"><span class="ws">LEVELS NOT SYNCED</span></div>') +
      '<div class="wsrc">' + src + "</div></div>" +
      '<div class="wgrid" data-n="' + ids.length + '">' + ids.map(function (id) { return card(id, lv, owned, !!lv); }).join("") + "</div>";
    if (html !== lastHtml) { sec.innerHTML = html; lastHtml = html; fitNames(); }
  }
  function fitNames() {
    if (!sec) return;
    var els = sec.querySelectorAll(".o3name, .o3b");
    for (var i = 0; i < els.length; i++) {
      var n = els[i]; n.style.fontSize = "";
      var base = parseFloat(getComputedStyle(n).fontSize) || 16, fs = base, g = 0;
      var card = n.closest(".o3card");
      function over() {
        if (n.scrollWidth > n.clientWidth + 1) return true;
        if (n.classList.contains("o3name")) { var rb = card.querySelector(".o3b"); return rb && n.getBoundingClientRect().right > rb.getBoundingClientRect().left - 6; }
        return false;
      }
      while (over() && fs > base * 0.6 && g++ < 16) { fs -= 0.5; n.style.fontSize = fs.toFixed(1) + "px"; }
    }
  }

  function init() {
    new MutationObserver(function () { if (isWork()) render(); }).observe(document.body, { attributes: true, attributeFilter: ["data-view", "data-mode"] });
    ensureSection();
    render();
    setInterval(function () { if (isWork()) render(); }, 2000);
    window.addEventListener("resize", function () { lastHtml = ""; if (isWork()) render(); });
    // v1.1.3: re-render when the viewport crosses into or out of the iPad layout so the order follows.
    [IPAD_PORTRAIT, IPAD_LANDSCAPE].forEach(function (q) {
      try { var mq = window.matchMedia(q); var f = function () { lastHtml = ""; if (isWork()) render(); }; if (mq.addEventListener) mq.addEventListener("change", f); else if (mq.addListener) mq.addListener(f); } catch (e) {}
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  window.__arcWorkshop = { render: function () { lastHtml = ""; render(); }, levels: levels };
})();
