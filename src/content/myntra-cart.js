/**
 * myntra-cart.js — runs on the Myntra bag page (/checkout/cart), desktop and mobile site.
 *
 * Steps handled here, in order:
 *   CLEAN_CART   -> move every other product to the wishlist; check it is one unit of our product
 *   APPLY_COUPON -> apply the best coupon; ask the user when none could be applied
 *   PLACE_ORDER  -> check the total and the bag once more, then click "Place order"
 */
self.MGA = self.MGA || {};

MGA.cartPage = (() => {
  const { dom, flow, metal } = MGA;
  const S = MGA.SELECTORS.cart;
  const STEPS = MGA.STEPS;

  // The run this page is working for; every click and state change is checked against it.
  let runId = null;
  const guard = () => flow.ensureRunning(runId);

  const NOT_JUST_OURS = 'The bag does not contain exactly the selected product — stopped for safety.';
  const tooMany = (quantity) => `The bag has ${quantity} of this product. Set the quantity to 1, then start again — stopped for safety.`;

  /** Every product row in the bag, with the product id read from its link. */
  const findItems = () =>
    dom.queryAll(S.item).map((element) => {
      const link = element.querySelector(S.itemLink);
      return { element, productId: link ? MGA.productPage.productIdFromUrl(link.getAttribute('href')) : null };
    });

  /**
   * The bag must hold exactly our product, quantity 1. Myntra's bag API is the
   * authority; if it cannot be reached, the visible rows and "Qty" label decide.
   * (The mobile site adds a unit each time "Add to Bag" is pressed, so one row can hold several.)
   */
  const verifyBag = async (ourProductId) => {
    const rows = findItems();
    if (rows.length !== 1 || rows[0].productId !== ourProductId) throw new Error(NOT_JUST_OURS);

    const apiItems = await MGA.myntraApi.bagItems().catch(() => null);
    if (apiItems) {
      if (apiItems.length !== 1 || apiItems[0].productId !== ourProductId) throw new Error(NOT_JUST_OURS);
      if (apiItems[0].quantity !== 1) throw new Error(tooMany(apiItems[0].quantity));
      return;
    }
    const label = dom.query(S.itemQuantity, rows[0].element);
    const digits = label && label.textContent.match(/\d+/);
    const quantity = digits ? Number(digits[0]) : null;
    if (quantity !== 1) throw new Error(quantity ? tooMany(quantity) : 'Could not confirm that the quantity is 1 — stopped for safety.');
  };

  // ---- Step: CLEAN_CART ----------------------------------------------------

  const moveOtherItemsToWishlist = async (ourProductId) => {
    await dom.waitFor(() => findItems().length > 0, { what: 'the bag to load' });

    // The list re-renders after every removal, so look it up afresh each time.
    for (let safetyCounter = 0; safetyCounter < 30; safetyCounter++) {
      const items = findItems();
      // Never move a row we cannot identify: it might be the very item being bought.
      if (items.some((item) => !item.productId)) {
        throw new Error('Could not identify an item in the bag, so nothing more was moved. Remove other items yourself, then start again — stopped for safety.');
      }
      const other = items.find((item) => item.productId !== ourProductId);
      if (!other) break;

      const itemsBefore = items.length;
      const removeIcon = dom.query(S.itemRemoveIcon, other.element);
      if (!removeIcon) throw new Error('Could not find the remove button on another item in the bag — stopped.');
      await dom.click(removeIcon, guard); // Abort stops here, before the next item is moved

      // The dialog offers "Remove" and "Move to wishlist". By label, take the last
      // match: the dialog is added to the page after the bag's own toolbar buttons.
      const moveButton = await dom.waitFor(
        () => dom.query(S.moveToWishlistButton) || dom.findAllByText(S.moveToWishlistTexts).pop(),
        { what: 'the "Move to wishlist" button' },
      );
      await dom.click(moveButton, guard);
      await dom.waitFor(() => findItems().length < itemsBefore, { what: 'the item to leave the bag' });
    }

    await verifyBag(ourProductId);
  };

  // ---- Step: APPLY_COUPON --------------------------------------------------

  const closeCouponWindow = async (couponWindow) => {
    const closeIcon = dom.query(S.couponWindowClose, couponWindow) || dom.query(S.couponWindowClose);
    if (closeIcon) await dom.click(closeIcon, guard);
    await dom.sleep(500);
  };

  /** True once the price box shows an amount next to "Coupon Discount" (instead of "Apply Coupon"). */
  const couponDiscountShown = () => {
    const label = dom.findByText(S.couponDiscountLabelTexts, { root: dom.query(S.priceBlock) || document });
    return !!(label && label.parentElement && dom.parseRupees(label.parentElement.textContent));
  };

  /**
   * 'applied'     — the price box shows a coupon discount
   * 'none'        — no coupon is offered for this bag
   * 'rejected'    — a coupon was tried but no discount appeared
   * 'unsupported' — the coupon controls are not ones we recognise
   */
  const applyCoupon = async () => {
    const found = await dom.waitFor(
      () => (dom.query(S.couponSection) && 'desktop') || (dom.query(S.mobileCouponSection) && 'mobile'),
      { timeout: 8000, what: 'the coupon section' },
    ).catch(() => null);
    if (found === 'desktop') return applyCouponInWindow();
    if (found === 'mobile') return applyInlineCoupon(dom.query(S.mobileCouponSection));
    return 'unsupported';
  };

  /** Mobile: recommended coupons are listed in the bag, each with its own "Apply" button. */
  const applyInlineCoupon = async (section) => {
    if (couponDiscountShown()) return 'applied';
    if (dom.normalize(section.textContent).includes(dom.normalize(S.noCouponOffersText))) return 'none';

    const applyButton = dom.queryAll(S.mobileCouponButton, section)
      .find((button) => S.mobileCouponApplyTexts.some((text) => dom.normalize(button.textContent) === dom.normalize(text)));
    if (!applyButton) return 'unsupported';
    await dom.click(applyButton, guard);

    // Count it as applied only when the price box shows the discount.
    const applied = await dom.waitFor(couponDiscountShown, { timeout: 6000, what: 'the coupon discount' }).catch(() => false);
    return applied ? 'applied' : 'rejected';
  };

  /** Desktop: "Apply" opens the coupon window, where the best coupon is usually pre-ticked. */
  const applyCouponInWindow = async () => {
    if (couponDiscountShown()) return 'applied'; // already applied (the button then says "Edit")

    // The coupon area is several sibling boxes, so search the page and keep the button inside one of them.
    const openButton = await dom.waitFor(
      () => dom.findAllByText(S.couponOpenTexts).find((element) => element.closest(S.couponSection)) || null,
      { what: 'the coupon "Apply" button' },
    );
    await dom.click(openButton, guard);

    const couponWindow = await dom.waitFor(() => dom.query(S.couponWindow), { what: 'the coupon window' });
    // Wait for the list of coupons; none within a few seconds means none is offered.
    const coupons = await dom.waitFor(() => {
      const rows = dom.queryAll(S.couponRow, couponWindow);
      return rows.length ? rows : null;
    }, { timeout: 5000, what: 'the coupon list' }).catch(() => []);
    if (!coupons.length) {
      await closeCouponWindow(couponWindow);
      return 'none';
    }

    // Myntra normally pre-ticks the best coupon; clicking it again would untick it.
    // Only when nothing is ticked, tick the first coupon.
    if (!couponWindow.querySelector(S.couponTicked)) await dom.click(dom.query(S.couponCheckbox, coupons[0]) || coupons[0], guard);

    const applyButton = await dom.waitFor(() => dom.findAllByText(S.couponWindowApplyTexts, { root: couponWindow }).pop(), { what: 'the "Apply" button in the coupon window' });
    await dom.click(applyButton, guard);

    // Applied only when the price box shows the discount. A rejected coupon leaves the window open.
    const applied = await dom.waitFor(couponDiscountShown, { timeout: 6000, what: 'the coupon discount' }).catch(() => false);
    if (!applied && dom.isVisible(couponWindow)) await closeCouponWindow(couponWindow);
    return applied ? 'applied' : 'rejected';
  };

  const RETRY_HINT = 'Cancel — stop here. To use a coupon, apply it yourself on this page, then press '
    + '"Start auto-checkout" again on the product page: an applied coupon is kept.';
  const COUPON_QUESTIONS = {
    none: 'No coupon is available for this order.\n\nOK — continue to payment without a coupon.\nCancel — stop here.',
    rejected: `Myntra did not accept the coupon.\n\nOK — continue to payment without a coupon.\n${RETRY_HINT}`,
    unsupported: `Could not apply a coupon automatically on this page.\n\nOK — continue to payment without a coupon.\n${RETRY_HINT}`,
  };

  // ---- Step: PLACE_ORDER ---------------------------------------------------

  /** Reads "Total Amount ₹13,263" from the price box. */
  const readTotalAmount = () => {
    const label = dom.findByText(S.totalAmountLabelTexts);
    const row = label && (label.parentElement || label);
    return row ? dom.parseRupees(row.textContent) : null;
  };

  const placeOrder = async (state) => {
    const { product } = state;
    await dom.sleep(1000); // let the price box refresh after the coupon
    // Fail closed: no readable total, no order.
    const amount = await dom.waitFor(readTotalAmount, { what: 'the bag total' });

    // The bag must not cost noticeably more than the price the user agreed to: the coupon
    // price when a coupon was applied, otherwise the selling price (they said OK to no coupon).
    const agreed = state.couponApplied && product.bestPrice ? product.bestPrice : product.listedPrice;
    if (amount > agreed + MGA.bagFeeAllowance(agreed)) {
      const question = `The bag total is ${metal.formatRupees(amount)}, more than the ${metal.formatRupees(agreed)} you agreed to `
        + '(the price or coupon may have changed).\n\nOK — continue to payment anyway.\nCancel — stop here.';
      if (!confirm(question)) {
        await flow.abort(`Stopped by you: the bag total ${metal.formatRupees(amount)} was higher than the ${metal.formatRupees(agreed)} you agreed to. Nothing was paid.`, runId);
        return;
      }
    }

    await verifyBag(product.productId); // once more, right before ordering
    const button = await dom.waitFor(() => dom.findByText(S.placeOrderTexts), { what: 'the "Place order" button' });
    // The step is saved (and the run checked) right before the click; a stopped run clicks nothing.
    await dom.click(button, () => flow.update({ step: STEPS.ADDRESS, order: { amount }, message: 'Placing the order…' }, { runId }));
  };

  // ---- Entry point ---------------------------------------------------------

  const run = async (state) => {
    runId = state.startedAt;
    if (state.step === STEPS.CLEAN_CART) {
      await moveOtherItemsToWishlist(state.product.productId);
      state = await flow.update({ step: STEPS.APPLY_COUPON, message: 'Bag is ready. Applying the best coupon…' }, { runId });
    }

    if (state.step === STEPS.APPLY_COUPON) {
      const result = await applyCoupon();
      if (result !== 'applied' && !confirm(COUPON_QUESTIONS[result])) {
        await flow.abort('Stopped by you at the coupon step. Nothing was paid.', runId);
        return;
      }
      state = await flow.update({
        step: STEPS.PLACE_ORDER,
        couponApplied: result === 'applied',
        message: result === 'applied' ? 'Coupon applied. Placing the order…' : 'Continuing without a coupon…',
      }, { runId });
    }

    if (state.step === STEPS.PLACE_ORDER) await placeOrder(state);
  };

  return { run };
})();
