/**
 * constants.js — names shared by every part of the extension.
 *
 * Every script (content scripts, service worker, popup) loads this file first.
 * Everything hangs off one global object, `MGA` (Myntra Gold Assistant), so the
 * files can share code without a build step.
 */
self.MGA = self.MGA || {};

/** The automation is a simple state machine. These are its steps, in order. */
MGA.STEPS = {
  ADD_TO_BAG: 'ADD_TO_BAG',       // product page: add the product to the bag
  CLEAN_CART: 'CLEAN_CART',       // cart: move every other product to the wishlist
  APPLY_COUPON: 'APPLY_COUPON',   // cart: open the coupon window and apply
  PLACE_ORDER: 'PLACE_ORDER',     // cart: click "Place order"
  ADDRESS: 'ADDRESS',             // address page: click "Continue"
  PAYMENT: 'PAYMENT',             // payment page: UPI -> Scan & Pay -> Pay now
  GATEWAY: 'GATEWAY',             // PhonePe gateway: open the card form, fill it, Proceed
};

MGA.STATUS = {
  IDLE: 'idle',         // nothing is running
  RUNNING: 'running',   // automation in progress
  ABORTED: 'aborted',   // stopped by the user or by an error
  DONE: 'done',         // handed over to the bank OTP page
};

/** Messages sent to the service worker with chrome.runtime.sendMessage. */
MGA.MSG = {
  VAULT_STATUS: 'VAULT_STATUS',
  VAULT_CREATE: 'VAULT_CREATE',
  VAULT_UNLOCK: 'VAULT_UNLOCK',
  VAULT_LOCK: 'VAULT_LOCK',
  CARD_LIST: 'CARD_LIST',
  CARD_ADD: 'CARD_ADD',
  CARD_DELETE: 'CARD_DELETE',
  CARD_SET_DEFAULT: 'CARD_SET_DEFAULT',
  CARD_GET_FOR_FILL: 'CARD_GET_FOR_FILL',
  VAULT_RESET: 'VAULT_RESET',     // "Forgot passphrase": erase the vault and every saved card
  GATEWAY_HANDOFF: 'GATEWAY_HANDOFF', // Myntra's payment page hands the run over to PhonePe (once per run)
  GATEWAY_CLAIM: 'GATEWAY_CLAIM',     // PhonePe page asks to use the one-time automatic arm (one winner)
};

MGA.STORAGE_KEYS = {
  FLOW: 'flow',                   // chrome.storage.local  — automation state (no secrets)
  FLOW_STOP: 'flowStop',          // chrome.storage.local  — { startedAt, reason } of the stopped run; never overwritten by a step
  VAULT: 'vault',                 // chrome.storage.local  — encrypted cards
  VAULT_KEY: 'vaultKey',          // chrome.storage.session — decryption key, memory only
};

MGA.URLS = { CART: 'https://www.myntra.com/checkout/cart' };

/** A run older than this is ignored, so a stale run can never resume by surprise. */
MGA.FLOW_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * The PhonePe page must open within this time after "Pay now" was pressed for the
 * card to be filled and Proceed pressed automatically. One use only: a reload, a
 * second PhonePe page or another shop's checkout never gets the automatic path.
 */
MGA.GATEWAY_ARM_MS = 2 * 60 * 1000;

/**
 * Myntra adds small fees (e.g. a ₹23 platform fee) on top of the item price.
 * A bag total above the price the user agreed to at Start plus this allowance asks
 * before continuing: 2% of that price, at least ₹30 and at most ₹100.
 */
MGA.bagFeeAllowance = (agreedPrice) => Math.min(100, Math.max(30, Math.round(agreedPrice * 0.02)));

/** The card vault locks itself this many minutes after it was unlocked. */
MGA.VAULT_AUTO_LOCK_MINUTES = 30;

/** Only PhonePe payment pages (https, top frame, this host suffix and path) may receive decrypted card details. */
MGA.GATEWAY_HOST_SUFFIX = '.phonepe.com';
MGA.GATEWAY_PATH_PREFIX = '/transact/';
