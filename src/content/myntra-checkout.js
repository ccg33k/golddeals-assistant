/**
 * myntra-checkout.js — the two short Myntra pages after the bag.
 *
 *   address page : click "Continue" (same on the desktop and the mobile site)
 *   payment page : UPI -> "Scan & Pay" -> "Pay now"  (this opens the PhonePe gateway)
 *                  The mobile site has no "Scan & Pay": there the shopper picks
 *                  the payment option and presses "Pay now" themselves.
 *
 * Every click is checked against this run right before it happens. The hand-off
 * to PhonePe is done by the service worker, one tab at a time, once per run.
 */
self.MGA = self.MGA || {};

MGA.checkoutPages = (() => {
  const { dom, flow } = MGA;
  const S = MGA.SELECTORS;
  const { STEPS, MSG } = MGA;

  /** Ask the service worker; throws its error (e.g. "already handed over in another tab"). */
  const ask = async (type, payload) => {
    const reply = await chrome.runtime.sendMessage({ type, ...payload });
    if (!reply || !reply.ok) throw new Error((reply && reply.error) || 'The extension did not answer — stopped for safety.');
    return reply;
  };

  const runAddress = async (state) => {
    const runId = state.startedAt;
    const button = await dom.waitFor(() => dom.findByText(S.address.continueTexts), { what: 'the "Continue" button on the address page' });
    await dom.click(button, () => flow.update({ step: STEPS.PAYMENT, message: 'Address confirmed. Choosing payment…' }, { runId }));
  };

  /** "Pay now" for the option we picked — never the one under "Recommended Payment Options". */
  const findPayNow = () =>
    dom.findAllByText(S.payment.payNowTexts).find((element) => !element.closest(S.payment.recommendedSection)) || null;

  const runPayment = async (state) => {
    const runId = state.startedAt;
    const guard = () => flow.ensureRunning(runId);

    const upi = await dom.waitFor(() => dom.query(S.payment.upiOption) || dom.findByText(S.payment.upiTexts), { what: 'the UPI payment option' });
    await dom.click(upi, guard);

    const scanAndPay = await dom.waitFor(() => dom.findByText(S.payment.scanAndPayTexts), { timeout: 6000, what: 'the "Scan & Pay" option' }).catch(() => null);
    if (!scanAndPay) {
      // Mobile site: no QR option. The run ends here; nothing is armed, so no PhonePe page
      // ever gets the automatic fill-and-Proceed. Its box still offers "Fill selected card".
      await ask(MSG.GATEWAY_HANDOFF, { runId, armed: false });
      await flow.finish('Your turn: this page has no "Scan & Pay", so choose how to pay and press Pay now yourself. '
        + 'If PhonePe\'s payment page opens, its box can fill your saved card — you press Proceed.', runId);
      return;
    }
    // Click the radio button itself when there is one next to the label.
    const radio = (scanAndPay.closest(S.payment.optionContainer) || scanAndPay).querySelector(S.payment.optionRadio);
    await dom.click(radio || scanAndPay, guard);

    const payNow = await dom.waitFor(findPayNow, { what: 'the "Pay now" button' });
    // Right before the click, the service worker hands the run over and arms the PhonePe page
    // for one automatic visit (see phonepe-gateway.js). If that is refused, nothing is clicked.
    await dom.click(payNow, () => ask(MSG.GATEWAY_HANDOFF, { runId, armed: true, message: 'Opening the payment gateway…' }));
  };

  return { runAddress, runPayment };
})();
