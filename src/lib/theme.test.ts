import { describe, expect, it } from 'vitest';
import { DEFAULT_FADE, DEFAULT_PREFS, RETRO_ACCENT, SCHEME_BG, SCHEME_SOFT, accentVars, soundsFor, listColorsFor, gaugeFor, fontFor, windowStyleFor, crispFontSizes, SCHEMES, THEMES, confettiPalette, contrast, iconColor, mix, parsePrefs, presetTopColor, readBackground } from './theme';
import { LIST_COLORS } from './types';

describe('accent colors', () => {
  it('mixes colors', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#4f46e5', '#4f46e5', 0.3)).toBe('#4f46e5');
  });

  it('keeps already-readable colors unchanged', () => {
    expect(accentVars('#4f46e5', 'light')['--accent']).toBe('#4f46e5');
  });

  it('makes every list color readable in every scheme, including custom extremes', () => {
    for (const c of [...LIST_COLORS, '#ffff00', '#fafafa', '#000080', '#000000', '#ffffff']) {
      for (const scheme of ['light', 'dark', 'black'] as const) {
        const v = accentVars(c, scheme);
        expect(contrast(v['--accent'], SCHEME_BG[scheme]), `${c} in ${scheme}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(v['--accent'], v['--accent-text']), `${c} button text in ${scheme}`).toBeGreaterThanOrEqual(4.5);
        expect(v['--list-color']).toBe(c);
      }
    }
  });

  it('falls back to the default accent for junk', () => {
    expect(accentVars('red', 'light')['--accent']).toBe('#4f46e5');
  });
});

describe('theme preferences', () => {
  it('reads saved preferences and repairs bad values', () => {
    expect(parsePrefs({ mode: 'black', accent: '#10b981', listColors: false })).toEqual({
      mode: 'black',
      accent: '#10b981',
      listColors: false,
      quote: true,
      sounds: true,
      themeFont: true,
      windowStyles: {},
    });
    expect(parsePrefs({ mode: 'neon', accent: 'url(x)', listColors: 'yes' })).toEqual(DEFAULT_PREFS);
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
  });
});

describe('retro theme', () => {
  it('is a saved mode that older versions simply read as the default', () => {
    expect(parsePrefs({ mode: 'retro', accent: '#10b981', listColors: true }).mode).toBe('retro');
  });

  it('keeps its yellow readable and puts dark text on it', () => {
    const v = accentVars(RETRO_ACCENT, 'retro');
    expect(v['--accent']).toBe(RETRO_ACCENT);
    expect(contrast(v['--accent'], SCHEME_BG.retro)).toBeGreaterThanOrEqual(4.5);
    expect(v['--accent-text']).toBe('#11131a');
  });

  it('keeps list colors readable on its blue too', () => {
    for (const c of ['#4f46e5', '#1e3a8a', '#dc2626', '#000000']) {
      expect(contrast(accentVars(c, 'retro')['--accent'], SCHEME_BG.retro)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(iconColor(c, 'retro'), SCHEME_SOFT.retro)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('the theme registry', () => {
  it('lets a saved prefs file pick any theme', () => {
    for (const s of SCHEMES) expect(parsePrefs({ mode: s }).mode).toBe(s);
  });

  it("keeps each styled theme's own accent exactly, as readable on its background", () => {
    for (const s of SCHEMES) {
      const own = THEMES[s].style?.accent;
      if (!own) continue;
      expect(accentVars(own, s)['--accent']).toBe(own);
      expect(contrast(own, THEMES[s].bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('gives plain themes none of the styled features', () => {
    for (const s of SCHEMES.filter((x) => !THEMES[x].style)) {
      expect(gaugeFor(s)).toBe(false);
      expect(soundsFor(s, DEFAULT_PREFS)).toBe(false);
      expect(listColorsFor(s, DEFAULT_PREFS)).toBe(true);
    }
  });

  it('keeps list icons visible on light parchment windows', () => {
    for (const c of ['#4f46e5', '#facc15', '#22c55e', '#ffffff']) {
      expect(contrast(iconColor(c, 'parchment'), SCHEME_SOFT.parchment)).toBeGreaterThanOrEqual(3);
    }
  });

  it("shows a theme's own font unless turned off, and only in themes that have one", () => {
    expect(fontFor('retro', DEFAULT_PREFS)).toBe(true);
    expect(fontFor('parchment', DEFAULT_PREFS)).toBe(true);
    expect(fontFor('terra', DEFAULT_PREFS)).toBe(true);
    expect(fontFor('parchment', { ...DEFAULT_PREFS, themeFont: false })).toBe(false);
    for (const s of ['light', 'dark', 'black', 'steel'] as const) expect(fontFor(s, DEFAULT_PREFS)).toBe(false);
  });

  it('keeps the theme font on for prefs saved before the setting existed', () => {
    expect(parsePrefs({ mode: 'retro', sounds: true }).themeFont).toBe(true);
    expect(parsePrefs({ mode: 'retro', themeFont: false }).themeFont).toBe(false);
  });

  it('shows the chosen window style, falling back to the first for unknown or missing choices', () => {
    expect(windowStyleFor('epoch', DEFAULT_PREFS)).toBe('slate');
    expect(windowStyleFor('terra', DEFAULT_PREFS)).toBe('classic');
    expect(windowStyleFor('terra', { ...DEFAULT_PREFS, windowStyles: { epoch: 'wood', terra: 'moogle' } })).toBe('moogle');
    expect(windowStyleFor('epoch', { ...DEFAULT_PREFS, windowStyles: { epoch: 'wood' } })).toBe('wood');
    expect(windowStyleFor('epoch', { ...DEFAULT_PREFS, windowStyles: { epoch: 'gone' } })).toBe('slate');
    expect(windowStyleFor('retro', { ...DEFAULT_PREFS, windowStyles: { retro: 'wood' } })).toBeUndefined();
  });

  it('keeps window style choices only for known themes, and as strings', () => {
    expect(parsePrefs({ windowStyles: { epoch: 'wood', neon: 'x', retro: 3 } }).windowStyles).toEqual({ epoch: 'wood' });
    expect(parsePrefs({ windowStyles: 'wood' }).windowStyles).toEqual({});
    expect(parsePrefs({ mode: 'epoch' }).windowStyles).toEqual({});
  });

  it('gives Retro its gauge and sounds', () => {
    expect(gaugeFor('retro')).toBe(true);
    expect(THEMES.retro.style?.sounds?.check).toMatch(/\.wav$/);
  });
});

describe('list colors', () => {
  it('take over inside a list, except in Retro, which keeps its yellow', () => {
    expect(listColorsFor('dark', DEFAULT_PREFS)).toBe(true);
    expect(listColorsFor('light', { ...DEFAULT_PREFS, listColors: false })).toBe(false);
    expect(listColorsFor('retro', DEFAULT_PREFS)).toBe(false);
  });
});

describe('menu sounds', () => {
  it('play only in themes with sounds (Retro, Epoch, Terra), and can be turned off there', () => {
    expect(soundsFor('retro', DEFAULT_PREFS)).toBe(true);
    expect(soundsFor('retro', { ...DEFAULT_PREFS, sounds: false })).toBe(false);
    for (const s of ['light', 'dark', 'black'] as const) expect(soundsFor(s, DEFAULT_PREFS)).toBe(false);
    expect(soundsFor('epoch', DEFAULT_PREFS)).toBe(true);
    expect(THEMES.terra.style?.sounds).toEqual(THEMES.retro.style?.sounds);
    expect(soundsFor('epoch', { ...DEFAULT_PREFS, sounds: false })).toBe(false);
  });

  it('are on for prefs saved before the setting existed', () => {
    expect(parsePrefs({ mode: 'retro', accent: '#10b981', listColors: true, quote: true }).sounds).toBe(true);
    expect(parsePrefs({ mode: 'retro', sounds: false }).sounds).toBe(false);
  });
});

describe('list backgrounds', () => {
  it('reads presets and photos', () => {
    expect(readBackground({ kind: 'preset', preset: 'aurora' })).toEqual({ kind: 'preset', preset: 'aurora' });
    expect(readBackground({ kind: 'image', attachmentId: 'A', fade: 30 })).toEqual({ kind: 'image', attachmentId: 'A', fade: 30 });
  });

  it('treats missing, unknown or malformed backgrounds safely (older and newer versions)', () => {
    expect(readBackground(undefined)).toBeNull();
    expect(readBackground({ kind: 'preset', preset: 'from-a-newer-version' })).toBeNull();
    expect(readBackground({ kind: 'video', url: 'x' })).toBeNull();
    expect(readBackground({ kind: 'image' })).toBeNull();
    expect(readBackground({ kind: 'image', attachmentId: 'A', fade: 500 })).toEqual({
      kind: 'image',
      attachmentId: 'A',
      fade: DEFAULT_FADE,
    });
  });
});

describe('status bar color for patterns', () => {
  it('is tinted with the list color, more strongly for washes than dots, and stronger in dark mode', () => {
    const wash = presetTopColor('wash', '#ec4899', 'light');
    const dots = presetTopColor('dots', '#ec4899', 'light');
    expect(contrast(wash, SCHEME_BG.light)).toBeGreaterThan(contrast(dots, SCHEME_BG.light));
    expect(dots).not.toBe(SCHEME_BG.light);
    expect(contrast(presetTopColor('wash', '#ec4899', 'dark'), SCHEME_BG.dark)).toBeGreaterThan(1.2);
    expect(presetTopColor('wash', 'junk', 'light')).toBe(presetTopColor('wash', '#4f46e5', 'light'));
  });
});

describe('iconColor', () => {
  it('keeps colors that already stand out, and adjusts the rest to 3:1 on the sidebar', () => {
    expect(iconColor('#4f46e5', 'light')).toBe('#4f46e5');
    expect(iconColor('#0ea5e9', 'light')).not.toBe('#0ea5e9'); // light blue is too faint on the light sidebar
    for (const scheme of ['light', 'dark', 'black'] as const) {
      for (const c of ['#4f46e5', '#fde047', '#1e293b', '#ffffff', '#000000', '#64748b', 'not a color']) {
        expect(contrast(iconColor(c, scheme), SCHEME_SOFT[scheme])).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('confettiPalette', () => {
  it('starts with the accent and adds five colors around the wheel', () => {
    const p = confettiPalette('#4f46e5', 'light');
    expect(p).toHaveLength(6);
    expect(p[0]).toBe('#4f46e5');
    expect(new Set(p).size).toBe(6);
    for (const c of p) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('follows the accent and the scheme', () => {
    expect(confettiPalette('#ea580c', 'light')).not.toEqual(confettiPalette('#0d9488', 'light'));
    // lighter pieces in the dark
    expect(contrast(confettiPalette('#4f46e5', 'dark')[3], SCHEME_BG.dark)).toBeGreaterThan(contrast(confettiPalette('#4f46e5', 'light')[3], SCHEME_BG.dark));
  });

  it('falls back to the default accent for anything that is not a hex color', () => {
    expect(confettiPalette('rgb(1, 2, 3)', 'light')).toEqual(confettiPalette(DEFAULT_PREFS.accent, 'light'));
  });
});

describe('crisp pixel fonts', () => {
  const terra = { grid: 16, cap: 8 };
  const retro = { grid: 8, cap: 7 };
  const fonts = SCHEMES.flatMap((s) => (THEMES[s].style?.fontPixels ? [THEMES[s].style!.fontPixels!] : []));
  const wholeDevicePixels = (size: number, dpr: number, grid: number) => {
    const k = (size * dpr) / grid;
    return Math.abs(k - Math.round(k)) < 1e-9;
  };

  it('is set for every theme with its own font', () => {
    for (const s of SCHEMES) expect(!!THEMES[s].style?.fontPixels).toBe(!!THEMES[s].style?.font);
  });

  it('gives every size whole device pixels per font pixel, on common screens', () => {
    for (const font of fonts) {
      for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.25, 2.625, 2.75, 3, 3.5]) {
        for (const v of Object.values(crispFontSizes(dpr, font))) expect(wholeDevicePixels(v, dpr, font.grid)).toBe(true);
      }
    }
  });

  it('keeps titles larger than body text, and small text no larger', () => {
    for (const font of fonts) {
      for (const dpr of [1, 1.25, 1.5, 2, 2.625, 3]) {
        const { small, body, title } = crispFontSizes(dpr, font);
        expect(title).toBeGreaterThan(body);
        expect(small).toBeLessThanOrEqual(body);
      }
    }
  });

  it('picks the sizes nearest the targets', () => {
    // 1.5×: 2 device px per font pixel for body text (21.3 px), 3 for titles (32 px)
    expect(crispFontSizes(1.5, terra)).toEqual({ small: 32 / 1.5, body: 32 / 1.5, title: 32 });
    // 3×: small 3, body 4, title 6 device px per font pixel
    expect(crispFontSizes(3, terra)).toEqual({ small: 16, body: 64 / 3, title: 32 });
    // Press Start 2P's capitals are 7 of its 8 pixels: at 3×, body text is 4 device px per font pixel
    expect(crispFontSizes(3, retro)).toEqual({ small: 8, body: 32 / 3, title: 16 });
  });

  it('aims at a font\'s own capital heights when it gives some', () => {
    const lionheart = THEMES.lionheart.style!.fontPixels!;
    // 2×: capitals 14 px tall; the usual targets would pick 1 device px per font pixel, 7 px tall
    expect(crispFontSizes(2, lionheart)).toEqual({ small: 25, body: 25, title: 37.5 });
    expect(crispFontSizes(2, { grid: 25, cap: 14 }).body).toBe(12.5);
  });

  it('treats a missing or odd density as 1×', () => {
    expect(crispFontSizes(0, terra)).toEqual(crispFontSizes(1, terra));
    expect(crispFontSizes(Number.NaN, terra)).toEqual(crispFontSizes(1, terra));
  });
});
