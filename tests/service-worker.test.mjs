import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers/load.mjs';

const EXT = 'test-extension-id';
const SENDERS = {
  popup: { id: EXT, url: `chrome-extension://${EXT}/src/popup/popup.html` },
  gateway: { id: EXT, tab: { id: 7 }, frameId: 0, url: 'https://mercury-t2.phonepe.com/transact/pgv3?token=x' },
  gatewayIframe: { id: EXT, tab: { id: 7 }, frameId: 3, url: 'https://mercury-t2.phonepe.com/transact/pgv3' },
  gatewayHttp: { id: EXT, tab: { id: 7 }, frameId: 0, url: 'http://mercury-t2.phonepe.com/transact/pgv3' },
  phonepeOtherPath: { id: EXT, tab: { id: 7 }, frameId: 0, url: 'https://www.phonepe.com/login' },
  malformedUrl: { id: EXT, tab: { id: 7 }, frameId: 0, url: 'not a url' },
  lookalikeSuffix: { id: EXT, tab: { id: 7 }, frameId: 0, url: 'https://evilphonepe.com/transact/pgv3' },
  lookalikePrefix: { id: EXT, tab: { id: 7 }, frameId: 0, url: 'https://phonepe.com.evil.example/transact/pgv3' },
  myntra: { id: EXT, tab: { id: 7 }, frameId: 0, url: 'https://www.myntra.com/31416924' },
  otherExtension: { id: 'someone-else', url: 'chrome-extension://someone-else/page.html' },
  noUrl: { id: EXT, tab: { id: 7 }, frameId: 0 },
};

const startWorker = () => {
  const sandbox = load(['src/background/service-worker.js']);
  const [listener] = sandbox.chrome._messageListeners;
  const send = (message, sender) => new Promise((resolve) => {
    const keepOpen = listener(message, sender, resolve);
    assert.equal(keepOpen, true, 'listener must keep the channel open for async replies');
  });
  return { sandbox, send };
};

const readyWorker = async () => {
  const worker = startWorker();
  assert.ok((await worker.send({ type: 'VAULT_CREATE', passphrase: 'correct horse battery' }, SENDERS.popup)).ok);
  const card = { label: 'Test', number: '4111111111111111', name: 'A Tester', expiry: '12/30', cvv: '' };
  assert.ok((await worker.send({ type: 'CARD_ADD', card }, SENDERS.popup)).ok);
  return worker;
};

test('only the PhonePe gateway page (https, top frame) can read a decrypted card', async () => {
  const { send } = await readyWorker();
  const allowed = await send({ type: 'CARD_GET_FOR_FILL' }, SENDERS.gateway);
  assert.equal(allowed.ok, true);
  assert.equal(allowed.card.number, '4111111111111111');

  for (const name of ['popup', 'gatewayIframe', 'gatewayHttp', 'phonepeOtherPath', 'malformedUrl', 'lookalikeSuffix', 'lookalikePrefix', 'myntra', 'otherExtension', 'noUrl']) {
    const reply = await send({ type: 'CARD_GET_FOR_FILL' }, SENDERS[name]);
    assert.equal(reply.ok, false, `${name} must not get card data`);
    assert.equal(reply.card, undefined);
    assert.match(reply.error, /^Not allowed/, `${name} must be refused by the sender check`);
  }
});

test('only the popup can create, unlock, lock or change the vault', async () => {
  const { send } = await readyWorker();
  for (const type of ['VAULT_STATUS', 'VAULT_CREATE', 'VAULT_LOCK', 'VAULT_UNLOCK', 'VAULT_RESET', 'CARD_ADD', 'CARD_DELETE', 'CARD_SET_DEFAULT']) {
    for (const name of ['gateway', 'myntra', 'otherExtension']) {
      const reply = await send({ type, passphrase: 'x', card: {}, cardId: 'x' }, SENDERS[name]);
      // The error text proves the sender check refused it, not a bad payload.
      assert.match(reply.error || '', /^Not allowed/, `${type} from ${name} must be refused by the sender check`);
    }
  }
  // Nothing changed: still one card, still unlocked.
  assert.equal((await send({ type: 'CARD_LIST' }, SENDERS.popup)).cards.length, 1);
  assert.equal((await send({ type: 'VAULT_STATUS' }, SENDERS.popup)).unlocked, true);
});

test('Myntra pages cannot even list cards', async () => {
  const { send } = await readyWorker();
  assert.match((await send({ type: 'CARD_LIST' }, SENDERS.myntra)).error, /^Not allowed/);
  assert.equal((await send({ type: 'CARD_LIST' }, SENDERS.gateway)).ok, true);
  assert.equal((await send({ type: 'CARD_LIST' }, SENDERS.popup)).ok, true);
});

test('unknown messages are refused', async () => {
  const { send } = startWorker();
  const reply = await send({ type: 'SOMETHING_ELSE' }, SENDERS.popup);
  assert.equal(reply.ok, false);
});

test('"Forgot passphrase" erases the vault and every card, and clears the auto-lock', async () => {
  const { sandbox, send } = await readyWorker();
  assert.ok((await send({ type: 'VAULT_RESET' }, SENDERS.popup)).ok);
  const status = await send({ type: 'VAULT_STATUS' }, SENDERS.popup);
  assert.equal(status.exists, false);
  assert.equal(status.unlocked, false);
  assert.equal((await send({ type: 'CARD_LIST' }, SENDERS.popup)).cards.length, 0);
  assert.equal(sandbox.chrome._alarms['vault-auto-lock'], undefined);
  // A new vault can be created afterwards.
  assert.ok((await send({ type: 'VAULT_CREATE', passphrase: 'a new passphrase' }, SENDERS.popup)).ok);
});

test('first install opens the "How to use" page; updates do not', () => {
  const { sandbox } = startWorker();
  const [onInstalled] = sandbox.chrome._installListeners;
  onInstalled({ reason: 'update' });
  assert.equal(sandbox.chrome._openedTabs.length, 0, 'updates must not open a tab');
  onInstalled({ reason: 'install' });
  assert.deepEqual([...sandbox.chrome._openedTabs], ['chrome-extension://test-extension-id/src/help/help.html']);
});

test('unlocking schedules the auto-lock, and the alarm locks the vault', async () => {
  const { sandbox, send } = await readyWorker();
  assert.equal(sandbox.chrome._alarms['vault-auto-lock'].delayInMinutes, sandbox.MGA.VAULT_AUTO_LOCK_MINUTES);
  sandbox.chrome._alarmListeners.forEach((listener) => listener({ name: 'vault-auto-lock' }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  const status = await send({ type: 'VAULT_STATUS' }, SENDERS.popup);
  assert.equal(status.unlocked, false);
  assert.equal((await send({ type: 'CARD_GET_FOR_FILL' }, SENDERS.gateway)).ok, false);
});

// ---- the one-time automatic arm for the PhonePe page ----------------------------

const armedRun = (sandbox, overrides = {}) => {
  const now = Date.now();
  sandbox.chrome.storage.local.data.flow = {
    status: 'running', step: 'GATEWAY', startedAt: now - 60000, gatewayAt: now - 1000, gatewayArmed: true,
    product: { productId: '31416924' }, order: { amount: 132020 }, ...overrides,
  };
};

const runIdOf = (sandbox) => sandbox.chrome.storage.local.data.flow.startedAt;

test('the automatic arm can be claimed exactly once, even by three pages at the same moment', async () => {
  const { sandbox, send } = startWorker();
  armedRun(sandbox);
  const runId = runIdOf(sandbox);
  const replies = await Promise.all([1, 2, 3].map(() => send({ type: 'GATEWAY_CLAIM', runId }, SENDERS.gateway)));
  assert.deepEqual(replies.map((reply) => reply.claimed).sort(), [false, false, true]);
  assert.equal(sandbox.chrome.storage.local.data.flow.gatewayArmed, false);
  assert.equal((await send({ type: 'GATEWAY_CLAIM', runId }, SENDERS.gateway)).claimed, false, 'a reload must not get it again');
});

test('the arm cannot be claimed after Abort, after 2 minutes, for another run, or from anything but a PhonePe payment page', async () => {
  const stopped = startWorker();
  armedRun(stopped.sandbox);
  stopped.sandbox.chrome.storage.local.data.flowStop = { startedAt: runIdOf(stopped.sandbox), reason: 'Stopped by you.' };
  assert.equal((await stopped.send({ type: 'GATEWAY_CLAIM', runId: runIdOf(stopped.sandbox) }, SENDERS.gateway)).claimed, false);

  const late = startWorker();
  armedRun(late.sandbox, { gatewayAt: Date.now() - late.sandbox.MGA.GATEWAY_ARM_MS - 1000 });
  assert.equal((await late.send({ type: 'GATEWAY_CLAIM', runId: runIdOf(late.sandbox) }, SENDERS.gateway)).claimed, false);

  const otherRun = startWorker();
  armedRun(otherRun.sandbox);
  assert.equal((await otherRun.send({ type: 'GATEWAY_CLAIM', runId: 12345 }, SENDERS.gateway)).claimed, false);
  assert.equal((await otherRun.send({ type: 'GATEWAY_CLAIM' }, SENDERS.gateway)).claimed, false, 'a claim must name its run');

  const wrongSender = startWorker();
  armedRun(wrongSender.sandbox);
  for (const name of ['myntra', 'popup', 'gatewayIframe', 'phonepeOtherPath']) {
    assert.match((await wrongSender.send({ type: 'GATEWAY_CLAIM', runId: runIdOf(wrongSender.sandbox) }, SENDERS[name])).error, /^Not allowed/, name);
  }
  assert.equal(wrongSender.sandbox.chrome.storage.local.data.flow.gatewayArmed, true, 'refused claims must not use it up');
});

test('the hand-off to PhonePe happens once per run, only from a Myntra page', async () => {
  const { sandbox, send } = startWorker();
  armedRun(sandbox, { step: 'PAYMENT', gatewayArmed: undefined, gatewayAt: undefined });
  const runId = runIdOf(sandbox);
  const replies = await Promise.all([1, 2].map(() => send({ type: 'GATEWAY_HANDOFF', runId, armed: true }, SENDERS.myntra)));
  assert.deepEqual(replies.map((reply) => reply.ok).sort(), [false, true], 'two payment tabs: exactly one hands over');
  assert.match(replies.find((reply) => !reply.ok).error, /already handed over/);
  const state = sandbox.chrome.storage.local.data.flow;
  assert.equal(state.step, 'GATEWAY');
  assert.equal(state.gatewayArmed, true);

  for (const name of ['gateway', 'popup', 'otherExtension']) {
    assert.match((await send({ type: 'GATEWAY_HANDOFF', runId, armed: true }, SENDERS[name])).error, /^Not allowed/, name);
  }
});

test('the hand-off is refused for a stopped or replaced run', async () => {
  const stopped = startWorker();
  armedRun(stopped.sandbox, { step: 'PAYMENT', gatewayArmed: undefined });
  stopped.sandbox.chrome.storage.local.data.flowStop = { startedAt: runIdOf(stopped.sandbox), reason: 'Stopped by you.' };
  const reply = await stopped.send({ type: 'GATEWAY_HANDOFF', runId: runIdOf(stopped.sandbox), armed: true }, SENDERS.myntra);
  assert.equal(reply.ok, false);
  assert.notEqual(stopped.sandbox.chrome.storage.local.data.flow.gatewayArmed, true);

  const replaced = startWorker();
  armedRun(replaced.sandbox, { step: 'PAYMENT', gatewayArmed: undefined });
  const old = await replaced.send({ type: 'GATEWAY_HANDOFF', runId: 12345, armed: true }, SENDERS.myntra);
  assert.match(old.error, /replaced/);
});

test('reloading or updating the extension stops a run in progress', async () => {
  const { sandbox } = startWorker();
  armedRun(sandbox, { step: 'PLACE_ORDER' });
  const [onInstalled] = sandbox.chrome._installListeners;
  await onInstalled({ reason: 'update' });
  const state = sandbox.chrome.storage.local.data.flow;
  assert.equal(state.status, 'aborted');
  assert.match(state.message, /reloaded or updated/);
  assert.equal(sandbox.chrome._openedTabs.length, 0);
});

test('a whole desktop run goes through: steps, hand-off, one claim, finished', async () => {
  const { sandbox, send } = startWorker();
  const { flow, STEPS, STATUS } = sandbox.MGA;
  const run = await flow.start({ productId: '31416924', listedPrice: 131997, weightGrams: 10 });
  const runId = run.startedAt;
  for (const step of [STEPS.CLEAN_CART, STEPS.APPLY_COUPON, STEPS.PLACE_ORDER, STEPS.ADDRESS, STEPS.PAYMENT]) {
    await flow.update({ step }, { runId });
  }
  assert.ok((await send({ type: 'GATEWAY_HANDOFF', runId, armed: true, message: 'Opening the payment gateway…' }, SENDERS.myntra)).ok);
  assert.equal((await send({ type: 'GATEWAY_CLAIM', runId }, SENDERS.gateway)).claimed, true);
  await flow.finish('Card submitted.', runId);
  const state = await flow.read();
  assert.equal(state.status, STATUS.DONE);
  assert.equal(state.step, STEPS.GATEWAY);
  assert.equal(state.gatewayArmed, false);
});

test('Abort just before "Pay now" leaves nothing to hand over or claim', async () => {
  const { send, sandbox } = startWorker();
  const { flow, STEPS } = sandbox.MGA;
  const { startedAt: runId } = await flow.start({ productId: '31416924' });
  await flow.update({ step: STEPS.PAYMENT }, { runId });
  await flow.abort('Stopped by you.');
  assert.equal((await send({ type: 'GATEWAY_HANDOFF', runId, armed: true }, SENDERS.myntra)).ok, false);
  assert.equal((await send({ type: 'GATEWAY_CLAIM', runId }, SENDERS.gateway)).claimed, false);
});
