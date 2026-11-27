# Security

This extension fills payment cards, so security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Use GitHub's private reporting: open the repository's **Security** tab → **Report a vulnerability**.
If that button is not there, open a new issue, choose **Idea or improvement**, and write only
"Security report — please contact me", without any details. The maintainer will reach out privately.

Never include real card numbers, CVVs, OTPs, passphrases or personal details in any report, screenshot or log.

## How card data is protected

- **Encryption at rest.** Card number, name, expiry and CVV are encrypted with AES-256-GCM. The key is derived
  from your master passphrase with PBKDF2-SHA256 (600,000 iterations, random 16-byte salt). The passphrase is
  never stored.
- **Short-lived key.** After you unlock, the key is kept in `chrome.storage.session` — in memory only, and not
  readable by web pages or by the extension's scripts running inside web pages. It is erased 30 minutes after
  unlocking, on **Lock now**, when Chrome closes, and when the extension is reloaded or updated.
- **One recipient.** Only the extension's background service worker decrypts. It hands a card to exactly one
  kind of page: the top frame of an `https://…phonepe.com/transact/…` payment page in a browser tab. Myntra
  pages, other PhonePe pages, frames inside pages, other extensions and plain-`http` pages are refused. Only the
  extension's own popup can unlock, reset or manage the vault. These rules are covered by automated tests
  (`tests/service-worker.test.mjs`).
- **Automatic fill is single-use.** The card is filled automatically only on the first PhonePe page that opens
  within 2 minutes of the extension's own *Pay now* click, while that run is still going. The service worker
  hands out that one chance to exactly one page. *Proceed* is pressed only when the CVV is saved and PhonePe's
  amount matches the bag total, checked again right before the click.
- **Other PhonePe payments are never filled automatically.** The box with a manual *Fill selected card* button
  appears only on a PhonePe page within 15 minutes of a run's hand-off whose amount matches that run's bag total
  (or can't be read); otherwise the extension shows nothing.
- **Abort always wins.** A stop is stored separately from the run's progress and checked right before every
  automated click, so it can't be overwritten by a step saving at the same moment (`tests/flow-state.test.mjs`).
- **Nothing leaves your computer** except what PRIVACY.md lists.
- **Minimal permissions:** `storage`, `alarms`, and access to `www.myntra.com` and `*.phonepe.com` only.

## What this does *not* protect against

- Malware or a keylogger on your computer, or someone using your Chrome profile while the vault is unlocked.
- Another extension with access to PhonePe pages: it can read the card form once it is filled — exactly as it
  could if you typed the card yourself.
- A weak passphrase. The encrypted vault can be copied out of a Chrome profile and guessed offline.

Saving the CVV removes the one thing a thief with your vault and passphrase would still lack. Leaving it
empty and typing it at payment time is the safer setup.

## Supported versions

Only the latest release receives fixes.
