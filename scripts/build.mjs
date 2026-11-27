#!/usr/bin/env node
/**
 * build.mjs — packs the extension into the ZIP that users download from GitHub Releases.
 *
 *   node scripts/build.mjs            -> dist/golddeals-assistant-v<version>.zip (+ .sha256)
 *
 * - Only the files Chrome needs are packed (manifest, src/, icons/) plus LICENSE and INSTALL.txt.
 * - Files sit at the root of the ZIP, so "Extract All" gives one folder with manifest.json
 *   directly inside it — the folder Chrome's "Load unpacked" asks for.
 * - Every file the manifest refers to must exist, or the build fails.
 * - No dependencies: the ZIP is written with Node's built-in zlib.
 * - Set SOURCE_DATE_EPOCH (seconds) for reproducible timestamps; CI uses the commit time.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'golddeals-assistant';
const INCLUDE_DIRS = ['src', 'icons'];
const INCLUDE_FILES = ['manifest.json', 'LICENSE', 'INSTALL.txt'];

// ---- which files ------------------------------------------------------------

/** Only these file types belong in the package; anything else under src/ or icons/ stops the build. */
const ALLOWED = /\.(js|css|html|png|json)$/;

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.')) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    if (!ALLOWED.test(entry.name)) throw new Error(`unexpected file in the package: ${toZipPath(path)} (remove it, or allow its type in build.mjs)`);
    return [path];
  });

const toZipPath = (path) => relative(ROOT, path).split(sep).join('/');

export const collectFiles = () => {
  const files = [];
  for (const file of INCLUDE_FILES) {
    const path = join(ROOT, file);
    if (existsSync(path)) files.push(path);
    else if (file === 'manifest.json') throw new Error('manifest.json is missing');
  }
  for (const dir of INCLUDE_DIRS) {
    const path = join(ROOT, dir);
    if (existsSync(path)) files.push(...walk(path));
  }
  return files.map(toZipPath).sort();
};

/** Every path the manifest points at. */
export const manifestReferences = (manifest) => {
  const refs = new Set();
  const add = (value) => value && refs.add(value.replace(/^\//, ''));
  add(manifest.background && manifest.background.service_worker);
  add(manifest.action && manifest.action.default_popup);
  Object.values(manifest.icons || {}).forEach(add);
  Object.values((manifest.action && manifest.action.default_icon) || {}).forEach(add);
  for (const script of manifest.content_scripts || []) {
    (script.js || []).forEach(add);
    (script.css || []).forEach(add);
  }
  return [...refs].sort();
};

// ---- a minimal ZIP writer (deflate, UTF-8 names) ------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const crc32 = (buffer) => {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

/** MS-DOS date/time, as ZIP stores it — in UTC, so the bytes do not depend on the machine's time zone. */
export const dosDateTime = (date) => {
  const at = date.getUTCFullYear() < 1980 ? new Date(Date.UTC(1980, 0, 1)) : date; // ZIP cannot store earlier dates
  return {
    time: (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | Math.floor(at.getUTCSeconds() / 2),
    date: ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate(),
  };
};

export const createZip = (entries, date) => {
  const { time, date: day } = dosDateTime(date);
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const compressed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);          // version needed
    local.writeUInt16LE(0x0800, 6);      // UTF-8 names
    local.writeUInt16LE(8, 8);           // deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBytes, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);        // version made by
    central.writeUInt16LE(20, 6);        // version needed
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);   // where the local header starts
    centrals.push(central, nameBytes);

    offset += local.length + nameBytes.length + compressed.length;
  }

  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
};

// ---- build --------------------------------------------------------------------

export const build = ({ outDir = join(ROOT, 'dist'), date } = {}) => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
  if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) throw new Error(`manifest.json version "${manifest.version}" is not a valid Chrome version`);

  const files = collectFiles();
  const missing = manifestReferences(manifest).filter((ref) => !files.includes(ref));
  if (missing.length) throw new Error(`manifest.json refers to files that are not packed: ${missing.join(', ')}`);

  const stamp = date || (process.env.SOURCE_DATE_EPOCH ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000) : new Date());
  const zip = createZip(files.map((name) => ({ name, data: readFileSync(join(ROOT, name)) })), stamp);

  mkdirSync(outDir, { recursive: true });
  const zipName = `${NAME}-v${manifest.version}.zip`;
  const zipPath = join(outDir, zipName);
  writeFileSync(zipPath, zip);
  const sha256 = createHash('sha256').update(zip).digest('hex');
  writeFileSync(`${zipPath}.sha256`, `${sha256}  ${zipName}\n`);
  return { zipPath, zipName, sha256, version: manifest.version, files, bytes: statSync(zipPath).size };
};

/** Run directly (not imported by tests)? Compared as real paths, so junctions and symlinks work too. */
const isMain = (() => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  try {
    const result = build();
    console.log(`Built ${relative(ROOT, result.zipPath)} — ${result.files.length} files, ${(result.bytes / 1024).toFixed(1)} KB`);
    console.log(`SHA-256 ${result.sha256}`);
  } catch (error) {
    console.error(`Build failed: ${error.message}`);
    process.exit(1);
  }
}
