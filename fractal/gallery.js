(function () {
  "use strict";
  // Bump ASSET_VER (and the ?v= query on script/css in index.html) on every asset edit.
  var ASSET_VER = "20261205215546";
  var TYPES = {
    newton:     { name: "Newton",     anchor: "newton" },
    mandelbrot: { name: "Mandelbrot", anchor: "mandelbrot" },
    julia:      { name: "Julia",      anchor: "julia" }
  };
  // Labels match GenFractal.py FUNC_* values. E/P is included even though
  // it was omitted from the request, because it is a real function type.
  var FUNCS = [
    { id: "any",  label: "Any",  key: null,  slug: null },
    { id: "P",    label: "P",    key: "P",    slug: "P" },
    { id: "P+E",  label: "P+E",  key: "P+E",  slug: "PplusE" },
    { id: "P*E",  label: "P*E",  key: "P*E",  slug: "PtimesE" },
    { id: "P/E",  label: "P/E",  key: "P/E",  slug: "PdivE" },
    { id: "E/P",  label: "E/P",  key: "E/P",  slug: "EdivP" }
  ];
  var SLUG = {};
  FUNCS.forEach(function (f) { if (f.slug) SLUG[f.slug.toLowerCase()] = f.id; });

  var cache = {};
  var cur = { type: "newton", func: "any", i: 0 };
  var $ = function (id) { return document.getElementById(id); };
  var img = $("img"), desc = $("desc"), counter = $("counter"), topFile = $("top-filename");
  var sel = $("type"), funcSel = $("func"), go = $("goto");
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

  function funcTex(e) {
    var P = "P_{" + e.p + "}(z)", E = "E_{" + e.q + "}(z)";
    switch (e.func_type) {
      case "P":   return "F(z) = " + P;
      case "P+E": return "F(z) = " + P + " + " + E;
      case "P/E": return "F(z) = \\dfrac{" + P + "}{" + E + "}";
      case "E/P": return "F(z) = \\dfrac{" + E + "}{" + P + "}";
      case "P*E": return "F(z) = " + P + "\\, " + E;
    }
    return "F(z)";
  }
  function defsTex(e) {
    var s = "P_{" + e.p + "}(z) = \\sum_{m=0}^{" + e.p + "} A_m z^m";
    if (e.func_type !== "P" && e.q > 0)
      s += ",\\qquad E_{" + e.q + "}(z) = \\sum_{m=0}^{" + (e.q - 1) + "} B_m\\, z^m e^{C_m z}";
    return s;
  }
  function iterTex(t) {
    if (t === "newton") return "z_{n+1} = z_n - \\dfrac{F(z_n)}{F'(z_n)},\\quad z_0 = c";
    if (t === "julia") return "z_{n+1} = z_n + F(z_n),\\quad z_0 = c";
    return "z_{n+1} = z_n + F_c(z_n),\\quad z_0 = c";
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

  function filtered() {
    var list = cache[cur.type] || [];
    var f = funcMeta(cur.func);
    if (!f.key) return list;
    return list.filter(function (e) { return e.func_type === f.key; });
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
    if (mode === 0) return "0 (all coefficients random" + (which === "P" ? ", leading coefficient 1)" : ")");
    if (mode === 1) return which === "P" ? "1 (single term A_p z^p)" : "1 (single term, highest index)";
    return which === "P" ? "2 (terms A_0 and A_p only)" : "2 (lowest and highest index only)";
  }
  function paramsHtml(t, e) {
    var rows = [];
    function row(k, v) { rows.push("<tr><th>" + k + "</th><td>" + v + "</td></tr>"); }
    row("Map file", "<code>" + esc(e.id) + "</code> <span style='color:var(--muted)'>(" + esc(e.source) + ")</span>");
    row("Function type", esc(e.func_type) + " &nbsp;(polynomial degree p = " + e.p +
        (e.func_type !== "P" ? ", exponential terms q = " + e.q : "") + ")");
    row("Polynomial symmetry mode", esc(symText(e.p_sym, "P")));
    if (e.func_type !== "P") row("Exponential symmetry mode", esc(symText(e.q_sym, "E")));
    var mapped = t === "mandelbrot" ? e.mapping : null;
    if (mapped) row("Mapped parameter", texHtml(mapTex(mapped) + " := c") + " (replaced by the pixel value)");
    var a = coefRows("A", e.A, mapped), b = coefRows("B", e.B, mapped), c = coefRows("C", e.C, mapped);
    row("Non-zero A coefficients", a.length ? a.join("<br>") : "none (other than the mapped one)");
    if (e.func_type !== "P") {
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

  function setHash() {
    var f = funcMeta(cur.func);
    var h = "#" + cur.type;
    if (f.slug) h += "/" + f.slug;
    if (filtered().length) h += "/" + (cur.i + 1);
    if (location.hash !== h) history.replaceState(null, "", h);
  }

  function fillFuncOptions() {
    var list = cache[cur.type] || [];
    var counts = {};
    list.forEach(function (e) { counts[e.func_type] = (counts[e.func_type] || 0) + 1; });
    funcSel.innerHTML = "";
    FUNCS.forEach(function (f) {
      var n = f.key ? (counts[f.key] || 0) : list.length;
      var o = document.createElement("option");
      o.value = f.id;
      o.textContent = f.label + " (" + n + ")";
      funcSel.appendChild(o);
    });
    funcSel.value = funcMeta(cur.func).id;
    if (funcSel.selectedIndex < 0) { cur.func = "any"; funcSel.value = "any"; }
  }

  function setControlsEnabled(on) {
    $("prev").disabled = $("next").disabled = $("rand").disabled = !on;
    go.disabled = !on;
    $("slide").disabled = !on || filtered().length < 2;
  }

  var playing = false, timer = null, slideGen = 0;

  function slideMs() {
    var v = parseInt($("slide-secs").value, 10);
    return (v > 0 ? v : 10) * 1000;
  }
  function clearTimer() {
    if (timer) { clearTimeout(timer); timer = null; }
  }
  function scheduleAdvance() {
    clearTimer();
    if (!playing || document.hidden) return;
    if (filtered().length < 2) return;
    timer = setTimeout(advanceSlide, slideMs());
  }
  function bumpTimer() {
    slideGen += 1;
    scheduleAdvance();
  }
  function advanceSlide() {
    timer = null;
    if (!playing || document.hidden) return;
    var list = filtered();
    if (list.length < 2) return;
    var next = list[(cur.i + 1) % list.length];
    var gen = ++slideGen;
    var im = new Image();
    var done = false;
    var goNext = function () {
      if (done || gen !== slideGen || !playing || document.hidden) return;
      done = true;
      show(cur.i + 1);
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
    if (!playing && filtered().length < 2 && cache[cur.type]) return;
    setPlaying(!playing);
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
    var T = TYPES[cur.type], f = funcMeta(cur.func);
    counter.textContent = T.name + " · 0 / 0";
    setTopFile("");
    go.value = ""; go.max = 0;
    $("full").removeAttribute("href");
    desc.innerHTML = '<p class="err">No maps for this combination' +
      " (map type " + esc(T.name) + ", function " + esc(f.label) + ").</p>";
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
      (a.v ? ' <span class="ana-v">what_fractal ' + esc(a.v) + "</span>" : "") + "</span>" + mdHtml(summary);
    if (parts[1]) {
      html += '<details id="ana-det"' + (openAnalysis ? " open" : "") + "><summary>Analysis details</summary>" +
        mdHtml(parts[1]) + "</details>";
    }
    return html + "</div>";
  }

  function render() {
    var list = filtered(), T = TYPES[cur.type];
    if (!list.length) { renderEmpty(); return; }
    $("stage").classList.remove("is-empty");
    setControlsEnabled(true);
    if (cur.i < 0 || cur.i >= list.length) cur.i = 0;
    var e = list[cur.i];
    img.src = e.img;
    img.alt = T.name + " map " + (cur.i + 1) + ": " + e.id;
    counter.textContent = T.name + " \u00b7 " + (cur.i + 1) + " / " + list.length;
    setTopFile(e.id);
    go.max = list.length; go.value = cur.i + 1;
    $("full").href = e.img;
    setHash();

    var html = '<p class="row headline"><span class="maptype">' +
      '<a href="maps.html#' + T.anchor + '" title="Explanation of ' + T.name + ' maps">' + T.name + ' map</a></span>' +
      '<span class="badge">' + esc(e.func_type) + '</span>' +
      '<span class="filename">' + esc(e.id) + '</span></p>' +
      '<p class="row"><span class="label">Function</span><span class="math" id="m-f"></span></p>' +
      '<p class="row"><span class="label">Iteration</span><span class="math" id="m-it"></span></p>';
    if (cur.type === "mandelbrot") {
      html += '<p class="row mapped"><span class="label">Parameter mapped over the plane</span><span id="m-map"></span>' +
        ' &mdash; the pixel value <i>c</i> replaces this coefficient (and is also the start value).</p>';
    }
    html += '<details id="det"' + (openDetails ? " open" : "") + '><summary>Show parameters</summary>' +
      paramsHtml(cur.type, e) + "</details>";
    html += analysisHtml(e.analysis);
    desc.innerHTML = html;
    tex($("m-f"), funcTex(e) + ",\\quad " + defsTex(e));
    tex($("m-it"), iterTex(cur.type));
    if (cur.type === "mandelbrot") tex($("m-map"), mapTex(e.mapping));
    $("det").addEventListener("toggle", function (ev) { openDetails = ev.target.open; });
    if ($("ana-det")) $("ana-det").addEventListener("toggle", function (ev) { openAnalysis = ev.target.open; });
    preload(list);
    bumpTimer();
    syncHeaderVar();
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

  function load(type, func, idx, preferId) {
    cur.type = type;
    cur.func = funcMeta(func).id;
    sel.value = type;
    var apply = function () {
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
    if (cache[type]) return apply();
    counter.textContent = "Loading\u2026";
    setTopFile("");
    fetch("data/" + type + ".json?v=" + ASSET_VER).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (d) { d.sort(natCmp); cache[type] = d; apply(); })
      .catch(function (err) {
        desc.innerHTML = '<p class="err">Could not load the map list (' + esc(err.message) + ').</p>';
      });
  }

  function fromHash() {
    var m = /^#(newton|mandelbrot|julia)(?:\/([A-Za-z][A-Za-z0-9]*))?(?:\/(\d+))?$/.exec(location.hash);
    if (!m) return { type: "newton", func: "any", i: 0 };
    var func = "any", rest = m[2], idx = m[3];
    if (rest) {
      if (/^\d+$/.test(rest)) { idx = rest; }
      else if (SLUG[rest.toLowerCase()]) { func = SLUG[rest.toLowerCase()]; }
    }
    return { type: m[1], func: func, i: idx ? parseInt(idx, 10) - 1 : 0 };
  }

  function randomMap() {
    var n = filtered().length;
    if (n <= 1) return;
    var j;
    do { j = Math.floor(Math.random() * n); } while (j === cur.i);
    show(j);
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
  $("prev").addEventListener("click", function () { show(cur.i - 1); });
  $("next").addEventListener("click", function () { show(cur.i + 1); });
  $("rand").addEventListener("click", function (ev) { ev.stopPropagation(); randomMap(); });
  $("slide").addEventListener("click", function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    toggleSlide();
  });
  $("slide-secs").addEventListener("change", function () { if (playing) scheduleAdvance(); });
  go.addEventListener("change", function () {
    var v = parseInt(go.value, 10); if (!isNaN(v)) show(v - 1);
  });
  document.addEventListener("keydown", function (ev) {
    var tg = ev.target && ev.target.tagName;
    if (tg === "INPUT" || tg === "SELECT" || tg === "TEXTAREA" || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === "ArrowLeft") { ev.preventDefault(); show(cur.i - 1); }
    else if (ev.key === "ArrowRight") { ev.preventDefault(); show(cur.i + 1); }
    else if (ev.key === "r" || ev.key === "R") { ev.preventDefault(); randomMap(); }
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
    var h = fromHash();
    if (h.type !== cur.type || h.func !== cur.func || h.i !== cur.i) load(h.type, h.func, h.i);
  });

  window.addEventListener("resize", syncHeaderVar);

  function start() {
    if (start.done) return;
    start.done = true;
    syncHeaderVar();
    var h = fromHash();
    load(h.type, h.func, h.i);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
