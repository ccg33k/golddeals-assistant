/**
 * phonepe-gateway.js — runs on PhonePe payment pages (…phonepe.com/transact/…).
 *
 * It only acts on a payment that an auto-checkout run handed over in the last 15
 * minutes, and only when this page's amount matches that run's bag total (when
 * both can be read). On any other PhonePe checkout — other shops, later payments,
 * a stopped run — it shows nothing. (If the amount differs right after its own
 * "Pay now", it fills nothing and stops the run.)
 *
 * For such a payment it shows "You are paying for" with a card picker and a
 * "Fill selected card" button (you press Proceed). Additionally, when this is the
 * first PhonePe page opened within MGA.GATEWAY_ARM_MS of the extension's own
 * "Pay now" click, it may take the automatic path:
 *   1. stops (fills nothing) if PhonePe's amount differs from the bag total by more than ₹1,
 *   2. claims the one-time arm from the service worker (exactly one page wins),
 *   3. fills the default card (needs the vault unlocked), checking for Abort between fields,
 *   4. presses Proceed only if the CVV was saved AND the amount still matches the bag
 *      total within ₹1 right before the click — otherwise it fills and leaves Proceed to you,
 *   5. ends the run on every path, so nothing stays armed. A locked vault or a field the
 *      page did not accept hands over to you, with "Fill selected card" still available.
 * The OTP is always entered by the user.
 *
 * Card details exist in this script only for the moment they are typed in.
 * They are never stored, logged or sent anywhere by this file.
 */
(() => {
  const { dom, flow, panel, metal } = MGA;
  const S = MGA.SELECTORS.gateway;
  const { MSG, STEPS, STATUS } = MGA;

  const ask = (type, payload = {}) => chrome.runtime.sendMessage({ type, ...payload });
  const formatted = (amount) => metal.formatRupees(amount);
  const sameAmount = (a, b) => !!a && !!b && Math.abs(a - b) <= 1;

  let summary = null;        // { product, order } shown as "You are paying for"
  let cards = [];            // public card list: [{ id, label, last4, hasCvv }]
  let selectedCardId = null; // card chosen in the panel (starts as the default)
  let filling = false;       // a fill is in progress: never start a second one
  let runId = null;          // the run this payment belongs to (its startedAt)

  /** Reads "Total : ₹13,263.00" from the top of the gateway page. */
  const readGatewayAmount = () => {
    const label = dom.findByText(S.totalLabelTexts);
    const row = label && label.parentElement;
    return row ? dom.parseRupees(row.textContent) : null;
  };

  /** A run (not stopped) handed a payment over — desktop "Pay now" or mobile hand-over — less than 15 minutes ago. */
  const handedOverRecently = (state) =>
    !!state.product && state.status !== STATUS.ABORTED && state.step === STEPS.GATEWAY && !!state.gatewayAt
      && Date.now() - state.gatewayAt < MGA.FLOW_TIMEOUT_MS;

  const showPanel = (message, messageKind, { showFill = true, showAbort = false } = {}) => {
    const buttons = [];
    if (showFill && cards.length) buttons.push({ label: 'Fill selected card', primary: true, onClick: () => fillCard({ automatic: false }) });
    if (showAbort) buttons.push({ label: 'Abort', onClick: () => stopRun('Stopped by you. Nothing more will be filled or pressed.') });
    panel.render({
      title: 'You are paying for',
      rows: metal.summaryRows(summary),
      message,
      messageKind,
      select: {
        options: cards.map((card) => ({ value: card.id, label: `${card.label} •••• ${card.last4}` })),
        value: selectedCardId,
        onChange: (cardId) => { selectedCardId = cardId; },
      },
      buttons,
    });
  };

  /**
   * End the automatic path without pressing Proceed, handing over to the user: the run is
   * finished (not stopped), so "Fill selected card" stays available, also after a reload.
   * If the run was stopped meanwhile, say that instead.
   */
  const endRun = async (message, messageKind) => {
    const ended = await flow.finish(message, runId).then(() => true, () => false);
    if (ended) { showPanel(message, messageKind); return; }
    const state = await flow.read().catch(() => ({}));
    showPanel(state.message || 'Stopped. Nothing more will be filled or pressed.', 'error', { showFill: false });
  };

  /** Stop the run because something is wrong or the user asked: nothing more is filled or pressed. */
  const stopRun = async (message) => {
    const state = await flow.abort(message, runId).catch(() => null);
    if (state && state.status === STATUS.DONE) showPanel(state.message); // it had already finished
    else showPanel(message, 'error', { showFill: false });
  };

  const openCardForm = async (beforeClick) => {
    if (dom.query(S.cardNumber)) return; // already open
    const option = await dom.waitFor(() => dom.findByText(S.cardOptionTexts), { what: 'the "Debit/Credit Card" option' });
    await dom.click(option, beforeClick);
    await dom.waitFor(() => dom.query(S.cardNumber), { what: 'the card form' });
  };

  const digitsOf = (text) => (text || '').replace(/\D/g, '');

  /** Type a value and confirm the page accepted it (formatted fields add spaces or "/"). */
  const fillField = async (selector, value, fieldName, { compareDigits = false } = {}) => {
    const input = dom.query(selector);
    const problem = `Could not fill the ${fieldName}. Please type the card details yourself and press Proceed.`;
    if (!input) throw new Error(problem);
    await dom.typeInto(input, value);
    const accepted = compareDigits ? digitsOf(input.value) === digitsOf(value) : input.value.trim() === value.trim();
    if (!accepted) throw new Error(problem);
  };

  /** Thrown when PhonePe's amount no longer matches right before Proceed: fill-only, not a failure. */
  class AmountNotConfirmed extends Error {}
  /** Thrown when the run was stopped (Abort, another tab): nothing more may be filled or pressed. */
  class RunStopped extends Error {}

  /** Checks the run is still going; a stop becomes a RunStopped error. */
  const ensureStillRunning = async () => {
    try {
      await flow.ensureRunning(runId);
    } catch (error) {
      throw new RunStopped(error.message);
    }
  };

  /**
   * Fill the form with the selected card.
   *   automatic: false — the "Fill selected card" button: fill only, the user presses Proceed.
   *   automatic: true  — the one-time automatic path; `proceed` says whether Proceed may be pressed.
   * On the automatic path a stop ends everything; any other problem (vault locked, a field the
   * page did not accept) hands over to the user with "Fill selected card" still available.
   */
  const fillCard = async ({ automatic, proceed = false, note = '', bagTotal = null }) => {
    if (filling) return;
    filling = true;
    const cardId = selectedCardId; // changing the picker mid-fill does not switch cards
    const check = automatic ? ensureStillRunning : null; // Abort is honoured between every step
    try {
      await openCardForm(check);
      if (check) await check();
      const reply = await ask(MSG.CARD_GET_FOR_FILL, { cardId });
      if (!reply.ok) throw new Error(/locked/i.test(reply.error)
        ? 'The card vault is locked. Unlock it from the gold-coin button, press "Fill selected card" here, then press Proceed yourself.'
        : reply.error);
      const card = reply.card;

      if (check) await check();
      await fillField(S.cardNumber, card.number, 'card number', { compareDigits: true });
      if (check) await check();
      await fillField(S.cardName, card.name, 'name on card');
      if (check) await check();
      await fillField(S.cardExpiry, card.expiry, 'expiry date', { compareDigits: true });
      if (card.cvv) {
        if (check) await check();
        await fillField(S.cardCvv, card.cvv, 'CVV');
      }

      if (!automatic || !proceed || !card.cvv) {
        const cvvInput = !card.cvv && dom.query(S.cardCvv);
        if (cvvInput) cvvInput.focus();
        const next = card.cvv ? 'Check the details and press Proceed.' : 'Type the CVV, check the details, then press Proceed.';
        const message = `${note ? `${note} ` : ''}Card filled. ${next}`;
        if (automatic) await endRun(message, note ? 'warning' : 'info');
        else showPanel(message);
        return;
      }

      const proceedButton = await dom.waitFor(() => { const b = dom.query(S.proceedButton); return b && !b.disabled ? b : null; }, { what: 'the Proceed button to become active' });
      const done = 'Card submitted. Check the amount, then enter the OTP from your bank.';
      // Right before the click: the amount must still match, and the run must still be going.
      await dom.click(proceedButton, async () => {
        const nowTotal = readGatewayAmount();
        if (!sameAmount(nowTotal, bagTotal)) throw new AmountNotConfirmed(`Could not confirm the amount (this page: ${formatted(nowTotal)}, your bag: ${formatted(bagTotal)}), so Proceed was not pressed.`);
        // Throws if the run was stopped meanwhile — then Proceed is not pressed.
        await flow.finish(done, runId).catch((error) => { throw new RunStopped(error.message); });
      });
      showPanel(done, 'info', { showFill: false });
    } catch (error) {
      if (!automatic) showPanel(error.message, 'error');
      else if (error instanceof RunStopped) await stopRun(error.message);
      else if (error instanceof AmountNotConfirmed) await endRun(`${error.message} Card filled. Check the details and press Proceed.`, 'warning');
      else await endRun(error.message, 'warning'); // vault locked, a field not accepted…: your turn
    } finally {
      filling = false;
    }
  };

  const main = async () => {
    const state = await flow.read();
    if (!handedOverRecently(state)) return; // not a payment the extension handed over: stay out of the way
    runId = state.startedAt;

    // The page's own total is what will be charged; it must match the run's bag total.
    const bagTotal = state.order && state.order.amount;
    const pageTotal = await dom.waitFor(readGatewayAmount, { timeout: 8000, what: 'the amount on this page' }).catch(() => null);
    const mismatch = !!bagTotal && !!pageTotal && !sameAmount(pageTotal, bagTotal);
    const armed = flow.isArmedForGateway(state, null);
    summary = { product: state.product, order: { amount: pageTotal || bagTotal } };

    if (mismatch) {
      if (!armed) return; // most likely a different payment: stay out of the way
      // Right after our own "Pay now", but the amount differs: never fill; stop the run.
      summary = { product: state.product, order: { amount: bagTotal } };
      await stopRun(`Stopped: this page asks for ${formatted(pageTotal)} but your bag total was ${formatted(bagTotal)}. Nothing was filled.`);
      return;
    }

    // Claim the one-time arm. The service worker lets exactly one page win, and only right after our own "Pay now".
    let automatic = false;
    if (armed) {
      const claim = await ask(MSG.GATEWAY_CLAIM, { runId }).catch(() => null);
      automatic = !!(claim && claim.ok && claim.claimed);
    }

    const cardList = await ask(MSG.CARD_LIST).catch((error) => ({ ok: false, error: error.message }));
    cards = cardList && cardList.ok ? cardList.cards : [];
    selectedCardId = cardList && cardList.ok ? cardList.defaultCardId : null;

    if (!automatic) {
      const manual = cards.length ? 'Press "Fill selected card" to fill it in, then check the details and press Proceed yourself.' : undefined;
      // An arm that was never used (this page opened too late) ends the run here, so nothing stays armed.
      const latest = await flow.read();
      if (flow.isRunning(latest) && latest.gatewayArmed === true) {
        await endRun(`Your turn: this payment page opened too late for automatic filling. ${manual || 'Enter your card and press Proceed yourself.'}`, 'warning');
        return;
      }
      showPanel(manual);
      return;
    }

    showPanel('Filling your card…', 'info', { showFill: false, showAbort: true });
    if (!selectedCardId) {
      await endRun('No saved card, so nothing was filled. Enter your card here and press Proceed yourself.');
      return;
    }

    // Proceed may be pressed only when the amount is positively confirmed (and is checked again before the click).
    const confirmed = sameAmount(pageTotal, bagTotal);
    const note = confirmed ? '' : `Could not confirm the amount (this page: ${formatted(pageTotal)}, your bag: ${formatted(bagTotal)}), so Proceed was not pressed.`;
    await fillCard({ automatic: true, proceed: confirmed, note, bagTotal });
  };

  // Any unexpected failure ends the run with a visible message (panel.render needs no extension APIs).
  setTimeout(() => main().catch((error) => {
    if (runId) flow.abort(`Stopped: ${error.message}`, runId).catch(() => {});
    panel.render({ title: 'Gold Deals Assistant', message: `Stopped: ${error.message} Nothing more will be filled or pressed.`, messageKind: 'error' });
  }), 800);
})();
