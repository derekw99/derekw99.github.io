(function () {
  "use strict";
  // Bump ASSET_VER (and the ?v= query on script/css in index.html) on every asset edit.
  var ASSET_VER = "20261229183349";
  // Optional page config. Working Fractals uses the defaults. Public Fractals
  // sets window.FRACTAL_GALLERY before this script runs.
  var CFG = window.FRACTAL_GALLERY || {};
  var SITE = CFG.site === "public" ? "public" : "working";
  var ASSET_BASE = CFG.assetBase || "";
  var DEFAULT_TYPE = CFG.defaultType || (SITE === "public" ? "any" : "newton");
  var MAPS_HREF = CFG.mapsHref || "maps.html";
  var TYPES = {
    newton:     { name: "Newton",     anchor: "newton" },
    mandelbrot: { name: "Mandelbrot", anchor: "mandelbrot" },
    julia:      { name: "Julia",      anchor: "julia" }
  };
  // Labels match GenFractal.py FUNC_* values. E/P is included even though
  // it was omitted from the request, because it is a real function type.
  // Op 0 is Poly (P). Ops 1-4 are Exp (P with E). Ops 5-8 are LE (P with
  // L = ln(E)), the same four operators. E is not combined with L.
  // N = ln(P) replaces P (file tag LP) and repeats that list: pure N, then
  // the same four operators with E (file tags LP and Exp) and with L
  // (file tags LP and LE). title is the file-name tag, shown as a tooltip.
  var FUNCS = [
    { id: "any",  label: "Any",  key: null,  slug: null },
    { id: "P",    label: "P",    key: "P",    slug: "P",       title: "Poly" },
    { id: "P+E",  label: "P+E",  key: "P+E",  slug: "PplusE",  title: "Exp" },
    { id: "P*E",  label: "P*E",  key: "P*E",  slug: "PtimesE", title: "Exp" },
    { id: "P/E",  label: "P/E",  key: "P/E",  slug: "PdivE",   title: "Exp" },
    { id: "E/P",  label: "E/P",  key: "E/P",  slug: "EdivP",   title: "Exp" },
    { id: "P+L",  label: "P+L",  key: "P+L",  slug: "PplusL",  title: "LE: L = ln(E)", log: true },
    { id: "P*L",  label: "P*L",  key: "P*L",  slug: "PtimesL", title: "LE: L = ln(E)", log: true },
    { id: "P/L",  label: "P/L",  key: "P/L",  slug: "PdivL",   title: "LE: L = ln(E)", log: true },
    { id: "L/P",  label: "L/P",  key: "L/P",  slug: "LdivP",   title: "LE: L = ln(E)", log: true },
    { id: "N",    label: "N",    key: "N",    slug: "N",       title: "LP: N = ln(P)", lnP: true },
    { id: "N+E",  label: "N+E",  key: "N+E",  slug: "NplusE",  title: "LP + Exp: N = ln(P)", lnP: true },
    { id: "N*E",  label: "N*E",  key: "N*E",  slug: "NtimesE", title: "LP + Exp: N = ln(P)", lnP: true },
    { id: "N/E",  label: "N/E",  key: "N/E",  slug: "NdivE",   title: "LP + Exp: N = ln(P)", lnP: true },
    { id: "E/N",  label: "E/N",  key: "E/N",  slug: "EdivN",   title: "LP + Exp: N = ln(P)", lnP: true },
    { id: "N+L",  label: "N+L",  key: "N+L",  slug: "NplusL",  title: "LP + LE: N = ln(P), L = ln(E)", lnP: true, log: true },
    { id: "N*L",  label: "N*L",  key: "N*L",  slug: "NtimesL", title: "LP + LE: N = ln(P), L = ln(E)", lnP: true, log: true },
    { id: "N/L",  label: "N/L",  key: "N/L",  slug: "NdivL",   title: "LP + LE: N = ln(P), L = ln(E)", lnP: true, log: true },
    { id: "L/N",  label: "L/N",  key: "L/N",  slug: "LdivN",   title: "LP + LE: N = ln(P), L = ln(E)", lnP: true, log: true }
  ];
  var SLUG = {};
  FUNCS.forEach(function (f) { if (f.slug) SLUG[f.slug.toLowerCase()] = f.id; });

  var cache = {};
  // Published Selected groups. Working Fractals keeps HiRes in the Map type
  // dropdown and hides every Batch* map. Public Fractals shows only Batch*
  // maps, merged into one set, and never lists batch names.
  // Membership is by gallery file name. HiRes sale JPEGs are never used.
  var batchGroups = [];
  var batchById = {};
  var publishedBatchNames = {};
  var selectedReady = false;
  var selectedPromise = null;
  var cur = { type: DEFAULT_TYPE, func: "any", i: 0 };
  var $ = function (id) { return document.getElementById(id); };
  var img = $("img"), desc = $("desc"), topFile = $("top-filename");
  var sel = $("type"), funcSel = $("func"), mapId = $("mapid"), pos = $("pos"), favBtn = $("fav");
  var suggestBox = $("mapid-suggest"), mapNote = $("mapid-note"), posTotal = $("pos-total");
  var suggestItems = [], suggestIdx = -1, suggestGen = 0, allTypesPromise = null;
  var mapIdLock = false, mapIdForceNext = false;
  var openDetails = false;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function tex(el, src) {
    if (!el) return;
    if (window.katex) {
      try { window.katex.render(src, el, { throwOnError: false, displayMode: false }); return; } catch (e) {}
    }
    el.textContent = src;
  }
  function texHtml(src) {
    if (window.katex) {
      try { return window.katex.renderToString(src, { throwOnError: false }); } catch (e) {}
    }
    return "<code>" + esc(src) + "</code>";
  }

  function num(x) { return String(parseFloat(Number(x).toPrecision(6))); }
  function cplx(re, im) {
    if (im === 0) return num(re);
    if (re === 0) return num(im) + "i";
    return num(re) + (im < 0 ? " \u2212 " : " + ") + num(Math.abs(im)) + "i";
  }

  function funcFlag(ft, flag) {
    for (var i = 0; i < FUNCS.length; i++) if (FUNCS[i].id === ft) return !!FUNCS[i][flag];
    return false;
  }
  function isLog(ft) { return funcFlag(ft, "log"); }
  function isLnP(ft) { return funcFlag(ft, "lnP"); }
  // Pure P and pure N have no exponential or log-of-exponential part, so q is unused.
  function isPure(ft) { return ft === "P" || ft === "N"; }
  // L is ln(E) and N is ln(P). The function line writes that logarithm inside
  // F(z) itself (same shape as GenFractal formula_text). The caption does not
  // add a second identity L = ln(E) or N = ln(P).
  function lnOf(expr) { return "\\ln\\bigl(" + expr + "\\bigr)"; }
  function funcTex(e) {
    var poly = "P_{" + e.p + "}(z)";
    var exp = "E_{" + e.q + "}(z)";
    var left = isLnP(e.func_type) ? lnOf(poly) : poly;
    var right = isLog(e.func_type) ? lnOf(exp) : exp;
    var expr;
    switch (e.func_type) {
      case "P":
      case "N":   expr = left; break;
      case "P+E":
      case "P+L":
      case "N+E":
      case "N+L": expr = left + " + " + right; break;
      case "P/E":
      case "P/L":
      case "N/E":
      case "N/L": expr = "\\dfrac{" + left + "}{" + right + "}"; break;
      case "E/P":
      case "L/P":
      case "E/N":
      case "L/N": expr = "\\dfrac{" + right + "}{" + left + "}"; break;
      case "P*E":
      case "P*L":
      case "N*E":
      case "N*L": expr = left + "\\, " + right; break;
      default: return "F(z)";
    }
    return "F(z) = " + expr;
  }
  function defsTex(e) {
    // F(z) already writes ln(P) and ln(E), so skip the L and N identities.
    var parts = [];
    parts.push("P_{" + e.p + "}(z) = \\sum_{m=0}^{" + e.p + "} A_m z^m");
    if (!isPure(e.func_type) && e.q > 0)
      parts.push("E_{" + e.q + "}(z) = \\sum_{m=0}^{" + (e.q - 1) + "} B_m\\, z^m e^{C_m z}");
    return parts.join(",\\qquad ");
  }
  // Newton and Julia pictures vary the start value. A Mandelbrot picture varies
  // one coefficient, named in the map's mapping field (A1, B0, C2, ...).
  function mappedOnTex(t, e) {
    if (t === "mandelbrot") {
      var m = e && e.mapping;
      if (typeof m === "string" && /^[ABC][0-9]+$/.test(m)) return "\\text{mapped on } " + mapTex(m);
      return "\\text{mapped on a coefficient}";
    }
    return "\\text{mapped on } z_0";
  }
  function iterTex(t, e) {
    var tail = ",\\quad " + mappedOnTex(t, e);
    if (t === "newton") return "z_{n+1} = z_n - \\dfrac{F(z_n)}{F'(z_n)}" + tail;
    if (t === "julia") return "z_{n+1} = z_n + F(z_n)" + tail;
    return "z_{n+1} = z_n + F_c(z_n)" + tail;
  }
  function mapTex(m) { return m.charAt(0) + "_{" + m.slice(1) + "}"; }

  function funcMeta(id) {
    for (var i = 0; i < FUNCS.length; i++) if (FUNCS[i].id === id) return FUNCS[i];
    return FUNCS[0];
  }

  // Natural file-name order: Poly2 before Poly10, 99 before 100. A map and its zooms
  // share a name apart from the number at the end, so they land next to each other.
  // The data files are written in this order already; sorting here keeps it true
  // whatever order a file was built in. Filtering keeps this order.
  function natKey(s) {
    return String(s).split(/(\d+)/).map(function (t, i) { return i % 2 ? parseInt(t, 10) : t; });
  }
  function natCmp(a, b) {
    var x = natKey(a.id), y = natKey(b.id), n = Math.min(x.length, y.length);
    for (var i = 0; i < n; i++) {
      if (x[i] < y[i]) return -1;
      if (x[i] > y[i]) return 1;
    }
    return x.length - y.length;
  }

  // Favorites are keyed by map file name (stable across gallery reordering).
  // Cookie is the primary store the user asked for; localStorage is a mirror
  // and the fallback if the cookie would exceed ~4KB.
  var FAV_COOKIE = CFG.favKey || (SITE === "public" ? "public_fractal_favs" : "fractal_favs");
  var FAV_PATH = CFG.favPath || (SITE === "public" ? "/amazingfract" : "/fractal");
  var FAV_MAX = 3500;
  var FAV_AGE = 60 * 60 * 24 * 365 * 10;
  var TYPE_ORDER = ["newton", "mandelbrot", "julia"];
  var favIds = [];
  var favIndex = {};

  function rebuildFavIndex() {
    favIndex = {};
    favIds.forEach(function (id) { favIndex[id] = 1; });
  }
  function favHas(id) { return !!favIndex[id]; }
  function parseFavString(s) {
    if (!s || s === "*") return [];
    return String(s).split(",").map(function (x) { return x.replace(/^\s+|\s+$/g, ""); }).filter(Boolean);
  }
  function uniqueIds(ids) {
    var seen = {}, out = [];
    (ids || []).forEach(function (id) {
      if (id && !seen[id]) { seen[id] = 1; out.push(id); }
    });
    return out;
  }
  function readCookie(name) {
    var parts = document.cookie ? document.cookie.split("; ") : [];
    var prefix = name + "=";
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].indexOf(prefix) === 0) {
        try { return decodeURIComponent(parts[i].slice(prefix.length)); }
        catch (e) { return parts[i].slice(prefix.length); }
      }
    }
    return null;
  }
  function writeCookie(name, value) {
    document.cookie = name + "=" + encodeURIComponent(value) +
      "; path=" + FAV_PATH + "; max-age=" + FAV_AGE + "; SameSite=Lax";
  }
  function loadFavs() {
    var raw = readCookie(FAV_COOKIE);
    var fromCookie = parseFavString(raw);
    var fromLs = [];
    try { fromLs = parseFavString(window.localStorage.getItem(FAV_COOKIE)); } catch (e) {}
    // Cookie is primary when it holds names. The "*" marker means overflow,
    // so fall back to the localStorage mirror. If the cookie is empty but
    // localStorage has names (cookie blocked or trimmed), use that.
    if (raw === "*" || (fromCookie.length === 0 && fromLs.length)) favIds = uniqueIds(fromLs);
    else favIds = uniqueIds(fromCookie.length ? fromCookie : fromLs);
    rebuildFavIndex();
  }
  function saveFavs() {
    var compact = favIds.join(",");
    try { window.localStorage.setItem(FAV_COOKIE, compact); } catch (e) {}
    var encoded = encodeURIComponent(compact);
    if (encoded.length > FAV_MAX) writeCookie(FAV_COOKIE, "*");
    else writeCookie(FAV_COOKIE, compact);
  }
  function favAdd(id) {
    if (!id || favHas(id)) return;
    favIds.push(id);
    rebuildFavIndex();
    saveFavs();
  }
  function favRemove(id) {
    if (!favHas(id)) return;
    favIds = favIds.filter(function (x) { return x !== id; });
    rebuildFavIndex();
    saveFavs();
  }
  function fillTypeLabel() {
    var opt = sel && sel.querySelector('option[value="favorites"]');
    if (opt) opt.textContent = "Favorites (" + favIds.length + ")";
    fillBatchOptions();
    updateSaveButton();
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  // Local time, so the name matches this export and the next click gets a new file.
  function favoritesFilename(d) {
    d = d || new Date();
    return "fractal-favorites-" +
      d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "-" +
      pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()) + ".txt";
  }
  function favoritesFileText() {
    return favIds.length ? favIds.join("\n") + "\n" : "";
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    // iPadOS 13+ reports a desktop Mac user agent.
    return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  }
  // Blob plus an in-document <a download> click. The anchor stays attached
  // long enough for iOS Safari to start the save; octet-stream there makes
  // Safari download the .txt instead of opening the text in the tab.
  function downloadTextFile(filename, text) {
    var blob = new Blob([text], {
      type: isIOS() ? "application/octet-stream" : "text/plain;charset=utf-8"
    });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 40000);
  }
  function saySaveNote(msg) {
    var note = $("save-favs-note");
    if (!note) return;
    note.textContent = msg;
    clearTimeout(saySaveNote.timer);
    saySaveNote.timer = setTimeout(function () { note.textContent = ""; }, 4000);
  }
  function updateSaveButton() {
    var btn = $("save-favs");
    if (!btn) return;
    var n = favIds.length;
    btn.disabled = n < 1;
    if (n < 1) {
      btn.title = "No favorites yet. Star a map, or press F, to save it here.";
      btn.setAttribute("aria-label", "Save Favorites, no favorites yet");
    } else {
      btn.title = "Download " + n + " favorite map " + (n === 1 ? "name" : "names") + " as a text file";
      btn.setAttribute("aria-label", "Save Favorites (" + n + ")");
    }
  }
  function saveFavorites() {
    if (!favIds.length) {
      saySaveNote("No favorites yet.");
      return;
    }
    try {
      downloadTextFile(favoritesFilename(), favoritesFileText());
      saySaveNote("Saved " + favIds.length + (favIds.length === 1 ? " map" : " maps"));
    } catch (e) {
      saySaveNote("Could not save favorites.");
    }
  }
  function looksLikeBatch(t) {
    return /^batch/i.test(String(t || ""));
  }
  function assetUrl(rel) {
    if (!rel) return rel;
    var s = String(rel);
    if (/^(?:[a-z]+:)?\/\//i.test(s) || s.charAt(0) === "/") return s;
    return ASSET_BASE + s;
  }
  function inPublishedBatch(id) {
    return !!(id && publishedBatchNames[id]);
  }
  function keepCatalogEntry(e) {
    if (!e || !e.id) return false;
    if (SITE === "public") return inPublishedBatch(e.id);
    return !inPublishedBatch(e.id);
  }
  function looksLikeHiRes(t) {
    return /^HiRes$/i.test(String(t || ""));
  }
  function looksLikePublished(t) {
    return looksLikeBatch(t) || looksLikeHiRes(t);
  }
  function isBatchType(t) {
    return !!(t && batchById[t]);
  }
  function isCombinedView(t) {
    return t === "favorites" || t === "any" || isBatchType(t) || looksLikePublished(t);
  }
  function decodeParam(raw) {
    if (!raw) return "";
    try { return decodeURIComponent(String(raw).replace(/\+/g, " ")); }
    catch (e) { return String(raw); }
  }
  function batchNatCmp(a, b) {
    var as = String((a && (a.id || a.label)) || a || "");
    var bs = String((b && (b.id || b.label)) || b || "");
    var x = as.split(/(\d+)/).map(function (t, i) { return i % 2 ? parseInt(t, 10) : t.toLowerCase(); });
    var y = bs.split(/(\d+)/).map(function (t, i) { return i % 2 ? parseInt(t, 10) : t.toLowerCase(); });
    var n = Math.min(x.length, y.length);
    for (var i = 0; i < n; i++) {
      if (x[i] < y[i]) return -1;
      if (x[i] > y[i]) return 1;
    }
    return x.length - y.length;
  }
  function isPublishedBatchGroup(g) {
    var id = (g && (g.id || g.label)) || "";
    if (!id) return false;
    // Working Fractals still lists HiRes. Batch* names stay out of the dropdown.
    if (SITE === "public") return false;
    return looksLikeHiRes(id);
  }
  function publishedGroupCmp(a, b) {
    var aHi = looksLikeHiRes(a && a.id);
    var bHi = looksLikeHiRes(b && b.id);
    if (aHi !== bHi) return aHi ? -1 : 1;
    return batchNatCmp(a, b);
  }
  function canonicalType(t) {
    if (!t) return "";
    var raw = String(t);
    if (raw === "favorites" || raw === "any" || TYPES[raw]) return raw;
    var tl = raw.toLowerCase();
    if (tl === "favorites" || tl === "any" || TYPES[tl]) return tl;
    if (batchById[raw]) return raw;
    for (var i = 0; i < batchGroups.length; i++) {
      if (String(batchGroups[i].id).toLowerCase() === tl) return batchGroups[i].id;
    }
    // Keep a HiRes token until selected.json arrives so a shared URL can restore it.
    if (!selectedReady && SITE !== "public" && looksLikeHiRes(raw)) return raw;
    return "";
  }
  function fillBatchOptions() {
    if (!sel) return;
    var keep = sel.value;
    Array.prototype.slice.call(sel.querySelectorAll("option[data-batch]")).forEach(function (o) {
      if (o.parentNode) o.parentNode.removeChild(o);
    });
    batchGroups.forEach(function (g) {
      var o = document.createElement("option");
      o.value = g.id;
      o.textContent = g.label || g.id;
      o.setAttribute("data-batch", "1");
      sel.appendChild(o);
    });
    if (keep) sel.value = keep;
    if (sel.selectedIndex < 0 && cur.type) sel.value = cur.type;
  }
  function ingestSelected(data) {
    var items = (data && data.items) || [];
    var groups = data && data.groups;
    if (!groups || !groups.length) groups = [];
    var published = [];
    publishedBatchNames = {};
    groups.forEach(function (g) {
      var id = g && (g.id || g.label);
      if (!id) return;
      var names = {};
      items.forEach(function (it) {
        if (!it || it.group !== id) return;
        // Match the regular gallery file name. HiRes sale files are never used.
        if (it.name) names[it.name] = 1;
      });
      if (looksLikeBatch(id)) {
        Object.keys(names).forEach(function (name) { publishedBatchNames[name] = 1; });
        return;
      }
      if (!isPublishedBatchGroup(g)) return;
      // Omit HiRes when the published group is empty.
      if (looksLikeHiRes(id) && !Object.keys(names).length) return;
      published.push({ id: id, label: g.label || id, names: names });
    });
    published.sort(publishedGroupCmp);
    batchGroups = published;
    batchById = {};
    published.forEach(function (g) { batchById[g.id] = g; });
    selectedReady = true;
    fillBatchOptions();
  }
  function fetchSelected() {
    return fetch(assetUrl("selected/selected.json?v=" + ASSET_VER)).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (data) {
      ingestSelected(data);
    }).catch(function () {
      selectedReady = true;
      batchGroups = [];
      batchById = {};
      publishedBatchNames = {};
    });
  }
  function ensureSelectedOnce() {
    if (selectedReady) return Promise.resolve();
    if (!selectedPromise) {
      selectedPromise = fetchSelected().then(function () {
        selectedPromise = null;
      });
    }
    return selectedPromise;
  }
  function batchEntries(batchId) {
    var batch = batchById[batchId];
    if (!batch) return [];
    var names = batch.names || {};
    var seen = {}, out = [];
    TYPE_ORDER.forEach(function (t) {
      (cache[t] || []).forEach(function (e) {
        if (!e || !e.id || seen[e.id]) return;
        if (!names[e.id]) return;
        seen[e.id] = 1;
        out.push(e);
      });
    });
    return out;
  }
  function entryType(e) {
    if (!e) return isCombinedView(cur.type) ? "newton" : (TYPES[cur.type] ? cur.type : "newton");
    if (e._type && TYPES[e._type]) return e._type;
    var id = e.id || "";
    if (id.indexOf("Newton") === 0) return "newton";
    if (id.indexOf("Man") === 0) return "mandelbrot";
    if (id.indexOf("Julia") === 0) return "julia";
    return TYPES[cur.type] ? cur.type : "newton";
  }
  function rememberType(t, list) {
    (list || []).forEach(function (e) { e._type = t; });
  }
  function favoriteEntries() {
    var out = [];
    TYPE_ORDER.forEach(function (t) {
      (cache[t] || []).forEach(function (e) { if (favHas(e.id)) out.push(e); });
    });
    return out;
  }
  // Any is Newton, then Mandelbrot, then Julia. Favorites is a subset of those
  // maps, not a fourth list, so a favorited map is included once, with the
  // metadata, image, and formula of its own type, and is not added again.
  function anyEntries() {
    var seen = {}, out = [];
    TYPE_ORDER.forEach(function (t) {
      (cache[t] || []).forEach(function (e) {
        if (!e || !e.id || seen[e.id]) return;
        seen[e.id] = 1;
        out.push(e);
      });
    });
    return out;
  }
  function sourceList() {
    if (cur.type === "favorites") return favoriteEntries();
    if (cur.type === "any") return anyEntries();
    if (isBatchType(cur.type)) return batchEntries(cur.type);
    return cache[cur.type] || [];
  }
  function viewLabel() {
    if (cur.type === "any") return "Any";
    if (cur.type === "favorites") return "Favorites";
    if (isBatchType(cur.type)) return (batchById[cur.type].label || cur.type);
    return (TYPES[cur.type] || TYPES.newton).name;
  }
  function filtered() {
    var list = sourceList();
    var f = funcMeta(cur.func);
    if (!f.key) return list;
    return list.filter(function (e) { return e.func_type === f.key; });
  }
  function updateFavButton(e) {
    if (!favBtn) return;
    if (!e) {
      favBtn.hidden = true;
      favBtn.setAttribute("aria-pressed", "false");
      return;
    }
    var on = favHas(e.id);
    favBtn.hidden = false;
    favBtn.setAttribute("aria-pressed", on ? "true" : "false");
    favBtn.setAttribute("aria-label", on ? "Remove from favorites" : "Add to favorites");
    favBtn.title = on ? "Remove from favorites (F)" : "Add to favorites (F)";
  }
  function toggleFav() {
    var list = filtered();
    var e = list[cur.i];
    if (!e) return;
    if (favHas(e.id)) favRemove(e.id);
    else favAdd(e.id);
    fillTypeLabel();
    if (cur.type === "favorites") {
      fillFuncOptions();
      show(cur.i);
    } else {
      updateFavButton(e);
    }
  }


  function coefRows(letter, list, mapped) {
    var rows = [];
    (list || []).forEach(function (c) {
      if (mapped === letter + c[0]) return;
      rows.push(texHtml(letter + "_{" + c[0] + "} = " + cplx(c[1], c[2]).replace(/\u2212/g, "-")));
    });
    return rows;
  }
  function symText(mode, which) {
    if (mode === 0) return "0 (all coefficients random" + (which === "P" || which === "N" ? ", leading coefficient 1)" : ")");
    if (mode === 1) {
      if (which === "P") return "1 (single term A_p z^p)";
      if (which === "N") return "1 (single term of P, A_p z^p)";
      if (which === "L") return "1 (single term of E, highest index)";
      return "1 (single term, highest index)";
    }
    if (which === "P") return "2 (terms A_0 and A_p only)";
    if (which === "N") return "2 (terms A_0 and A_p of P only)";
    if (which === "L") return "2 (lowest and highest index of E only)";
    return "2 (lowest and highest index only)";
  }
  function paramsHtml(t, e) {
    var rows = [];
    var log = isLog(e.func_type);
    var lnP = isLnP(e.func_type);
    var pure = isPure(e.func_type);
    function row(k, v) { rows.push("<tr><th>" + k + "</th><td>" + v + "</td></tr>"); }
    row("Map file", "<code>" + esc(e.id) + "</code> <span style='color:var(--muted)'>(" + esc(e.source) + ")</span>");
    var detail = "polynomial degree p = " + e.p;
    if (lnP) detail += ", N = ln(P)";
    if (!pure) detail += log ? ", log terms q = " + e.q + " (L = ln(E))" : ", exponential terms q = " + e.q;
    row("Function type", esc(e.func_type) + " &nbsp;(" + detail + ")");
    row("Polynomial symmetry mode", esc(symText(e.p_sym, lnP ? "N" : "P")));
    if (!pure) row(log ? "Log symmetry mode" : "Exponential symmetry mode", esc(symText(e.q_sym, log ? "L" : "E")));
    var mapped = t === "mandelbrot" ? e.mapping : null;
    if (mapped) row("Mapped parameter", texHtml(mapTex(mapped) + " := c") + " (replaced by the pixel value)");
    var a = coefRows("A", e.A, mapped), b = coefRows("B", e.B, mapped), c = coefRows("C", e.C, mapped);
    row("Non-zero A coefficients", a.length ? a.join("<br>") : "none (other than the mapped one)");
    if (!pure) {
      row("Non-zero B coefficients", b.length ? b.join("<br>") : "none");
      row("Non-zero C coefficients", c.length ? c.join("<br>") : "none");
    }
    row("View centre", texHtml("z_c = " + cplx(e.center[0], e.center[1]).replace(/\u2212/g, "-")));
    row("View width \u00d7 height", num(e.width) + " \u00d7 " + num(e.height) + " (complex plane)");
    row("Image", e.size[0] + " \u00d7 " + e.size[1] + " px");
    row("Max iterations / tolerance", e.max_iter + " / " + e.tolerance);
    row(t === "mandelbrot" ? "Occupied colour wedges" : "Attractors listed", e.n_attractors === 0 && t === "newton" ? "0 (every orbit runs off to infinity)" : e.n_attractors);
    return '<table class="params">' + rows.join("") + "</table>";
  }

  function searchWithoutId() {
    var parts = String(location.search || "").replace(/^\?/, "").split("&").filter(function (p) {
      if (!p || p.slice(0, 3) === "id=") return false;
      // Batch views also keep ?type= so a shared query URL restores the Map type.
      if (p.slice(0, 5) === "type=" || p.slice(0, 8) === "maptype=") return false;
      return true;
    });
    if (isBatchType(cur.type)) parts.push("type=" + encodeURIComponent(cur.type));
    return parts.length ? "?" + parts.join("&") : "";
  }
  function setHash() {
    var f = funcMeta(cur.func);
    var h = "#" + cur.type;
    if (f.slug) h += "/" + f.slug;
    if (filtered().length) h += "/" + (cur.i + 1);
    var next = location.pathname + searchWithoutId() + h;
    if (location.pathname + location.search + location.hash !== next) history.replaceState(null, "", next);
  }
  function requestedId() {
    var search = /(?:^|[?&])id=([^&#]+)/.exec(location.search || "");
    var raw = search ? search[1] : "";
    if (!raw) {
      var hash = /^#id=([^&/]+)/.exec(location.hash || "");
      raw = hash ? hash[1] : "";
    }
    if (!raw) return "";
    try { return decodeURIComponent(raw).replace(/^\s+|\s+$/g, ""); }
    catch (e) { return raw.replace(/^\s+|\s+$/g, ""); }
  }
  function findRequested(want) {
    var q = String(want || "");
    var ql = q.toLowerCase();
    var all = [];
    TYPE_ORDER.forEach(function (t) {
      (cache[t] || []).forEach(function (e) { if (e && e.id) all.push(e); });
    });
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === q || all[i].id.toLowerCase() === ql) return all[i];
    }
    if (/^\d+$/.test(q)) {
      for (var j = 0; j < all.length; j++) if (mapNum(all[j]) === q) return all[j];
    }
    return null;
  }
  function openRequestedId(want) {
    if (posTotal) posTotal.textContent = "Loading\u2026";
    ensureAllTypesOnce().then(function () {
      var hit = findRequested(want);
      if (!hit) {
        load(DEFAULT_TYPE, "any", 0);
        sayMapNote("not found");
        return;
      }
      load(entryType(hit), "any", 0, hit.id);
    }).catch(function (err) {
      desc.innerHTML = '<p class="err">Could not load the map list (' + esc(err.message) + ').</p>';
    });
  }

  function fillFuncOptions() {
    var list = sourceList();
    var counts = {};
    list.forEach(function (e) { counts[e.func_type] = (counts[e.func_type] || 0) + 1; });
    funcSel.innerHTML = "";
    FUNCS.forEach(function (f) {
      var n = f.key ? (counts[f.key] || 0) : list.length;
      var o = document.createElement("option");
      o.value = f.id;
      o.textContent = f.label + " (" + n + ")";
      if (f.title) o.title = f.title;
      funcSel.appendChild(o);
    });
    funcSel.value = funcMeta(cur.func).id;
    if (funcSel.selectedIndex < 0) { cur.func = "any"; funcSel.value = "any"; }
  }

  function setControlsEnabled(on) {
    $("prev").disabled = $("next").disabled = $("rand").disabled = !on;
    if (pos) pos.disabled = !on;
    // Slideshow may continue into other categories, so count those too when loaded.
    var allLoaded = TYPE_ORDER.every(function (t) { return cache[t]; });
    $("slide").disabled = !on || (allLoaded ? slideTotal() : filtered().length) < 2;
  }

  var playing = false, timer = null, slideGen = 0;

  function slideMs() {
    var v = parseInt($("slide-secs").value, 10);
    return (v > 0 ? v : 10) * 1000;
  }
  function clearTimer() {
    if (timer) { clearTimeout(timer); timer = null; }
  }
  // ---- Slideshow across categories -------------------------------------
  // Slideshow order = the Map type dropdown order (Newton, Mandelbrot, Julia, Favorites).
  // Any is the combined view, so it is not a step in that loop. Favorites is skipped
  // while it is empty. Published HiRes and batches stay out of that loop so Newton
  // still advances to Mandelbrot, Julia, then Favorites. The function filter still
  // applies in each category. While Any, HiRes, or a batch is selected, the slideshow
  // stays inside that combined list.
  function slideOrder() {
    var out = [];
    if (sel && sel.options) {
      for (var i = 0; i < sel.options.length; i++) {
        var v = sel.options[i].value;
        if (v === "any" || isBatchType(v) || looksLikePublished(v)) continue;
        if (isType(v) && out.indexOf(v) < 0) out.push(v);
      }
    }
    if (!out.length) out = TYPE_ORDER.concat(["favorites"]);
    return out;
  }
  function ensureAllTypes() {
    var missing = TYPE_ORDER.filter(function (t) { return !cache[t]; });
    return Promise.all(missing.map(fetchType));
  }
  function allTypesLoaded() {
    return TYPE_ORDER.every(function (t) { return cache[t]; });
  }
  function ensureAllTypesOnce() {
    if (allTypesLoaded()) return Promise.resolve();
    if (!allTypesPromise) {
      allTypesPromise = ensureAllTypes().catch(function (err) {
        allTypesPromise = null;
        throw err;
      });
    }
    return allTypesPromise;
  }
  function catList(t) {
    var list = t === "favorites" ? favoriteEntries() : (isBatchType(t) ? batchEntries(t) : (cache[t] || []));
    var f = funcMeta(cur.func);
    if (!f.key) return list;
    return list.filter(function (e) { return e.func_type === f.key; });
  }
  function slideCategories() {
    return slideOrder().filter(function (t) {
      if (t === "favorites" && !favIds.length) return false;
      return catList(t).length > 0;
    });
  }
  function slideTotal() {
    if (isBatchType(cur.type) || looksLikePublished(cur.type)) return filtered().length;
    var n = 0;
    slideCategories().forEach(function (t) { n += catList(t).length; });
    return n;
  }
  // The next slideshow step from the current position: {type, i} or null.
  function nextSlidePos() {
    var list = filtered();
    // Any and a published batch are combined lists. Advance inside them and wrap,
    // instead of stepping into Newton and showing the same maps a second time.
    if ((cur.type === "any" || isBatchType(cur.type) || looksLikePublished(cur.type)) && list.length >= 2) {
      return { type: cur.type, i: (cur.i + 1) % list.length };
    }
    var cats = slideCategories();
    if (!cats.length) return null;
    var k = cats.indexOf(cur.type);
    if (k >= 0 && cur.i + 1 < list.length) return { type: cur.type, i: cur.i + 1 };
    // At the end of the current category (or the current category is not in the cycle,
    // e.g. an empty Favorites view): go to the first map of the next category in order.
    var order = slideOrder();
    var start = order.indexOf(cur.type);
    for (var d = 1; d <= order.length; d++) {
      var t = order[(start + d) % order.length];
      if (cats.indexOf(t) >= 0) return { type: t, i: 0 };
    }
    return null;
  }
  function showSlidePos(p) {
    if (!p) return;
    if (p.type !== cur.type) {
      cur.type = p.type;
      sel.value = cur.type;
      fillTypeLabel();
      fillFuncOptions();
    }
    show(p.i);
  }
  var slidePreparing = false;
  function scheduleAdvance() {
    clearTimer();
    if (!playing || document.hidden) return;
    if (!slidePreparing && TYPE_ORDER.some(function (t) { return !cache[t]; })) {
      slidePreparing = true;
      ensureAllTypes().then(function () {
        slidePreparing = false;
        if (playing) bumpTimer();
      }).catch(function () { slidePreparing = false; });
      return;
    }
    if (slideTotal() < 2) return;
    timer = setTimeout(advanceSlide, slideMs());
  }
  function bumpTimer() {
    slideGen += 1;
    scheduleAdvance();
  }
  function advanceSlide() {
    timer = null;
    if (!playing || document.hidden) return;
    var pos = nextSlidePos();
    if (!pos || slideTotal() < 2) return;
    // Any is not a slideshow category, so catList does not hold it. While the
    // show stays on the current view (including a wrap inside Any), use that view.
    var nextList = pos.type === cur.type ? filtered() : catList(pos.type);
    var next = nextList[pos.i];
    if (!next) return;
    var gen = ++slideGen;
    var im = new Image();
    var done = false;
    var goNext = function () {
      if (done || gen !== slideGen || !playing || document.hidden) return;
      done = true;
      showSlidePos(pos);
    };
    im.onload = goNext;
    im.onerror = goNext;
    im.src = next.img;
    if (im.complete) goNext();
    setTimeout(goNext, 8000);
  }
  function setPlaying(on) {
    playing = !!on;
    var btn = $("slide");
    btn.setAttribute("aria-pressed", playing ? "true" : "false");
    btn.classList.toggle("is-playing", playing);
    btn.textContent = playing ? "❚❚ Pause" : "▶ Slideshow";
    clearTimer();
    if (playing) scheduleAdvance();
  }
  function toggleSlide() {
    if (!playing && slideTotal() < 2) return;
    setPlaying(!playing);
  }
  var publicSlideArmed = false;
  function maybeStartPublicSlideshow() {
    if (SITE !== "public" || publicSlideArmed) return;
    if (!$("slide") || slideTotal() < 2) return;
    publicSlideArmed = true;
    setPlaying(true);
  }

  function setTopFile(name) {
    if (!topFile) return;
    topFile.textContent = name || "";
    if (name) topFile.setAttribute("title", name);
    else topFile.removeAttribute("title");
  }

  function syncHeaderVar() {
    var h = document.querySelector(".gallery-top");
    if (h) document.documentElement.style.setProperty("--header-h", h.offsetHeight + "px");
  }

  function renderEmpty() {
    $("stage").classList.add("is-empty");
    img.removeAttribute("src");
    img.alt = "No maps";
    var f = funcMeta(cur.func);
    var viewName = viewLabel();
    syncPos(0);
    setTopFile("");
    updateFavButton(null);
    $("full").removeAttribute("href");
    if (cur.type === "favorites" && !favIds.length) {
      desc.innerHTML = '<p class="err">No favorites yet. Click the star next to the file name, or press F, on any map to save it here.</p>';
    } else if (cur.type === "favorites") {
      desc.innerHTML = '<p class="err">None of your favorites match this function filter (' +
        esc(f.label) + "). Choose Any, or favorite a map of that type.</p>";
    } else {
      desc.innerHTML = '<p class="err">No maps for this combination' +
        " (map type " + esc(viewName) + ", function " + esc(f.label) + ").</p>";
    }
    setControlsEnabled(false);
    clearTimer();
    setHash();
    syncHeaderVar();
  }

  var keep = [];
  function preload(list) {
    var n = list.length; keep = [];
    if (n < 2) return;
    [1, -1, 2].forEach(function (d) {
      var im = new Image(); im.src = list[(cur.i + d + n) % n].img; keep.push(im);
    });
  }

  // Small Markdown subset for the what_fractal analysis: "## " headings, "- " bullets,
  // pipe tables, **bold**, `code`. Everything is escaped first.
  function inlineMd(s) {
    return esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>");
  }
  function mdHtml(src) {
    var out = [], list = false, table = null;
    function flush() {
      if (list) { out.push("</ul>"); list = false; }
      if (table) {
        var h = '<table class="params ana-table"><tr>' + table[0].map(function (c) { return "<th>" + inlineMd(c) + "</th>"; }).join("") + "</tr>";
        table.slice(1).forEach(function (r) { h += "<tr>" + r.map(function (c) { return "<td>" + inlineMd(c) + "</td>"; }).join("") + "</tr>"; });
        out.push(h + "</table>"); table = null;
      }
    }
    String(src).split("\n").forEach(function (ln) {
      var t = ln.trim();
      if (/^\|/.test(t)) {
        if (list) { out.push("</ul>"); list = false; }
        var cells = t.replace(/^\||\|$/g, "").split("|").map(function (c) { return c.trim(); });
        if (cells.every(function (c) { return /^:?-+:?$/.test(c); })) return;
        (table = table || []).push(cells); return;
      }
      if (table) flush();
      if (/^- /.test(t)) {
        if (!list) { out.push("<ul>"); list = true; }
        out.push("<li>" + inlineMd(t.slice(2)) + "</li>"); return;
      }
      flush();
      if (/^#{2,4} /.test(t)) { out.push('<p class="ana-h">' + inlineMd(t.replace(/^#+ /, "")) + "</p>"); return; }
      if (t) out.push("<p>" + inlineMd(t) + "</p>");
    });
    flush();
    return out.join("");
  }
  var openAnalysis = false;
  function analysisHtml(a) {
    if (!a || !a.md) return "";
    var parts = a.md.split(/^## Details\s*$/m);
    var summary = parts[0].replace(/^## Summary\s*$/m, "");
    var html = '<div class="analysis"><span class="label">What fractal' +
      (SITE !== "public" && a.v ? ' <span class="ana-v">what_fractal ' + esc(a.v) + "</span>" : "") + "</span>" + mdHtml(summary);
    if (parts[1]) {
      html += '<details id="ana-det"' + (openAnalysis ? " open" : "") + "><summary>Analysis details</summary>" +
        mdHtml(parts[1]) + "</details>";
    }
    return html + "</div>";
  }

  // "colors" is the per-map sentence from the source JSON. "color" is the short
  // scheme name (landing hues / direction wedges) used when that sentence is absent.
  function colorCaption(e) {
    var text = e && e.colors != null ? String(e.colors).replace(/^\s+|\s+$/g, "") : "";
    if (text) return text;
    return e && e.color != null ? String(e.color).replace(/^\s+|\s+$/g, "") : "";
  }

  function render() {
    var list = filtered();
    if (!list.length) { renderEmpty(); return; }
    $("stage").classList.remove("is-empty");
    setControlsEnabled(true);
    if (cur.i < 0 || cur.i >= list.length) cur.i = 0;
    var e = list[cur.i];
    var mapType = entryType(e);
    var T = TYPES[mapType] || TYPES.newton;
    img.src = e.img;
    img.alt = T.name + " map " + (cur.i + 1) + ": " + e.id;
    syncPos(list.length);
    setTopFile(e.id);
    updateFavButton(e);
    $("full").href = e.img;
    setHash();

    var colorLine = colorCaption(e);
    var html = '<p class="row headline"><span class="maptype">' +
      '<a href="' + MAPS_HREF + '#' + T.anchor + '" title="Explanation of ' + T.name + ' maps">' + T.name + ' map</a></span>' +
      '<span class="badge">' + esc(e.func_type) + '</span>' +
      '<span class="filename">' + esc(e.id) + '</span></p>' +
      '<p class="row"><span class="label">Function</span><span class="math" id="m-f"></span></p>' +
      '<p class="row"><span class="label">Iteration</span><span class="math" id="m-it"></span></p>' +
      (colorLine ? '<p class="row"><span class="label">Color</span>' + esc(colorLine) + '</p>' : '') +
      '<details id="det"' + (openDetails ? " open" : "") + '><summary>Show parameters</summary>' +
      paramsHtml(mapType, e) + "</details>";
    html += analysisHtml(e.analysis);
    desc.innerHTML = html;
    tex($("m-f"), funcTex(e) + ",\\quad " + defsTex(e));
    tex($("m-it"), iterTex(mapType, e));
    $("det").addEventListener("toggle", function (ev) { openDetails = ev.target.open; });
    if ($("ana-det")) $("ana-det").addEventListener("toggle", function (ev) { openAnalysis = ev.target.open; });
    preload(list);
    bumpTimer();
    syncHeaderVar();
    maybeStartPublicSlideshow();
  }

  function show(i) {
    var n = filtered().length;
    if (!n) { renderEmpty(); return; }
    cur.i = ((i % n) + n) % n;
    render();
  }

  function currentId() {
    var list = filtered();
    return list[cur.i] ? list[cur.i].id : null;
  }

  function isType(t) {
    return t === "favorites" || t === "any" || !!TYPES[t] || isBatchType(t) ||
      (SITE !== "public" && looksLikeHiRes(t));
  }
  function fetchType(t) {
    return fetch(assetUrl("data/" + t + ".json?v=" + ASSET_VER)).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (d) {
      d = (d || []).filter(keepCatalogEntry);
      d.forEach(function (e) { if (e && e.img) e.img = assetUrl(e.img); });
      d.sort(natCmp);
      rememberType(t, d);
      cache[t] = d;
    });
  }
  function resolveType(type) {
    var canon = canonicalType(type);
    if (canon && (TYPES[canon] || canon === "favorites" || canon === "any" || isBatchType(canon))) return canon;
    if (SITE !== "public" && looksLikeHiRes(type) && !selectedReady) return type;
    return DEFAULT_TYPE;
  }
  function load(type, func, idx, preferId) {
    if (!selectedReady) {
      if (posTotal) posTotal.textContent = "Loading\u2026";
      ensureSelectedOnce().then(function () { load(type, func, idx, preferId); }).catch(function () {
        load(type, func, idx, preferId);
      });
      return;
    }
    cur.type = resolveType(type);
    cur.func = funcMeta(func).id;
    fillBatchOptions();
    sel.value = cur.type;
    if (sel.selectedIndex < 0) { cur.type = DEFAULT_TYPE; sel.value = DEFAULT_TYPE; }
    var apply = function () {
      // Drop stale ids only once every map list is in memory, so a
      // not-yet-loaded type cannot look like a deleted map.
      if (TYPE_ORDER.every(function (t) { return cache[t]; })) {
        var known = {};
        TYPE_ORDER.forEach(function (t) {
          (cache[t] || []).forEach(function (e) { known[e.id] = 1; });
        });
        var kept = favIds.filter(function (id) { return known[id]; });
        if (kept.length !== favIds.length) {
          favIds = kept;
          rebuildFavIndex();
          saveFavs();
        }
      }
      fillTypeLabel();
      fillFuncOptions();
      var list = filtered();
      if (preferId) {
        var j = -1;
        for (var k = 0; k < list.length; k++) if (list[k].id === preferId) { j = k; break; }
        cur.i = j >= 0 ? j : 0;
      } else {
        cur.i = idx || 0;
      }
      render();
    };
    var needed = (cur.type === "favorites" || cur.type === "any" || isBatchType(cur.type)) ? TYPE_ORDER.slice() : [cur.type];
    var missing = needed.filter(function (t) { return !cache[t]; });
    if (!missing.length) return apply();
    if (posTotal) posTotal.textContent = "Loading\u2026";
    setTopFile("");
    updateFavButton(null);
    Promise.all(missing.map(fetchType)).then(apply).catch(function (err) {
      desc.innerHTML = '<p class="err">Could not load the map list (' + esc(err.message) + ').</p>';
    });
  }

  function requestedQueryType() {
    var search = /(?:^|[?&])(?:type|maptype)=([^&#]+)/.exec(location.search || "");
    return search ? decodeParam(search[1]).replace(/^\s+|\s+$/g, "") : "";
  }
  function parseViewToken(token, rest, idx) {
    var type = canonicalType(token) || (SITE !== "public" && looksLikeHiRes(token) ? token : "");
    if (!type) return null;
    var func = "any";
    if (rest) {
      if (/^\d+$/.test(rest)) { idx = rest; }
      else if (SLUG[rest.toLowerCase()]) { func = SLUG[rest.toLowerCase()]; }
    }
    return { type: type, func: func, i: idx ? parseInt(idx, 10) - 1 : 0 };
  }
  function fromHash() {
    var m = /^#([^\/]+)(?:\/([A-Za-z][A-Za-z0-9]*))?(?:\/(\d+))?$/.exec(location.hash || "");
    if (m && m[1] && m[1].indexOf("id=") !== 0) {
      var fromH = parseViewToken(m[1], m[2], m[3]);
      if (fromH) return fromH;
    }
    var qType = requestedQueryType();
    if (qType) {
      var fromQ = parseViewToken(qType, "", "");
      if (fromQ) return fromQ;
    }
    return { type: DEFAULT_TYPE, func: "any", i: 0 };
  }

  function randomMap() {
    var n = filtered().length;
    if (n <= 1) return;
    var j;
    do { j = Math.floor(Math.random() * n); } while (j === cur.i);
    show(j);
  }

  // The # field searches by map id (the digits at the end of the file name,
  // the same number as map_id in the source JSON) or by the full file name.
  // The box on the right is the 1-based place in the current filtered list.
  function mapNum(e) {
    var m = /_(\d+)$/.exec(e && e.id || "");
    return m ? m[1] : "";
  }
  function normQuery(s) {
    s = String(s || "").replace(/^\s+|\s+$/g, "").replace(/^#/, "");
    var slash = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
    if (slash >= 0) s = s.slice(slash + 1);
    return s.replace(/\.(jpe?g|png|json)$/i, "");
  }
  function allLoadedEntries() {
    var seen = {}, out = [];
    TYPE_ORDER.forEach(function (t) {
      (cache[t] || []).forEach(function (e) {
        if (!e || !e.id || seen[e.id]) return;
        seen[e.id] = 1;
        out.push(e);
      });
    });
    return out;
  }
  function rankMatches(q) {
    if (!q) return [];
    var ql = q.toLowerCase();
    var digits = /^\d+$/.test(q);
    var inSet = {};
    filtered().forEach(function (e) { if (e && e.id) inSet[e.id] = 1; });
    var hits = [];
    allLoadedEntries().forEach(function (e) {
      var idl = e.id.toLowerCase();
      var num = mapNum(e);
      var rank = null;
      if (idl === ql) rank = 0;
      else if (digits && num === q) rank = 1;
      else if (digits && num.indexOf(q) === 0) rank = 2;
      else if (idl.indexOf(ql) !== -1) rank = 3;
      else if (digits && num.indexOf(q) !== -1) rank = 4;
      if (rank === null) return;
      hits.push({ e: e, rank: rank, inFilter: !!inSet[e.id] });
    });
    hits.sort(function (a, b) {
      var ae = a.rank <= 1 ? 0 : 1, be = b.rank <= 1 ? 0 : 1;
      if (ae !== be) return ae - be;
      if (a.inFilter !== b.inFilter) return a.inFilter ? -1 : 1;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return natCmp(a.e, b.e);
    });
    return hits;
  }
  function sayMapNote(text) {
    if (!mapNote) return;
    mapNote.textContent = text || "";
    if (sayMapNote.timer) clearTimeout(sayMapNote.timer);
    sayMapNote.timer = null;
    if (text) sayMapNote.timer = setTimeout(function () { mapNote.textContent = ""; }, 2400);
  }
  function hideSuggest() {
    if (!suggestBox) return;
    suggestBox.hidden = true;
    suggestBox.innerHTML = "";
    suggestItems = [];
    suggestIdx = -1;
    if (mapId) {
      mapId.setAttribute("aria-expanded", "false");
      mapId.removeAttribute("aria-activedescendant");
    }
  }
  function paintSuggest() {
    if (!suggestBox) return;
    var nodes = suggestBox.children;
    for (var i = 0; i < nodes.length; i++) {
      var on = i === suggestIdx;
      nodes[i].setAttribute("aria-selected", on ? "true" : "false");
      if (on && nodes[i].scrollIntoView) nodes[i].scrollIntoView({ block: "nearest" });
    }
    if (!mapId) return;
    if (suggestIdx >= 0) mapId.setAttribute("aria-activedescendant", "mapid-opt-" + suggestIdx);
    else mapId.removeAttribute("aria-activedescendant");
  }
  function renderSuggest(hits) {
    if (!suggestBox) return;
    suggestBox.innerHTML = "";
    suggestItems = hits.slice(0, 8);
    suggestIdx = -1;
    if (!suggestItems.length) { hideSuggest(); return; }
    suggestItems.forEach(function (h, idx) {
      var li = document.createElement("li");
      li.id = "mapid-opt-" + idx;
      li.setAttribute("role", "option");
      li.setAttribute("data-i", String(idx));
      li.setAttribute("aria-selected", "false");
      var idSpan = document.createElement("span");
      idSpan.className = "sg-id";
      idSpan.textContent = mapNum(h.e) || h.e.id;
      var nameSpan = document.createElement("span");
      nameSpan.className = "sg-name";
      nameSpan.textContent = h.e.id;
      var meta = document.createElement("span");
      meta.className = "sg-type";
      var typeName = (TYPES[entryType(h.e)] || {}).name || "";
      meta.textContent = typeName + (h.inFilter ? "" : " · other view");
      li.appendChild(idSpan);
      li.appendChild(nameSpan);
      li.appendChild(meta);
      suggestBox.appendChild(li);
    });
    suggestBox.hidden = false;
    if (mapId) mapId.setAttribute("aria-expanded", "true");
  }
  function refreshSuggest() {
    if (!mapId) return;
    var q = normQuery(mapId.value);
    var gen = ++suggestGen;
    if (!q) { hideSuggest(); sayMapNote(""); return; }
    sayMapNote("");
    var apply = function () {
      if (gen !== suggestGen) return;
      if (normQuery(mapId.value) !== q) return;
      renderSuggest(rankMatches(q));
    };
    apply();
    if (!allTypesLoaded()) ensureAllTypesOnce().then(apply).catch(function () {});
  }
  function openMap(e) {
    if (!e) return;
    var list = filtered();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === e.id) { show(i); return; }
    }
    var t = entryType(e);
    var nextType = cur.type;
    if (cur.type === "favorites" || isBatchType(cur.type) || looksLikePublished(cur.type) ||
        (cur.type !== "any" && cur.type !== t)) nextType = t;
    load(nextType, "any", 0, e.id);
  }
  function commitMap() {
    if (!mapId) return;
    var q = normQuery(mapId.value);
    if (!q) { hideSuggest(); sayMapNote(""); return; }
    var gen = ++suggestGen;
    var run = function () {
      if (gen !== suggestGen && normQuery(mapId.value) !== q) return;
      if (normQuery(mapId.value) !== q) return;
      if (suggestIdx >= 0 && suggestItems[suggestIdx]) {
        var picked = suggestItems[suggestIdx].e;
        revealMap(picked);
        return;
      }
      var hits = rankMatches(q);
      renderSuggest(hits);
      var exact = hits.filter(function (h) { return h.rank <= 1; });
      var pool = exact.length ? exact : (hits.length === 1 ? hits : []);
      var inF = pool.filter(function (h) { return h.inFilter; });
      var chosen = null;
      if (inF.length === 1) chosen = inF[0];
      else if (inF.length > 1) {
        sayMapNote(inF.length + " maps with that id");
        suggestIdx = 0;
        paintSuggest();
        return;
      } else if (pool.length === 1) chosen = pool[0];
      else if (exact.length > 1) {
        sayMapNote(exact.length + " maps with that id");
        suggestIdx = 0;
        paintSuggest();
        return;
      } else if (!hits.length) {
        hideSuggest();
        sayMapNote("not found");
        return;
      }
      if (!chosen) return;
      revealMap(chosen.e);
    };
    if (!allTypesLoaded()) ensureAllTypesOnce().then(run).catch(function () { run(); });
    else run();
  }
  function syncMapId(force) {
    if (!mapId) return;
    if (!force && mapIdLock && !mapIdForceNext) return;
    mapIdForceNext = false;
    var list = filtered();
    var e = list.length ? list[cur.i] : null;
    var next = e ? (mapNum(e) || e.id) : "";
    if (mapId.value !== next) mapId.value = next;
  }
  function revealMap(e) {
    mapIdForceNext = true;
    hideSuggest();
    openMap(e);
    if (mapId && document.activeElement === mapId) mapId.select();
  }
  function syncPos(n) {
    if (!pos) return;
    var total = n || 0;
    pos.disabled = total < 1;
    if (document.activeElement !== pos) pos.value = total ? String(cur.i + 1) : "";
    if (posTotal) posTotal.textContent = "/ " + total;
    syncMapId(false);
  }
  function commitPos() {
    if (!pos) return;
    var n = filtered().length;
    if (!n) { syncPos(0); return; }
    var v = parseInt(String(pos.value).replace(/^\s+|\s+$/g, ""), 10);
    if (isNaN(v)) { pos.value = String(cur.i + 1); return; }
    if (v < 1) v = 1;
    if (v > n) v = n;
    pos.value = String(v);
    if (v - 1 !== cur.i) show(v - 1);
  }

  sel.addEventListener("change", function () {
    sel.blur();
    load(sel.value, cur.func, 0);
  });
  funcSel.addEventListener("change", function () {
    funcSel.blur();
    var keep = currentId();
    load(cur.type, funcSel.value, 0, keep);
  });
  if (favBtn) favBtn.addEventListener("click", function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    toggleFav();
  });
  var saveBtn = $("save-favs");
  if (saveBtn) saveBtn.addEventListener("click", function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    saveFavorites();
  });
  $("prev").addEventListener("click", function () { show(cur.i - 1); });
  $("next").addEventListener("click", function () { show(cur.i + 1); });
  $("rand").addEventListener("click", function (ev) { ev.stopPropagation(); randomMap(); });
  $("slide").addEventListener("click", function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    toggleSlide();
  });
  $("slide-secs").addEventListener("change", function () { if (playing) scheduleAdvance(); });
  if (mapId) {
    mapId.addEventListener("input", refreshSuggest);
    mapId.addEventListener("focus", function () {
      mapIdLock = true;
      setTimeout(function () { if (document.activeElement === mapId) mapId.select(); }, 0);
    });
    mapId.addEventListener("blur", function () {
      mapIdLock = false;
      hideSuggest();
      sayMapNote("");
      syncMapId(true);
    });
    mapId.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        if (!suggestBox || suggestBox.hidden || !suggestItems.length) return;
        ev.preventDefault();
        if (ev.key === "ArrowDown") suggestIdx = Math.min(suggestItems.length - 1, suggestIdx + 1);
        else suggestIdx = Math.max(-1, suggestIdx - 1);
        paintSuggest();
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        commitMap();
      } else if (ev.key === "Escape") {
        if (suggestBox && !suggestBox.hidden) { ev.preventDefault(); hideSuggest(); }
      }
    });
  }
  if (suggestBox) {
    suggestBox.addEventListener("mousedown", function (ev) { ev.preventDefault(); });
    suggestBox.addEventListener("click", function (ev) {
      var n = ev.target;
      while (n && n !== suggestBox && n.tagName !== "LI") n = n.parentNode;
      if (!n || n === suggestBox) return;
      var idx = parseInt(n.getAttribute("data-i"), 10);
      if (!suggestItems[idx]) return;
      revealMap(suggestItems[idx].e);
    });
  }
  document.addEventListener("click", function (ev) {
    var n = ev.target;
    while (n) {
      if (n === mapId || n === suggestBox) return;
      if (n.classList && n.classList.contains("field-mapid")) return;
      n = n.parentNode;
    }
    hideSuggest();
  });
  if (pos) {
    pos.addEventListener("focus", function () { pos.select(); });
    pos.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); commitPos(); return; }
      if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^\d$/.test(ev.key)) {
        ev.preventDefault();
      }
    });
    pos.addEventListener("input", function () {
      var cleaned = pos.value.replace(/[^\d]/g, "");
      if (cleaned !== pos.value) pos.value = cleaned;
    });
    pos.addEventListener("change", commitPos);
    pos.addEventListener("blur", commitPos);
  }
  document.addEventListener("keydown", function (ev) {
    var tg = ev.target && ev.target.tagName;
    if (tg === "INPUT" || tg === "SELECT" || tg === "TEXTAREA" || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === "ArrowLeft") { ev.preventDefault(); show(cur.i - 1); }
    else if (ev.key === "ArrowRight") { ev.preventDefault(); show(cur.i + 1); }
    else if (ev.key === "r" || ev.key === "R") { ev.preventDefault(); randomMap(); }
    else if (ev.key === "f" || ev.key === "F") { ev.preventDefault(); toggleFav(); }
    else if (ev.key === " " || ev.key === "Spacebar") {
      if (tg === "BUTTON") return;
      ev.preventDefault();
      toggleSlide();
    }
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) clearTimer();
    else if (playing) scheduleAdvance();
  });
  var tx = null;
  $("stage").addEventListener("touchstart", function (ev) { tx = ev.touches[0].clientX; }, { passive: true });
  $("stage").addEventListener("touchend", function (ev) {
    if (tx === null) return;
    var dx = ev.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50) show(cur.i + (dx < 0 ? 1 : -1));
  });
  window.addEventListener("hashchange", function () {
    var want = requestedId();
    if (want) { openRequestedId(want); return; }
    var h = fromHash();
    if (h.type !== cur.type || h.func !== cur.func || h.i !== cur.i) load(h.type, h.func, h.i);
  });

  window.addEventListener("resize", syncHeaderVar);

  function start() {
    if (start.done) return;
    start.done = true;
    loadFavs();
    fillTypeLabel();
    syncHeaderVar();
    ensureSelectedOnce().then(function () {
      fillBatchOptions();
      var want = requestedId();
      if (want) openRequestedId(want);
      else {
        var h = fromHash();
        load(h.type, h.func, h.i);
      }
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
