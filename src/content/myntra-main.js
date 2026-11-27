/**
 * myntra-main.js — decides what to do on the current Myntra page.
 *
 * Loaded last on myntra.com. It looks at the URL and at the saved step, then
 * calls the matching function. Myntra changes pages without a full reload in
 * places, so we also re-check whenever the URL changes.
 */
self.MGA = self.MGA || {};

MGA.myntra = (() => {
  const { flow, panel, metal } = MGA;
  const STEPS = MGA.STEPS;

  const currentPage = () => {
    const path = location.pathname;
    if (path.startsWith('/checkout/cart')) return 'cart';
    if (path.startsWith('/checkout/address')) return 'address';
    if (path.startsWith('/checkout/payment')) return 'payment';
    if (MGA.productPage.productIdFromUrl(path)) return 'product'; // ".../12345678/buy" or "/12345678"
    return 'other';
  };

  /** Progress box with an Abort button, shown while the automation runs. */
  const showProgress = (state) =>
    panel.render({
      title: 'Auto-checkout running',
      rows: metal.summaryRows(state),
      message: state.message,
      buttons: [{ label: 'Abort', onClick: () => flow.abort('Stopped by you.', state.startedAt) }],
    });

  let busy = false;   // prevents two steps from running at once
  let rerun = false;  // the page changed while busy: run again when done

  const runCurrentStep = async () => {
    if (busy) { rerun = true; return; }
    busy = true;
    const url = location.href;
    let runId = null;
    try {
      const page = currentPage();
      const state = await flow.read();
      const running = flow.isRunning(state);
      if (running) runId = state.startedAt;

      if (page === 'product' && !running) {
        const result = await MGA.productPage.analyse();
        if (location.href !== url) return; // Myntra moved on to another page meanwhile
        if (result && result.product) MGA.productPage.showAnalysis(result.product);
        else if (result && result.notice) MGA.productPage.showNotice(result.notice);
        return;
      }
      if (!running) return;

      showProgress(state);
      const step = state.step;
      const onRunsProductPage = page === 'product' && MGA.productPage.productIdFromUrl(location.pathname) === state.product.productId;
      if (onRunsProductPage && step === STEPS.ADD_TO_BAG) await MGA.productPage.addToBag(state);
      else if (page === 'cart' && [STEPS.CLEAN_CART, STEPS.APPLY_COUPON, STEPS.PLACE_ORDER].includes(step)) await MGA.cartPage.run(state);
      else if (page === 'address' && step === STEPS.ADDRESS) await MGA.checkoutPages.runAddress(state);
      else if (page === 'payment' && [STEPS.ADDRESS, STEPS.PAYMENT].includes(step)) await MGA.checkoutPages.runPayment(state);
      // (Myntra skips the address page when a default address is set, hence ADDRESS above.)
    } catch (error) {
      // Stops only the run this page was working for — never a newer one started elsewhere.
      if (runId) await flow.abort(error.message, runId).catch(() => {}); // fails only if the extension was reloaded
    } finally {
      busy = false;
      if (rerun) { rerun = false; setTimeout(runCurrentStep, 0); }
    }
  };

  const closeButton = { label: 'Close', local: true, onClick: () => panel.remove() };

  // Keep the panel in step with the state, including an abort from the popup or another tab.
  flow.onChange((state) => {
    if (flow.isRunning(state)) {
      showProgress(state);
    } else if (state.status === MGA.STATUS.ABORTED) {
      panel.render({
        title: 'Auto-checkout stopped',
        message: `${state.message} The extension won't click anything more. Items moved out of your bag are in your Wishlist; `
          + 'you can finish by hand or start again from the product page.',
        messageKind: 'error',
        buttons: [closeButton],
      });
    } else if (state.status === MGA.STATUS.DONE) {
      panel.render({ title: 'Auto-checkout finished', message: state.message, buttons: [closeButton] });
    }
  });

  // Re-run when Myntra navigates without reloading the page.
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    panel.remove();
    setTimeout(runCurrentStep, 800);
  }, 500);

  setTimeout(runCurrentStep, 800); // give the page a moment to render

  return { runCurrentStep };
})();
