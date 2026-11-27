## What and why

<!-- What does this change, and what problem does it fix? -->

## How I checked it

<!-- Pages tested (desktop / mobile), date, and how far the flow went. Stop before the OTP. -->

## Checklist

- [ ] `npm run check` and `npm test` pass
- [ ] No new permissions, hosts or dependencies (or explained above)
- [ ] Card data still only decrypted in the service worker and only sent to the PhonePe top frame
- [ ] Checkout safety guarantees kept (one unit, amount check, OTP left to the user)
- [ ] README / CHANGELOG updated if behaviour changed
- [ ] No personal or card details in code, tests or screenshots
