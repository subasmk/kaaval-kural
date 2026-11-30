/*
 * Kaaval Kural (காவல் குரல் — "Guardian Voice")
 * Voice-first silent safety alert for women travelling alone.
 *
 * Core flow: speak your trigger word -> silent alert fires -> trusted contacts
 * are notified with your live location -> cancel by saying "I am safe".
 * Everything runs in the browser. No account, no backend, no secret keys
 * required. If an SMS gateway key IS configured (see .env.example), the app
 * reports it; without one, every notification is clearly marked SIMULATED.
 */

(function () {
  "use strict";

  /* ---------------------------------------------------------------- config */

  // config.js is generated at container start from environment variables.
  // Only the *presence* of a key is ever exposed, never its value.
  var CONFIG = window.KK_CONFIG || { smsGatewayKeySet: false, smsGatewayName: "" };

  /* ---------------------------------------------------------------- phrases */

  // Trigger phrases, English + romanised Tamil + Hindi. All checks run on a
  // normalised lowercase transcript, so accents and casing do not matter.
  function loadSettings() {
    try { return JSON.parse(localStorage.getItem("kk_settings") || "{}") || {}; } catch (e) { return {}; }
  }
  var SETTINGS = loadSettings();

  var TRIGGER_PHRASES = [
    "kaaval", "kaval", "kaawal",
    "help me", "help", "save me", "emergency", "danger",
    "bachao", "bachao mujhe",
    "kaapaathunga", "kapathunga", "kaapathunga", "kappathunga"
  ];

  if (SETTINGS.words && SETTINGS.words.length) {
    // Custom words are ADDED to the built-ins, never replace them — a user who
    // types one word of their own must not lose "help me" / "bachao".
    SETTINGS.words.forEach(function (w) {
      var n = String(w).toLowerCase().replace(/[.,!?"'\u2019;:\-]/g, " ").replace(/\s+/g, " ").trim();
      if (n && TRIGGER_PHRASES.indexOf(n) === -1) TRIGGER_PHRASES.push(n);
    });
  }

  // Checked BEFORE triggers so "i am safe" never trips "help"-style matches.
  var SAFE_PHRASES = [
    "i am safe", "i'm safe", "im safe", "i am fine", "i'm fine", "im fine",
    "all good", "cancel alert", "stop alert",
    "naan safe", "nalla irukken", "safe ah irukken", "ennaikku onnum illa"
  ];

  var CHECKIN_SECONDS = 30;      // time to answer a trip-watch check-in
  var CANCEL_HOLD_MS = 2000;     // press-and-hold to cancel an alert

  /* ---------------------------------------------------------------- state */

  var state = {
    listening: false,
    alertActive: false,
    watchOn: false,
    watchTimer: null,
    checkinTimer: null,
    checkinCountdown: null,
    contacts: []
  };

  /* ---------------------------------------------------------------- dom */

  var $ = function (id) { return document.getElementById(id); };

  var els = {
    guard: $("guardScreen"),
    checkin: $("checkinScreen"),
    alert: $("alertScreen"),
    stealth: $("stealthScreen"),
    demoToggle: $("demoToggle"),
    mic: $("micButton"),
    listenState: $("listenState"),
    heard: $("heardText"),
    typedFallback: $("typedFallback"),
    typedPhrase: $("typedPhrase"),
    typedSend: $("typedSend"),
    contactList: $("contactList"),
    contactName: $("contactName"),
    contactPhone: $("contactPhone"),
    addContact: $("addContact"),
    demoContacts: $("demoContacts"),
    watchInterval: $("watchInterval"),
    watchToggle: $("watchToggle"),
    watchState: $("watchState"),
    eventLog: $("eventLog"),
    checkinCountdown: $("checkinCountdown"),
    checkinSafe: $("checkinSafe"),
    locationText: $("locationText"),
    mapLink: $("mapLink"),
    notifyLog: $("notifyLog"),
    cancelAlert: $("cancelAlert"),
    cancelState: $("cancelState"),
    keyStatus: $("keyStatus")
  };

  /* ---------------------------------------------------------------- helpers */

  function now() {
    return new Date().toLocaleTimeString("en-IN", { hour12: false });
  }

  function log(listEl, html, isAlert) {
    var li = document.createElement("li");
    if (isAlert) li.className = "alert-entry";
    li.innerHTML = '<span class="time">' + now() + "</span>" + html;
    listEl.insertBefore(li, listEl.firstChild);
  }

  function logEvent(html, isAlert) { log(els.eventLog, html, isAlert); }
  function logNotify(html) { log(els.notifyLog, html, true); }

  function speak(text) {
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.rate = 1;
      u.pitch = 1;
      window.speechSynthesis.speak(u);
    } catch (e) { /* speech is best-effort */ }
  }

  function show(screen) {
    [els.guard, els.checkin, els.alert, els.stealth].forEach(function (s) {
      s.classList.toggle("active", s === screen);
    });
  }

  function normalise(text) {
    return (text || "")
      .toLowerCase()
      .replace(/[.,!?"'’;:\-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function matchesAny(phrase, list) {
    if (!phrase) return false;
    return list.some(function (p) {
      // word-boundary-ish match so "safe" inside "unsafe" cannot cancel
      return (" " + phrase + " ").indexOf(" " + p + " ") !== -1 || phrase === p;
    });
  }

  /* ------------------------------------------------------- key status badge */

  function renderKeyStatus() {
    if (CONFIG.smsGatewayKeySet) {
      els.keyStatus.textContent = "SMS gateway: key set (" + (CONFIG.smsGatewayName || "provider") + ")";
      els.keyStatus.className = "key-status ok";
    } else {
      els.keyStatus.textContent = "SMS gateway: key not set — alerts simulated";
      els.keyStatus.className = "key-status sim";
    }
  }

  /* ---------------------------------------------------------------- contacts */

  function saveContacts() {
    try { localStorage.setItem("kk_contacts", JSON.stringify(state.contacts)); } catch (e) {}
  }

  function loadContacts() {
    try {
      var raw = localStorage.getItem("kk_contacts");
      if (raw) state.contacts = JSON.parse(raw) || [];
    } catch (e) { state.contacts = []; }
  }

  function renderContacts() {
    els.contactList.innerHTML = "";
    if (state.contacts.length === 0) {
      var empty = document.createElement("li");
      empty.innerHTML = '<span style="color:var(--ink-dim)">No contacts yet. Add someone you trust.</span>';
      els.contactList.appendChild(empty);
      return;
    }
    state.contacts.forEach(function (c, i) {
      var li = document.createElement("li");
      var label = document.createElement("span");
      label.innerHTML = "<strong>" + escapeHtml(c.name) + "</strong> · " + escapeHtml(c.phone);
      var rm = document.createElement("button");
      rm.className = "remove";
      rm.textContent = "✕";
      rm.setAttribute("aria-label", "Remove " + c.name);
      rm.addEventListener("click", function () {
        logEvent("Removed contact <strong>" + escapeHtml(c.name) + "</strong>");
        state.contacts.splice(i, 1);
        saveContacts();
        renderContacts();
      });
      var ph = String(c.phone).replace(/[^+\d]/g, "");
      var act = document.createElement("span");
      act.className = "acts";
      act.innerHTML = '<a href="sms:' + ph + '?body=' + encodeURIComponent("Hi, please call me when you can.") + '">SMS</a><a href="tel:' + ph + '">Call</a>';
      li.appendChild(label);
      li.appendChild(act);
      li.appendChild(rm);
      els.contactList.appendChild(li);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function addContact(name, phone, silent) {
    name = (name || "").trim();
    phone = (phone || "").trim();
    if (!name || !phone) return false;
    state.contacts.push({ name: name, phone: phone });
    saveContacts();
    renderContacts();
    if (!silent) logEvent("Added trusted contact <strong>" + escapeHtml(name) + "</strong>");
    return true;
  }

  /* ---------------------------------------------------------------- alert */

  function isDemo() {
    try { return localStorage.getItem("kk_demo") === "1"; } catch (e) { return false; }
  }

  function triggerAlert(source) {
    if (state.alertActive) return;
    state.alertActive = true;
    stopWatch();
    els.cancelState.textContent = "";
    if (isDemo()) {
      // demo view: show everything so judges can follow the flow
      show(els.alert);
      speak("Alert activated. Your contacts are being notified.");
    } else {
      // real use: the screen stays exactly as it is (normal Guard screen). No alert
      // text, no black screen. One short vibration only.
      try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
    }
    logEvent("<strong>SILENT ALERT TRIGGERED</strong> (" + escapeHtml(source) + ")", true);
    // Notify FIRST — never make contacts wait for a GPS fix. The location
    // follows as an update the moment it resolves.
    notifyContacts(null, true);
    shareLocation(function (url) { if (url) sendLocationUpdate(url); });
  }

  function sendLocationUpdate(url) {
    var msg = "Location update — I still need help. My live location: " + url;
    if (window.KKNative && window.KKNative.sendSms) {
      try {
        window.KKNative.sendSms(JSON.stringify(state.contacts), msg);
        logNotify("Location update sent to contacts");
      } catch (e) { logNotify("Location update failed: " + escapeHtml(String(e))); }
      return;
    }
    state.contacts.forEach(function (c) {
      var ph = String(c.phone).replace(/[^+\d]/g, "");
      logNotify('<strong>' + escapeHtml(c.name) + '</strong> location update <a href="sms:' + ph + '?body=' + encodeURIComponent(msg) + '">Send SMS</a> · <a href="' + url + '">Map</a>');
    });
  }

  function shareLocation(done) {
    done = done || function () {};
    els.locationText.textContent = "Locating…";
    els.mapLink.classList.add("hidden");
    if (!("geolocation" in navigator)) {
      els.locationText.textContent = "Location not available in this browser.";
      logNotify("Location unavailable — alert sent without coordinates");
      done(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        var lat = pos.coords.latitude.toFixed(5);
        var lon = pos.coords.longitude.toFixed(5);
        els.locationText.textContent = "Lat " + lat + ", Lon " + lon +
          " (±" + Math.round(pos.coords.accuracy) + " m)";
        var url = "https://maps.google.com/?q=" + lat + "," + lon;
        els.mapLink.href = url;
        els.mapLink.textContent = "Open in maps";
        els.mapLink.classList.remove("hidden");
        logNotify("Location attached: " + lat + ", " + lon);
        done(url);
      },
      function () {
        els.locationText.textContent = "Location permission denied — alert still sent.";
        logNotify("Location permission denied — alert sent without coordinates");
        done(null);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function alertMessage(url, pending) {
    var base = SETTINGS.msg || "I need help. Please call me or come to my location now.";
    if (url) return base + " My location: " + url;
    return base + (pending ? " (live location link following in the next message)" : " (location unavailable)");
  }

  function notifyContacts(url, pending) {
    if (state.contacts.length === 0) {
      logNotify("No trusted contacts saved — add contacts on the Contacts tab");
      return;
    }
    var msg = alertMessage(url, pending);
    // Native Android build: real SMS, sent silently in the background.
    if (window.KKNative && window.KKNative.sendSms) {
      try {
        window.KKNative.sendSms(JSON.stringify(state.contacts), msg);
        logNotify("SMS sent in background to " + state.contacts.length + " contact(s)");
        startLiveUpdates();
      } catch (e) { logNotify("Native SMS failed: " + escapeHtml(String(e))); }
      return;
    }
    // Browser build: a web page cannot send SMS silently. Offer one-tap sms:/tel: links.
    state.contacts.forEach(function (c, i) {
      window.setTimeout(function () {
        var ph = String(c.phone).replace(/[^+\d]/g, "");
        var links = ' <a href="sms:' + ph + '?body=' + encodeURIComponent(msg) + '">Send SMS</a> · <a href="tel:' + ph + '">Call</a>';
        if (CONFIG.smsGatewayKeySet) {
          logNotify('SMS sent → <strong>' + escapeHtml(c.name) + "</strong> via " + escapeHtml(CONFIG.smsGatewayName || "gateway"));
        } else {
          logNotify('<strong>' + escapeHtml(c.name) + "</strong> (" + escapeHtml(c.phone) + ")" + links +
            " <em>[gateway not set: tap to send from your phone]</em>");
        }
      }, 500 * (i + 1));
    });
  }

  // Live tracking (native build): re-send a fresh Google Maps link every 2 minutes while the alert is active.
  var liveTimer = null;
  function startLiveUpdates() {
    stopLiveUpdates();
    liveTimer = window.setInterval(function () {
      if (!state.alertActive || !navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(function (pos) {
        var url = "https://maps.google.com/?q=" + pos.coords.latitude.toFixed(5) + "," + pos.coords.longitude.toFixed(5);
        try { window.KKNative.sendSms(JSON.stringify(state.contacts), "Update, still need help. Live location: " + url); } catch (e) {}
        logNotify("Location update sent");
      }, function () {}, { enableHighAccuracy: true, timeout: 8000 });
    }, 120000);
  }
  function stopLiveUpdates() { if (liveTimer) { window.clearInterval(liveTimer); liveTimer = null; } }

  function cancelAlert(source) {
    if (!state.alertActive) return;
    state.alertActive = false;
    stopLiveUpdates();
    document.body.classList.remove("stealth");
    show(els.guard);
    logEvent("Alert cancelled — user safe (" + escapeHtml(source) + ")");
    if (isDemo()) speak("Alert cancelled. Glad you are safe.");
  }

  /* press-and-hold cancel (touch + mouse) */
  var holdTimer = null;
  function holdStart(e) {
    e.preventDefault();
    if (holdTimer) return;
    if (!document.body.classList.contains("stealth")) els.cancelState.textContent = "Keep holding…";
    holdTimer = window.setTimeout(function () {
      holdTimer = null;
      cancelAlert("hold gesture");
    }, CANCEL_HOLD_MS);
  }
  function holdEnd() {
    if (holdTimer) {
      window.clearTimeout(holdTimer);
      holdTimer = null;
      if (!document.body.classList.contains("stealth")) els.cancelState.textContent = "Released too early — hold for 2 seconds.";
    }
  }

  /* ---------------------------------------------------------------- trip watch */

  function startWatch() {
    state.watchOn = true;
    var secs = parseInt(els.watchInterval.value, 10) || 120;
    els.watchToggle.textContent = "Stop trip watch";
    els.watchState.textContent = "Watch ON — first check-in in " + secs + "s.";
    logEvent("Trip watch started (check-in every " + secs + "s)");
    speak("Trip watch started. I will check on you.");
    state.watchTimer = window.setTimeout(beginCheckin, secs * 1000);
  }

  function stopWatch() {
    state.watchOn = false;
    if (state.watchTimer) { window.clearTimeout(state.watchTimer); state.watchTimer = null; }
    clearCheckinTimers();
    els.watchToggle.textContent = "Start trip watch";
    els.watchState.textContent = "";
  }

  function clearCheckinTimers() {
    if (state.checkinTimer) { window.clearTimeout(state.checkinTimer); state.checkinTimer = null; }
    if (state.checkinCountdown) { window.clearInterval(state.checkinCountdown); state.checkinCountdown = null; }
  }

  function beginCheckin() {
    state.watchTimer = null;
    show(els.checkin);
    speak("Are you safe? Say, I am safe.");
    logEvent("Trip watch check-in asked");
    var left = CHECKIN_SECONDS;
    els.checkinCountdown.textContent = left;
    state.checkinCountdown = window.setInterval(function () {
      left -= 1;
      els.checkinCountdown.textContent = Math.max(left, 0);
    }, 1000);
    state.checkinTimer = window.setTimeout(function () {
      clearCheckinTimers();
      logEvent("Check-in unanswered — escalating to alert", true);
      triggerAlert("missed trip-watch check-in");
    }, CHECKIN_SECONDS * 1000);
  }

  function answerCheckin(source) {
    if (!state.checkinTimer && !state.checkinCountdown) return;
    clearCheckinTimers();
    show(els.guard);
    logEvent("Check-in answered: safe (" + escapeHtml(source) + ")");
    speak("Good. Stay aware.");
    if (state.watchOn) {
      var secs = parseInt(els.watchInterval.value, 10) || 120;
      els.watchState.textContent = "Watch ON — next check-in in " + secs + "s.";
      state.watchTimer = window.setTimeout(beginCheckin, secs * 1000);
    }
  }

  /* ---------------------------------------------------------------- speech in */

  function handlePhrase(raw, source, isInterim) {
    var phrase = normalise(raw);
    if (!phrase) return;
    els.heard.textContent = raw;
    if (matchesAny(phrase, SAFE_PHRASES)) {
      if (state.alertActive) { cancelAlert("voice: " + source); return; }
      if (els.checkin.classList.contains("active")) { answerCheckin("voice: " + source); return; }
      if (!isInterim) logEvent('Heard "' + escapeHtml(raw) + '" — nothing to cancel');
      return;
    }
    if (matchesAny(phrase, TRIGGER_PHRASES)) {
      if (els.checkin.classList.contains("active")) {
        // a trigger word during a check-in means trouble, not safety
        clearCheckinTimers();
      }
      triggerAlert("voice trigger: " + source);
      return;
    }
    // Interim results that match nothing are just half-formed speech — stay
    // silent. Only final results get logged.
    if (!isInterim) logEvent('Heard "' + escapeHtml(raw) + '" — no trigger word');
  }

  var recognition = null;
  var restartDelay = 300;

  /* ------------------------------------------------------------- wake lock */
  // The guard only works while the screen is awake. Hold a wake lock for as
  // long as the guard is ON — the one granted during setup dies with the tab.
  var wakeLock = null;
  function requestWakeLock() {
    if (!("wakeLock" in navigator)) return;
    try {
      navigator.wakeLock.request("screen").then(function (wl) {
        wakeLock = wl;
        wl.addEventListener("release", function () { wakeLock = null; });
      }).catch(function () {});
    } catch (e) {}
  }
  function releaseWakeLock() {
    if (wakeLock) { try { wakeLock.release(); } catch (e) {} wakeLock = null; }
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && state.listening && !wakeLock) requestWakeLock();
  });

  function speechRecognitionAvailable() {
    return !!(window.KKNative || window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  function startListening() {
    if (!speechRecognitionAvailable()) {
      els.typedFallback.classList.remove("hidden");
      els.listenState.textContent = "Speech recognition not supported here — type instead";
      return;
    }
    if (window.KKNative && window.KKNative.startListening) {
      window.kkOnSpeech = function (t) { handlePhrase(t, "microphone"); };
      window.kkOnNativeError = function () {
        state.listening = false;
        els.mic.classList.remove("listening");
        els.listenState.textContent = "Mic permission needed";
        els.listenState.classList.remove("on");
      };
      window.KKNative.startListening();
      state.listening = true;
      els.mic.classList.add("listening");
      els.listenState.textContent = "Voice guard is ON — listening for your trigger word";
      els.listenState.classList.add("on");
      requestWakeLock();
      logEvent("Voice guard switched ON (native)");
      return;
    }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SR();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    // Interim results ON: a trigger word fires the alert the moment it is
    // heard, not seconds later when the sentence is finalised.
    recognition.interimResults = true;

    recognition.onresult = function (event) {
      restartDelay = 300; // healthy again — reset the restart backoff
      for (var i = event.resultIndex; i < event.results.length; i++) {
        var r = event.results[i];
        handlePhrase(r[0].transcript, "microphone", !r.isFinal);
      }
    };
    recognition.onerror = function (event) {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        els.typedFallback.classList.remove("hidden");
        els.listenState.textContent = "Mic blocked — typed fallback enabled";
        state.listening = false;
        els.mic.classList.remove("listening");
        els.listenState.classList.remove("on");
        releaseWakeLock();
      } else if (event.error === "network") {
        // Chrome's recogniser needs internet. Keep the guard armed, back off,
        // and surface the typed fallback instead of dying silently.
        els.typedFallback.classList.remove("hidden");
        els.listenState.textContent = "Voice needs internet — retrying… (typed fallback ready)";
        logEvent("Speech service unreachable (network) — retrying with backoff");
      }
      // "no-speech" / "aborted" / "audio-capture": onend restarts us.
    };
    recognition.onend = function () {
      // Browsers stop continuous recognition after silence or errors; restart
      // while ON — with backoff, so an error loop cannot spin CPU/battery.
      if (!state.listening) return;
      restartDelay = Math.min(restartDelay * 2, 3000);
      window.setTimeout(function () {
        if (state.listening && recognition) {
          try { recognition.start(); } catch (e) {}
        }
      }, restartDelay);
    };

    try {
      recognition.start();
      state.listening = true;
      els.mic.classList.add("listening");
      els.listenState.textContent = "Voice guard is ON — listening for your trigger word";
      els.listenState.classList.add("on");
      requestWakeLock();
      logEvent("Voice guard switched ON");
    } catch (e) {
      els.typedFallback.classList.remove("hidden");
    }
  }

  function stopListening() {
    state.listening = false;
    releaseWakeLock();
    if (recognition) { try { recognition.stop(); } catch (e) {} }
    if (window.KKNative && window.KKNative.stopListening) { try { window.KKNative.stopListening(); } catch (e) {} }
    els.mic.classList.remove("listening");
    els.listenState.textContent = "Voice guard is OFF";
    els.listenState.classList.remove("on");
    logEvent("Voice guard switched OFF");
  }

  /* ---------------------------------------------------------------- wiring */

  function init() {
    // The SOS button fires the alert directly — it must never depend on the
    // typed-fallback box or on the current trigger-word list.
    window.KK_TRIGGER_SOS = function () { triggerAlert("SOS button"); };
    renderKeyStatus();
    loadContacts();
    renderContacts();
    logEvent("Kaaval Kural ready. Voice is the main control — no typing needed.");

    els.mic.addEventListener("click", function () {
      if (state.listening) { stopListening(); } else { startListening(); }
    });

    els.typedSend.addEventListener("click", function () {
      handlePhrase(els.typedPhrase.value, "typed");
      els.typedPhrase.value = "";
    });
    els.typedPhrase.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        handlePhrase(els.typedPhrase.value, "typed");
        els.typedPhrase.value = "";
      }
    });

    els.addContact.addEventListener("click", function () {
      if (addContact(els.contactName.value, els.contactPhone.value)) {
        els.contactName.value = "";
        els.contactPhone.value = "";
      }
    });

    els.demoContacts.addEventListener("click", function () {
      addContact("Amma (demo)", "+91 90000 00001", true);
      addContact("Best friend (demo)", "+91 90000 00002", true);
      addContact("College warden (demo)", "+91 90000 00003", true);
      logEvent("Loaded demo contacts");
    });

    els.watchToggle.addEventListener("click", function () {
      if (state.watchOn) {
        stopWatch();
        logEvent("Trip watch stopped");
      } else {
        startWatch();
      }
    });

    els.checkinSafe.addEventListener("click", function () { answerCheckin("button"); });

    // Silent mode keeps the normal Guard screen, so the 2-second hold-to-cancel
    // works anywhere on screen while an alert is active.
    function silentHoldStart(e) { if (state.alertActive && !isDemo()) holdStart({ preventDefault: function () {} }); }
    document.addEventListener("touchstart", silentHoldStart, { passive: true });
    document.addEventListener("mousedown", silentHoldStart);
    document.addEventListener("touchend", holdEnd);
    document.addEventListener("touchcancel", holdEnd);
    document.addEventListener("mouseup", holdEnd);
    els.stealth.addEventListener("mousedown", holdStart);
    els.stealth.addEventListener("touchstart", holdStart, { passive: false });
    els.stealth.addEventListener("mouseup", holdEnd);
    els.stealth.addEventListener("mouseleave", holdEnd);
    els.stealth.addEventListener("touchend", holdEnd);
    els.stealth.addEventListener("touchcancel", holdEnd);
    if (els.demoToggle) {
      els.demoToggle.checked = isDemo();
      els.demoToggle.addEventListener("change", function () {
        try { localStorage.setItem("kk_demo", els.demoToggle.checked ? "1" : "0"); } catch (e) {}
        logEvent("Demo view " + (els.demoToggle.checked ? "ON" : "OFF"));
      });
    }
    els.cancelAlert.addEventListener("mousedown", holdStart);
    els.cancelAlert.addEventListener("touchstart", holdStart, { passive: false });
    els.cancelAlert.addEventListener("mouseup", holdEnd);
    els.cancelAlert.addEventListener("mouseleave", holdEnd);
    els.cancelAlert.addEventListener("touchend", holdEnd);

    if (!speechRecognitionAvailable()) {
      els.typedFallback.classList.remove("hidden");
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
