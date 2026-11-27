/**
 * metal.js — reads weight and purity out of product text and works out rates.
 *
 * Two rates are shown:
 *   rate per gram        = price / weight
 *   rate per pure gram   = price / (weight x purity)     <- compares 22K with 24K fairly
 */
self.MGA = self.MGA || {};

MGA.metal = (() => {
  /** "… 5 gm Gold Coin" -> 5,  "0.5 g" -> 0.5,  "1 kg" -> 1000 */
  const parseWeightGrams = (text) => {
    const kilograms = text.match(/(\d+(?:\.\d+)?)\s*(?:kgs?|kilograms?)\b/i);
    if (kilograms) return Number(kilograms[1]) * 1000;
    const grams = text.match(/(\d+(?:\.\d+)?)\s*-?\s*(?:gms?|grams?|gm|g)\b/i);
    return grams ? Number(grams[1]) : null;
  };

  /** Fineness in parts per 1000: "999" -> { value: "999", fraction: 0.999 },  "9999" -> { value: "999.9", fraction: 0.9999 } */
  const finenessIn = (text) => {
    const match = text.match(/\b(999\.9|9999|999|995|958|925|916|750|585)\b/);
    if (!match) return null;
    const digits = match[1].replace('.', '');
    const fraction = Number(digits) / 10 ** digits.length;
    return { value: (fraction * 1000).toFixed(digits.length > 3 ? 1 : 0), fraction };
  };

  /** "22 Karat" -> { value: "22", fraction: 0.9167 } */
  const karatIn = (text) => {
    const match = text.match(/\b(24|22|18|14)\s*-?\s*(?:kt|k|karat|carat)\b/i);
    return match ? { value: match[1], fraction: Number(match[1]) / 24 } : null;
  };

  /**
   * Hallmark fineness for a karat, used when a listing states only the karat.
   * 24K is sold as either 995 or 999: the lower one is assumed, so a guess
   * never makes the rate per pure gram look better than it is.
   */
  const FINENESS_FOR_KARAT = { 24: '995', 22: '916', 18: '750', 14: '585' };

  /**
   * Purity in fineness terms (parts per 1000, as hallmarked): a fraction of 1
   * and a label. The title is read first; the description fills in what the
   * title leaves out.
   *   title "24KT (999) Coin"                         -> { fraction: 0.999, label: "999 (24K)" }
   *   title "24K Gold Coin", description "Pure 999"   -> { fraction: 0.999, label: "999 (24K)" }
   *   title "22 Karat Coin"                           -> { fraction: 0.916, label: "916 (22K)" }
   *   title "24 Karat Coin", no fineness anywhere     -> { fraction: 0.995, label: "995 assumed (24K)", assumed: true }
   * A fineness from the description is used only if it agrees with the karat,
   * so a stray number in the description cannot change a 22K coin into 999.
   */
  const parsePurity = (title, details = '') => {
    const karat = karatIn(title) || karatIn(details);
    let fineness = finenessIn(title);
    if (!fineness) {
      const fromDetails = finenessIn(details);
      const agrees = fromDetails && (!karat || Math.abs(fromDetails.fraction - karat.fraction) < 0.02);
      if (agrees) fineness = fromDetails;
    }
    if (!fineness && !karat) return null;

    const karatLabel = karat ? ` (${karat.value}K)` : '';
    if (fineness) return { fraction: fineness.fraction, label: `${fineness.value}${karatLabel}`, assumed: false };

    const standard = FINENESS_FOR_KARAT[karat.value];
    const assumed = karat.value === '24'; // 22K, 18K, 14K have one hallmark each; 24K has two
    return { fraction: Number(standard) / 1000, label: `${standard}${assumed ? ' assumed' : ''}${karatLabel}`, assumed };
  };

  const detectMetal = (text) => (/silver/i.test(text) ? 'Silver' : /platinum/i.test(text) ? 'Platinum' : /gold/i.test(text) ? 'Gold' : 'Metal');

  const computeRates = (amount, weightGrams, purityFraction) => ({
    ratePerGram: amount / weightGrams,
    ratePerPureGram: purityFraction ? amount / (weightGrams * purityFraction) : null,
  });

  const formatRupees = (amount) =>
    amount == null ? '—' : '₹' + amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /**
   * The rows shown in every summary box (product page, checkout progress, PhonePe gateway).
   * Rates use the final order amount when we have it, otherwise the best price
   * with coupon, otherwise the selling price.
   */
  const summaryRows = (state) => {
    const product = state && state.product;
    if (!product) return [];
    const payable = state.order && state.order.amount;
    const amount = payable || product.bestPrice || product.listedPrice;
    const rates = computeRates(amount, product.weightGrams, product.purityFraction);

    const priceRows = payable
      ? [['Amount payable', formatRupees(payable)]]
      : [
        ['Selling price', formatRupees(product.listedPrice)],
        ...(product.bestPrice ? [[`Best price${product.couponCode ? ` (${product.couponCode})` : ''}`, formatRupees(product.bestPrice)]] : []),
      ];

    return [
      ['Item', product.title],
      ['Weight', `${product.weightGrams} g`],
      ['Purity', product.purityLabel || 'not found'],
      ...priceRows,
      ['Rate per gram', formatRupees(rates.ratePerGram)],
      ['Rate per pure gram', formatRupees(rates.ratePerPureGram)],
    ];
  };

  return { parseWeightGrams, parsePurity, detectMetal, computeRates, formatRupees, summaryRows };
})();
