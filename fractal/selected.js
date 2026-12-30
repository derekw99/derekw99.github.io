(function () {
  "use strict";
  // Bump ASSET_VER (and the ?v= query in selected.html) when this file changes.
  var ASSET_VER = "20261229215242";
  var TYPE_ORDER = ["Newton", "Mandelbrot", "Julia"];
  var PICK_PREFIX = "fractal-selected-picks:";
  var $ = function (id) { return document.getElementById(id); };
  var data = null;
  var group = null;
  var byName = {};
  var byNum = {};
  var picks = {};
  var batchNameTouched = false;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function mapNum(id) {
    var m = /_(\d+)$/.exec(id || "");
    return m ? m[1] : "";
  }
  function numKey(id) {
    var n = parseInt(id, 10);
    return isNaN(n) ? 0 : n;
  }
  function decode(raw) {
    if (!raw) return "";
    try { return decodeURIComponent(String(raw).replace(/\+/g, " ")); }
    catch (e) { return String(raw); }
  }
  function requestedGroup() {
    var search = /(?:^|[?&])group=([^&#]+)/.exec(location.search || "");
    if (search) return decode(search[1]);
    var hash = /(?:^|#|&)group=([^&/]+)/.exec(location.hash || "");
    return hash ? decode(hash[1]) : "";
  }
  // Older lists have no groups and no item.group. Those are one HiRes folder.
  function normalize(raw) {
    var items = (raw && raw.items) ? raw.items.slice() : [];
    var groups = raw && raw.groups;
    if (!groups || !groups.length) {
      groups = [{ id: "HiRes", label: "HiRes", count: items.length }];
      items.forEach(function (it) { it.group = "HiRes"; });
    } else {
      var known = {};
      groups.forEach(function (g) { if (g && g.id) known[g.id] = 1; });
      var fallback = groups[0].id;
      items.forEach(function (it) {
        if (!it.group || !known[it.group]) it.group = fallback;
      });
      groups.forEach(function (g) {
        if (typeof g.count !== "number") {
          g.count = items.filter(function (it) { return it.group === g.id; }).length;
        }
      });
    }
    return {
      generated: raw && raw.generated,
      count: raw && typeof raw.count === "number" ? raw.count : items.length,
      groups: groups,
      items: items
    };
  }
  function pickGroup(doc) {
    var want = requestedGroup();
    var groups = doc.groups || [];
    for (var i = 0; i < groups.length; i++) if (groups[i].id === want) return groups[i];
    return groups[0];
  }
  function isBatchGroup(g) {
    var id = (g && (g.id || g.label)) || "";
    return /^Batch/i.test(id);
  }
  // Frozen Batch* pages stay clean. HiRes, HiRes2, and a lone default group
  // keep the pick checkboxes.
  function canPick() {
    var groups = (data && data.groups) || [];
    if (groups.length <= 1) return true;
    return !isBatchGroup(group);
  }
  function pickKey(item) {
    if (!item) return "";
    if (item.id) return String(item.id);
    return String(item.name || "");
  }
  function pickStoreKey() {
    return PICK_PREFIX + ((group && group.id) || "HiRes");
  }
  function loadPicks() {
    picks = {};
    if (!canPick()) return;
    var raw = "";
    try { raw = window.localStorage.getItem(pickStoreKey()) || ""; } catch (e) { raw = ""; }
    if (!raw) return;
    var list = [];
    try { list = JSON.parse(raw); } catch (e) { list = []; }
    if (!Array.isArray(list)) return;
    list.forEach(function (key) {
      if (key) picks[String(key)] = 1;
    });
  }
  function savePicks() {
    if (!canPick()) return;
    var list = Object.keys(picks).filter(function (k) { return picks[k]; });
    try { window.localStorage.setItem(pickStoreKey(), JSON.stringify(list)); } catch (e) {}
  }
  function groupItems() {
    return ((data && data.items) || []).filter(function (item) {
      return !group || item.group === group.id;
    });
  }
  function selectedItems() {
    var keys = picks;
    return groupItems().filter(function (item) {
      var key = pickKey(item);
      return key && keys[key];
    });
  }
  function selectedCount() {
    return selectedItems().length;
  }
  function nextBatchName() {
    var max = 0;
    ((data && data.groups) || []).forEach(function (g) {
      var m = /^Batch(\d+)$/i.exec((g && (g.id || g.label)) || "");
      if (!m) return;
      var n = parseInt(m[1], 10);
      if (!isNaN(n) && n > max) max = n;
    });
    return "Batch" + (max + 1);
  }
  function sanitizeBatchName(raw) {
    var s = String(raw == null ? "" : raw).trim();
    s = s.replace(/[^A-Za-z0-9_-]+/g, "");
    return s;
  }
  function batchDisplayName(raw) {
    var s = sanitizeBatchName(raw) || nextBatchName();
    var m = /^batch(\d+)$/i.exec(s);
    if (m) return "Batch" + m[1];
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function batchFileName(raw) {
    return (sanitizeBatchName(raw) || nextBatchName()).toLowerCase() + ".md";
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function localDateStamp(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function sortItems(items) {
    var sort = $("sel-sort") ? $("sel-sort").value : "id";
    return items.slice().sort(function (a, b) {
      if (sort === "type") {
        var ta = TYPE_ORDER.indexOf(a.type);
        var tb = TYPE_ORDER.indexOf(b.type);
        if (ta < 0) ta = 99;
        if (tb < 0) tb = 99;
        if (ta !== tb) return ta - tb;
      }
      var d = numKey(a.id) - numKey(b.id);
      if (d) return d;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }
  function batchListText(items, batchName, when) {
    var name = batchDisplayName(batchName);
    var n = items.length;
    var lines = ["# " + name + " (" + n + " map" + (n === 1 ? "" : "s") +
      ", saved " + localDateStamp(when) + ")"];
    items.forEach(function (item) {
      var id = item.id ? String(item.id) : "";
      var mapName = item.name ? String(item.name) : "";
      if (id && mapName) lines.push("- " + id + "  " + mapName);
      else if (id) lines.push("- " + id);
      else if (mapName) lines.push("- " + mapName);
    });
    return lines.join("\n") + "\n";
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  }
  // Same Blob + attached <a download> pattern as Save Favorites, so iOS Safari
  // saves the .md file instead of opening it in the tab.
  function downloadTextFile(filename, text) {
    var blob = new Blob([text], {
      type: isIOS() ? "application/octet-stream" : "text/markdown;charset=utf-8"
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
    var note = $("sel-save-note");
    if (!note) return;
    note.textContent = msg;
    clearTimeout(saySaveNote.timer);
    saySaveNote.timer = setTimeout(function () { note.textContent = ""; }, 4000);
  }
  function updateBatchBar() {
    var bar = $("sel-batch");
    if (!bar) return;
    var on = canPick();
    bar.hidden = !on;
    if (!on) return;
    var n = selectedCount();
    var picked = $("sel-picked");
    if (picked) picked.textContent = n + " selected";
    var save = $("sel-save-list");
    var clear = $("sel-clear");
    if (save) {
      save.disabled = n < 1;
      save.title = n < 1 ? "Select maps to save a batch list" :
        "Download " + n + " selected map" + (n === 1 ? "" : "s") + " as a batch list";
    }
    if (clear) {
      clear.disabled = n < 1;
      clear.title = n < 1 ? "No maps selected" : "Clear " + n + " selected map" + (n === 1 ? "" : "s");
    }
    var input = $("sel-batch-name");
    if (input && !batchNameTouched) input.value = nextBatchName();
  }
  function setHint() {
    var note = $("sel-note");
    if (!note) return;
    if (canPick()) {
      note.textContent = "Thumbnails of selected high-resolution maps. Click a picture for the full image. Tick a box to pick maps for a batch list.";
    } else {
      note.textContent = "Thumbnails of selected high-resolution maps. Click a picture for the full image.";
    }
  }

  function indexLists(lists) {
    byName = {};
    byNum = {};
    ["newton", "mandelbrot", "julia"].forEach(function (t) {
      (lists[t] || []).forEach(function (e) {
        if (!e || !e.id) return;
        e._folder = t;
        if (!byName[e.id]) byName[e.id] = e;
        var n = mapNum(e.id);
        if (n && !byNum[n]) byNum[n] = e;
      });
    });
  }

  // Same file the gallery's "Open this image full size" link uses: e.img,
  // which is img/<newton|mandelbrot|julia>/<name>.jpg next to this page.
  function fullHref(item) {
    var named = item && item.name ? byName[item.name] : null;
    var numbered = item && item.id ? byNum[String(item.id)] : null;
    var e = named || numbered;
    if (e && e.img) return e.img;
    var id = (item && (item.id || item.name)) || "";
    return "index.html#id=" + encodeURIComponent(id);
  }

  function visibleItems() {
    var items = (data && data.items) || [];
    var type = $("sel-type").value;
    var gid = group && group.id;
    var out = items.filter(function (item) {
      if (gid && item.group !== gid) return false;
      if (!type || type === "any") return true;
      return item.type === type;
    });
    return sortItems(out);
  }

  function tileHtml(item, pickable) {
    var href = fullHref(item);
    var external = href.indexOf("img/") === 0;
    var id = item.id || mapNum(item.name);
    var title = item.title || item.name || id;
    var thumb = item.thumb || "";
    var key = pickKey(item);
    var on = !!(key && picks[key]);
    var open = '<a class="sel-open" href="' + esc(href) + '"' +
      (external ? ' target="_blank" rel="noopener"' : "") +
      '><img src="' + esc(thumb) + '" alt="' + esc(title) + '" loading="lazy" decoding="async" width="800" height="800">' +
      '<div class="sel-cap"><div class="sel-id">#' + esc(id) +
      '<span class="sel-type">' + esc(item.type || "") + '</span></div>' +
      '<p class="sel-title">' + esc(title) + '</p></div></a>';
    if (!pickable) {
      return '<div class="sel-tile">' + open + "</div>";
    }
    return '<div class="sel-tile' + (on ? " is-picked" : "") + '" data-pick="' + esc(key) + '">' +
      '<label class="sel-pick">' +
      '<input type="checkbox"' + (on ? " checked" : "") +
      ' aria-label="Select #' + esc(id) + '">' +
      '<span class="sel-pick-box" aria-hidden="true"></span></label>' +
      open + "</div>";
  }

  function render() {
    var label = (group && (group.label || group.id)) || "Selected";
    var heading = "Selected — " + label;
    document.title = heading + " — Working Fractals";
    if ($("sel-heading")) $("sel-heading").textContent = heading;
    setHint();
    var pool = groupItems();
    var items = visibleItems();
    var count = $("sel-count");
    count.textContent = items.length === pool.length
      ? String(pool.length)
      : items.length + " / " + pool.length;
    updateBatchBar();
    var grid = $("sel-grid");
    if (!items.length) {
      grid.innerHTML = '<p class="err">No selected maps for this filter.</p>';
      return;
    }
    var pickable = canPick();
    grid.innerHTML = items.map(function (item) {
      return tileHtml(item, pickable);
    }).join("");
  }

  function fail(msg) {
    $("sel-grid").innerHTML = '<p class="err">' + esc(msg) + '</p>';
    $("sel-count").textContent = "0";
    var bar = $("sel-batch");
    if (bar) bar.hidden = true;
  }

  function loadJson(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    });
  }

  function togglePick(key, on) {
    if (!key || !canPick()) return;
    if (on) picks[key] = 1;
    else delete picks[key];
    savePicks();
    var tile = null;
    var tiles = $("sel-grid").querySelectorAll(".sel-tile[data-pick]");
    for (var i = 0; i < tiles.length; i++) {
      if (tiles[i].getAttribute("data-pick") === key) { tile = tiles[i]; break; }
    }
    if (tile) {
      tile.classList.toggle("is-picked", !!on);
      var box = tile.querySelector('input[type="checkbox"]');
      if (box && box.checked !== !!on) box.checked = !!on;
    }
    updateBatchBar();
  }

  function saveList() {
    var items = sortItems(selectedItems());
    if (!items.length) {
      saySaveNote("No maps selected.");
      return;
    }
    var input = $("sel-batch-name");
    var raw = input ? input.value : nextBatchName();
    try {
      downloadTextFile(batchFileName(raw), batchListText(items, raw));
      saySaveNote("Saved " + items.length + (items.length === 1 ? " map" : " maps"));
    } catch (e) {
      saySaveNote("Could not save the batch list.");
    }
  }

  function clearPicks() {
    var n = selectedCount();
    if (n < 1) return;
    if (!window.confirm("Clear " + n + " selected map" + (n === 1 ? "" : "s") + "?")) return;
    picks = {};
    savePicks();
    render();
  }

  function start() {
    if (start.done) return;
    start.done = true;
    Promise.all([
      loadJson("selected/selected.json?v=" + ASSET_VER),
      loadJson("data/newton.json?v=" + ASSET_VER).catch(function () { return []; }),
      loadJson("data/mandelbrot.json?v=" + ASSET_VER).catch(function () { return []; }),
      loadJson("data/julia.json?v=" + ASSET_VER).catch(function () { return []; })
    ]).then(function (parts) {
      data = normalize(parts[0] || { items: [] });
      group = pickGroup(data);
      indexLists({ newton: parts[1], mandelbrot: parts[2], julia: parts[3] });
      loadPicks();
      var input = $("sel-batch-name");
      if (input) input.value = nextBatchName();
      render();
    }).catch(function (err) {
      fail("Could not load the selected maps (" + err.message + ").");
    });
    $("sel-type").addEventListener("change", render);
    $("sel-sort").addEventListener("change", render);
    $("sel-grid").addEventListener("change", function (ev) {
      var box = ev.target;
      if (!box || box.type !== "checkbox") return;
      var tile = box.closest ? box.closest(".sel-tile") : null;
      if (!tile) return;
      togglePick(tile.getAttribute("data-pick") || "", box.checked);
    });
    $("sel-grid").addEventListener("click", function (ev) {
      var pick = ev.target && ev.target.closest ? ev.target.closest(".sel-pick") : null;
      if (!pick) return;
      ev.stopPropagation();
    });
    var save = $("sel-save-list");
    if (save) save.addEventListener("click", saveList);
    var clear = $("sel-clear");
    if (clear) clear.addEventListener("click", clearPicks);
    var input = $("sel-batch-name");
    if (input) {
      input.addEventListener("input", function () { batchNameTouched = true; });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
