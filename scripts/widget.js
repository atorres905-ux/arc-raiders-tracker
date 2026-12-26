/* ARC Raiders Inventory widget logic.
   Manual tracker: ARC Raiders exposes no official live inventory API, so all data is entered on the touchscreen and saved locally. */
(function () {
  "use strict";

  // ---------- iCUE runtime access (safe outside iCUE) ----------
  function icue(name, fallback) {
    try {
      var v;
      switch (name) {
        case "viewMode": v = typeof viewMode !== "undefined" ? viewMode : undefined; break;
        case "accentStyle": v = typeof accentStyle !== "undefined" ? accentStyle : undefined; break;
        case "defaultPreset": v = typeof defaultPreset !== "undefined" ? defaultPreset : undefined; break;
        case "weightLimitOverride": v = typeof weightLimitOverride !== "undefined" ? weightLimitOverride : undefined; break;
        case "showEmptySlots": v = typeof showEmptySlots !== "undefined" ? showEmptySlots : undefined; break;
        case "accentColor": v = typeof accentColor !== "undefined" ? accentColor : undefined; break;
        case "arcAppKey": v = typeof arcAppKey !== "undefined" ? arcAppKey : undefined; break;
        case "arcUserKey": v = typeof arcUserKey !== "undefined" ? arcUserKey : undefined; break;
        case "syncInterval": v = typeof syncInterval !== "undefined" ? syncInterval : undefined; break;
        case "dataSourceMode": v = typeof dataSourceMode !== "undefined" ? dataSourceMode : undefined; break;
        case "syncMode": v = typeof syncMode !== "undefined" ? syncMode : undefined; break;
      }
      return v === undefined || v === null || v === "" ? fallback : v;
    } catch (e) { return fallback; }
  }
  function storageKey() {
    try { if (typeof uniqueId !== "undefined" && uniqueId) return String(uniqueId); } catch (e) {}
    return "arc-raiders-inventory-widget";
  }
  var STATE_FIELD = "arcRaidersInventory";

  // ---------- ARC Raiders data (community wiki values, patch-era Dec 2026) ----------
  // Augments: [name, weight limit, backpack slots, quick use slots, safe pockets, augmented slots, shields]
  var AUGMENTS = {
    none:        ["No Augment", 40, 10, 4, 1, 0, "L/M/H"],
    free:        ["Free Loadout Augment", 35, 14, 4, 0, 0, "L"],
    combat1:     ["Combat Mk. 1", 45, 16, 4, 1, 0, "L/M"],
    combat2:     ["Combat Mk. 2", 55, 18, 4, 1, 1, "L/M/H"],
    combat3a:    ["Combat Mk. 3 (Aggressive)", 65, 18, 4, 1, 2, "L/M/H"],
    combat3f:    ["Combat Mk. 3 (Flanking)", 60, 20, 5, 2, 3, "L/M"],
    looting1:    ["Looting Mk. 1", 50, 18, 4, 1, 0, "L"],
    looting2:    ["Looting Mk. 2", 60, 22, 4, 2, 3, "L"],
    looting3c:   ["Looting Mk. 3 (Cautious)", 70, 24, 5, 2, 0, "L"],
    looting3k:   ["Looting Mk. 3 (Safekeeper)", 65, 18, 4, 1, 2, "L/M/H"],
    looting3s:   ["Looting Mk. 3 (Survivor)", 80, 20, 5, 3, 1, "L/M"],
    tactical1:   ["Tactical Mk. 1", 40, 15, 5, 1, 0, "L/M"],
    tactical2:   ["Tactical Mk. 2", 45, 17, 5, 1, 1, "L/M"],
    tactical3d:  ["Tactical Mk. 3 (Defensive)", 60, 20, 5, 1, 0, "L/M/H"],
    tactical3h:  ["Tactical Mk. 3 (Healing)", 55, 16, 4, 3, 3, "L/M"],
    tactical3r:  ["Tactical Mk. 3 (Revival)", 65, 16, 5, 2, 0, "L"],
    tactical3s:  ["Tactical Mk. 3 (Smoke)", 50, 19, 5, 2, 2, "L/M"]
  };

  // Items: id, name, category, rarity, weight (kg, approximate — editable via count only)
  function I(id, name, cat, rar, w, stack) { return { id: id, name: name, cat: cat, rar: rar, w: w, stack: stack || 1 }; }
  var LIB = [
    I("kettle", "Kettle", "weapon", "common", 4), I("rattler", "Rattler", "weapon", "common", 5),
    I("stitcher", "Stitcher", "weapon", "common", 3.5), I("ferro", "Ferro", "weapon", "common", 5),
    I("hairpin", "Hairpin", "weapon", "common", 2), I("anvil", "Anvil", "weapon", "uncommon", 3),
    I("arpeggio", "Arpeggio", "weapon", "uncommon", 4.5), I("burletta", "Burletta", "weapon", "uncommon", 2),
    I("iltoro", "IL Toro", "weapon", "uncommon", 5), I("osprey", "Osprey", "weapon", "rare", 6),
    I("renegade", "Renegade", "weapon", "rare", 5), I("torrente", "Torrente", "weapon", "rare", 8),
    I("venator", "Venator", "weapon", "rare", 2.5), I("bettina", "Bettina", "weapon", "epic", 6),
    I("bobcat", "Bobcat", "weapon", "epic", 3.5), I("hullcracker", "Hullcracker", "weapon", "epic", 7),
    I("tempest", "Tempest", "weapon", "epic", 5), I("vulcano", "Vulcano", "weapon", "epic", 5),
    I("aphelion", "Aphelion", "weapon", "legendary", 5.5), I("equalizer", "Equalizer", "weapon", "legendary", 7),
    I("jupiter", "Jupiter", "weapon", "legendary", 7),

    I("shield_l", "Light Shield", "shield", "common", 5), I("shield_m", "Medium Shield", "shield", "uncommon", 7),
    I("shield_h", "Heavy Shield", "shield", "rare", 9),

    I("aug_free", "Free Loadout Augment", "augment", "common", 0), I("aug_combat1", "Combat Mk. 1", "augment", "common", 0),
    I("aug_tactical1", "Tactical Mk. 1", "augment", "common", 0), I("aug_looting1", "Looting Mk. 1", "augment", "uncommon", 0),
    I("aug_combat2", "Combat Mk. 2", "augment", "rare", 0), I("aug_tactical2", "Tactical Mk. 2", "augment", "rare", 0),
    I("aug_looting2", "Looting Mk. 2", "augment", "rare", 0), I("aug_combat3a", "Combat Mk. 3 (Aggressive)", "augment", "epic", 0),
    I("aug_looting3c", "Looting Mk. 3 (Cautious)", "augment", "epic", 0), I("aug_looting3s", "Looting Mk. 3 (Survivor)", "augment", "epic", 0),
    I("aug_tactical3d", "Tactical Mk. 3 (Defensive)", "augment", "epic", 0), I("aug_tactical3h", "Tactical Mk. 3 (Healing)", "augment", "epic", 0),

    I("ammo_l", "Light Ammo", "ammo", "common", 0.03, 100), I("ammo_m", "Medium Ammo", "ammo", "common", 0.05, 80),
    I("ammo_h", "Heavy Ammo", "ammo", "common", 0.08, 40), I("ammo_s", "Shotgun Ammo", "ammo", "common", 0.08, 40),
    I("ammo_la", "Launcher Ammo", "ammo", "uncommon", 0.3, 12), I("ammo_e", "Energy Clip", "ammo", "rare", 0.06, 40),

    I("bandage", "Bandage", "medical", "common", 0.2, 5), I("herbal", "Herbal Bandage", "medical", "common", 0.2, 5),
    I("sterile", "Sterilized Bandage", "medical", "uncommon", 0.25, 5), I("vita_shot", "Vita Shot", "medical", "uncommon", 0.3, 3),
    I("vita_spray", "Vita Spray", "medical", "rare", 0.6, 3), I("adrenaline", "Adrenaline Shot", "medical", "uncommon", 0.3, 3),
    I("recharger", "Shield Recharger", "medical", "common", 0.5, 3), I("surge", "Surge Shield Recharger", "medical", "rare", 0.6, 3),
    I("defib", "Defibrillator", "medical", "rare", 1, 1),

    I("nade_li", "Light Impact Grenade", "throwable", "common", 0.4, 3), I("nade_hf", "Heavy Fuze Grenade", "throwable", "uncommon", 0.6, 3),
    I("nade_smoke", "Smoke Grenade", "throwable", "common", 0.4, 3), I("nade_blaze", "Blaze Grenade", "throwable", "uncommon", 0.5, 3),
    I("nade_snap", "Snap Blast Grenade", "throwable", "uncommon", 0.5, 3), I("nade_gas", "Gas Grenade", "throwable", "uncommon", 0.5, 3),
    I("nade_lure", "Lure Grenade", "throwable", "common", 0.4, 3), I("nade_tag", "Tagging Grenade", "throwable", "uncommon", 0.4, 3),
    I("nade_show", "Showstopper", "throwable", "rare", 0.5, 3), I("nade_wolf", "Wolfpack", "throwable", "epic", 0.8, 2),
    I("nade_seek", "Seeker Grenade", "throwable", "rare", 0.5, 3), I("nade_shrap", "Shrapnel Grenade", "throwable", "common", 0.5, 3),
    I("mine_jolt", "Jolt Mine", "throwable", "uncommon", 0.6, 2), I("mine_expl", "Explosive Mine", "throwable", "rare", 0.8, 2),

    I("binocs", "Binoculars", "gadget", "common", 0.5), I("zipline", "Zipline", "gadget", "uncommon", 1.5),
    I("snaphook", "Snap Hook", "gadget", "rare", 1.5), I("doorblocker", "Door Blocker", "gadget", "uncommon", 1),
    I("barricade", "Barricade Kit", "gadget", "uncommon", 2), I("noisemaker", "Noisemaker", "gadget", "uncommon", 0.5),
    I("cloak", "Photoelectric Cloak", "gadget", "epic", 1), I("flare", "Remote Raider Flare", "gadget", "rare", 0.5),

    I("metal", "Metal Parts", "material", "common", 0.25, 15), I("plastic", "Plastic Parts", "material", "common", 0.2, 15),
    I("rubber", "Rubber Parts", "material", "common", 0.2, 15), I("fabric", "Fabric", "material", "common", 0.1, 15),
    I("chemicals", "Chemicals", "material", "common", 0.25, 15), I("battery", "Battery", "material", "uncommon", 0.5, 5),
    I("arc_alloy", "ARC Alloy", "material", "uncommon", 0.5, 10), I("arc_circ", "ARC Circuitry", "material", "rare", 0.3, 5),
    I("arc_power", "ARC Powercell", "material", "uncommon", 0.5, 5), I("voltage", "Voltage Converter", "material", "rare", 0.6, 3),
    I("powerrod", "Power Rod", "material", "epic", 1.5, 3), I("wires", "Wires", "material", "common", 0.1, 15),
    I("mech_comp", "Mechanical Components", "material", "uncommon", 0.4, 10), I("adv_mech", "Advanced Mechanical Components", "material", "rare", 0.6, 5),
    I("simple_gun", "Simple Gun Parts", "material", "common", 0.4, 5), I("spring", "Steel Spring", "material", "uncommon", 0.2, 10),
    I("magnet", "Magnet", "material", "uncommon", 0.3, 5), I("oil", "Oil", "material", "common", 0.5, 5),
    I("duct", "Duct Tape", "material", "common", 0.2, 5), I("cpu", "Processor", "material", "rare", 0.2, 5),
    I("seeds", "Assorted Seeds", "material", "common", 0.1, 10), I("mushroom", "Mushroom", "material", "common", 0.2, 5),
    I("apricot", "Apricot", "material", "common", 0.2, 5), I("syringe", "Syringe", "material", "uncommon", 0.2, 5),
    I("antiseptic", "Antiseptic", "material", "uncommon", 0.3, 5), I("trinket", "Trinket", "material", "rare", 0.3, 3)
  ];
  var CATS = [
    ["all", "All"], ["weapon", "Weapons"], ["shield", "Shields"], ["augment", "Augments"], ["ammo", "Ammo"],
    ["medical", "Medical"], ["throwable", "Throwables"], ["gadget", "Gadgets"], ["material", "Materials"], ["custom", "Custom"]
  ];
  var RARITIES = ["common", "uncommon", "rare", "epic", "legendary"];

  var CHECKS = ["Shield charged", "Ammo stocked", "Heals packed", "Safe pocket filled", "Under weight limit", "Extraction planned"];

  function E(id, c) { return { id: id, c: c || 1 }; }
  function blankChecks() { return CHECKS.map(function () { return false; }); }
  function fill(n, arr) { var a = arr.slice(0, n); while (a.length < n) a.push(null); return a; }

  var PRESET_DEFS = {
    scav: {
      name: "Scav Run", augment: "free",
      primary: E("kettle"), secondary: null, shield: E("shield_l"),
      quick: [E("bandage", 2), E("recharger"), E("nade_li", 3), null],
      backpack: [E("ammo_l", 80), E("fabric", 3), E("plastic", 2)],
      safe: [],
      wishlist: [{ id: "metal", t: 10, h: 0 }, { id: "plastic", t: 10, h: 0 }, { id: "wires", t: 5, h: 0 }, { id: "arc_alloy", t: 3, h: 0 }]
    },
    balanced: {
      name: "Balanced Raider", augment: "looting2",
      primary: E("rattler"), secondary: E("anvil"), shield: E("shield_l"),
      quick: [E("sterile", 3), E("recharger", 2), E("nade_smoke", 2), E("adrenaline")],
      backpack: [E("ammo_m", 80), E("ammo_h", 24), E("bandage", 2), E("zipline"), E("arc_circ", 1), E("battery", 2)],
      safe: [E("arc_circ"), null],
      wishlist: [{ id: "arc_alloy", t: 6, h: 2 }, { id: "arc_circ", t: 3, h: 1 }, { id: "battery", t: 4, h: 2 }, { id: "mech_comp", t: 5, h: 0 }, { id: "chemicals", t: 8, h: 3 }]
    },
    heavy: {
      name: "Heavy ARC", augment: "combat3a",
      primary: E("bettina"), secondary: E("hullcracker"), shield: E("shield_h"),
      quick: [E("vita_shot", 2), E("surge", 2), E("nade_wolf"), E("defib")],
      backpack: [E("ammo_h", 80), E("ammo_la", 8), E("sterile", 3), E("mine_expl", 2), E("powerrod"), E("voltage", 2)],
      safe: [E("powerrod")],
      wishlist: [{ id: "powerrod", t: 2, h: 0 }, { id: "voltage", t: 3, h: 1 }, { id: "adv_mech", t: 4, h: 0 }, { id: "arc_power", t: 5, h: 2 }]
    }
  };
  var PRESET_ORDER = ["scav", "balanced", "heavy"];

  function makePreset(key) {
    var d = PRESET_DEFS[key];
    var a = AUGMENTS[d.augment];
    return {
      augment: d.augment,
      primary: d.primary, secondary: d.secondary, shield: d.shield,
      quick: fill(a[3], d.quick), backpack: fill(a[2], d.backpack), safe: fill(a[4], d.safe),
      wishlist: JSON.parse(JSON.stringify(d.wishlist)), checks: blankChecks()
    };
  }
  function defaultState() {
    var s = { v: 1, preset: "balanced", presets: {}, custom: [], tab: null };
    PRESET_ORDER.forEach(function (k) { s.presets[k] = makePreset(k); });
    return s;
  }

  // ---------- persistence ----------
  var state = null;
  function loadState() {
    var s = null;
    try {
      var raw = localStorage.getItem(storageKey());
      var obj = raw ? JSON.parse(raw) : null;
      if (obj && obj[STATE_FIELD]) s = obj[STATE_FIELD];
    } catch (e) { s = null; }
    if (!s || !s.presets) return defaultState();
    var d = defaultState();
    PRESET_ORDER.forEach(function (k) { if (!s.presets[k]) s.presets[k] = d.presets[k]; });
    if (PRESET_ORDER.indexOf(s.preset) < 0) s.preset = "balanced";
    if (!Array.isArray(s.custom)) s.custom = [];
    return s;
  }
  function saveState() {
    try {
      var key = storageKey();
      var obj = {};
      try { var raw = localStorage.getItem(key); if (raw) obj = JSON.parse(raw) || {}; } catch (e) { obj = {}; }
      obj[STATE_FIELD] = state;
      localStorage.setItem(key, JSON.stringify(obj));
    } catch (e) { /* storage unavailable: keep running in memory */ }
  }

  function P() {
    if (showingLive()) {
      var lp = live.loadout;
      var mp = state.presets[state.preset];
      lp.wishlist = mp.wishlist; lp.checks = mp.checks;
      return lp;
    }
    return state.presets[state.preset];
  }
  function aug() { return AUGMENTS[P().augment] || AUGMENTS.none; }
  function syncSlots() {
    if (showingLive()) return;
    var p = P(), a = aug();
    p.quick = fill(a[3], p.quick || []);
    p.backpack = fill(a[2], p.backpack || []);
    p.safe = fill(a[4], p.safe || []);
  }
  function findItem(id) {
    if (!id) return null;
    for (var i = 0; i < LIB.length; i++) if (LIB[i].id === id) return LIB[i];
    for (var j = 0; j < state.custom.length; j++) if (state.custom[j].id === id) return state.custom[j];
    if (remoteItems && remoteItems[id]) return remoteItems[id];
    return null;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // ---------- layout ----------
  var body = document.body;
  function layout() {
    var w = window.innerWidth, h = window.innerHeight;
    var vertical = h > w * 1.05;
    var mode;
    if (vertical) mode = h >= 1500 ? "xl" : h >= 1100 ? "lg" : h >= 600 ? "md" : "sm";
    else if (w >= 2100) mode = "xl";
    else if (w >= 1250) mode = "lg";
    else if (h >= 520) mode = "md";
    else mode = "sm";
    // unit: px per design unit, tuned so text stays readable on 840x344
    var u;
    if (!vertical) u = mode === "xl" ? 11.5 : mode === "lg" ? 10.5 : mode === "md" ? 10 : 9.2;
    else u = Math.max(9.5, Math.min(13, w / 64));
    document.documentElement.style.setProperty("--u", u.toFixed(2) + "px");
    body.setAttribute("data-mode", mode);
    body.setAttribute("data-orient", vertical ? "v" : "h");
    return mode;
  }

  // ---------- settings ----------
  var settings = {};
  var lastDefaultPreset = null;
  function readSettings() {
    settings.view = String(icue("viewMode", "auto"));
    settings.accent = String(icue("accentStyle", "stripe"));
    settings.preset = String(icue("defaultPreset", "keep"));
    settings.weight = Number(icue("weightLimitOverride", 0)) || 0;
    var se = icue("showEmptySlots", true);
    settings.showEmpty = !(se === false || se === "false" || se === 0);
    settings.color = icue("accentColor", "");
    body.setAttribute("data-accent", settings.accent);
    if (settings.accent === "custom" && /^#[0-9a-fA-F]{6}$/.test(settings.color)) {
      document.documentElement.style.setProperty("--accent", settings.color);
    } else {
      document.documentElement.style.removeProperty("--accent");
    }
    if (PRESET_ORDER.indexOf(settings.preset) >= 0 && settings.preset !== lastDefaultPreset) {
      state.preset = settings.preset;
      lastDefaultPreset = settings.preset;
    }
  }

  function currentView(mode) {
    if (state.tab === "stash") return "stash";
    if (state.tab === "map" || state.tab === "workshop" || state.tab === "projects") return state.tab;
    if (state.tab === "quests") return "quests";
    if (state.tab) return state.tab;
    if (settings.view === "wishlist") return "wishlist";
    if (settings.view === "loadout" || settings.view === "backpack") return "all";
    return "all";
  }

  // ---------- rendering ----------
  var $ = function (id) { return document.getElementById(id); };

  function weightOf(p) {
    if (showingLive() && p.apiWeight !== null && p.apiWeight !== undefined) return p.apiWeight;
    var t = 0;
    function add(e) { if (!e) return; var it = findItem(e.id); if (it) t += (it.w || 0) * (e.c || 1); }
    add(p.primary); add(p.secondary); add(p.shield);
    p.quick.forEach(add); p.backpack.forEach(add); p.safe.forEach(add);
    return t;
  }
  function weightLimit() { if (settings.weight > 0) return settings.weight; var p = P(); if (showingLive() && p.apiLimit) return p.apiLimit; return aug()[1]; }

  function slotHtml(zone, idx, e, label, opts) {
    opts = opts || {};
    var it = e ? findItem(e.id) : null;
    if (!it && !settings.showEmpty && !opts.keepEmpty) return "";
    if (!it && label && /^Q\d+$/.test(label)) label = label + " · ";
    var r = it ? ' data-r="' + esc(it.rar) + '"' : "";
    var cls = "slot" + (it ? "" : " empty") + (e && e.packed ? " packed" : "");
    var h = '<button class="' + cls + '"' + r + ' data-zone="' + zone + '" data-idx="' + idx + '">';
    if (label) h += '<span class="k">' + esc(label) + "</span>";
    h += '<span class="n">' + (it ? esc(it.name) : "Empty") + "</span>";
    if (it && opts.sub) h += '<span class="s">' + esc(opts.sub) + "</span>";
    if (it) h += '<span class="rar"></span>';
    if (it && e.c > 1) h += '<span class="q">×' + e.c + "</span>";
    return h + "</button>";
  }

  function renderHeader(mode, view) {
    $("presetName") && ($("presetName").textContent = PRESET_DEFS[state.preset].name);
    var ph = "";
    renderSync();
    var big = mode === "lg" || mode === "xl";
    // v1.2.7: MAP and WORKSHOP are native tabs (no post-render injection), so the active
    // highlight is correct from the first paint, including after a reload in iCUE.
    var tabs = [["all", "Overview"], ["wishlist", "Loot List"], ["stash", "Stash"], ["quests", "Quest"], ["map", "Map"], ["workshop", "Workshop"], ["projects", "Projects"]];
    var th = "";
    tabs.forEach(function (t) {
      var on = view === t[0] || (t[0] === "loadout" && view === "all");
      th += '<button class="tab' + (on ? " on" : "") + '" data-tab="' + t[0] + '">' + t[1] + "</button>";
    });
    $("tabs").innerHTML = th;

    var p = P(), w = weightOf(p), lim = weightLimit();
    var pct = Math.min(100, lim > 0 ? (w / lim) * 100 : 0);
    var cls = w > lim ? "over" : w > lim * 0.85 ? "warn" : "";
    var box = $("weight");
    box.className = "weight " + cls;
    $("wval").innerHTML = w.toFixed(1) + " <small>/ " + lim.toFixed(0) + " kg</small>";
    $("wbar").className = "wbar " + cls;
    $("wfill").style.width = pct.toFixed(1) + "%";
    $("wst").textContent = w > lim ? "Overweight" : cls === "warn" ? "Near limit" : "OK";
  }

  function renderEquip(mode) {
    var p = P(), a = aug();
    var h = '<div class="equip">';
    h += '<button class="slot" data-zone="augment" data-idx="0" data-r="uncommon"><span class="k">Augment</span><span class="n">' + esc(showingLive() && p.augment === "none" && p.augName ? p.augName : a[0]) + '</span><span class="s">' + a[2] + " slots · " + a[1] + " kg · Shield " + a[6] + "</span></button>";
    h += slotHtml("shield", 0, p.shield, "Shield", { sub: p.shield && findItem(p.shield.id) ? findItem(p.shield.id).w + " kg" : "" });
    h += slotHtml("primary", 0, p.primary, "Primary Weapon");
    h += slotHtml("secondary", 0, p.secondary, "Secondary Weapon");
    h += "</div>";
    h += '<div class="sub">Quick Use · ' + a[3] + " slots</div>";
    h += '<div class="quick" style="grid-template-columns:repeat(' + (mode === "sm" ? Math.min(a[3], body.getAttribute("data-orient") === "h" && window.innerWidth < 780 ? 2 : 4) : (body.getAttribute("data-orient") === "v" ? Math.min(a[3], 2) : Math.min(a[3], 4))) + ',1fr)">';
    p.quick.forEach(function (e, i) { h += slotHtml("quick", i, e, "Q" + (i + 1), { keepEmpty: true }); });
    h += "</div>";
    if (a[5] > 0 && mode !== "sm") h += '<div class="sub">Augmented slots: ' + a[5] + " (augment-locked)</div>";
    $("equipBody").innerHTML = h;
    decorateOverview();
    decorateOverviewLists();
    renderUpNext();
  }

  function renderBag() {
    var p = P(), a = aug();
    var used = p.backpack.filter(Boolean).length;
    $("bagCnt").textContent = used + " / " + a[2];
    var g = $("bagGrid");
    var html = "";
    p.backpack.forEach(function (e, i) { html += slotHtml("backpack", i, e, ""); });
    if (!html) html = '<div class="wempty">Backpack is empty. Turn on "Show empty slots" in iCUE settings to tap and add items.</div>';
    g.innerHTML = html;
    // choose columns so cells fit
    var n = p.backpack.length || 1;
    var rect = g.getBoundingClientRect();
    var best = 1, bestScore = -1;
    for (var c = 2; c <= 10; c++) {
      var rows = Math.ceil(n / c);
      var cw = rect.width / c, ch = rect.height / rows;
      var smMode = document.body.getAttribute("data-mode") === "sm";
      var mdMode = document.body.getAttribute("data-mode") === "md";
      if (ch < (smMode ? 22 : mdMode ? 18 : 30) || cw < (smMode ? 90 : mdMode ? 105 : 70)) continue;
      var score = Math.min(cw / 2.4, ch);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    // narrow panels: never fall back to a single tall column; use 2 (or 3) columns and let rows compress evenly
    if (bestScore < 0 && n > 1) {
      var smN = document.body.getAttribute("data-mode") === "sm";
      best = rect.width >= 130 ? (rect.width >= (smN ? 330 : 360) ? 3 : 2) : 1;
    }
    g.classList.toggle("tight", bestScore < 0 && best > 1);
    g.style.gridTemplateColumns = "repeat(" + best + ",1fr)";
    g.style.gridTemplateRows = "repeat(" + Math.ceil(n / best) + ", minmax(0, 1fr))";
    decorateOverview();
    decorateOverviewLists();
  }

  function renderSafe() {
    var p = P(), a = aug();
    $("safeCnt").textContent = a[4] ? p.safe.filter(Boolean).length + " / " + a[4] : "";
    var el = $("safeBody");
    if (showingLive() && !p.hasSafe) { $("safeCnt").textContent = ""; el.innerHTML = '<div class="nosafe">Safe Pocket not reported by ARC Tracker</div>'; return; }
    if (!a[4] && !(showingLive() && p.safe.length)) { el.innerHTML = '<div class="nosafe">No Safe Pocket with ' + esc(a[0]) + "</div>"; return; }
    var h = '<div class="safe" style="grid-template-columns:repeat(' + Math.max(1, a[4], p.safe.length) + ',1fr)">';
    p.safe.forEach(function (e, i) { h += slotHtml("safe", i, e, "", { keepEmpty: true }); });
    el.innerHTML = h;
    el.querySelectorAll(".slot").forEach(function (s) { s.style.minHeight = "calc(var(--u) * 5)"; });
  }

  function renderQuestLoot() {
    var rows = questLootRows();
    var left = rows.filter(function (r) { return !r.ready; }).length;
    var h2 = $("pWish").querySelector("h2");
    h2.childNodes[0].nodeValue = "Quest Loot ";
    $("wishCnt").textContent = rows.length ? (left ? left + " left" : "All ready") : "";
    var add = $("pWish").querySelector("[data-addwish]"); if (add) add.classList.add("hidden");
    var h = "";
    rows.forEach(function (r) {
      h += '<div class="wrow qloot' + (r.ready ? " ready" : " missing") + '" data-r="' + esc(r.rar) + '">' +
        '<span class="box">' + (r.ready ? "✓" : "") + '</span>' +
        '<span class="nm"><span class="in">' + esc(r.name) + '</span><small class="qn">' + esc(r.quest) + "</small></span>" +
        '<span class="ct">' + r.have + "<small> / " + r.need + "</small></span></div>";
    });
    if (!h) {
      var act = activeQuestList().length;
      h = '<div class="wempty">' + (questCatalogState === "loading" || questCatalogState === "idle" ? "Loading quest data…" : (act ? "Your active quests need no items." : "No active quests with item requirements.")) + "</div>";
    }
    $("wishList").innerHTML = h;
    $("wishList").classList.add("ql");
  }

  function renderWish() {
    if (questLootActive()) return renderQuestLoot();
    $("wishList").classList.remove("ql");
    var h2r = $("pWish").querySelector("h2"); h2r.childNodes[0].nodeValue = "Loot List ";
    var addr = $("pWish").querySelector("[data-addwish]"); if (addr) addr.classList.remove("hidden");
    var p = P();
    var done = p.wishlist.filter(function (w) { return w.h >= w.t; }).length;
    $("wishCnt").textContent = done + " / " + p.wishlist.length;
    var h = "";
    p.wishlist.forEach(function (w, i) {
      var it = findItem(w.id);
      if (!it) return;
      h += '<button class="wrow' + (w.h >= w.t ? " done" : "") + '" data-r="' + esc(it.rar) + '" data-wish="' + i + '">' +
        '<span class="box">' + (w.h >= w.t ? "✓" : "") + '</span><span class="nm">' + esc(it.name) + '</span>' +
        '<span class="ct">' + w.h + "<small> / " + w.t + "</small></span></button>";
    });
    if (!h) h = '<div class="wempty">No loot targets yet. Tap + Add to pick salvage or loot to hunt for.</div>';
    $("wishList").innerHTML = h;
  }

  function renderChecks() { return renderTracked(); }

  function renderCompact(mode) {
    var el = $("compactBody");
    if (!el) return;
    var p = P(), a = aug();
    var used = p.backpack.filter(Boolean).length;
    var wd = p.wishlist.filter(function (w) { return w.h >= w.t; }).length;
    var ql = questLootActive() ? questLootRows() : null;
    var qlLeft = ql ? ql.filter(function (r) { return !r.ready; }).length : 0;
    var cd = p.checks.filter(Boolean).length;
    el.innerHTML = '<div class="tiles" style="grid-template-columns:1fr 1fr">' +
      '<button class="tile" data-jump="bag"><div class="k">Backpack</div><div class="v">' + used + " / " + a[2] + "</div></button>" +
      '<button class="tile" data-jump="safe"><div class="k">Safe Pocket</div><div class="v">' + (a[4] ? p.safe.filter(Boolean).length + " / " + a[4] : "None") + "</div></button>" +
      '<button class="tile" data-jump="wish"><div class="k">' + (ql ? "Quest Loot" : "Loot List") + '</div><div class="v">' + (ql ? (qlLeft ? qlLeft + " left" : (ql.length ? "All ready" : "0")) : wd + " / " + p.wishlist.length) + "</div></button>" +
      '<button class="tile" data-jump="check"><div class="k">Tracked</div><div class="v">' + (function(){ var rr = trackedRows().rows; var nd = rr.filter(function (r) { return r.missing; }).length; return nd ? nd + " needed" : rr.length + " tracked"; })() + "</div></button></div>";
  }

  // v1.0.7: Overview "Up next" panel (next map event, weekly trials reset, quest items needed)
  function dur(ms) { ms = Math.max(0, ms); var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    if (d) return d + "d " + h + "h"; return (h ? h + "h " : "") + m + "m"; }
  function upNextTick() {
    var M = window.__arcMapTab; if (!M || !M.upNext) return;
    var u; try { u = M.upNext(); } catch (e) { return; }
    document.querySelectorAll(".o7up .o7evcd").forEach(function (el) { el.textContent = "Starts in " + M.fmtCd(u.left); });
    document.querySelectorAll(".o7up .o7evcdl").forEach(function (el) { el.textContent = " · starts in " + dur(u.left); });
  }
  function renderUpNext() {
    if (!document.body.classList.contains("pwa-app")) return;
    var view = document.body.getAttribute("data-view");
    var cs = $("compactSide"); if (!cs) return;
    var wrap = $("o7wrap");
    if (view !== "all" && view !== "loadout") { if (wrap) wrap.hidden = true; return; }
    if (!wrap) {
      wrap = document.createElement("div"); wrap.id = "o7wrap";
      wrap.innerHTML = '<div id="o7status" class="panel"><h2>Raid Status</h2><div class="pbody" id="o7statusBody"></div></div><div class="o7up panel" id="o7up"></div>';
      if (window.innerWidth >= 768 && window.innerHeight > window.innerWidth) $("sideFull").insertAdjacentElement("beforebegin", wrap); else $("pSafe").insertAdjacentElement("afterend", wrap);
    }
    wrap.hidden = false;
    var up = $("o7up");
    var M = window.__arcMapTab, u = null;
    try { u = M && M.upNext ? M.upNext() : null; } catch (e) {}
    var ql = questLootActive() ? questLootRows() : null;
    var need = ql ? ql.filter(function (r) { return !r.ready; }) : P().wishlist.filter(function (w) { return w.h < w.t; }).map(function (w) { return { itemId: w.id, name: itemName(w.id), have: w.h, need: w.t }; });
    var h = '<h2>Up next</h2><div class="o7grid">';
    if (u && u.ev) {
      h += '<button type="button" class="o7c ev" data-o7="intel">' + (u.ev.tile ? '<img class="bg" alt="" src="resources/maptiles/' + u.ev.tile + '">' : "") +
        '<div class="o7k">Next map event · ' + esc(u.hour) + '</div><div class="o7t">' + (u.ev.icon ? '<img class="ic" alt="" src="resources/mapevents/' + esc(u.ev.icon) + '">' : "") +
        '<div><div class="o7n">' + esc(u.ev.name) + '</div><div class="o7s">' + esc(u.ev.map) + (u.more ? " · +" + u.more + " more" : "") + '<span class="o7evcdl"></span></div></div></div>' +
        '<div class="o7cd o7evcd"></div><span class="o7go">Raid Intel ›</span></button>';
    } else {
      h += '<button type="button" class="o7c ev" data-o7="map"><div class="o7k">Next map event</div><div class="o7t"><div><div class="o7n">No events</div><div class="o7s">Next hour</div></div></div><span class="o7go">Open map ›</span></button>';
    }
    if (u) {
      var rd = new Date(u.trials.reset);
      var rtxt = rd.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + " · " + rd.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      h += '<button type="button" class="o7c" data-o7="map"><div class="o7k">Weekly Trials ' + (u.trials.k === "starts in" ? "start" : "reset") + '</div><div class="o7big">' + esc(u.trials.v) + '</div><div class="o7s">' + esc(rtxt) + '</div><div class="o7s">Resets Tuesdays 10:00 UTC</div><span class="o7go" style="border-color:rgba(242,193,78,.6)">View trials ›</span></button>';
    }
    h += '<button type="button" class="o7c ql" data-o7="loot"><div class="o7k" data-n="' + need.length + '">' + (ql ? "Quest items needed" : "Loot list items needed") + '</div><div class="o7big">' + need.length + "<small>item" + (need.length === 1 ? "" : "s") + "</small></div><div class=\"o7list\">" +
      need.slice(0, 3).map(function (r) { return '<div class="o7li">' + iconImg(r.itemId, r.name, "") + '<span>' + esc(r.name) + '</span><b>' + r.have + "/" + r.need + "</b></div>"; }).join("") +
      (need.length > 3 ? '<div class="o7li"><span>+' + (need.length - 3) + " more</span></div>" : "") + (need.length ? "" : '<div class="o7s">All collected</div>') + "</div></button>";
    h += "</div>";
    if (up.getAttribute("data-h") !== h) { up.innerHTML = h; up.setAttribute("data-h", h); }
    var sb = $("o7statusBody"), cb = $("compactBody");
    if (sb && cb && sb.innerHTML !== cb.innerHTML) sb.innerHTML = cb.innerHTML;
    var land = window.innerWidth > window.innerHeight;
    if (land) {
      var host = cs.parentElement.parentElement;
      if (wrap.parentElement !== host) host.appendChild(wrap);
      host.style.position = "relative";
      var hr = host.getBoundingClientRect(), bag = $("pBag").getBoundingClientRect(), cr = cs.getBoundingClientRect();
      if (cr.width > 0 && bag.width > 0) {
        Object.assign(wrap.style, { left: (bag.left - hr.left) + "px", top: (cr.top - hr.top) + "px", width: bag.width + "px", height: cr.height + "px" });
        wrap.style.display = "block";
      } else wrap.style.display = "none";
    } else { wrap.style.cssText = ""; if (wrap.parentElement !== $("pSafe").parentElement && wrap.parentElement !== $("sideFull").parentElement) { if (window.innerWidth >= 768) $("sideFull").insertAdjacentElement("beforebegin", wrap); else $("pSafe").insertAdjacentElement("afterend", wrap); } }
    upNextTick();
  }
  setInterval(upNextTick, 1000);

  function render() {
    var mode = layout();
    syncSlots();
    var view = currentView(mode);
    body.setAttribute("data-view", view);
    renderHeader(mode, view);
    renderEquip(mode);
    renderBag();
    renderSafe();
    renderWish();
    renderChecks();
    renderCompact(mode);
    $("pStash").classList.toggle("hidden", view !== "stash");
    if (view === "stash") renderStash();
    renderQuestTabV2(view);
    decorateLootTiles();
    decorateOverview();
    decorateOverviewLists();
    // Small: side column shows summary tiles unless wishlist view
    var sm = mode === "sm";
    $("compactSide").classList.toggle("hidden", !sm || view === "wishlist");
    $("sideFull").classList.toggle("hidden", sm && view !== "wishlist");
    $("pCheck").classList.toggle("hidden", sm && view === "wishlist" ? false : false);
  }


  // ================= ARC Tracker v2 live sync =================
  var API_BASE = "https://arctracker.io";
  var LIVE_FIELD = "arcRaidersLive";
  var remoteItems = {};
  var live = { loadout: null, stash: null, stashMeta: null, quests: null, syncedAt: 0, error: null, syncing: false, stashError: null, hideout: null, hideoutAt: 0, hideoutError: null, projects: null, projectsAt: 0, projectsError: null, projectsErrorCode: null };
  var syncTimer = null, syncTimerKey = "", syncSeq = 0;
  var stashCat = "all", stashQuery = "", stashPage = 0;

  function previewParam(n) {
    // Browser preview only: allow ?arcAppKey=... etc. iCUE injects its own globals.
    try { if (typeof uniqueId !== "undefined" || typeof iCUELanguage !== "undefined") return ""; return new URLSearchParams(location.search).get(n) || ""; } catch (e) { return ""; }
  }
  function readSyncSettings() {
    settings.appKey = String(icue("arcAppKey", "") || previewParam("arcAppKey") || "").trim();
    settings.userKey = String(icue("arcUserKey", "") || previewParam("arcUserKey") || "").trim();
    var iv = Number(icue("syncInterval", "") || previewParam("syncInterval") || 60) || 60;
    settings.interval = Math.max(15, Math.min(3600, iv));
    // v1.2.7 Sync Mode: overlay = 15s, link = 90s, custom = Sync Interval.
    var smd = String(icue("syncMode", "") || previewParam("syncMode") || "custom").toLowerCase();
    settings.syncMode = smd === "overlay" || smd === "link" ? smd : "custom";
    if (settings.syncMode === "overlay") settings.interval = 15;
    else if (settings.syncMode === "link") settings.interval = 90;
    settings.source = String(icue("dataSourceMode", "") || previewParam("dataSourceMode") || "auto");
  }
  function keysSet() { return !!(settings.appKey && settings.userKey); }
  function syncWanted() { return settings.source !== "manual" && keysSet(); }
  function showingLive() { return syncWanted() && !!live.loadout && !state.manualView; }

  function loadLive() {
    try {
      var raw = localStorage.getItem(storageKey());
      var obj = raw ? JSON.parse(raw) : null;
      if (obj && obj[LIVE_FIELD]) {
        var L = obj[LIVE_FIELD];
        live.loadout = L.loadout || null; live.stash = L.stash || null; live.stashMeta = L.stashMeta || null;
        live.quests = L.quests || null; live.questProgress = L.questProgress || null; live.syncedAt = L.syncedAt || 0;
        live.hideout = L.hideout || null; live.hideoutAt = L.hideoutAt || 0;
        live.projects = L.projects || null; live.projectsAt = L.projectsAt || 0;
        remoteItems = L.items || {};
      }
    } catch (e) {}
  }
  function saveLive() {
    try {
      var key = storageKey(); var obj = {};
      try { var raw = localStorage.getItem(key); if (raw) obj = JSON.parse(raw) || {}; } catch (e) { obj = {}; }
      obj[LIVE_FIELD] = { loadout: live.loadout, stash: live.stash, stashMeta: live.stashMeta, quests: live.quests, questProgress: live.questProgress || null, syncedAt: live.syncedAt, items: remoteItems, hideout: live.hideout || null, hideoutAt: live.hideoutAt || 0, projects: live.projects || null, projectsAt: live.projectsAt || 0 };
      localStorage.setItem(key, JSON.stringify(obj));
    } catch (e) {}
  }

  // ---- defensive helpers ----
  function isObj(x) { return x && typeof x === "object" && !Array.isArray(x); }
  function nk(k) { return String(k).toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function pick(o, names) {
    if (!isObj(o)) return undefined;
    for (var i = 0; i < names.length; i++) { var v = o[names[i]]; if (v !== undefined && v !== null) return v; }
    var lower = {}; Object.keys(o).forEach(function (k) { lower[nk(k)] = o[k]; });
    for (var j = 0; j < names.length; j++) { var w = lower[nk(names[j])]; if (w !== undefined && w !== null) return w; }
    return undefined;
  }
  function locStr(v) {
    if (v === undefined || v === null) return "";
    if (typeof v === "string" || typeof v === "number") return String(v);
    if (isObj(v)) return String(v.en || v["en-US"] || v.value || v.name || "");
    return "";
  }
  function normRar(v) {
    var s = locStr(isObj(v) ? (v.name || v.id) : v).toLowerCase();
    for (var i = 0; i < RARITIES.length; i++) if (s.indexOf(RARITIES[i]) === 0) return RARITIES[i];
    return "";
  }
  function catFromType(t, name) {
    var ty = locStr(t).toLowerCase(), nm = String(name || "").toLowerCase();
    if (/augment/.test(ty) || /augment|mk\.? ?[123]/.test(nm)) return "augment";
    if (/^shield/.test(ty) || (/shield/.test(nm) && !/recharger/.test(nm))) return "shield";
    if (/ammo|ammunition/.test(ty) || /ammo$|energy clip/.test(nm)) return "ammo";
    if (/rifle|pistol|shotgun|smg|lmg|cannon|weapon|launcher|special/.test(ty)) return "weapon";
    if (/quick use|medical|grenade|mine|throwable|gadget|trap/.test(ty)) return "quick";
    if (/material|recyclable|trinket|nature|key|blueprint|design|stencil|research|furniture|modification/.test(ty)) return "material";
    return "other";
  }
  var ROMAN = /\s+(i|ii|iii|iv|v|vi)$/i;
  function libByName(name) {
    var n = String(name || "").toLowerCase().trim();
    if (!n) return null;
    var base = n.replace(ROMAN, "");
    var all = LIB.concat(state.custom || []);
    for (var i = 0; i < all.length; i++) { var ln = all[i].name.toLowerCase(); if (ln === n || ln === base) return all[i]; }
    return null;
  }
  // Normalize one API entry: bare id string, flat object, or wrapper with item/details inside
  function normEntry(raw, idx) {
    if (raw === undefined || raw === null || raw === "" || raw === false) return null;
    var o = isObj(raw) ? raw : { id: String(raw) };
    var inner = pick(o, ["item", "details", "itemData", "definition"]);
    var src = isObj(inner) ? inner : {};
    var id = locStr(pick(o, ["itemId", "id", "slug"])) || locStr(pick(src, ["id", "itemId", "slug"])) || "";
    var name = locStr(pick(o, ["name", "displayName", "itemName", "title"])) || locStr(pick(src, ["name", "displayName"])) || "";
    if (!name && isObj(inner)) name = locStr(inner);
    if (!name && id) name = id.replace(/[_-]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    if (!name) return null;
    var known = libByName(name);
    var qRaw = pick(o, ["quantity", "count", "stack", "amount", "qty"]);
    var qty = Number(qRaw); if (!(qty > 0)) qty = 1;
    var wRaw = pick(o, ["weightKg", "weight"]); if (wRaw === undefined) wRaw = pick(src, ["weightKg", "weight"]);
    var w = Number(wRaw); if (wRaw === undefined || !(w >= 0)) w = known ? known.w : 0;
    var rarRaw = pick(o, ["rarity"]); if (rarRaw === undefined) rarRaw = pick(src, ["rarity"]);
    var rar = (rarRaw !== undefined && normRar(rarRaw)) || (known ? known.rar : "common");
    var type = pick(o, ["type", "category", "itemType"]); if (type === undefined) type = pick(src, ["type", "category"]);
    var cat = known ? known.cat : catFromType(type, name);
    var key = "api:" + (id || name.toLowerCase());
    remoteItems[key] = { id: key, name: name, cat: cat, rar: rar, w: w, stack: 1, type: locStr(type) };
    var slot = pick(o, ["slot", "slotIndex", "position", "slotName"]);
    return { id: key, c: Math.round(qty), slot: slot === undefined ? null : slot, idx: idx };
  }
  function normList(v) {
    if (v === undefined || v === null) return [];
    if (Array.isArray(v)) return v;
    if (isObj(v)) {
      var inner = pick(v, ["items", "slots", "entries"]);
      if (Array.isArray(inner)) return inner;
      return Object.keys(v).map(function (k) { return v[k]; }).filter(function (x) { return x !== null && typeof x !== "object" || isObj(x); });
    }
    return [];
  }
  function matchAugment(name) {
    var n = String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!n) return "none";
    var keys = Object.keys(AUGMENTS);
    for (var i = 0; i < keys.length; i++) if (AUGMENTS[keys[i]][0].toLowerCase().replace(/[^a-z0-9]/g, "") === n) return keys[i];
    for (var j = 0; j < keys.length; j++) { var a = AUGMENTS[keys[j]][0].toLowerCase().replace(/[^a-z0-9]/g, ""); if (keys[j] !== "none" && (n.indexOf(a) >= 0 || a.indexOf(n) >= 0)) return keys[j]; }
    return "none";
  }
  function entriesOf(v) { return normList(v).map(function (x, i) { return normEntry(x, i); }).filter(Boolean); }

  // ---------- loadout parsing (v1.1.2: tolerant of every known ARC Tracker shape) ----------
  function keyMatch(k, re) { return re.test(nk(k)); }
  var RE_WEAPON = /^(weapons?|weaponslots?|weaponitems|guns?)$/;
  var RE_QUICK = /^(quickuse|quickuseslots?|quickuseitems|quickslots?|quickbar|quick|quickitems|consumables?|consumableslots?|gadgets?|throwables?|utility|utilities)$/;
  var RE_BAG = /^(backpack|backpackslots?|backpackitems|bag)$/;
  var RE_SAFE = /^(safepocket|safepockets|safepocketslots?|safe|safeslots?)$/;
  var RE_EQUIP = /^(equipment|gear|equipped|armou?r)$/;
  var RE_PRIMARY = /^(primary|primaryweapon|weapon1|weaponslot1|mainweapon)$/;
  var RE_SECONDARY = /^(secondary|secondaryweapon|weapon2|weaponslot2|sidearm)$/;
  var RE_CONTAINER = /^(loadout|currentloadout|items|data|slots|equippedslots|value|loadoutslots|character|player|result)$/;
  function looksItem(v) { return isObj(v) && !Array.isArray(v) && !!pick(v, ["name", "item", "itemId", "id", "displayName", "itemName", "details", "itemData"]); }

  // Collect slot groups from anywhere in the response (nested containers, arrays of {slot, item})
  function collectGroups(root) {
    var out = { weapon: [], quick: [], bag: [], safe: [], equip: [], flat: [], primary: undefined, secondary: undefined, augment: undefined, shield: undefined, safeSeen: false, bagSeen: false };
    var seen = [];
    function addList(arr, v) { normList(v).forEach(function (x) { if (x !== null && x !== undefined) arr.push(x); }); }
    function routeArray(o, hint) {
      var routed = false;
      o.forEach(function (x) {
        if (!isObj(x)) return;
        var sl = locStr(pick(x, ["slot", "slotName", "slotType", "slotKey", "zone", "location", "slotId"])).toLowerCase().replace(/[^a-z]/g, "");
        if (!sl) return;
        if (/^second/.test(sl)) { if (out.secondary === undefined) out.secondary = x; routed = true; }
        else if (/^prim/.test(sl)) { if (out.primary === undefined) out.primary = x; routed = true; }
        else if (/quick|consum|gadget/.test(sl)) { out.quick.push(x); routed = true; }
        else if (/safe/.test(sl)) { out.safe.push(x); routed = true; }
        else if (/back|bag/.test(sl)) { out.bag.push(x); routed = true; }
        else if (/weapon/.test(sl)) { out.weapon.push(x); routed = true; }
        else if (/augment/.test(sl)) { if (!out.augment) out.augment = x; routed = true; }
        else if (/^shield/.test(sl)) { if (!out.shield) out.shield = x; routed = true; }
        else if (/equip/.test(sl)) { out.equip.push(x); routed = true; }
      });
      if (routed) return;
      if (hint) addList(out[hint], o); else out.flat = out.flat.concat(o);
    }
    function walk(o, depth, hint) {
      if (depth > 6 || o === null || o === undefined) return;
      if (Array.isArray(o)) { routeArray(o, hint); return; }
      if (!isObj(o) || seen.indexOf(o) >= 0) return;
      seen.push(o);
      Object.keys(o).forEach(function (k) {
        var v = o[k];
        if (v === null || v === undefined) return;
        if (keyMatch(k, RE_PRIMARY)) { if (out.primary === undefined) out.primary = Array.isArray(v) ? v[0] : v; return; }
        if (keyMatch(k, RE_SECONDARY)) { if (out.secondary === undefined) out.secondary = Array.isArray(v) ? v[0] : v; return; }
        if (keyMatch(k, /^(augment)$/)) { if (!out.augment) out.augment = Array.isArray(v) ? v[0] : v; return; }
        if (keyMatch(k, /^(shield)$/)) { if (!out.shield) out.shield = Array.isArray(v) ? v[0] : v; return; }
        if (keyMatch(k, RE_WEAPON)) {
          if (isObj(v) && !Array.isArray(v) && !looksItem(v)) {
            var vals = [];
            Object.keys(v).forEach(function (sk) {
              var sv = v[sk]; if (sv === null || sv === undefined) return;
              if (/second|2|side/i.test(sk)) { if (out.secondary === undefined) out.secondary = sv; }
              else if (/prim|1|main/i.test(sk)) { if (out.primary === undefined) out.primary = sv; }
              else if (isObj(sv) && (Array.isArray(sv.items) || Array.isArray(sv.slots))) addList(out.weapon, sv);
              else vals.push(sv);
            });
            vals.forEach(function (x) { out.weapon.push(x); });
          } else addList(out.weapon, v);
          return;
        }
        if (keyMatch(k, RE_QUICK)) { addList(out.quick, v); return; }
        if (keyMatch(k, RE_SAFE)) { out.safeSeen = true; addList(out.safe, v); return; }
        if (keyMatch(k, RE_BAG)) { out.bagSeen = true; addList(out.bag, v); return; }
        if (keyMatch(k, RE_EQUIP)) {
          if (Array.isArray(v)) addList(out.equip, v);
          else if (isObj(v)) {
            if (looksItem(v)) out.equip.push(v);
            else { walk(v, depth + 1, "equip"); }
          }
          return;
        }
        if (keyMatch(k, RE_CONTAINER)) { walk(v, depth + 1, hint); return; }
        if (hint && looksItem(v)) { out[hint].push(v); }
      });
    }
    walk(root, 0, null);
    return out;
  }

  function parseLoadout(data) {
    var d = isObj(data) ? data : {};
    var G = collectGroups(d);
    function toEntries(list) { return list.map(function (x, i) { return normEntry(x, i); }).filter(Boolean); }
    var equipment = toEntries(G.equip);
    var augE = G.augment !== undefined && G.augment !== null ? normEntry(G.augment, 0) : null;
    var shieldE = G.shield !== undefined && G.shield !== null ? normEntry(G.shield, 0) : null;
    var quick = toEntries(G.quick);
    var bag = toEntries(G.bag);
    if (!G.bagSeen && !bag.length) bag = [];
    var safe = toEntries(G.safe);
    var flat = toEntries(G.flat);
    function info(e) { return (e && remoteItems[e.id]) || {}; }
    function isWeaponEntry(e) {
      var it = info(e), t = String(it.type || "").toLowerCase(), nm = String(it.name || "");
      if (it.cat === "weapon") return true;
      if (/rifle|pistol|shotgun|smg|lmg|cannon|weapon|launcher|sniper/.test(t)) return true;
      var k = libByName(nm); return !!(k && k.cat === "weapon");
    }
    function isQuickEntry(e) {
      var it = info(e), t = String(it.type || "").toLowerCase();
      if (it.cat === "quick" || it.cat === "medical") return true;
      if (/quick use|medical|grenade|mine|throwable|gadget|trap/.test(t)) return true;
      var k = libByName(String(it.name || "")); return !!(k && (k.cat === "quick" || k.cat === "medical"));
    }
    var derivedWeapons = [];
    equipment.concat(flat).forEach(function (e) {
      var c = info(e).cat, nm = String(info(e).name || "");
      if (!augE && (c === "augment" || (matchAugment(nm) !== "none" && !/shield/i.test(nm)))) { augE = e; return; }
      if (!shieldE && (c === "shield" || (/shield/i.test(nm) && !/recharger/i.test(nm)))) { shieldE = e; return; }
      if (isWeaponEntry(e)) derivedWeapons.push(e);
    });
    var weaponRaws = G.weapon.slice();
    var primary = G.primary, secondary = G.secondary;
    if (Array.isArray(primary)) primary = primary[0];
    if (Array.isArray(secondary)) secondary = secondary[0];
    if (!weaponRaws.length && primary === undefined && secondary === undefined && derivedWeapons.length) {
      // weapons delivered inside "equipment" or a flat item list
      derivedWeapons.forEach(function (e) { weaponRaws.push({ itemId: e.id, name: info(e).name, count: e.c, slot: e.slot }); });
    }
    if (!quick.length) {
      equipment.concat(flat).forEach(function (e) { if (e !== augE && e !== shieldE && derivedWeapons.indexOf(e) < 0 && isQuickEntry(e)) quick.push(e); });
    }
    var rest = [];
    weaponRaws.forEach(function (w) {
      var sl = isObj(w) ? String(locStr(pick(w, ["slot", "slotName", "slotType", "slotKey"])) || "").toLowerCase() : "";
      if (/second/.test(sl)) { if (secondary === undefined) secondary = w; }
      else if (/prim/.test(sl)) { if (primary === undefined) primary = w; }
      else rest.push(w);
    });
    function usable(x) { return x !== undefined && x !== null && !!normEntry(x, 0); }
    if (!usable(primary)) primary = undefined;
    if (!usable(secondary)) secondary = undefined;
    rest = rest.filter(usable);
    if (primary === undefined && rest.length) primary = rest.shift();
    if (secondary === undefined && rest.length) secondary = rest.shift();
    if (primary === undefined && rest.length) primary = rest.shift();

    var augKey = augE ? matchAugment(info(augE).name) : "none";
    var a = AUGMENTS[augKey];
    function cap(arr, n) { return fill(Math.max(n, arr.length), arr); }
    var mp = state.presets[state.preset];
    var p = {
      augment: augKey,
      primary: normEntry(primary, 0), secondary: normEntry(secondary, 1), shield: shieldE,
      quick: cap(quick, a[3]), backpack: cap(bag, a[2]), safe: cap(safe, a[4]),
      hasSafe: safe.length > 0 || G.safeSeen,
      wishlist: mp.wishlist, checks: mp.checks,
      augName: augE ? info(augE).name : ""
    };
    var L = pick(d, ["loadout", "currentLoadout"]); var src = isObj(L) ? L : d;
    var wRaw = pick(src, ["weight", "totalWeight", "currentWeight"]); if (wRaw === undefined) wRaw = pick(d, ["weight", "totalWeight", "currentWeight"]);
    p.apiWeight = wRaw !== undefined && Number(wRaw) >= 0 ? Number(wRaw) : null;
    var lRaw = pick(src, ["weightLimit", "maxWeight", "carryCapacity"]); if (lRaw === undefined) lRaw = pick(d, ["weightLimit", "maxWeight", "carryCapacity"]);
    p.apiLimit = Number(lRaw) > 0 ? Number(lRaw) : null;
    return p;
  }


  // ---------- v1.1.3: Quest Loot (active quest requirements x stash) ----------
  var questCatalog = null, questCatalogState = "idle";
  function loadQuestCatalog(cb) {
    if (questCatalog) return;
    if (window.ARC_QUEST_CATALOG) { questCatalog = window.ARC_QUEST_CATALOG; questCatalogState = "ok"; return; }
    questCatalogState = "loading";
    var sc = document.createElement("script");
    sc.src = "resources/quest-catalog.js";
    sc.onload = function () { if (window.ARC_QUEST_CATALOG) { questCatalog = window.ARC_QUEST_CATALOG; questCatalogState = "ok"; } else questCatalogState = "err"; if (cb) cb(); };
    sc.onerror = function () { questCatalogState = "err"; if (cb) cb(); };
    document.head.appendChild(sc);
  }
  function qkey(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function catalogIndex() {
    var idx = { byId: {}, byName: {} };
    if (!questCatalog) return idx;
    Object.keys(questCatalog).forEach(function (id) {
      var c = questCatalog[id];
      idx.byId[qkey(id)] = id;
      if (c.slug) idx.byId[qkey(c.slug)] = id;
      if (c.n) idx.byName[qkey(c.n)] = id;
    });
    return idx;
  }
  // Raw user quest progress -> [{ id, name, trader, done, status, active, required }]
  function parseQuestProgress(data) {
    var d = isObj(data) ? data : {};
    var out = [];
    function add(q, forced) {
      if (q === null || q === undefined) return;
      if (!isObj(q)) q = { id: String(q) };
      var inner = pick(q, ["quest"]);
      var prog = pick(q, ["progress", "userProgress", "state"]);
      var src = isObj(inner) ? inner : {};
      var id = locStr(pick(q, ["questId", "id", "slug"])) || locStr(pick(src, ["id", "questId", "slug"])) || "";
      var name = locStr(pick(q, ["name", "title"])) || locStr(pick(src, ["name", "title"])) || "";
      var trader = locStr(pick(q, ["trader", "giver"])) || locStr(pick(src, ["trader"]));
      var status = locStr(pick(q, ["status", "questStatus", "progressStatus"]));
      if (!status && typeof prog === "string") status = prog;
      if (!status && isObj(prog)) status = locStr(pick(prog, ["status", "state"]));
      status = String(status || forced || "").toLowerCase();
      var doneRaw = pick(q, ["completed", "isCompleted", "done", "isDone"]);
      if (doneRaw === undefined && isObj(prog)) doneRaw = pick(prog, ["completed", "done"]);
      var done = doneRaw === true || /^(completed|complete|done|finished|claimed)$/.test(status);
      var actRaw = pick(q, ["active", "isActive", "started", "isStarted", "accepted", "inProgress", "tracked", "isTracked"]);
      if (actRaw === undefined && isObj(prog)) actRaw = pick(prog, ["active", "started", "accepted", "inProgress"]);
      var active = actRaw === true ? true : actRaw === false ? false : null;
      if (/^(active|in_progress|inprogress|in-progress|started|accepted|tracked)$/.test(status)) active = true;
      if (/^(available|not_started|notstarted|locked|unavailable|future|new)$/.test(status)) active = false;
      var req = pick(q, ["requiredItemIds", "requiredItems", "requirements", "items", "neededItems", "required"]);
      if (req === undefined) req = pick(src, ["requiredItemIds", "requiredItems", "requirements"]);
      out.push({ id: id, name: name, trader: trader || "", done: done, status: status, active: active, required: Array.isArray(req) ? req : null, prev: pick(q, ["previousQuestIds", "prerequisites"]) });
    }
    if (Array.isArray(data)) { data.forEach(function (q) { add(q); }); return out; }
    var grouped = false;
    [["active", "active"], ["inProgress", "active"], ["in_progress", "active"], ["started", "active"], ["accepted", "active"],
     ["available", "available"], ["notStarted", "available"], ["locked", "locked"], ["completed", "completed"], ["incomplete", ""]].forEach(function (g) {
      var v = d[g[0]];
      if (Array.isArray(v)) { grouped = true; v.forEach(function (q) { add(q, g[1]); }); }
    });
    if (!grouped) normList(pick(d, ["quests", "items", "progress"])).forEach(function (q) { add(q); });
    // de-duplicate (a quest listed under two groups)
    var seen = {}, res = [];
    out.forEach(function (q) { var k = qkey(q.id || q.name); if (seen[k]) return; seen[k] = 1; res.push(q); });
    return res;
  }
  function incompleteQuests() {
    return (live.questProgress || []).filter(function (q) { return !q.done; }).map(function (q) { return { name: q.name || q.id, trader: q.trader, done: false }; }).filter(function (q) { return q.name; });
  }
  function activeQuestList() {
    var all = live.questProgress || [];
    var idx = catalogIndex();
    function cid(q) { return idx.byId[qkey(q.id)] || idx.byName[qkey(q.name)] || null; }
    var anyFlag = all.some(function (q) { return q.active !== null; });
    var doneIds = {};
    all.forEach(function (q) { if (q.done) { var c = cid(q); if (c) doneIds[c] = 1; } });
    var haveCompleted = all.some(function (q) { return q.done; });
    return all.filter(function (q) {
      if (q.done) return false;
      if (anyFlag) return q.active === true;
      // no explicit active flag: an incomplete quest is active when its prerequisites are completed
      if (haveCompleted && questCatalog) {
        var c = cid(q); var prev = c ? questCatalog[c].prev : (Array.isArray(q.prev) ? q.prev : []);
        if (prev && prev.length) return prev.every(function (p) { return doneIds[idx.byId[qkey(p)] || p]; });
      }
      return true;
    });
  }
  function ownedCounts() {
    var byId = {}, byName = {};
    function addRaw(rawId, name, c) {
      var id = String(rawId || "").replace(/^api:/, "");
      if (id) byId[qkey(id)] = (byId[qkey(id)] || 0) + c;
      if (name) byName[qkey(name)] = (byName[qkey(name)] || 0) + c;
    }
    (live.stash || []).forEach(function (e) { var it = remoteItems[e.id] || {}; addRaw(e.id, it.name, e.c || 0); });
    var L = live.loadout;
    if (L) {
      var seen = [];
      [L.primary, L.secondary, L.shield].concat(L.quick || [], L.backpack || [], L.safe || []).forEach(function (e) {
        if (!e || seen.indexOf(e) >= 0) return; seen.push(e);
        var it = remoteItems[e.id] || {}; addRaw(e.id, it.name, e.c || 0);
      });
    }
    return { byId: byId, byName: byName };
  }
  function prettyId(id) { return String(id || "").replace(/[_-]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }).replace(/\bArc\b/g, "ARC"); }
  function questLootRows() {
    var idx = catalogIndex();
    var owned = ownedCounts();
    var rows = [], order = 0;
    activeQuestList().forEach(function (q) {
      var c = idx.byId[qkey(q.id)] || idx.byName[qkey(q.name)];
      var cat = c ? questCatalog[c] : null;
      var qname = (cat && cat.n) || q.name || prettyId(q.id);
      var reqs = q.required && q.required.length ? q.required : (cat ? cat.req : []);
      (reqs || []).forEach(function (r) {
        var itemId, need, nm, rar;
        if (Array.isArray(r)) { itemId = r[0]; need = Number(r[1]) || 1; nm = r[2]; rar = r[3]; }
        else if (isObj(r)) {
          var inner = pick(r, ["item"]);
          itemId = locStr(pick(r, ["itemId", "id", "slug"])) || (isObj(inner) ? locStr(pick(inner, ["id", "itemId"])) : "");
          need = Number(pick(r, ["quantity", "count", "amount", "required", "needed"])) || 1;
          nm = locStr(pick(r, ["name", "itemName"])) || (isObj(inner) ? locStr(pick(inner, ["name"])) : "");
          rar = normRar(pick(r, ["rarity"]) || (isObj(inner) ? pick(inner, ["rarity"]) : undefined));
        } else { itemId = String(r); need = 1; }
        if (!nm && cat) { (cat.req || []).forEach(function (cr) { if (qkey(cr[0]) === qkey(itemId)) { nm = cr[2]; rar = rar || cr[3]; } }); }
        if (!nm) nm = prettyId(itemId);
        var have = owned.byId[qkey(itemId)];
        if (have === undefined) have = owned.byName[qkey(nm)] || 0;
        rows.push({ itemId: itemId, name: nm, rar: rar || "common", quest: qname, need: need, have: have, ready: have >= need, order: order++ });
      });
    });
    rows.sort(function (a, b) { if (a.ready !== b.ready) return a.ready ? 1 : -1; return a.order - b.order; });
    return rows;
  }
  function questLootActive() { return showingLive() && !!live.questProgress; }

  // ---------- v1.1.4: Tracked Resources (replaces Raid Checklist) ----------
  var TRACK_DEFAULTS = [
    { id: "cable_stripper", name: "Cable Stripper", keep: 3, rar: "uncommon" },
    { id: "sheetmetal", name: "Sheet Metal", keep: 20, rar: "common" },
    { id: "steel_cable", name: "Steel Cable", keep: 3, rar: "rare" },
    { id: "hand_drill", name: "Hand Drill", keep: 0, rar: "rare" },
    { id: "advanced_mechanical_components", name: "Advanced Mechanical Components", keep: 0, rar: "rare" },
    { id: "heavy_gun_parts", name: "Heavy Gun Parts", keep: 0, rar: "rare" }
  ];
  var tracked = null;
  function trackKey() { return storageKey() + ":tracked"; }
  function loadTracked() {
    if (tracked) return tracked;
    try { var raw = localStorage.getItem(trackKey()); if (raw) { var a = JSON.parse(raw); if (Array.isArray(a)) tracked = a; } } catch (e) {}
    if (!tracked) tracked = JSON.parse(JSON.stringify(TRACK_DEFAULTS));
    tracked = tracked.filter(function (t) { return t && (t.id || t.name); }).map(function (t) { t.keep = Number(t.keep) > 0 ? Math.round(Number(t.keep)) : 0; if (!t.name) t.name = prettyId(t.id); return t; });
    return tracked;
  }
  function saveTracked() { try { localStorage.setItem(trackKey(), JSON.stringify(loadTracked())); } catch (e) {} }
  function manualOwned() {
    var byId = {}, byName = {};
    var p = state.presets[state.preset];
    [p.primary, p.secondary, p.shield].concat(p.quick || [], p.backpack || [], p.safe || []).forEach(function (e) {
      if (!e) return; var it = findItem(e.id); if (!it) return;
      byId[qkey(e.id)] = (byId[qkey(e.id)] || 0) + (e.c || 1);
      byName[qkey(it.name)] = (byName[qkey(it.name)] || 0) + (e.c || 1);
    });
    return { byId: byId, byName: byName };
  }
  function trackedRows() {
    var liveOk = !!(live.stash || live.loadout) && syncWanted();
    var owned = liveOk ? ownedCounts() : manualOwned();
    var rows = loadTracked().map(function (t, i) {
      var have = owned.byId[qkey(t.id)];
      if (have === undefined) have = owned.byName[qkey(t.name)];
      if (have === undefined && t.id) have = owned.byName[qkey(prettyId(t.id))];
      have = have || 0;
      var target = t.keep > 0;
      return { i: i, t: t, name: t.name, rar: t.rar || "common", have: have, keep: t.keep, target: target, missing: target && have < t.keep, done: target && have >= t.keep };
    });
    rows.sort(function (a, b) { if (a.missing !== b.missing) return a.missing ? -1 : 1; return a.i - b.i; });
    return { rows: rows, live: liveOk };
  }
  function trackedRowHtml(r) {
    var cls = "trow" + (r.missing ? " missing" : r.done ? " done" : " plain");
    var right = r.target
      ? '<span class="ct">' + (r.done ? '<span class="ck">✓</span> ' : "") + r.have + "<small> / " + r.keep + "</small></span>"
      : '<span class="pill' + (r.have ? "" : " zero") + '">×' + r.have + "</span>";
    return '<button class="' + cls + '" data-r="' + esc(r.rar) + '" data-track="' + r.i + '"><span class="nm">' + esc(r.name) + "</span>" + right + "</button>";
  }
  function renderTracked() {
    var res = trackedRows();
    var h2 = $("pCheck").querySelector("h2");
    var needed = res.rows.filter(function (r) { return r.missing; }).length;
    h2.innerHTML = 'Tracked Resources <span class="cnt tpill">' + (needed ? needed + " needed" : res.rows.length + " tracked") + '</span><button class="act" data-trackadd>+ Add</button>';
    var h = "";
    res.rows.forEach(function (r) { h += trackedRowHtml(r); });
    if (!h) h = '<div class="wempty">No tracked resources. Tap + Add.</div>';
    $("checkList").innerHTML = h;
    $("checkList").classList.add("tracked");
  }
  function openTrackedList() {
    var res = trackedRows();
    var h = '<div class="sheet"><div class="sh"><b>Tracked Resources</b><button class="x" data-close>✕</button></div><div class="sb"><div class="tlist">';
    res.rows.forEach(function (r) { h += trackedRowHtml(r); });
    h += '</div><div class="btnrow"><button class="btn pri" data-trackadd>+ Add</button><button class="btn" data-trackreset>Reset to defaults</button></div></div></div>';
    var ov = openOverlay(h);
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("button");
      if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
      if (!b) return;
      if (b.hasAttribute("data-track")) { closeOverlay(); return openTrackedEdit(Number(b.getAttribute("data-track"))); }
      if (b.hasAttribute("data-trackadd")) { closeOverlay(); return openTrackedPicker(); }
      if (b.hasAttribute("data-trackreset")) { tracked = JSON.parse(JSON.stringify(TRACK_DEFAULTS)); saveTracked(); closeOverlay(); toast("Tracked resources reset"); }
    });
  }
  function openTrackedEdit(i) {
    var t = loadTracked()[i];
    if (!t) return;
    var keep = t.keep || 0;
    function draw() {
      var h = '<div class="sheet"><div class="sh"><b>' + esc(t.name) + '</b><small>Tracked resource · keep amount</small><button class="x" data-close>✕</button></div><div class="sb">';
      h += '<div class="stepper"><button class="btn" data-tk="-1">−</button><span class="num">' + (keep ? keep : "None") + '</span><button class="btn" data-tk="1">+</button><button class="btn" data-tk="5">+5</button><span style="color:var(--muted)">' + (keep ? "Keep " + keep + " in stash" : "Plain tracked (no target)") + "</span></div>";
      h += '<div class="btnrow"><button class="btn pri" data-tksave>Save</button><button class="btn" data-tknone>No target</button><button class="btn dngr" data-tkdel>Remove</button></div></div></div>';
      var ov = openOverlay(h);
      ov.addEventListener("click", function (ev) {
        var b = ev.target.closest("button");
        if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
        if (!b) return;
        if (b.hasAttribute("data-tk")) { keep = Math.max(0, Math.min(9999, keep + Number(b.getAttribute("data-tk")))); return draw(); }
        if (b.hasAttribute("data-tknone")) { keep = 0; return draw(); }
        if (b.hasAttribute("data-tksave")) { t.keep = keep; saveTracked(); closeOverlay(); toast("Saved"); return; }
        if (b.hasAttribute("data-tkdel")) { loadTracked().splice(i, 1); saveTracked(); closeOverlay(); toast("Removed " + t.name); return; }
      });
    }
    draw();
  }
  var trackQuery = "";
  function trackedCandidates() {
    var out = [], seen = {};
    function add(id, name, rar) {
      var k = qkey(name || id); if (!k || seen[k]) return; seen[k] = 1;
      out.push({ id: id || k, name: name || prettyId(id), rar: rar || "common" });
    }
    TRACK_DEFAULTS.forEach(function (d) { add(d.id, d.name, d.rar); });
    (live.stash || []).forEach(function (e) { var it = remoteItems[e.id] || {}; add(String(e.id).replace(/^api:/, ""), it.name, it.rar); });
    LIB.concat(state.custom || []).forEach(function (it) { add(it.id, it.name, it.rar); });
    out.sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (trackQuery) { var q = qkey(trackQuery); out = out.filter(function (c) { return qkey(c.name).indexOf(q) >= 0; }); }
    return out;
  }
  function openTrackedPicker() {
    var cands = trackedCandidates();
    var have = {}; loadTracked().forEach(function (t) { have[qkey(t.id)] = 1; have[qkey(t.name)] = 1; });
    var h = '<div class="sheet"><div class="sh"><b>Add tracked resource</b><button class="x" data-close>✕</button></div><div class="sb"><div class="cats"><button class="btn' + (trackQuery ? " on" : "") + '" data-tracksearch>⌕ ' + (trackQuery ? esc(trackQuery) : "Search") + "</button>" + (trackQuery ? '<button class="btn" data-trackclear>✕ Clear</button>' : "") + "</div><div class=\"lib\">";
    cands.forEach(function (c, n) {
      var on = have[qkey(c.id)] || have[qkey(c.name)];
      h += '<button class="slot' + (on ? " packed" : "") + '" data-tpick="' + n + '" data-r="' + esc(c.rar) + '"><span class="k">' + (on ? "tracked" : "add") + '</span><span class="n">' + esc(c.name) + '</span><span class="rar"></span></button>';
    });
    if (!cands.length) h += '<div class="wempty">No items match.</div>';
    h += "</div></div></div>";
    var ov = openOverlay(h);
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("button");
      if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
      if (!b) return;
      if (b.hasAttribute("data-tracksearch")) { closeOverlay(); return openTrackSearch(); }
      if (b.hasAttribute("data-trackclear")) { trackQuery = ""; return openTrackedPicker(); }
      if (b.hasAttribute("data-tpick")) {
        var c = cands[Number(b.getAttribute("data-tpick"))];
        var ex = loadTracked().filter(function (t) { return qkey(t.id) === qkey(c.id) || qkey(t.name) === qkey(c.name); })[0];
        if (ex) { toast(c.name + " is already tracked"); return; }
        loadTracked().push({ id: c.id, name: c.name, keep: 0, rar: c.rar }); saveTracked(); closeOverlay();
        openTrackedEdit(loadTracked().length - 1);
      }
    });
  }
  function openTrackSearch() {
    var name = trackQuery;
    function draw() {
      var h = '<div class="sheet"><div class="sh"><b>Search items</b><button class="x" data-close>✕</button></div><div class="sb">';
      h += '<div class="kbin"><div class="txt">' + esc(name) + '<i></i></div><button class="btn pri" data-ok>Search</button></div><div class="kb">';
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").forEach(function (ch) { h += '<button class="btn" data-k="' + ch + '">' + ch + "</button>"; });
      h += '<button class="btn" data-k=" ">Space</button><button class="btn" data-k="back">⌫</button><button class="btn" data-k="clear">Clear</button></div></div></div>';
      var ov = openOverlay(h);
      ov.addEventListener("click", function (ev) {
        var b = ev.target.closest("button");
        if (ev.target === ov || (b && b.hasAttribute("data-close"))) { closeOverlay(); return openTrackedPicker(); }
        if (!b) return;
        if (b.hasAttribute("data-k")) { var ch = b.getAttribute("data-k"); if (ch === "back") name = name.slice(0, -1); else if (ch === "clear") name = ""; else if (name.length < 28) name += ch.toLowerCase(); return draw(); }
        if (b.hasAttribute("data-ok")) { trackQuery = name.trim(); closeOverlay(); return openTrackedPicker(); }
      });
    }
    draw();
  }
  function parseStash(data) {
    var d = Array.isArray(data) ? { items: data } : (isObj(data) ? data : {});
    var st = pick(d, ["stash"]);
    if (isObj(st) || Array.isArray(st)) d = Array.isArray(st) ? { items: st } : st;
    var list = normList(pick(d, ["items", "inventory", "slots"]));
    var out = [];
    list.forEach(function (x, i) {
      var e = normEntry(x, i);
      if (!e) return;
      var raw = isObj(x) ? x : {};
      var v = Number(pick(raw, ["value", "sellValue", "price"]));
      var sur = pick(raw, ["surplus"]);
      out.push({ id: e.id, c: e.c, slot: e.slot, value: v >= 0 && pick(raw, ["value", "sellValue", "price"]) !== undefined ? v : null, surplus: sur !== undefined ? Number(sur) : null });
    });
    var totals = pick(d, ["totals"]) || d;
    function num(n) { var v = pick(totals, n); return v !== undefined && isFinite(Number(v)) ? Number(v) : null; }
    var meta = { stacks: num(["stacks", "stackCount", "usedSlots"]), capacity: num(["capacity", "totalSlots", "maxSlots"]), freeSlots: num(["freeSlots"]), stashValue: num(["stashValue", "totalValue"]) };
    var pg = pick(d, ["pagination", "paging"]);
    meta.pages = pg && Number(pick(pg, ["totalPages", "pages"])) || (Number(pick(d, ["totalPages"])) || 1);
    return { items: out, meta: meta };
  }
  function stashTotalPages(js, meta) {
    var best = meta && Number(meta.pages) > 0 ? Number(meta.pages) : 1;
    function look(o) {
      if (!isObj(o)) return;
      var v = Number(pick(o, ["totalPages", "pages", "pageCount", "lastPage"]));
      if (isFinite(v) && v > best) best = v;
      ["pagination", "paging", "meta", "data", "stash"].forEach(function (k) { if (isObj(o[k])) { var w = Number(pick(o[k], ["totalPages", "pages", "pageCount", "lastPage"])); if (isFinite(w) && w > best) best = w; } });
    }
    look(js);
    return Math.floor(best);
  }
  // v1.2.7: hideout progress. Docs: GET /api/v2/user/hideout (hideout:read) -> { data, meta }.
  // The exact data shape isn't documented, so accept the common shapes: a map of module id -> level,
  // an array of { id/moduleId, level/currentLevel }, or either nested under levels/modules/hideout.
  function parseHideout(js) {
    var d = payload(js);
    var out = {};
    function lvlOf(v) {
      if (typeof v === "number" && isFinite(v)) return v;
      if (typeof v === "string" && v.trim() !== "" && isFinite(Number(v))) return Number(v);
      if (isObj(v)) {
        var l = pick(v, ["level", "currentLevel", "current_level", "lvl", "moduleLevel", "upgradeLevel"]);
        if (l !== undefined && isFinite(Number(l))) return Number(l);
      }
      return null;
    }
    function idOf(v) {
      if (!isObj(v)) return "";
      var id = pick(v, ["moduleId", "module_id", "id", "slug", "key", "module", "hideoutModuleId"]);
      if (isObj(id)) id = pick(id, ["id", "slug", "moduleId"]);
      return String(id || "").toLowerCase().replace(/[\s-]+/g, "_");
    }
    function walk(x, depth) {
      if (x == null || depth > 4) return;
      if (Array.isArray(x)) { x.forEach(function (e) { var id = idOf(e), l = lvlOf(e); if (id && l !== null) out[id] = l; }); return; }
      if (!isObj(x)) return;
      var nested = ["levels", "modules", "hideout", "hideoutModules", "hideout_modules", "progress", "stations"];
      var handledNested = false;
      nested.forEach(function (k) { if (x[k] !== undefined && (isObj(x[k]) || Array.isArray(x[k]))) { handledNested = true; walk(x[k], depth + 1); } });
      if (handledNested && Object.keys(out).length) return;
      Object.keys(x).forEach(function (k) {
        if (nested.indexOf(k) >= 0) return;
        var l = lvlOf(x[k]);
        if (l !== null) out[k.toLowerCase().replace(/[\s-]+/g, "_")] = l;
      });
    }
    walk(d, 0);
    return out;
  }
  function parseQuests(data) {
    var list = Array.isArray(data) ? data : normList(pick(data, ["quests", "items"]));
    return list.map(function (q) {
      if (!isObj(q)) return { name: String(q), trader: "" };
      var inner = pick(q, ["quest"]);
      var name = locStr(pick(q, ["name", "title"])) || (isObj(inner) ? locStr(pick(inner, ["name", "title"])) : "");
      var done = pick(q, ["completed", "isCompleted", "done"]);
      var trader = locStr(pick(q, ["trader", "giver"])) || (isObj(inner) ? locStr(pick(inner, ["trader"])) : "");
      if (isObj(trader) || Array.isArray(trader)) trader = "";
      return { name: name || "", trader: trader, done: done === true };
    }).filter(function (q) { return q.name && !q.done; });
  }

  // v1.2.9: user projects progress. Docs: GET /api/v2/user/projects (projects:read) -> { data, meta }.
  // Defensive parser accepting map or array shapes, integer or array completedPhases, and optional per-item progress.
  function parseProjects(raw) {
    var d = payload(raw);
    var byId = {};
    function normId(k) { return String(k || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""); }
    function addOne(idKey, v) {
      if (v === null || v === undefined) return;
      if (typeof v === "number" && isFinite(v)) {
        var nk0 = normId(idKey);
        if (nk0) byId[nk0] = { id: idKey || nk0, phasesDone: Math.max(0, Math.floor(v)), currentPhase: Math.max(1, Math.floor(v) + 1), completed: false, remainingByItem: null };
        return;
      }
      if (!isObj(v)) return;
      var id = String(pick(v, ["projectId", "project_id", "id", "slug", "key"]) || idKey || "").trim();
      if (!id) return;
      var key = normId(id);
      var name = pick(v, ["name", "title"]);
      if (isObj(name)) name = name.en || name["en-US"] || "";
      var cp = pick(v, ["completedPhases", "completed_phases", "phasesDone", "phases_done", "completedSteps"]);
      var phasesDone = 0;
      if (Array.isArray(cp)) phasesDone = cp.length;
      else if (typeof cp === "number" && isFinite(cp)) phasesDone = Math.max(0, Math.floor(cp));
      else if (Array.isArray(v.phases)) {
        v.phases.forEach(function (ph) { if (ph && (ph.completed || ph.done || ph.status === "completed")) phasesDone++; });
      }
      var phasesTotal = Number(pick(v, ["phasesTotal", "phases_total", "totalPhases", "total_phases"])) || (Array.isArray(v.phases) ? v.phases.length : 0);
      var curPhase = Number(pick(v, ["currentPhase", "current_phase", "activePhase", "phase"])) || 0;
      if (!curPhase && phasesDone >= 0) curPhase = phasesDone + 1;
      if (!phasesDone && curPhase > 1) phasesDone = curPhase - 1;
      var completed = !!(pick(v, ["completed", "isCompleted", "done"]) || (phasesTotal > 0 && phasesDone >= phasesTotal));
      var running = pick(v, ["running", "active", "enabled"]);
      var history = !!pick(v, ["history", "archived", "disabled", "expired"]);
      if (running === false) history = true;
      var rem = null;
      var itemLists = [pick(v, ["remainingItems", "remaining_items", "neededItems", "needed_items", "items", "requirements"])];
      if (Array.isArray(v.phases)) {
        v.phases.forEach(function (ph) {
          if (!ph || !isObj(ph)) return;
          var pn = Number(ph.phase || ph.step || ph.number) || 0;
          if (pn === curPhase) {
            var pi = pick(ph, ["remainingItems", "neededItems", "items", "requirements", "contributions"]);
            if (pi) itemLists.push(pi);
          }
        });
      }
      itemLists.forEach(function (list) {
        if (!list) return;
        if (Array.isArray(list)) {
          list.forEach(function (it) {
            if (!isObj(it)) return;
            var iid = String(pick(it, ["itemId", "item_id", "id", "slug"]) || "");
            if (!iid) return;
            var need = pick(it, ["remaining", "stillNeeded", "still_needed", "needed", "missing"]);
            var req = pick(it, ["required", "quantity", "total"]);
            var turned = pick(it, ["submitted", "turnedIn", "turned_in", "contributed", "progress", "current"]);
            var val = null;
            if (typeof need === "number" && isFinite(need)) val = Math.max(0, need);
            else if (typeof req === "number" && typeof turned === "number" && isFinite(req) && isFinite(turned)) val = Math.max(0, req - turned);
            else if (it.completed === true || it.done === true) val = 0;
            if (val !== null) { if (!rem) rem = {}; rem[iid] = val; }
          });
        } else if (isObj(list)) {
          Object.keys(list).forEach(function (ik) {
            var val = list[ik];
            if (typeof val === "number" && isFinite(val)) { if (!rem) rem = {}; rem[ik] = Math.max(0, val); }
          });
        }
      });
      byId[key] = {
        id: id,
        name: name ? String(name) : "",
        phasesDone: phasesDone,
        phasesTotal: phasesTotal,
        currentPhase: curPhase,
        currentPhaseName: String(pick(v, ["currentPhaseName", "current_phase_name"]) || ""),
        completed: completed,
        running: running !== false && !history,
        history: history,
        remainingByItem: rem,
        updatedAt: String(pick(v, ["updated", "updatedAt", "updated_at"]) || "")
      };
    }
    function walk(x) {
      if (!x) return;
      if (Array.isArray(x)) { x.forEach(function (el) { addOne("", el); }); return; }
      if (!isObj(x)) return;
      var nested = ["projects", "userProjects", "user_projects", "progress", "items", "data"];
      for (var i = 0; i < nested.length; i++) {
        if (x[nested[i]] !== undefined && (Array.isArray(x[nested[i]]) || isObj(x[nested[i]]))) { walk(x[nested[i]]); return; }
      }
      Object.keys(x).forEach(function (k) {
        if (k === "meta" || k === "pagination" || k === "syncedAt" || k === "version") return;
        addOne(k, x[k]);
      });
    }
    walk(d);
    return { byId: byId };
  }

  function apiGet(path) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
    var opts = { method: "GET", headers: { "X-App-Key": settings.appKey, "Authorization": "Bearer " + settings.userKey, "Accept": "application/json" }, cache: "no-store" };
    if (ctrl) opts.signal = ctrl.signal;
    // v1.2.5: ARC Tracker answers carry "cache-control: private, max-age=60"; the unique _ts
    // query defeats any HTTP cache (iCUE's Qt WebEngine) even if it ignores cache: "no-store".
    var url = API_BASE + path + (path.indexOf("?") >= 0 ? "&" : "?") + "_ts=" + Date.now();
    return fetch(url, opts).then(function (res) {
      return res.text().then(function (txt) {
        clearTimeout(to);
        var js = null; try { js = txt ? JSON.parse(txt) : null; } catch (e) { js = null; }
        var h = function (n) { try { return res.headers && res.headers.get(n); } catch (e) { return null; } };
        return { status: res.status, ok: res.ok, json: js, rlReset: h("X-RateLimit-Reset"), rlRemaining: h("X-RateLimit-Remaining"), retryAfter: h("Retry-After") };
      });
    }, function (err) { clearTimeout(to); return { status: 0, ok: false, json: null, netErr: err }; });
  }
  function classify(r) {
    if (r.status === 0) return { code: "offline", label: "OFFLINE" };
    if (r.status === 401) return { code: "auth", label: "AUTH ERROR" };
    if (r.status === 403) return { code: "scope", label: "NO ACCESS" };
    if (r.status === 404) return { code: "nodata", label: "NO DATA" };
    if (r.status === 429) return { code: "rate", label: "RATE LIMITED" };
    if (r.status >= 500) return { code: "server", label: "SERVER ERROR" };
    if (!r.ok || !r.json || r.json.error) return { code: "error", label: "SYNC ERROR" };
    return null;
  }
  function payload(js) { return js && js.data !== undefined ? js.data : js; }

  // v1.2.5: rate-limit guard.
  //  - A manual Sync tap always fetches loadout + stash + quests immediately.
  //  - Background syncs pause while the page is hidden.
  //  - Uses X-RateLimit-Remaining: background syncs stop early (below RL_BG_RESERVE) so a manual
  //    Sync tap always has budget left; after a 429 everything waits until X-RateLimit-Reset.
  //  - Worst case per hour stays <= 500 (the documented default limit per app).
  var RL_BG_RESERVE = 20;
  var rl = { remaining: null, resetAt: 0, blockedUntil: 0, lowBudget: false };
  var bgTick = 0, lastStashQuestsAt = 0;
  var pendingManual = false;
  function noteRate(r) {
    if (!r || r.skipped) return;
    if (r.rlRemaining != null && r.rlRemaining !== "" && isFinite(Number(r.rlRemaining))) rl.remaining = Number(r.rlRemaining);
    if (r.rlReset != null && r.rlReset !== "" && isFinite(Number(r.rlReset))) { var t = Number(r.rlReset); rl.resetAt = t < 1e12 ? t * 1000 : t; }
    if (r.status === 429) {
      var until = rl.resetAt > Date.now() ? rl.resetAt : 0;
      if (!until && r.retryAfter && isFinite(Number(r.retryAfter))) until = Date.now() + Number(r.retryAfter) * 1000;
      rl.blockedUntil = until || (Date.now() + 60000);
    }
  }
  function rlResetPassed() { if (rl.resetAt && Date.now() >= rl.resetAt) { rl.remaining = null; rl.lowBudget = false; if (rl.blockedUntil && Date.now() >= rl.blockedUntil) rl.blockedUntil = 0; return true; } return false; }
  function syncNow(manualTap) {
    if (!syncWanted()) { render(); return Promise.resolve(); }
    if (live.syncing) { if (manualTap) pendingManual = true; return Promise.resolve(); }
    rlResetPassed();
    var now = Date.now();
    if (!manualTap && document.hidden) return Promise.resolve();
    if (rl.blockedUntil && now < rl.blockedUntil) {
      live.error = { code: "rate", label: "RATE LIMITED" };
      if (manualTap) toast("RATE LIMITED");
      render(); return Promise.resolve();
    }
    // Which endpoints this background tick fetches.
    // Budget model: 500 req/hr per app. Each request costs 1.
    //  - interval >= 30s: full sync every tick (30s => 360/hr).
    //  - interval 15s: loadout every tick (240/hr) + stash & quests every 2nd tick (120 + 120/hr) = 480/hr.
    //    EXCEPTION: if the rate-limit headers show spare budget for the rest of the window
    //    (>= 3 requests per remaining 15s tick + reserve), stash & quests are fetched every tick too,
    //    so stash changes show up within 15s instead of 30s.
    var wantStash = true, wantQuests = true, wantHideout = true;
    var wantProjects = true;
    if (!manualTap) {
      bgTick++;
      // v1.2.7 hideout: every 6th background tick (plus the first tick of a session).
      wantHideout = bgTick % 6 === 1;
      if (settings.interval <= 20) {
        var spare = false;
        if (rl.remaining != null && rl.resetAt > now) {
          var ticksLeft = Math.max(1, (rl.resetAt - now) / (settings.interval * 1000));
          spare = (rl.remaining - RL_BG_RESERVE) / ticksLeft >= 3;
        }
        var periodic = bgTick % 2 === 1 || !live.stash || (now - lastStashQuestsAt >= 30000);
        wantStash = periodic; // v1.2.7: spare-budget exception removed so hideout fits under 480/hr
        wantQuests = wantStash;
        // Budget with hideout (500 req/hr app limit, keep <= 480):
        //  - hideout tick (every 6th): fetch hideout, skip stash + quests this tick.
        //  - the "spare budget" exception no longer adds stash + quests to every tick.
        //  Per 6 ticks (90s, 40 groups/hr): loadout 6 + stash 2 + quests 2 + hideout 1 = 11 -> 440/hr.
        if (wantHideout) { wantStash = false; wantQuests = false; }
      }
      // v1.1.7 projects: fetched on the same ticks as hideout (manual sync always fetches it).
      // Budget at 15s: per 6 ticks loadout 6 + stash 2 + quests 2 + hideout 1 + projects 1 = 12 -> 480/hr.
      wantProjects = wantHideout;
      if (wantStash) lastStashQuestsAt = now;
    }
    if (!manualTap && rl.remaining != null && rl.remaining < (wantStash ? 3 : 1) + (wantHideout ? 1 : 0) + (wantProjects ? 1 : 0) + 2) {
      rl.lowBudget = true;
      live.error = { code: "rate", label: "RATE LIMITED" };
      render(); return Promise.resolve();
    }
    var full = wantStash;
    var seq = ++syncSeq;
    live.syncing = true; render();
    return Promise.all([
      apiGet("/api/v2/user/loadout?locale=en"),
      wantStash ? apiGet("/api/v2/user/stash?locale=en&page=1&per_page=500&sort=slot") : Promise.resolve(null),
      wantQuests ? apiGet("/api/v2/user/quests?locale=en") : Promise.resolve(null),
      wantHideout ? apiGet("/api/v2/user/hideout?locale=en") : Promise.resolve(null),
      wantProjects ? apiGet("/api/v2/user/projects?locale=en") : Promise.resolve(null)
    ]).then(function (rs) {
      if (seq !== syncSeq) return;
      var lo = rs[0], st = rs[1], qu = rs[2], ho = rs[3], pr = rs[4];
      rs.forEach(noteRate);
      var loErr = classify(lo), stErr = wantStash ? classify(st) : null, quErr = wantQuests ? classify(qu) : null;
      // stash pagination (more than 500 stacks)
      var chain = Promise.resolve();
      var stashAcc = null, meta = null;
      if (wantStash && !stErr) {
        try { var ps = parseStash(payload(st.json)); stashAcc = ps.items; meta = ps.meta; } catch (e) { stErr = { code: "parse", label: "DATA ERROR" }; }
        // v1.2.7: totalPages may live in resp.meta, resp.data, resp.data.pagination or resp.pagination.
        var tp = stashTotalPages(st.json, meta);
        if (meta && tp > 1) meta.pages = tp;
        var pages = Math.min(6, tp > 1 ? tp : 1);
        for (var pg = 2; pg <= pages; pg++) (function (n) {
          chain = chain.then(function () { return apiGet("/api/v2/user/stash?locale=en&page=" + n + "&per_page=500&sort=slot"); }).then(function (r) {
            noteRate(r);
            if (!classify(r)) { try { stashAcc = stashAcc.concat(parseStash(payload(r.json)).items); } catch (e) {} }
          });
        })(pg);
      }
      return chain.then(function () {
        if (seq !== syncSeq) return;
        live.syncing = false;
        var got = false;
        if (!loErr) { try { live.loadout = parseLoadout(payload(lo.json)); got = true; } catch (e) { loErr = { code: "parse", label: "DATA ERROR" }; } }
        if (wantStash && !stErr && stashAcc) { live.stash = stashAcc; live.stashMeta = meta; got = true; }
        if (wantStash) live.stashError = stErr ? stErr.label : null;
        if (wantQuests && !quErr) { try { live.questProgress = parseQuestProgress(payload(qu.json)); live.quests = incompleteQuests(); } catch (e) { quErr = { code: "parse", label: "DATA ERROR" }; } }
        if (wantHideout && ho) {
          var hoErr = classify(ho);
          if (!hoErr) { try { var hp = parseHideout(ho.json); if (Object.keys(hp).length) { live.hideout = hp; live.hideoutAt = Date.now(); } live.hideoutError = null; } catch (e) { live.hideoutError = "DATA ERROR"; } }
          else live.hideoutError = hoErr.label;
          // hideout failures never override the main sync status (e.g. key without hideout:read scope)
        }
        if (wantProjects && pr) {
          var prErr = classify(pr);
          if (!prErr) {
            try {
              var pp = parseProjects(pr.json);
              live.projects = pp;
              live.projectsAt = Date.now();
              live.projectsError = null;
              live.projectsErrorCode = null;
            } catch (e) {
              live.projectsError = "DATA ERROR";
              live.projectsErrorCode = "parse";
            }
          } else {
            live.projectsError = prErr.label;
            live.projectsErrorCode = prErr.code;
          }
          // projects failures (e.g. 403 missing projects:read scope) never override main sync status
          saveLive();
        }
        // status: surface the first real failure of loadout, stash or quests (404 "no data" on one
        // endpoint alone is not an error if another endpoint returned data)
        var errs = [loErr, stErr, quErr].filter(function (e) { return e && e.code !== "nodata"; });
        var err = errs.length ? errs[0] : null;
        if (!err && !got && !loErr) err = null;
        if (!err && loErr && !got) err = loErr;
        live.error = err;
        if (got && !err) { live.syncedAt = Date.now(); saveLive(); }
        else if (got) { saveLive(); }
        if (manualTap) toast(err ? err.label : "Synced with ARC Tracker");
        render();
        if (pendingManual) { pendingManual = false; setTimeout(function () { syncNow(true); }, 0); }
      });
    }, function () { if (seq !== syncSeq) return; live.syncing = false; live.error = { code: "offline", label: "OFFLINE" }; render(); if (pendingManual) { pendingManual = false; setTimeout(function () { syncNow(true); }, 0); } });
  }
  function scheduleSync() {
    var want = syncWanted();
    var k = want ? [settings.appKey, settings.userKey, settings.interval].join("|") : "";
    if (k === syncTimerKey) return;
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    syncTimerKey = k;
    syncSeq++; live.syncing = false; bgTick = 0; lastStashQuestsAt = 0;
    if (!want) { live.error = null; return; }
    syncNow(false);
    syncTimer = setInterval(function () { if (!document.hidden) syncNow(false); }, settings.interval * 1000);
  }
  // v1.2.5: sync right away when the widget becomes visible again (no waiting for the next tick).
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && syncWanted() && syncTimer) syncNow(false);
  });

  function ago(ts) {
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return s + "s ago";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    return Math.floor(s / 86400) + "d ago";
  }
  function agoShort(ts) {
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return s + "S";
    if (s < 3600) return Math.floor(s / 60) + "M";
    if (s < 86400) return Math.floor(s / 3600) + "H";
    return Math.floor(s / 86400) + "D";
  }
  function syncStatus() {
    if (settings.source === "manual") return { t: "MANUAL", c: "manual" };
    if (!keysSet()) return settings.source === "live" ? { t: "ADD KEYS", c: "warn" } : { t: "MANUAL", c: "manual" };
    if (live.syncing) return { t: "SYNCING…", c: "busy" };
    if (live.error) return { t: live.error.label + (live.loadout || live.stash ? " · CACHED" : ""), c: "err" };
    if (live.syncedAt) return { t: "SYNCED " + agoShort(live.syncedAt), c: "ok" };
    return { t: "WAITING", c: "busy" };
  }
  function renderSync() {
    var pill = $("syncPill"), btn = $("syncNow");
    if (!pill) return;
    var s = syncStatus();
    // v1.2.7: one combined tappable Sync pill (status + refresh), replaces pill + Sync button.
    var tap = syncWanted();
    var html = (tap ? '<span class="ci' + (live.syncing ? " spin" : "") + '">↻</span>' : "") + '<span class="cdot"></span><span class="stxt">' + esc(s.t) + "</span>";
    if (pill.innerHTML !== html) pill.innerHTML = html;
    pill.className = "syncpill " + s.c + (tap ? " combo" : "");
    if (tap) { pill.setAttribute("data-sync", ""); pill.setAttribute("role", "button"); pill.title = "Tap to sync loadout, stash, quests and workshop" + (live.syncedAt ? " · last sync " + new Date(live.syncedAt).toLocaleTimeString() : ""); }
    else { pill.removeAttribute("data-sync"); pill.removeAttribute("role"); pill.title = ""; }
    if (btn) btn.classList.add("hidden");
    var lv = showingLive();
    body.setAttribute("data-live", lv ? "1" : "0");
    body.setAttribute("data-sync", syncWanted() ? "1" : "0");
    var ph = "";
    if (lv) {
      ph = '<button class="chip on" data-livechip>ARC Tracker · Live</button><button class="chip" data-manualview>Manual presets</button>';
    } else {
      PRESET_ORDER.forEach(function (k) {
        ph += '<button class="chip' + (state.preset === k ? " on" : "") + '" data-preset="' + k + '">' + esc(PRESET_DEFS[k].name) + "</button>";
      });
      if (syncWanted() && live.loadout) ph += '<button class="chip live" data-liveview>Live</button>';
    }
    $("presets").innerHTML = ph;
  }

  // ---- stash view ----
  function ensureStashPanel() {
    if ($("pStash")) return;
    var sec = document.createElement("section");
    sec.className = "panel"; sec.id = "pStash";
    sec.innerHTML = '<h2>Stash <span class="cnt" id="stashCnt"></span><span class="stashnote" id="stashNote"></span></h2>' +
      '<div class="pbody stashbody"><div class="stashside"><div class="cats stashcats" id="stashCats"></div><div class="stashsum" id="stashSum"></div><div class="quests" id="stashQuests"></div></div>' +
      '<div class="stashmain"><div class="stashgrid" id="stashGrid"></div><div class="stashpager" id="stashPager"></div></div></div>';
    document.querySelector(".main").appendChild(sec);
  }
  var STASH_CATS = [["all", "All"], ["weapon", "Weapons"], ["shield", "Shields"], ["augment", "Augments"], ["ammo", "Ammo"], ["quick", "Quick Use"], ["material", "Materials"], ["other", "Other"]];
  function stashFiltered() {
    var arr = live.stash || [];
    var q = stashQuery.toLowerCase();
    return arr.filter(function (e) {
      var it = findItem(e.id); if (!it) return false;
      if (stashCat !== "all" && it.cat !== stashCat) return false;
      if (q && it.name.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function fmtNum(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function renderStash() {
    ensureStashPanel();
    var arr = live.stash || [], m = live.stashMeta || {};
    var total = arr.reduce(function (t, e) { return t + e.c; }, 0);
    $("stashCnt").textContent = (m.stacks !== null && m.stacks !== undefined ? m.stacks : arr.length) + (m.capacity ? " / " + m.capacity : "") + " stacks";
    $("stashNote").textContent = live.stashError ? live.stashError + (arr.length ? " · showing cached stash" : "") : (live.syncedAt ? "Synced " + ago(live.syncedAt) : "");
    var ch = "";
    STASH_CATS.forEach(function (c) { ch += '<button class="btn' + (stashCat === c[0] ? " on" : "") + '" data-stashcat="' + c[0] + '">' + c[1] + "</button>"; });
    if (stashQuery) ch += '<button class="btn" data-stashclear>✕ Clear</button>';
    $("stashCats").innerHTML = ch;
    var sh = '<div class="stile"><span>Items</span><b>' + fmtNum(total) + "</b></div>";
    if (m.freeSlots !== null && m.freeSlots !== undefined) sh += '<div class="stile"><span>Free slots</span><b>' + fmtNum(m.freeSlots) + "</b></div>";
    if (m.stashValue !== null && m.stashValue !== undefined) sh += '<div class="stile"><span>Stash value</span><b>' + fmtNum(m.stashValue) + "</b></div>";
    $("stashSum").innerHTML = sh;
    var qh = "";
    if (live.quests && live.quests.length) {
      qh = '<div class="sub">Incomplete quests · ' + live.quests.length + '</div><div class="qlist">';
      live.quests.forEach(function (q) { qh += '<div class="qrow"><b>' + esc(q.name) + "</b>" + (q.trader ? "<small>" + esc(q.trader) + "</small>" : "") + "</div>"; });
      qh += "</div>";
    }
    $("stashQuests").innerHTML = qh;
    var f = stashFiltered();
    var g = $("stashGrid");
    if (!f.length) { g.innerHTML = '<div class="wempty">' + (arr.length ? "No stash items match this filter." : (syncWanted() ? "No stash data yet. Tap Sync to load your ARC Tracker stash." : 'Add your ARC Tracker App Key &amp; User Key in Settings to sync your live stash.<br><button type="button" class="ob-btn" style="margin-top:12px" data-opensettings>Connect ARC Tracker Keys</button>')) + "</div>"; $("stashPager").innerHTML = ""; return; }
    var rect = g.parentElement.getBoundingClientRect();
    var u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--u")) || 10;
    var cols = Math.max(2, Math.floor((rect.width - u * 1.4) / (u * 14)));
    var rows = Math.max(1, Math.floor((rect.height - u * 4.6) / (u * 5.8)));
    var per = cols * rows;
    var pages = Math.ceil(f.length / per);
    if (stashPage >= pages) stashPage = pages - 1;
    if (stashPage < 0) stashPage = 0;
    var slice = f.slice(stashPage * per, stashPage * per + per);
    g.style.gridTemplateColumns = "repeat(" + cols + ",1fr)";
    g.style.gridTemplateRows = "repeat(" + rows + ",1fr)";
    var h = "";
    slice.forEach(function (e) {
      var it = findItem(e.id);
      h += '<button class="slot" data-r="' + esc(it.rar) + '" data-stashitem="' + esc(e.id) + '" data-c="' + e.c + '"><span class="k">' + esc(it.type || it.cat) + '</span><span class="n">' + esc(it.name) + '</span><span class="rar"></span>' + (e.c > 1 ? '<span class="q">×' + fmtNum(e.c) + "</span>" : "") + "</button>";
    });
    g.innerHTML = h;
    $("stashPager").innerHTML = pages > 1 ? '<button class="btn" data-stashpg="-1">‹ Prev</button><span>' + (stashPage + 1) + " / " + pages + " · " + f.length + ' shown</span><button class="btn" data-stashpg="1">Next ›</button>' : "";
  }
  var _renderStashV115 = renderStash;
  renderStash = function () { _renderStashV115(); renderStashV2(); };
  function openStashItem(id, c) {
    var it = findItem(id); if (!it) return;
    var e = (live.stash || []).filter(function (x) { return x.id === id && String(x.c) === String(c); })[0] || (live.stash || []).filter(function (x) { return x.id === id; })[0] || { c: 1 };
    var extra = (e.value !== null && e.value !== undefined ? " · " + fmtNum(e.value) + " each" : "") + (e.surplus ? " · " + fmtNum(e.surplus) + " surplus" : "");
    var h = '<div class="sheet"><div class="sh"><b>' + esc(it.name) + "</b><small>Stash · " + esc(it.rar) + " · " + (it.w || 0) + " kg each" + esc(extra) + '</small><button class="x" data-close>✕</button></div><div class="sb">' +
      '<div class="stepper"><span class="num">×' + fmtNum(e.c) + '</span><span style="color:var(--muted)">Total ' + ((it.w || 0) * e.c).toFixed(1) + " kg</span></div>" +
      '<div class="btnrow"><button class="btn pri" data-addwishid="' + esc(id) + '">+ Add to Loot List</button></div></div></div>';
    var ov = openOverlay(h);
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("button");
      if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
      if (b && b.hasAttribute("data-addwishid")) {
        var wl = P().wishlist; var ex = wl.filter(function (w) { return w.id === id; })[0];
        if (!ex) wl.push({ id: id, t: 1, h: 0 });
        saveState(); toast("Added to Loot List"); return closeOverlay();
      }
    });
  }
  function openLiveSlot(zone, idx) {
    var e = zone === "augment" ? null : getEntry(zone, idx);
    var it = zone === "augment" ? { name: P().augName || aug()[0], rar: "", w: 0 } : (e ? findItem(e.id) : null);
    var h = '<div class="sheet"><div class="sh"><b>' + esc(it ? it.name : "Empty") + "</b><small>" + esc(ZONE_LABEL[zone] || zone) + (it && it.rar ? " · " + esc(it.rar) + " · " + (it.w || 0) + " kg each" : "") + '</small><button class="x" data-close>✕</button></div><div class="sb">' +
      (it && e ? '<div class="stepper"><span class="num">×' + e.c + '</span><span style="color:var(--muted)">Total ' + ((it.w || 0) * e.c).toFixed(1) + " kg</span></div>" : "") +
      '<div class="livenote">Synced from ARC Tracker (read-only). Tap <b>Manual presets</b> in the header to edit your manual loadouts.</div></div></div>';
    var ov = openOverlay(h);
    ov.addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (ev.target === ov || (b && b.hasAttribute("data-close"))) closeOverlay(); });
  }

  // ---------- overlays ----------
  var overlay = null;
  function closeOverlay() { if (overlay) { overlay.remove(); overlay = null; } render(); }
  // v1.0.6: an overlay that is not visible in the viewport (e.g. left over off-screen) must not swallow taps.
  function overlayOnScreen() {
    if (!overlay || !overlay.isConnected) { overlay = null; return false; }
    var cs = getComputedStyle(overlay);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    var r = overlay.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
  }
  function openOverlay(html) {
    closeOverlay();
    overlay = document.createElement("div");
    overlay.className = "overlay";
    overlay.innerHTML = html;
    $("app").appendChild(overlay);
    return overlay;
  }
  function toast(msg) {
    var t = document.createElement("div");
    t.className = "toast"; t.textContent = msg;
    $("app").appendChild(t);
    setTimeout(function () { t.remove(); }, 1600);
  }

  function getEntry(zone, idx) {
    var p = P();
    if (zone === "quick" || zone === "backpack" || zone === "safe") return p[zone][idx];
    return p[zone];
  }
  function setEntry(zone, idx, val) {
    var p = P();
    if (zone === "quick" || zone === "backpack" || zone === "safe") p[zone][idx] = val;
    else p[zone] = val;
    saveState();
  }
  var ZONE_LABEL = { primary: "Primary Weapon", secondary: "Secondary Weapon", shield: "Shield", quick: "Quick Use", backpack: "Backpack", safe: "Safe Pocket", augment: "Augment" };
  function zoneCats(zone) {
    if (zone === "primary" || zone === "secondary") return ["weapon"];
    if (zone === "shield") return ["shield"];
    if (zone === "quick") return ["medical", "throwable", "gadget"];
    return null;
  }

  function openSlot(zone, idx) {
    if (zone === "augment") return openAugment();
    var e = getEntry(zone, idx);
    var it = e ? findItem(e.id) : null;
    if (!it) return openLibrary({ zone: zone, idx: idx });
    var stackable = it.stack > 1 || e.c > 1 || zone === "backpack" || zone === "quick" || zone === "safe";
    var h = '<div class="sheet"><div class="sh"><b>' + esc(it.name) + "</b><small>" + esc(ZONE_LABEL[zone]) + " · " + esc(it.rar) + " · " + (it.w || 0) + ' kg each</small><button class="x" data-close>✕</button></div><div class="sb">';
    if (stackable) h += '<div class="stepper"><button class="btn" data-cnt="-1">−</button><span class="num">' + e.c + '</span><button class="btn" data-cnt="1">+</button><button class="btn" data-cnt="10">+10</button><span style="color:var(--muted)">Total ' + ((it.w || 0) * e.c).toFixed(1) + " kg</span></div>";
    h += '<div class="btnrow">';
    h += '<button class="btn' + (e.packed ? " on" : "") + '" data-packed>' + (e.packed ? "✓ Packed" : "Mark packed") + "</button>";
    h += '<button class="btn pri" data-swap>Swap item</button>';
    if (zone !== "backpack" && zone !== "safe") h += '<button class="btn" data-tosafe>Move to Safe Pocket</button>';
    if (zone !== "backpack") h += '<button class="btn" data-tobag>Move to Backpack</button>';
    h += '<button class="btn dngr" data-remove>Remove</button>';
    h += "</div></div></div>";
    var ov = openOverlay(h);
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("button");
      if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
      if (!b) return;
      var cur = getEntry(zone, idx);
      if (!cur) return closeOverlay();
      if (b.hasAttribute("data-cnt")) { cur.c = Math.max(1, Math.min(999, cur.c + Number(b.getAttribute("data-cnt")))); saveState(); return openSlot(zone, idx); }
      if (b.hasAttribute("data-packed")) { cur.packed = !cur.packed; saveState(); return openSlot(zone, idx); }
      if (b.hasAttribute("data-swap")) return openLibrary({ zone: zone, idx: idx });
      if (b.hasAttribute("data-remove")) { setEntry(zone, idx, null); return closeOverlay(); }
      if (b.hasAttribute("data-tosafe") || b.hasAttribute("data-tobag")) {
        var dest = b.hasAttribute("data-tosafe") ? "safe" : "backpack";
        var arr = P()[dest];
        var free = arr.indexOf(null);
        if (!arr.length) { toast("No safe pocket on this augment"); return; }
        if (free < 0) { toast(ZONE_LABEL[dest] + " is full"); return; }
        arr[free] = cur; setEntry(zone, idx, null); toast("Moved to " + ZONE_LABEL[dest]); return closeOverlay();
      }
    });
  }

  function openAugment() {
    var h = '<div class="sheet"><div class="sh"><b>Augment</b><small>Sets backpack, quick use, safe pocket and weight limit</small><button class="x" data-close>✕</button></div><div class="sb"><div class="lib">';
    Object.keys(AUGMENTS).forEach(function (k) {
      var a = AUGMENTS[k];
      h += '<button class="slot' + (P().augment === k ? " packed" : "") + '" data-aug="' + k + '" data-r="' + (k === "none" || k === "free" ? "common" : "rare") + '"><span class="n">' + esc(a[0]) + '</span><span class="s">' + a[2] + " backpack · " + a[3] + " quick · " + a[4] + " safe · " + a[1] + " kg</span></button>";
    });
    h += "</div></div></div>";
    var ov = openOverlay(h);
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("button");
      if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
      if (b && b.hasAttribute("data-aug")) {
        var p = P();
        var old = { backpack: p.backpack, safe: p.safe };
        p.augment = b.getAttribute("data-aug");
        syncSlots();
        // keep overflow items if shrinking: try to move into the other container
        ["backpack", "safe"].forEach(function (z) {
          var a = aug(), cap = z === "backpack" ? a[2] : a[4];
          old[z].slice(cap).forEach(function (e) {
            if (!e) return;
            var other = z === "backpack" ? p.safe : p.backpack;
            var f = other.indexOf(null);
            if (f >= 0) other[f] = e;
          });
        });
        saveState(); closeOverlay();
      }
    });
  }

  // library picker. target: {zone, idx} or {wish:true}
  var libCat = "all";
  function openLibrary(target) {
    var allowed = target.wish ? null : zoneCats(target.zone);
    if (allowed && allowed.indexOf(libCat) < 0 && libCat !== "custom") libCat = allowed[0];
    if (!allowed && libCat !== "all" && target.zone && !target.keepCat) libCat = "all";
    var cats = CATS.filter(function (c) { return !allowed || allowed.indexOf(c[0]) >= 0 || c[0] === "custom"; });
    var items = LIB.concat(state.custom).filter(function (it) {
      if (libCat === "custom") return it.cat === "custom";
      if (allowed && allowed.indexOf(it.cat) < 0) return false;
      return libCat === "all" || it.cat === libCat;
    });
    var title = target.wish ? "Add loot target" : "Choose item · " + ZONE_LABEL[target.zone];
    var h = '<div class="sheet"><div class="sh"><b>' + esc(title) + '</b><button class="x" data-close>✕</button></div><div class="sb"><div class="cats">';
    cats.forEach(function (c) { h += '<button class="btn' + (libCat === c[0] ? " on" : "") + '" data-cat="' + c[0] + '">' + c[1] + "</button>"; });
    h += '<button class="btn pri" data-newcustom>+ Custom</button></div><div class="lib">';
    items.forEach(function (it) {
      h += '<button class="slot" data-pick="' + esc(it.id) + '" data-r="' + esc(it.rar) + '"><span class="k">' + esc(it.cat) + '</span><span class="n">' + esc(it.name) + '</span><span class="rar"></span></button>';
    });
    if (!items.length) h += '<div class="wempty">Nothing here yet. Tap + Custom to add your own item.</div>';
    h += "</div></div></div>";
    var ov = openOverlay(h);
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("button");
      if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
      if (!b) return;
      if (b.hasAttribute("data-cat")) { libCat = b.getAttribute("data-cat"); target.keepCat = true; return openLibrary(target); }
      if (b.hasAttribute("data-newcustom")) return openKeyboard(target, allowed);
      if (b.hasAttribute("data-pick")) {
        var id = b.getAttribute("data-pick");
        if (target.wish) {
          var wl = P().wishlist;
          var ex = wl.filter(function (w) { return w.id === id; })[0];
          if (ex) ex.t += 1; else wl.push({ id: id, t: 1, h: 0 });
        } else {
          var prev = getEntry(target.zone, target.idx);
          setEntry(target.zone, target.idx, { id: id, c: prev && prev.id === id ? prev.c : 1 });
        }
        saveState(); closeOverlay();
      }
    });
  }

  function openKeyboard(target, allowed) {
    var name = "", rar = "common";
    var qsearch = !!(target && target.questSearch);
    var search = !!(target && target.stashSearch) || qsearch;
    if (search) name = qsearch ? questQuery : stashQuery;
    function draw() {
      var h = '<div class="sheet"><div class="sh"><b>' + (qsearch ? "Search quests or traders" : search ? "Search stash" : "New custom item") + '</b><button class="x" data-close>✕</button></div><div class="sb">';
      h += '<div class="kbin"><div class="txt">' + esc(name) + '<i></i></div><button class="btn pri" data-ok' + (name.trim() || search ? "" : " disabled") + ">" + (search ? "Search" : "Save") + "</button></div>";
      if (!search) h += '<div class="rar-pick">';
      else h += '<div class="hidden">';
      RARITIES.forEach(function (r) { h += '<button class="btn' + (rar === r ? " on" : "") + '" data-rar="' + r + '" style="--rc:var(--r-' + r + ')">' + r + "</button>"; });
      h += "</div><div class=\"kb\">";
      "1234567890QWERTYUIOPASDFGHJKLZXCVBNM".split("").forEach(function (ch) { h += '<button data-ch="' + ch + '">' + ch + "</button>"; });
      h += '<button class="wide" data-ch=" ">SPACE</button><button class="wide" data-ch="-">-</button><button class="wide" data-ch="bksp">⌫ DELETE</button><button class="wide" data-ch="clear">CLEAR</button>';
      h += "</div></div></div>";
      var ov = openOverlay(h);
      ov.onclick = function (ev) {
        var b = ev.target.closest("button");
        if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
        if (!b) return;
        if (b.hasAttribute("data-rar")) { rar = b.getAttribute("data-rar"); return draw(); }
        if (b.hasAttribute("data-ch")) {
          var ch = b.getAttribute("data-ch");
          if (ch === "bksp") name = name.slice(0, -1);
          else if (ch === "clear") name = "";
          else if (name.length < 28) name += ch;
          return draw();
        }
        if (b.hasAttribute("data-ok") && qsearch) { questQuery = name.trim(); questSel = null; return closeOverlay(); }
        if (b.hasAttribute("data-ok") && search) { stashQuery = name.trim(); stashPage = 0; return closeOverlay(); }
        if (b.hasAttribute("data-ok") && name.trim()) {
          var id = "custom_" + Date.now().toString(36);
          var cat = target.wish ? "custom" : allowed ? allowed[0] : "custom";
          state.custom.push({ id: id, name: name.trim(), cat: cat === "custom" ? "custom" : cat, custom: true, rar: rar, w: 0.5, stack: 1 });
          if (target.wish) P().wishlist.push({ id: id, t: 1, h: 0 });
          else setEntry(target.zone, target.idx, { id: id, c: 1 });
          saveState(); closeOverlay();
        }
      };
    }
    draw();
  }

  function openWish(i) {
    var w = P().wishlist[i];
    var it = w && findItem(w.id);
    if (!it) return;
    var h = '<div class="sheet"><div class="sh"><b>' + esc(it.name) + '</b><small>Loot target</small><button class="x" data-close>✕</button></div><div class="sb">';
    h += '<div class="sub">Collected</div><div class="stepper"><button class="btn" data-h="-1">−</button><span class="num">' + w.h + '</span><button class="btn" data-h="1">+</button></div>';
    h += '<div class="sub">Target</div><div class="stepper"><button class="btn" data-t="-1">−</button><span class="num">' + w.t + '</span><button class="btn" data-t="1">+</button></div>';
    h += '<div class="btnrow"><button class="btn' + (w.h >= w.t ? " on" : "") + '" data-done>' + (w.h >= w.t ? "✓ Looted" : "Mark looted") + '</button><button class="btn dngr" data-del>Remove target</button></div></div></div>';
    var ov = openOverlay(h);
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("button");
      if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
      if (!b) return;
      if (b.hasAttribute("data-h")) w.h = Math.max(0, Math.min(999, w.h + Number(b.getAttribute("data-h"))));
      if (b.hasAttribute("data-t")) w.t = Math.max(1, Math.min(999, w.t + Number(b.getAttribute("data-t"))));
      if (b.hasAttribute("data-done")) w.h = w.h >= w.t ? 0 : w.t;
      if (b.hasAttribute("data-del")) { P().wishlist.splice(i, 1); saveState(); return closeOverlay(); }
      saveState(); openWish(i);
    });
  }

  // Compact side: backpack/safe quick view sheets for small size
  function openJump(kind) {
    if (kind === "wish") { state.tab = "wishlist"; return render(); }
    if (kind === "check") return openTrackedList();
    var p = P();
    var title = kind === "bag" ? "Backpack" : kind === "safe" ? "Safe Pocket" : "Raid Checklist";
    var h = '<div class="sheet"><div class="sh"><b>' + title + '</b><button class="x" data-close>✕</button></div><div class="sb">';
    if (kind === "check") { h += '<div class="check" id="jumpChecks"></div>'; }
    else {
      var arr = kind === "bag" ? p.backpack : p.safe;
      if (!arr.length) h += '<div class="nosafe">No Safe Pocket with ' + esc(aug()[0]) + "</div>";
      h += '<div class="lib" style="grid-template-columns:repeat(auto-fill,minmax(calc(var(--u) * 14),1fr))">';
      arr.forEach(function (e, i) { h += slotHtml(kind === "bag" ? "backpack" : "safe", i, e, "", { keepEmpty: true }); });
      h += "</div>";
    }
    h += "</div></div>";
    var ov = openOverlay(h);
    if (kind === "check") {
      var hh = "";
      CHECKS.forEach(function (c, i) { hh += '<button class="crow' + (p.checks[i] ? " done" : "") + '" data-check="' + i + '"><span class="box">' + (p.checks[i] ? "✓" : "") + '</span><span class="tx">' + esc(c) + "</span></button>"; });
      $("jumpChecks").innerHTML = hh;
    }
    ov.addEventListener("click", function (ev) {
      var b = ev.target.closest("button");
      if (ev.target === ov || (b && b.hasAttribute("data-close"))) return closeOverlay();
      if (!b) return;
      if (b.hasAttribute("data-check")) { var i = Number(b.getAttribute("data-check")); p.checks[i] = !p.checks[i]; saveState(); closeOverlay(); return openJump("check"); }
      if (b.hasAttribute("data-zone")) { closeOverlay(); openSlot(b.getAttribute("data-zone"), Number(b.getAttribute("data-idx"))); }
    });
  }

  // ---------- global events ----------
  document.addEventListener("click", function (ev) {
    if (detailOverlay) return;
    if (overlay && overlayOnScreen()) return;
    var qc = ev.target.closest && ev.target.closest("[data-qclose],[data-qchip],[data-qlore]");
    if (qc) {
      if (qc.hasAttribute("data-qclose")) { questSheetOpen = false; }
      else if (qc.hasAttribute("data-qlore")) { var lc = qc.getAttribute("data-qlore"); questLoreOpen[lc] = !questLoreOpen[lc]; }
      else { var ch = qc.getAttribute("data-qchip"); questChip = (questChip === ch) ? "all" : ch; questSel = null; window.scrollTo(0, 0); }
      return render();
    }
    if (questSheetOpen && ev.target.closest && ev.target.closest("[data-detail]")) {
      // item tapped inside the quest sheet: open item detail on top
    }
    var qb = ev.target.closest && ev.target.closest("[data-quest],[data-questtab],[data-questsearch],[data-questclear]");
    if (qb) {
      if (qb.hasAttribute("data-quest")) { questSel = qb.getAttribute("data-quest"); if (questSheetMode()) { questSheetOpen = true; questSheetCid = questSel; } }
      else if (qb.hasAttribute("data-questtab")) { questTab = qb.getAttribute("data-questtab"); questSel = null; }
      else if (qb.hasAttribute("data-questclear")) questQuery = "";
      else if (qb.hasAttribute("data-questsearch")) return openKeyboard({ questSearch: true });
      return render();
    }
    var dt = ev.target.closest && ev.target.closest("[data-detail]");
    if (dt) {
      var cid = dt.getAttribute("data-detail");
      if (cid) return openItemDetail(cid, { count: Number(dt.getAttribute("data-detailc")) || 0 });
    }
    var b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-preset")) { state.preset = b.getAttribute("data-preset"); state.manualView = false; state.tab = null; saveState(); return render(); }
    if (b.hasAttribute("data-sync")) return syncNow(true);
    if (b.hasAttribute("data-manualview")) { state.manualView = true; if (state.tab === "stash") state.tab = null; saveState(); return render(); }
    if (b.hasAttribute("data-liveview") || b.hasAttribute("data-livechip")) { state.manualView = false; saveState(); return render(); }
    if (b.hasAttribute("data-stashitem")) return openStashItem(b.getAttribute("data-stashitem"), b.getAttribute("data-c"));
    if (b.hasAttribute("data-stashcat")) { stashCat = b.getAttribute("data-stashcat"); stashPage = 0; return render(); }
    if (b.hasAttribute("data-stashclear")) { stashQuery = ""; stashPage = 0; return render(); }
    if (b.hasAttribute("data-stashpg")) { stashPage += Number(b.getAttribute("data-stashpg")); return render(); }
    if (b.hasAttribute("data-zone") && showingLive()) return openLiveSlot(b.getAttribute("data-zone"), Number(b.getAttribute("data-idx")));
    if (b.hasAttribute("data-tab")) {
      var t = b.getAttribute("data-tab");
      state.tab = t;
      saveState(); return render();
    }
    if (b.hasAttribute("data-zone")) return openSlot(b.getAttribute("data-zone"), Number(b.getAttribute("data-idx")));
    if (b.hasAttribute("data-wish")) return openWish(Number(b.getAttribute("data-wish")));
    if (b.hasAttribute("data-addwish")) return openLibrary({ wish: true });
    if (b.hasAttribute("data-track")) return openTrackedEdit(Number(b.getAttribute("data-track")));
    if (b.hasAttribute("data-trackadd")) return openTrackedPicker();
    if (b.hasAttribute("data-o7")) { var o7 = b.getAttribute("data-o7"); var M7 = window.__arcMapTab; window.ARCWidget.setTab(o7 === "loot" ? "wishlist" : "map"); if (o7 === "intel" && M7 && M7.upNext) { try { var uu = M7.upNext(); if (uu.ev) M7.openIntel("up:0"); } catch (e7) {} } return; }
    if (b.hasAttribute("data-jump")) return openJump(b.getAttribute("data-jump"));
    if (b.hasAttribute("data-reset")) return openTrackedList();
  });

  window.addEventListener("resize", function () { render(); });
  window.addEventListener("storage", function (e) { if (e.key === storageKey()) { state = loadState(); render(); } });

  var liveLoaded = false;
  function boot() {
    if (!state) state = loadState();
    if (!liveLoaded) { loadLive(); liveLoaded = true; }
    readSettings();
    readSyncSettings();
    ensureStashPanel();
    loadQuestCatalog(function () { render(); });
    render();
    scheduleSync();
    setTimeout(refreshCatalogs, 50);
  }
  setInterval(function () {
    if (!live.syncedAt || live.syncing) return;
    var p = $("syncPill"); if (!p) return;
    var st = syncStatus();
    if (st.c !== "ok") return;
    var tx = p.querySelector(".stxt");
    if (tx) { if (tx.textContent !== st.t) tx.textContent = st.t; }
    else if (p.textContent !== st.t) p.textContent = st.t;
  }, 1000);

  // iCUE lifecycle hooks; harmless when the runtime is absent (browser preview)
  window.icueEvents = {
    onICUEInitialized: boot,
    onDataUpdated: function () { if (!state) state = loadState(); readSettings(); readSyncSettings(); render(); scheduleSync(); }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  try { if (typeof iCUE_initialized !== "undefined" && iCUE_initialized) boot(); } catch (e) {}

  // ======================= v1.2.0 =======================
  var ITEM_CAT = window.ARC_ITEM_CATALOG || {};
  var IC_BY_NAME = null;
  function icNorm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function icNameIndex() {
    if (IC_BY_NAME && IC_BY_NAME._src === ITEM_CAT) return IC_BY_NAME;
    var idx = { _src: ITEM_CAT };
    Object.keys(ITEM_CAT).forEach(function (k) { var n = icNorm(ITEM_CAT[k].n); if (!idx[n]) idx[n] = k; });
    IC_BY_NAME = idx; return idx;
  }
  var AUG_ICON = { free: "free_loadout_augment", combat1: "combat_mk1", combat2: "combat_mk2", combat3a: "combat_mk3_aggressive",
    combat3f: "combat_mk3_flanking", looting1: "looting_mk1", looting2: "looting_mk2", looting3c: "looting_mk3_cautious",
    looting3k: "looting_mk3_safekeeper", looting3s: "looting_mk3_survivor", tactical1: "tactical_mk1", tactical2: "tactical_mk2",
    tactical3d: "tactical_mk3_defensive", tactical3h: "tactical_mk3_healing", tactical3r: "tactical_mk3_revival", tactical3s: "tactical_mk3_smoke" };
  // Resolve any widget/live item id (+ optional name) to the ARC Tracker catalog id.
  function catalogId(id, name) {
    var key = String(id || "").toLowerCase().trim().replace(/^api:/, "");
    if (key && ITEM_CAT[key]) return key;
    if (key.indexOf("aug_") === 0 && AUG_ICON[key.slice(4)]) return AUG_ICON[key.slice(4)];
    var idx = icNameIndex();
    var lib = id ? findItem(id) : null;
    var names = [];
    if (name) names.push(name);
    if (lib && lib.name) names.push(lib.name);
    for (var i = 0; i < names.length; i++) {
      var n = icNorm(names[i]);
      if (idx[n]) return idx[n];
      if (idx[n + "i"]) return idx[n + "i"]; // manual library weapons are the base (tier I) version
    }
    if (key && idx[icNorm(key)]) return idx[icNorm(key)];
    if (key === "sheet_metal") return "sheetmetal";
    return key || (name ? String(name).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") : "");
  }
  function catItem(id, name) { var c = catalogId(id, name); return c && ITEM_CAT[c] ? ITEM_CAT[c] : null; }
  function itemIconUrl(id, name) {
    var c = catalogId(id, name);
    if (!c) return "";
    var fn = ITEM_CAT[c] && ITEM_CAT[c].img ? ITEM_CAT[c].img : c + ".png";
    return "https://cdn.arctracker.io/items/v2/" + encodeURIComponent(fn);
  }
  function iconImg(id, name, cls) {
    var url = itemIconUrl(id, name);
    if (!url) return "";
    return '<img class="' + cls + '" alt="" draggable="false" loading="eager" src="' + esc(url) + '" onerror="this.style.visibility=\'hidden\';">';
  }
  function itemName(id, name) { var c = catItem(id, name); if (c) return c.n; var it = id ? findItem(id) : null; return (it && it.name) || name || prettyId(String(id || "").replace(/^api:/, "")); }
  function itemRar(id, name) { var c = catItem(id, name); if (c && c.rarity) return String(c.rarity).toLowerCase(); var it = id ? findItem(id) : null; return (it && it.rar) || "common"; }

  // ---------- Overview icons (Equipped Loadout, Quick Use, Backpack) ----------
  function decorateOverview() {
    var v = document.body.getAttribute("data-view");
    if (v !== "all" && v !== "loadout") return;
    var p = P();
    var slots = document.querySelectorAll('#equipBody .slot[data-zone], #bagGrid .slot[data-zone="backpack"]');
    slots.forEach(function (el) {
      el.querySelectorAll("img.oico").forEach(function (im) { im.remove(); });
      el.classList.remove("ovicon");
      if (el.classList.contains("empty")) return;
      var zone = el.getAttribute("data-zone"), idx = Number(el.getAttribute("data-idx")) || 0, e = null, id = "", nm = "";
      if (zone === "augment") {
        if (p.augment === "none" && !p.augName) return;
        id = AUG_ICON[p.augment] || "";
        nm = p.augName || aug()[0];
        el.setAttribute("data-detail", id || catalogId("", nm));
      } else {
        e = zone === "quick" ? (p.quick || [])[idx] : zone === "backpack" ? (p.backpack || [])[idx] : p[zone];
        if (!e) return;
        id = e.id; nm = itemName(e.id);
        el.setAttribute("data-detail", catalogId(id, nm));
        el.setAttribute("data-detailc", e.c || 1);
      }
      var html = iconImg(id, nm, "oico");
      if (!html) return;
      el.insertAdjacentHTML("afterbegin", html);
      el.classList.add("ovicon", "ov-" + zone);
    });
    // Safe Pocket slots: tappable for details, but no icons (approved design)
    document.querySelectorAll('#safeBody .slot[data-zone="safe"], #safeGrid .slot[data-zone="safe"]').forEach(function (el) {
      if (el.classList.contains("empty")) return;
      var idx = Number(el.getAttribute("data-idx")) || 0, e = (p.safe || [])[idx];
      if (e) { el.setAttribute("data-detail", catalogId(e.id, itemName(e.id))); el.setAttribute("data-detailc", e.c || 1); }
    });
  }

  // v1.1.5: Overview Quest Loot and Tracked Resources rows open the same item detail sheet as the
  // Loot List tab (approved mockup mockups/v114/detail). decorateLootTiles() only tags those rows on the
  // Loot List tab, so on Overview they get data-detail here. Runs on every render, so it survives sync.
  function decorateOverviewLists() {
    if (document.body.getAttribute("data-view") !== "all") return;
    var wl = $("wishList"), cl = $("checkList");
    if (wl) {
      var rows = questLootRows();
      wl.querySelectorAll(".wrow.qloot").forEach(function (el, i) {
        var r = rows[i]; if (!r) return;
        el.setAttribute("data-detail", catalogId(r.itemId, r.name));
        el.classList.add("ovdet");
      });
    }
    if (cl) {
      var trs = trackedRows().rows;
      cl.querySelectorAll(".trow[data-track]").forEach(function (el, i) {
        var r = trs[i]; if (!r) return;
        el.setAttribute("data-detail", catalogId(r.t.id, r.name));
        el.setAttribute("data-detailtrack", r.i);
        el.classList.add("ovdet");
      });
    }
  }

  // ---------- Loot List tab tiles ----------
  function fillTiles(listId) {
    var g = $(listId);
    if (document.body.getAttribute("data-view") !== "wishlist" || !g) return;
    g.querySelectorAll(".tilefill").forEach(function (e) { e.remove(); });
    var cols = 4, n = g.querySelectorAll(".tile").length;
    if (!n) return;
    var rect = g.getBoundingClientRect();
    var gap = parseFloat(getComputedStyle(g).rowGap) || 0;
    var tileH = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--u")) || 10.5) * (89 / 10.5);
    var rowsFit = Math.max(1, Math.floor((rect.height + gap + 1) / (tileH + gap)));
    var rows = Math.max(rowsFit, Math.ceil(n / cols));
    if (document.body.classList.contains("pwa-app")) return; // v1.0.7: no empty placeholder slots in the PWA
    for (var k = n; k < rows * cols; k++) { var d = document.createElement("div"); d.className = "slot empty tilefill"; g.appendChild(d); }
  }
  function decorateLootTiles() {
    if (document.body.getAttribute("data-view") !== "wishlist") return;
    var wl = $("wishList"), cl = $("checkList");
    if (wl && wl.classList.contains("ql")) {
      var rows = questLootRows();
      var els = wl.querySelectorAll(".wrow.qloot");
      els.forEach(function (el, i) {
        var r = rows[i]; if (!r) return;
        el.classList.add("slot", "tile");
        el.setAttribute("data-detail", catalogId(r.itemId, r.name));
        el.insertAdjacentHTML("afterbegin", '<span class="rar"></span>' + iconImg(r.itemId, r.name, "tico"));
      });
    } else if (wl) {
      var p = P();
      wl.querySelectorAll(".wrow[data-wish]").forEach(function (el) {
        var w = p.wishlist[Number(el.getAttribute("data-wish"))]; if (!w) return;
        var it = findItem(w.id);
        el.classList.add("slot", "tile");
        el.setAttribute("data-detail", catalogId(w.id, it && it.name));
        el.insertAdjacentHTML("afterbegin", '<span class="rar"></span>' + iconImg(w.id, it && it.name, "tico"));
      });
    }
    if (cl) {
      var trs = trackedRows().rows;
      cl.querySelectorAll(".trow[data-track]").forEach(function (el, i) {
        var r = trs[i]; if (!r) return;
        el.classList.add("slot", "tile");
        el.setAttribute("data-detail", catalogId(r.t.id, r.name));
        el.setAttribute("data-detailtrack", r.i);
        el.insertAdjacentHTML("afterbegin", '<span class="rar"></span>' + iconImg(r.t.id, r.name, "tico"));
        if (!el.querySelector(".tsub")) el.querySelector(".nm").insertAdjacentHTML("afterend", '<small class="qn tsub">' + (r.target ? "Keep " + r.keep : "Tracked") + "</small>");
      });
    }
    fillTiles("wishList"); fillTiles("checkList");
    lootSummary();
  }

  // v1.0.7: summary line under the Quest Loot grid on the Loot List tab
  function lootSummary() {
    var wl = $("wishList"); if (!wl || !wl.parentElement) return;
    var body2 = wl.parentElement;
    var s = body2.querySelector(".qlsum");
    var isQL = wl.classList.contains("ql") && document.body.classList.contains("pwa-app");
    var rows = isQL ? wl.querySelectorAll(".wrow.qloot") : [];
    if (!isQL || !rows.length) { if (s) s.remove(); return; }
    var n = rows.length, ready = 0;
    rows.forEach(function (el) { if (el.classList.contains("ready")) ready++; });
    if (!s) { s = document.createElement("div"); s.className = "qlsum"; body2.appendChild(s); }
    var html = "<b>" + n + (n === 1 ? " item" : " items") + " needed</b><span>" + ready + " ready · " + (n - ready) + " left</span>";
    if (s.innerHTML !== html) s.innerHTML = html;
  }

  // ---------- Stash tab ----------
  var STASH_CATS_V2 = [
    ["all", "All Items", "AllItems"], ["augment", "Augments", "Augment"], ["shield", "Shields", "Shield"],
    ["weapon", "Weapons", "Weapon"], ["ammo", "Ammunition", "Ammo"], ["mods", "Mods", "WeaponMod"],
    ["quick", "Quick Use", "Quick_Use"], ["keys", "Keys", "Key"], ["material", "Crafting Materials", "Material"],
    ["misc", "Misc", "Misc"]
  ];
  function stashCatV2(e) {
    var rid = String(e.id || "").replace(/^api:/, "");
    var c = catItem(e.id) || catItem(rid);
    var it = findItem(e.id) || {};
    var ty = String((c && c.type) || it.type || "").toLowerCase(), lc = it.cat;
    if (/augment/.test(ty) || lc === "augment") return "augment";
    if (/^shield/.test(ty) || lc === "shield") return "shield";
    if (/ammo|ammunition/.test(ty) || lc === "ammo") return "ammo";
    if (/rifle|pistol|shotgun|smg|lmg|cannon|weapon|launcher|special/.test(ty) || lc === "weapon") return "weapon";
    if (/modification/.test(ty)) return "mods";
    if (/quick use|grenade|mine|throwable|gadget|trap|medical|deployable/.test(ty) || /^(quick|medical|gadget|throwable|deployable)$/.test(String(lc || ""))) return "quick";
    if (/^key/.test(ty)) return "keys";
    if (/material|recyclable/.test(ty) || lc === "material") return "material";
    return "misc";
  }
  function stashCatLabel(c) { var f = STASH_CATS_V2.filter(function (x) { return x[0] === c; })[0]; return f ? f[1] : ""; }
  function stashFilteredV2() {
    var arr = live.stash || [], q = stashQuery.toLowerCase();
    return arr.filter(function (e) {
      if (stashCat !== "all" && stashCatV2(e) !== stashCat) return false;
      if (q && itemName(e.id).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  // ======================= v1.0.6: Stash redesign (Option A) =======================
  // Phones (portrait + landscape): sticky toolbar with a real search input, sort, grid/list toggle and
  // scrollable category chips; full-width grid (2 cols portrait, 3 at 844 landscape, 4 at 956 landscape).
  // iPad: keeps the sidebar, with the real search input at the top of the sidebar.
  var STASH_CHIP_ORDER = ["all", "weapon", "ammo", "mods", "quick", "keys", "material", "misc", "augment", "shield"];
  var STASH_SECTION_ORDER = ["augment", "shield", "weapon", "ammo", "mods", "quick", "keys", "material", "misc"];
  var STASH_ALIAS = { ammo: "ammo ammunition", material: "crafting materials craft mats", mods: "mods modifications mod", quick: "quick use", keys: "keys key", weapon: "weapons weapon guns" };
  var STASH_RAR_RANK = { legendary: 5, epic: 4, rare: 3, uncommon: 2, common: 1 };
  var stashSort = "rarity", stashView = "grid";
  try { var _ss = localStorage.getItem("arcStashSort"); if (/^(rarity|name|qty)$/.test(_ss || "")) stashSort = _ss; } catch (e) {}
  try { var _sv = localStorage.getItem("arcStashView"); if (/^(grid|list)$/.test(_sv || "")) stashView = _sv; } catch (e) {}
  var MAG_SVG = '<svg class="stq-mag" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

  function stashIsPhone() {
    var w = window.innerWidth, h = window.innerHeight;
    return w <= 767 || (w > h && h <= 560);
  }
  function stashNorm(s) { return String(s || "").toLowerCase().replace(/\s+/g, " ").trim(); }
  function stashMatches(e, q) {
    if (!q) return true;
    var nm = stashNorm(itemName(e.id));
    if (nm.indexOf(q) >= 0) return true;
    var c = stashCatV2(e);
    if (stashNorm(stashCatLabel(c)).indexOf(q) >= 0) return true;
    if (q.length >= 3 && (STASH_ALIAS[c] || "").indexOf(q) >= 0) return true;
    var t = catItem(e.id); if (t && t.type && stashNorm(t.type).indexOf(q) >= 0) return true;
    return false;
  }
  function stashSortList(list) {
    var arr = list.slice();
    var byName = function (a, b) { return itemName(a.id).localeCompare(itemName(b.id)) || (b.c - a.c); };
    if (stashSort === "name") arr.sort(byName);
    else if (stashSort === "qty") arr.sort(function (a, b) { return (b.c - a.c) || byName(a, b); });
    else arr.sort(function (a, b) { return ((STASH_RAR_RANK[itemRar(b.id)] || 0) - (STASH_RAR_RANK[itemRar(a.id)] || 0)) || byName(a, b); });
    return arr;
  }
  function stashSearchBoxHtml(id) {
    return '<div class="stq">' + MAG_SVG +
      '<input type="search" inputmode="search" id="' + id + '" class="stq-in" placeholder="Search stash" aria-label="Search stash by name or category" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="' + esc(stashQuery) + '">' +
      '<button type="button" class="stq-clear" data-stqclear aria-label="Clear search"' + (stashQuery ? "" : " hidden") + '>✕</button></div>';
  }
  function ensureStashTools() {
    var p = $("pStash"); if (!p) return;
    if (!$("stashTools")) {
      var t = document.createElement("div");
      t.id = "stashTools"; t.className = "stools";
      t.innerHTML = '<div class="strow">' + stashSearchBoxHtml("stashQ") +
        '<label class="stsort"><span class="stsort-ic" aria-hidden="true">⇅</span><select id="stashSort" aria-label="Sort stash"><option value="rarity">Rarity</option><option value="name">Name</option><option value="qty">Quantity</option></select></label>' +
        '<span class="stcount" id="stashCount"></span>' +
        '<span class="stview" role="group" aria-label="View"><button type="button" data-stview="grid" aria-label="Grid view">▦</button><button type="button" data-stview="list" aria-label="List view">☰</button></span>' +
        '<div class="stchips" id="stashChips"></div></div>';
      p.insertBefore(t, p.querySelector(".stashbody"));
      $("stashSort").value = stashSort;
    }
    var side = p.querySelector(".stashside");
    if (side && !$("stashSideSearch")) {
      var s = document.createElement("div");
      s.id = "stashSideSearch"; s.className = "stsidesearch";
      s.innerHTML = stashSearchBoxHtml("stashQ2") + '<div class="stsiderow"><span class="stcount" id="stashCount2"></span>' +
        '<label class="stsort slim"><span class="stsort-ic" aria-hidden="true">⇅</span><select id="stashSort2" aria-label="Sort stash"><option value="rarity">Rarity</option><option value="name">Name</option><option value="qty">Quantity</option></select></label>' +
        '<span class="stview" role="group" aria-label="View"><button type="button" data-stview="grid" aria-label="Grid view">▦</button><button type="button" data-stview="list" aria-label="List view">☰</button></span></div>';
      side.insertBefore(s, side.firstChild);
      $("stashSort2").value = stashSort;
    }
  }
  function stashCardHtml(e, list) {
    var nm = itemName(e.id), r = itemRar(e.id), c = stashCatV2(e);
    var attrs = ' data-r="' + esc(r) + '" data-stashitem="' + esc(e.id) + '" data-c="' + e.c + '" data-detail="' + esc(catalogId(e.id, nm)) + '" style="--rc:var(--r-' + esc(r) + ')"';
    if (list) {
      return '<button class="strowitem" ' + attrs + '><span class="th">' + iconImg(e.id, nm, "stico") + '</span><span class="tx"><span class="nm">' + esc(nm) + '</span><span class="sub"><em>' + esc(r) + '</em> · ' + esc(stashCatLabel(c)) + '</span></span><span class="qty">×' + fmtNum(e.c) + "</span></button>";
    }
    return '<button class="stcard" ' + attrs + '><span class="rar"></span><span class="th">' + iconImg(e.id, nm, "stico") + '</span><span class="tx"><span class="nm">' + esc(nm) + '</span><span class="qty">×' + fmtNum(e.c) + "</span></span></button>";
  }
  function stashSecHtml(c, sub, inline) {
    var icon = (STASH_CATS_V2.filter(function (x) { return x[0] === c; })[0] || [])[2] || "AllItems";
    var items = sub.reduce(function (t, e) { return t + e.c; }, 0);
    return '<div class="stsec' + (inline ? " inline" : "") + '"><i></i><img alt="" src="resources/stashcats/' + icon + '.png"><span class="stsec-l">' + esc(stashCatLabel(c)) + '</span><span class="stsec-c">· ' + sub.length + '</span><span class="n">' + fmtNum(items) + " items</span></div>";
  }
  function renderStashV2() {
    if (document.body.getAttribute("data-view") !== "stash") return;
    ensureStashTools();
    var phone = stashIsPhone();
    document.body.classList.toggle("stash-phone", phone);
    var p = $("pStash");
    p.classList.toggle("stlist", stashView === "list");
    var arr = live.stash || [];
    if (STASH_CATS_V2.every(function (c) { return c[0] !== stashCat; })) stashCat = "all";
    var q = stashNorm(stashQuery);
    // chip counts reflect the current search
    var qMatched = arr.filter(function (e) { return stashMatches(e, q); });
    var counts = { all: qMatched.length };
    qMatched.forEach(function (e) { var c = stashCatV2(e); counts[c] = (counts[c] || 0) + 1; });
    var chipHtml = "";
    STASH_CHIP_ORDER.forEach(function (id) {
      var c = STASH_CATS_V2.filter(function (x) { return x[0] === id; })[0];
      var label = id === "all" ? "All" : (id === "ammo" ? "Ammo" : id === "material" ? "Crafting" : c[1]);
      chipHtml += '<button type="button" class="btn stchip' + (stashCat === id ? " on" : "") + '" data-stashcat="' + id + '"><img class="scico" alt="" src="resources/stashcats/' + c[2] + '.png"><span class="scl">' + label + '</span><span class="scc">' + (counts[id] || 0) + "</span></button>";
    });
    var chips = $("stashChips"), sl = chips.scrollLeft;
    if (chips.getAttribute("data-h") !== chipHtml) { chips.innerHTML = chipHtml; chips.setAttribute("data-h", chipHtml); chips.scrollLeft = sl; }
    // sidebar categories (iPad)
    var ch = "";
    var sideCounts = { all: arr.length };
    arr.forEach(function (e) { var c = stashCatV2(e); sideCounts[c] = (sideCounts[c] || 0) + 1; });
    STASH_CATS_V2.forEach(function (c) {
      ch += '<button class="btn scat' + (stashCat === c[0] ? " on" : "") + '" data-stashcat="' + c[0] + '"><img class="scico" alt="" src="resources/stashcats/' + c[2] + '.png"><span class="scl">' + c[1] + '</span><span class="scc">' + (sideCounts[c[0]] || 0) + "</span></button>";
    });
    $("stashCats").innerHTML = ch;
    $("stashQuests").innerHTML = "";
    // sync inputs without disturbing typing
    ["stashQ", "stashQ2"].forEach(function (id) { var inp = $(id); if (inp && inp.value !== stashQuery && document.activeElement !== inp) inp.value = stashQuery; });
    document.querySelectorAll("#pStash .stq-clear").forEach(function (b) { b.hidden = !stashQuery; });
    ["stashSort", "stashSort2"].forEach(function (id) { var s = $(id); if (s && s.value !== stashSort) s.value = stashSort; });
    document.querySelectorAll("#pStash [data-stview]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-stview") === stashView); });

    var f = arr.filter(function (e) { return (stashCat === "all" || stashCatV2(e) === stashCat) && stashMatches(e, q); });
    var total = f.reduce(function (t, e) { return t + e.c; }, 0);
    var countHtml = q ? '<b>' + f.length + '</b> stack' + (f.length === 1 ? "" : "s") + ' match “' + esc(stashQuery.trim()) + '” · <b>' + fmtNum(total) + '</b> items'
      : '<b>' + f.length + '</b> stack' + (f.length === 1 ? "" : "s") + ' · <b>' + fmtNum(total) + '</b> items';
    if ($("stashCount").innerHTML !== countHtml) $("stashCount").innerHTML = countHtml;
    if ($("stashCount2").innerHTML !== countHtml) $("stashCount2").innerHTML = countHtml;
    stashStickyTop();

    var g = $("stashGrid");
    g.classList.add("mockstash", "stgrid");
    g.classList.toggle("stlist", stashView === "list");
    g.style.gridTemplateColumns = ""; g.style.gridTemplateRows = "";
    $("stashPager").innerHTML = "";
    if (!f.length) {
      var msg;
      if (!arr.length) msg = '<div class="wempty">' + (live.stashError ? esc(live.stashError) : "No stash data yet. Tap Sync to load your ARC Tracker stash.") + "</div>";
      else msg = '<div class="stempty"><div class="ic">' + MAG_SVG + '</div><h3>' + (q ? 'No stash items match “' + esc(stashQuery.trim()) + '”' : "No items in this category") + '</h3><p>' + (q ? "Check the spelling, or try a shorter word or a category like “ammo”, “keys” or “mods”." : "Pick another category to see your items.") + '</p>' +
        (q ? '<button type="button" class="stempty-btn" data-stqclear>Clear search</button>' : '<button type="button" class="stempty-btn" data-stashcat="all">Show all items</button>') + "</div>";
      g.innerHTML = msg;
      return;
    }
    var list = stashView === "list";
    var h = "";
    if (stashCat === "all") {
      STASH_SECTION_ORDER.forEach(function (c) {
        var sub = f.filter(function (e) { return stashCatV2(e) === c; });
        if (!sub.length) return;
        h += stashSecHtml(c, sub, false);
        stashSortList(sub).forEach(function (e) { h += stashCardHtml(e, list); });
      });
      // items whose category is unknown fall into misc already; nothing else to do
    } else {
      stashSortList(f).forEach(function (e) { h += stashCardHtml(e, list); });
    }
    g.innerHTML = h;
  }
  function stashRevealResults() {
    var g = $("stashGrid"); if (!g) return;
    var top = g.getBoundingClientRect().top + window.scrollY;
    var hdr = document.querySelector(".hdr");
    var off = (hdr ? hdr.getBoundingClientRect().bottom : 0);
    var tl = $("stashTools"); if (tl && stashIsPhone()) off += tl.getBoundingClientRect().height;
    var want = Math.max(0, Math.round(top - off));
    if (window.scrollY > want) window.scrollTo(0, want);
  }
  function stashStickyTop() {
    var hdr = document.querySelector(".hdr"); if (!hdr) return;
    var b = Math.round(hdr.getBoundingClientRect().bottom);
    document.documentElement.style.setProperty("--sttop", Math.max(0, b) + "px");
    var t = $("stashTools");
    var tb = t && stashIsPhone() ? Math.round(t.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty("--sttools", tb + "px");
  }
  window.addEventListener("scroll", function () { if (document.body.getAttribute("data-view") === "stash") stashStickyTop(); }, { passive: true });
  window.addEventListener("resize", function () { setTimeout(stashStickyTop, 0); });

  document.addEventListener("input", function (ev) {
    var t = ev.target;
    if (!t || (t.id !== "stashQ" && t.id !== "stashQ2")) return;
    stashQuery = t.value; stashPage = 0;
    renderStashV2();
    // v1.0.6: bring the first results back below the sticky toolbar when the list was scrolled
    stashRevealResults();
  });
  document.addEventListener("change", function (ev) {
    var t = ev.target;
    if (!t || (t.id !== "stashSort" && t.id !== "stashSort2")) return;
    stashSort = t.value; try { localStorage.setItem("arcStashSort", stashSort); } catch (e) {}
    renderStashV2();
  });
  document.addEventListener("keydown", function (ev) {
    var t = ev.target;
    if (t && (t.id === "stashQ" || t.id === "stashQ2") && ev.key === "Enter") { ev.preventDefault(); t.blur(); }
  });
  document.addEventListener("click", function (ev) {
    var vb = ev.target.closest && ev.target.closest("[data-stview]");
    if (vb) { stashView = vb.getAttribute("data-stview"); try { localStorage.setItem("arcStashView", stashView); } catch (e) {} renderStashV2(); return; }
    var cb = ev.target.closest && ev.target.closest("[data-stqclear]");
    if (cb) {
      stashQuery = ""; stashPage = 0;
      ["stashQ", "stashQ2"].forEach(function (id) { var i = $(id); if (i) i.value = ""; });
      renderStashV2();
      var inp = $(stashIsPhone() ? "stashQ" : "stashQ2"); if (inp && cb.classList.contains("stq-clear")) inp.focus();
    }
  });
  // ---------- Quest tab (ARC Tracker quests page style) ----------
  var questTab = "active", questSel = null, questQuery = "";
  var questChip = "all", questSheetOpen = false, questSheetCid = null, questLoreOpen = {};
  function questCatalogIdOf(q) { var idx = catalogIndex(); return idx.byId[qkey(q.id)] || idx.byName[qkey(q.name)] || null; }
  function questStatuses() {
    // returns { list: [{cid, status}], byCid: {} } status: completed | ready | prog | notstarted | locked
    var prog = live.questProgress || [];
    var byCid = {}, doneSet = {};
    prog.forEach(function (q) { var c = questCatalogIdOf(q); if (c) { byCid[c] = q; if (q.done) doneSet[c] = 1; } });
    var activeSet = {};
    activeQuestList().forEach(function (q) { var c = questCatalogIdOf(q); if (c) activeSet[c] = 1; });
    var owned = ownedCounts();
    var out = [];
    Object.keys(questCatalog || {}).forEach(function (cid) {
      var cat = questCatalog[cid];
      if (cat.kind === "research") return;
      var pq = byCid[cid], st;
      if (pq && pq.done) st = "completed";
      else if (activeSet[cid] || (pq && !pq.done && prog.length === 0)) st = "prog";
      else {
        var prev = cat.prev || [];
        var unlocked = prev.every(function (p) { return doneSet[p]; });
        if (!prog.length) unlocked = !prev.length;
        st = unlocked ? "notstarted" : "locked";
      }
      if (st === "prog" && (cat.req || []).length) {
        var all = cat.req.every(function (r) { var h = owned.byId[qkey(r[0])]; if (h === undefined) h = owned.byName[qkey(r[2])] || 0; return h >= r[1]; });
        if (all) st = "ready";
      }
      out.push({ cid: cid, status: st, trader: (pq && pq.trader) || cat.trader || "" });
    });
    return out;
  }
  function qThumb(cid) {
    var cat = questCatalog[cid] || {};
    var slug = String(cat.slug || cid).replace(/-/g, "_");
    return '<img class="qv2thumb" alt="" draggable="false" src="https://cdn.arctracker.io/quests/' + encodeURIComponent(slug) + '.png" onerror="this.style.visibility=\'hidden\';">';
  }
  var QSTATUS_LABEL = { completed: "Completed", ready: "Ready", prog: "In progress", notstarted: "Not started", locked: "Locked" };
  function questRowHtml(x, sel) {
    var cat = questCatalog[x.cid], owned = ownedCounts();
    var maps = cat.map || [];
    var meta = esc(x.trader || cat.trader || "") + (maps.length ? " · " + esc(maps.length > 2 ? maps.length + " maps" : maps.join(", ")) : "");
    var right;
    if (x.status === "locked" || x.status === "notstarted" || x.status === "completed") right = '<span class="qv2lock">' + QSTATUS_LABEL[x.status] + "</span>" + (cat.xp ? '<span class="qv2xpr">+' + fmtNum(cat.xp) + " XP</span>" : "");
    else {
      var req = cat.req || [], ok = 0;
      req.forEach(function (r) { var h = owned.byId[qkey(r[0])]; if (h === undefined) h = owned.byName[qkey(r[2])] || 0; if (h >= r[1]) ok++; });
      right = '<span class="qv2pill ' + x.status + '">' + QSTATUS_LABEL[x.status] + "</span>" + (req.length ? '<span class="qv2reqc' + (ok === req.length ? " ok" : "") + '">' + ok + "/" + req.length + ' items</span>' : "") + (cat.xp ? '<span class="qv2xpr">+' + fmtNum(cat.xp) + " XP</span>" : "");
    }
    return '<button class="qv2row' + (sel === x.cid ? " sel" : "") + " " + x.status + '" data-quest="' + esc(x.cid) + '" data-qs="' + x.status + '">' + qThumb(x.cid) +
      '<span class="qv2rt"><b>' + esc(cat.n) + "</b><small>" + meta + "</small></span><span class=\"qv2rr\">" + right + '</span><span class="qv2chev">›</span></button>';
  }
  function questGroupHtml(title, rows, sel) {
    if (!rows.length) return '<div class="qv2group"><div class="qv2gh"><b>' + title + '</b><span>0 quests</span></div><div class="qv2empty">None</div></div>';
    return '<div class="qv2group" data-qg="' + esc(title) + '"><div class="qv2gh"><b>' + title + '</b><span>' + rows.length + (rows.length === 1 ? " quest" : " quests") + "</span></div>" + rows.map(function (x) { return questRowHtml(x, sel); }).join("") + "</div>";
  }
  function questTile(id, qty, state) {
    var nm = itemName(id);
    return '<div class="slot tile qv2tile' + (state ? " " + state : "") + '" data-r="' + esc(itemRar(id)) + '" data-detail="' + esc(catalogId(id, nm)) + '"><span class="rar"></span>' + iconImg(id, nm, "tico") +
      '<span class="nm">' + esc(nm) + "</span>" + (qty ? '<span class="ct">' + qty + "</span>" : "") + "</div>";
  }
  function questDetailHtml(x) {
    var cat = questCatalog[x.cid], owned = ownedCounts();
    function have(id, nm) { var h = owned.byId[qkey(id)]; if (h === undefined) h = owned.byName[qkey(nm)] || 0; return h; }
    var req = cat.req || [], ok = 0;
    var reqH = req.map(function (r) { var h = have(r[0], r[2]); var good = h >= r[1]; if (good) ok++; return questTile(r[0], (good ? "✓ " : "") + fmtNum(h) + "<small> / " + r[1] + "</small>", good ? "ready" : "missing"); }).join("");
    var givenH = (cat.given || []).map(function (r) { return questTile(r[0], r[1] > 1 ? "×" + r[1] : "", ""); }).join("");
    var rewH = (cat.rew || []).map(function (r) { return questTile(r[0], r[1] > 1 ? "×" + r[1] : "", ""); }).join("") + (cat.xp ? '<div class="slot tile qv2tile qv2xp"><span class="xpn">' + fmtNum(cat.xp) + '</span><span class="xpl">XP</span><small class="qn">Experience</small></div>' : "");
    var steps = cat.steps || [];
    var stepsH = steps.map(function (s) { return '<div class="qv2step' + (x.status === "completed" ? " done" : "") + '"><i></i><span>' + esc(s) + "</span></div>"; }).join("") || '<div class="qv2empty">No steps listed.</div>';
    function qn(id) { return questCatalog[id] ? questCatalog[id].n : prettyId(id); }
    var chain = ((cat.prev || []).length ? "<span>After <b>" + esc(cat.prev.map(qn).join(" + ")) + "</b></span>" : "") + ((cat.next || []).length ? "<span>Unlocks <b>" + esc(cat.next.map(qn).join(", ")) + "</b></span>" : "");
    var pillCls = x.status === "ready" ? "ready" : x.status === "prog" ? "prog" : x.status === "completed" ? "done" : "locked";
    var maps = cat.map || [];
    var v7 = "";
    if (document.body.classList.contains("pwa-app")) {
      var doneN = x.status === "completed" ? steps.length : 0;
      var objs = steps.map(function (st) { return '<div class="o4obj' + (x.status === "completed" ? " done" : "") + '"><i>' + (x.status === "completed" ? "✓" : "") + "</i><span>" + esc(st) + "</span></div>"; }).join("") || '<div class="qv2empty">No objectives listed.</div>';
      var hands = req.map(function (r) {
        var h = have(r[0], r[2]), good = h >= r[1], nm = itemName(r[0]);
        return '<div class="o4hand' + (good ? " ok" : "") + '" data-detail="' + esc(catalogId(r[0], nm)) + '" role="button">' + iconImg(r[0], nm, "o4hi") + "<span>" + esc(nm) + "</span><b>" + (good ? "✓ " : "") + fmtNum(h) + " / " + r[1] + "</b></div>";
      }).join("");
      var rew7 = (cat.rew || []).map(function (r) {
        var nm = itemName(r[0]);
        return '<div class="o4rw ' + esc(itemRar(r[0]) || "common") + '" data-detail="' + esc(catalogId(r[0], nm)) + '" role="button"><b>' + esc(nm) + "</b><small>×" + (r[1] || 1) + "</small>" + iconImg(r[0], nm, "o4ri") + "</div>";
      }).join("") + (cat.xp ? '<div class="o4rw xp"><b>' + fmtNum(cat.xp) + "</b><small>XP · Experience</small></div>" : "");
      var loreOpen = !!questLoreOpen[x.cid];
      v7 = '<div class="o4v7" data-cid="' + esc(x.cid) + '">' +
        '<div class="o4sec"><div class="o4sh">Objectives ' + (steps.length ? "<span>" + doneN + " / " + steps.length + " done" + (cat.stepsAlt ? " · some are alternatives" : "") + "</span>" : "") + "</div>" + objs + hands +
        (chain ? '<div class="o4chain">' + chain + "</div>" : "") + "</div>" +
        (givenH ? '<div class="o4sec"><div class="o4sh">Given</div><div class="qv2tiles">' + givenH + "</div></div>" : "") +
        '<div class="o4sec"><div class="o4sh">Rewards</div><div class="o4rew">' + (rew7 || '<div class="qv2empty">No item rewards.</div>') + "</div></div>" +
        (cat.desc ? '<div class="o4sec"><div class="o4sh">Lore</div><div class="o4lore' + (loreOpen ? "" : " clamp") + '">“' + esc(cat.desc) + '”</div><button type="button" class="o4more" data-qlore="' + esc(x.cid) + '">' + (loreOpen ? "Show less ▴" : "Read more ▾") + "</button></div>" : "") +
        "</div>";
    }
    return '<div class="qv2detail' + (v7 ? " has7" : "") + '">' +
      '<div class="qv2dh">' + qThumb(x.cid) + '<div class="qv2dt"><div class="qv2dk">Quest details · ARC Tracker</div><h3>' + esc(cat.n) + "</h3>" +
        '<div class="qv2dm">' + (x.trader || cat.trader ? "<span>" + esc(x.trader || cat.trader) + "</span>" : "") + (maps.length ? "<span>" + esc(maps.join(", ")) + "</span>" : "") + '<span class="qv2pill ' + pillCls + '">' + (x.status === "ready" ? "Ready to turn in" : QSTATUS_LABEL[x.status]) + "</span></div></div>" +
        (cat.xp ? '<div class="qv2xpbig"><b>+' + fmtNum(cat.xp) + "</b><small>XP</small></div>" : "") + "</div>" +
      (cat.desc ? '<p class="qv2desc">“' + esc(cat.desc) + "”</p>" : "") +
      '<div class="qv2cols"><div class="qv2steps"><div class="qv2sh">Steps <span>' + steps.length + (cat.stepsAlt ? " · some are alternatives" : "") + "</span></div><div class=\"qv2steplist\">" + stepsH + "</div>" +
        (chain ? '<div class="qv2chain">' + chain + "</div>" : "") + "</div>" +
      '<div class="qv2items">' +
        (reqH ? '<div class="qv2sh">Items to hand in <span>' + ok + "/" + req.length + " ready</span></div><div class=\"qv2tiles\">" + reqH + "</div>" : "") +
        (givenH ? '<div class="qv2sh">Given</div><div class="qv2tiles">' + givenH + "</div>" : "") +
        '<div class="qv2sh">Rewards</div><div class="qv2tiles">' + (rewH || '<div class="qv2empty">No item rewards.</div>') + "</div>" +
      "</div></div>" + v7 + "</div>";
  }
  function questTreeHtml(all, sel) {
    // group quests by prerequisite chain roots
    var statusOf = {}; all.forEach(function (x) { statusOf[x.cid] = x.status; });
    var children = {};
    all.forEach(function (x) { ((questCatalog[x.cid].prev) || []).forEach(function (p) { (children[p] = children[p] || []).push(x.cid); }); });
    var depth = {}, order = [];
    function walk(cid, d, seen) {
      if (seen[cid] || !questCatalog[cid]) return; seen[cid] = 1;
      depth[cid] = Math.max(depth[cid] || 0, d); order.push(cid);
      (children[cid] || []).forEach(function (c) { walk(c, d + 1, seen); });
    }
    var roots = all.filter(function (x) { return !((questCatalog[x.cid].prev) || []).some(function (p) { return questCatalog[p] && questCatalog[p].kind !== "research"; }); });
    roots.forEach(function (r) { walk(r.cid, 0, {}); });
    all.forEach(function (x) { if (depth[x.cid] === undefined) { depth[x.cid] = 0; order.push(x.cid); } });
    var seen2 = {}, h = '<div class="qv2tree">';
    order.forEach(function (cid) {
      if (seen2[cid]) return; seen2[cid] = 1;
      var st = statusOf[cid] || "locked", cat = questCatalog[cid];
      h += '<button class="qv2tnode ' + st + (sel === cid ? " sel" : "") + '" data-quest="' + esc(cid) + '" style="margin-left:' + Math.min(depth[cid], 6) * 18 + 'px">' +
        '<i class="qv2dot"></i>' + qThumb(cid) + '<span class="qv2rt"><b>' + esc(cat.n) + "</b><small>" + esc(cat.trader || "") + ((cat.prev || []).length ? " · after " + esc(cat.prev.map(function (p) { return questCatalog[p] ? questCatalog[p].n : prettyId(p); }).join(" + ")) : "") + "</small></span>" +
        '<span class="qv2lock">' + QSTATUS_LABEL[st] + "</span></button>";
    });
    return h + "</div>";
  }
  function renderQuestTabV2(view) {
    var sec = $("pQuests");
    if (!sec) {
      sec = document.createElement("section"); sec.className = "panel hidden qv2"; sec.id = "pQuests";
      sec.innerHTML = '<div class="pbody questbody qv2body" id="questBody"></div>';
      document.querySelector(".main").appendChild(sec);
    }
    sec.classList.toggle("hidden", view !== "quests");
    if (view !== "quests") return;
    if (!questCatalog) { $("questBody").innerHTML = '<div class="wempty">Loading quest data…</div>'; return; }
    if (!syncWanted() || !live.questProgress) {
      // Manual mode: show the catalog with nothing completed
    }
    var all = questStatuses();
    var qq = questQuery.toLowerCase();
    var match = function (x) { if (!qq) return true; var c = questCatalog[x.cid]; return (c.n || "").toLowerCase().indexOf(qq) >= 0 || String(x.trader || c.trader || "").toLowerCase().indexOf(qq) >= 0; };
    var done = all.filter(function (x) { return x.status === "completed"; }).length;
    var left = "", visible = [];
    if (questTab === "active") {
      var ready = all.filter(function (x) { return x.status === "ready" && match(x); });
      var prog = all.filter(function (x) { return x.status === "prog" && match(x); });
      var ns = all.filter(function (x) { return x.status === "notstarted" && match(x); });
      left = questGroupHtml("Ready to turn in", ready, questSel) + questGroupHtml("In progress", prog, questSel) + questGroupHtml("Not started", ns, questSel);
      visible = ready.concat(prog, ns);
    } else if (questTab === "locked") {
      var lk = all.filter(function (x) { return x.status === "locked" && match(x); });
      left = questGroupHtml("Locked", lk, questSel); visible = lk;
    } else if (questTab === "completed") {
      var cp = all.filter(function (x) { return x.status === "completed" && match(x); });
      left = questGroupHtml("Completed", cp, questSel); visible = cp;
    } else {
      visible = all.filter(match);
    }
    if (!questSel || !questCatalog[questSel] || !visible.some(function (x) { return x.cid === questSel; })) questSel = visible.length ? visible[0].cid : null;
    if (questTab === "tree") left = questTreeHtml(visible, questSel);
    var pwa = document.body.classList.contains("pwa-app");
    var chips = "";
    if (pwa) {
      var G = [["ready", "Ready to turn in"], ["prog", "In progress"], ["notstarted", "Not started"], ["locked", "Locked"], ["completed", "Completed"]];
      var cnt = {}; G.forEach(function (g) { cnt[g[0]] = all.filter(function (x) { return x.status === g[0]; }).length; });
      if (questChip !== "all" && questChip !== "tree" && !cnt[questChip]) questChip = "all";
      chips = '<div class="o4chips" role="tablist">' + G.map(function (g) {
        return '<button type="button" class="o4chip ' + g[0] + (questChip === g[0] ? " on" : "") + '" data-qchip="' + g[0] + '" role="tab" aria-selected="' + (questChip === g[0]) + '"><b>' + cnt[g[0]] + "</b><span>" + g[1] + "</span></button>";
      }).join("") + '<button type="button" class="o4chip tree' + (questChip === "tree" ? " on" : "") + '" data-qchip="tree" role="tab" aria-selected="' + (questChip === "tree") + '"><b>⌥</b><span>Tree</span></button></div>';
      var groups = questChip === "all" ? G : G.filter(function (g) { return g[0] === questChip; });
      if (questChip === "tree") { visible = all.filter(match); left = questTreeHtml(visible, questSel); }
      else {
        left = ""; visible = [];
        groups.forEach(function (g) {
          var rows = all.filter(function (x) { return x.status === g[0] && match(x); });
          if (!rows.length && questChip === "all" && (g[0] === "notstarted")) return;
          if (!rows.length && questChip !== "all") { left += '<div class="qv2group"><div class="qv2gh"><b>' + g[1] + '</b><span>0 quests</span></div><div class="qv2empty">None</div></div>'; return; }
          left += questGroupHtml(g[1], rows, questSel); visible = visible.concat(rows);
        });
      }
    }
    // re-mark selection after default pick
    var bar = pwa ? '<div class="qv2bar o4bar">' + chips + '<div class="o4srow"><button class="qv2search' + (questQuery ? " on" : "") + '" data-questsearch>⌕ <span>' + (questQuery ? esc(questQuery) : "Search quests or traders") + "</span></button>" +
      (questQuery ? '<button class="qv2search clr" data-questclear>✕</button>' : "") + '<span class="qv2prog">' + done + " / " + all.length + " completed</span></div></div>"
      : '<div class="qv2bar"><div class="qv2tabs">' + [["active", "Active"], ["locked", "Locked"], ["completed", "Completed"], ["tree", "Quest tree"]].map(function (t) {
        return '<button class="' + (questTab === t[0] ? "on" : "") + '" data-questtab="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</div>" +
      '<button class="qv2search' + (questQuery ? " on" : "") + '" data-questsearch>⌕ <span>' + (questQuery ? esc(questQuery) : "Search quests or traders") + "</span></button>" +
      (questQuery ? '<button class="qv2search clr" data-questclear>✕</button>' : "") +
      '<span class="qv2prog">' + done + " / " + all.length + " completed</span></div>";
    if (questSel) {
      // refresh selection highlight
      var tmp = document.createElement("div"); tmp.innerHTML = left;
      tmp.querySelectorAll("[data-quest]").forEach(function (b) { b.classList.toggle("sel", b.getAttribute("data-quest") === questSel); });
      left = tmp.innerHTML;
    }
    var selX = all.filter(function (x) { return x.cid === questSel; })[0];
    var right = selX ? questDetailHtml(selX) : '<div class="qv2detail"><div class="wempty">' + (live.questProgress || !syncWanted() ? "No quests in this view." : "Quest progress not synced yet. Tap Sync.") + "</div></div>";
    $("questBody").innerHTML = '<div class="qv2left">' + bar + '<div class="qv2list">' + left + "</div></div>" + right;
    if (pwa) questStickyTop();
    questSheetSync(pwa ? all : null);
  }

  function questStickyTop() {
    var hdr = document.querySelector(".hdr");
    var top = hdr ? Math.round(hdr.getBoundingClientRect().bottom) : 60;
    var pq = $("pQuests"); if (pq) pq.style.setProperty("--qtop", top + "px");
  }

  // v1.0.7: quest detail as a bottom sheet on phones / portrait tablets (where the detail is stacked under the list)
  function questSheetMode() {
    if (!document.body.classList.contains("pwa-app")) return false;
    var w = window.innerWidth, h = window.innerHeight;
    return !(w >= 1024 && w > h);
  }
  function questSheetSync(all) {
    var host = document.getElementById("qSheet");
    var show = questSheetOpen && questSheetMode() && document.body.getAttribute("data-view") === "quests" && all;
    if (!show) { if (host) host.remove(); document.body.classList.remove("qsheet-open"); return; }
    var x = all.filter(function (q) { return q.cid === questSheetCid; })[0];
    if (!x) { questSheetOpen = false; if (host) host.remove(); document.body.classList.remove("qsheet-open"); return; }
    var html = '<div class="qsback" data-qclose></div><div class="qsheet" role="dialog" aria-modal="true"><div class="qsgrab" aria-hidden="true"><i></i></div><button type="button" class="qsx" data-qclose aria-label="Close">✕</button><div class="qsbody">' + questDetailHtml(x) + "</div></div>";
    if (!host) { host = document.createElement("div"); host.id = "qSheet"; document.body.appendChild(host); }
    if (host.getAttribute("data-html") !== html) {
      var sb = host.querySelector(".qsbody"), st = sb ? sb.scrollTop : 0;
      host.innerHTML = html; host.setAttribute("data-html", html);
      sb = host.querySelector(".qsbody"); if (sb) sb.scrollTop = st;
      // hide Read more when the lore fits in two lines
      var lore = host.querySelector(".o4lore.clamp");
      if (lore && lore.scrollHeight <= lore.clientHeight + 2) { var mb = host.querySelector(".o4more"); if (mb) mb.style.display = "none"; lore.classList.remove("clamp"); }
    }
    document.body.classList.add("qsheet-open");
  }

  // ---------- Item detail popup ----------
  var detailOverlay = null;
  // Scale the fixed 1180x624 detail card down on small/short viewports so the whole card (incl. close button) stays visible.
  function fitDetail() {
    if (document.body.classList.contains("pwa-app")) {
      var pc = document.querySelector(".dhost .dcard");
      if (pc) { pc.style.transform = ""; pc.style.transformOrigin = ""; }
      return;
    }
    if (!detailOverlay) return;
    var card = detailOverlay.querySelector(".dcard"); if (!card) return;
    var host = $("app");
    var k = Math.min(1, (host.clientWidth - 12) / 1180, (host.clientHeight - 12) / 624);
    card.style.transformOrigin = "center center";
    card.style.transform = k < 1 ? "scale(" + k.toFixed(4) + ")" : "";
  }
  window.addEventListener("resize", fitDetail);
  function closeDetail() { if (detailOverlay) { detailOverlay.remove(); detailOverlay = null; } }
  function ownedFor(cid, nm) {
    var liveOk = !!(live.stash || live.loadout) && syncWanted();
    var owned = liveOk ? ownedCounts() : manualOwned();
    var h = owned.byId[qkey(cid)];
    if (h === undefined) h = owned.byName[qkey(nm)];
    return { have: h || 0, live: liveOk };
  }
  function benchName(b) { return String(b || "").replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function dRow(id, sub, qty) {
    return '<div class="drow" data-r="' + esc(itemRar(id)) + '" data-detail="' + esc(catalogId(id)) + '">' + iconImg(id, "", "dico") + '<span class="dn">' + esc(itemName(id)) + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</span>" + (qty ? '<span class="dq">×' + fmtNum(qty) + "</span>" : "") + "</div>";
  }
  function dMap(obj, sub) { return Object.keys(obj || {}).map(function (k) { return dRow(k, sub, obj[k]); }).join(""); }
  function openItemDetail(cid, opts) {
    opts = opts || {};
    closeDetail();
    var it = ITEM_CAT[cid] || null;
    var nm = it ? it.n : itemName(cid);
    var rar = it && it.rarity ? String(it.rarity).toLowerCase() : itemRar(cid);
    var isW = !!(it && (it.isWeapon || it.damage !== undefined));
    var owned = ownedFor(cid, nm);
    var badges = '<span class="dbadge rar">' + esc(rar) + "</span>" + (it && it.type ? '<span class="dbadge">' + esc(it.type) + "</span>" : "");
    if (it && it.mechanics && it.mechanics.weapon && it.mechanics.weapon.tier) badges += '<span class="dbadge">Tier ' + ["", "I", "II", "III", "IV", "V"][it.mechanics.weapon.tier] + "</span>";
    var trk = null, trkIdx = -1;
    loadTracked().forEach(function (t, i) { if (catalogId(t.id, t.name) === cid || qkey(t.name) === qkey(nm)) { trk = t; trkIdx = i; } });
    if (trk) badges += '<span class="dbadge">Tracked</span>';
    if (opts.count) badges += '<span class="dbadge">×' + fmtNum(opts.count) + " in slot</span>";
    // info stats
    var stats = "", statCells = [], foundCell = "";
    function st(l, v) { statCells.push('<div class="dstat"><span>' + l + "</span><b>" + v + "</b></div>"); }
    if (it) {
      if (it.value !== undefined) st("Sell value", fmtNum(it.value));
      if (it.weightKg !== undefined) st("Weight", it.weightKg + " <small>kg</small>");
      if (it.stackSize !== undefined) st("Stack size", it.stackSize);
    }
    st(owned.live ? "Owned (stash + loadout)" : "Owned (preset)", "×" + fmtNum(owned.have));
    if (it && isW && it.craftBench) st("Craft bench", '<span class="sm">' + esc(benchName(it.craftBench)) + "</span>");
    if (it && isW && it.mechanics && it.mechanics.weapon && it.mechanics.weapon.projectilesPerShot) st("Pellets / shot", it.mechanics.weapon.projectilesPerShot);
    // keep paired rows clean: an unpaired last cell stretches across the row
    if (statCells.length % 2 === 1) statCells[statCells.length - 1] = statCells[statCells.length - 1].replace('class="dstat"', 'class="dstat dwide"');
    if (it && it.foundIn) foundCell = '<div class="dstat dwide dfound"><span>Found in</span><b><span class="sm">' + esc(it.foundIn) + "</span></b></div>";
    stats = statCells.join("") + foundCell;
    var info = '<div class="dsec dinfo-sec"><h3>Item info</h3><div class="dstats">' + stats + "</div>";
    if (it && it.vendors && it.vendors.length) info += '<div class="dnote">Sold by ' + esc(it.vendors.map(function (v) { return isObj(v) ? (locStr(v.trader) + (v.cost && v.cost.coins ? " (" + fmtNum(v.cost.coins) + " coins)" : "")) : String(v); }).join(", ")) + "</div>";
    info += "</div>";
    var body = "";
    if (isW) {
      var bars = "", fx = "";
      [["Damage", "damage"], ["Fire rate", "fireRate"], ["Range", "range"], ["Stability", "stability"], ["Agility", "agility"], ["Stealth", "stealth"]].forEach(function (b) {
        if (it[b[1]] !== undefined) { var v = Number(it[b[1]]); bars += '<div class="wbar"><span>' + b[0] + '</span><div class="tr"><i style="width:' + Math.max(0, Math.min(100, v)) + '%"></i></div><b>' + v.toFixed(1) + "</b></div>"; }
      });
      var skip = { Damage: 1, "Fire Rate": 1, Range: 1, Stability: 1, Agility: 1, Stealth: 1 };
      Object.keys(it.effects || {}).forEach(function (k) { if (bars && skip[k]) return; fx += "<div><span>" + esc(k) + "</span><b>" + esc(it.effects[k]) + "</b></div>"; });
      var wb = it.mechanics && it.mechanics.weapon;
      if (wb && wb.reloadTimeSec) fx += "<div><span>Reload time</span><b>" + wb.reloadTimeSec + " s</b></div>";
      var craft = "";
      if (it.recipe) craft += '<h3 style="margin-top:2px">Craft recipe</h3><div class="dbench">🛠 <b>' + esc(benchName(it.craftBench)) + "</b>" + (it.stationLevelRequired ? " · Level " + it.stationLevelRequired + " required" : "") + '</div><div class="dinfo">' + dMap(it.recipe, "") + "</div>";
      if (it.upgradeCost) craft += '<h3 style="margin-top:2px">Upgrade cost</h3><div class="dinfo">' + dMap(it.upgradeCost, benchName(it.craftBench || "weapon_bench")) + "</div>";
      var rs = "";
      if (it.recyclesInto || it.salvagesInto) rs += '<h3>Recycle &amp; salvage <span class="sub2">per item</span></h3><div class="dinfo">' + dMap(it.recyclesInto, "Recycles into") + dMap(it.salvagesInto, "Salvages into") + "</div>";
      if (it.repairCost) rs += '<h3 style="margin-top:4px">Repair</h3><div class="dinfo">' + dMap(it.repairCost, "Restores " + Math.round((it.repairDurability || 0.5) * 100) + "% durability") + "</div>";
      if (it.modSlots) rs += '<div class="dnote">Mod slots: ' + esc(Object.keys(it.modSlots).map(benchName).join(" · ")) + "</div>";
      var ammo = "";
      if (wb && wb.ammoItem) { var p = P(), bag = (p.backpack || []).filter(function (e) { return e && catalogId(e.id) === wb.ammoItem; }).reduce(function (t, e) { return t + e.c; }, 0); ammo = '<div class="dsec"><h3>Ammunition</h3><div class="dinfo">' + dRow(wb.ammoItem, "Ammo type" + (bag ? " · ×" + bag + " in backpack" : ""), "") + "</div></div>"; }
      body = '<div class="dbody wpn">' +
        '<div class="dsec dstats-sec" style="' + (ammo ? "" : "grid-row: span 2") + '"><h3>Weapon stats</h3>' + (bars ? '<div class="wbars">' + bars + "</div>" : "") + (fx ? '<div class="wfx">' + fx + "</div>" : "") + "</div>" +
         (function () { var x = info.replace('class="dsec dinfo-sec"', 'class="dsec dinfo-sec" style="grid-row: span 2"'); return x.slice(0, -6) + craft + "</div>"; })() +
        '<div class="dsec" style="grid-row: span 2">' + (rs || '<h3>Recycle &amp; salvage</h3><div class="dnote">No recycle data.</div>') + "</div>" + ammo + "</div>";
    } else {
      var craft2 = '<div class="dsec"><h3>' + (it && it.recipe ? "Crafted at" : "Crafting") + ' <span class="sub2">Recipe</span></h3>';
      if (it && it.recipe) craft2 += '<div class="dbench">🛠 <b>' + esc(benchName(it.craftBench)) + "</b>" + (it.stationLevelRequired ? " · Level " + it.stationLevelRequired + " required" : "") + '</div><div class="dinfo">' + dMap(it.recipe, "") + "</div>";
      else craft2 += '<div class="dnote">' + (it ? "Not craftable · found as loot." : "No catalog data for this item.") + "</div>";
      craft2 += "</div>";
      var rs2 = '<div class="dsec"><h3>Recycle &amp; salvage <span class="sub2">per item</span></h3>';
      if (it && (it.recyclesInto || it.salvagesInto)) rs2 += '<div class="dinfo">' + dMap(it.recyclesInto, "Recycles into") + dMap(it.salvagesInto, "Salvages into") + "</div>";
      else rs2 += '<div class="dnote">No recycle data.</div>';
      rs2 += "</div>";
      // quests & tracking
      var qh = "";
      if (trk) qh += '<div class="dq2 trk"><div class="qn2"><b>Tracked resource</b><small>' + (trk.keep > 0 ? "Keep " + trk.keep + " in stash" : "Plain tracked · no keep target") + '</small></div><span class="qc">×' + fmtNum(owned.have) + "</span></div>";
      var uses = [];
      if (questCatalog) Object.keys(questCatalog).forEach(function (k) { var c = questCatalog[k]; (c.req || []).forEach(function (r) { if (r[0] === cid) uses.push({ k: k, n: c.n, trader: c.trader, need: r[1] }); }); });
      var activeIds = {};
      if (live.questProgress) activeQuestList().forEach(function (q) { var c = questCatalogIdOf(q); if (c) activeIds[c] = 1; });
      uses.sort(function (a, b) { return (activeIds[b.k] ? 1 : 0) - (activeIds[a.k] ? 1 : 0); });
      uses.slice(0, 3).forEach(function (u) { qh += '<div class="dq2' + (activeIds[u.k] ? "" : " up") + '"><div class="qn2"><b>' + esc(u.n) + "</b><small>" + (activeIds[u.k] ? "Active quest" : "Quest") + (u.trader ? " · " + esc(u.trader) : "") + '</small></div><span class="qc">' + fmtNum(owned.have) + "<small> / " + u.need + "</small></span></div>"; });
      var crafted = [];
      Object.keys(ITEM_CAT).forEach(function (k) { if (ITEM_CAT[k].recipe && ITEM_CAT[k].recipe[cid]) crafted.push(ITEM_CAT[k].n); });
      if (crafted.length) qh += '<div class="dq2 up"><div class="qn2"><b>Used to craft ' + crafted.length + (crafted.length === 1 ? " item" : " items") + "</b><small>" + esc(crafted.slice(0, 9).join(" · ")) + (crafted.length > 9 ? " · …" : "") + "</small></div></div>";
      if (!qh) qh = '<div class="dnote">Not required by any quest and not tracked.</div>';
      body = '<div class="dbody mat">' + info + craft2 + rs2 + '<div class="dsec dspan3q"><h3>Quests &amp; tracking</h3><div class="dquest dquestgrid">' + qh + "</div></div></div>";
    }
    var actions = "";
    if (trk) actions = '<button class="btn dact" data-detailedit="' + trkIdx + '">Edit / Remove Tracking</button>';
    var h = '<div class="doverlay"><div class="dcard" data-r="' + esc(rar) + '">' +
      '<div class="dhead"><div class="dicon"><span class="rar"></span>' + iconImg(cid, nm, "dmain") + "</div>" +
      '<div class="dtitle"><div class="dkicker">Item details · ARC Tracker</div><h1>' + esc(nm) + '</h1><div class="dbadges">' + badges + "</div>" +
      (it && it.description ? '<p class="ddesc">' + esc(it.description) + "</p>" : "") + "</div>" +
      '<button class="dclose" data-detailclose aria-label="Close">✕</button></div>' + body +
      '<div class="dfoot"><span>Tap outside or ✕ to close</span><span class="src">' + actions + "<span>ARC Tracker item data</span></span></div>" +
      "</div></div>";
    detailOverlay = document.createElement("div");
    detailOverlay.className = "dhost";
    detailOverlay.innerHTML = h;
    $("app").appendChild(detailOverlay);
    fitDetail();
    detailOverlay.addEventListener("click", function (ev) {
      var t = ev.target;
      if (t.closest("[data-detailclose]") || t.classList.contains("doverlay")) { closeDetail(); return; }
      var ed = t.closest("[data-detailedit]");
      if (ed) { var i = Number(ed.getAttribute("data-detailedit")); closeDetail(); return openTrackedEdit(i); }
      var sub = t.closest(".drow[data-detail]");
      if (sub) { var id2 = sub.getAttribute("data-detail"); if (id2 && id2 !== cid) openItemDetail(id2); }
    });
  }

  // ---------- background catalog refresh (24h TTL, non-blocking) ----------
  var CAT_TTL = 24 * 60 * 60 * 1000;
  function catCacheKey(kind) { return storageKey() + ":catalog:" + kind; }
  function applyCatalogs(items, quests) {
    var changed = false;
    if (items && typeof items === "object") { ITEM_CAT = items; window.ARC_ITEM_CATALOG = items; IC_BY_NAME = null; changed = true; }
    if (quests && typeof quests === "object") { questCatalog = quests; window.ARC_QUEST_CATALOG = quests; changed = true; }
    if (changed && state) render();
  }
  function normalizeItems(json) {
    var list = json && Array.isArray(json.items) ? json.items : Array.isArray(json) ? json : null;
    if (!list || !list.length) return null;
    var out = {};
    list.forEach(function (it) {
      if (!it || !it.id) return;
      var o = { n: locStr(it.name) || prettyId(it.id) };
      ["type", "rarity", "value", "weightKg", "stackSize", "foundIn", "isWeapon", "craftBench", "stationLevelRequired", "recipe", "upgradeCost", "recyclesInto", "salvagesInto", "repairCost", "repairDurability", "vendors", "modSlots", "upgradesTo", "blueprintLocked", "questItem", "damage", "fireRate", "range", "stability", "agility", "stealth"].forEach(function (k) {
        if (it[k] !== undefined && it[k] !== null) o[k] = it[k];
      });
      if (it.description) o.description = locStr(it.description);
      if (it.effects && isObj(it.effects)) { o.effects = {}; Object.keys(it.effects).forEach(function (k) { var v = it.effects[k]; o.effects[k] = isObj(v) && v.value !== undefined ? v.value : v; }); }
      var m = it.mechanics || {}, mm = {};
      if (m.classification) mm.classification = m.classification;
      var w = m.weapon || {}, base = w.base || {}, wb = {};
      ["clipSize", "reloadTimeSec", "projectilesPerShot", "fireRate", "adsTimeSec"].forEach(function (k) { if (base[k] !== undefined) wb[k] = base[k]; });
      if (w.tier !== undefined) wb.tier = w.tier;
      if (w.ammoItem) wb.ammoItem = w.ammoItem;
      if (Object.keys(wb).length) mm.weapon = wb;
      if (Object.keys(mm).length) o.mechanics = mm;
      if (it.imageFilename) { var fn = String(it.imageFilename).split("/").pop(); if (fn !== it.id + ".png") o.img = fn; }
      out[it.id] = o;
    });
    return Object.keys(out).length ? out : null;
  }
  var CAT_MAPS = { pendola_pass: "Pendola Pass", riven_tide: "Riven Tides", riven_tides: "Riven Tides", stella_montis: "Stella Montis", the_spaceport: "Spaceport", spaceport: "Spaceport", dam_battlegrounds: "Dam Battlegrounds", buried_city: "Buried City", the_blue_gate: "Blue Gate", blue_gate: "Blue Gate" };
  function normalizeQuests(json, items) {
    var qs = json && json.quests ? json.quests : json;
    if (!qs || typeof qs !== "object") return null;
    var arr = Array.isArray(qs) ? qs : Object.keys(qs).map(function (k) { var q = qs[k]; if (isObj(q) && !q.id) q.id = k; return q; });
    if (!arr.length) return null;
    items = items || ITEM_CAT;
    var out = {};
    arr.forEach(function (q) {
      if (!isObj(q) || !q.id) return;
      var seen = {}, steps = [], objs = Array.isArray(q.objectives) ? q.objectives : [];
      objs.forEach(function (s) { s = String(locStr(s) || "").trim(); if (s && !seen[s]) { seen[s] = 1; steps.push(s); } });
      var o = { n: locStr(q.name) || prettyId(q.id), slug: q.slug || String(q.id).replace(/_/g, "-"), prev: q.previousQuestIds || [], next: q.nextQuestIds || [],
        req: (q.requiredItemIds || []).map(function (r) { var id = isObj(r) ? r.itemId : String(r); var c = items[id] || {}; return [id, isObj(r) ? (r.quantity || 1) : 1, c.n || prettyId(id), String(c.rarity || "common").toLowerCase()]; }),
        kind: q.kind || null };
      if (q.trader) o.trader = locStr(q.trader);
      if (Array.isArray(q.map) && q.map.length) o.map = q.map.map(function (x) { return CAT_MAPS[x] || String(x).replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }); });
      if (q.description) o.desc = String(locStr(q.description) || "").split(/\s+/).join(" ");
      if (steps.length) o.steps = steps;
      if (objs.length > steps.length) o.stepsAlt = 1;
      if (q.rewardItemIds && q.rewardItemIds.length) o.rew = q.rewardItemIds.map(function (r) { return isObj(r) ? [r.itemId, r.quantity || 1] : [String(r), 1]; });
      if (q.grantedItemIds && q.grantedItemIds.length) o.given = q.grantedItemIds.map(function (r) { return isObj(r) ? [r.itemId, r.quantity || 1] : [String(r), 1]; });
      if (q.xp) o.xp = q.xp;
      out[q.id] = o;
    });
    return Object.keys(out).length ? out : null;
  }
  function fetchJsonBg(url, cb) {
    try {
      var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var to = setTimeout(function () { if (ctl) ctl.abort(); }, 20000);
      fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(to); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (j) { cb(null, j); }, function (e) { clearTimeout(to); cb(e); });
    } catch (e) { cb(e); }
  }
  function refreshCatalogs() {
    var now = Date.now(), cachedItems = null, cachedQuests = null, last = 0;
    try {
      var ci = JSON.parse(localStorage.getItem(catCacheKey("items")) || "null");
      var cq = JSON.parse(localStorage.getItem(catCacheKey("quests")) || "null");
      if (ci && ci.data) { cachedItems = ci.data; last = ci.at || 0; }
      if (cq && cq.data) cachedQuests = cq.data;
    } catch (e) {}
    if (cachedItems || cachedQuests) applyCatalogs(cachedItems, cachedQuests);
    if (last && now - last < CAT_TTL) return;
    fetchJsonBg(API_BASE + "/api/items", function (e1, ji) {
      var ni = e1 ? null : normalizeItems(ji);
      fetchJsonBg(API_BASE + "/api/quests", function (e2, jq) {
        var nq = e2 ? null : normalizeQuests(jq, ni);
        if (!ni && !nq) return; // offline/blocked: keep bundled or cached catalogs
        try {
          if (ni) localStorage.setItem(catCacheKey("items"), JSON.stringify({ at: Date.now(), data: ni }));
          if (nq) localStorage.setItem(catCacheKey("quests"), JSON.stringify({ at: Date.now(), data: nq }));
        } catch (err) { /* quota: still use in memory */ }
        applyCatalogs(ni, nq);
      });
    });
  }

  // v1.2.7 bridge for the MAP (Raid Intel) and WORKSHOP modules.
  window.ARCWidget = {
    live: function () { return live; },
    syncWanted: function () { return syncWanted(); },
    openItemDetail: function (id, opts) { return openItemDetail(catalogId(id), opts); },
    catalogId: function (id, nm) { return catalogId(id, nm); },
    itemName: function (id) { return itemName(id); },
    itemRar: function (id) { return itemRar(id); },
    iconUrl: function (id) { return itemIconUrl(id); },
    owned: function () { return ownedCounts(); },
    qkey: function (s) { return qkey(s); },
    activeQuests: function () {
      var cat = questCatalog || window.ARC_QUEST_CATALOG || {};
      if (!live.questProgress) return null;
      return activeQuestList().map(function (q) {
        var c = questCatalogIdOf(q);
        var cq = c ? cat[c] : null;
        return { id: c || q.id, name: (cq && cq.n) || q.name, trader: (cq && cq.trader) || q.trader || "", maps: (cq && cq.map) || [], steps: (cq && cq.steps) || [], req: (cq && cq.req) || [] };
      });
    },
    questProgressKnown: function () { return !!live.questProgress; },
    setTab: function (t) { state.tab = t; saveState(); render(); },
    tab: function () { return state.tab; },
    syncNow: function () { return syncNow(true); },
    interval: function () { return settings.interval; },
    rerender: function () { render(); }
  };

})();

  // ======================= v1.2.5: logo stripe colour cycle =======================
  // Matches Anthony's ARC Raiders rainbow-stripe GIF: the four stripe shapes stay fixed and
  // their colours crossfade (linear RGB) together; each stripe takes the colour of the stripe
  // on its right, and the rightmost takes the leftmost (curved) stripe's colour.
  // Timeline sampled from the reference GIF (26 frames, 1130 ms loop): [start ms, key k, blend u].
  (function () {
    var TL = [
      [0,0,0.00],[100,0,0.10],[130,0,0.20],[170,0,0.40],[200,0,0.60],[230,0,0.60],[270,0,0.90],
      [300,1,0.00],[400,1,0.20],[430,1,0.30],[470,1,0.50],[500,1,0.70],[530,1,0.80],
      [570,2,0.00],[600,2,0.10],[700,2,0.30],[730,2,0.40],[760,2,0.60],[800,2,0.80],[830,2,0.90],
      [860,3,0.00],[900,3,0.20],[1000,3,0.40],[1030,3,0.50],[1060,3,0.70],[1100,3,0.90]];
    var LOOP = 1130;
    // colour role -> palette colour for slot index (left->right: cyan, green, yellow, red)
    var FILL = ["#5fffff", "#05ff74", "#ffea00", "#f00"];
    var EDGE_A = ["#75b8dd", "#00a900", "#ff5600", "#d00000"];
    var EDGE_B = ["#0093ed", "#57bb7c", "#e6a34c", "#c82451"];
    var ROLE = { "#5fffff": FILL, "#05ff74": FILL, "#ffea00": FILL, "#f00": FILL,
      "#75b8dd": EDGE_A, "#00a900": EDGE_A, "#ff5600": EDGE_A, "#d00000": EDGE_A,
      "#0093ed": EDGE_B, "#57bb7c": EDGE_B, "#e6a34c": EDGE_B, "#c82451": EDGE_B };
    function rgb(h) { h = h.replace("#", ""); if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
    function hex(c) { return "#" + c.map(function (v) { var x = Math.round(Math.max(0, Math.min(255, v))).toString(16); return x.length < 2 ? "0" + x : x; }).join(""); }
    var els = null, t0 = null, lastKey = "";
    function setLogoTime(ms) {
      if (!els) els = Array.prototype.slice.call(document.querySelectorAll(".brand .logo .logo-stripes path[data-slot]"));
      if (!els.length) return;
      var t = ((ms % LOOP) + LOOP) % LOOP, e = TL[0];
      for (var i = 0; i < TL.length; i++) if (TL[i][0] <= t) e = TL[i];
      var key = e[1] + ":" + e[2];
      if (key === lastKey) return; // same reference frame: nothing to repaint
      lastKey = key;
      var k = e[1], u = e[2];
      for (var j = 0; j < els.length; j++) {
        var el = els[j], sl = Number(el.getAttribute("data-slot")), role = ROLE[el.getAttribute("data-base")];
        if (!role) continue;
        var from = rgb(role[(sl + k) % 4]), to = rgb(role[(sl + k + 1) % 4]);
        el.setAttribute("stroke", hex([0, 1, 2].map(function (n) { return from[n] + (to[n] - from[n]) * u; })));
      }
    }
    function frame(now) {
      if (t0 === null) t0 = now;
      if (!document.hidden) setLogoTime(now - t0);
      if (window.requestAnimationFrame) requestAnimationFrame(frame); else setTimeout(function () { frame(Date.now()); }, 33);
    }
    window.__arcLogoSetTime = setLogoTime; // used by preview/testing

    if (window.requestAnimationFrame) requestAnimationFrame(frame); else setTimeout(function () { frame(Date.now()); }, 33);
  })();
