# Security policy

## Supported versions

Fixes are made on the `main` branch. There are no maintained release branches.

## Reporting vulnerabilities

If the repository's Security tab offers "Report a vulnerability", use it: the report stays private. That option is not enabled on this repository at the time of writing. Until it is, open an issue that asks a maintainer for a private contact and gives no technical detail.

Do not put exploit details, personal information, or secrets in a public issue.

## Security model

- **No server and no accounts.** The project is a set of build and check scripts plus static pages. Nothing authenticates, and nothing stores user data.
- **Built pages are self-contained.** An explainer is one HTML file with its model, scene, fonts and page shell inlined. It makes no network requests and reads only its own URL hash (`step`, `variant`, `theme`), which is validated against the page's own steps and presets.
- **Storyboard code runs in the page.** A storyboard's `check` and `format` functions are compiled into the page that the storyboard builds. Treat a ride folder from someone else as code: read it before you build it.
- **The check scripts drive a local browser.** `scripts/lib/browser.mjs` starts headless Chrome with `--no-sandbox` and `--allow-file-access-from-files` so that the checks run in containers and CI. Run them only on pages built from sources you trust.
- **No secrets.** The repository, CI workflow and built pages use none. `CHROME_PATH` and `PUPPETEER_EXECUTABLE_PATH` are file paths.
- **Dependencies.** `three` is bundled into built pages. `esbuild` and `puppeteer-core` are development dependencies. `kokoro-js` is optional and not installed by default.

See [Configuration](docs/configuration.md) for the settings the scripts read.
