# Kaaval Kural (காவல் குரல்) — Voice-First Silent Safety Alert

**Kaaval Kural** (Tamil for *"Guardian Voice"*) is a voice-first safety
companion for women travelling alone. When speaking is the only thing you can
do — phone in a pocket, hands full, no time to type — one spoken word brings
help.

> Say **"Kaaval"** (or "help me", "bachao", "kaapaathunga") → a **silent
> alert** fires: your live location is captured and your trusted contacts are
> notified. Say **"I am safe"** to cancel.

Built for **Scaler × Wispr Flow — India Runs on Voice** (Round 2), track:
**Everyday access for all**.

## Why voice-first

In an unsafe moment, typing is not an option. The *entire core flow* is driven
by speech:

- **Voice trigger** — continuous listening for your chosen danger word
  (English, romanised Tamil and Hindi phrases built in).
- **Trip watch** — walking home? The app asks *"Are you safe?"* out loud at
  your chosen interval. No spoken answer within 30 seconds escalates to an
  alert automatically.
- **Voice cancel** — *"I am safe"* (or "nalla irukken") cancels an alert or
  answers a check-in. Hands never needed.

## Features

- Silent alert screen with live GPS location + one-tap maps link
- Trusted contacts notified by SMS (simulated unless a gateway key is set)
- Trip watch with spoken check-ins and automatic escalation
- Press-and-hold on-screen cancel as a silent, non-voice fallback
- Typed fallback for environments with no microphone
- Runs fully in the browser: no account, no backend, no tracking

## Run it — one command

```bash
docker compose up
```

Then open **http://localhost:8080**.

The main screen works **with no `.env` and no secret keys**. Without an SMS
gateway key the app runs in clearly-marked **simulation mode**. To wire a real
gateway, copy `.env.example` to `.env` and fill it in — see that file.

## No Docker?

It is a plain static site. Serve the folder with anything:

```bash
python3 -m http.server 8080
```

## Tech

- Vanilla HTML/CSS/JS — zero dependencies, zero build step
- Web Speech API (speech recognition + spoken check-ins)
- Geolocation API
- `nginx:alpine` container; `docker-entrypoint.sh` renders `config.js` from
  env vars at start, exposing only whether a key is *set*, never the key

## Privacy

Everything happens on the device. Contacts live in `localStorage`. Nothing is
sent anywhere unless an SMS gateway key is configured.

---

*Prototype built during the hackathon (27–30 Nov 2026). Team: Subash M (solo),
VSB College of Engineering and Technical Campus.*


## Install as a mobile app (PWA)

Open the live link on your phone in Chrome (Android) or Safari (iPhone), then use
**Install app / Add to Home Screen**. It opens full screen with its own icon, works offline
after the first load, and uses a big mic button, a one-tap SOS button and a bottom tab bar
(Guard, Contacts, Trip, Log). Microphone and location need your permission when asked.
A native Android app is the Round 3 plan (see below). This submission is the PWA.

## First-run setup

On first open the app asks for trusted contact number(s), the alert message, your alert words, and the
permissions it needs (microphone, location, notifications, SMS on Android, keep-awake), each with a one-line
reason. Everything is stored on the phone only. Re-open it any time from Contacts > "Edit setup".

## Silent by design

After an alert word the normal Guard screen stays exactly as it is. No "alert sent" text, no black screen, no sound, one short vibration. The SMS links, location and log run in the background.
Say "I am safe" or press and hold the screen for 2 seconds to cancel. For presentations, turn on
**Log > Demo view** to show alert details on screen.

## What is real and what is simulated (honest)

| Part | Web app / PWA (this submission) | Android app (Round 3 plan) |
| --- | --- | --- |
| Voice trigger | Real, Chrome Web Speech API (needs mic permission, tab open) | Real, Android SpeechRecognizer (app open, screen kept on) |
| Live location link | Real GPS, Google Maps link | Real GPS, Google Maps link, re-sent every 2 minutes while the alert is active |
| SMS to contacts | Not silent. A web page cannot send SMS, so the SMS app opens with the message and location ready (sms: link), plus a Call link | Real, sent silently in the background with SmsManager (SEND_SMS permission) |
| Server / SMS gateway | None. Simulated when no key is set | None needed, uses the phone's SIM |
| Background listening with screen off | Not possible in a browser | Not yet. Foreground service is the Round 3 plan |

## Android app (Round 3 plan)

A native Android shell around the same web app is the Round 3 plan. It adds silent SMS (SmsManager), native speech
recognition and live location updates every few minutes. A prototype shell exists but is untested on a real device and is not part of this
submission. The table above shows the Android column as planned behaviour, not as shipped.
