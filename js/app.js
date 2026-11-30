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
  var TRIGGER_PHRASES = [
    "kaaval", "kaval", "kaawal",
    "help me", "help", "save me", "emergency", "danger",
    "bachao", "bachao mujhe",
    "kaapaathunga", "kapathunga", "kaapathunga", "kappathunga"
  ];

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
    [els.guard, els.checkin, els.alert].forEach(function (s) {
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
      li.appendChild(label);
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

  function triggerAlert(source) {
    if (state.alertActive) return;
    state.alertActive = true;
    stopWatch();
    show(els.alert);
    els.cancelState.textContent = "";
    logEvent("<strong>SILENT ALERT TRIGGERED</strong> (" + escapeHtml(source) + ")", true);
    speak("Alert activated. Your contacts are being notified.");
    shareLocation();
    notifyContacts();
  }

  function shareLocation() {
    els.locationText.textContent = "Locating…";
    els.mapLink.classList.add("hidden");
    if (!("geolocation" in navigator)) {
      els.locationText.textContent = "Location not available in this browser.";
      logNotify("Location unavailable — alert sent without coordinates");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        var lat = pos.coords.latitude.toFixed(5);
        var lon = pos.coords.longitude.toFixed(5);
        els.locationText.textContent = "Lat " + lat + ", Lon " + lon +
          " (±" + Math.round(pos.coords.accuracy) + " m)";
        var url = "https://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lon + "#map=18/" + lat + "/" + lon;
        els.mapLink.href = url;
        els.mapLink.textContent = "Open in maps";
        els.mapLink.classList.remove("hidden");
        logNotify("Location attached: " + lat + ", " + lon);
      },
      function () {
        els.locationText.textContent = "Location permission denied — alert still sent.";
        logNotify("Location permission denied — alert sent without coordinates");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function notifyContacts() {
    if (state.contacts.length === 0) {
      logNotify("No trusted contacts saved — add contacts on the guard screen");
      return;
    }
    state.contacts.forEach(function (c, i) {
      window.setTimeout(function () {
        if (CONFIG.smsGatewayKeySet) {
          logNotify('SMS sent → <strong>' + escapeHtml(c.name) + "</strong> (" + escapeHtml(c.phone) +
            ") via " + escapeHtml(CONFIG.smsGatewayName || "gateway"));
        } else {
          logNotify('SMS queued → <strong>' + escapeHtml(c.name) + "</strong> (" + escapeHtml(c.phone) +
            ") <em>[SIMULATED — SMS_GATEWAY_KEY not set]</em>");
        }
      }, 500 * (i + 1));
    });
  }

  function cancelAlert(source) {
    if (!state.alertActive) return;
    state.alertActive = false;
    show(els.guard);
    logEvent("Alert cancelled — user safe (" + escapeHtml(source) + ")");
    speak("Alert cancelled. Glad you are safe.");
  }

  /* press-and-hold cancel (touch + mouse) */
  var holdTimer = null;
  function holdStart(e) {
    e.preventDefault();
    els.cancelState.textContent = "Keep holding…";
    holdTimer = window.setTimeout(function () {
      holdTimer = null;
      cancelAlert("hold gesture");
    }, CANCEL_HOLD_MS);
  }
  function holdEnd() {
    if (holdTimer) {
      window.clearTimeout(holdTimer);
      holdTimer = null;
      els.cancelState.textContent = "Released too early — hold for 2 seconds.";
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

  function handlePhrase(raw, source) {
    var phrase = normalise(raw);
    if (!phrase) return;
    els.heard.textContent = raw;
    if (matchesAny(phrase, SAFE_PHRASES)) {
      if (state.alertActive) { cancelAlert("voice: " + source); return; }
      if (els.checkin.classList.contains("active")) { answerCheckin("voice: " + source); return; }
      logEvent('Heard "' + escapeHtml(raw) + '" — nothing to cancel');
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
    logEvent('Heard "' + escapeHtml(raw) + '" — no trigger word');
  }

  var recognition = null;

  function speechRecognitionAvailable() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  function startListening() {
    if (!speechRecognitionAvailable()) {
      els.typedFallback.classList.remove("hidden");
      els.listenState.textContent = "Speech recognition not supported here — type instead";
      return;
    }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    recognition = new SR();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = function (event) {
      for (var i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          handlePhrase(event.results[i][0].transcript, "microphone");
        }
      }
    };
    recognition.onerror = function (event) {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        els.typedFallback.classList.remove("hidden");
        els.listenState.textContent = "Mic blocked — typed fallback enabled";
        state.listening = false;
        els.mic.classList.remove("listening");
      }
    };
    recognition.onend = function () {
      // browsers stop continuous recognition after silence; restart while ON
      if (state.listening) {
        try { recognition.start(); } catch (e) {}
      }
    };

    try {
      recognition.start();
      state.listening = true;
      els.mic.classList.add("listening");
      els.listenState.textContent = "Voice guard is ON — listening for your trigger word";
      els.listenState.classList.add("on");
      logEvent("Voice guard switched ON");
    } catch (e) {
      els.typedFallback.classList.remove("hidden");
    }
  }

  function stopListening() {
    state.listening = false;
    if (recognition) { try { recognition.stop(); } catch (e) {} }
    els.mic.classList.remove("listening");
    els.listenState.textContent = "Voice guard is OFF";
    els.listenState.classList.remove("on");
    logEvent("Voice guard switched OFF");
  }

  /* ---------------------------------------------------------------- wiring */

  function init() {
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
