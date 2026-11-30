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

  function tick() {
    var d = new Date(), c = document.getElementById("fakeClock"), t = document.getElementById("fakeDate");
    if (c) c.textContent = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
    if (t) t.textContent = d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  }
  tick(); setInterval(tick, 20000);

  var sos = document.getElementById("sosButton");
  if (sos) sos.addEventListener("click", function () {
    // Direct trigger: the SOS must fire even if the user's custom words
    // replaced the defaults, and without depending on the typed-fallback box.
    if (window.KK_TRIGGER_SOS) { window.KK_TRIGGER_SOS(); return; }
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

  /* ---- first-run setup ---- */
  var native = !!window.KKNative;
  var setup = document.getElementById("setupScreen");
  var DEFMSG = "I need help. Please call me or come to my location now.";
  function el(id) { return document.getElementById(id); }
  function openSetup() {
    var cs = [], st = {};
    try { cs = JSON.parse(localStorage.getItem("kk_contacts") || "[]"); st = JSON.parse(localStorage.getItem("kk_settings") || "{}"); } catch (e) {}
    for (var i = 1; i <= 3; i++) {
      var c = cs[i - 1] || {};
      el("sName" + i).value = (c.name || "").replace(/ \(demo\)$/, "");
      el("sPhone" + i).value = c.phone && !/\(demo\)/.test(c.name || "") ? c.phone : "";
    }
    el("sMsg").value = st.msg || DEFMSG;
    el("sWords").value = (st.words && st.words.length ? st.words : ["kaaval", "help me", "bachao", "kaapaathunga"]).join(", ");
    if (!native) el("smsReason").textContent = "Browsers cannot text silently. Your SMS app opens with the message ready. The Android app sends it silently.";
    setup.classList.remove("hidden");
    document.body.classList.add("setting-up");
  }
  function closeSetup() { setup.classList.add("hidden"); document.body.classList.remove("setting-up"); }
  function note(t) { el("permNote").textContent = t; }
  function markOk(b) { b.textContent = "Allowed"; b.parentNode.classList.add("ok"); }
  setup.querySelectorAll("[data-perm]").forEach(function (b) {
    b.addEventListener("click", function () {
      var k = b.dataset.perm;
      if (k === "mic") {
        if (native) { try { window.KKNative.requestPermissions(); } catch (e) {} markOk(b); return; }
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) { s.getTracks().forEach(function (t) { t.stop(); }); markOk(b); }).catch(function () { note("Microphone was blocked. Allow it in browser settings, or use the typed box."); });
        } else note("This browser has no microphone access.");
      } else if (k === "loc") {
        if (native) { try { window.KKNative.requestPermissions(); } catch (e) {} }
        if (navigator.geolocation) navigator.geolocation.getCurrentPosition(function () { markOk(b); }, function () { note("Location was blocked. Alerts will go without a map link."); }, { timeout: 8000 });
      } else if (k === "notif") {
        if (native) { try { window.KKNative.requestPermissions(); } catch (e) {} markOk(b); return; }
        if ("Notification" in window) Notification.requestPermission().then(function (r) { if (r === "granted") markOk(b); else note("Notifications blocked. The guard still works."); });
        else note("Notifications are not supported here.");
      } else if (k === "sms") {
        if (native) { try { window.KKNative.requestPermissions(); } catch (e) {} markOk(b); }
        else note("Browser limit: the SMS app opens with your message ready, you tap Send. Install the Android app for silent SMS.");
      } else if (k === "wake") {
        if (native) { markOk(b); return; }
        if (navigator.wakeLock) navigator.wakeLock.request("screen").then(function () { markOk(b); }).catch(function () { note("Could not keep the screen awake."); });
        else note("Keep the app open and the screen on while the guard is ON.");
      }
    });
  });
  function saveSetup() {
    var cs = [];
    for (var i = 1; i <= 3; i++) {
      var n = el("sName" + i).value.trim(), p = el("sPhone" + i).value.trim();
      if (p) cs.push({ name: n || "Contact " + i, phone: p });
    }
    var words = el("sWords").value.split(",").map(function (w) { return w.trim(); }).filter(Boolean);
    try {
      localStorage.setItem("kk_contacts", JSON.stringify(cs));
      localStorage.setItem("kk_settings", JSON.stringify({ msg: el("sMsg").value.trim() || DEFMSG, words: words }));
      localStorage.setItem("kk_setup_done", "1");
    } catch (e) {}
    location.reload();
  }
  el("setupDone").addEventListener("click", saveSetup);
  el("setupSkip").addEventListener("click", function () { try { localStorage.setItem("kk_setup_done", "1"); } catch (e) {} closeSetup(); });
  var es = el("editSetup"); if (es) es.addEventListener("click", openSetup);
  try { if (!localStorage.getItem("kk_setup_done") && !location.search.match(/nosetup/)) openSetup(); } catch (e) {}

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
})();
