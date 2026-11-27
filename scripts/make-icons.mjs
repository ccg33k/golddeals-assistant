#!/usr/bin/env node
/**
 * make-icons.mjs — draws the extension icon (a gold coin) as PNGs in icons/.
 *
 *   node scripts/make-icons.mjs
 *
 * The PNGs are committed, so this only needs re-running to change the design.
 * No dependencies: pixels are computed here and encoded with Node's zlib.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SIZES = [16, 32, 48, 128];
const SAMPLES = 4; // 4x4 supersampling per pixel for smooth edges

const GOLD_LIGHT = [247, 215, 116];
const GOLD_DARK = [201, 151, 28];
const RIM = [140, 102, 14];
const MARK = [156, 116, 19];

const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

/** Colour and coverage of one point, in a 1x1 square centred on (0.5, 0.5). */
const shade = (x, y) => {
  const dx = x - 0.5;
  const dy = y - 0.5;
  const r = Math.hypot(dx, dy);
  if (r > 0.47) return null;                                   // outside the coin
  if (r > 0.41) return RIM;                                    // outer rim
  // A simple gold bar in the middle: a trapezoid, wider at the bottom.
  const inBar = y > 0.4 && y < 0.62 && Math.abs(dx) < 0.13 + (y - 0.4) * 0.45;
  if (inBar) return MARK;
  if (r > 0.33 && r < 0.36) return mix(GOLD_DARK, RIM, 0.5);  // inner ring
  // Light from the top-left.
  const light = Math.min(1, Math.max(0, (Math.hypot(x - 0.35, y - 0.3)) / 0.55));
  return mix(GOLD_LIGHT, GOLD_DARK, light);
};

const render = (size) => {
  const pixels = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let red = 0, green = 0, blue = 0, hits = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const colour = shade((px + (sx + 0.5) / SAMPLES) / size, (py + (sy + 0.5) / SAMPLES) / size);
          if (!colour) continue;
          red += colour[0]; green += colour[1]; blue += colour[2]; hits++;
        }
      }
      const at = (py * size + px) * 4;
      if (hits) {
        pixels[at] = Math.round(red / hits);
        pixels[at + 1] = Math.round(green / hits);
        pixels[at + 2] = Math.round(blue / hits);
        pixels[at + 3] = Math.round((255 * hits) / (SAMPLES * SAMPLES));
      }
    }
  }
  return pixels;
};

// ---- PNG encoding -----------------------------------------------------------------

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

const chunk = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
};

const encodePng = (size, rgba) => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;  // bit depth
  header[9] = 6;  // RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); // filter byte 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

mkdirSync(join(ROOT, 'icons'), { recursive: true });
for (const size of SIZES) {
  const path = join(ROOT, 'icons', `icon-${size}.png`);
  writeFileSync(path, encodePng(size, render(size)));
  console.log(`wrote icons/icon-${size}.png`);
}
