/**
 * myntra-api.js — reads Myntra's own JSON endpoints.
 *
 * The desktop and the mobile site both load their data from these, so they
 * work the same on both. Requests go to www.myntra.com from a myntra.com page,
 * with the shopper's own cookies — exactly what the page itself does.
 * Read-only: nothing here changes the bag or the account.
 */
self.MGA = self.MGA || {};

MGA.myntraApi = (() => {
  const API = MGA.SELECTORS.api;

  const getJson = async (url) => {
    // Give up after 10 seconds, so a stalled request cannot leave the box waiting forever.
    const response = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Myntra answered ${response.status} for ${url}`);
    return response.json();
  };

  /** The product ("style"): name, sizes with seller prices, descriptors, attributes. */
  const product = async (productId) => (await getJson(API.product(productId))).style;

  /** The best coupon offer for this shopper, or null: { couponCode, price: { discounted } }. */
  const bestOffer = async (productId, sellerPartnerId) => (await getJson(API.offers(productId, sellerPartnerId))).bestPrice || null;

  /** Every product in the bag: [{ productId: '31416924', quantity: 1 }]. */
  const bagItems = async () =>
    ((await getJson(API.bag)).products || []).map((item) => ({ productId: String(item.id), quantity: item.quantity }));

  return { product, bestOffer, bagItems };
})();
