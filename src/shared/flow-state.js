/**
 * flow-state.js — remembers where the automation is.
 *
 * Checkout crosses several page loads and two websites, so the state lives in
 * chrome.storage.local. It holds product and price details only — never card data.
 * Loaded by the content scripts, the popup and the service worker.
 *
 * Shape:
 *   {
 *     status:  one of MGA.STATUS,
 *     step:    one of MGA.STEPS,
 *     message: last status line / stop reason,
 *     startedAt: timestamp — also identifies the run,
 *     product: { productId, title, metal, weightGrams, purityFraction, purityLabel,
 *                listedPrice, bestPrice, couponCode, offersChecked },   // bestPrice: with coupon, or null
 *     couponApplied: boolean,   // set at the coupon step
 *     order:   { amount },      // payable amount, known from the bag onward
 *     gatewayAt:    timestamp,  // when the run reached the payment step's hand-off
 *     gatewayArmed: boolean,    // true only when the extension itself pressed "Pay now"; used up once
 *   }
 *
 * Safety rules:
 * - A stop (Abort, an error) is written to its own key, FLOW_STOP, which steps never
 *   write. update() and finish() check it before AND after saving, so a stop can
 *   never be overwritten by a step that was saving at the same moment.
 * - Once a run is stopped or older than FLOW_TIMEOUT_MS, update() and finish() throw.
 *   Every final click happens only after such a call succeeds (see dom.click's
 *   `beforeClick`), so a stopped run never presses "Place order", "Pay now" or "Proceed".
 */
self.MGA = self.MGA || {};

MGA.flow = (() => {
  const KEY = MGA.STORAGE_KEYS.FLOW;
  const STOP_KEY = MGA.STORAGE_KEYS.FLOW_STOP;
  const { STATUS, STEPS } = MGA;

  const read = async () => (await chrome.storage.local.get(KEY))[KEY] || { status: STATUS.IDLE };
  const readStop = async () => (await chrome.storage.local.get(STOP_KEY))[STOP_KEY] || null;
  const write = (state) => chrome.storage.local.set({ [KEY]: state });

  /** True only for a run that is in progress and not stale. */
  const isRunning = (state) =>
    !!state && state.status === STATUS.RUNNING && Date.now() - state.startedAt < MGA.FLOW_TIMEOUT_MS;

  /** True for a run that says "running" but is older than FLOW_TIMEOUT_MS. */
  const isExpired = (state) => !!state && state.status === STATUS.RUNNING && !isRunning(state);

  /** The stop signal, if it belongs to this run. */
  const stopFor = (state, stop) => (stop && state && state.startedAt && stop.startedAt === state.startedAt ? stop : null);

  /** The PhonePe page may take the automatic path: our own "Pay now" moments ago, not used yet, run still going. */
  const isArmedForGateway = (state, stop) =>
    isRunning(state) && !stopFor(state, stop) && state.step === STEPS.GATEWAY && state.gatewayArmed === true
      && Date.now() - state.gatewayAt < MGA.GATEWAY_ARM_MS;

  const REPLACED = 'This run was replaced by a newer one — stopped.';

  /**
   * The saved state, if the run is still going. Throws otherwise, which stops the calling step.
   * `runId` (the run's startedAt) makes sure a step from an older run never acts on a newer one.
   */
  const ensureRunning = async (runId) => {
    const [state, stop] = await Promise.all([read(), readStop()]);
    if (runId && state.startedAt !== runId) throw new Error(REPLACED);
    const stopped = stopFor(state, stop);
    if (stopped) throw new Error(stopped.reason);
    if (isRunning(state)) return state;
    if (state.status === STATUS.ABORTED) throw new Error(state.message || 'Stopped by you.');
    if (isExpired(state)) throw new Error('This run expired (it started more than 15 minutes ago). Nothing more was done.');
    throw new Error('Auto-checkout is not running.');
  };

  /**
   * Merge `changes` into a run that is still going, and return the new state.
   *   runId   — only change this run (see ensureRunning)
   *   onlyIf  — a condition on the fresh state; `refusal` is the error if it fails
   * After saving, a stop that arrived in the meantime wins: it is written back and this throws.
   */
  const update = async (changes, { runId, onlyIf, refusal = 'The run changed in another tab — stopped for safety.' } = {}) => {
    const current = await ensureRunning(runId);
    if (onlyIf && !onlyIf(current)) throw new Error(refusal);
    const next = { ...current, ...changes };
    await write(next);
    const stopped = stopFor(next, await readStop());
    if (stopped) {
      await write({ ...next, status: STATUS.ABORTED, message: stopped.reason });
      throw new Error(stopped.reason);
    }
    return next;
  };

  /** Begin a new run. Nothing from an earlier run is carried over. */
  const start = async (product) => {
    // Clear an old stop first: a stop for the NEW run can only be written after the run exists.
    await chrome.storage.local.remove(STOP_KEY);
    const state = { status: STATUS.RUNNING, step: STEPS.ADD_TO_BAG, startedAt: Date.now(), product, order: null, message: 'Starting…' };
    await write(state);
    return state;
  };

  /**
   * Stop a run. With `runId`, only that run (a stale tab never stops a newer run);
   * without it, whatever is running (the popup's Abort). A finished run stays finished.
   */
  const abort = async (reason, runId) => {
    const state = await read();
    if (!state.startedAt || state.status === STATUS.DONE) return state;
    if (runId && state.startedAt !== runId) return state;
    await chrome.storage.local.set({ [STOP_KEY]: { startedAt: state.startedAt, reason } }); // the signal steps check
    const latest = await read();
    if (latest.startedAt !== state.startedAt || latest.status === STATUS.DONE) return latest;
    const stopped = { ...latest, status: STATUS.ABORTED, message: reason };
    await write(stopped);
    return stopped;
  };

  /** Mark the run as finished. Throws if it was stopped (or replaced) in the meantime. */
  const finish = (message, runId) => update({ status: STATUS.DONE, message }, { runId });

  /** Call `listener(newState)` whenever the state changes (from any tab). */
  const onChange = (listener) =>
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[KEY]) listener(changes[KEY].newValue || { status: STATUS.IDLE });
    });

  return { read, readStop, update, start, abort, finish, isRunning, isExpired, isArmedForGateway, ensureRunning, onChange };
})();
