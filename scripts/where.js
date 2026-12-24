/* v1.0.8: "Where to find" (approved mockups in mockups/where/).
   Data: resources/where-data.json, built by tools/build-where-data.py from ARC Tracker item pages.
   Lazy-loaded after first paint; the service worker caches it for offline use. */
(function () {
  "use strict";
  if (!document.body.classList.contains("pwa-app")) return;
  var DATA = null, LOADING = null;
  var SRC = "resources/where-data.json";

  function load() {
    if (DATA) return Promise.resolve(DATA);
    if (LOADING) return LOADING;
    LOADING = fetch(SRC).then(function (r) { if (!r.ok) throw new Error("where-data " + r.status); return r.json(); })
      .then(function (j) { DATA = j; LOADING = null; applyAll(); return j; })
      .catch(function () { LOADING = null; return null; });
    return LOADING;
  }
  function idle(fn) {
    if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 2500 });
    else setTimeout(fn, 1200);
  }
  if (document.readyState === "complete") idle(load);
  else window.addEventListener("load", function () { idle(load); });

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function W() { return window.ARCWidget || null; }
  function cidOf(id, name) { var w = W(); return w && w.catalogId ? w.catalogId(id, name) : String(id || ""); }
  function item(cid) { return DATA && DATA.items ? DATA.items[cid] || null : null; }
  var TIERS = { "Heavy": 4, "Above average": 3, "Average": 2, "Light": 1 };

  // ---------- short hint for tiles ----------
  function hintFor(cid, kind) {
    var d = item(cid);
    if (!d) return "";
    if (d.status === "unknown") return "Not yet known";
    var best = d.best || [], cont = d.containers || [], drop = d.droppedBy || [], maps = d.maps || [];
    if (kind === "tracked") {
      // tracked resource tiles are narrow: one short place name, as mocked
      if (best.length) return best[0][2] || best[0][0];
      if (maps.length === 1) return maps[0].map;
      if (drop.length) return drop.length === 1 ? drop[0] + " drops" : "ARC drops";
      if (cont.length) {
        var cats = [];
        cont.forEach(function (c) { if (c[1] && !/only|breach|stack/i.test(c[1]) && cats.indexOf(c[1]) < 0) cats.push(c[1]); });
        var base = cats.length === 1 && /industrial/i.test(cats[0]) ? "Crates" : "Containers";
        return base + (d.ground ? " · ground" : "");
      }
      if (maps.length) return maps[0].map;
      if (d.ground) return "On the ground";
    } else {
      if (drop.length === 1 && cont.length === 1 && /Remains$/.test(cont[0][0]) && cont[0][0].indexOf(drop[0]) === 0) return cont[0][0].charAt(0).toUpperCase() + cont[0][0].slice(1).toLowerCase();
      if (drop.length) {
        var c0 = cont[0] ? cont[0][0] : "";
        var who = drop.length === 1 ? drop[0] + " drops" : "ARC drops";
        return drop.length === 1 && c0 && cont.length <= 3 ? who + " · " + c0 : who;
      }
      if (best.length) {
        var b = best[0];
        if (kind === "workshop") return b[1] && TIERS[b[1]] ? b[1] + ": " + b[0] : b[0];
        return b[2] ? b[2] + " · " + b[0] : b[0];
      }
      if (cont.length === 1 && /Remains$/.test(cont[0][0])) return cont[0][0].charAt(0).toUpperCase() + cont[0][0].slice(1).toLowerCase();
      if (maps.length) {
        var m = maps[0], ar = (m.areas || []).filter(function (x) { return x.area !== "Map-wide"; })[0];
        if (maps.length === 1 && ar) return m.map + " · " + (d.ground && !cont.length ? "ground" : ar.area);
        return m.map + (maps.length > 1 ? " +" + (maps.length - 1) + " maps" : "");
      }
      if (cont.length) return cont.slice(0, 2).map(function (c) { return c[0]; }).join(" · ") + (d.ground ? " · ground" : "");
      if (d.ground) return "On the ground";
    }
    if (d.mapLinks && d.mapLinks.length) return "See map";
    if (d.traders && d.traders.length) return "Sold by " + d.traders[0][0];
    if (d.quests && d.quests.length) return "Quest reward";
    if (d.trials && d.trials.length) return "Trials reward";
    return "Not yet known";
  }

  // ---------- detail section ----------
  function bars(tier) { var s = '<span class="wtf-bars">'; for (var i = 1; i <= 4; i++) s += "<i" + (tier && i <= tier ? ' class="on"' : "") + "></i>"; return s + "</span>"; }
  function amtHtml(tier, amount) {
    if (tier) return bars(tier) + '<span class="wtf-amt">' + esc(amount) + "</span>";
    return amount ? '<span class="wtf-wide">' + esc(amount) + "</span>" : "";
  }
  function mapUrl(href) { return href ? "https://arctracker.io" + href : ""; }
  function rowsHtml(list, max) {
    return list.slice(0, max).map(function (t) {
      return '<div class="wtf-nr"><b>' + esc(t[0]) + "</b>" + (t.length > 1 ? "<span>" + esc(t.slice(1).join(" · ")) + "</span>" : "") + "</div>";
    }).join("");
  }
  function sectionHtml(cid) {
    var d = item(cid);
    var meta = (DATA && DATA._meta) || {};
    var ver = (d && d.v) || meta.gameVersion || "";
    var h = '<div class="dsec wtf" id="wtfSec" data-wtf="' + esc(cid) + '"><div class="wtf-h"><h3><i></i>Where to find</h3>' + (ver ? '<span class="wtf-ver">Game version ' + esc(ver) + "</span>" : "") + "</div>";
    var nf = "";
    if (!d || d.status === "unknown") {
      h += '<div class="wtf-unknown"><b>Not yet known</b><span>' + esc((d && d.unknownText) || "No location data is published for this item.") + "</span></div>";
    } else {
      var best = d.best || [], cont = d.containers || [], drop = d.droppedBy || [], maps = d.maps || [], ml = d.mapLinks || [];
      var chips = [];
      if (best.length) chips.push(["Best places", best.length]);
      if (cont.length) chips.push(["Containers", cont.length]);
      if (drop.length) chips.push(["Dropped by", drop.length]);
      if (d.ground) chips.push(["On the ground", ""]);
      if (d.quests && d.quests.length) chips.push(["Quest rewards", d.quests.length]);
      if (d.traders && d.traders.length) chips.push(["Sold by traders", d.traders.length]);
      if (d.trials && d.trials.length) chips.push(["Trials rewards", d.trials.length]);
      if (chips.length > 1) h += '<div class="wtf-chips">' + chips.map(function (c) { return '<span class="wtf-chip">' + c[0] + (c[1] !== "" ? " <b>" + c[1] + "</b>" : "") + "</span>"; }).join("") + "</div>";
      if (d.status === "other") h += '<div class="wtf-unknown"><b>Not found as loot</b><span>No loot location is known for this item; other sources are listed below.</span></div>';
      if (best.length) {
        h += '<div class="wtf-sub">Best places to look</div><div class="wtf-best">' + best.map(function (b) {
          var tier = TIERS[b[1]] || 0;
          return '<div class="wtf-bc"><div class="wtf-bt"><b>' + esc(b[0]) + '</b><span class="wtf-amtw">' + (tier ? bars(tier) : "") + '<span class="' + (tier ? "wtf-amt" : "wtf-wide") + '">' + esc(b[1]) + "</span></span></div><div class=\"wtf-bm\">" + esc(b[2]) + " · " + esc(b.slice(3).join(", ")) + "</div></div>";
        }).join("") + "</div>";
      }
      if (cont.length) {
        h += '<div class="wtf-sub">Containers <small>' + cont.length + '</small></div><div class="wtf-cont">' + cont.map(function (c, i) {
          return '<div class="wtf-cr' + (i >= 6 ? " wtf-extra" : "") + '"><span class="wtf-cn">' + esc(c[0]) + '</span><span class="wtf-ct">' + esc(c.slice(1).filter(function (x) { return !/per stack/.test(x); }).join(" · ")) + "</span></div>";
        }).join("") + "</div>" + (cont.length > 6 ? '<div class="wtf-show" data-wtfshow role="button">Show all ' + cont.length + " ⌄</div>" : "");
      }
      if (drop.length) h += '<div class="wtf-sub">Dropped by <small>' + drop.length + '</small></div><div class="wtf-cont"><div class="wtf-cr"><span class="wtf-cn">' + esc(drop.join(", ")) + '</span><span class="wtf-ct">' + esc(d.droppedNote || "") + "</span></div></div>";
      if (d.ground) h += '<div class="wtf-sub">On the ground</div><div class="wtf-ground"><span class="wtf-gi">◈</span><span>' + esc(d.ground) + "</span></div>";
      if (maps.length) {
        h += '<div class="wtf-sub">By map</div><div class="wtf-note">Loot amount compares how much loot the containers here get with other areas on this map.</div><div class="wtf-maps">';
        maps.forEach(function (m, mi) {
          h += '<div class="wtf-map' + (mi === 0 ? " open" : "") + '"><div class="wtf-mh" data-wtfmap role="button"><span class="wtf-cv">' + (mi === 0 ? "⌄" : "›") + "</span><b>" + esc(m.map) + '</b><span class="wtf-mc">' + esc(m.count) + "</span></div>" +
            '<div class="wtf-areas">' + (m.areas || []).filter(function (a) { return a.area !== "Map-wide"; }).map(function (a) {
              return '<div class="wtf-ar"><div class="wtf-at"><b>' + esc(a.area) + '</b><span class="wtf-amtw">' + amtHtml(a.tier, a.amount) + "</span></div>" + (a.src ? '<div class="wtf-as">' + esc(a.src) + "</div>" : "") + "</div>";
            }).join("") + (m.href ? '<a class="wtf-open" href="' + esc(mapUrl(m.href)) + '" target="_blank" rel="noopener">Open ' + esc(m.map) + " ›</a>" : "") + "</div></div>";
        });
        h += "</div>";
      } else if (ml.length) {
        h += '<div class="wtf-sub">On the map</div><div class="wtf-note">Open a map that shows where it can be found.</div><div class="wtf-mlinks">' + ml.map(function (x) {
          return '<a class="wtf-ml" href="' + esc(mapUrl(x[1])) + '" target="_blank" rel="noopener">' + esc(x[0]) + " ›</a>";
        }).join("") + "</div>";
      }
      [["quests", "Quest rewards"], ["traders", "Sold by traders"], ["trials", "Trials rewards"]].forEach(function (g) {
        var list = d[g[0]];
        if (list && list.length) h += '<div class="wtf-sub">' + g[1] + " <small>" + list.length + '</small></div><div class="wtf-nl">' + rowsHtml(list, 99) + "</div>";
      });
    }
    h += '<div class="wtf-credit">ARC Tracker item data' + (meta.fetched ? " · updated " + esc(meta.fetched) : "") + "</div></div>";
    var need = d && d.neededFor ? d.neededFor : [];
    if (need.length) {
      nf = '<div class="dsec wtf-needed" id="wtfNeeded"><div class="wtf-h"><h3><i></i>Needed for</h3><span class="wtf-ver plain">' + need.length + ' needed</span></div><div class="wtf-nl">' + need.map(function (n) {
        return '<div class="wtf-nr"><b>' + esc(n.name) + "</b><span>" + esc(n.kind) + (n.asks ? " · " + esc(n.asks) : "") + "</span></div>";
      }).join("") + "</div></div>";
    }
    return h + nf;
  }

  var currentCid = null;
  // The detail card's own title is the source of truth (rows inside the card open other items
  // through the widget's internal function, which the wrapper below does not see).
  function detailCid() {
    var host = document.querySelector(".dhost");
    if (!host) return null;
    var h1 = host.querySelector(".dtitle h1") || host.querySelector("h1");
    var nm = h1 ? h1.textContent.trim() : "";
    if (nm) {
      var byName = cidOf("", nm);
      var cat = window.ARC_ITEM_CATALOG || {};
      if (byName && cat[byName]) return byName;
    }
    if (host.__wtfCid) return host.__wtfCid;
    return currentCid;
  }
  function decorateDetail() {
    var host = document.querySelector(".dhost");
    if (!host || !DATA) return;
    var body = host.querySelector(".dbody");
    if (!body) return;
    var info = body.querySelector(".dinfo-sec");
    if (!info) return;
    var cid = detailCid();
    var ex = body.querySelector("#wtfSec");
    if (ex && ex.getAttribute("data-wtf") === cid) return;
    if (ex) { ex.remove(); var n0 = body.querySelector("#wtfNeeded"); if (n0) n0.remove(); }
    if (!cid) return;
    info.insertAdjacentHTML("afterend", sectionHtml(cid));
  }

  // Track which item the detail shows: openItemDetail is wrapped once ARCWidget exists.
  function wrapOpen() {
    var w = W();
    if (!w || !w.openItemDetail || w.openItemDetail.__wtf) return !!w;
    var orig = w.openItemDetail;
    var wrapped = function (id, opts) {
      currentCid = cidOf(id);
      var r = orig.apply(this, arguments);
      var host = document.querySelector(".dhost");
      if (host) host.__wtfCid = currentCid;
      if (!DATA) load();
      decorateDetail();
      return r;
    };
    wrapped.__wtf = true;
    w.openItemDetail = wrapped;
    return true;
  }

  // ---------- tile hints ----------
  function putHint(el, cid, cls, where, kind, pin) {
    var txt = hintFor(cid, kind);
    if (txt && pin) txt = "⌖ " + txt;
    var old = el.querySelector(":scope > .wtfhint");
    if (!txt) { if (old) old.remove(); return; }
    if (old) { if (old.textContent !== txt) old.textContent = txt; return; }
    var s = document.createElement("span");
    s.className = "wtfhint" + (cls ? " " + cls : "");
    s.textContent = txt;
    where(s);
  }
  function nameOf(el, sel) { var n = el.querySelector(sel); return n ? n.textContent.trim() : ""; }
  function decorateTiles() {
    if (!DATA) return;
    document.querySelectorAll("#pWork .o3t[data-witem]").forEach(function (el) {
      var cid = cidOf(el.getAttribute("data-witem"), el.getAttribute("title"));
      putHint(el, cid, "", function (s) { var n = el.querySelector(".o3n"); if (n) n.insertAdjacentElement("afterend", s); else el.appendChild(s); }, "workshop", true);
    });
    document.querySelectorAll("#wishList .wrow.qloot").forEach(function (el) {
      var nm = nameOf(el, ".nm .in");
      putHint(el, cidOf("", nm), "q", function (s) { el.appendChild(s); }, "loot", true);
    });
    document.querySelectorAll("#wishList .wrow[data-wish]").forEach(function (el) {
      var nm = nameOf(el, ".nm");
      putHint(el, cidOf("", nm), "q wl", function (s) { el.appendChild(s); }, "loot", true);
    });
    document.querySelectorAll("#checkList .trow").forEach(function (el) {
      var nm = nameOf(el, ".nm");
      putHint(el, cidOf("", nm), "q tr", function (s) { el.appendChild(s); }, "tracked", false);
    });
  }

  var pending = false;
  function applyAll() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; wrapOpen(); decorateDetail(); decorateTiles(); });
  }
  var mo = new MutationObserver(function () { if (DATA) applyAll(); else if (document.querySelector(".dhost")) load(); });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  var tries = 0, iv = setInterval(function () { if (wrapOpen() || ++tries > 40) clearInterval(iv); }, 250);

  document.addEventListener("click", function (ev) {
    var t = ev.target;
    var show = t.closest && t.closest("[data-wtfshow]");
    if (show) {
      var sec = show.closest(".wtf");
      sec.classList.toggle("wtf-all");
      var n = sec.querySelectorAll(".wtf-cr").length;
      show.textContent = sec.classList.contains("wtf-all") ? "Show fewer ⌃" : "Show all " + n + " ⌄";
      ev.stopPropagation();
      return;
    }
    var mh = t.closest && t.closest("[data-wtfmap]");
    if (mh) {
      var mp = mh.parentElement;
      mp.classList.toggle("open");
      mh.querySelector(".wtf-cv").textContent = mp.classList.contains("open") ? "⌄" : "›";
      ev.stopPropagation();
    }
  }, true);

  window.ARCWhere = { load: load, hintFor: hintFor, data: function () { return DATA; } };
})();
