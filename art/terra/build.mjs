// Builds the Terra theme's assets from the files in this folder:
//   windows.png → public/themes/terra/<style>-frame.png (9-slice frame) and <style>-tile.png (fill)
//   final_fantasy_36_font.ttf (Veylon, CC BY 3.0) → src/assets/fonts/final-fantasy-36.woff2
// and prints the glove cursor as an SVG data URL for --cursor in src/themes/terra.css.
//
// Needs pngjs, fontkit, opentype.js and wawoff2, which the app doesn't use, so they aren't in
// package.json. Run it from a folder that has them installed, giving the repo's path:
//   npm i pngjs fontkit opentype.js wawoff2 && node <repo>/art/terra/build.mjs <repo>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'tools.js'));
const { PNG } = require('pngjs');
const fontkit = require('fontkit');
const opentype = require('opentype.js');
const { compress } = require('wawoff2');

const repo = process.argv[2];
if (!repo) throw new Error('usage: node build.mjs <repo>');
const sheet = PNG.sync.read(fs.readFileSync(path.join(repo, 'art', 'terra', 'windows.png')));
const GREEN = '0,184,0'; // the sheet's background

function blit(dst, sx, sy, w, h, dx, dy) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = ((sy + y) * sheet.width + sx + x) * 4;
      const d = ((dy + y) * dst.width + dx + x) * 4;
      for (let k = 0; k < 4; k++) dst.data[d + k] = sheet.data[s + k];
    }
}

// The eight styles at the bottom of the sheet, one 8 px strip each, 16 px apart from y 192: the top
// piece (x 0–31: corners and top edge), the side pieces (32–47: left and right edges), the bottom
// piece (64–95) and the fill (96–223: sixteen 8×8 tiles of a 32×32 pattern, row by row).
// Ids must match Terra's windowStyles in src/lib/theme.ts.
const STYLES = ['classic', 'iron', 'marble', 'oak', 'granite', 'earth', 'forest', 'moogle'];
const out = path.join(repo, 'public', 'themes', 'terra');
fs.mkdirSync(out, { recursive: true });

STYLES.forEach((id, k) => {
  const y = 192 + 16 * k;
  const tile = new PNG({ width: 32, height: 32 });
  for (let t = 0; t < 16; t++) blit(tile, 96 + t * 8, y, 8, 8, (t % 4) * 8, Math.floor(t / 4) * 8);
  fs.writeFileSync(path.join(out, `${id}-tile.png`), PNG.sync.write(tile));

  // the frame as one 32×32 9-slice image: corners 8, edges 16, the middle a piece of the fill
  const f = new PNG({ width: 32, height: 32 });
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) blit(f, 96 + (j * 4 + i) * 8, y, 8, 8, 8 + i * 8, 8 + j * 8);
  blit(f, 0, y, 8, 8, 0, 0); // top left
  blit(f, 8, y, 16, 8, 8, 0); // top
  blit(f, 24, y, 8, 8, 24, 0); // top right
  for (let j = 0; j < 2; j++) {
    blit(f, 32, y, 8, 8, 0, 8 + j * 8); // left
    blit(f, 40, y, 8, 8, 24, 8 + j * 8); // right
  }
  blit(f, 64, y, 8, 8, 0, 24); // bottom left
  blit(f, 72, y, 16, 8, 8, 24); // bottom
  blit(f, 88, y, 8, 8, 24, 24); // bottom right
  // The pixels outside a rounded corner come in the fill's color: clear them, but only where they
  // form a small notch (a frameless style's corner is texture and stays).
  const at = (x, yy) => (yy * 32 + x) * 4;
  for (const [cx, cy, dx, dy] of [[0, 0, 1, 1], [31, 0, -1, 1], [0, 31, 1, -1], [31, 31, -1, -1]]) {
    const c0 = f.data.slice(at(cx, cy), at(cx, cy) + 3).join();
    const notch = [];
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4 - j; i++) {
        const p = at(cx + dx * i, cy + dy * j);
        if (f.data.slice(p, p + 3).join() !== c0) break;
        notch.push(p);
      }
    if (notch.length <= 6) for (const p of notch) f.data[p + 3] = 0;
  }
  fs.writeFileSync(path.join(out, `${id}-frame.png`), PNG.sync.write(f));
});

// the glove at the top left, 16×12, without the shadow under it
{
  const byColor = new Map();
  for (let y = 0; y < 12; y++)
    for (let x = 0; x < 16; x++) {
      const i = (y * sheet.width + x) * 4;
      const rgb = [sheet.data[i], sheet.data[i + 1], sheet.data[i + 2]];
      if (rgb.join() === GREEN) continue;
      const hex = rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
      if (!byColor.has(hex)) byColor.set(hex, []);
      byColor.get(hex).push(`M${x} ${y}h1v1h-1z`);
    }
  const paths = [...byColor].map(([c, d]) => `%3Cpath fill='%23${c}' d='${d.join('')}'/%3E`).join('');
  console.log(
    `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='12' viewBox='0 0 16 12' shape-rendering='crispEdges'%3E${paths}%3C/svg%3E")`,
  );
}
// ---------- font ----------

// The TTF's character map points U+FFFF at a glyph past its last, so browsers reject the whole
// font. Rebuild it with a clean map: the same outlines (all straight lines), widths and metrics.
{
  const src = fontkit.openSync(path.join(repo, 'art', 'terra', 'final_fantasy_36_font.ttf'));
  const glyphs = [new opentype.Glyph({ name: '.notdef', advanceWidth: src.unitsPerEm / 2, path: new opentype.Path() })];
  for (const cp of src.characterSet) {
    const g = src.glyphForCodePoint(cp);
    // control characters (U+0000 is reserved) and the bad U+FFFF entry are left out
    if (cp < 0x20 || cp === 0xffff || !g || g.id === 0 || g.id >= src.numGlyphs) continue;
    const p = new opentype.Path();
    for (const c of g.path.commands) {
      if (c.command === 'moveTo') p.moveTo(c.args[0], c.args[1]);
      else if (c.command === 'lineTo') p.lineTo(c.args[0], c.args[1]);
      else if (c.command === 'closePath') p.close();
      else throw new Error(`unexpected ${c.command} in U+${cp.toString(16)}`);
    }
    glyphs.push(new opentype.Glyph({ name: `u${cp.toString(16)}`, unicode: cp, advanceWidth: g.advanceWidth, path: p }));
  }
  const font = new opentype.Font({
    familyName: 'Final Fantasy 3/6',
    styleName: 'Regular',
    // a PostScript name can't hold the slash or spaces
    postScriptName: 'FinalFantasy36-Regular',
    designer: 'Veylon',
    copyright: 'Copyright Veylon 2010',
    license: 'Creative Commons Attribution 3.0',
    licenseURL: 'http://creativecommons.org/licenses/by/3.0/',
    unitsPerEm: src.unitsPerEm,
    ascender: src.ascent,
    descender: src.descent,
    glyphs,
  });
  const woff2 = await compress(Buffer.from(font.toArrayBuffer()));
  fs.writeFileSync(path.join(repo, 'src', 'assets', 'fonts', 'final-fantasy-36.woff2'), woff2);
  console.error(`font: ${glyphs.length - 1} glyphs, ${woff2.length} bytes`);
}

console.error(`windows: ${STYLES.length} styles`);
