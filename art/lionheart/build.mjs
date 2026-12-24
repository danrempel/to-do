// Draws the Lionheart theme's window texture, after mockup.webp in this folder: brushed grey metal
// with ragged vertical streaks of mauve and olive. Writes public/themes/lionheart/metal.png, which
// tiles in both directions, and hand.png, the pointing-hand cursor redrawn from the same mockup.
// No packages needed: node art/lionheart/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const W = 384;
const H = 192;
const here = path.dirname(fileURLToPath(import.meta.url));

// a fixed seed, so rebuilding gives the same file
let seed = 8;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const BASE = [93, 89, 86];
const MAUVE = [8, -7, 3];
const OLIVE = [8, 6, -12];
// each streak: a mauve side and an olive side meeting at x along a ragged edge
const STREAKS = [
  { x: 74, w: 34, k: 1 },
  { x: 196, w: 30, k: 0.75 },
  { x: 310, w: 38, k: 0.9 },
];
const edges = STREAKS.map(() => Array.from({ length: H }, () => (rand() + rand() - 1) * 13));
const grain = Array.from({ length: H }, () => (rand() - 0.5) * 3);

const rows = [];
for (let y = 0; y < H; y++) {
  const row = Buffer.alloc(1 + W * 3); // the leading 0: no PNG filter
  let brush = 0;
  for (let x = 0; x < W; x++) {
    if (x % 6 === 0) brush = (rand() - 0.5) * 3; // short horizontal brush marks
    const c = BASE.map((v) => v + grain[y] + brush);
    STREAKS.forEach((s, i) => {
      let d = x - s.x - edges[i][y];
      d -= W * Math.round(d / W); // wrap, so the tile has no seam
      const t = Math.max(0, 1 - Math.abs(d) / s.w) * s.k;
      const tint = d < 0 ? MAUVE : OLIVE;
      for (let k = 0; k < 3; k++) c[k] += tint[k] * t;
    });
    for (let k = 0; k < 3; k++) row[1 + x * 3 + k] = Math.round(c[k] / 2) * 2; // fewer colors, smaller file
  }
  rows.push(row);
}

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(8 + body.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body) >>> 0, 4 + body.length);
  return out;
};
/** `rows` are the scan lines, each with its leading 0; `type` is 2 for RGB, 6 for RGBA. */
const png = (w, h, type, rows) => {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, type, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

// # is the outline, 1 to 5 the glove from shadow to light
const HAND = [
  '......................',
  '...##.###############.',
  '..#12#134555555555555#',
  '.#3531555555555555555#',
  '.#5554555555555555544#',
  '#3555555555555444333#.',
  '#55555555555542#####..',
  '#55555555555442#......',
  '#55555555555342#......',
  '#45434444555342#......',
  '#343233335441322#.....',
  '.#32#21135331#23#.....',
  '.#21#1125421##23#.....',
  '..##.##131##.#31#.....',
  '.......###....##......',
  '......................',
];
const SHADES = { '.': [0, 0, 0, 0], '#': [12, 11, 11, 255], 1: [124, 120, 120, 255], 2: [156, 152, 152, 255], 3: [186, 183, 183, 255], 4: [214, 212, 212, 255], 5: [240, 240, 240, 255] };

const out = path.join(here, '..', '..', 'public', 'themes', 'lionheart');
fs.mkdirSync(out, { recursive: true });
const save = (name, data) => {
  fs.writeFileSync(path.join(out, name), data);
  console.log(`${name} ${data.length} bytes`);
};
save('metal.png', png(W, H, 2, rows));
save('hand.png', png(HAND[0].length, HAND.length, 6, HAND.map((r) => Buffer.from([0, ...[...r].flatMap((c) => SHADES[c])]))));
