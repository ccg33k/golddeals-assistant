/**
 * service-worker.js — the extension's background script.
 *
 * It owns the card vault. Pages ask it for things with messages, and it checks
 * WHO is asking before answering:
 *
 *   extension pages (popup)          -> may create/unlock/reset the vault and manage cards
 *   PhonePe payment page (top frame) -> may list cards, fetch one decrypted card, and claim
 *                                       the one-time automatic payment step
 *   anything else (incl. Myntra)     -> gets nothing sensitive
 */
importScripts('/src/shared/constants.js', '/src/shared/flow-state.js', '/src/background/vault.js');

const { MSG } = MGA;
const AUTO_LOCK_ALARM = 'vault-auto-lock';

// ---- the hand-off to PhonePe, one step at a time ----------------------------

/**
 * The hand-off ("Pay now" arms the PhonePe page) and the claim (a PhonePe page uses
 * that arm) run here one at a time, on one queue. So two Myntra tabs cannot both
 * hand the payment over, and two PhonePe pages cannot both get the automatic
 * fill-and-Proceed: exactly one wins each time.
 */
let gatewayQueue = Promise.resolve();
const serially = (task) => {
  const result = gatewayQueue.then(task);
  gatewayQueue = result.catch(() => {});
  return result;
};

/** Myntra's payment page hands the run over: once per run, only from the address/payment step. */
const handOff = ({ runId, armed, message }) => serially(async () => {
  await MGA.flow.update(
    { step: MGA.STEPS.GATEWAY, gatewayAt: Date.now(), gatewayArmed: armed === true, ...(message ? { message } : {}) },
    {
      runId,
      onlyIf: (state) => state.step === MGA.STEPS.ADDRESS || state.step === MGA.STEPS.PAYMENT,
      refusal: 'The payment was already handed over in another tab — stopped for safety.',
    },
  );
});

/** A PhonePe page asks to use the arm of run `runId`. True for exactly one page. */
const claimGateway = (runId) => serially(async () => {
  const [state, stop] = await Promise.all([MGA.flow.read(), MGA.flow.readStop()]);
  if (!runId || state.startedAt !== runId || !MGA.flow.isArmedForGateway(state, stop)) return false;
  await MGA.flow.update({ gatewayArmed: false }, { runId }); // throws if the run was stopped meanwhile
  return true;
}).catch(() => false);

// ---- who is asking? --------------------------------------------------------

const isExtensionPage = (sender) =>
  sender.id === chrome.runtime.id && !!sender.url && sender.url.startsWith(chrome.runtime.getURL(''));

/** The top frame of an https www.myntra.com page in a browser tab. */
const isMyntraPage = (sender) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0 || !sender.url) return false;
  try {
    const url = new URL(sender.url);
    return url.protocol === 'https:' && url.hostname === 'www.myntra.com';
  } catch {
    return false;
  }
};

/** The top frame of an https PhonePe payment page (…phonepe.com/transact/…), in a browser tab. */
const isGatewayPage = (sender) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0 || !sender.url) return false;
  let url;
  try {
    url = new URL(sender.url);
  } catch {
    return false;
  }
  return url.protocol === 'https:'
    && url.hostname.endsWith(MGA.GATEWAY_HOST_SUFFIX)
    && url.pathname.startsWith(MGA.GATEWAY_PATH_PREFIX);
};

const requireSender = (allowed, what) => {
  if (!allowed) throw new Error(`Not allowed: ${what}`);
};

// ---- message handling ------------------------------------------------------

const handleMessage = async (message, sender) => {
  const fromPopup = isExtensionPage(sender);
  const fromGateway = isGatewayPage(sender);

  switch (message.type) {
    case MSG.VAULT_STATUS:
      requireSender(fromPopup, 'vault status');
      return MGA.vault.status();

    case MSG.VAULT_CREATE:
    case MSG.VAULT_UNLOCK:
      requireSender(fromPopup, 'unlocking the vault');
      await (message.type === MSG.VAULT_CREATE ? MGA.vault.create(message.passphrase) : MGA.vault.unlock(message.passphrase));
      chrome.alarms.create(AUTO_LOCK_ALARM, { delayInMinutes: MGA.VAULT_AUTO_LOCK_MINUTES });
      return {};

    case MSG.VAULT_LOCK:
      requireSender(fromPopup, 'locking the vault');
      await MGA.vault.lock();
      return {};

    case MSG.VAULT_RESET:
      requireSender(fromPopup, 'erasing the vault');
      await MGA.vault.reset();
      await chrome.alarms.clear(AUTO_LOCK_ALARM);
      return {};

    case MSG.CARD_LIST:
      requireSender(fromPopup || fromGateway, 'listing cards');
      return MGA.vault.listCards();

    case MSG.CARD_ADD:
      requireSender(fromPopup, 'adding a card');
      await MGA.vault.addCard(message.card);
      return {};

    case MSG.CARD_DELETE:
      requireSender(fromPopup, 'deleting a card');
      await MGA.vault.deleteCard(message.cardId);
      return {};

    case MSG.CARD_SET_DEFAULT:
      requireSender(fromPopup, 'changing the default card');
      await MGA.vault.setDefaultCard(message.cardId);
      return {};

    case MSG.GATEWAY_HANDOFF:
      requireSender(isMyntraPage(sender), 'handing the payment over');
      await handOff(message);
      return {};

    case MSG.GATEWAY_CLAIM:
      requireSender(fromGateway, 'claiming the automatic payment step');
      return { claimed: await claimGateway(message.runId) };

    case MSG.CARD_GET_FOR_FILL:
      // The only message that returns card secrets — gateway page only.
      requireSender(fromGateway, 'reading card details');
      return { card: await MGA.vault.getCardSecret(message.cardId) };

    default:
      throw new Error(`Unknown message: ${message.type}`);
  }
};

// Every reply has the shape { ok: true, …result } or { ok: false, error }.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true; // keep the channel open for the async reply
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === AUTO_LOCK_ALARM) MGA.vault.lock();
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  // First install: open the "How to use" page.
  if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('src/help/help.html') });
  // Reloaded or updated: pages still open run the old copy and can no longer stop a run,
  // so stop any run in progress — a refreshed page must never resume it.
  if (reason === 'update' || reason === 'chrome_update') {
    const state = await MGA.flow.read();
    if (MGA.flow.isRunning(state)) await MGA.flow.abort('The extension was reloaded or updated during the run. Nothing more was done.');
  }
});
