#!/usr/bin/env node
/**
 * check-syntax.mjs — parses every extension script and JSON file, so a typo
 * fails CI before anyone loads a broken build into Chrome.
 *
 *   node scripts/check-syntax.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? walk(path) : [path];
});

let failures = 0;
const files = [join(ROOT, 'manifest.json'), ...walk(join(ROOT, 'src'))];
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  try {
    if (file.endsWith('.json')) JSON.parse(source);
    else if (file.endsWith('.js')) new vm.Script(source, { filename: file }); // compiles without running
  } catch (error) {
    failures++;
    console.error(`${relative(ROOT, file)}: ${error.message}`);
  }
}
console.log(failures ? `${failures} file(s) failed to parse` : `All ${files.length} files parse.`);
process.exit(failures ? 1 : 0);
