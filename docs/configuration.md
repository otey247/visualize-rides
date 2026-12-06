# Configuration reference

The project has no configuration file and reads no secrets. These are the only settings.

## Environment variables

| Variable | Required | Default | Meaning | Secret? |
| --- | --- | --- | --- | --- |
| `CHROME_PATH` | No | None | Path to the Chrome or Chromium executable used by `check-studio.mjs`, `shoot.mjs`, `build-examples.mjs --check` and `--gallery`, and `readme-shots.mjs` | No |
| `PUPPETEER_EXECUTABLE_PATH` | No | None | Used the same way when `CHROME_PATH` is not set | No |

When neither is set, `scripts/lib/browser.mjs` looks in the standard install locations on macOS, Linux and Windows and uses the first one that exists.

## Page options

A ride's `build.mjs` passes these to `buildStudio()`. The full storyboard format is in [references/studio-director.md](../references/studio-director.md).

| Option | Default | Meaning |
| --- | --- | --- |
| `title` | Required | Page title and heading |
| `about` | None | One line under the title. Leave it out unless it states the idea of the ride |
| `hint` | `Drag to orbit · Scroll or pinch to zoom` | Short instruction under the title. Pass `""` to remove it |
| `themeDefault` | `light` | `light` or `dark` |
| `speech` | `true` | Read captions with the browser's voice when no recorded clip is embedded |
| `variants`, `controls`, `telemetry`, `steps` | None | Presets, sliders, readings and the story |

## Page state in the URL

A built page reads its starting state from the URL hash: `#step=3&variant=cold&theme=dark`. Steps count from 0.

## Viewer settings

Theme, Sound, Captions, Chart and Freeze ride are set in the page and last for that visit. Freeze ride starts on when the viewer's system asks for reduced motion. The chart starts closed on windows narrower than 720 px.

## Secrets and credentials

None are used in development, in CI or in built pages. Recorded narration with `kokoro-js` runs locally and needs no account.

## Environment differences

There is one environment. CI (`.github/workflows/ci.yml`) runs the same `npm test` and `npm run check` as a local machine, on Ubuntu with the runner's preinstalled Chrome.
