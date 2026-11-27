import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers/load.mjs';

const PRODUCT_FILES = [
  'src/shared/constants.js', 'src/shared/selectors.js', 'src/shared/dom.js', 'src/shared/metal.js',
  'src/shared/flow-state.js', 'src/shared/panel.js', 'src/shared/myntra-api.js', 'src/content/myntra-product.js',
];

/** A product page sandbox whose fetch answers like Myntra's API (shapes captured from the live site). */
const productPage = ({ style, offers, pathname = '/31416924', fetchFails = false }) => {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (fetchFails) throw new TypeError('Failed to fetch');
    if (url === '/gateway/v2/product/31416924') return { ok: true, json: async () => ({ style }) };
    if (url === '/gateway/v2/product/31416924/offers/30316') {
      return offers === 'error' ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, json: async () => offers };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const sandbox = load(PRODUCT_FILES, { fetch, location: { pathname } });
  return { MGA: sandbox.MGA, calls };
};

const kalyanCoin = () => ({
  name: 'Kalyan Jewellers 24K Gold Ayodhya Coin -10gm',
  articleAttributes: { 'Base Metal': 'Gold', 'Gold Purity': '24 Kt', 'Weight Range': '6 - 10 gm' },
  descriptors: [{ title: 'description', description: '<p>24K Pure 999 gold coins<br>Weight: 10g</p>' }],
  sizes: [{ available: true, label: 'Onesize', sizeSellerData: [{ discountedPrice: 131997, mrp: 145197, sellerPartnerId: 30316 }] }],
});

test('product ids are read from long and short Myntra URLs', () => {
  const { MGA } = productPage({ style: kalyanCoin(), offers: {} });
  const id = MGA.productPage.productIdFromUrl;
  assert.equal(id('/31416924'), '31416924');
  assert.equal(id('/31416924/'), '31416924');
  assert.equal(id('/gold-coin/kalyan-jewellers/kalyan-jewellers-24k-gold-ayodhya-coin--10gm/31416924/buy'), '31416924');
  assert.equal(id('/Gold-Coin/Kalyan+Jewellers/x/31416924/buy?mini=true&skuId=101307145'), '31416924');
  for (const notProduct of ['/checkout/cart', '/gold-coin', '/2023-collection', '/', '/men-tshirts?p=2']) {
    assert.equal(id(notProduct), null, notProduct);
  }
});

test('analysis uses the best coupon price from the offers API', async () => {
  const { MGA, calls } = productPage({ style: kalyanCoin(), offers: { bestPrice: { couponCode: 'MYNTRA400', price: { mrp: 145197, discounted: 131597 } } } });
  const { product } = await MGA.productPage.analyse();
  assert.equal(product.productId, '31416924');
  assert.equal(product.listedPrice, 131997);
  assert.equal(product.bestPrice, 131597);
  assert.equal(product.couponCode, 'MYNTRA400');
  assert.equal(product.weightGrams, 10);
  assert.equal(product.purityLabel, '999 (24K)');
  assert.deepEqual(calls, ['/gateway/v2/product/31416924', '/gateway/v2/product/31416924/offers/30316']);
});

test('no coupon for this shopper means the selling price is used', async () => {
  const { MGA } = productPage({ style: kalyanCoin(), offers: {} });
  const { product } = await MGA.productPage.analyse();
  assert.equal(product.bestPrice, null);
  assert.equal(product.couponCode, null);
  assert.equal(product.offersChecked, true);
});

test('a "best price" above the selling price is ignored', async () => {
  const { MGA } = productPage({ style: kalyanCoin(), offers: { bestPrice: { couponCode: 'ODD', price: { discounted: 999999 } } } });
  const { product } = await MGA.productPage.analyse();
  assert.equal(product.bestPrice, null);
});

test('offers API failure still gives an analysis on the selling price', async () => {
  const { MGA } = productPage({ style: kalyanCoin(), offers: 'error' });
  const { product } = await MGA.productPage.analyse();
  assert.equal(product.listedPrice, 131997);
  assert.equal(product.offersChecked, false);
});

test('weight comes from the description, never from the "Weight Range" filter', async () => {
  const style = kalyanCoin();
  style.name = 'Kalyan Jewellers 24K Gold Ayodhya Coin';
  const { MGA } = productPage({ style, offers: {} });
  assert.equal((await MGA.productPage.analyse()).product.weightGrams, 10);
});

test('API down and no desktop page markup gives no analysis (no panel)', async () => {
  const { MGA } = productPage({ style: kalyanCoin(), offers: {}, fetchFails: true });
  assert.equal(await MGA.productPage.analyse(), null);
});

test('non-bullion products get no box at all', async () => {
  const style = kalyanCoin();
  style.name = 'Puma Logo Polo';
  style.descriptors = [];
  style.articleAttributes = {};
  const { MGA } = productPage({ style, offers: {} });
  assert.equal(await MGA.productPage.analyse(), null);
});

test('plated or "-toned" jewellery is not bullion, even with a weight in grams', async () => {
  for (const name of ['Rubans 24K Gold-Plated Necklace 10g', 'Silver-Toned Bracelet 15 g', 'Imitation Gold Coin 10 g']) {
    const style = kalyanCoin();
    style.name = name;
    style.descriptors = [];
    style.articleAttributes = {};
    const { MGA } = productPage({ style, offers: {} });
    assert.equal(await MGA.productPage.analyse(), null, name);
  }
});

test('a gold item named without coin/bar still counts when its purity is stated', async () => {
  const style = kalyanCoin();
  style.name = 'Mia by Tanishq 1 gm 24 Karat Gold Shree Ganesha';
  const { MGA } = productPage({ style, offers: {} });
  const { product } = await MGA.productPage.analyse();
  assert.equal(product.metal, 'Gold');
  assert.equal(product.purityLabel, '999 (24K)');
});

test('the metal can come from the "Base Metal" attribute', async () => {
  const style = kalyanCoin();
  style.name = 'Kalyan Jewellers 24K Ayodhya Coin -10gm';
  const { MGA } = productPage({ style, offers: {} });
  assert.equal((await MGA.productPage.analyse()).product.metal, 'Gold');
});

test('a coin whose weight cannot be read gets a short notice instead of silence', async () => {
  const style = kalyanCoin();
  style.name = 'Kalyan Jewellers 24K Gold Ayodhya Coin';
  style.descriptors = [];
  const { MGA } = productPage({ style, offers: {} });
  const result = await MGA.productPage.analyse();
  assert.match(result.notice, /weight/);
  assert.equal(result.product, undefined);
});
