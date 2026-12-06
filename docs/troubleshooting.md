# Troubleshooting

## The checks cannot find or start Chrome

**Symptoms:** `Chrome or Chromium not found. Set CHROME_PATH to its executable.`, or `Chrome could not start.` followed by a note about sandboxes.

**Check:** confirm a Chrome or Chromium executable exists and note its path.

```bash
which google-chrome chromium chromium-browser
```

**Resolution:** set `CHROME_PATH` to that executable and run the command again. If the command runs inside an agent's sandbox, run it outside the sandbox or in a normal terminal. The page is already built at that point; only the checks need Chrome.

## A page shows "The 3D model could not start"

**Symptoms:** the page loads with its steps, captions and readings, and a message in place of the model.

**Check:** open `chrome://gpu` (or the equivalent in your browser) and look for WebGL.

**Resolution:** turn on hardware acceleration or WebGL in the browser's settings, or open the page in another browser. The message is shown when the browser refuses a WebGL context.

## Narration is silent

**Symptoms:** pressing Play advances the steps but nothing is spoken.

**Check:** the Sound setting at the top right reads `Sound: on`, and the device has a system voice installed.

**Resolution:** pages without recorded clips use the browser's speech synthesis. Where no voice is available the page carries on with captions and timed steps. For recorded narration, run `npm install --no-save kokoro-js` and then `node scripts/studio-voice.mjs dist/<slug>.html`, and rebuild.

## The gate fails after a change

**Symptoms:** `FAIL  dist/<slug>.html` with a list of problems, each naming the step and the element.

**Check:** read the list, and look at the page as the gate saw it.

```bash
node scripts/shoot.mjs dist/<slug>.html --steps 0,2,4
```

**Resolution:** [references/studio-qa.md](../references/studio-qa.md) lists every gate message with its cause and fix. Fix the page or the model. Do not loosen the check.

## `npm run check` reports a review as not valid

**Symptoms:** `review: NOT valid. the page has changed since it was reviewed`.

**Check:** `node scripts/studio-review.mjs verify dist/<slug>.html` prints each reason.

**Resolution:** a review is locked to the exact page, sources and screenshots. Any change other than embedding narration voids it. Either record the open state in [examples/REVIEW-STATUS.md](../examples/REVIEW-STATUS.md) or start a new review cycle as described in [references/studio-qa.md](../references/studio-qa.md). Starting a new cycle is a decision for a person.

## Tests fail locally

**Symptoms:** `npm test` reports failures on a clean checkout.

**Check:** `node --version` prints 22 or newer, and `npm install` completed without errors.

**Resolution:** install Node.js 22 or newer and run `npm ci`. The tests need no browser and no network.

## Getting support

Open an issue at <https://github.com/otey247/visualize-rides/issues> with the command you ran, its output, your Node.js version and operating system. For a suspected vulnerability, follow [SECURITY.md](../SECURITY.md) instead.
