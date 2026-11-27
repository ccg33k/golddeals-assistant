/**
 * load.mjs — runs extension source files inside a Node sandbox for tests.
 *
 * The extension has no build step and no modules: every file adds to a global
 * `MGA` object. This helper creates a fresh global, gives it a fake `chrome`
 * API (storage, runtime, alarms) and runs the requested files in order.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const storageArea = (listeners, areaName) => {
  const data = {};
  return {
    data,
    async get(key) {
      if (key == null) return { ...data };
      const keys = [].concat(key);
      return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, structuredClone(data[k])]));
    },
    async set(items) {
      const changes = {};
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: data[k], newValue: structuredClone(v) };
        data[k] = structuredClone(v);
      }
      listeners.forEach((listener) => listener(changes, areaName));
    },
    async remove(key) {
      const changes = {};
      for (const k of [].concat(key)) {
        if (k in data) changes[k] = { oldValue: data[k] };
        delete data[k];
      }
      listeners.forEach((listener) => listener(changes, areaName));
    },
  };
};

export const fakeChrome = () => {
  const changeListeners = [];
  const messageListeners = [];
  const alarmListeners = [];
  const installListeners = [];
  const openedTabs = [];
  const alarms = {};
  return {
    _messageListeners: messageListeners,
    _alarmListeners: alarmListeners,
    _installListeners: installListeners,
    _openedTabs: openedTabs,
    _alarms: alarms,
    storage: {
      local: storageArea(changeListeners, 'local'),
      session: storageArea(changeListeners, 'session'),
      onChanged: { addListener: (fn) => changeListeners.push(fn) },
    },
    runtime: {
      id: 'test-extension-id',
      getURL: (path = '') => `chrome-extension://test-extension-id/${path.replace(/^\//, '')}`,
      onMessage: { addListener: (fn) => messageListeners.push(fn) },
      onInstalled: { addListener: (fn) => installListeners.push(fn) },
      sendMessage: async () => ({ ok: false, error: 'no service worker in tests' }),
    },
    alarms: {
      create: (name, info) => { alarms[name] = info; },
      clear: async (name) => { delete alarms[name]; return true; },
      onAlarm: { addListener: (fn) => alarmListeners.push(fn) },
    },
    tabs: { create: async ({ url }) => { openedTabs.push(url); return {}; } },
  };
};

/**
 * Load files (paths relative to the repo root) into a new sandbox.
 * Returns the sandbox's global object, so tests can reach `MGA` and `chrome`.
 */
export const load = (files, extraGlobals = {}) => {
  const chrome = fakeChrome();
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    crypto: globalThis.crypto, TextEncoder, TextDecoder, btoa, atob, URL, AbortSignal,
    structuredClone, Promise, Error,
    chrome,
    document: { querySelectorAll: () => [], querySelector: () => null },
    location: { pathname: '/', href: 'https://www.myntra.com/' },
    ...extraGlobals,
  };
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);
  // Chrome resolves importScripts() against the worker's own URL, so only root-absolute
  // paths ("/src/...") mean the same thing there and here. Refuse anything else.
  sandbox.importScripts = (...paths) => paths.forEach((p) => {
    if (!p.startsWith('/')) throw new Error(`importScripts paths must start with "/": ${p}`);
    run(p);
  });
  const run = (file) => vm.runInContext(readFileSync(join(ROOT, file.replace(/^\//, '')), 'utf8'), context, { filename: file });
  files.forEach(run);
  sandbox.__run = (code) => vm.runInContext(code, context);
  return sandbox;
};
