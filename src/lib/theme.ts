/**
 * Appearance: the theme (System, a plain scheme or a styled theme like Retro), the accent color,
 * and per-list colors.
 *
 * Preferences live in localStorage, on this device only: they hold no task content, they can
 * differ per device (say, dark on the phone), and the theme can apply before the vault is
 * unlocked. List colors and backgrounds are part of each (encrypted, synced) list instead.
 */
import { useSyncExternalStore } from 'react';

// ---------- the themes ----------
//
// Every theme is described here once. A plain one is only colors (styles.css: :root.dark,
// :root.black…). A styled one also has a look of its own in src/themes/<id>.css and the
// features below; code asks about features (gaugeFor, soundsFor…), never about a theme's name.

export const SCHEMES = ['light', 'dark', 'black', 'retro', 'steel', 'parchment', 'epoch', 'terra', 'lionheart'] as const;
/** The theme actually shown (System resolved to light or dark); also its class on <html>. */
export type Scheme = (typeof SCHEMES)[number];
export type ThemeMode = 'system' | Scheme;

/** What a styled theme brings besides its colors. */
export interface ThemeStyle {
  /** Its own accent, used in place of the chosen one and of list colors (list icons keep theirs). */
  accent: string;
  /** Panels drawn as separate windows with a cursor beside the current item: src/themes/windows.css,
   *  shaped by the theme's --win-* variables. */
  windows: boolean;
  /** A gauge of how much of My Day or Today is done. */
  gauge: boolean;
  /** Clips played when checking and unchecking a task (Settings → Sound turns them off). */
  sounds?: { check: string; uncheck: string };
  /** Its own font's name, for Settings. The theme's font rules sit under html.theme-font, which is
   *  set only while Settings → Theme's font switch is on, so turning it off gives the app's font. */
  font?: string;
  /** Window art to choose from in Settings, the first being the default. The chosen id is set as
   *  <html data-win="…">, which the theme's CSS reads; the choice is kept per device. */
  windowStyles?: readonly { id: string; label: string }[];
  /** For a pixel font: its pixels per em (`grid`) and the height of its capitals in font pixels
   *  (`cap`). Text then snaps to sizes where each font pixel covers a whole number of screen
   *  pixels (crispFontSizes), so its edges stay sharp; html.crisp-font. */
  fontPixels?: FontPixels;
}

export interface FontPixels {
  grid: number;
  cap: number;
  /** Capital heights to aim at, in CSS px, for a font that needs others than CRISP_CAPS. */
  caps?: { small: number; body: number; title: number };
}

export interface ThemeDef {
  label: string;
  /** Dark ground: the .dark rules apply, and colors are lightened rather than darkened for contrast. */
  dark: boolean;
  /** The page background and the sidebar; keep in step with --bg and --bg-soft in the CSS. */
  bg: string;
  soft: string;
  /** The menu drawer's ground on phones, where it isn't `soft` (the status bar matches it). */
  drawer?: string;
  /** For Settings, shown while the theme is chosen. */
  description: string;
  style?: ThemeStyle;
}

export const THEMES: Record<Scheme, ThemeDef> = {
  light: {
    label: 'Light',
    dark: false,
    bg: '#ffffff',
    soft: '#f6f7f9',
    description: 'Light is a bright theme with dark text on a white background.',
  },
  dark: {
    label: 'Dark',
    dark: true,
    bg: '#15171c',
    soft: '#1c1f26',
    description: 'Dark is a dim theme with light text on a charcoal background, easier on the eyes at night.',
  },
  black: {
    label: 'Black',
    dark: true,
    bg: '#000000',
    soft: '#0b0c0f',
    description:
      'Black is a dark theme with a true-black background, which looks crisp and saves battery on most phone screens.',
  },
  retro: {
    label: 'Retro',
    dark: true,
    bg: '#0b1236',
    soft: '#16247a',
    description:
      'Retro is a 16-bit RPG look: blue menu windows, a pixel font, a yellow cursor and a progress gauge in My Day and Today. It uses its own yellow in place of the accent color and list colors.',
    style: {
      accent: '#ffe45c', // a menu-cursor yellow
      windows: true,
      gauge: true,
      sounds: { check: '/themes/retro/check.wav', uncheck: '/themes/retro/uncheck.wav' },
      font: 'Press Start 2P',
      fontPixels: { grid: 8, cap: 7 },
    },
  },
  steel: {
    label: 'Steel',
    dark: true,
    bg: '#101318',
    soft: '#1a1f27',
    description:
      'Steel is a late-90s RPG menu look: brushed steel windows with a thin bevel, a white cursor and a progress gauge in My Day and Today. It uses its own pale cyan in place of the accent color and list colors.',
    style: {
      accent: '#9fd8ff', // a pale cyan for the cursor and highlights
      windows: true,
      gauge: true,
    },
  },
  parchment: {
    label: 'Parchment',
    dark: false,
    // the parchment, not the stone ground: text, dialogs and the accent sit on it
    bg: '#e9dbb3',
    soft: '#e9dbb3',
    description:
      'Parchment is a strategy-RPG menu look: cream parchment windows framed in dark brown over stone tiles, a pixel font, a white pointing-hand cursor and a green progress gauge in My Day and Today. It uses its own deep blue in place of the accent color and list colors.',
    style: {
      accent: '#2b4c8c', // a deep blue that reads on parchment
      windows: true,
      gauge: true,
      font: 'Altima',
      fontPixels: { grid: 16, cap: 8 },
    },
  },
  epoch: {
    label: 'Epoch',
    dark: true,
    bg: '#050608',
    // icons are checked against the window fills, which are dark but not black
    soft: '#3a3530',
    description:
      'Epoch is a 16-bit RPG look: textured, framed windows in a style you pick below, a pixel font, a white pointing-hand cursor and a gold progress gauge in My Day and Today. It uses its own gold in place of the accent color and list colors.',
    style: {
      accent: '#f8d870', // a pale gold that reads on every window fill
      windows: true,
      gauge: true,
      // one clip, the owner's own, for checking and unchecking alike
      sounds: { check: '/themes/epoch/check.wav', uncheck: '/themes/epoch/check.wav' },
      font: 'ChronoType',
      fontPixels: { grid: 16, cap: 8 },
      // cut by art/epoch/build.mjs into public/themes/epoch/<id>-frame.png and <id>-tile.png
      windowStyles: [
        { id: 'slate', label: 'Slate' },
        { id: 'bronze', label: 'Bronze' },
        { id: 'indigo', label: 'Indigo' },
        { id: 'stone', label: 'Stone' },
        { id: 'forest', label: 'Forest' },
        { id: 'wood', label: 'Wood' },
        { id: 'night', label: 'Night' },
        { id: 'crimson', label: 'Crimson' },
      ],
    },
  },
  terra: {
    label: 'Terra',
    dark: true,
    bg: '#06081a',
    // icons are checked against the window fills, from the flat blue to the textured ones
    soft: '#34364a',
    description:
      'Terra is a 16-bit RPG look: framed windows in a style you pick below, a pixel font, a white glove cursor, a gold progress gauge in My Day and Today, and menu sounds. It uses its own pale gold in place of the accent color and list colors.',
    style: {
      accent: '#ffe9a0', // a pale gold that reads on every window fill
      windows: true,
      gauge: true,
      // Retro's clips
      sounds: { check: '/themes/retro/check.wav', uncheck: '/themes/retro/uncheck.wav' },
      font: 'Final Fantasy 3/6',
      fontPixels: { grid: 16, cap: 8 },
      // cut by art/terra/build.mjs into public/themes/terra/<id>-frame.png and <id>-tile.png
      windowStyles: [
        { id: 'classic', label: 'Classic' },
        { id: 'iron', label: 'Iron' },
        { id: 'marble', label: 'Marble' },
        { id: 'oak', label: 'Oak' },
        { id: 'granite', label: 'Granite' },
        { id: 'earth', label: 'Earth' },
        { id: 'forest', label: 'Forest' },
        { id: 'moogle', label: 'Moogle' },
      ],
    },
  },
  lionheart: {
    label: 'Lionheart',
    dark: true,
    bg: '#0d0d0d',
    // icons are checked against the metal windows, not the black between them
    soft: '#5d5956',
    drawer: '#0d0d0d',
    description:
      'Lionheart is a late-90s RPG menu look: brushed metal windows with a bevelled edge and small black labels, a tall pixel font, a pointing-hand cursor and a yellow progress gauge in My Day and Today. Lists show as squares of their color in the menu. It uses its own yellow in place of the accent color and list colors.',
    style: {
      accent: '#f8ee30', // the menu yellow of the mockup (art/lionheart)
      windows: true,
      gauge: true,
      font: 'VT323',
      // narrow letters 14 font pixels tall: at the usual targets they would come out tiny on 2× screens
      fontPixels: { grid: 25, cap: 14, caps: { small: 11, body: 12, title: 16 } },
    },
  },
};

/** Retro's own accent (kept as a name for tests and older code). */
export const RETRO_ACCENT = THEMES.retro.style!.accent;

export interface ThemePrefs {
  mode: ThemeMode;
  /** The app-wide accent color (#rrggbb), used outside lists or when list colors are off. */
  accent: string;
  /** Inside a list, use the list's color for the accent and a soft tint. */
  listColors: boolean;
  /** Show the daily quote in My Day. */
  quote: boolean;
  /** In a theme with sounds (Retro, Epoch), play them when checking and unchecking tasks. */
  sounds: boolean;
  /** In a theme with its own font (Retro, Parchment), use it; off gives the app's usual font. */
  themeFont: boolean;
  /** The window style chosen per theme that offers some (ThemeStyle.windowStyles), by theme id. */
  windowStyles: Partial<Record<Scheme, string>>;
}

export const DEFAULT_ACCENT = '#4f46e5';
export const DEFAULT_PREFS: ThemePrefs = { mode: 'system', accent: DEFAULT_ACCENT, listColors: true, quote: true, sounds: true, themeFont: true, windowStyles: {} };

/** Page backgrounds and sidebars per theme, from THEMES. */
export const SCHEME_BG = Object.fromEntries(SCHEMES.map((s) => [s, THEMES[s].bg])) as Record<Scheme, string>;
export const SCHEME_SOFT = Object.fromEntries(SCHEMES.map((s) => [s, THEMES[s].soft])) as Record<Scheme, string>;

// ---------- colors (pure) ----------

type Rgb = [number, number, number];

export function isHexColor(s: unknown): s is string {
  return typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
}

function parse(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function format([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
}

/** `a` blended toward `b`; t = 0 gives a, 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  return format([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as Rgb);
}

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = parse(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return format([f(0), f(8), f(4)]);
}

/**
 * Celebration confetti that suits the accent: the accent itself plus five colors spaced evenly
 * around the color wheel from it, equally vivid, lighter in the dark schemes so they show.
 */
export function confettiPalette(accent: string, scheme: Scheme): string[] {
  const base = isHexColor(accent) ? accent : DEFAULT_ACCENT;
  const [h, s] = toHsl(base);
  const sat = Math.min(Math.max(s, 0.65), 0.85);
  const l = THEMES[scheme].dark ? 0.64 : 0.54;
  return [base, ...[60, 120, 180, 240, 300].map((d) => fromHsl(h + d, sat, l))];
}

/** WCAG relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The CSS variables that make `color` the accent in a scheme. Any color stays usable: it is
 * darkened (light mode) or lightened (dark modes) just enough to read well on the background
 * and to carry button text, so a pale yellow or a deep navy list still looks right.
 */
export function accentVars(color: string, scheme: Scheme): Record<string, string> {
  const base = isHexColor(color) ? color : DEFAULT_ACCENT;
  const bg = SCHEME_BG[scheme];
  const dark = THEMES[scheme].dark;
  const toward = dark ? '#ffffff' : '#000000';
  const text = dark ? '#11131a' : '#ffffff'; // text on accent-colored buttons
  const readable = (c: string) => contrast(c, bg) >= 4.5 && contrast(c, text) >= 4.5;
  let accent = base;
  for (let t = 0.05; !readable(accent) && t <= 1.001; t += 0.05) accent = mix(base, toward, t);
  return {
    '--accent': accent,
    '--accent-soft': mix(bg, accent, dark ? 0.22 : 0.12),
    '--accent-text': text,
    '--list-color': base,
  };
}

/**
 * A list's color for its icon: lightened (dark modes) or darkened (light mode) just enough to
 * stand out at 3:1 against the sidebar, as line icons need, so a navy list stays visible in
 * the dark and a pale yellow one in the light. The list's own color is unchanged.
 */
export function iconColor(color: string, scheme: Scheme): string {
  const base = isHexColor(color) ? color : DEFAULT_ACCENT;
  const bg = SCHEME_SOFT[scheme];
  const toward = THEMES[scheme].dark ? '#ffffff' : '#000000';
  let out = base;
  for (let t = 0.05; contrast(out, bg) < 3 && t <= 1.001; t += 0.05) out = mix(base, toward, t);
  return out;
}

// ---------- preferences ----------

const KEY = 'todo-theme';

/** Only string choices for known themes; anything else is dropped. */
function parseWindowStyles(raw: unknown): ThemePrefs['windowStyles'] {
  if (!raw || typeof raw !== 'object') return {};
  const out: ThemePrefs['windowStyles'] = {};
  for (const s of SCHEMES) {
    const v = (raw as Record<string, unknown>)[s];
    if (typeof v === 'string') out[s] = v;
  }
  return out;
}

export function parsePrefs(raw: unknown): ThemePrefs {
  if (!raw || typeof raw !== 'object') return DEFAULT_PREFS;
  const p = raw as Partial<Record<keyof ThemePrefs, unknown>>;
  return {
    mode: (['system', ...SCHEMES] as const).find((m) => m === p.mode) ?? DEFAULT_PREFS.mode,
    accent: isHexColor(p.accent) ? p.accent : DEFAULT_PREFS.accent,
    listColors: typeof p.listColors === 'boolean' ? p.listColors : DEFAULT_PREFS.listColors,
    quote: typeof p.quote === 'boolean' ? p.quote : DEFAULT_PREFS.quote,
    sounds: typeof p.sounds === 'boolean' ? p.sounds : DEFAULT_PREFS.sounds,
    themeFont: typeof p.themeFont === 'boolean' ? p.themeFont : DEFAULT_PREFS.themeFont,
    windowStyles: parseWindowStyles(p.windowStyles),
  };
}

function load(): ThemePrefs {
  try {
    return parsePrefs(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return DEFAULT_PREFS;
  }
}

const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
let prefs: ThemePrefs = typeof localStorage === 'undefined' ? DEFAULT_PREFS : load();
let snapshot = { prefs, scheme: resolveScheme(prefs.mode) };
const listeners = new Set<() => void>();

function resolveScheme(mode: ThemeMode): Scheme {
  if (mode === 'system') return darkQuery?.matches ? 'dark' : 'light';
  return mode;
}

function changed() {
  snapshot = { prefs, scheme: resolveScheme(prefs.mode) };
  applyTheme();
  for (const l of listeners) l();
}

export function setThemePrefs(patch: Partial<ThemePrefs>) {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // storage full or blocked: the change still applies until the app closes
  }
  changed();
}

/** The accent in use outside lists: the chosen one, or a styled theme's own. */
export function appAccent(): string {
  return THEMES[snapshot.scheme].style?.accent ?? prefs.accent;
}

/** Whether a list's color takes over the accent and tint inside it. A styled theme keeps its own accent
 *  everywhere (list icons keep their colors), since a lavender or green cursor would break its look. */
export function listColorsFor(scheme: Scheme, p: ThemePrefs): boolean {
  return p.listColors && !THEMES[scheme].style;
}

/** Whether checking a task plays a sound: the theme has some, and Settings → Sound is on. */
export function soundsFor(scheme: Scheme, p: ThemePrefs): boolean {
  return !!THEMES[scheme].style?.sounds && p.sounds;
}

/** Whether the theme's own font is shown: it has one, and Settings → Theme's font switch is on. */
/** The window style shown in a theme: the saved choice while the theme still offers it, else its first;
 *  undefined for a theme without any. */
export function windowStyleFor(scheme: Scheme, p: ThemePrefs): string | undefined {
  const offered = THEMES[scheme].style?.windowStyles;
  if (!offered?.length) return undefined;
  const chosen = p.windowStyles[scheme];
  return offered.some((w) => w.id === chosen) ? chosen : offered[0].id;
}

/** Capital height in CSS px aimed at for each text size, the same for every pixel font, so they
 *  read at about the size they had before snapping (and that the usual font has). */
const CRISP_CAPS = { small: 8, body: 10, title: 15 } as const;

/**
 * Text sizes for a pixel font drawn on `grid` pixels per em with capitals `cap` pixels tall, on a
 * screen with `dpr` device pixels
 * per CSS px: each is the size nearest its target where one font pixel is a whole number of device
 * pixels, so the browser has no fractional edges to blur. Titles always end up larger than body
 * text, and small text never larger.
 */
export function crispFontSizes(dpr: number, { grid, cap, caps = CRISP_CAPS }: FontPixels): { small: number; body: number; title: number } {
  const d = dpr > 0 && Number.isFinite(dpr) ? dpr : 1;
  // device pixels per font pixel, nearest the target
  const steps = (capPx: number) => Math.max(1, Math.round((capPx / cap) * d));
  const body = steps(caps.body);
  const small = Math.min(steps(caps.small), body);
  const title = Math.max(steps(caps.title), body + 1);
  const size = (k: number) => (grid * k) / d;
  return { small: size(small), body: size(body), title: size(title) };
}

export function fontFor(scheme: Scheme, p: ThemePrefs): boolean {
  return !!THEMES[scheme].style?.font && p.themeFont;
}

/** The current theme's clips, when they should play. */
export function themeSounds(): ThemeStyle['sounds'] | undefined {
  return soundsFor(snapshot.scheme, prefs) ? THEMES[snapshot.scheme].style?.sounds : undefined;
}

/** Whether My Day and Today show the done gauge. */
export function gaugeFor(scheme: Scheme): boolean {
  return !!THEMES[scheme].style?.gauge;
}

/** Current preferences plus the scheme actually shown (System resolved to light or dark). */
export function useTheme() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

/** Set the page's scheme classes and accent. Call once at startup; it then follows changes. */
export function applyTheme() {
  const root = document.documentElement;
  const { scheme } = snapshot;
  const def = THEMES[scheme];
  // 'dark' marks every dark ground (the .dark rules); each theme also has its own class
  root.classList.toggle('dark', def.dark);
  for (const s of SCHEMES) if (s !== 'dark') root.classList.toggle(s, s === scheme);
  root.classList.toggle('windows', !!def.style?.windows);
  root.classList.toggle('theme-font', fontFor(scheme, prefs));
  applyCrispFont(fontFor(scheme, prefs) ? def.style?.fontPixels : undefined);
  const win = windowStyleFor(scheme, prefs);
  if (win) root.dataset.win = win;
  else delete root.dataset.win;
  for (const [k, v] of Object.entries(accentVars(appAccent(), scheme))) root.style.setProperty(k, v);
  refreshBar();
}

// The screen's pixel density changes with browser zoom and when the window moves to another
// monitor; a media query on the current density fires when it does.
let crispFont: FontPixels | undefined;
let densityQuery: MediaQueryList | null = null;
function applyCrispFont(font: FontPixels | undefined) {
  crispFont = font;
  const root = document.documentElement;
  root.classList.toggle('crisp-font', !!font);
  densityQuery?.removeEventListener('change', onDensityChange);
  densityQuery = null;
  if (!font) {
    for (const k of ['small', 'body', 'title']) root.style.removeProperty(`--crisp-${k}`);
    return;
  }
  const dpr = window.devicePixelRatio || 1;
  for (const [k, v] of Object.entries(crispFontSizes(dpr, font))) root.style.setProperty(`--crisp-${k}`, `${v}px`);
  if (typeof matchMedia === 'function') {
    densityQuery = matchMedia(`(resolution: ${dpr}dppx)`);
    densityQuery.addEventListener('change', onDensityChange);
  }
}
function onDensityChange() {
  applyCrispFont(crispFont);
}

// ---------- status bar (Android) and title bar (installed app on Windows) ----------
//
// Both take their color from <meta name="theme-color">. It should match whatever is at the top
// of the screen: the screen's own color, or an overlay covering it (an open task on a phone,
// a full-screen dialog, the menu, the photo viewer). The newest overlay wins.

type BarColor = (scheme: Scheme) => string;
let screenBar: string | null = null;
const overlays: BarColor[] = [];

function refreshBar() {
  const { scheme } = snapshot;
  const color = overlays.length ? overlays[overlays.length - 1](scheme) : (screenBar ?? SCHEME_BG[scheme]);
  // index.html starts with one tag per system scheme; from here on a single tag follows the theme
  const tags = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  let meta = tags.shift();
  for (const extra of tags) extra.remove();
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.removeAttribute('media');
  if (meta.content !== color) meta.content = color;
}

/** The color at the top of the current screen; null for the plain background. */
export function setScreenBarColor(color: string | null) {
  screenBar = color;
  refreshBar();
}

/** While an overlay covers the top of the screen, use its color. Returns a function to remove it. */
export function coverBar(color: BarColor): () => void {
  overlays.push(color);
  refreshBar();
  return () => {
    const i = overlays.lastIndexOf(color);
    if (i >= 0) overlays.splice(i, 1);
    refreshBar();
  };
}

export const barColors = {
  page: (s: Scheme) => SCHEME_BG[s],
  sidebar: (s: Scheme) => THEMES[s].drawer ?? SCHEME_SOFT[s],
  /** the photo viewer: .lightbox's 88% black over the page */
  viewer: (s: Scheme) => mix(SCHEME_BG[s], '#000000', 0.88),
  /** a bottom sheet's backdrop: .modal-backdrop's 45% slate over the page */
  dim: (s: Scheme) => mix(SCHEME_BG[s], '#0f172a', 0.45),
};

darkQuery?.addEventListener('change', () => prefs.mode === 'system' && changed());

// ---------- list backgrounds ----------

/** Patterns drawn from the list's color (CSS classes `bg-<id>` in styles.css). */
export const BACKGROUND_PRESETS = [
  { id: 'wash', label: 'Wash' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'dusk', label: 'Dusk' },
  { id: 'dots', label: 'Dots' },
  { id: 'lines', label: 'Lines' },
] as const;
export type PresetId = (typeof BACKGROUND_PRESETS)[number]['id'];

export const DEFAULT_FADE = 45;

/**
 * The average color along the top of a pattern, for the status bar. Patterns can vary across the
 * width, so the strengths were measured from the rendered .bg-<id> rules in styles.css (with
 * their 1.6× boost on dark backgrounds). Measure again if those rules change.
 */
export function presetTopColor(preset: PresetId, listColor: string, scheme: Scheme): string {
  const strength: Record<PresetId, number> = { wash: 0.27, aurora: 0.17, dusk: 0.36, dots: 0.06, lines: 0.07 };
  const boost = THEMES[scheme].dark ? 1.6 : 1;
  return mix(SCHEME_BG[scheme], isHexColor(listColor) ? listColor : DEFAULT_ACCENT, Math.min(1, strength[preset] * boost));
}

/** Read a list's background defensively: it may come from a newer version or be malformed. */
export function readBackground(bg: unknown):
  | { kind: 'preset'; preset: PresetId }
  | { kind: 'image'; attachmentId: string; fade: number }
  | null {
  if (!bg || typeof bg !== 'object') return null;
  const b = bg as Record<string, unknown>;
  if (b.kind === 'preset') {
    const p = BACKGROUND_PRESETS.find((x) => x.id === b.preset);
    return p ? { kind: 'preset', preset: p.id } : null;
  }
  if (b.kind === 'image' && typeof b.attachmentId === 'string') {
    const fade = typeof b.fade === 'number' && b.fade >= 0 && b.fade <= 90 ? b.fade : DEFAULT_FADE;
    return { kind: 'image', attachmentId: b.attachmentId, fade };
  }
  return null;
}
