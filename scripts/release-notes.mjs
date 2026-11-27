#!/usr/bin/env node
/**
 * release-notes.mjs — prints the GitHub Release text for one version:
 * the matching CHANGELOG.md section, then short install steps and the checksum.
 *
 *   node scripts/release-notes.mjs 1.0.0 > dist/RELEASE_NOTES.md
 *   node scripts/release-notes.mjs 1.0.0 --check     (CI: only checks the section exists)
 *
 * Exits with an error when CHANGELOG.md has no "## [<version>]" section, so a
 * release is never published without notes.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'https://github.com/ccg33k/golddeals-assistant';

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text under "## [<version>]" (exactly that version) up to the next "## " heading, or null. */
export const changelogSection = (changelog, version) => {
  const heading = new RegExp(`^##\\s*\\[?v?${escapeRegExp(version)}\\]?(?=\\s|$)`);
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => heading.test(line));
  if (start === -1) return null;
  const end = lines.findIndex((line, i) => i > start && /^##\s/.test(line));
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n').trim() || null;
};

export const releaseNotes = (version, section, checksum) => `${section}

---

### Install (about 5 minutes, no technical knowledge needed)

1. Download **golddeals-assistant-v${version}.zip** below (under *Assets*) and unzip it.
2. In Chrome, open \`chrome://extensions\` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder — the one that contains \`manifest.json\`.
4. Pin the extension (puzzle-piece icon → pin), click it, and follow the steps in the window.

**Updating?** Put the new files into the folder you installed from, replacing the old ones (don't use
*Load unpacked* again — that adds a second copy with no saved cards). Then press the ↻ reload button on the
extension's card in \`chrome://extensions\`, and refresh any open Myntra tabs.
Step-by-step for Windows and Mac: [README → Update](${REPO}#update-or-remove)

Full guide: [README](${REPO}#readme)
${checksum ? `\nSHA-256 of \`golddeals-assistant-v${version}.zip\`: \`${checksum}\`\n` : ''}`;

const isMain = (() => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const [version, flag] = process.argv.slice(2);
  if (!version) {
    console.error('usage: node scripts/release-notes.mjs <version> [--check]');
    process.exit(1);
  }
  const changelogPath = join(ROOT, 'CHANGELOG.md');
  const section = existsSync(changelogPath) ? changelogSection(readFileSync(changelogPath, 'utf8'), version) : null;
  if (!section) {
    console.error(`CHANGELOG.md has no "## [${version}]" section. Add one before releasing.`);
    process.exit(1);
  }
  if (flag !== '--check') {
    const checksumPath = join(ROOT, 'dist', `golddeals-assistant-v${version}.zip.sha256`);
    const checksum = existsSync(checksumPath) ? readFileSync(checksumPath, 'utf8').trim().split(/\s+/)[0] : null;
    process.stdout.write(releaseNotes(version, section, checksum));
  }
}
