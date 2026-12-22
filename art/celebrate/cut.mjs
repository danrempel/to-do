// Cut celebration strips from the sheets in this folder into public/celebrate.
//
// Each named entry in frames.json becomes <name>.png: one row of equal cells, as wide and tall as
// its largest frame, with the sheet's background colour (its top-left pixel, or "key") made
// transparent. Frames sit centred across and on the cell's bottom edge (feet stay on one line), or
// centred both ways with "align": "center" (effects that grow from a point). It prints the STRIPS
// entry for JrpgMoves.tsx. The strips made before this script existed were cut by hand: name them
// only to replace them, and use recut.mjs to fix a clipped one in place.
//
// Run from the repo root:  node art/celebrate/cut.mjs <strip ...>
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const DIR = 'art/celebrate/';
const OUT = 'public/celebrate/';
const frames = JSON.parse(readFileSync(DIR + 'frames.json', 'utf8'));
const names = process.argv.slice(2);
if (!names.length) throw new Error('name the strips to cut, e.g. node art/celebrate/cut.mjs locke');

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

for (const name of names) {
  const def = frames[name];
  if (!def) throw new Error(`${name} is not in frames.json`);
  const { data, info } = await sharp(DIR + def.sheet).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const key = def.key ? hex(def.key) : [data[0], data[1], data[2]];
  const W = Math.max(...def.frames.map((f) => f[2]));
  const H = Math.max(...def.frames.map((f) => f[3]));
  const n = def.frames.length;
  const out = Buffer.alloc(W * n * H * 4);
  def.frames.forEach(([x, y, w, h], i) => {
    const ox = i * W + Math.floor((W - w) / 2);
    const oy = def.align === 'center' ? Math.floor((H - h) / 2) : H - h;
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const s = ((y + yy) * info.width + x + xx) * 4;
        if (data[s + 3] === 0 || (data[s] === key[0] && data[s + 1] === key[1] && data[s + 2] === key[2])) continue;
        const o = ((oy + yy) * W * n + ox + xx) * 4;
        data.copy(out, o, s, s + 4);
      }
  });
  await sharp(out, { raw: { width: W * n, height: H, channels: 4 } }).png({ compressionLevel: 9 }).toFile(OUT + name + '.png');
  console.log(`${name}: [${W}, ${H}, ${n}]`);
}
