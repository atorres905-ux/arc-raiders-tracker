#!/usr/bin/env python3
"""Build resources/where-data.json for the ARC Raiders Tracker PWA.

Source: the server-rendered "Where to find" (and "Needed for") sections of
https://arctracker.io/items/<id>. Pages are cached locally and fetched politely
(~1 request/second, one retry). robots.txt allows /items/ (only /api/ is disallowed).

Usage:
  python3 tools/build-where-data.py                 # use cache, fetch missing
  python3 tools/build-where-data.py --refresh       # re-download every page
  python3 tools/build-where-data.py --cache DIR --out FILE
"""
import argparse, datetime, glob, html, json, os, re, sys, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
UA = "Mozilla/5.0 (arc-raiders-tracker data refresh; personal use)"

def catalog_ids():
    s = open(os.path.join(APP, "resources", "item-catalog.js"), encoding="utf8").read()
    obj = json.loads(s[s.index("=") + 1:].rstrip().rstrip(";"))
    return list(obj.keys())

def fetch(iid, path, refresh):
    if not refresh and os.path.exists(path) and os.path.getsize(path) > 5000:
        return "cached"
    for attempt in (1, 2):
        try:
            req = urllib.request.Request("https://arctracker.io/items/" + iid, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
            with open(path, "wb") as f:
                f.write(data)
            time.sleep(1.1)
            return "ok"
        except urllib.error.HTTPError as e:
            print("HTTP", e.code, iid, file=sys.stderr)
            if e.code == 404:
                time.sleep(1.1)
                return "404"
            time.sleep(5)
        except Exception as e:
            print("ERR", e, iid, file=sys.stderr)
            time.sleep(5)
    return "fail"

def clean(x):
    return re.sub(r"<svg.*?</svg>", "", x, flags=re.S)

def txt(s):
    s = clean(s)
    return [html.unescape(t).strip() for t in re.sub(r"<[^>]+>", "\x00", s).split("\x00") if html.unescape(t).strip()]

def section(s, marker):
    i = s.find(marker)
    if i < 0:
        return None
    st = s.rfind("<section", 0, i)
    en = s.find("<section", st + 10)
    return s[st:en if en > 0 else len(s)]

def blocks(sec):
    """Split the where-to-find section into its id'd sub-blocks."""
    starts = [(m.start(), m.group(1)) for m in re.finditer(r'<div id="(where-to-find-[a-z-]+)"', sec)]
    out = {}
    for k, (pos, sid) in enumerate(starts):
        end = starts[k + 1][0] if k + 1 < len(starts) else len(sec)
        out[sid] = sec[pos:end]
    return out

def parse_item(iid, s):
    sec = section(s, 'id="where-to-find"')
    if sec is None:
        return None
    d = {"v": None, "best": [], "containers": [], "droppedBy": [], "ground": None, "maps": [], "mapLinks": [],
         "quests": [], "traders": [], "trials": [], "neededFor": []}
    m = re.search(r"Game version\s*(?:<!-- -->)?\s*([\d.]+)", sec)
    if m:
        d["v"] = m.group(1)
    b = blocks(sec)
    if "where-to-find-best" in b:
        for li in re.findall(r"<li[^>]*>(.*?)</li>", b["where-to-find-best"], flags=re.S):
            t = [x for x in txt(li) if x not in ("Loot amount", ":", "Loot amount:")]
            if t:
                d["best"].append(t)
    if "where-to-find-containers" in b:
        for row in re.findall(r'<a class="arc-lootrow"[^>]*>(.*?)</a>', b["where-to-find-containers"], flags=re.S):
            t = txt(row)
            if t:
                d["containers"].append(t)
    if "where-to-find-dropped-by" in b:
        part = b["where-to-find-dropped-by"]
        d["droppedBy"] = [txt(a)[0] for a in re.findall(r'<a [^>]*>(.*?)</a>', part, flags=re.S) if txt(a)]
        note = re.search(r'<p class="[^"]*">(.*?)</p>', part, flags=re.S)
        if note and txt(note.group(1)):
            d["droppedNote"] = " ".join(txt(note.group(1)))
    if "where-to-find-ground" in b:
        ps = re.findall(r"<p[^>]*>(.*?)</p>", b["where-to-find-ground"], flags=re.S)
        g = " ".join(" ".join(txt(p)) for p in ps).strip()
        d["ground"] = g or None
    if "where-to-find-by-map" in b:
        for det in re.findall(r"<details[^>]*>(.*?)</details>", b["where-to-find-by-map"], flags=re.S):
            sm = re.search(r"<summary[^>]*>(.*?)</summary>", det, flags=re.S)
            st = txt(sm.group(1)) if sm else []
            areas = []
            for li in re.findall(r"<li[^>]*>(.*?)</li>", det, flags=re.S):
                t = txt(li)
                if not t or t[0].startswith("Open "):
                    continue
                tier = None
                tm = re.search(r'data-tier="(\d)"', li)
                if tm:
                    tier = int(tm.group(1))
                rest = [x for x in t[1:] if x not in ("Loot amount", ":", "Loot amount:")]
                a = {"area": t[0]}
                if tier:
                    a["tier"] = tier
                if rest:
                    a["amount"] = rest[0]
                if len(rest) > 1:
                    a["src"] = rest[-1]
                areas.append(a)
            href = re.search(r'href="(/maps/[^"]+)"', det)
            mp = {"map": st[0] if st else None, "count": st[1] if len(st) > 1 else None, "areas": areas}
            if href:
                mp["href"] = html.unescape(href.group(1))
            d["maps"].append(mp)
    if "where-to-find-on-map" in b:
        for href, inner in re.findall(r'<a[^>]*href="(/maps/[^"]+)"[^>]*>(.*?)</a>', b["where-to-find-on-map"], flags=re.S):
            t = txt(inner)
            if t:
                d["mapLinks"].append([t[0].replace("Open ", "", 1), html.unescape(href)])
    for sid, key in (("where-to-find-quests", "quests"), ("where-to-find-traders", "traders"), ("where-to-find-trials", "trials")):
        if sid in b:
            for row in re.findall(r'<a class="arc-row"[^>]*>(.*?)</a>', b[sid], flags=re.S):
                t = txt(row)
                if t:
                    d[key].append(t)
    # Needed for (server-rendered rows inside a skeleton card)
    nf = section(s, ">Needed for</h2>")
    if nf:
        for href, inner in re.findall(r'<a class="arc-row" href="([^"]+)"[^>]*>(.*?)</a>', nf, flags=re.S):
            t = txt(inner)
            if not t:
                continue
            rest = [x for x in t[1:] if x != "·"]
            kind = rest[0] if rest else ""
            asks = next((x for x in rest[1:] if x.startswith("asks")), "")
            n = {"name": t[0], "kind": kind.strip()}
            if asks:
                n["asks"] = asks.strip()
            d["neededFor"].append(n)
    # status
    plain = " ".join(txt(sec))
    has_loc = bool(d["best"] or d["containers"] or d["droppedBy"] or d["ground"] or d["maps"] or d["mapLinks"])
    has_other = bool(d["quests"] or d["traders"] or d["trials"])
    if has_loc:
        d["status"] = "known"
    elif has_other:
        d["status"] = "other"
    else:
        d["status"] = "unknown"
        d["unknownText"] = "We do not know where to find this item yet." if "Location unknown" in plain else "No container is known to hold this yet."
    # drop empty fields to keep the bundle small
    return {k: v for k, v in d.items() if v not in (None, [], "")}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(HERE, ".where-cache"), help="local HTML cache (git-ignored)")
    ap.add_argument("--out", default=os.path.join(APP, "resources", "where-data.json"))
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--no-fetch", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.cache, exist_ok=True)
    ids = catalog_ids()
    stats = {"ok": 0, "cached": 0, "404": 0, "fail": 0}
    missing = []
    for iid in ids:
        p = os.path.join(a.cache, iid + ".html")
        if a.no_fetch:
            r = "cached" if os.path.exists(p) else "fail"
        else:
            r = fetch(iid, p, a.refresh)
        stats[r] = stats.get(r, 0) + 1
        if r in ("404", "fail") and not os.path.exists(p):
            missing.append(iid)
    items, versions, nosec = {}, {}, []
    for iid in ids:
        p = os.path.join(a.cache, iid + ".html")
        if not os.path.exists(p):
            continue
        s = open(p, encoding="utf8", errors="replace").read()
        d = parse_item(iid, s)
        if d is None:
            nosec.append(iid)
            d = {"status": "unknown", "unknownText": "No location data is published for this item."}
        if d.get("v"):
            versions[d["v"]] = versions.get(d["v"], 0) + 1
        items[iid] = d
    counts = {}
    for d in items.values():
        counts[d["status"]] = counts.get(d["status"], 0) + 1
    gv = max(versions, key=versions.get) if versions else None
    out = {"_meta": {
        "source": "https://arctracker.io/items/<id> (server-rendered 'Where to find' and 'Needed for' sections)",
        "credit": "ARC Tracker item data",
        "fetched": datetime.date.today().isoformat(),
        "gameVersion": gv,
        "items": len(items),
        "coverage": counts,
        "noSection": nosec,
        "fetchFailed": missing,
    }, "items": items}
    with open(a.out, "w", encoding="utf8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(json.dumps({k: v for k, v in out["_meta"].items()}, ensure_ascii=False, indent=1))
    print("fetch", stats, "bytes", os.path.getsize(a.out))

if __name__ == "__main__":
    main()
