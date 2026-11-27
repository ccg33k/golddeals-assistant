import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers/load.mjs';

const { MGA } = load(['src/shared/constants.js', 'src/shared/selectors.js', 'src/shared/dom.js', 'src/shared/metal.js']);
const { parseWeightGrams, parsePurity, computeRates, formatRupees, summaryRows } = MGA.metal;

test('weight is read in grams from common Myntra titles', () => {
  assert.equal(parseWeightGrams('Kalyan Jewellers 24K Gold Ayodhya Coin -10gm'), 10);
  assert.equal(parseWeightGrams('Bangalore Refinery 24KT Gold Coin-0.5 g'), 0.5);
  assert.equal(parseWeightGrams('Joyalukkas 24KT(999) Gold Flower Gold Bar-2 Gm'), 2);
  assert.equal(parseWeightGrams('BHIMA Floral 24K 999 Purity Gold Bar 1 gram'), 1);
  assert.equal(parseWeightGrams('Silver Bar 1 kg'), 1000);
  assert.equal(parseWeightGrams('Gold Coin'), null);
  // "999 gold" must not be read as 999 g
  assert.equal(parseWeightGrams('24K Pure 999 gold coins'), null);
});

test('purity is reported as hallmark fineness', () => {
  const cases = [
    ['Kalyan Jewellers 24K Gold Ayodhya Coin -10gm', '24K Pure 999 gold coins Gold Purity: 24 Kt', 0.999, '999 (24K)'],
    ['BHIMA Floral 24K 999 Purity Gold Bar 1 gram', '', 0.999, '999 (24K)'],
    ['BANGALORE REFINERY 24KT 999.9 Purity Gold Bar-1 g', '', 0.9999, '999.9 (24K)'],
    ['MMTC-PAMP 24KT (9999) 5 gm Gold Coin', '', 0.9999, '999.9 (24K)'],
    ['P N GADGIL JEWELLERS 1 gm Vedhani Gold Ring 24 kt (995)', '', 0.995, '995 (24K)'],
    ['Joyalukkas Flower 22KT(916) Gold Coin -1 gm', '', 0.916, '916 (22K)'],
    ['Joyalukkas Lord Krishna Gold Coin 1G', 'Gold Purity: 22 Kt', 0.916, '916 (22K)'],
    ['Brand 10g Silver Coin', 'Sterling 925 silver', 0.925, '925'],
  ];
  for (const [title, details, fraction, label] of cases) {
    const purity = parsePurity(title, details);
    assert.ok(Math.abs(purity.fraction - fraction) < 1e-9, `${title}: ${purity.fraction}`);
    assert.equal(purity.label, label, title);
  }
});

test('24K with no stated fineness is assumed 995 and says so', () => {
  const purity = parsePurity('Joyalukkas 24 KT Flower Gold Bar- 10g', 'Gold Purity: 24 Kt');
  assert.equal(purity.fraction, 0.995);
  assert.equal(purity.label, '995 assumed (24K)');
  assert.equal(purity.assumed, true);
});

test('a description fineness that contradicts the karat is ignored', () => {
  const purity = parsePurity('Tanishq 22 Karat 2g Gold Coin', 'Pure 999 gold');
  assert.equal(purity.label, '916 (22K)');
});

test('no purity information gives null', () => {
  assert.equal(parsePurity('Brand 10g Coin', 'no purity here'), null);
});

test('rates per gram and per pure gram', () => {
  const rates = computeRates(131997, 10, 0.999);
  assert.equal(rates.ratePerGram, 13199.7);
  assert.ok(Math.abs(rates.ratePerPureGram - 13212.912912912913) < 1e-6);
  assert.equal(computeRates(1000, 1, null).ratePerPureGram, null);
});

test('rupees are formatted the Indian way', () => {
  assert.equal(formatRupees(131997), '₹1,31,997.00');
  assert.equal(formatRupees(null), '—');
});

test('summary rows prefer the payable amount, then the coupon price, then the selling price', () => {
  const product = { title: 'Coin', weightGrams: 10, purityFraction: 0.999, purityLabel: '999 (24K)', listedPrice: 131997, bestPrice: 131597, couponCode: 'MYNTRA400' };
  const rows = Object.fromEntries(summaryRows({ product }));
  assert.equal(rows['Selling price'], '₹1,31,997.00');
  assert.equal(rows['Best price (MYNTRA400)'], '₹1,31,597.00');
  assert.equal(rows['Rate per gram'], '₹13,159.70');

  const paying = Object.fromEntries(summaryRows({ product, order: { amount: 132020 } }));
  assert.equal(paying['Amount payable'], '₹1,32,020.00');
  assert.equal(paying['Rate per gram'], '₹13,202.00');
  assert.equal(summaryRows({}).length, 0);
});

test('rupee amounts are parsed from page text', () => {
  assert.equal(MGA.dom.parseRupees('Total Amount ₹1,32,020'), 132020);
  assert.equal(MGA.dom.parseRupees('Best Price: Rs. 687'), 687);
  assert.equal(MGA.dom.parseRupees('no price'), null);
});
