# Contributing

Thanks for helping. This is a small, dependency-free Chrome extension: plain JavaScript, no bundler,
no framework. Keeping it that way makes it easy for anyone to read what runs next to their card details.

## Run it from source

1. Clone the repository.
2. Open `chrome://extensions`, switch on **Developer mode**, click **Load unpacked** and pick the
   repository folder (the one with `manifest.json`).
3. After editing a file, press the ↻ reload button on the extension's card and refresh the Myntra tab.
   Reloading also locks the card vault, so unlock it again from the toolbar button.

You need Node.js 20 or newer only for the checks below — not to run the extension.

```sh
npm run check   # every script and JSON file parses
npm test        # unit tests (Node's built-in test runner, no installs)
npm run build   # writes dist/golddeals-assistant-v<version>.zip, the file users download
npm run icons   # redraws icons/*.png (only when changing the design)
```

## How the code is laid out

```
manifest.json               what Chrome loads, and on which sites
src/shared/constants.js     step names, message names, storage keys
src/shared/selectors.js     EVERY page selector, button label and Myntra API path — fix site changes here
src/shared/dom.js           find, wait, click, type helpers
src/shared/metal.js         weight / purity parsing and the rate maths
src/shared/myntra-api.js    read-only calls to Myntra's JSON API (product, best offer, bag)
src/shared/flow-state.js    the saved state of an auto-checkout run (never card data)
src/shared/panel.js         the floating box on pages
src/content/myntra-*.js     one file per Myntra page; myntra-main.js decides which step runs
src/content/phonepe-gateway.js   the PhonePe payment page: summary box and card filling
src/background/vault.js     encrypted card storage (runs only in the service worker)
src/background/service-worker.js message router; checks WHO is asking before answering
src/popup/                  the toolbar window: setup, status, cards
src/help/                   the "How to use" page
tests/                      unit tests; tests/helpers/load.mjs runs extension files with a fake chrome API
scripts/                    build, icons, syntax check, release notes
```

## When Myntra or PhonePe change their pages

Most breakages are a renamed button or class. The panel shows which step stopped, for example
*"Gave up waiting for the "Place order" button after 15 seconds."* Fix it in `src/shared/selectors.js`:

1. Open the page, right-click the element → **Inspect**, and note its visible text or a stable attribute
   (`id`, `data-testid`). Prefer visible text and `data-testid` over generated class names.
2. Update the entry in `selectors.js`, reload the extension, and try the step again.
3. Mention in your pull request which page you checked, on desktop or mobile, and the date.

Never test a selector change by completing a real payment you did not intend to make. Use the
**Abort** button, and stop before the OTP.

## Rules for changes

- **Money safety first.** Any change to the checkout steps must keep these guarantees:
  - exactly one unit of the chosen item in the bag, checked again right before *Place order*; rows that
    can't be identified stop the run before anything is moved;
  - a stopped run never continues: the stop is stored apart from the run (`flowStop`), `flow.update()` and
    `flow.finish()` refuse once it is set, and every automated click passes a check or its step's state
    write as `dom.click(element, beforeClick)`;
  - a readable bag total before ordering (fail closed), and a question if it exceeds the agreed price;
  - no "Pay now" pressed under "Recommended" options;
  - automatic *Proceed* only on the single-use PhonePe arm (claimed through the service worker), and only when
    PhonePe's amount matches the bag total right before the click;
  - the OTP always left to the user.

  **What the tests cover:** the stop rules and races (`tests/flow-state.test.mjs`), the single-use arm and every
  sender check (`tests/service-worker.test.mjs`), product parsing and the vault. **What they don't:** the page
  steps themselves (bag, address, payment, PhonePe filling) — check those by hand on the live sites, and stop
  before the OTP.
- **Card data** is only ever decrypted in the service worker and only sent to the PhonePe top frame.
  Do not log it, store it elsewhere, or put it in the DOM outside PhonePe's own card form.
- **No new permissions or hosts** without a clear reason in the pull request.
- **No dependencies** in the extension itself.
- Write comments that explain *why*, and keep `README.md` and `CHANGELOG.md` in step with behaviour.
- Never commit real card numbers, OTPs, passphrases, addresses or screenshots that show them. For tests use
  standard test numbers such as `4111 1111 1111 1111`.

## One-time repository setup (owner)

These are GitHub settings, so only the repository owner can change them:

- **Settings → Code security → Private vulnerability reporting: Enable.** SECURITY.md and the issue forms
  send security reports there.
- **About (gear icon on the repo page):** a description such as *"Unofficial Chrome extension: price per gram
  of gold and silver on Myntra, with assisted checkout"*, website
  `https://github.com/ccg33k/golddeals-assistant/releases/latest`, and topics such as `chrome-extension`,
  `gold`, `myntra`.
- Optional: turn off the Wiki (Settings → General) so all documentation stays in the repository.

## Releasing (maintainers)

1. Set `"version"` in `manifest.json` (for example `1.0.1`).
2. Add a `## [1.0.1] - YYYY-MM-DD` section at the top of `CHANGELOG.md`. CI fails on `main` until the section
   for the manifest version exists, and a release is never published without one.
3. Commit, then tag and push:
   ```sh
   git tag v1.0.1
   git push origin main v1.0.1
   ```
4. The **Release** workflow checks that the tag matches `manifest.json`, runs the checks and tests, builds
   `golddeals-assistant-v1.0.1.zip` with its SHA-256, and publishes the GitHub Release with that CHANGELOG
   section as its notes. If any check fails, nothing is published.
