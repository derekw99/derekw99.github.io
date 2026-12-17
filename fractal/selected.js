(function () {
  "use strict";
  // Bump ASSET_VER (and the ?v= query in selected.html) when this file changes.
  var ASSET_VER = "20261217182042";
  var TYPE_ORDER = ["Newton", "Mandelbrot", "Julia"];
  var $ = function (id) { return document.getElementById(id); };
  var data = null;
  var group = null;
  var byName = {};
  var byNum = {};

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
    var sort = $("sel-sort").value;
    var gid = group && group.id;
    var out = items.filter(function (item) {
      if (gid && item.group !== gid) return false;
      if (!type || type === "any") return true;
      return item.type === type;
    });
    out.sort(function (a, b) {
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
    return out;
  }

  function render() {
    var label = (group && (group.label || group.id)) || "Selected";
    var heading = "Selected — " + label;
    document.title = heading + " — Fractal Maps";
    if ($("sel-heading")) $("sel-heading").textContent = heading;
    var pool = (data && data.items || []).filter(function (item) {
      return !group || item.group === group.id;
    });
    var items = visibleItems();
    var count = $("sel-count");
    count.textContent = items.length === pool.length
      ? String(pool.length)
      : items.length + " / " + pool.length;
    var grid = $("sel-grid");
    if (!items.length) {
      grid.innerHTML = '<p class="err">No selected maps for this filter.</p>';
      return;
    }
    grid.innerHTML = items.map(function (item) {
      var href = fullHref(item);
      var external = href.indexOf("img/") === 0;
      var id = item.id || mapNum(item.name);
      var title = item.title || item.name || id;
      var thumb = item.thumb || "";
      return '<a class="sel-tile" href="' + esc(href) + '"' +
        (external ? ' target="_blank" rel="noopener"' : "") +
        '><img src="' + esc(thumb) + '" alt="' + esc(title) + '" loading="lazy" decoding="async" width="800" height="800">' +
        '<div class="sel-cap"><div class="sel-id">#' + esc(id) +
        '<span class="sel-type">' + esc(item.type || "") + '</span></div>' +
        '<p class="sel-title">' + esc(title) + '</p></div></a>';
    }).join("");
  }

  function fail(msg) {
    $("sel-grid").innerHTML = '<p class="err">' + esc(msg) + '</p>';
    $("sel-count").textContent = "0";
  }

  function loadJson(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    });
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
      render();
    }).catch(function (err) {
      fail("Could not load the selected maps (" + err.message + ").");
    });
    $("sel-type").addEventListener("change", render);
    $("sel-sort").addEventListener("change", render);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
