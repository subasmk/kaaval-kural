/* Mobile app shell: tabs, SOS button, install prompt, service worker. */
(function () {
  "use strict";
  var tabs = document.querySelectorAll(".tab");
  var panes = document.querySelectorAll(".pane");
  function openTab(name) {
    tabs.forEach(function (t) { t.classList.toggle("on", t.dataset.tab === name); });
    panes.forEach(function (p) { p.classList.toggle("on", p.id === "pane-" + name); });
  }
  tabs.forEach(function (t) { t.addEventListener("click", function () { openTab(t.dataset.tab); }); });

  var sos = document.getElementById("sosButton");
  if (sos) sos.addEventListener("click", function () {
    var inp = document.getElementById("typedPhrase");
    inp.value = "kaaval help me";
    document.getElementById("typedSend").click();
    inp.value = "";
  });

  var deferred = null, ib = document.getElementById("installBtn");
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferred = e; if (ib) ib.classList.remove("hidden");
  });
  if (ib) ib.addEventListener("click", function () {
    if (deferred) { deferred.prompt(); deferred = null; ib.classList.add("hidden"); }
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();
