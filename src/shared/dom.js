/**
 * dom.js — small helpers for finding, clicking and typing into page elements.
 */
self.MGA = self.MGA || {};

MGA.dom = (() => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /** "  Add   to Bag " -> "add to bag" */
  const normalize = (text) => (text || '').replace(/\s+/g, ' ').trim().toLowerCase();

  const isVisible = (element) => {
    if (!element || !element.isConnected) return false;
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };

  /** First visible element matching any selector in the list. */
  const query = (selectors, root = document) => {
    for (const selector of [].concat(selectors)) {
      const found = [...root.querySelectorAll(selector)].find(isVisible);
      if (found) return found;
    }
    return null;
  };

  /** All visible elements matching the first selector in the list that matches anything. */
  const queryAll = (selectors, root = document) => {
    for (const selector of [].concat(selectors)) {
      const found = [...root.querySelectorAll(selector)].filter(isVisible);
      if (found.length) return found;
    }
    return [];
  };

  /**
   * Visible elements whose text matches. Only the innermost match is returned,
   * so we click the button itself and not a big wrapper around it.
   *   mode 'exact'    : text equals one of `texts`
   *   mode 'contains' : text contains one of `texts`
   */
  const findAllByText = (texts, { root = document, mode = 'exact' } = {}) => {
    const wanted = [].concat(texts).map(normalize);
    const matches = (element) => {
      const text = normalize(element.textContent);
      if (!text || text.length > 80) return false;
      return mode === 'exact' ? wanted.includes(text) : wanted.some((w) => text.includes(w));
    };
    const candidates = [...root.querySelectorAll('button, a, label, [role="button"], div, span, p, li')]
      .filter((element) => isVisible(element) && matches(element));
    return candidates.filter((element) => !candidates.some((other) => other !== element && element.contains(other)));
  };

  const findByText = (texts, options) => findAllByText(texts, options)[0] || null;

  /**
   * Keep calling `check` until it returns something truthy, then return that.
   * Throws a readable error if it never does — the caller stops the run.
   */
  const waitFor = async (check, { timeout = 15000, interval = 250, what = 'the page' } = {}) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const result = check();
      if (result) return result;
      await sleep(interval);
    }
    throw new Error(`Gave up waiting for ${what} after ${Math.round(timeout / 1000)} seconds.`);
  };

  /**
   * Scroll to an element and click it. `beforeClick` (a run check or the step's
   * state write) runs right before the click; if it throws, nothing is clicked.
   */
  const click = async (element, beforeClick) => {
    element.scrollIntoView({ block: 'center' });
    await sleep(150);
    if (beforeClick) await beforeClick();
    // SVG icons (e.g. close buttons) have no .click(), so send them a click event instead.
    if (typeof element.click === 'function') element.click();
    else element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  };

  /**
   * Type into an input one character at a time, the way a person would.
   * React-style pages ignore `input.value = x`, so we use the browser's own
   * value setter and fire an `input` event after each character.
   */
  const typeInto = async (input, text) => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    input.focus();
    setValue.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    for (const character of text) {
      setValue.call(input, input.value + character);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(25);
    }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('blur', { bubbles: true }));
  };

  /** "₹13,263.00" -> 13263. Returns null when there is no rupee amount. */
  const parseRupees = (text) => {
    const match = (text || '').match(/(?:₹|Rs\.?)\s*([\d,]+(?:\.\d+)?)/i);
    return match ? Number(match[1].replace(/,/g, '')) : null;
  };

  return { sleep, normalize, isVisible, query, queryAll, findByText, findAllByText, waitFor, click, typeInto, parseRupees };
})();
