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
A native APK is not part of this prototype.
