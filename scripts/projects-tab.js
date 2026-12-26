/* ARC Raiders Tracker PWA v1.1.7: PROJECTS tab (adapted from XENEON v1.2.9) (Option A — List & Detail).
   Public catalog: https://arctracker.io/api/projects (20s timeout, cached in localStorage, bundled fallback in resources/projects-catalog.js).
   User progress: GET /api/v2/user/projects (projects:read), synced by widget.js (exposed via window.ARCWidget).
   Have counts: live stash + inventory (ARCWidget.owned()). Location hints: window.ARCWhere.hintFor(). */
(function () {
  "use strict";
  var LS_CAT = "arc_projects_catalog_v1";
  var CDN = "https://cdn.arctracker.io/items/v2/";
  var sec = null, lastHtml = "";
  var liveCatalog = null, catTried = false;
  var selectedId = null, selectedPhase = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function isProj() { return document.body.getAttribute("data-view") === "projects"; }
  function W() { return window.ARCWidget || null; }
  function normId(k) { return String(k || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""); }
  function en(v) {
    if (!v) return "";
    if (typeof v === "string") return v;
    return v.en || v["en-US"] || v[Object.keys(v)[0]] || "";
  }

  function normalizeCatalogMap(raw) {
    var src = (raw && raw.projects) || raw || {};
    var out = {};
    Object.keys(src).forEach(function (k) {
      var p = src[k];
      if (!p || typeof p !== "object") return;
      var id = p.id || k;
      var phases = Array.isArray(p.phases) ? p.phases.map(function (ph) {
        var items = Array.isArray(ph.items) ? ph.items : (Array.isArray(ph.requirementItemIds) ? ph.requirementItemIds.map(function (r) {
          return {
            itemId: r.itemId,
            quantity: r.quantity || 1,
            rewards: Array.isArray(r.rewardItemIds) ? r.rewardItemIds.map(function (rw) { return { itemId: rw.itemId, quantity: rw.quantity || 1 }; }) : []
          };
        }) : []);
        var cats = Array.isArray(ph.categories) ? ph.categories : (Array.isArray(ph.requirementCategories) ? ph.requirementCategories.map(function (c) {
          return { category: c.category, kind: c.kind || "", valueRequired: c.valueRequired || 1, text: en(c.localizations) };
        }) : []);
        var rewards = Array.isArray(ph.rewards) ? ph.rewards.map(function (rw) {
          return { itemId: rw.itemId, quantity: rw.quantity || 1 };
        }) : [];
        return {
          phase: Number(ph.phase) || 1,
          name: en(ph.name) || ("Phase " + (ph.phase || 1)),
          description: en(ph.description),
          items: items,
          categories: cats,
          rewards: rewards
        };
      }) : [];
      out[normId(id)] = {
        id: id,
        name: en(p.name) || id.replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }),
        description: en(p.description),
        disabled: !!p.disabled,
        startDate: Number(p.startDate) || 0,
        endDate: Number(p.endDate) || 0,
        phases: phases
      };
    });
    return out;
  }

  function loadCachedCatalog() {
    try {
      var c = JSON.parse(localStorage.getItem(LS_CAT) || "null");
      if (c && c.projects && Date.now() - c.at < 6 * 3600e3) liveCatalog = c.projects;
    } catch (e) {}
  }

  function fetchCatalog(force) {
    if (catTried && !force) return;
    catTried = true;
    if (typeof fetch !== "function") return;
    try {
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);
      var opts = { cache: "no-store", headers: { "Accept": "application/json" } };
      if (ctrl) opts.signal = ctrl.signal;
      fetch("https://arctracker.io/api/projects?_ts=" + Date.now(), opts).then(function (res) {
        clearTimeout(to);
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      }).then(function (j) {
        if (!j || !j.projects) return;
        var norm = normalizeCatalogMap(j);
        if (Object.keys(norm).length) {
          liveCatalog = norm;
          try { localStorage.setItem(LS_CAT, JSON.stringify({ at: Date.now(), projects: norm })); } catch (e) {}
          if (isProj()) { lastHtml = ""; render(); }
        }
      }).catch(function () {
        clearTimeout(to);
        /* Offline / 429 / 5xx / timeout: keep bundled fallback catalog silently */
      });
    } catch (e) {}
  }

  function catalogMap() {
    var base = normalizeCatalogMap(window.ARC_PROJECTS_CATALOG || {});
    if (liveCatalog) {
      Object.keys(liveCatalog).forEach(function (k) { base[k] = liveCatalog[k]; });
    }
    return base;
  }

  function itemIcon(id) {
    var w = W();
    var u = w && w.iconUrl ? w.iconUrl(id) : "";
    return u || (CDN + encodeURIComponent(id) + ".png");
  }
  function itemNameOf(id) {
    var w = W();
    return w && w.itemName ? w.itemName(id) : String(id || "").replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  function detailId(id) {
    var w = W();
    try { if (w && w.catalogId) { var c = w.catalogId(id); if (c) return c; } } catch (e) {}
    return id;
  }
  function itemRarOf(id) {
    var w = W();
    if (w && w.itemRar) return w.itemRar(id);
    return "common";
  }
  function ownedOf(owned, id) {
    if (!owned || !W()) return 0;
    var k = W().qkey(id);
    if (owned.byId[k] !== undefined) return owned.byId[k];
    var nm = W().qkey(itemNameOf(id));
    return owned.byName[nm] || 0;
  }
  function locOf(id) {
    if (!window.ARCWhere || !window.ARCWhere.hintFor) return "";
    var cid = W() && W().catalogId ? W().catalogId(id) : id;
    var h = window.ARCWhere.hintFor(cid || id, "loot");
    return h && h !== "Not yet known" ? h : "";
  }
  function icHtml(id, cls) {
    var r = itemRarOf(id);
    return '<div class="ic rar-' + esc(r) + (cls ? " " + cls : "") + '"><img alt="" src="' + esc(itemIcon(id)) + '" onerror="this.style.visibility=\'hidden\';"></div>';
  }
  function pipsHtml(done, total, cur) {
    var n = Math.max(1, total || 1);
    var s = '<span class="pips">';
    for (var i = 1; i <= n; i++) {
      var c = i <= done ? "d" : (i === cur ? "c" : "");
      s += '<i' + (c ? ' class="' + c + '"' : "") + '></i>';
    }
    return s + "</span>";
  }
  function fmtEndDate(ts) {
    if (!ts || !isFinite(ts)) return "";
    var ms = ts < 1e12 ? ts * 1000 : ts;
    var d = new Date(ms);
    if (isNaN(d.getTime()) || d.getFullYear() >= 2040) return "";
    if (ms < Date.now()) return "Ended " + d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    var day = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    var tm = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    return "Ends " + day + " · " + tm;
  }

  function buildProjects() {
    var cat = catalogMap();
    var w = W(), live = w ? w.live() : null;
    var uMap = (live && live.projects && live.projects.byId) || {};
    var hasUser = Object.keys(uMap).length > 0;
    var now = Date.now();
    var allKeys = {};
    Object.keys(cat).forEach(function (k) { allKeys[k] = true; });
    Object.keys(uMap).forEach(function (k) { allKeys[k] = true; });

    var list = [];
    Object.keys(allKeys).forEach(function (k) {
      var cp = cat[k] || null;
      var up = uMap[k] || null;
      var phases = cp && cp.phases ? cp.phases : [];
      var phasesTotal = (cp && phases.length) || (up && up.phasesTotal) || 0;
      var phasesDone = up ? Math.min(phasesTotal || up.phasesDone, up.phasesDone || 0) : 0;
      var endMs = cp && cp.endDate ? (cp.endDate < 1e12 ? cp.endDate * 1000 : cp.endDate) : 0;
      var expired = endMs > 0 && endMs < now;
      var isPast = (up && (up.history || up.running === false)) || (cp && cp.disabled) || (!up && expired) || (cp && expired && (!up || up.running === false));
      var isComplete = !isPast && ((up && up.completed) || (phasesTotal > 0 && phasesDone >= phasesTotal));
      var curPhase = isComplete ? phasesTotal : (up && up.currentPhase ? up.currentPhase : Math.min(phasesTotal || 1, phasesDone + 1));
      var curPhObj = null;
      for (var i = 0; i < phases.length; i++) if (phases[i].phase === curPhase) { curPhObj = phases[i]; break; }
      if (!curPhObj && phases.length) curPhObj = phases[Math.max(0, Math.min(phases.length - 1, curPhase - 1))];

      list.push({
        key: k,
        id: (cp && cp.id) || (up && up.id) || k,
        name: (cp && cp.name) || (up && up.name) || k.replace(/_/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }),
        description: (cp && cp.description) || "",
        endDate: (cp && cp.endDate) || 0,
        startDate: (cp && cp.startDate) || 0,
        phases: phases,
        phasesTotal: phasesTotal,
        phasesDone: phasesDone,
        currentPhase: curPhase,
        currentPhaseName: (curPhObj && curPhObj.name) || (up && up.currentPhaseName) || "",
        isPast: !!isPast,
        isComplete: !!isComplete,
        hasUserRecord: !!up,
        remainingByItem: (up && up.remainingByItem) || null,
        updatedAt: (up && up.updatedAt) || ""
      });
    });

    var inProg = list.filter(function (p) { return !p.isPast && !p.isComplete; });
    var done = list.filter(function (p) { return p.isComplete; });
    var past = list.filter(function (p) { return p.isPast; });

    // Sort in-progress: started first, then finite soonest end date, then name
    inProg.sort(function (a, b) {
      if ((b.phasesDone > 0) !== (a.phasesDone > 0)) return b.phasesDone > 0 ? 1 : -1;
      var ae = a.endDate && a.endDate < 2200000000 ? a.endDate : 9e12;
      var be = b.endDate && b.endDate < 2200000000 ? b.endDate : 9e12;
      if (ae !== be) return ae - be;
      return a.name.localeCompare(b.name);
    });
    done.sort(function (a, b) { return a.name.localeCompare(b.name); });
    // For past projects: if user has history records, show user's past projects first; otherwise most recent past catalog projects
    past.sort(function (a, b) {
      if (a.hasUserRecord !== b.hasUserRecord) return a.hasUserRecord ? -1 : 1;
      return (b.endDate || 0) - (a.endDate || 0) || a.name.localeCompare(b.name);
    });
    if (hasUser) {
      var userPast = past.filter(function (p) { return p.hasUserRecord; });
      if (userPast.length) past = userPast;
    } else {
      past = past.slice(0, 6);
    }

    return { inProg: inProg, done: done, past: past, all: inProg.concat(done, past), hasUser: hasUser };
  }

  function ensureSection() {
    if (sec && sec.parentNode) return sec;
    var main = document.querySelector(".main");
    if (!main) return null;
    sec = document.createElement("section");
    sec.className = "projtab";
    sec.id = "pProjects";
    main.appendChild(sec);
    sec.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var stepEl = t.closest("[data-pjphase]");
      if (stepEl) {
        selectedPhase = Number(stepEl.getAttribute("data-pjphase")) || null;
        lastHtml = "";
        render();
        ev.stopPropagation();
        return;
      }
      var rowEl = t.closest("[data-pjid]");
      if (rowEl) {
        var nextId = rowEl.getAttribute("data-pjid");
        if (nextId && nextId !== selectedId) {
          selectedId = nextId;
          selectedPhase = null;
          lastHtml = "";
          render();
        }
        ev.stopPropagation();
        return;
      }
    });
    return sec;
  }

  function renderLeft(g, sel) {
    var summary = g.hasUser
      ? (g.inProg.length + " in progress · " + g.done.length + " complete")
      : (g.inProg.length + " active · catalog");
    var h = '<div class="pj-panel A-left"><div class="pj-h"><span class="t">Projects</span><span class="s">' + esc(summary) + '</span></div><div class="pj-b">';

    if (g.inProg.length) {
      h += '<div class="pj-grp"><b>In progress</b> · ' + g.inProg.length + '</div>';
      g.inProg.forEach(function (p) {
        var sub = p.currentPhaseName
          ? ("Phase " + p.currentPhase + " · " + p.currentPhaseName + (!p.hasUserRecord && g.hasUser ? " · not started" : ""))
          : ("Phase " + p.currentPhase + " of " + (p.phasesTotal || "?"));
        h += '<div class="prow' + (sel && sel.key === p.key ? " sel" : "") + '" data-pjid="' + esc(p.key) + '" role="button">'
          + '<div class="pn"><b>' + esc(p.name) + '</b><span>' + esc(sub) + '</span></div>'
          + '<div class="pc"><span class="f">' + p.phasesDone + ' / ' + (p.phasesTotal || "?") + '</span>' + pipsHtml(p.phasesDone, p.phasesTotal, p.currentPhase) + '</div>'
          + '</div>';
      });
    }

    if (g.done.length) {
      h += '<div class="pj-grp">Completed · ' + g.done.length + '</div>';
      g.done.forEach(function (p) {
        h += '<div class="prow done' + (sel && sel.key === p.key ? " sel" : "") + '" data-pjid="' + esc(p.key) + '" role="button">'
          + '<div class="pn"><b>' + esc(p.name) + '</b><span>All ' + p.phasesTotal + ' phases done</span></div>'
          + '<span class="tag ok">✓ Complete</span>'
          + '</div>';
      });
    }

    if (g.past.length) {
      h += '<div class="pj-grp">Past projects · switched off by the game · ' + g.past.length + '</div><div class="hgrid">';
      g.past.forEach(function (p) {
        var frac = p.hasUserRecord ? (p.phasesDone + " / " + (p.phasesTotal || "?")) : ((p.phasesTotal || "?") + " ph");
        h += '<div class="prow hist' + (sel && sel.key === p.key ? " sel" : "") + '" data-pjid="' + esc(p.key) + '" role="button">'
          + '<div class="pn"><b>' + esc(p.name) + '</b></div><span class="muted">' + esc(frac) + '</span></div>';
      });
      h += '</div>';
    }

    if (!g.all.length) {
      h += '<div class="note">No project data loaded yet. Tap Sync to fetch from ARC Tracker.</div>';
    }
    return h + '</div></div>';
  }

  function renderRewards(ph, owned) {
    var list = [];
    if (ph && Array.isArray(ph.rewards) && ph.rewards.length) {
      list = ph.rewards;
    } else if (ph && Array.isArray(ph.items)) {
      ph.items.forEach(function (it) {
        if (Array.isArray(it.rewards)) it.rewards.forEach(function (rw) { list.push(rw); });
      });
    }
    if (!list.length) return '<div class="note" style="border-top:0">No item rewards listed for this phase.</div>';
    var cols = Math.min(4, Math.max(2, list.length));
    return '<div class="rew" style="grid-template-columns:repeat(' + cols + ',minmax(0,1fr))">' + list.slice(0, 8).map(function (r) {
      var nm = itemNameOf(r.itemId);
      var have = ownedOf(owned, r.itemId);
      var qty = r.quantity > 1 ? (" ×" + r.quantity) : "";
      return '<div class="rw" data-detail="' + esc(detailId(r.itemId)) + '" data-detailc="' + have + '" role="button" title="' + esc(nm) + '">'
        + icHtml(r.itemId) + '<span>' + esc(nm + qty) + '</span></div>';
    }).join("") + '</div>';
  }

  function renderBanner(live, g) {
    if (!live) return "";
    if (live.projectsErrorCode === "scope") {
      return '<div class="pj-banner scope"><b>projects:read permission needed</b> — Your ARC Tracker API key doesn’t have <code>projects:read</code> enabled yet. Enable it in your ARC Tracker API key settings and tap Sync to track your progress; public project catalog shown below.</div>';
    }
    if (live.projectsError && !g.hasUser) {
      return '<div class="pj-banner warn"><b>Projects sync · ' + esc(live.projectsError) + '</b> — Showing public project catalog until ARC Tracker syncs.</div>';
    }
    if (!g.hasUser && W() && !W().syncWanted()) {
      return '<div class="pj-banner info"><b>Catalog preview</b> — Add your ARC Tracker App Key and User Key in Settings to track your live project progress and stash counts.</div>';
    }
    return "";
  }


  // iPhone portrait picker (approved mockup): active projects as side-by-side cards, completed / past as chips.
  function renderPicker(g, sel) {
    var summary = g.hasUser
      ? (g.inProg.length + " in progress · " + g.done.length + " complete")
      : (g.inProg.length + " active · catalog");
    var h = '<div class="pick"><div class="pick-h"><span class="t">Projects</span><span class="s">' + esc(summary) + '</span></div>';
    if (g.inProg.length) {
      h += '<div class="pcards">';
      g.inProg.forEach(function (p) {
        var sub = p.currentPhaseName
          ? ("Phase " + p.currentPhase + " · " + p.currentPhaseName + (!p.hasUserRecord && g.hasUser ? " · not started" : ""))
          : ("Phase " + p.currentPhase + " of " + (p.phasesTotal || "?"));
        h += '<div class="pcard' + (sel && sel.key === p.key ? " sel" : "") + '" data-pjid="' + esc(p.key) + '" role="button">'
          + '<b>' + esc(p.name) + '</b><span class="ps">' + esc(sub) + '</span>'
          + '<div class="pf"><span class="f">' + p.phasesDone + ' / ' + (p.phasesTotal || "?") + '</span>' + pipsHtml(p.phasesDone, p.phasesTotal, p.currentPhase) + '</div></div>';
      });
      h += '</div>';
    }
    if (g.done.length) {
      h += '<div class="chips"><span class="cl">Completed</span>';
      g.done.forEach(function (p) {
        h += '<span class="chip ok' + (sel && sel.key === p.key ? " sel" : "") + '" data-pjid="' + esc(p.key) + '" role="button"><i>✓</i> ' + esc(p.name) + ' <small>' + p.phasesDone + ' / ' + p.phasesTotal + '</small></span>';
      });
      h += '</div>';
    }
    if (g.past.length) {
      h += '<div class="chips"><span class="cl">Past</span>';
      g.past.forEach(function (p) {
        var frac = p.hasUserRecord ? (p.phasesDone + " / " + (p.phasesTotal || "?")) : ((p.phasesTotal || "?") + " ph");
        h += '<span class="chip hist' + (sel && sel.key === p.key ? " sel" : "") + '" data-pjid="' + esc(p.key) + '" role="button">' + esc(p.name) + ' <small>' + esc(frac) + '</small></span>';
      });
      h += '</div>';
    }
    if (!g.all.length) h += '<div class="note">No project data loaded yet. Tap Sync to fetch from ARC Tracker.</div>';
    return h + '</div>';
  }

  function renderRight(sel, owned, live, g) {
    var banner = renderBanner(live, g);
    if (!sel) {
      return '<div class="pj-panel A-right"><div class="pj-b">' + banner + '<div class="note">Select a project on the left to inspect its phases, required items, and rewards.</div></div></div>';
    }

    var phases = sel.phases || [];
    var viewPhaseNum = selectedPhase || sel.currentPhase || 1;
    var ph = null, nextPh = null;
    for (var i = 0; i < phases.length; i++) {
      if (phases[i].phase === viewPhaseNum) { ph = phases[i]; nextPh = phases[i + 1] || null; break; }
    }
    if (!ph && phases.length) { ph = phases[0]; viewPhaseNum = ph.phase; nextPh = phases[1] || null; }

    var statusTag = sel.isComplete
      ? '<span class="tag ok">✓ Complete</span>'
      : (sel.isPast
        ? '<span class="tag hist">Past Project</span>'
        : '<span class="tag cur">Phase ' + sel.currentPhase + ' of ' + (sel.phasesTotal || "?") + '</span>');
    var endTxt = fmtEndDate(sel.endDate);

    var h = '<div class="pj-panel A-right"><div class="pj-b" style="gap:10px">'
      + banner
      + '<div class="A-title"><h1>' + esc(sel.name) + '</h1>' + statusTag
      + (endTxt ? '<span class="d" style="margin-left:auto">' + esc(endTxt) + '</span>' : "")
      + '</div>';

    // Phase steps strip
    if (phases.length) {
      var stepCols = Math.min(phases.length, 6);
      h += '<div class="steps" style="grid-template-columns:repeat(' + stepCols + ',minmax(0,1fr))">';
      phases.forEach(function (st) {
        var isDone = sel.isComplete || st.phase <= sel.phasesDone;
        var isCur = !sel.isComplete && !sel.isPast && st.phase === sel.currentPhase;
        var isSel = ph && st.phase === ph.phase;
        var cls = "step" + (isDone ? " done" : (isCur ? " cur" : "")) + (isSel ? " active" : "");
        var kTxt = "Phase " + st.phase + (isDone ? " · ✓ Done" : (isCur ? " · Current" : (st.phase === sel.currentPhase + 1 ? " · Next" : "")));
        var stTxt = "";
        if (isDone) stTxt = "Turned in";
        else if (isCur && sel.remainingByItem && st.items.length) {
          var remCnt = 0;
          st.items.forEach(function (it) { if ((sel.remainingByItem[it.itemId] || 0) > 0) remCnt++; });
          stTxt = remCnt ? (remCnt + (remCnt === 1 ? " item" : " items") + " still to turn in") : (st.items.length + " items");
        } else if (st.items.length) {
          stTxt = st.items.length + (st.items.length === 1 ? " item" : " items");
        } else if (st.categories && st.categories.length) {
          stTxt = "Objective, no items";
        } else {
          stTxt = "Project phase";
        }
        h += '<div class="' + cls + '" data-pjphase="' + st.phase + '" role="button">'
          + '<span class="k">' + esc(kTxt) + '</span><b>' + esc(st.name) + '</b><span class="st">' + esc(stTxt) + '</span></div>';
      });
      h += '</div>';
    }

    // Two-column detail body
    if (!ph) {
      h += '<div class="note">This past project was switched off by the game and has no active phase catalog data. Progress recorded: ' + sel.phasesDone + ' / ' + (sel.phasesTotal || "?") + ' phases.</div>';
      return h + '</div></div>';
    }

    var isCurrentView = !sel.isComplete && !sel.isPast && ph.phase === sel.currentPhase;
    var isPhaseDone = sel.isComplete || ph.phase <= sel.phasesDone;
    var hasRemMap = isCurrentView && sel.remainingByItem && Object.keys(sel.remainingByItem).length > 0;
    var colHdrRight = hasRemMap ? "Have / still needed" : "Have / need";
    var partialNotes = [];

    h += '<div class="A-cols"><div class="pj-sub">'
      + '<div class="sh"><b>Phase ' + ph.phase + ' · ' + esc(ph.name) + '</b><span class="r">' + esc(colHdrRight) + '</span></div>'
      + '<div class="pj-items">';

    if (ph.items && ph.items.length) {
      ph.items.forEach(function (req) {
        var iid = req.itemId;
        var totalNeed = req.quantity || 1;
        var need = totalNeed;
        var covered = isPhaseDone;
        if (hasRemMap) {
          if (sel.remainingByItem[iid] !== undefined) {
            need = sel.remainingByItem[iid];
            if (need <= 0) covered = true;
            else if (need < totalNeed) {
              partialNotes.push("The phase asks for " + totalNeed + " " + itemNameOf(iid) + " in total; ARC Tracker says " + need + " still needed, so " + (totalNeed - need) + " look already turned in.");
            }
          } else {
            covered = true;
            need = 0;
          }
        }
        var have = ownedOf(owned, iid);
        var nm = itemNameOf(iid);
        var loc = locOf(iid);
        var ready = !covered && have >= need;
        h += '<div class="irow' + (covered ? " cov" : "") + '" data-detail="' + esc(detailId(iid)) + '" data-detailc="' + have + '" role="button">'
          + icHtml(iid)
          + '<div class="nm"><b>' + esc(nm) + '</b>' + (loc ? '<span class="loc">' + esc(loc) + '</span>' : "") + '</div>';
        if (covered) {
          h += '<span class="tag ok">✓ ' + (isPhaseDone ? "Turned in" : "No longer needed") + '</span>';
        } else {
          h += '<span class="hv num' + (ready ? " ok" : " miss") + '">' + have + ' <small>/ ' + need + (hasRemMap ? " still needed" : "") + '</small></span>'
            + (ready ? '<span class="tag ready">Ready</span>' : '<span class="tag warn">Need ' + Math.max(0, need - have) + '</span>');
        }
        h += '<span class="chev">›</span></div>';
      });
    } else if (ph.categories && ph.categories.length) {
      ph.categories.forEach(function (c) {
        var txt = c.text || ph.description || c.category;
        h += '<div class="pj-obj"><b>Objective</b><p>' + esc(txt) + '</p></div>';
      });
    } else if (ph.description) {
      h += '<div class="pj-obj"><b>Phase objective</b><p>' + esc(ph.description) + '</p></div>';
    } else {
      h += '<div class="note" style="border-top:0">No item requirements listed for this phase.</div>';
    }

    h += '</div>';
    if (partialNotes.length) {
      h += '<div class="note">' + esc(partialNotes[0]) + '</div>';
    }
    h += '<div class="note" style="margin-top:auto">Tap an item to open its detail card with the full <b>Where to find</b> panel.</div>';
    h += '</div>';

    // Right sub-panel: rewards + up next
    h += '<div class="pj-sub"><div class="sh"><b>Phase ' + ph.phase + ' rewards</b></div>'
      + renderRewards(ph, owned);

    if (nextPh) {
      h += '<div class="sh" style="border-top:1px solid var(--line)"><b>Up next · Phase ' + nextPh.phase + ' ' + esc(nextPh.name) + '</b></div>';
      if (nextPh.description) {
        h += '<div class="pj-next-desc">' + esc(nextPh.description) + '</div>';
      }
      if ((nextPh.rewards && nextPh.rewards.length) || (nextPh.items && nextPh.items.some(function (x) { return x.rewards && x.rewards.length; }))) {
        h += renderRewards(nextPh, owned);
      } else if (nextPh.items && nextPh.items.length) {
        h += '<div class="note" style="border-top:0">Requires ' + nextPh.items.map(function (it) { return it.quantity + "× " + itemNameOf(it.itemId); }).join(", ") + '.</div>';
      }
    } else {
      h += '<div class="sh" style="border-top:1px solid var(--line)"><b>Project status</b></div>'
        + '<div class="pj-next-desc">' + (sel.isComplete ? "All phases of this project are complete." : (sel.isPast ? "This project is no longer active in-game." : "This is the final phase of " + esc(sel.name) + ".")) + '</div>';
    }

    h += '</div></div></div></div>';
    return h;
  }

  function render() {
    if (!ensureSection()) return;
    if (!isProj()) return;
    fetchCatalog(false);
    var g = buildProjects();
    var sel = null;
    if (selectedId) {
      for (var i = 0; i < g.all.length; i++) if (g.all[i].key === selectedId) { sel = g.all[i]; break; }
    }
    if (!sel && g.all.length) {
      sel = g.all[0];
      selectedId = sel.key;
      selectedPhase = null;
    }
    var w = W(), live = w ? w.live() : null;
    var owned = w && live && live.stash ? w.owned() : null;
    var html = renderLeft(g, sel) + renderPicker(g, sel) + renderRight(sel, owned, live, g);
    if (html !== lastHtml) {
      sec.innerHTML = html;
      lastHtml = html;
    }
  }

  function init() {
    loadCachedCatalog();
    new MutationObserver(function () { if (isProj()) render(); }).observe(document.body, { attributes: true, attributeFilter: ["data-view", "data-mode"] });
    ensureSection();
    render();
    setInterval(function () { if (isProj() && !document.hidden) render(); }, 2500);
    window.addEventListener("resize", function () { lastHtml = ""; if (isProj()) render(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  window.__arcProjects = { render: function () { lastHtml = ""; render(); }, select: function (id) { selectedId = id; selectedPhase = null; lastHtml = ""; render(); } };
})();
