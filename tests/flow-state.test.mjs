import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers/load.mjs';

const newFlow = () => {
  const sandbox = load(['src/shared/constants.js', 'src/shared/flow-state.js']);
  return { flow: sandbox.MGA.flow, MGA: sandbox.MGA, chrome: sandbox.chrome };
};

const product = { productId: '31416924', title: 'Coin', listedPrice: 131997, weightGrams: 10 };

test('a new run starts clean, with nothing carried over from an earlier run', async () => {
  const { flow, MGA } = newFlow();
  await flow.start(product);
  await flow.update({ step: MGA.STEPS.GATEWAY, gatewayAt: Date.now(), gatewayArmed: true, order: { amount: 1 } });
  await flow.abort('Stopped by you.');
  const fresh = await flow.start(product);
  assert.equal(fresh.status, MGA.STATUS.RUNNING);
  assert.equal(fresh.step, MGA.STEPS.ADD_TO_BAG);
  assert.equal(fresh.gatewayArmed, undefined);
  assert.equal(fresh.order, null);
});

test('after Abort, steps cannot continue: update and finish refuse and keep the stop reason', async () => {
  const { flow, MGA } = newFlow();
  await flow.start(product);
  await flow.abort('Stopped by you.');
  await assert.rejects(flow.update({ step: MGA.STEPS.ADDRESS }), /Stopped by you/);
  await assert.rejects(flow.finish('Card submitted'), /Stopped by you/);
  await assert.rejects(flow.ensureRunning(), /Stopped by you/);
  const state = await flow.read();
  assert.equal(state.status, MGA.STATUS.ABORTED);
  assert.equal(state.message, 'Stopped by you.');
});

test('an expired run cannot continue either', async () => {
  const { flow, MGA, chrome } = newFlow();
  await flow.start(product);
  chrome.storage.local.data.flow.startedAt = Date.now() - MGA.FLOW_TIMEOUT_MS - 1000;
  const state = await flow.read();
  assert.equal(flow.isRunning(state), false);
  assert.equal(flow.isExpired(state), true);
  await assert.rejects(flow.update({ step: MGA.STEPS.ADDRESS }), /expired/);
});

test('Abort never turns a finished run into a stopped one', async () => {
  const { flow, MGA } = newFlow();
  await flow.start(product);
  await flow.finish('Card submitted.');
  await flow.abort('late abort');
  assert.equal((await flow.read()).status, MGA.STATUS.DONE);
});

test('a running run can be updated and finished', async () => {
  const { flow, MGA } = newFlow();
  await flow.start(product);
  const updated = await flow.update({ step: MGA.STEPS.CLEAN_CART });
  assert.equal(updated.step, MGA.STEPS.CLEAN_CART);
  assert.equal(updated.product.productId, '31416924');
  await flow.finish('Done.');
  assert.equal((await flow.read()).status, MGA.STATUS.DONE);
});

test('an Abort that races with a step saving its next step always wins', async () => {
  for (let round = 0; round < 20; round++) {
    const { flow, MGA } = newFlow();
    await flow.start(product);
    const [saved] = await Promise.allSettled([flow.update({ step: MGA.STEPS.ADDRESS }), flow.abort('Stopped by you.')]);
    assert.equal(saved.status, 'rejected', 'the racing step must be refused');
    await assert.rejects(flow.ensureRunning(), /Stopped by you/);
    assert.equal((await flow.read()).status, MGA.STATUS.ABORTED, `round ${round}: the stop must not be overwritten`);
  }
});

test('an Abort that races with finish() leaves the run stopped, so Proceed is not pressed', async () => {
  const { flow, MGA } = newFlow();
  await flow.start(product);
  const [finished] = await Promise.allSettled([flow.finish('Card submitted.'), flow.abort('Stopped by you.')]);
  assert.equal(finished.status, 'rejected');
  assert.equal((await flow.read()).status, MGA.STATUS.ABORTED);
});

test('a step or stop from an older run never touches a newer run', async () => {
  const { flow, MGA, chrome } = newFlow();
  const oldRun = await flow.start(product);
  await flow.abort('Stopped by you.');
  await new Promise((resolve) => setTimeout(resolve, 2)); // a later startedAt
  const newRun = await flow.start({ ...product, productId: '99' });
  assert.notEqual(newRun.startedAt, oldRun.startedAt);

  await assert.rejects(flow.ensureRunning(oldRun.startedAt), /replaced/);
  await assert.rejects(flow.update({ step: MGA.STEPS.PLACE_ORDER }, { runId: oldRun.startedAt }), /replaced/);
  await flow.abort('stale tab', oldRun.startedAt);
  const state = await flow.read();
  assert.equal(state.status, MGA.STATUS.RUNNING, 'the newer run keeps going');
  assert.equal(state.step, MGA.STEPS.ADD_TO_BAG);
  assert.equal((await flow.ensureRunning(newRun.startedAt)).product.productId, '99');
});

test('update() can require a condition on the fresh state', async () => {
  const { flow, MGA } = newFlow();
  await flow.start(product);
  await flow.update({ step: MGA.STEPS.GATEWAY });
  await assert.rejects(
    flow.update({ gatewayArmed: true }, { onlyIf: (s) => s.step === MGA.STEPS.PAYMENT, refusal: 'already handed over' }),
    /already handed over/,
  );
});
