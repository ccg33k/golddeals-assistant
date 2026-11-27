/**
 * myntra-product.js — runs on a Myntra product page, on the desktop and the mobile site.
 *
 * 1. analyse(): read title, price, weight, purity and the best coupon price.
 * 2. showAnalysis(): show them in the panel with a "Start auto-checkout" button.
 * 3. addToBag(): first automation step, after the user presses that button.
 *
 * Product details come from Myntra's own JSON API, which is the same on both
 * sites. If the API does not answer, the desktop page itself is read instead.
 * (The mobile site has no stable markup to read, so there the API is needed.)
 */
self.MGA = self.MGA || {};

MGA.productPage = (() => {
  const { dom, metal, flow, panel, myntraApi } = MGA;
  const S = MGA.SELECTORS.product;

  const textOf = (selectors) =>
    [].concat(selectors).map((selector) => [...document.querySelectorAll(selector)].map((n) => n.textContent).join(' ')).join(' ');

  /**
   * The product id from a product URL, or null when the URL is not a product page.
   *   "/gold-coin/brand/some-name/12345678/buy" -> "12345678"
   *   "/12345678"  (short link, e.g. from shares and ads) -> "12345678"
   */
  const productIdFromUrl = (url) => (url.match(/\/(\d+)(?:\/buy)?\/?(?:[?#]|$)/) || [])[1] || null;

  // ---- reading the product from Myntra's API (desktop and mobile) ----------

  const stripHtml = (html) => (html || '').replace(/<[^>]*>/g, ' ');

  /** { title, details, listedPrice, sellerPartnerId }, or null if the API did not answer as expected. */
  const productFromApi = async (productId) => {
    try {
      const style = await myntraApi.product(productId);
      const size = style.sizes.find((s) => s.available) || style.sizes[0];
      const seller = size.sizeSellerData[0];
      const details = [
        ...(style.descriptors || []).map((descriptor) => stripHtml(descriptor.description)),
        ...Object.entries(style.articleAttributes || {})
          .filter(([name]) => !/range/i.test(name)) // "Weight Range: 6 - 10 gm" is a search filter, not the weight
          .map(([name, value]) => `${name}: ${value}`),
      ].join(' ');
      return { title: style.name, details, listedPrice: seller.discountedPrice, sellerPartnerId: seller.sellerPartnerId, fromApi: true };
    } catch {
      return null;
    }
  };

  /** The best coupon price Myntra offers this shopper, as on the page's "BEST OFFERS" box. */
  const offerFromApi = async (productId, sellerPartnerId) => {
    try {
      const bestPrice = await myntraApi.bestOffer(productId, sellerPartnerId);
      return {
        offersChecked: true,
        bestPrice: bestPrice && bestPrice.price ? bestPrice.price.discounted : null,
        couponCode: (bestPrice && bestPrice.couponCode) || null,
      };
    } catch {
      return { offersChecked: false, bestPrice: null, couponCode: null };
    }
  };

  // ---- reading the desktop page itself (fallback) ---------------------------

  const productFromPage = () => {
    const priceElement = dom.query(S.price);
    return {
      title: textOf(S.title).replace(/\s+/g, ' ').trim(),
      details: textOf(S.details),
      listedPrice: priceElement && dom.parseRupees(priceElement.textContent),
      fromApi: false,
    };
  };

  /**
   * Reads the coupon offer under "BEST OFFERS". That box loads after the rest of
   * the page, so wait for it briefly.
   *   { offersChecked: true,  bestPrice: 687,  couponCode: 'SPL10' }  a coupon applies
   *   { offersChecked: true,  bestPrice: null, couponCode: null }     "already at its best price"
   *   { offersChecked: false, bestPrice: null, couponCode: null }     the box never loaded
   */
  const offerFromPage = async () => {
    const offer = await dom.waitFor(() => dom.query(S.offer), { timeout: 6000, what: 'the offers box' }).catch(() => null);
    if (!offer) return { offersChecked: false, bestPrice: null, couponCode: null };

    const priceElement = dom.query(S.bestPrice, offer);
    const codeElement = dom.queryAll(S.couponCode, offer).find((element) => /coupon code/i.test(element.parentElement.textContent));
    return {
      offersChecked: true,
      bestPrice: priceElement ? dom.parseRupees(priceElement.textContent) : null,
      couponCode: codeElement ? codeElement.textContent.trim() : null,
    };
  };

  // ---- analysis ---------------------------------------------------------------

  // ---- is this bullion? ---------------------------------------------------------

  /** Plated, toned or imitation items are jewellery, not bullion. */
  const PLATED = /\b(?:gold|silver|rose[-\s]?gold)[-\s]?(?:plated|toned|tone|coated|polished|finish)\b|\b(?:imitation|artificial)\b/i;
  const BULLION_WORD = /\b(?:coins?|bars?|biscuits?|ingots?)\b/i;

  /** 'Gold', 'Silver' or 'Platinum' for bullion; null for anything else. */
  const bullionMetal = (title, details) => {
    if (PLATED.test(title) || PLATED.test(details)) return null;
    const fromTitle = metal.detectMetal(title);
    if (fromTitle !== 'Metal') return fromTitle;
    const baseMetal = details.match(/Base Metal:\s*(Gold|Silver|Platinum)/i);
    return baseMetal ? metal.detectMetal(baseMetal[1]) : null;
  };

  // ---- analysis ---------------------------------------------------------------

  /**
   * { product } for a weighed gold/silver/platinum item, { notice } for a coin or
   * bar whose weight or price cannot be read, or null for anything else.
   */
  const analyse = async () => {
    const productId = productIdFromUrl(location.pathname);
    const found = (productId && (await productFromApi(productId))) || productFromPage();
    const { title, details = '', listedPrice } = found;
    if (!title) return null;

    const kind = bullionMetal(title, details);
    if (!kind) return null;
    const purity = metal.parsePurity(title, details);
    const looksLikeBullion = !!purity || BULLION_WORD.test(title);
    if (!looksLikeBullion) return null;

    // The title is the most reliable source; fall back to the description.
    const weightGrams = metal.parseWeightGrams(title) || metal.parseWeightGrams(details);
    if (!weightGrams) return BULLION_WORD.test(title) ? { notice: "Couldn't find this item's weight, so the rate per gram can't be shown." } : null;
    if (!listedPrice) return { notice: "Couldn't read this item's price, so the rate per gram can't be shown." };

    // Use the coupon price only when it is a real saving on the selling price.
    const offer = found.fromApi ? await offerFromApi(productId, found.sellerPartnerId) : await offerFromPage();
    const bestPrice = offer.bestPrice && offer.bestPrice < listedPrice ? offer.bestPrice : null;

    return {
      product: {
        productId,
        title,
        metal: kind,
        weightGrams,
        purityFraction: purity ? purity.fraction : null,
        purityLabel: purity ? purity.label : null,
        listedPrice,
        bestPrice,
        couponCode: bestPrice ? offer.couponCode : null,
        offersChecked: offer.offersChecked,
      },
    };
  };

  const priceNote = (product) => {
    if (product.bestPrice) return `Rates use the best price with coupon${product.couponCode ? ` ${product.couponCode}` : ''}. The bag confirms the final amount.`;
    if (product.offersChecked) return 'No coupon on this product, so rates use the selling price.';
    return 'Could not read the coupon offers, so rates use the selling price.';
  };

  const showAnalysis = (product) => {
    panel.render({
      title: `${product.metal} rate check`,
      rows: metal.summaryRows({ product }),
      message: priceNote(product),
      buttons: [{ label: 'Start auto-checkout', primary: true, onClick: () => startCheckout(product) }],
    });
  };

  /** A coin or bar we could not read: say so instead of showing nothing. */
  const showNotice = (notice) => {
    panel.render({ title: 'Gold Deals Assistant', message: notice, messageKind: 'warning', buttons: [{ label: 'Close', local: true, onClick: panel.remove }] });
  };

  const startCheckout = async (product) => {
    const price = metal.formatRupees(product.bestPrice || product.listedPrice);
    const go = confirm(
      `Start auto-checkout for ONE unit of:\n${product.title}  (about ${price})\n\n`
      + 'The extension will:\n'
      + '• add it to your bag\n'
      + '• move every OTHER item in your bag to your Wishlist\n'
      + '• apply the best coupon and place the order to your saved address\n'
      + '• press Pay now (UPI → Scan & Pay), which opens PhonePe\n'
      + '• on PhonePe, fill your saved card (if the vault is unlocked) and press Proceed for you —\n'
      + '   only if its CVV is saved and the amount matches your bag total\n\n'
      + 'You always enter the OTP yourself, and you can press Abort at any time.',
    );
    if (!go) return;
    await flow.start(product);
    MGA.myntra.runCurrentStep();
  };

  // ---- Step: ADD_TO_BAG -------------------------------------------------------

  /**
   * The page's own "Add to bag" button. The mobile site also puts one on every
   * similar-product card further down; those must never be clicked.
   */
  const findAddToBagButton = () =>
    dom.findAllByText(S.addToBagTexts).find((element) => !element.closest(S.similarProductButton)) || null;

  /**
   * True when the product is in the bag already. The mobile site keeps showing
   * "Add to Bag" for it, and pressing that again makes the quantity 2.
   */
  const isInBag = async (productId) => {
    if (dom.findByText(S.addedToBagTexts)) return true;
    const items = await myntraApi.bagItems().catch(() => []);
    return items.some((item) => item.productId === productId);
  };

  /** Throws unless this run is going and this page shows the run's own product. */
  const ensureRunsProduct = async (runId, productId) => {
    await flow.ensureRunning(runId);
    if (productIdFromUrl(location.pathname) !== productId) throw new Error('This page changed to another product — nothing was added.');
  };

  /** Adds the run's product to the bag. Only called on that product's page (see myntra-main.js). */
  const addToBag = async (state) => {
    const runId = state.startedAt;
    const productId = state.product.productId;
    const guard = () => ensureRunsProduct(runId, productId);

    // Some products need a size picked first; coins usually have a single one.
    const sizeButtons = dom.queryAll(S.sizeButtons);
    if (sizeButtons.length && !dom.query(S.selectedSizeButton)) await dom.click(sizeButtons[0], guard);

    if (!(await isInBag(productId))) {
      const addButton = await dom.waitFor(findAddToBagButton, { what: 'the "Add to bag" button' });
      await dom.click(addButton, guard);
      await dom.waitFor(() => dom.findByText(S.addedToBagTexts), { what: 'confirmation that the item was added' });
    }

    await flow.update({ step: MGA.STEPS.CLEAN_CART, message: 'Added to bag. Opening the bag…' }, { runId });
    location.href = MGA.URLS.CART;
  };

  return { analyse, showAnalysis, showNotice, addToBag, productIdFromUrl };
})();
