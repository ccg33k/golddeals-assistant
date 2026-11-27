/**
 * panel.js — the small floating box shown in the bottom-right corner of a page.
 *
 * It lives in a shadow root so the page's CSS cannot disturb it (and ours
 * cannot disturb the page). Calling render() again replaces the content.
 * A –/+ button collapses it to its title and buttons (so Abort stays reachable);
 * that choice is kept while the page is open.
 *
 *   MGA.panel.render({
 *     title:   'Gold rate check',
 *     rows:    [['Weight', '5 g'], …],
 *     message: 'Vault is locked', messageKind: 'info' | 'warning' | 'error',
 *     select:  { options: [{ value, label }], value, onChange(value) },
 *     buttons: [{ label, primary, local, onClick }],   // local: works without the extension (e.g. Close)
 *   });
 */
self.MGA = self.MGA || {};

MGA.panel = (() => {
  const STYLE = `
    .box { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; width: 300px;
           background: #fff; color: #1c1c1c; border: 1px solid #d0d0d0; border-radius: 10px;
           box-shadow: 0 6px 24px rgba(0,0,0,.2); font: 13px/1.4 system-ui, sans-serif; padding: 12px 14px; }
    .header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
    .box.collapsed .header { margin-bottom: 0; }
    .title { font-weight: 700; }
    button.toggle { margin: 0; padding: 0 8px; line-height: 20px; border-color: #ddd; color: #555; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 2px 0; vertical-align: top; }
    td:first-child { color: #666; white-space: nowrap; padding-right: 10px; }
    td:last-child { text-align: right; font-weight: 600; }
    .message { margin-top: 8px; padding: 6px 8px; border-radius: 6px; background: #eef4ff; }
    .message.warning { background: #fff4d6; } .message.error { background: #ffe1e1; }
    select, button { margin-top: 8px; font: inherit; padding: 6px 10px; border-radius: 6px; border: 1px solid #bbb; background: #fff; cursor: pointer; }
    select { width: 100%; } button { margin-right: 6px; }
    button.primary { background: #1a7f37; border-color: #1a7f37; color: #fff; }
    /* Phones: full width, above Myntra's sticky "Add to Bag" / "Place Order" bar. */
    @media (max-width: 480px) {
      .box { left: 8px; right: 8px; bottom: 76px; width: auto; max-height: 50vh; overflow-y: auto; padding: 10px 12px; }
    }
  `;

  let shadowRoot = null;

  const ensureRoot = () => {
    if (shadowRoot) return shadowRoot;
    const host = document.createElement('div');
    host.id = 'mga-panel-host';
    document.documentElement.appendChild(host);
    shadowRoot = host.attachShadow({ mode: 'closed' });
    return shadowRoot;
  };

  /** Create an element with text content. Text is never inserted as HTML. */
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  let collapsed = false;
  let lastOptions = null;

  const render = (options) => {
    lastOptions = options;
    const { title, rows = [], message, messageKind = 'info', select, buttons = [] } = options;
    const root = ensureRoot();
    root.replaceChildren();
    root.appendChild(element('style', null, STYLE));

    const box = element('div', collapsed ? 'box collapsed' : 'box');
    const header = element('div', 'header');
    const toggle = element('button', 'toggle', collapsed ? '+' : '–');
    toggle.title = collapsed ? 'Show details' : 'Hide details';
    toggle.setAttribute('aria-label', toggle.title);
    toggle.addEventListener('click', () => { collapsed = !collapsed; render(lastOptions); });
    header.append(element('div', 'title', title), toggle);
    box.appendChild(header);

    if (!collapsed) appendDetails(box, { rows, message, messageKind, select });

    for (const button of buttons) {
      const node = element('button', button.primary ? 'primary' : null, button.label);
      node.addEventListener('click', () => clickButton(button));
      box.appendChild(node);
    }

    root.appendChild(box);
  };

  /** False once the extension was reloaded or updated: this page's old copy can no longer talk to it. */
  const extensionAlive = () => {
    try {
      return !!(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  };

  const showReloadNotice = () => render({
    title: 'Gold Deals Assistant',
    message: 'The extension was reloaded or updated, so any auto-checkout in progress was stopped. Refresh this page (F5) to use it again.',
    messageKind: 'warning',
    buttons: [{ label: 'Close', local: true, onClick: () => remove() }],
  });

  /** Buttons marked `local` (e.g. Close) only touch the page, so they work even after a reload. */
  const clickButton = async (button) => {
    if (!button.local && !extensionAlive()) { showReloadNotice(); return; }
    try {
      await button.onClick();
    } catch (error) {
      if (!extensionAlive()) showReloadNotice();
      else throw error;
    }
  };

  /** The rows, message and card picker — hidden while the box is collapsed. */
  const appendDetails = (box, { rows, message, messageKind, select }) => {
    if (rows.length) {
      const table = element('table');
      for (const [label, value] of rows) {
        const row = element('tr');
        row.append(element('td', null, label), element('td', null, value));
        table.appendChild(row);
      }
      box.appendChild(table);
    }

    if (message) box.appendChild(element('div', `message ${messageKind}`, message));

    if (select && select.options.length) {
      const dropdown = element('select');
      for (const option of select.options) {
        const node = element('option', null, option.label);
        node.value = option.value;
        node.selected = option.value === select.value;
        dropdown.appendChild(node);
      }
      dropdown.addEventListener('change', () => select.onChange(dropdown.value));
      box.appendChild(dropdown);
    }
  };

  const remove = () => shadowRoot && shadowRoot.replaceChildren();

  return { render, remove };
})();
