/**
 * vault.js — encrypted storage for saved cards. Runs only in the service worker.
 *
 * How the cards are protected
 * ---------------------------
 * - The user picks a master passphrase. It is never stored.
 * - PBKDF2 (SHA-256, 600,000 rounds, random salt) turns it into an AES-256 key.
 * - Each card's secrets (number, name, expiry, CVV) are encrypted with AES-GCM
 *   and saved in chrome.storage.local. Without the passphrase they are unreadable.
 * - After unlocking, the key is kept in chrome.storage.session: memory only,
 *   wiped when Chrome closes, and not readable by content scripts or web pages.
 * - A label and the last four digits are kept unencrypted so the card list can
 *   be shown, and the default changed, while the vault is locked.
 *
 * Saved shape (chrome.storage.local, key "vault"):
 *   {
 *     salt:  base64,
 *     check: { iv, data },                 // encrypted known text, to verify the passphrase
 *     defaultCardId: string | null,
 *     cards: [{ id, label, last4, hasCvv, secret: { iv, data } }]
 *   }
 */
self.MGA = self.MGA || {};

MGA.vault = (() => {
  const { VAULT, VAULT_KEY } = MGA.STORAGE_KEYS;
  const PBKDF2_ROUNDS = 600000;
  const CHECK_TEXT = 'mga-vault-check';

  // ---- small helpers -------------------------------------------------------

  const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const randomBytes = (count) => crypto.getRandomValues(new Uint8Array(count));

  const loadVault = async () => (await chrome.storage.local.get(VAULT))[VAULT] || null;
  const saveVault = (vault) => chrome.storage.local.set({ [VAULT]: vault });

  // ---- cryptography --------------------------------------------------------

  const deriveKey = async (passphrase, salt) => {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ROUNDS },
      material,
      { name: 'AES-GCM', length: 256 },
      true, // exportable, so it can be parked in session storage
      ['encrypt', 'decrypt'],
    );
  };

  const encrypt = async (key, text) => {
    const iv = randomBytes(12); // a fresh IV for every encryption
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
    return { iv: toBase64(iv), data: toBase64(data) };
  };

  /** Throws if the key is wrong or the data was tampered with. */
  const decrypt = async (key, box) => {
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(box.iv) }, key, fromBase64(box.data));
    return new TextDecoder().decode(data);
  };

  // ---- the unlocked key (memory only) --------------------------------------

  const rememberKey = async (key) => {
    const raw = await crypto.subtle.exportKey('raw', key);
    await chrome.storage.session.set({ [VAULT_KEY]: toBase64(raw) });
  };

  const currentKey = async () => {
    const saved = (await chrome.storage.session.get(VAULT_KEY))[VAULT_KEY];
    if (!saved) return null;
    return crypto.subtle.importKey('raw', fromBase64(saved), 'AES-GCM', true, ['encrypt', 'decrypt']);
  };

  const requireKey = async () => {
    const key = await currentKey();
    if (!key) throw new Error('The card vault is locked. Unlock it from the extension icon.');
    return key;
  };

  // ---- public API ----------------------------------------------------------

  const status = async () => ({ exists: !!(await loadVault()), unlocked: !!(await currentKey()) });

  const create = async (passphrase) => {
    if (await loadVault()) throw new Error('A vault already exists.');
    if (!passphrase || passphrase.length < 8) throw new Error('Use a passphrase of at least 8 characters.');
    const salt = randomBytes(16);
    const key = await deriveKey(passphrase, salt);
    await saveVault({ salt: toBase64(salt), check: await encrypt(key, CHECK_TEXT), defaultCardId: null, cards: [] });
    await rememberKey(key);
  };

  const unlock = async (passphrase) => {
    const vault = await loadVault();
    if (!vault) throw new Error('No vault yet. Create one first.');
    const key = await deriveKey(passphrase, fromBase64(vault.salt));
    try {
      await decrypt(key, vault.check);
    } catch {
      throw new Error('Wrong passphrase.');
    }
    await rememberKey(key);
  };

  const lock = () => chrome.storage.session.remove(VAULT_KEY);

  /** "Forgot passphrase": erase the vault and every saved card. Cannot be undone. */
  const reset = async () => {
    await chrome.storage.local.remove(VAULT);
    await lock();
  };

  /** Card list without secrets — safe to show anywhere. */
  const listCards = async () => {
    const vault = await loadVault();
    if (!vault) return { cards: [], defaultCardId: null };
    return {
      cards: vault.cards.map(({ id, label, last4, hasCvv }) => ({ id, label, last4, hasCvv })),
      defaultCardId: vault.defaultCardId,
    };
  };

  /** card = { label, number, name, expiry: "MM/YY", cvv: "" | "123" } */
  const addCard = async (card) => {
    const key = await requireKey();
    const vault = await loadVault();
    const secret = { number: card.number, name: card.name, expiry: card.expiry, cvv: card.cvv || '' };
    const entry = {
      id: crypto.randomUUID(),
      label: card.label,
      last4: card.number.slice(-4),
      hasCvv: !!card.cvv,
      secret: await encrypt(key, JSON.stringify(secret)),
    };
    vault.cards.push(entry);
    if (!vault.defaultCardId) vault.defaultCardId = entry.id; // first card becomes the default
    await saveVault(vault);
  };

  const deleteCard = async (cardId) => {
    const vault = await loadVault();
    vault.cards = vault.cards.filter((card) => card.id !== cardId);
    if (vault.defaultCardId === cardId) vault.defaultCardId = vault.cards[0] ? vault.cards[0].id : null;
    await saveVault(vault);
  };

  const setDefaultCard = async (cardId) => {
    const vault = await loadVault();
    if (!vault.cards.some((card) => card.id === cardId)) throw new Error('Card not found.');
    vault.defaultCardId = cardId;
    await saveVault(vault);
  };

  /** Decrypted card for filling the payment form. `cardId` falls back to the default. */
  const getCardSecret = async (cardId) => {
    const vault = await loadVault();
    const entry = vault && vault.cards.find((card) => card.id === (cardId || vault.defaultCardId));
    if (!entry) throw new Error('No saved card selected, so nothing was filled.');
    const key = await requireKey();
    return JSON.parse(await decrypt(key, entry.secret));
  };

  return { status, create, unlock, lock, reset, listCards, addCard, deleteCard, setDefaultCard, getCardSecret };
})();
