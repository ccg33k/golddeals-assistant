import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { load, ROOT } from './helpers/load.mjs';

const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));

// Timers are stubbed so page scripts load without starting their loops.
const quiet = { setTimeout: () => 0, setInterval: () => 0 };

test('every content-script group loads in manifest order without errors', () => {
  for (const group of manifest.content_scripts) {
    const sandbox = load(group.js, { ...quiet, location: { pathname: '/', href: 'https://www.myntra.com/' } });
    assert.ok(sandbox.MGA.flow && sandbox.MGA.panel && sandbox.MGA.dom, `${group.matches}: shared code missing`);
  }
  const myntra = load(manifest.content_scripts[0].js, quiet);
  for (const part of ['productPage', 'cartPage', 'checkoutPages', 'myntra', 'myntraApi']) {
    assert.ok(myntra.MGA[part], `MGA.${part} should be defined on Myntra pages`);
  }
});

test('the popup and help scripts load with their own script tags', () => {
  const popupHtml = readFileSync(join(ROOT, 'src/popup/popup.html'), 'utf8');
  const scripts = [...popupHtml.matchAll(/<script src="([^"]+)"/g)].map(([, src]) => new URL(src, 'chrome-extension://x/src/popup/').pathname.slice(1));
  const elements = {};
  const fakeElement = () => ({ addEventListener() {}, set textContent(v) { this._t = v; }, hidden: false, value: '', replaceChildren() {}, appendChild() {} });
  const document = { getElementById: (id) => (elements[id] ||= fakeElement()), createElement: fakeElement };
  const sandbox = load(scripts, { document });
  sandbox.chrome.runtime.sendMessage = async () => ({ ok: true, cards: [], exists: false, unlocked: false });
  const popupJs = readFileSync(join(ROOT, 'src/popup/popup.js'), 'utf8');
  const usedIds = [...new Set([...popupJs.matchAll(/byId\('([^']+)'\)/g)].map(([, id]) => id))];
  assert.ok(usedIds.length > 10);
  for (const id of usedIds) assert.ok(popupHtml.includes(`id="${id}"`), `popup.html is missing #${id}, which popup.js uses`);
  load(['src/help/help.js'], { document: { getElementById: () => null } });
});
