(function () {
  "use strict";
  var TYPES = {
    newton:     { name: "Newton",     anchor: "newton" },
    mandelbrot: { name: "Mandelbrot", anchor: "mandelbrot" },
    julia:      { name: "Julia",      anchor: "julia" }
  };
  var cache = {};            // type -> array of entries
  var cur = { type: "newton", i: 0 };
  var $ = function (id) { return document.getElementById(id); };
  var img = $("img"), desc = $("desc"), counter = $("counter"), sel = $("type"), go = $("goto");

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function tex(el, src) {
    if (window.katex) {
      try { window.katex.render(src, el, { throwOnError: false, displayMode: false }); return; } catch (e) {}
    }
    el.textContent = src;
  }
  function texHtml(src) { // returns an HTML string; falls back to <code>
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

  // --- function form (no parameter values) -------------------------------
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
  function iterTex(t, e) {
    if (t === "newton") return "z_{n+1} = z_n - \\dfrac{F(z_n)}{F'(z_n)},\\quad z_0 = c";
    if (t === "julia") return "z_{n+1} = z_n + F(z_n),\\quad z_0 = c";
    return "z_{n+1} = z_n + F_c(z_n),\\quad z_0 = c";
  }
  function mapTex(m) { // "A3" -> "A_{3}"
    return m.charAt(0) + "_{" + m.slice(1) + "}";
  }

  // --- parameters ---------------------------------------------------------
  function coefRows(letter, list, mapped) {
    var rows = [];
    list.forEach(function (c) {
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
    row(t === "mandelbrot" ? "Occupied colour wedges" : "Attractors listed", e.n_attractors);
    return '<table class="params">' + rows.join("") + "</table>";
  }

  // --- rendering ----------------------------------------------------------
  var openDetails = false;
  function render() {
    var list = cache[cur.type], e = list[cur.i], T = TYPES[cur.type];
    img.src = e.img;
    img.alt = T.name + " map " + (cur.i + 1) + ": " + e.id;
    counter.textContent = T.name + " \u00b7 " + (cur.i + 1) + " / " + list.length;
    go.max = list.length; go.value = cur.i + 1;
    $("full").href = e.img;
    history.replaceState(null, "", "#" + cur.type + "/" + (cur.i + 1));

    var html = '<p class="row"><span class="label">Map type</span><span class="maptype">' +
      '<a href="maps.html#' + T.anchor + '" title="Explanation of ' + T.name + ' maps">' + T.name + ' map</a></span>' +
      '<span class="badge">' + esc(e.func_type) + '</span></p>' +
      '<p class="row"><span class="label">Function</span><span class="math" id="m-f"></span></p>' +
      '<p class="row"><span class="label">Iteration</span><span class="math" id="m-it"></span></p>';
    if (cur.type === "mandelbrot") {
      html += '<p class="row mapped"><span class="label">Parameter mapped over the plane</span><span id="m-map"></span>' +
        ' &mdash; the pixel value <i>c</i> replaces this coefficient (and is also the start value).</p>';
    }
    html += '<details id="det"' + (openDetails ? " open" : "") + '><summary>Show parameters</summary>' +
      paramsHtml(cur.type, e) + "</details>";
    desc.innerHTML = html;
    tex($("m-f"), funcTex(e) + ",\\quad " + defsTex(e));
    tex($("m-it"), iterTex(cur.type, e));
    if (cur.type === "mandelbrot") tex($("m-map"), mapTex(e.mapping));
    $("det").addEventListener("toggle", function (ev) { openDetails = ev.target.open; });
    preload();
  }

  var keep = [];
  function preload() {
    var list = cache[cur.type], n = list.length; keep = [];
    [1, -1, 2].forEach(function (d) {
      var im = new Image(); im.src = list[(cur.i + d + n) % n].img; keep.push(im);
    });
  }

  function show(i) {
    var n = cache[cur.type].length;
    cur.i = ((i % n) + n) % n;
    render();
  }
  function load(type, idx) {
    cur.type = type; sel.value = type;
    var done = function () { show(idx || 0); };
    if (cache[type]) return done();
    counter.textContent = "Loading\u2026";
    fetch("data/" + type + ".json").then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (d) { cache[type] = d; done(); })
      .catch(function (err) { desc.innerHTML = '<p class="err">Could not load the map list (' + esc(err.message) + ').</p>'; });
  }

  function fromHash() {
    var m = /^#(newton|mandelbrot|julia)(?:\/(\d+))?$/.exec(location.hash);
    return m ? { type: m[1], i: m[2] ? parseInt(m[2], 10) - 1 : 0 } : { type: "newton", i: 0 };
  }

  sel.addEventListener("change", function () { sel.blur(); load(sel.value, 0); });
  $("prev").addEventListener("click", function () { show(cur.i - 1); });
  $("next").addEventListener("click", function () { show(cur.i + 1); });
  go.addEventListener("change", function () {
    var v = parseInt(go.value, 10); if (!isNaN(v)) show(v - 1);
  });
  document.addEventListener("keydown", function (ev) {
    var tg = ev.target && ev.target.tagName;
    if (tg === "INPUT" || tg === "SELECT" || tg === "TEXTAREA" || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === "ArrowLeft") { ev.preventDefault(); show(cur.i - 1); }
    else if (ev.key === "ArrowRight") { ev.preventDefault(); show(cur.i + 1); }
  });
  var tx = null;
  $("stage").addEventListener("touchstart", function (ev) { tx = ev.touches[0].clientX; }, { passive: true });
  $("stage").addEventListener("touchend", function (ev) {
    if (tx === null) return;
    var dx = ev.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50) show(cur.i + (dx < 0 ? 1 : -1));
  });
  window.addEventListener("hashchange", function () {
    var h = fromHash(); if (h.type !== cur.type || h.i !== cur.i) load(h.type, h.i);
  });

  function start() { var h = fromHash(); load(h.type, h.i); }
  if (window.katex || document.readyState === "complete") start();
  else window.addEventListener("load", start);
})();
