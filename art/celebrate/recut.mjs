// Recut the celebration strips in public/celebrate so no sprite is clipped by its frame box.
//
// The boxes in frames.json were drawn by eye, and some are a pixel or two too tight (an arm, a foot,
// a sword trail, hair). For each frame this grows the box to take in sprite pixels that touch it
// (up to GROW pixels a side, never into the sheet's background colour), then rebuilds the strip
// with equal cells. Each frame keeps the place it had in the old strip (found by matching its
// pixels), so the moves' alignment doesn't change; the strip only gains the same padding around
// every frame, which JrpgMoves.tsx takes back with negative margins (STRIPS' pad). It prints the
// new STRIPS entries.
//
// Run from the repo root:  node art/celebrate/recut.mjs [strip ...]
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const DIR = 'art/celebrate/';
const OUT = 'public/celebrate/';
const GROW = 6;
const frames = JSON.parse(readFileSync(DIR + 'frames.json', 'utf8'));
const only = process.argv.slice(2);

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

async function raw(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

for (const [name, def] of Object.entries(frames)) {
  if (only.length && !only.includes(name)) continue;
  const sheet = await raw(DIR + def.sheet);
  const px = (x, y) => {
    const i = (y * sheet.w + x) * 4;
    return [sheet.data[i], sheet.data[i + 1], sheet.data[i + 2], sheet.data[i + 3]];
  };
  const key = def.key ? hex(def.key) : px(0, 0).slice(0, 3);
  const erased = (x, y) => (def.erase ?? []).some(([ex, ey, ew, eh]) => x >= ex && x < ex + ew && y >= ey && y < ey + eh);
  const isBg = (x, y) => {
    if (x < 0 || y < 0 || x >= sheet.w || y >= sheet.h || erased(x, y)) return true;
    const [r, g, b, a] = px(x, y);
    return a === 0 || (r === key[0] && g === key[1] && b === key[2]);
  };

  // grow each box while sprite pixels sit just outside an edge that touch pixels inside it
  const grown = def.frames.map(([x, y, w, h]) => {
    let [l, t, r, b] = [x, y, x + w - 1, y + h - 1];
    for (let changed = true; changed; ) {
      changed = false;
      // a sprite pixel inside the edge with one just outside it, straight or diagonal (sword trails)
      const edge = (cx, cy, nx, ny, sx, sy) => !isBg(cx, cy) && [-1, 0, 1].some((k) => !isBg(nx + k * sx, ny + k * sy));
      if (l > x - GROW) for (let yy = t; yy <= b; yy++) if (edge(l, yy, l - 1, yy, 0, 1)) { l--; changed = true; break; }
      if (r < x + w - 1 + GROW) for (let yy = t; yy <= b; yy++) if (edge(r, yy, r + 1, yy, 0, 1)) { r++; changed = true; break; }
      if (t > y - GROW) for (let xx = l; xx <= r; xx++) if (edge(xx, t, xx, t - 1, 1, 0)) { t--; changed = true; break; }
      if (b < y + h - 1 + GROW) for (let xx = l; xx <= r; xx++) if (edge(xx, b, xx, b + 1, 1, 0)) { b++; changed = true; break; }
    }
    return { x, y, w, h, l, t, r, b };
  });

  // where each frame sits in the old strip: the offset whose pixels match the sheet best
  const old = await raw(OUT + name + '.png');
  const n = def.frames.length;
  const cw = old.w / n;
  const ch = old.h;
  const place = grown.map((f, i) => {
    let best = { dx: 0, dy: 0, miss: Infinity };
    for (let dy = 0; dy + f.h <= ch; dy++)
      for (let dx = 0; dx + f.w <= cw; dx++) {
        let miss = 0;
        for (let yy = 0; yy < f.h && miss < best.miss; yy++)
          for (let xx = 0; xx < f.w; xx++) {
            const o = ((dy + yy) * old.w + i * cw + dx + xx) * 4;
            const bg = isBg(f.x + xx, f.y + yy);
            if (bg !== (old.data[o + 3] === 0)) miss++;
          }
        if (miss < best.miss) best = { dx, dy, miss };
      }
    return best;
  });

  // padding every cell needs so each grown frame fits where its old box was
  const pad = { l: 0, t: 0, r: 0, b: 0 };
  grown.forEach((f, i) => {
    const p = place[i];
    pad.l = Math.max(pad.l, f.x - f.l - p.dx);
    pad.t = Math.max(pad.t, f.y - f.t - p.dy);
    pad.r = Math.max(pad.r, f.r - (f.x + f.w - 1) - (cw - p.dx - f.w));
    pad.b = Math.max(pad.b, f.b - (f.y + f.h - 1) - (ch - p.dy - f.h));
  });
  const W = cw + pad.l + pad.r;
  const H = ch + pad.t + pad.b;
  if (!pad.l && !pad.t && !pad.r && !pad.b && grown.every((f) => f.l === f.x && f.t === f.y && f.r === f.x + f.w - 1 && f.b === f.y + f.h - 1)) {
    console.log(`${name}: nothing clipped`);
    continue;
  }

  const out = Buffer.alloc(W * n * H * 4);
  grown.forEach((f, i) => {
    const p = place[i];
    for (let yy = f.t; yy <= f.b; yy++)
      for (let xx = f.l; xx <= f.r; xx++) {
        if (isBg(xx, yy)) continue;
        const ox = i * W + pad.l + p.dx + (xx - f.x);
        const oy = pad.t + p.dy + (yy - f.y);
        const o = (oy * W * n + ox) * 4;
        const [r, g, b, a] = px(xx, yy);
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = b;
        out[o + 3] = a;
      }
  });
  await sharp(out, { raw: { width: W * n, height: H, channels: 4 } }).png({ compressionLevel: 9 }).toFile(OUT + name + '.png');
  console.log(`${name}: [${W}, ${H}, ${n}, [${pad.t}, ${pad.r}, ${pad.b}, ${pad.l}]]  (was ${cw}×${ch}; worst old match ${Math.max(...place.map((p) => p.miss))} px)`);
}
