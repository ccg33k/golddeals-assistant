# Changelog

All notable changes are listed here. Versions follow `manifest.json`.
The release workflow copies the section for a version into its GitHub Release.

## [1.0.0] - 2026-11-27

First public release.

### Rate check (Myntra product pages)
- Shows **price per gram** and **price per pure gram** for gold and silver coins and bars.
- Uses the **best price with coupon** that Myntra offers your account, and shows the selling price beside it.
- Purity is shown as hallmark fineness (999, 995, 916 …). A 24K item that does not state its fineness
  is counted as 995 and marked "assumed".
- Works on Myntra's desktop and mobile sites, and on short product links such as `myntra.com/31416924`.

### Assisted checkout (only when you press "Start auto-checkout" and confirm)
- Adds the item to the bag (never a second unit), moves other bag items to your wishlist, applies the
  best coupon, places the order, confirms the address and opens PhonePe's payment page.
- Stops for safety if the bag holds anything other than exactly one unit of the chosen item (checked again
  right before ordering), if the bag total can't be read, or if PhonePe asks for a different amount than the
  bag total.
  Asks first if the bag total is noticeably higher than the price you agreed to.
- **Abort** stops the run before its next click, from the page or from the toolbar window.
- Fills your saved card on PhonePe's page and presses Proceed only when the CVV is saved and the amount
  matches the bag total; otherwise you press Proceed. The OTP is always yours to enter.
- The automatic fill is single-use: only the PhonePe page opened right after its own "Pay now" click.
- On Myntra's mobile site the run ends at the payment page and you choose how to pay.

### Card vault
- Cards are encrypted with your master passphrase (AES-256-GCM, PBKDF2 600,000 iterations).
- The vault locks itself 30 minutes after unlocking; CVV is optional.
- "Forgot passphrase? Delete vault" starts over when a passphrase is lost.

### Help
- A "How to use" page opens after installing; the toolbar window always says what to do next.
