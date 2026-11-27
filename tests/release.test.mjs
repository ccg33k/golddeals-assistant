import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createZip, dosDateTime } from '../scripts/build.mjs';
import { changelogSection, releaseNotes } from '../scripts/release-notes.mjs';
import { ROOT } from './helpers/load.mjs';

test('ZIP timestamps are UTC, so the same commit builds the same bytes in every time zone', () => {
  const instant = new Date(Date.UTC(2026, 10, 27, 18, 30, 44));
  const { time, date } = dosDateTime(instant);
  assert.equal(time, (18 << 11) | (30 << 5) | 22);
  assert.equal(date, ((2026 - 1980) << 9) | (11 << 5) | 27);
  const a = createZip([{ name: 'a.txt', data: Buffer.from('hello') }], instant);
  const b = createZip([{ name: 'a.txt', data: Buffer.from('hello') }], new Date(instant.getTime()));
  assert.deepEqual(a, b);
  assert.deepEqual(dosDateTime(new Date(0)), dosDateTime(new Date(Date.UTC(1980, 0, 1))), 'dates before 1980 are clamped');
});

test('the CHANGELOG section is matched by exact version', () => {
  const changelog = '# Changelog\n\n## [1.0.10] - x\nten\n\n## [1.0.1] - y\none\n\n## [1.0.0] - z\nzero\n';
  assert.equal(changelogSection(changelog, '1.0.1'), 'one');
  assert.equal(changelogSection(changelog, '1.0.10'), 'ten');
  assert.equal(changelogSection(changelog, '1.0.0'), 'zero');
  assert.equal(changelogSection(changelog, '2.0.0'), null);
  assert.equal(changelogSection('## [1.0.0]\n\n## [0.9.0]\nold', '1.0.0'), null, 'an empty section counts as missing');
});

test('the current version has a CHANGELOG section, and the notes carry install steps and the checksum', () => {
  const { version } = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
  const section = changelogSection(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8'), version);
  assert.ok(section, `CHANGELOG.md needs a "## [${version}]" section`);
  const notes = releaseNotes(version, section, 'abc123');
  assert.ok(notes.includes(`golddeals-assistant-v${version}.zip`));
  assert.match(notes, /Load unpacked/);
  assert.match(notes, /SHA-256 .*abc123/);
});

test('every local file referenced by the extension pages exists', () => {
  const htmlFiles = [];
  const walk = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).forEach((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(path);
    else if (path.endsWith('.html')) htmlFiles.push(path);
  });
  walk('src');
  assert.ok(htmlFiles.length >= 2, 'expected the popup and help pages');
  for (const page of htmlFiles) {
    const html = readFileSync(join(ROOT, page), 'utf8');
    for (const [, ref] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (/^(https?:|#|mailto:)/.test(ref)) continue;
      const resolved = new URL(ref, `chrome-extension://x/${page}`).pathname.slice(1);
      assert.ok(existsSync(join(ROOT, resolved)), `${page} refers to missing ${resolved}`);
    }
  }
});

test('the service worker imports its scripts with root-absolute paths that exist', () => {
  const worker = readFileSync(join(ROOT, 'src/background/service-worker.js'), 'utf8');
  const call = worker.match(/importScripts\(([^)]*)\)/);
  assert.ok(call, 'service-worker.js should call importScripts');
  for (const [, path] of call[1].matchAll(/'([^']+)'/g)) {
    assert.ok(path.startsWith('/'), `${path} must start with "/" (Chrome resolves it against the worker's URL)`);
    assert.ok(existsSync(join(ROOT, path.slice(1))), `${path} does not exist`);
  }
});
