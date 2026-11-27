import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { build, manifestReferences } from '../scripts/build.mjs';
import { ROOT } from './helpers/load.mjs';

const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));

test('manifest is a valid Manifest V3 file with a Chrome-style version', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.match(manifest.version, /^\d+(\.\d+){0,3}$/);
  assert.ok(manifest.name && manifest.description);
  assert.ok(manifest.description.length <= 132, 'Chrome limits the description to 132 characters');
});

test('every file the manifest refers to exists', () => {
  for (const ref of manifestReferences(manifest)) assert.ok(existsSync(join(ROOT, ref)), `missing: ${ref}`);
});

test('icons are declared for the toolbar and the extensions page', () => {
  assert.ok(manifest.icons && manifest.icons['128'], 'icons.128 is needed on chrome://extensions');
  assert.ok(manifest.action && manifest.action.default_icon, 'the toolbar button needs an icon');
});

test('content scripts load shared code before the code that uses it', () => {
  for (const script of manifest.content_scripts) {
    const order = script.js;
    const before = (a, b) => assert.ok(order.indexOf(a) < order.indexOf(b), `${a} must load before ${b}`);
    assert.equal(order[0], 'src/shared/constants.js');
    before('src/shared/selectors.js', 'src/shared/dom.js');
    if (order.includes('src/shared/myntra-api.js')) before('src/shared/selectors.js', 'src/shared/myntra-api.js');
    if (order.includes('src/content/myntra-main.js')) assert.equal(order.at(-1), 'src/content/myntra-main.js');
  }
});

test('permissions stay minimal: two API permissions and only Myntra and PhonePe payment pages', () => {
  assert.deepEqual([...manifest.permissions].sort(), ['alarms', 'storage']);
  assert.equal(manifest.host_permissions, undefined, 'content scripts need no host_permissions');
  assert.deepEqual(manifest.content_scripts.map((script) => script.matches),
    [['https://www.myntra.com/*'], ['https://*.phonepe.com/transact/*']]);
});

test('the name does not lead with a third-party brand', () => {
  assert.equal(manifest.name, 'Gold Deals Assistant');
  assert.match(manifest.description, /^Unofficial/);
});

/** Lists a ZIP's entries by reading its central directory. */
const readZip = (buffer) => {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const entries = {};
  for (let i = 0; i < count; i++) {
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const size = buffer.readUInt32LE(at + 20);
    const localOffset = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    entries[name] = () => inflateRawSync(buffer.subarray(dataStart, dataStart + size));
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
};

test('the release ZIP has manifest.json at its root and only runtime files', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'gda-build-'));
  try {
    const result = build({ outDir, date: new Date(Date.UTC(2026, 0, 1)) });
    assert.equal(result.zipName, `golddeals-assistant-v${manifest.version}.zip`);
    const zip = readFileSync(result.zipPath);
    const entries = readZip(zip);
    const names = Object.keys(entries);
    assert.ok(names.includes('manifest.json'), 'manifest.json must be at the ZIP root');
    const runtimeFile = /^(manifest\.json|LICENSE|INSTALL\.txt|(src|icons)\/[\w/.-]+\.(js|css|html|png|json))$/;
    assert.ok(names.every((name) => runtimeFile.test(name)), `unexpected files: ${names.filter((name) => !runtimeFile.test(name)).join(', ')}`);
    assert.ok(!names.some((name) => name.startsWith('tests/') || name.startsWith('scripts/') || name.includes('/.')));
    for (const ref of manifestReferences(manifest)) assert.ok(names.includes(ref), `ZIP is missing ${ref}`);
    assert.deepEqual(entries['manifest.json'](), readFileSync(join(ROOT, 'manifest.json')));
    const checksum = readFileSync(`${result.zipPath}.sha256`, 'utf8');
    assert.equal(checksum, `${result.sha256}  ${result.zipName}\n`);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
