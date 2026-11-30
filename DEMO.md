# Demo script (under 3 minutes)

Record your screen + voice. Open the app first, mic allowed.

1. **Intro (15s)** — "This is Kaaval Kural, a voice-first silent safety alert
   for women travelling alone. In danger you can't type — you can only speak."
2. **Setup (20s)** — Click *Load demo contacts*. Show 3 contacts appear.
   Point at the badge: "SMS gateway: key not set — alerts simulated".
3. **Voice guard (15s)** — Tap the mic. "Voice guard is ON." It now listens
   continuously.
4. **Trigger (30s)** — Say clearly: **"Kaaval, help me."**
   Screen flips red: SILENT ALERT ACTIVE. Show location resolving and the
   notifications list filling with SMS queued → each contact (SIMULATED).
5. **Cancel (15s)** — Say **"I am safe."** Alert cancels, back to guard screen.
6. **Trip watch (45s)** — Set check-in to *30 sec (demo)*, start trip watch.
   Wait for the spoken "Are you safe?" check-in. Say **"I am safe."**
   Then restart it and stay silent → countdown hits zero → alert fires by
   itself. Cancel with voice.
7. **Docker (20s)** — Terminal: `docker compose up`, then open
   `localhost:8080` — same app, one command.
8. **Close (10s)** — "One spoken word between a woman and help. Kaaval Kural."

Tips: keep the tab fullscreen, speak close to the mic, and if the mic mishears
you once, use the typed fallback box and keep rolling — it is the same flow.

## Note on the silent screen

By default, after the trigger the phone shows only an idle clock. For a video or live demo, switch on
Log > Demo view first, so the alert and notification details are visible.
