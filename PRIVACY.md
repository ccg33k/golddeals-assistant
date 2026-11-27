# Privacy

**Short version:** Gold Deals Assistant has no server, no account, no analytics and no tracking.
Everything it knows stays in your own Chrome profile on your own computer.

## What it stores, and where

| What | Where | Protected how |
|---|---|---|
| Your saved cards: number, name on card, expiry, CVV (if you chose to save it) | Chrome's extension storage on your computer | Encrypted (AES-256-GCM) with a key made from your master passphrase. Unreadable without the passphrase. |
| A label and the last 4 digits of each card, whether its CVV is saved, and which card is the default | Same place | Not encrypted, so the card list can be shown while the vault is locked. |
| The unlocked key, after you unlock the vault | Chrome's in-memory extension storage | Never written to disk. Erased after 30 minutes, when you press **Lock now**, when Chrome closes, or when the extension is reloaded. |
| The current auto-checkout run: which product, its price, weight and purity, which step it is on | Chrome's extension storage on your computer | Contains no card data. Ignored after 15 minutes. |

Your master passphrase is never stored anywhere.

## What it sends, and to whom

- **To Myntra (`www.myntra.com`)**: the extension reads product, offer and bag details from Myntra's own
  web API — the same requests the Myntra page itself makes, sent from the Myntra tab you have open, with
  your existing Myntra login. Nothing is added to them.
- **To PhonePe's payment page (`*.phonepe.com`)**: your chosen card is typed into PhonePe's card form,
  exactly as if you had typed it, and only on PhonePe's own page.
- **To anyone else**: nothing. The extension makes no other network requests.

## What it can see

Chrome only lets it run on `www.myntra.com` and on PhonePe payment pages (`*.phonepe.com/transact/…`).
It cannot see any other website, including your bank's OTP page.

## Removing your data

Remove the extension on `chrome://extensions`. Chrome deletes everything the extension stored,
including the encrypted card vault.
