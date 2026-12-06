(function () {
  "use strict";
  // Bump ASSET_VER (and the ?v= query on script/css in index.html) on every asset edit.
  var ASSET_VER = "20261206b";
  var SYSTEMS = [
    { id: "freesoc", name: "FreeSoc" },
    { id: "welfaresoc", name: "WelfareSoc" },
    { id: "welfaretax", name: "Welfare&Tax" }
  ];
  var SYS = {};
  SYSTEMS.forEach(function (s) { SYS[s.id] = s; });

  var manifest = null;
  var cur = { system: "freesoc", i: 0, movie: 0 };
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function paramOf(c, name) {
    var rows = c && c.params ? c.params : [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i][0] === name) return String(rows[i][1]);
    }
    return null;
  }

  function finite(v) {
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function fmt(v, digits) {
    var n = finite(v);
    if (n == null) return "n/a";
    return n.toFixed(digits);
  }

  function fmtParam(v) {
    var n = finite(v);
    if (n == null) return "n/a";
    var abs = Math.abs(n);
    if (abs !== 0 && abs < 0.001) return n.toExponential(3);
    if (abs >= 100) return n.toFixed(2);
    if (abs >= 1) return n.toFixed(4);
    return n.toPrecision(4);
  }

  function caseSubtitle(c) {
    var bits = [];
    var n = paramOf(c, "N");
    if (n) bits.push("N=" + n);
    var pct = paramOf(c, "PercentInTxn");
    if (pct) bits.push(pct + "% txn");
    var welfare = paramOf(c, "WelfareAmt");
    if (welfare && welfare !== "0") bits.push("welfare $" + welfare);
    var tax = paramOf(c, "TaxRate");
    var period = paramOf(c, "TaxPeriod");
    if (tax && tax !== "0" && period && period !== "0") bits.push("tax " + tax + "%");
    var income = paramOf(c, "Income");
    var every = paramOf(c, "IncomePeriod");
    if (income && income !== "0" && every && every !== "0") bits.push("income $" + income);
    return bits.join(" · ");
  }

  function closeSidebarMobile() {
    document.body.classList.remove("sidebar-open");
    var btn = $("sidebar-toggle");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function casesOf(sys) {
    if (!manifest) return [];
    return (manifest.order[sys] || []).map(function (k) { return manifest.cases[k]; }).filter(Boolean);
  }

  function renderSidebar() {
    var list = casesOf(cur.system);
    var title = (SYS[cur.system] ? SYS[cur.system].name : cur.system) + " (" + list.length + ")";
    var head = $("sidebar-title");
    var btn = $("sidebar-toggle");
    if (head) head.textContent = title;
    if (btn) btn.textContent = "Cases · " + title;
    var nav = $("case-list");
    if (!nav) return;
    nav.innerHTML = list.map(function (c, i) {
      var sub = caseSubtitle(c);
      var href = "#" + cur.system + "/" + encodeURIComponent(c.key);
      return "<a class='case-item" + (i === cur.i ? " is-current" : "") + "' href='" + href
        + "' data-i='" + i + "'>"
        + "<span class='case-num'>" + (i + 1) + "</span>"
        + "<span class='case-text'><span class='case-key'>" + esc(c.key) + "</span>"
        + (sub ? "<span class='case-sub'>" + esc(sub) + "</span>" : "")
        + "</span></a>";
    }).join("") || "<p class='case-empty'>No cases in this scenario.</p>";
    var active = nav.querySelector(".is-current");
    if (active && active.scrollIntoView) {
      try { active.scrollIntoView({ block: "nearest", inline: "nearest" }); }
      catch (e) { active.scrollIntoView(false); }
    }
  }

  function current() {
    var list = casesOf(cur.system);
    if (!list.length) return null;
    if (cur.i < 0) cur.i = 0;
    if (cur.i >= list.length) cur.i = list.length - 1;
    return list[cur.i];
  }

  function caseUrl(c, filename) {
    return "cases/" + encodeURIComponent(c.key) + "/" + filename;
  }

  function setHash(replace) {
    var c = current();
    var hash = "#" + cur.system + (c ? "/" + encodeURIComponent(c.key) : "");
    if (replace) history.replaceState(null, "", hash);
    else if (location.hash !== hash) history.pushState(null, "", hash);
  }

  function parseHash() {
    var raw = (location.hash || "").replace(/^#/, "");
    if (!raw) return false;
    var parts = raw.split("/");
    var sys = parts[0], key = parts[1] ? decodeURIComponent(parts.slice(1).join("/")) : null;
    if (SYS[sys]) {
      cur.system = sys;
      if (key) {
        var list = casesOf(sys);
        var i = list.findIndex(function (c) { return c.key === key; });
        if (i >= 0) { cur.i = i; return true; }
      }
      cur.i = 0;
      return true;
    }
    if (manifest && manifest.cases[decodeURIComponent(raw)]) {
      var c = manifest.cases[decodeURIComponent(raw)];
      cur.system = c.system;
      var list2 = casesOf(c.system);
      cur.i = Math.max(0, list2.findIndex(function (x) { return x.key === c.key; }));
      return true;
    }
    return false;
  }

  function governmentOn(c) {
    var welfare = finite(paramOf(c, "WelfareAmt"));
    var tax = finite(paramOf(c, "TaxRate"));
    var period = finite(paramOf(c, "TaxPeriod"));
    return (welfare != null && welfare !== 0) || (tax != null && tax !== 0 && period != null && period !== 0);
  }

  function renderFits(c) {
    var fits = c.fits;
    if (!fits) return "<p>No stdev fit was recorded for this case.</p>";
    var cands = fits.candidates || [];
    var best = null;
    for (var i = 0; i < cands.length; i++) {
      if (cands[i].name === fits.best) best = cands[i];
    }
    var html = "<div class='fit-block'><h3>Stdev fit</h3>";
    if (best && best.success) {
      var params = best.parameters || {};
      var keys = Object.keys(params);
      html += "<p class='fit-eq'>Best fit <span class='badge'>" + esc(best.name) + "</span> "
        + "<code>" + esc(best.formula || "") + "</code></p>";
      html += "<p class='fit-eq'><code>" + esc(best.equation || "") + "</code></p>";
      if (keys.length) {
        html += "<p>Parameters: " + keys.map(function (k) {
          return esc(k) + " = " + esc(fmtParam(params[k]));
        }).join(", ");
        if (best.asymptote != null) html += ". Asymptote a = " + esc(fmtParam(best.asymptote));
        html += ".</p>";
      }
      html += "<p>R² = " + fmt(best.r_squared, 4)
        + " · RMSE = " + fmt(best.rmse, 3)
        + " · AIC = " + fmt(best.aic, 1) + "</p>";
    } else {
      html += "<p>No candidate converged.</p>";
    }
    if (cands.length) {
      html += "<table class='fits'><thead><tr><th>Fit</th><th>Equation</th><th>R²</th><th>ΔAIC</th></tr></thead><tbody>";
      cands.forEach(function (cand) {
        var mark = cand.name === fits.best ? " is-best" : "";
        var eq = cand.success ? (cand.equation || cand.formula || "") : (cand.message || "did not converge");
        html += "<tr class='" + mark + "'><td>" + esc(cand.name) + "</td><td class='eq'>"
          + esc(eq) + "</td><td>" + (cand.success ? fmt(cand.r_squared, 4) : "n/a")
          + "</td><td>" + (cand.success ? fmt(cand.delta_aic, 1) : "n/a") + "</td></tr>";
      });
      html += "</tbody></table>";
    }
    if (fits.interpretation) html += "<p class='sys-blurb'>" + esc(fits.interpretation) + "</p>";
    var ratio = finite(fits.final_over_init_w);
    if (ratio != null) {
      html += "<p>Final normalized stdev is " + fmt(ratio * 100, 1) + "% of InitW.</p>";
    }
    html += "</div>";
    return html;
  }

  function render() {
    var list = casesOf(cur.system);
    var c = current();
    $("system").value = cur.system;
    $("goto").value = String(cur.i + 1);
    $("goto").max = String(Math.max(1, list.length));
    $("counter").textContent = list.length
      ? (cur.i + 1) + " / " + list.length + "  " + (SYS[cur.system] ? SYS[cur.system].name : "")
      : "No cases";
    $("prev").disabled = !list.length;
    $("next").disabled = !list.length;
    if (!c) { renderSidebar(); return; }

    var hero = $("hero-img");
    hero.src = caseUrl(c, c.hero || "stdev_fit.png");
    hero.alt = "Normalized stdev fit for " + c.key;
    $("full").href = hero.src;

    var movies = c.movies || (c.movie ? [{ file: c.movie, label: "Wealth movie" }] : []);
    var pick = $("movie-pick"), sel = $("movie-sel"), vid = $("movie"), ph = $("movie-ph");
    if (!movies.length) {
      pick.hidden = true;
      vid.hidden = true;
      vid.pause();
      vid.removeAttribute("src");
      vid.removeAttribute("data-src");
      ph.hidden = false;
    } else {
      ph.hidden = true;
      vid.hidden = false;
      if (movies.length > 1) {
        pick.hidden = false;
        sel.innerHTML = movies.map(function (m, i) {
          return "<option value='" + i + "'" + (i === cur.movie ? " selected" : "") + ">"
            + esc(m.label || m.file) + "</option>";
        }).join("");
      } else {
        pick.hidden = true;
      }
      if (cur.movie < 0 || cur.movie >= movies.length) cur.movie = 0;
      var src = caseUrl(c, movies[cur.movie].file);
      vid.muted = true;
      vid.loop = true;
      vid.autoplay = true;
      vid.setAttribute("muted", "");
      vid.setAttribute("loop", "");
      vid.setAttribute("autoplay", "");
      vid.setAttribute("playsinline", "");
      if (vid.getAttribute("data-src") !== src) {
        vid.setAttribute("data-src", src);
        vid.src = src;
        var playp = vid.play();
        if (playp && playp.catch) playp.catch(function () {});
      }
    }

    var scenario = c.scenario || (SYS[c.system] || {}).name || c.system;
    var head = "<div class='row'><div class='headline'>"
      + "<span class='maptype'><a href='about.html#" + esc(c.system) + "'>"
      + esc(scenario) + "</a></span>"
      + "<span class='filename'>" + esc(c.key) + "</span>"
      + (c.program ? "<span class='badge'>" + esc(c.program) + "</span>" : "")
      + "</div></div>";
    var sum = c.summary ? "<p>" + esc(c.summary) + "</p>" : "";
    var fin = c.final || {};
    var finals = "<p class='final-line'>Final normalized wealth: stdev "
      + fmt(fin.norm_stdev, 2) + ", median " + fmt(fin.norm_median, 2)
      + ", skew " + fmt(fin.skew, 2) + ". Poor " + fmt(fin.poor_pct, 1)
      + "%, rich " + fmt(fin.rich_pct, 1) + "%.";
    if (governmentOn(c)) finals += " Purse $" + fmt(fin.government, 0) + ".";
    finals += "</p>";
    var rows = "";
    (c.params || []).forEach(function (p) {
      rows += "<tr><th>" + esc(p[0]) + "</th><td>" + esc(p[1]) + "</td></tr>";
    });
    var table = rows
      ? "<details open><summary>Parameters</summary><table class='params'>" + rows + "</table></details>"
      : "";
    $("desc").innerHTML = head + sum + finals + renderFits(c) + table;

    var charts = $("charts");
    charts.innerHTML = (c.charts || []).map(function (ch) {
      return "<figure><a href='" + caseUrl(c, ch.file) + "' target='_blank' rel='noopener'>"
        + "<img src='" + caseUrl(c, ch.file) + "' alt='" + esc(ch.caption || ch.kind) + "' decoding='async'></a>"
        + "<figcaption>" + esc(ch.caption || ch.kind) + "</figcaption></figure>";
    }).join("");

    var expl = $("explain");
    var body = (c.explanation || "") + (c.system_text ? "\n\n" + c.system_text : "");
    expl.innerHTML = "<h2>About this run</h2>" + body.split("\n\n").map(function (para) {
      return "<p class='sys-blurb'>" + esc(para).replace(/\n/g, "<br>") + "</p>";
    }).join("") + "<p class='more'><a href='about.html#" + esc(c.system) + "'>More about "
      + esc((SYS[c.system] || {}).name || "this scenario") + "</a>"
      + " · <a href='compare.html'>Compare stdev curves</a></p>";
    renderSidebar();
  }

  function go(delta, replace) {
    var list = casesOf(cur.system);
    if (!list.length) return;
    cur.i = (cur.i + delta + list.length) % list.length;
    cur.movie = 0;
    setHash(replace);
    render();
  }

  function bind() {
    $("system").addEventListener("change", function () {
      cur.system = $("system").value;
      cur.i = 0;
      cur.movie = 0;
      setHash(false);
      render();
    });
    $("prev").addEventListener("click", function () { go(-1); });
    $("next").addEventListener("click", function () { go(1); });
    $("rand").addEventListener("click", function () {
      var list = casesOf(cur.system);
      if (list.length < 2) return;
      var j;
      do { j = Math.floor(Math.random() * list.length); } while (j === cur.i);
      cur.i = j;
      cur.movie = 0;
      setHash(false);
      render();
    });
    $("goto").addEventListener("change", function () {
      var list = casesOf(cur.system);
      var n = parseInt($("goto").value, 10);
      if (!list.length || !isFinite(n)) return;
      cur.i = Math.min(list.length, Math.max(1, n)) - 1;
      cur.movie = 0;
      setHash(false);
      render();
    });
    $("case-list").addEventListener("click", function (e) {
      var a = e.target.closest ? e.target.closest("a.case-item") : null;
      if (!a) return;
      e.preventDefault();
      var i = parseInt(a.getAttribute("data-i"), 10);
      if (isFinite(i) && i !== cur.i) {
        cur.i = i;
        cur.movie = 0;
        setHash(false);
        render();
      }
      closeSidebarMobile();
    });
    $("sidebar-toggle").addEventListener("click", function () {
      var open = document.body.classList.toggle("sidebar-open");
      this.setAttribute("aria-expanded", open ? "true" : "false");
    });
    var movieSel = $("movie-sel");
    if (movieSel) movieSel.addEventListener("change", function () {
      cur.movie = parseInt($("movie-sel").value, 10) || 0;
      render();
    });
    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable))
        return;
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
      else if (e.key === "r" || e.key === "R") { e.preventDefault(); $("rand").click(); }
    });
    window.addEventListener("hashchange", function () {
      parseHash();
      cur.movie = 0;
      render();
    });
  }

  function init(data) {
    manifest = data;
    SYSTEMS.forEach(function (s) {
      var n = casesOf(s.id).length;
      var opt = document.querySelector("#system option[value='" + s.id + "']");
      if (opt) opt.textContent = s.name + " (" + n + ")";
    });
    parseHash();
    if (!casesOf(cur.system).length) {
      for (var k = 0; k < SYSTEMS.length; k++) {
        if (casesOf(SYSTEMS[k].id).length) { cur.system = SYSTEMS[k].id; cur.i = 0; break; }
      }
    }
    bind();
    setHash(true);
    render();
  }

  fetch("data/manifest.json?v=" + ASSET_VER)
    .then(function (r) {
      if (!r.ok) throw new Error("Could not load the case list (" + r.status + ")");
      return r.json();
    })
    .then(init)
    .catch(function (err) {
      $("desc").innerHTML = "<p class='err'>" + esc(err.message || err) + "</p>";
    });
})();
