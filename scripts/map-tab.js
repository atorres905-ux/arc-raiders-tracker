/* ARC Raiders Inventory v1.2.7: MAP tab (ARC Tracker map events).
   Adds the MAP tab to the header and renders Active now / Upcoming next from the bundled
   ARC Tracker catalog (resources/map-events-catalog.js), refreshed silently from
   https://arctracker.io/api/map-events when the network/CORS allows it. */
(function () {
  "use strict";
  var REGIONS = [["north-america", "North America"], ["europe", "Europe"], ["brazil", "Brazil"], ["east-asia", "East Asia"], ["oceania", "Oceania"]];
  var LS_REGION = "arcMapRegion", LS_CLOCK = "arcMapClock", LS_LIVE = "arcMapEventsLive:";
  var TILES = {
    "dam-battleground": "DamBattlegroundsTile.webp", "the-spaceport": "SpaceportTile.webp", "buried-city": "BuriedCityTile.webp",
    "blue-gate": "BlueGateTile.webp", "stella-montis": "StellaTile.webp", "riven-tides": "RivenTidesTile.webp", "pendola-pass": "PendolaPassTile.webp"
  };
  var SHORT = {
    "dam-battleground": "Dam", "the-spaceport": "Spaceport", "buried-city": "Buried City", "blue-gate": "Blue Gate",
    "stella-montis": "Stella Montis", "riven-tides": "Riven Tides", "pendola-pass": "Pendola Pass"
  };
  var liveData = {};      // region -> API response (or cached)
  var liveTried = {};     // region -> true once a fetch was attempted this session
  var region = lsGet(LS_REGION, "north-america");
  if (!REGIONS.some(function (r) { return r[0] === region; })) region = "north-america";
  var clock = lsGet(LS_CLOCK, "12h") === "24h" ? "24h" : "12h";
  var menuOpen = false;
  var lastStruct = "";
  var sec = null;

  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function regionName(r) { for (var i = 0; i < REGIONS.length; i++) if (REGIONS[i][0] === r) return REGIONS[i][1]; return r; }
  function isMap() { return document.body.getAttribute("data-view") === "map"; }

  function dataFor(r) {
    if (liveData[r] && liveData[r].fullRotation) return liveData[r];
    var c = window.ARC_MAP_EVENTS_CATALOG;
    return c && c.regions && c.regions[r] ? c.regions[r] : null;
  }

  // Events for a UTC hour: [{mapId, name, cat, icon}] in ARC Tracker order (map sort order, minor before major).
  function eventsAt(d, hour) {
    if (!d) return [];
    var row = null;
    for (var i = 0; i < d.fullRotation.length; i++) if (d.fullRotation[i].hour === hour) { row = d.fullRotation[i]; break; }
    if (!row || row.covered === false) return [];
    var byName = {};
    Object.keys(d.eventTypes || {}).forEach(function (k) { var t = d.eventTypes[k]; byName[t.displayName] = t; });
    var maps = Object.keys(row.maps).sort(function (a, b) { return ((d.maps[a] || {}).sortOrder || 99) - ((d.maps[b] || {}).sortOrder || 99); });
    var out = [];
    maps.forEach(function (m) {
      ["minor", "major"].forEach(function (c) {
        var n = row.maps[m][c];
        if (!n || n === "None") return;
        var t = byName[n];
        var icon = t && t.icon ? t.icon.split("/").pop() : "";
        out.push({ mapId: m, name: n, cat: c, icon: icon });
      });
    });
    return out;
  }

  // v1.2.7: use the real local minutes of the UTC hour boundary, so half-hour / 45-minute
  // time zones (e.g. UTC+5:30, UTC+5:45, UTC+9:30) show 6:30 instead of a hardcoded :00.
  function fmtHour(ms) {
    var dt = new Date(ms);
    var mm = ("0" + dt.getMinutes()).slice(-2);
    if (clock === "24h") return ("0" + dt.getHours()).slice(-2) + ":" + mm;
    var h = dt.getHours(), ap = h >= 12 ? "PM" : "AM";
    h = h % 12; if (h === 0) h = 12;
    return h + ":" + mm + " " + ap;
  }
  function fmtDur(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    if (d > 0) return d + "d " + h + "h";
    if (h > 0) return h + "h " + m + "m";
    return m + "m " + ss + "s";
  }
  function fmtCd(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return (h > 0 ? h + "h " : "") + m + "m " + ss + "s";
  }
  // Weekly Trials: each week runs Tuesday 12:00 UTC -> next Tuesday 10:00 UTC, then a 2-hour break.
  function trials(now) {
    var dt = new Date(now);
    var day = dt.getUTCDay();
    var diff = (day - 2 + 7) % 7;
    var tue0 = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate() - diff);
    var end = tue0 + 10 * 3600e3, start = tue0 + 12 * 3600e3;
    if (now < end) return { k: "ends in", v: fmtDur(end - now) };
    if (now < start) return { k: "starts in", v: fmtDur(start - now) };
    return { k: "ends in", v: fmtDur(end + 7 * 86400e3 - now) };
  }
  function tz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } }

  function cardHtml(kind, e, idx) {
    var tile = TILES[e.mapId] ? "resources/maptiles/" + TILES[e.mapId] : "";
    var short = SHORT[e.mapId] || e.mapId;
    return '<div class="ecard ' + kind + '" data-ev="' + kind + ':' + idx + '" role="button">' +
      (tile ? '<img class="bg" alt="" src="' + tile + '">' : '<div class="bg"></div>') + '<div class="shade"></div>' +
      '<div class="ico at">' + (e.icon ? '<img alt="" src="resources/mapevents/' + esc(e.icon) + '">' : "") + "</div>" +
      '<div class="tx"><div class="nm">' + esc(e.name) + '</div><div class="mp">' + esc(short) + '</div>' +
      '<div class="cd ' + (kind === "act" ? "green" : "blue") + '"></div><div class="ricue">Raid Intel ›</div></div>' +
      (kind === "act" ? '<div class="bar"><i></i></div>' : "") + "</div>";
  }

  function ensureSection() {
    if (sec && sec.parentNode) return sec;
    var main = document.querySelector(".main");
    if (!main) return null;
    sec = document.createElement("section");
    sec.className = "maptab"; sec.id = "pMap";
    main.appendChild(sec);
    sec.addEventListener("click", onClick);
    return sec;
  }

  function onClick(ev) {
    var card = ev.target.closest ? ev.target.closest(".ecard[data-ev]") : null;
    if (card && sec.contains(card)) { if (menuOpen) menuOpen = false; openIntel(card.getAttribute("data-ev")); ev.stopPropagation(); return; }
    var t = ev.target.closest ? ev.target.closest("button,[data-mapregion-toggle]") : null;
    if (!t) { if (menuOpen) { menuOpen = false; renderStruct(true); } return; }
    if (t.hasAttribute("data-mapregion-toggle")) { menuOpen = !menuOpen; renderStruct(true); ev.stopPropagation(); return; }
    if (t.hasAttribute("data-mapregion")) {
      var r = t.getAttribute("data-mapregion");
      menuOpen = false;
      if (r !== region) { region = r; lsSet(LS_REGION, r); fetchLive(r, true); }
      renderStruct(true); ev.stopPropagation(); return;
    }
    if (t.hasAttribute("data-mapclock")) {
      var c = t.getAttribute("data-mapclock");
      if (c !== clock) { clock = c === "24h" ? "24h" : "12h"; lsSet(LS_CLOCK, clock); }
      renderStruct(true); ev.stopPropagation(); return;
    }
  }
  document.addEventListener("click", function (ev) {
    if (!menuOpen) return;
    if (sec && ev.target.closest && ev.target.closest(".mregion")) return;
    menuOpen = false; if (isMap()) renderStruct(true);
  });

  function renderStruct(force) {
    if (!ensureSection()) return;
    var now = Date.now();
    var d = new Date(now);
    var h = d.getUTCHours();
    var key = [region, clock, h, menuOpen ? 1 : 0, liveData[region] ? "L" : "B", document.body.getAttribute("data-mode")].join("|");
    if (!force && key === lastStruct) { tick(); return; }
    lastStruct = key;
    var data = dataFor(region);
    var act = eventsAt(data, h), up = eventsAt(data, (h + 1) % 24);
    var hourStart = Math.floor(now / 3600e3) * 3600e3;
    var tzName = tz();
    var menu = "";
    if (menuOpen) {
      menu = '<div class="mmenu">' + REGIONS.map(function (r) {
        return '<button class="mopt' + (r[0] === region ? " on" : "") + '" data-mapregion="' + r[0] + '">' + esc(r[1]) + "</button>";
      }).join("") + "</div>";
    }
    var tr = trials(now);
    var html = '<div class="mapbar">' +
      '<div class="mchip mregion" data-mapregion-toggle="1" role="button"><span class="k">Server</span><b>' + esc(regionName(region)) + '</b><span class="caret">▾</span>' + menu + "</div>" +
      '<div class="mchip"><span class="k">Times</span><b>' + esc(tzName) + "</b></div>" +
      '<div class="mchip mtrials"><span class="k">Weekly Trials</span><span class="tk">' + tr.k + '</span><span class="amber tv">' + tr.v + "</span></div>" +
      '<div class="mchip mclock"><span class="k">Clock</span><div class="seg"><button class="' + (clock === "12h" ? "on" : "") + '" data-mapclock="12h">12h</button><button class="' + (clock === "24h" ? "on" : "") + '" data-mapclock="24h">24h</button></div></div>' +
      '<div class="src">EVENT DATA · ARC TRACKER</div>' +
      "</div>" +
      '<div class="msec"><div class="mh green"><i></i>Active now<span class="cnt">' + act.length + ' event' + (act.length === 1 ? "" : "s") + '</span><span class="right">' + fmtHour(hourStart) + " – " + fmtHour(hourStart + 3600e3) + "</span></div>" +
      '<div class="cards" data-n="' + act.length + '" style="grid-template-columns:repeat(' + Math.max(1, act.length) + ',minmax(0,1fr))">' +
      (act.length ? act.map(function (e, i) { return cardHtml("act", e, i); }).join("") : '<div class="mempty">No map events this hour</div>') + "</div></div>" +
      '<div class="msec"><div class="mh blue"><i></i>Upcoming next<span class="cnt">' + up.length + ' event' + (up.length === 1 ? "" : "s") + '</span><span class="right">' + fmtHour(hourStart + 3600e3) + " – " + fmtHour(hourStart + 7200e3) + "</span></div>" +
      '<div class="cards" data-n="' + up.length + '" style="grid-template-columns:repeat(' + Math.max(1, up.length) + ',minmax(0,1fr))">' +
      (up.length ? up.map(function (e, i) { return cardHtml("up", e, i); }).join("") : '<div class="mempty">No map events next hour</div>') + "</div></div>";
    var keptIntel = (intelEl && intelEl.parentElement === sec) ? intelEl : null;
    sec.innerHTML = '<div class="map-main">' + html + '</div>';
    if (keptIntel) sec.appendChild(keptIntel);
    curEvents = { act: act, up: up, hourStart: hourStart };
    fitText();
    tick();
    if (intelKey) { ensureIntelHost(); renderIntel(); markSelectedCard(); }
  }
  var curEvents = { act: [], up: [], hourStart: 0 };
  var intelKey = null, intelEl = null;

  // Shrink event names that would otherwise be ellipsised on narrow cards.
  function shrink(n, minRatio, twoLines) {
    n.style.fontSize = "";
    var base = parseFloat(getComputedStyle(n).fontSize) || 16;
    var fs = base, guard = 0;
    function over() {
      if (n.scrollWidth > n.clientWidth + 1) return true;
      if (twoLines) { var lh = parseFloat(getComputedStyle(n).lineHeight) || base * 1.1; return n.scrollHeight > lh * 2 + 2; }
      return false;
    }
    while (over() && fs > base * minRatio && guard++ < 24) { fs -= Math.max(0.5, base * 0.04); n.style.fontSize = fs.toFixed(1) + "px"; }
  }
  function fitText() {
    if (!sec) return;
    var names = sec.querySelectorAll(".ecard .nm"), i;
    for (i = 0; i < names.length; i++) shrink(names[i], 0.55, true);
    var cds = sec.querySelectorAll(".ecard .cd");
    for (i = 0; i < cds.length; i++) shrink(cds[i], 0.6, false);
    var mps = sec.querySelectorAll(".ecard .mp");
    for (i = 0; i < mps.length; i++) shrink(mps[i], 0.65, false);
  }

  function tick() {
    if (!sec || !isMap()) return;
    var now = Date.now();
    var hourStart = Math.floor(now / 3600e3) * 3600e3;
    var next = hourStart + 3600e3;
    var ends = "Ends in " + fmtCd(next - now), starts = "Starts in " + fmtCd(next - now);
    var pct = Math.min(100, Math.max(0, ((now - hourStart) / 3600e3) * 100)).toFixed(2) + "%";
    var a = sec.querySelectorAll(".ecard.act .cd"), i;
    for (i = 0; i < a.length; i++) if (a[i].textContent !== ends) a[i].textContent = ends;
    var u = sec.querySelectorAll(".ecard.up .cd");
    for (i = 0; i < u.length; i++) if (u[i].textContent !== starts) u[i].textContent = starts;
    var bars = sec.querySelectorAll(".ecard.act .bar i");
    for (i = 0; i < bars.length; i++) if (bars[i].style.width !== pct) bars[i].style.width = pct;
    var tr = trials(now);
    var tk = sec.querySelector(".mtrials .tk"), tv = sec.querySelector(".mtrials .tv");
    if (tk && tk.textContent !== tr.k) tk.textContent = tr.k;
    if (tv && tv.textContent !== tr.v) tv.textContent = tr.v;
    updatePulse();
    if (intelKey) tickIntel();
  }

  // ---------- v1.2.7: 5-minute rotation pulse ----------
  function updatePulse() {
    var now = Date.now();
    var next = Math.floor(now / 3600e3) * 3600e3 + 3600e3;
    var left = next - now;
    var soon = left < 300e3 && left > 0;
    var mts = document.querySelectorAll('#tabs .tab[data-tab="map"], #mbBar .mbt[data-mtab="map"]');
    for (var mi = 0; mi < mts.length; mi++) {
      var mt = mts[mi];
      mt.classList.toggle("rotpulse", soon);
      var dot = mt.querySelector(".pdot");
      if (soon && !dot) mt.insertAdjacentHTML("beforeend", '<span class="pdot"></span>');
      if (!soon && dot) dot.remove();
    }
    if (!sec) return;
    var secs = sec.querySelectorAll(".msec");
    if (secs[1]) secs[1].classList.add("soon");
    var mh = secs[1] ? secs[1].querySelector(".mh") : null;
    if (!mh) return;
    mh.classList.toggle("rotsoon", soon);
    var b = mh.querySelector(".soonbadge");
    if (soon) {
      var txt = "ROTATES IN " + fmtCd(left).toUpperCase();
      if (!b) { b = document.createElement("span"); b.className = "soonbadge"; var right = mh.querySelector(".right"); if (right) mh.insertBefore(b, right); else mh.appendChild(b); }
      if (b.textContent !== txt) b.textContent = txt;
    } else if (b) b.remove();
  }

  function fetchLive(r, force) {
    if (liveTried[r] && !force) return;
    liveTried[r] = true;
    if (typeof fetch !== "function") return;
    var url = "https://arctracker.io/api/map-events?region=" + encodeURIComponent(r) + "&_ts=" + Date.now();
    try {
      fetch(url, { cache: "no-store" }).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      }).then(function (j) {
        if (!j || !Array.isArray(j.fullRotation) || j.fullRotation.length < 24) return;
        liveData[r] = j;
        try { localStorage.setItem(LS_LIVE + r, JSON.stringify({ at: Date.now(), data: j })); } catch (e) {}
        if (r === region && isMap()) renderStruct(true);
      }).catch(function () { /* CORS / offline: keep bundled catalog, stay silent */ });
    } catch (e) {}
  }
  function loadCachedLive() {
    REGIONS.forEach(function (rr) {
      try {
        var c = JSON.parse(localStorage.getItem(LS_LIVE + rr[0]) || "null");
        if (c && c.data && Array.isArray(c.data.fullRotation) && Date.now() - c.at < 12 * 3600e3) liveData[rr[0]] = c.data;
      } catch (e) {}
    });
  }

  function syncTabs() {
    var tabs = document.getElementById("tabs");
    if (!tabs) return;
    // v1.2.7: the MAP tab is rendered natively by widget.js; nothing to inject here.
  }

  function sync() {
    syncTabs();
    ensureSection();
    if (isMap()) renderStruct(false);
  }

  // ---------- v1.2.7: Raid Intel popup ----------
  var MAPFULL = {
    "dam-battleground": "Dam Battlegrounds", "the-spaceport": "Spaceport", "buried-city": "Buried City", "blue-gate": "Blue Gate",
    "stella-montis": "Stella Montis", "riven-tides": "Riven Tides", "pendola-pass": "Pendola Pass"
  };
  function isDockedIntel() {
    return document.body.classList.contains("pwa-app") && window.innerWidth >= 1024 && window.innerHeight >= 600;
  }
  function markSelectedCard() {
    if (!sec) return;
    var all = sec.querySelectorAll(".ecard");
    for (var i = 0; i < all.length; i++) {
      all[i].classList.toggle("ri-selected", !!intelKey && all[i].getAttribute("data-ev") === intelKey);
    }
  }
  function ensureIntelHost() {
    var dock = isDockedIntel() && sec;
    if (intelEl) {
      var isCurrentlyDocked = intelEl.classList.contains("ri-docked");
      if (!!dock !== isCurrentlyDocked) { intelEl.remove(); intelEl = null; }
    }
    if (!intelEl) {
      intelEl = document.createElement("div");
      intelEl.className = dock ? "ri-docked" : "dhost rihost pwa-risheet";
      (dock ? sec : (document.getElementById("app") || document.body)).appendChild(intelEl);
      intelEl.addEventListener("click", function (e) {
        var t = e.target;
        if (t.closest && (t.closest("[data-riclose]") || t.classList.contains("doverlay"))) { closeIntel(); return; }
        var q = t.closest && t.closest("[data-riquest]");
        if (q && window.ARCWidget) { closeIntel(); window.ARCWidget.setTab("quests"); }
      });
    }
    if (sec) sec.classList.toggle("has-intel", !!dock);
  }
  function openIntel(key) {
    intelKey = key;
    ensureIntelHost();
    renderIntel();
    markSelectedCard();
  }
  function closeIntel() {
    intelKey = null;
    if (intelEl) { intelEl.remove(); intelEl = null; }
    if (sec) sec.classList.remove("has-intel");
    markSelectedCard();
  }
  function questSpots(steps, mapName) {
    var out = [];
    (steps || []).forEach(function (st) {
      var s = String(st);
      var m = s.match(/^(On [^,]+),\s*(.*)$/);
      if (m && m[1].toLowerCase().indexOf(mapName.toLowerCase().replace(/^the /, "")) < 0) return;
      var t = (m ? m[2] : s).replace(/^(visit|reach|search|find|locate|go to|scope out|install|interact with|use|deliver|photograph|mark|install a lidar scanner at|mark|take a photo of|head to)\s+/i, "");
      t = t.replace(/[.]$/, "");
      if (t && out.indexOf(t) < 0) out.push(t);
    });
    return out;
  }
  function renderIntel() {
    if (!intelEl || !intelKey) return;
    var parts = intelKey.split(":"), kind = parts[0], idx = Number(parts[1]);
    var e = (kind === "act" ? curEvents.act : curEvents.up)[idx];
    if (!e) { closeIntel(); return; }
    var mapName = MAPFULL[e.mapId] || SHORT[e.mapId] || e.mapId;
    var hs = curEvents.hourStart + (kind === "act" ? 0 : 3600e3);
    var W = window.ARCWidget;
    var icon = e.icon ? '<img alt="" src="resources/mapevents/' + esc(e.icon) + '">' : "";
    var aq = W ? W.activeQuests() : null;
    var mine = (aq || []).filter(function (q) { return (q.maps || []).some(function (m) { return String(m).toLowerCase() === mapName.toLowerCase(); }); });
    var qh = "";
    if (!W || !W.syncWanted()) qh = '<div class="riempty">Connect ARC Tracker to see your active quests on this map.</div>';
    else if (aq === null) qh = '<div class="riempty">Quest progress not synced yet. Tap the Sync pill.</div>';
    else if (!mine.length) qh = '<div class="riempty">No active quests on ' + esc(mapName) + ' right now.</div>';
    else mine.forEach(function (q) {
      qh += '<div class="riq" data-riquest="' + esc(q.id) + '"><div class="riqh">' + (q.trader ? '<span class="ritr">' + esc(q.trader) + "</span>" : "") +
        '<span class="riqn">' + esc(q.name) + '</span><span class="riqp">' + q.steps.length + " objective" + (q.steps.length === 1 ? "" : "s") + "</span></div>" +
        '<div class="rist">' + q.steps.map(function (st) { return '<div class="ristep"><i></i><span>' + esc(st) + "</span></div>"; }).join("") + "</div></div>";
    });
    var spots = [];
    mine.forEach(function (q) { questSpots(q.steps, mapName).forEach(function (x) { if (spots.indexOf(x) < 0) spots.push(x); }); });
    var items = [];
    mine.forEach(function (q) { (q.req || []).forEach(function (r) { var nm = Array.isArray(r) ? r[2] : null; if (nm && items.indexOf(nm) < 0) items.push(nm); }); });
    var cat = kind === "act" ? "Active now" : "Upcoming next";
    var h = '<div class="doverlay"><div class="dcard ricard ' + kind + '">' +
      '<div class="rihead"><div class="ribadge ico at">' + icon + '</div><div class="rititle">' +
      '<div class="dkicker">Raid Intel · Map event</div><h1>' + esc(e.name) + "</h1>" +
      '<div class="dbadges"><span class="rimap">' + esc(mapName) + '</span><span class="dbadge ricat ' + esc(e.cat) + '">' + (e.cat === "major" ? "Major event" : "Minor event") + "</span>" +
      '<span class="dbadge ristate ' + kind + '">' + cat + " · " + fmtHour(hs) + " – " + fmtHour(hs + 3600e3) + "</span></div>" +
      '<div class="ricd"><span class="ricdt ' + (kind === "act" ? "green" : "blue") + '"></span><span class="ribar"><i></i></span><span class="ripct"></span></div>' +
      '</div><button class="dclose" data-riclose aria-label="Close">✕</button></div>' +
      '<div class="ribody"><div class="dsec risecl"><h3>Your active quests on this map <span class="sub2">' + (mine.length ? mine.length + " quest" + (mine.length === 1 ? "" : "s") + " · " + esc(mapName) : esc(mapName)) + '</span></h3><div class="riqs">' + qh + "</div></div>" +
      '<div class="dsec risecr"><h3>Map / Event notes</h3><div class="rinotes">' +
      '<div class="rinrow"><span>Event</span><b>' + esc(e.name) + " · " + (e.cat === "major" ? "Major" : "Minor") + " event on " + esc(mapName) + "</b></div>" +
      '<div class="rinrow"><span>Window</span><b>' + (kind === "act" ? "Active until " + fmtHour(hs + 3600e3) : "Starts at " + fmtHour(hs)) + ", then rotates out</b></div>" +
      '<div class="rinrow"><span>Quest spots</span><b>' + (spots.length ? esc(spots.slice(0, 6).join(" · ")) : (mine.length ? "See quest steps" : "No active quest locations on this map")) + "</b></div>" +
      "</div>" +
      '<div class="riitems"><span>Tracked quest items for these quests</span><b>' + (items.length ? esc(items.join(", ")) : (mine.length ? "None required. These quests are location and objective based." : "—")) + "</b></div>" +
      '<div class="rifoot">Quest names, traders and objectives from the ARC Raiders quest catalog · Event data from ARC Tracker</div>' +
      "</div></div>" +
      '<div class="ribottom"><span>Tap outside or ✕ to close</span><span class="amber">Tap a quest to open it in the Quest tab</span></div>' +
      "</div></div>";
    intelEl.innerHTML = h;
    fitIntel();
    tickIntel();
  }
  function fitIntel() {
    if (!intelEl) return;
    var card = intelEl.querySelector(".ricard"); if (!card) return;
    if (document.body.classList.contains("pwa-app")) { card.style.transform = ""; return; }
    card.style.transform = "";
    var sc = Math.min(1, (window.innerWidth - 16) / 1180, (window.innerHeight - 16) / 624);
    card.style.transform = sc < 1 ? "scale(" + sc.toFixed(4) + ")" : "";
  }
  function tickIntel() {
    if (!intelEl || !intelKey) return;
    var kind = intelKey.split(":")[0];
    var now = Date.now();
    var hourStart = Math.floor(now / 3600e3) * 3600e3, next = hourStart + 3600e3;
    var t = intelEl.querySelector(".ricdt");
    if (t) t.textContent = (kind === "act" ? "Ends in " : "Starts in ") + fmtCd(next - now);
    var pct = kind === "act" ? (now - hourStart) / 3600e3 : 0;
    var bar = intelEl.querySelector(".ribar i"); if (bar) bar.style.width = (pct * 100).toFixed(2) + "%";
    var pc = intelEl.querySelector(".ripct"); if (pc) pc.textContent = kind === "act" ? Math.round(pct * 100) + "%" : "";
    var barw = intelEl.querySelector(".ribar"); if (barw) barw.style.display = kind === "act" ? "" : "none";
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && intelKey) closeIntel(); });

  function init() {
    loadCachedLive();
    var tabs = document.getElementById("tabs");
    if (tabs) new MutationObserver(syncTabs).observe(tabs, { childList: true });
    new MutationObserver(function () { sync(); }).observe(document.body, { attributes: true, attributeFilter: ["data-view", "data-mode"] });
    sync();
    fetchLive(region, false);
    setInterval(function () {
      if (!isMap()) { syncTabs(); updatePulse(); if (intelKey) closeIntel(); return; }
      var h = new Date(Date.now()).getUTCHours();
      if (lastStruct.split("|")[2] !== String(h)) renderStruct(true); else tick();
    }, 1000);
    window.addEventListener("resize", function () { if (isMap()) { lastStruct = ""; renderStruct(true); } if (intelKey) { ensureIntelHost(); renderIntel(); markSelectedCard(); } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();

  window.__arcMapTab = {
    get region() { return region; },
    get clock() { return clock; },
    setRegion: function (r) { if (!REGIONS.some(function (x) { return x[0] === r; })) return; region = r; lsSet(LS_REGION, r); fetchLive(r, false); lastStruct = ""; if (isMap()) renderStruct(true); },
    setClock: function (c) { clock = c === "24h" ? "24h" : "12h"; lsSet(LS_CLOCK, clock); lastStruct = ""; if (isMap()) renderStruct(true); },
    live: liveData,
    render: function () { renderStruct(true); },
    pulse: updatePulse,
    openIntel: openIntel,
    closeIntel: function () { closeIntel(); }
  };
  // v1.0.7: overview "Up next" data (real rotation + weekly trials)
  (function () {
    var W = window.__arcMapTab;
    W.upNext = function () {
      var now = Date.now(), d = dataFor(region);
      var hourStart = Math.floor(now / 3600e3) * 3600e3, next = hourStart + 3600e3;
      var ev = eventsAt(d, new Date(next).getUTCHours());
      var e = ev[0] || null;
      var tr = trials(now), dt = new Date(now);
      // next trials reset moment
      var day = dt.getUTCDay(), diff = (day - 2 + 7) % 7;
      var tue0 = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate() - diff);
      var reset = tue0 + 10 * 3600e3; while (reset <= now) reset += 7 * 86400e3;
      return {
        hour: fmtHour(next), left: next - now,
        ev: e ? { name: e.name, mapId: e.mapId, map: SHORT[e.mapId] || e.mapId, icon: e.icon, tile: TILES[e.mapId] || "", idx: 0 } : null,
        more: Math.max(0, ev.length - 1),
        trials: { k: tr.k, v: tr.v, reset: reset }
      };
    };
    W.fmtCd = fmtCd;
  })();
})();
