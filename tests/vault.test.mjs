import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers/load.mjs';

const newVault = () => {
  const sandbox = load(['src/shared/constants.js', 'src/background/vault.js']);
  return { vault: sandbox.MGA.vault, chrome: sandbox.chrome };
};

const CARD = { label: 'Test card', number: '4111111111111111', name: 'A Tester', expiry: '12/30', cvv: '' };

test('a new vault starts unlocked and stores no plaintext card data', async () => {
  const { vault, chrome } = newVault();
  // Spread copies the sandbox's object into this realm, so deepEqual compares values only.
  assert.deepEqual({ ...(await vault.status()) }, { exists: false, unlocked: false });
  await vault.create('correct horse battery');
  assert.deepEqual({ ...(await vault.status()) }, { exists: true, unlocked: true });

  await vault.addCard({ ...CARD, cvv: '123' });
  const stored = JSON.stringify(chrome.storage.local.data);
  assert.ok(!stored.includes('4111111111111111'), 'card number must not be stored in plain text');
  assert.ok(!stored.includes('A Tester'), 'name must not be stored in plain text');
  assert.ok(!stored.includes('"123"'), 'CVV must not be stored in plain text');
  assert.ok(!stored.includes('correct horse battery'), 'passphrase must never be stored');
});

test('short passphrases are refused', async () => {
  const { vault } = newVault();
  await assert.rejects(vault.create('short'), /at least 8/);
});

test('lock, wrong passphrase, unlock', async () => {
  const { vault } = newVault();
  await vault.create('correct horse battery');
  await vault.addCard(CARD);
  await vault.lock();
  assert.equal((await vault.status()).unlocked, false);
  await assert.rejects(vault.getCardSecret(), /locked/);
  await assert.rejects(vault.unlock('wrong passphrase'), /Wrong passphrase/);
  await vault.unlock('correct horse battery');
  const card = await vault.getCardSecret();
  assert.equal(card.number, CARD.number);
  assert.equal(card.expiry, '12/30');
});

test('the card list shows only label and last four digits', async () => {
  const { vault } = newVault();
  await vault.create('correct horse battery');
  await vault.addCard(CARD);
  const { cards, defaultCardId } = await vault.listCards();
  assert.equal(cards.length, 1);
  assert.deepEqual(Object.keys(cards[0]).sort(), ['hasCvv', 'id', 'label', 'last4']);
  assert.equal(cards[0].last4, '1111');
  assert.equal(defaultCardId, cards[0].id, 'the first card becomes the default');
});

test('adding a card needs the vault unlocked', async () => {
  const { vault } = newVault();
  await vault.create('correct horse battery');
  await vault.lock();
  await assert.rejects(vault.addCard(CARD), /locked/);
});

test('deleting the default card moves the default to the next card', async () => {
  const { vault } = newVault();
  await vault.create('correct horse battery');
  await vault.addCard(CARD);
  await vault.addCard({ ...CARD, label: 'Second', number: '5555555555554444' });
  const before = await vault.listCards();
  await vault.deleteCard(before.defaultCardId);
  const after = await vault.listCards();
  assert.equal(after.cards.length, 1);
  assert.equal(after.defaultCardId, after.cards[0].id);
  assert.equal(after.cards[0].label, 'Second');
});
