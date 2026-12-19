(function () {
  "use strict";
  // Bump ASSET_VER (and the ?v= query on this script) when the menu changes.
  var ASSET_VER = "20261218203350";

  function decode(raw) {
    if (!raw) return "";
    try { return decodeURIComponent(String(raw).replace(/\+/g, " ")); }
    catch (e) { return String(raw); }
  }
  function currentGroup() {
    var search = /(?:^|[?&])group=([^&#]+)/.exec(location.search || "");
    if (search) return decode(search[1]);
    var hash = /(?:^|#|&)group=([^&/]+)/.exec(location.hash || "");
    return hash ? decode(hash[1]) : "";
  }
  function onSelectedPage() {
    return /selected\.html$/.test(location.pathname) || /\/selected\/?$/.test(location.pathname);
  }
  function groupsOf(data) {
    var items = (data && data.items) || [];
    var groups = data && data.groups;
    if (!groups || !groups.length) {
      return [{ id: "HiRes", label: "HiRes", count: items.length }];
    }
    return groups.map(function (g) {
      var count = typeof g.count === "number" ? g.count : items.filter(function (it) {
        return it && it.group === g.id;
      }).length;
      return { id: g.id, label: g.label || g.id, count: count };
    });
  }

  function boot(root) {
    var fallback = root.querySelector(".sel-menu-fallback");
    var btn = root.querySelector(".sel-menu-btn");
    var list = root.querySelector(".sel-menu-list");
    if (!btn || !list) return;
    var open = false;

    function place() {
      list.style.left = "0";
      list.style.right = "auto";
      var r = list.getBoundingClientRect();
      if (r.right > window.innerWidth - 8) {
        list.style.left = "auto";
        list.style.right = "0";
      }
    }
    function setOpen(next) {
      open = !!next;
      list.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) place();
    }
    function close() { setOpen(false); }
    btn.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(!open);
    });
    document.addEventListener("click", function (ev) {
      if (!root.contains(ev.target)) close();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && open) {
        ev.preventDefault();
        close();
        btn.focus();
      }
    });
    btn.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        setOpen(true);
        var first = list.querySelector("a");
        if (first) first.focus();
      }
    });
    list.addEventListener("keydown", function (ev) {
      var links = Array.prototype.slice.call(list.querySelectorAll("a"));
      var i = links.indexOf(document.activeElement);
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        if (!links.length) return;
        var next = ev.key === "ArrowDown" ? i + 1 : i - 1;
        if (next < 0) next = links.length - 1;
        if (next >= links.length) next = 0;
        links[next].focus();
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        close();
        btn.focus();
      }
    });

    fetch("selected/selected.json?v=" + ASSET_VER).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (data) {
      var groups = groupsOf(data);
      if (!groups.length) throw new Error("empty");
      var here = onSelectedPage();
      var active = currentGroup();
      var known = false;
      groups.forEach(function (g) { if (g.id === active) known = true; });
      if (here && !known) active = groups[0].id;
      list.innerHTML = "";
      groups.forEach(function (g) {
        var li = document.createElement("li");
        li.setAttribute("role", "none");
        var a = document.createElement("a");
        a.setAttribute("role", "menuitem");
        a.href = "selected.html?group=" + encodeURIComponent(g.id);
        a.textContent = (g.label || g.id) + " (" + g.count + ")";
        if (here && g.id === active) a.setAttribute("aria-current", "page");
        li.appendChild(a);
        list.appendChild(li);
      });
      if (fallback) fallback.hidden = true;
      btn.hidden = false;
    }).catch(function () {
      if (fallback) fallback.hidden = false;
      btn.hidden = true;
      close();
    });
  }

  function start() {
    var menus = document.querySelectorAll("[data-selected-menu]");
    for (var i = 0; i < menus.length; i++) boot(menus[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
