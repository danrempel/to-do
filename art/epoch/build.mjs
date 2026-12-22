// Builds the Epoch theme's assets from the owner's two sheets in this folder:
//   windows.png → public/themes/epoch/<style>-frame.png (9-slice frame) and <style>-tile.png (fill)
//   font.png    → the hand cursor beside its glyph grid, printed as an SVG data URL for --cursor
//                 in src/themes/epoch.css
//
// Needs pngjs, which the app doesn't use, so it isn't in package.json. Run it from a folder that
// has it installed, giving the repo's path:
//   npm i pngjs && node <repo>/art/epoch/build.mjs <repo>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'tools.js'));
const { PNG } = require('pngjs');

const repo = process.argv[2];
if (!repo) throw new Error('usage: node build.mjs <repo>');
const here = path.join(repo, 'art', 'epoch');
const read = (f) => PNG.sync.read(fs.readFileSync(path.join(here, f)));

// ---------- windows ----------

// The eight kits on the right of windows.png, 88 px apart: 8×8 corners, 16×8 and 8×16 edges,
// a 32×32 fill tile. Ids must match EPOCH_WINDOWS in src/lib/theme.ts.
const STYLES = ['slate', 'bronze', 'indigo', 'stone', 'forest', 'wood', 'night', 'crimson'];
const sheet = read('windows.png');

function blit(dst, src, sx, sy, w, h, dx, dy) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = ((sy + y) * src.width + sx + x) * 4;
      const d = ((dy + y) * dst.width + dx + x) * 4;
      for (let k = 0; k < 4; k++) dst.data[d + k] = src.data[s + k];
    }
}

const out = path.join(repo, 'public', 'themes', 'epoch');
fs.mkdirSync(out, { recursive: true });
STYLES.forEach((id, i) => {
  const y = 16 + 88 * i;
  // the frame as one 32×32 9-slice image: corners 8, edges 16, the middle a piece of the fill
  const frame = new PNG({ width: 32, height: 32 });
  blit(frame, sheet, 288, y + 16, 16, 16, 8, 8);
  blit(frame, sheet, 272, y, 8, 8, 0, 0); // top left
  blit(frame, sheet, 296, y, 16, 8, 8, 0); // top
  blit(frame, sheet, 328, y, 8, 8, 24, 0); // top right
  blit(frame, sheet, 272, y + 24, 8, 16, 0, 8); // left
  blit(frame, sheet, 328, y + 24, 8, 16, 24, 8); // right
  blit(frame, sheet, 272, y + 56, 8, 8, 0, 24); // bottom left
  blit(frame, sheet, 296, y + 56, 16, 8, 8, 24); // bottom
  blit(frame, sheet, 328, y + 56, 8, 8, 24, 24); // bottom right
  fs.writeFileSync(path.join(out, `${id}-frame.png`), PNG.sync.write(frame));
  const tile = new PNG({ width: 32, height: 32 });
  blit(tile, sheet, 288, y + 16, 32, 32, 0, 0);
  fs.writeFileSync(path.join(out, `${id}-tile.png`), PNG.sync.write(tile));
});

// The theme's font is ChronoType by Caveras (src/assets/fonts/chronotype.woff2, converted from
// its archive's OTF), so font.png now only gives the cursor.
const font = read('font.png');

// ---------- cursor ----------

// the pointing hand beside the grid, 16×12 at (180, 429), every pixel but the green ground
{
  const [x0, y0, w, h] = [180, 429, 16, 12];
  const byColor = new Map();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * font.width + x0 + x) * 4;
      const [r, g, b] = [font.data[i], font.data[i + 1], font.data[i + 2]];
      if (g > 120 && r < 60 && b < 60) continue; // the sheet's green
      const hex = [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
      if (!byColor.has(hex)) byColor.set(hex, []);
      byColor.get(hex).push(`M${x} ${y}h1v1h-1z`);
    }
  const paths = [...byColor].map(([c, d]) => `%3Cpath fill='%23${c}' d='${d.join('')}'/%3E`).join('');
  console.log(
    `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='12' viewBox='0 0 16 12' shape-rendering='crispEdges'%3E${paths}%3C/svg%3E")`,
  );
}
console.error(`windows: ${STYLES.length} styles`);
