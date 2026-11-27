/**
 * popup.js — the window that opens from the extension's toolbar button.
 *
 * It says what to do next, shows the auto-checkout status and manages the card
 * vault. All vault work is done by the service worker; this file only collects
 * input and shows results.
 */
const { MSG, STATUS } = MGA;
const byId = (id) => document.getElementById(id);

/** Send a request to the service worker. Throws its error message on failure. */
const ask = async (type, payload = {}) => {
  const reply = await chrome.runtime.sendMessage({ type, ...payload });
  if (!reply.ok) throw new Error(reply.error);
  return reply;
};

const showError = (message) => { byId('error').textContent = message || ''; };

/** Run an action, show any error, then redraw the popup. */
const run = async (action) => {
  showError('');
  try {
    await action();
  } catch (error) {
    showError(error.message);
  }
  await refresh();
};

/**
 * Two-step confirmation without a dialog (a dialog can close the popup):
 * the first click asks, a second click within 5 seconds acts.
 */
const confirmByClickingTwice = (button, question, action) => {
  const original = button.textContent;
  let armedUntil = 0;
  button.addEventListener('click', () => {
    if (Date.now() < armedUntil) {
      armedUntil = 0;
      button.textContent = original;
      action();
      return;
    }
    armedUntil = Date.now() + 5000;
    button.textContent = question;
    setTimeout(() => {
      if (armedUntil && Date.now() >= armedUntil) { armedUntil = 0; button.textContent = original; }
    }, 5100);
  });
};

// ---- validation ------------------------------------------------------------

/** Luhn checksum — catches most mistyped card numbers. */
const passesLuhn = (number) => {
  let sum = 0;
  [...number].reverse().forEach((character, index) => {
    let digit = Number(character);
    if (index % 2 === 1) { digit *= 2; if (digit > 9) digit -= 9; }
    sum += digit;
  });
  return sum % 10 === 0;
};

const readCardForm = () => {
  const card = {
    label: byId('card-label').value.trim(),
    number: byId('card-number').value.replace(/\D/g, ''),
    name: byId('card-name').value.trim(),
    expiry: byId('card-expiry').value.trim(),
    cvv: byId('card-cvv').value.trim(),
  };
  if (card.number.length < 13 || card.number.length > 19 || !passesLuhn(card.number)) throw new Error('That card number is not valid. Please check it.');
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry)) throw new Error('Expiry must look like MM/YY, for example 08/29.');
  if (card.cvv && !/^\d{3,4}$/.test(card.cvv)) throw new Error('CVV must be 3 or 4 digits.');
  return card;
};

// ---- drawing ---------------------------------------------------------------

const MARKET_HINT = 'open a gold or silver coin or bar on myntra.com — a box with the rates appears at the bottom-right.';

const drawNextStep = ({ exists, unlocked }, cardCount) => {
  let text;
  if (!exists) text = `First, create a master passphrase below to protect the cards you save. Only want the price check? Skip this and ${MARKET_HINT}`;
  else if (!unlocked) text = `Unlock the vault before an auto-checkout, so your card can be filled in. Price check: ${MARKET_HINT}`;
  else if (!cardCount) text = `Optional: save a card below so it can be filled in on PhonePe's payment page. Then ${MARKET_HINT}`;
  else text = `Ready. Now ${MARKET_HINT}`;
  byId('next-step').textContent = text;
};

const drawFlow = (state) => {
  const running = MGA.flow.isRunning(state);
  let text = 'Nothing running.';
  if (running) text = `Running — ${state.message || state.step}`;
  else if (MGA.flow.isExpired(state)) text = 'The last run expired (it started over 15 minutes ago). Nothing is running.';
  else if (state.status === STATUS.DONE) text = `Finished — ${state.message}`;
  else if (state.status === STATUS.ABORTED) text = `Stopped — ${state.message}`;
  byId('flow-status').textContent = text;
  byId('abort-button').hidden = !running;
};

const drawCards = ({ cards, defaultCardId }) => {
  const list = byId('card-list');
  list.replaceChildren();
  byId('cards-section').hidden = !cards.length;

  for (const card of cards) {
    const row = document.createElement('div');
    row.className = 'card';

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'default-card';
    radio.id = `card-${card.id}`;
    radio.checked = card.id === defaultCardId;
    radio.addEventListener('change', () => run(() => ask(MSG.CARD_SET_DEFAULT, { cardId: card.id })));

    const label = document.createElement('label');
    label.htmlFor = radio.id;
    label.textContent = `${card.label} •••• ${card.last4}${card.hasCvv ? '' : ' (no CVV saved)'}`;

    const deleteButton = document.createElement('button');
    deleteButton.className = 'plain';
    deleteButton.textContent = 'Delete';
    confirmByClickingTwice(deleteButton, 'Sure? Click again', () => run(() => ask(MSG.CARD_DELETE, { cardId: card.id })));

    row.append(radio, label, deleteButton);
    list.appendChild(row);
  }
};

const drawVault = ({ exists, unlocked }) => {
  byId('vault-badge').textContent = !exists ? '— not set up' : unlocked ? '— unlocked' : '— locked';
  byId('create-form').hidden = exists;
  byId('unlock-form').hidden = !exists || unlocked;
  byId('unlocked-actions').hidden = !unlocked;
  byId('add-card-section').hidden = !unlocked;
};

const refresh = async () => {
  drawFlow(await MGA.flow.read());
  const vault = await ask(MSG.VAULT_STATUS);
  const cards = await ask(MSG.CARD_LIST);
  drawVault(vault);
  drawCards(cards);
  drawNextStep(vault, cards.cards.length);
};

// ---- wiring ----------------------------------------------------------------

byId('abort-button').addEventListener('click', () => run(() => MGA.flow.abort('Stopped by you.')));
byId('lock-button').addEventListener('click', () => run(() => ask(MSG.VAULT_LOCK)));

byId('create-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const passphrase = byId('create-passphrase').value;
    if (passphrase !== byId('create-passphrase-repeat').value) throw new Error('The two passphrases are different. Please type them again.');
    await ask(MSG.VAULT_CREATE, { passphrase });
    event.target.reset();
  });
});

byId('unlock-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    await ask(MSG.VAULT_UNLOCK, { passphrase: byId('unlock-passphrase').value });
    byId('unlock-passphrase').value = '';
  });
});

confirmByClickingTwice(
  byId('reset-button'),
  'Click again to delete the vault and ALL saved cards (cannot be undone)',
  () => run(() => ask(MSG.VAULT_RESET)),
);

byId('add-card-form').addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    await ask(MSG.CARD_ADD, { card: readCardForm() });
    event.target.reset();
  });
});

MGA.flow.onChange(drawFlow);
refresh();
