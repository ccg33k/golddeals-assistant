# Gold Deals Assistant

[![CI](https://github.com/ccg33k/golddeals-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/ccg33k/golddeals-assistant/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/ccg33k/golddeals-assistant?label=download)](https://github.com/ccg33k/golddeals-assistant/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

A free Chrome extension for buying **gold and silver coins and bars on Myntra**.

- It shows the **real price per gram** — and per gram of *pure* gold or silver — on every coin and bar,
  using the best coupon price Myntra offers you.
- If you want, it **does the checkout clicks for you**, up to your bank's OTP. You always enter the OTP yourself.
- Your saved cards stay **on your own computer, encrypted**. No account, no server, no tracking.

> [!WARNING]
> **Unofficial tool.** Gold Deals Assistant is not made by, endorsed by or connected to Myntra, PhonePe or any bank.
> When you press **Start auto-checkout** it places a **real order with real money**. Always check the amount before
> you enter your OTP. Automating a website may be against that website's terms; you use this at your own risk.
> It is provided as-is, without warranty (see [LICENSE](LICENSE)).

**Contents:** [What it does](#what-it-does) · [Install](#install-about-5-minutes) · [First-time setup](#first-time-setup-2-minutes) ·
[Check a price](#check-a-price) · [Auto-checkout](#buy-with-auto-checkout-optional) · [Update or remove](#update-or-remove) ·
[Safety and privacy](#safety-and-privacy) · [Troubleshooting](#troubleshooting) · [For developers](#for-developers)

---

## What it does

### 1. Price-per-gram check

Open any gold or silver coin or bar on Myntra and a small box appears in the bottom-right corner:

| Row | Example | Meaning |
|---|---|---|
| Weight | 10 g | From the product name or description |
| Purity | 999 (24K) | As hallmarked: 999, 995, 916 (22K) … |
| Selling price | ₹1,31,997.00 | Myntra's price after its own discount |
| Best price (MYNTRA400) | ₹1,31,597.00 | With the best coupon Myntra offers **your** account (only shown if there is one) |
| Rate per gram | ₹13,159.70 | Price ÷ weight |
| Rate per pure gram | ₹13,172.87 | Price ÷ (weight × purity) — compare a 22K coin with a 24K bar fairly |

If a listing only says "24K" without 999 or 995, the box shows **"995 assumed (24K)"** and uses the lower purity,
so a guess never makes a deal look better than it is.

### 2. Auto-checkout (only when you press the button)

On the product page, **Start auto-checkout** first asks you to confirm, then makes the extension:

1. add **one** unit of the item to your bag (never a second one),
2. move everything else in your bag to your **wishlist** (nothing is deleted),
3. apply the best coupon — or ask you whether to continue without one,
4. check the bag once more and place the order to your saved address,
5. choose **UPI → Scan & Pay → Pay now**, which opens PhonePe's payment page,
6. on PhonePe, fill your saved card — and press **Proceed** only if the CVV is saved and PhonePe's amount
   matches your bag total. If the amount can't be read, or the vault is locked, it leaves the rest to you
   (the box's **Fill selected card** button fills the card once you've unlocked).

**You** enter the OTP from your bank. The extension never sees the OTP.

It **stops on its own** — and tells you why — if the bag holds anything other than exactly one unit of your item,
if PhonePe asks for a different amount than your bag total, if you press **Abort**, or if a page doesn't look as
expected.
It asks before continuing if the bag total is noticeably higher than the price you agreed to (the coupon price,
or the selling price if you continued without a coupon). The automatic fill only happens on the PhonePe page that
opens right after its own *Pay now* click; other PhonePe payments are never filled automatically.

---

## Install (about 5 minutes)

You need **Google Chrome on a computer** (Windows, Mac or Linux). Microsoft Edge and Brave work too.
Phones are not supported: Chrome on Android and iPhone can't install extensions.

**Step 1 — Download.** Go to the [**latest release**](https://github.com/ccg33k/golddeals-assistant/releases/latest).
Under **Assets**, click **`golddeals-assistant-vX.Y.Z.zip`** (not "Source code").

**Step 2 — Unzip.**
- *Windows:* right-click the downloaded file → **Extract All…** → **Extract**.
- *Mac:* double-click the downloaded file.

Rename the unzipped folder to just **`golddeals-assistant`** and move it somewhere it can stay, such as
*Documents*. **Don't delete it later** — Chrome runs the extension from this folder, and future updates go into it.

**Step 3 — Open Chrome's extensions page.** Type `chrome://extensions` in the address bar and press Enter.
(Edge: `edge://extensions` · Brave: `brave://extensions`)

**Step 4 — Turn on Developer mode** with the switch in the top-right corner.
(This only lets Chrome load extensions from a folder. It doesn't change anything else.)
*Edge:* the Developer mode switch is in the left-hand menu (on a narrow window, open the ☰ menu first).

**Step 5 — Click Load unpacked** (top-left in Chrome and Brave; at the top of the page in Edge) and choose the
folder — the one that directly contains the file `manifest.json`. A "How to use" page opens to confirm it worked.

> If Chrome says *"Manifest file is missing or unreadable"*, you picked the folder one level too high.
> Open it and choose the folder inside that contains `manifest.json`.

**Step 6 — Pin it.** Click the puzzle-piece icon next to the address bar and click the pin next to
**Gold Deals Assistant**. Its gold-coin button now stays in the toolbar.

---

## First-time setup (2 minutes)

Click the **gold-coin button** in the toolbar. The window that opens walks you through it:

1. **Create a master passphrase** — at least 8 characters, typed twice. It encrypts your saved cards.
   It is never stored anywhere, so **it cannot be recovered**. Write it down somewhere safe.
2. **Save a card** *(optional)* — only needed if you want the card filled in for you on PhonePe.
   Leaving the **CVV empty** is the safest choice; you then type it yourself at payment time.
3. **Unlock when you shop.** The vault locks itself 30 minutes after unlocking, when Chrome closes, and when the
   extension is updated. Unlock it from the gold-coin button before starting an auto-checkout.

Only want the price check? Skip all of this — the box on product pages works without a vault.

---

## Check a price

Open a gold or silver coin or bar on [myntra.com](https://www.myntra.com/gold-coin). The box appears in the
bottom-right corner after a moment. It works on Myntra's desktop and mobile sites, and with short links such as
`myntra.com/31416924`.

The box appears for real gold, silver and platinum coins and bars (and items with a stated purity such as 24K or 999).
Plated or "gold-toned" jewellery is skipped. The **–** button in the box's corner shrinks it.

---

## Buy with auto-checkout (optional)

**Before you start**
- Be logged in to Myntra and have a delivery address saved.
- To have your card filled in: unlock the vault from the gold-coin button.

**Then**
1. On the product page, check the box's numbers and press **Start auto-checkout**. Read the summary and press **OK**.
2. Watch the box: it says what it's doing at each step. Don't click on the pages while it works.
   The **–** button shrinks the box; **Abort** stays visible.
3. If no coupon can be applied, it asks whether to continue — **OK** continues without a coupon, **Cancel** stops.
   (To use a coupon yourself: press Cancel, apply it in the bag, then press **Start auto-checkout** again on the
   product page. An applied coupon is kept.)
4. On PhonePe's page your card is filled in and **Proceed** is pressed.
   If you didn't save the CVV, the cursor waits in the CVV box: type it and press Proceed yourself.
5. **Check the amount** and enter the OTP from your bank.

**Stop at any time:** press **Abort** in the box on the page, or open the gold-coin button and press **Abort**.
The extension stops before its next click.

**On Myntra's mobile site** (for example with Chrome's device emulation on) there is no *Scan & Pay*, so the run ends at the
payment page and you choose how to pay. If PhonePe's page opens, its box has a **Fill selected card** button.

---

## Update or remove

**Hear about new versions:** Load-unpacked extensions don't update themselves. Sign in to GitHub, open this
repository, and click **Watch → Custom → Releases**. The "How to use" page also links to the latest version.

**Update** — put the new files into the folder you installed from, replacing the old ones:

- *Windows:* right-click the new ZIP → **Extract All…** → **Browse…** → choose your `golddeals-assistant` folder →
  **Extract** → **Replace the files in the destination**.
- *Mac:* double-click the new ZIP, open the new folder, select everything inside it (⌘A), drag it into your
  `golddeals-assistant` folder and choose **Replace**.

Then on `chrome://extensions`, press the ↻ reload arrow on the extension's card and check that its version number
changed. Refresh (F5) any Myntra tabs that were open. Your saved cards stay.

> **Don't press Load unpacked for the new folder** — that adds a second copy with no saved cards. If you did,
> click **Remove** on the copy that shows the new folder's path; the original keeps your cards.

**Remove:** on `chrome://extensions`, click **Remove** on the extension's card. Chrome deletes everything it
stored, including your saved cards. Then delete the folder.

---

## Safety and privacy

- **Nothing leaves your computer** except what's needed to shop: the extension reads product and bag details
  from Myntra (as the Myntra page itself does), and types your card into PhonePe's card form. No server, no
  analytics. Details in [PRIVACY.md](PRIVACY.md).
- **Cards are encrypted** with your master passphrase (AES-256-GCM, key from PBKDF2-SHA256 with 600,000 rounds).
  Only PhonePe's payment page can receive a card — never Myntra or any other site.
- **Limits:** it can't protect you from malware on your computer, from someone using your Chrome while the vault is
  unlocked, or from a weak passphrase. Details in [SECURITY.md](SECURITY.md).
- The extension can only run on `www.myntra.com` and PhonePe payment pages.

Found a security problem? Please report it privately — see [SECURITY.md](SECURITY.md).

---

## Troubleshooting

<details>
<summary><strong>The box doesn't appear on a product page</strong></summary>

- It only shows for real gold, silver or platinum **coins and bars** (or items with a stated purity such as 24K or 999).
  Plated or "gold-toned" jewellery, listing pages and search results don't get a box.
- A coin or bar whose weight isn't stated gets a short note saying so.
- Wait a moment, or refresh the page. Check that the extension is switched on at `chrome://extensions`.
</details>

<details>
<summary><strong>"Gave up waiting for …"</strong></summary>

Myntra or PhonePe probably changed that page. The run has stopped; you can finish the purchase by hand.
First check you have the [latest version](https://github.com/ccg33k/golddeals-assistant/releases/latest).
If you do, please [report it](https://github.com/ccg33k/golddeals-assistant/issues/new/choose) with the exact
message — never include card numbers, OTPs or your passphrase.
</details>

<details>
<summary><strong>"Could not confirm the amount … so Proceed was not pressed"</strong></summary>

PhonePe's amount couldn't be matched to your bag total, so the card was filled but Proceed was left to you.
Check the amount on the page; press Proceed only if it is what you expect.
</details>

<details>
<summary><strong>"The card vault is locked"</strong> on PhonePe's page</summary>

The vault locks 30 minutes after unlocking. Click the gold-coin button, unlock it, then press
**Fill selected card** in the box on PhonePe's page, and press **Proceed** yourself.
</details>

<details>
<summary><strong>"The bag has 2 of this product …"</strong></summary>

The item was already in your bag and the quantity went above 1. Set the quantity to 1 in the bag, go back to the
product page and press **Start auto-checkout** again.
</details>

<details>
<summary><strong>"Stopped: this page asks for ₹… but your bag total was ₹…"</strong> on PhonePe's page</summary>

PhonePe's amount differs from your bag total (higher or lower), so nothing was filled. Check the bag and the price, and pay by hand only
if the amount is what you expect.
</details>

<details>
<summary><strong>The best price in the box differs from the final amount</strong></summary>

Coupons depend on your account and bag, and Myntra may add a small platform fee. The bag shows the final amount,
and the box on PhonePe's page shows the amount you're actually paying.
</details>

<details>
<summary><strong>I forgot my master passphrase</strong></summary>

It can't be recovered. Open the gold-coin button, click **Forgot passphrase? Delete vault**, and click it again to
confirm. That removes the vault and all saved cards; then create a new passphrase and add your cards again.
</details>

<details>
<summary><strong>Chrome warns about "developer mode extensions"</strong></summary>

That's normal for extensions installed from a folder. Close the message; the extension keeps working.
</details>

---

## For developers

Plain JavaScript, no build step, no dependencies. Load the repository folder with **Load unpacked** to run it.
Node.js 20+ is only needed for the checks:

```sh
npm run check   # every file parses
npm test        # unit tests: rate maths, product parsing, vault crypto, message permissions, packaging
npm run build   # dist/golddeals-assistant-v<version>.zip — the file users download
```

Releases are automatic: push a tag such as `v1.0.1` that matches `manifest.json`, and GitHub Actions tests, builds
and publishes the ZIP. See [CONTRIBUTING.md](CONTRIBUTING.md) for the code layout, fixing selectors when Myntra
changes a page, and the release steps.

## License

[MIT](LICENSE). Myntra and PhonePe are trademarks of their respective owners and are named here only to describe
what the extension works with.
