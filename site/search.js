// "Find a page": filters the links of this page's sidebar (every docs page plus the
// headings of the current page). No network calls, no storage. The toggle ships with
// the `hidden` attribute, so without JavaScript there is no control that does nothing.
(function () {
  "use strict";
  var toggle = document.querySelector("[data-search-toggle]");
  var panel = document.getElementById("search");
  if (!toggle || !panel) return;
  var input = panel.querySelector("input");
  var list = panel.querySelector(".search-results");
  var empty = panel.querySelector(".search-empty");

  var menu = document.querySelector("details.menu");
  if (menu) menu.addEventListener("click", function (event) {
    if (event.target.closest("a")) menu.open = false;
  });
  document.querySelectorAll(".table-wrap").forEach(function (wrap) {
    var headers = wrap.querySelectorAll("th");
    if (headers.length < 3) return;
    wrap.classList.add("stacked");
    wrap.querySelectorAll("tbody tr").forEach(function (row) {
      Array.from(row.cells).forEach(function (cell, i) {
        cell.dataset.label = headers[i].textContent;
      });
    });
  });
  var seen = {};
  var items = [];
  Array.prototype.forEach.call(document.querySelectorAll(".side a[href]"), function (a) {
    var href = a.getAttribute("href");
    var text = a.textContent.replace(/\s+/g, " ").trim();
    if (!text || seen[href]) return;
    seen[href] = true;
    var inToc = !!a.closest(".nav-toc");
    items.push({ href: href, text: text, kind: inToc ? "Section" : "Page" });
  });

  function render() {
    var q = input.value.trim().toLowerCase();
    list.textContent = "";
    var shown = 0;
    items.forEach(function (it) {
      if (q && it.text.toLowerCase().indexOf(q) < 0) return;
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.href = it.href;
      a.textContent = it.text;
      var tag = document.createElement("small");
      tag.textContent = it.kind;
      a.appendChild(tag);
      a.addEventListener("click", close);
      li.appendChild(a);
      list.appendChild(li);
      shown++;
    });
    empty.hidden = shown !== 0;
  }

  function open() {
    if (menu) menu.open = false;
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    input.value = "";
    render();
    input.focus();
  }

  function close() {
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }

  toggle.hidden = false;
  toggle.addEventListener("click", function () {
    if (panel.hidden) open();
    else close();
  });
  input.addEventListener("input", render);
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      var first = list.querySelector("a");
      if (first) {
        e.preventDefault();
        close();
        window.location.href = first.href;
      }
    }
  });
  panel.addEventListener("click", function (e) {
    if (e.target === panel) close();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !panel.hidden) {
      close();
      toggle.focus();
    } else if (e.key === "Escape" && menu && menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    } else if ((e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key === "k")) && panel.hidden && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
      e.preventDefault();
      open();
    }
  });
})();
