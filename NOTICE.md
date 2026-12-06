# Notices

## Visualize

This project is a ride-specific rebuild of **Visualize** by Aaryan
(<https://github.com/Aaryan1524/Visualize>, MIT License, © 2026 Aaryan).

Taken from Visualize and adapted:

- `src/studio/director.mjs` and `src/studio/director.css`: the frameless Director shell (step
  dock, captions, telemetry strip, Tune panel, challenge card, callout layout, `window.__studio`).
  Changed here: live trace chart, live numbers in captions and labels (`src/studio/live-text.mjs`),
  browser-speech narration fallback, ride accent tokens, draft guard, non-finite reporting, single
  ride engine contract, and the viewer-facing changes recorded in `docs/ux-review.md` (settings that
  show their state, keyboard orbit, Freeze ride, chart toggle, narrow layout, neutral chrome).
- The pipeline design: router → scaffold → single-source-of-truth `simModel` → headless Chrome
  gate → two fresh-context reviewers with SHA-256 locks → optional Kokoro narration. The scripts in
  `scripts/` are new implementations of that design.
- The `voice.json` format and the Kokoro synthesis flow in `scripts/studio-voice.mjs`.

Written for this project: the ride physics library (`src/sim/`), the 3D ride engine
(`src/studio/engine/`), the ride-family router, every example and every reference manual.

## Fonts

Embedded in every built page, both under the SIL Open Font License 1.1:

- **Manrope**: © The Manrope Project Authors. See `src/studio/fonts/Manrope-OFL.txt`.
- **IBM Plex Mono**: © IBM Corp. See `src/studio/fonts/IBMPlexMono-OFL.txt`.

## Libraries

- **three.js** (MIT) is bundled into every built page.
- **esbuild** (MIT) and **puppeteer-core** (Apache-2.0) are development dependencies only.
- **kokoro-js** (Apache-2.0) is optional and not installed by default.
