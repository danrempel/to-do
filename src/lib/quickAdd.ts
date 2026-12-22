/**
 * Natural-language quick add: "Call mom tomorrow 5pm #Family" sets the due date, time and list.
 * Parsed on the device (pure and tested). It is deliberately cautious: only clear phrases are
 * taken, the first of each kind wins, and anything else stays in the title. The add box shows
 * what was understood as chips, and each chip can be turned back into plain text.
 */
import type { ListEntity, Repeat } from './types';
import { addDays } from './dates';
import { weekday } from './repeat';

export type QuickKind = 'date' | 'time' | 'repeat' | 'list' | 'important';

export interface QuickToken {
  kind: QuickKind;
  /** Where the words were in the typed text (end exclusive). */
  start: number;
  end: number;
  text: string;
  /** Left in the title as well. */
  keep?: boolean;
}

export interface QuickAdd {
  title: string;
  due: string | null;
  dueTime: string | null;
  listId: string | null;
  important: boolean;
  repeat: Repeat | null;
  tokens: QuickToken[];
}

export interface QuickAddContext {
  /** Local date, YYYY-MM-DD. */
  today: string;
  /** Local time now, HH:MM: a time with no date goes to today if still ahead, otherwise tomorrow. */
  now: string;
  lists: Pick<ListEntity, 'id' | 'name'>[];
  /** Kinds the user turned back into text (the chip's ×). */
  ignore?: ReadonlySet<QuickKind>;
}

// ---------- vocabulary ----------

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// "may" has no short form of its own; "sept" is common.
const MONTH_RX = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
const monthNumber = (word: string) => {
  const w = word.toLowerCase();
  return w === 'sept' ? 9 : MONTHS.findIndex((m) => m.startsWith(w)) + 1;
};

// Short forms that are also ordinary words (wed, sat, sun) are left out, so "sun cream" stays a title.
const DAY_RX = '(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|thurs|thur|thu|fri)';
// After "every" there is no doubt, so the short forms that are also words are fine there.
const ANY_DAY_RX = '(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|weds|wed|thurs|thur|thu|fri|sat|sun)';
const DAY_PREFIX = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const dayNumber = (word: string) => DAY_PREFIX.indexOf(word.toLowerCase().slice(0, 3));

const NUMBER_WORDS = ['a', 'an', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const NUM_RX = `(\\d{1,3}|${NUMBER_WORDS.join('|')})`;
const toNumber = (word: string) => {
  const n = Number(word);
  if (Number.isInteger(n)) return n;
  const i = NUMBER_WORDS.indexOf(word.toLowerCase());
  return i <= 1 ? 1 : i - 1;
};

// ---------- date helpers ----------

const pad = (n: number) => String(n).padStart(2, '0');
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const validDate = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** The next given weekday strictly after `from` ("friday" on a Friday means next week's). */
function nextWeekday(from: string, day: number): string {
  const diff = (day - weekday(from) + 7) % 7 || 7;
  return addDays(from, diff);
}

function addMonthsClamped(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return ymd(ny, nm, Math.min(d, daysIn(ny, nm)));
}

/** A day and month with no year: this year, or next year once it has passed. */
function upcoming(today: string, m: number, d: number, year?: string): string | null {
  const ty = Number(today.slice(0, 4));
  if (year) return validDate(Number(year), m, d) ? ymd(Number(year), m, d) : null;
  if (validDate(ty, m, d) && ymd(ty, m, d) >= today) return ymd(ty, m, d);
  return validDate(ty + 1, m, d) ? ymd(ty + 1, m, d) : null;
}

// ---------- rules ----------

type Value = string | Repeat | true;
interface Rule {
  kind: QuickKind;
  rx: RegExp;
  read: (m: RegExpExecArray, ctx: QuickAddContext) => Value | null;
  /** The words also stay in the title ("Weekly report" is still a weekly report), unless nothing of the title follows them. */
  keep?: boolean;
}

/** Whole words only: not glued to letters or digits on either side. */
const words = (body: string) => new RegExp(`(?<![\\p{L}\\p{N}#])(?:${body})(?![\\p{L}\\p{N}])`, 'giu');
const ON = '(?:(?:on|by|due|for)\\s+)?'; // "Pay rent on friday" → "Pay rent"
const AT = '(?:at\\s+|@\\s*)?';

function time(h: number, min: number, ampm?: string): string | null {
  if (min > 59) return null;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    const pm = ampm.toLowerCase().startsWith('p');
    h = (h % 12) + (pm ? 12 : 0);
  } else if (h > 23) return null;
  return `${pad(h)}:${pad(min)}`;
}

function everyUnit(unit: string, every: number): Repeat {
  const u = unit.toLowerCase().replace(/s$/, '') as Repeat['unit'];
  return { unit: u, every };
}

// Order matters: earlier rules claim their words first (so "every monday" is a repeat, not a date).
const RULES: Rule[] = [
  // repeats
  { kind: 'repeat', rx: words('every\\s+weekday'), read: () => ({ unit: 'week', every: 1, weekdays: [1, 2, 3, 4, 5] }) },
  {
    kind: 'repeat',
    rx: words(`every\\s+${ANY_DAY_RX}((?:\\s*(?:,|&|\\band\\b)\\s*${ANY_DAY_RX})*)`),
    read: (m) => {
      const names = m[0].slice(5).match(new RegExp(ANY_DAY_RX, 'gi')) ?? [];
      const days = [...new Set(names.map(dayNumber))].sort((a, b) => a - b);
      return { unit: 'week', every: 1, weekdays: days };
    },
  },
  { kind: 'repeat', rx: words('every\\s+other\\s+(day|week|month|year)'), read: (m) => everyUnit(m[1], 2) },
  {
    kind: 'repeat',
    rx: words(`every\\s+${NUM_RX}\\s+(days|weeks|months|years)`),
    read: (m) => {
      const n = toNumber(m[1]);
      return n >= 1 && n <= 999 ? everyUnit(m[2], n) : null;
    },
  },
  { kind: 'repeat', rx: words('every\\s+(day|week|month|year)'), read: (m) => everyUnit(m[1], 1) },
  {
    kind: 'repeat',
    rx: words('(daily|weekly|monthly|yearly|annually)'),
    read: (m) => everyUnit({ daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year', annually: 'year' }[m[1].toLowerCase()]!, 1),
    keep: true,
  },

  // dates
  {
    kind: 'date',
    rx: words(`${ON}(\\d{4})-(\\d{2})-(\\d{2})`),
    read: (m) => (validDate(+m[1], +m[2], +m[3]) ? ymd(+m[1], +m[2], +m[3]) : null),
  },
  {
    kind: 'date',
    rx: words(`${ON}${MONTH_RX}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`),
    read: (m, c) => upcoming(c.today, monthNumber(m[1]), +m[2], m[3]),
  },
  {
    kind: 'date',
    rx: words(`${ON}(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RX}(?:,?\\s+(\\d{4}))?`),
    read: (m, c) => upcoming(c.today, monthNumber(m[2]), +m[1], m[3]),
  },
  { kind: 'date', rx: words(`${ON}(?:the\\s+)?day\\s+after\\s+tomorrow`), read: (_m, c) => addDays(c.today, 2) },
  { kind: 'date', rx: words(`${ON}(today|tonight)`), read: (_m, c) => c.today },
  { kind: 'date', rx: words(`${ON}(tomorrow|tmrw|tmr)`), read: (_m, c) => addDays(c.today, 1) },
  {
    kind: 'date',
    rx: words(`in\\s+${NUM_RX}\\s+(days?|weeks?|months?)`),
    read: (m, c) => {
      const n = toNumber(m[1]);
      const unit = m[2].toLowerCase();
      if (n < 1 || n > 365) return null;
      return unit.startsWith('month') ? addMonthsClamped(c.today, n) : addDays(c.today, unit.startsWith('week') ? n * 7 : n);
    },
  },
  { kind: 'date', rx: words(`${ON}next\\s+week`), read: (_m, c) => nextWeekday(c.today, 1) },
  {
    kind: 'date',
    rx: words(`${ON}next\\s+month`),
    read: (_m, c) => addMonthsClamped(`${c.today.slice(0, 8)}01`, 1),
  },
  {
    kind: 'date',
    rx: words('(?:this|on\\s+the)\\s+weekend'),
    read: (_m, c) => {
      const wd = weekday(c.today);
      return wd === 6 || wd === 0 ? c.today : nextWeekday(c.today, 6);
    },
  },
  { kind: 'date', rx: words(`${ON}(?:(?:next|this)\\s+)?${DAY_RX}`), read: (m, c) => nextWeekday(c.today, dayNumber(m[1])) },

  // times
  {
    kind: 'time',
    // "5pm", "5:30 pm", "11 a.m.", and "5p" only when glued to the number ("5 a day" is not a time)
    rx: words(`${AT}(\\d{1,2})(?::(\\d{2}))?(?:\\s?([ap])\\.?m\\.?|([ap]))`),
    read: (m) => time(+m[1], m[2] ? +m[2] : 0, m[3] ?? m[4]),
  },
  { kind: 'time', rx: words(`${AT}(\\d{1,2}):(\\d{2})`), read: (m) => time(+m[1], +m[2]) },
  { kind: 'time', rx: words(`${AT}(noon|midday)`), read: () => '12:00' },
  {
    // "at 3" with no am/pm: 1–7 are taken as afternoon or evening, 8–12 as morning or noon, 13–23 as given
    kind: 'time',
    rx: words('at\\s+(\\d{1,2})'),
    read: (m) => {
      const h = +m[1];
      if (h < 1 || h > 23) return null;
      return time(h >= 1 && h <= 7 ? h + 12 : h, 0);
    },
  },

  // flag: a "!" (or "!!", "!!!") standing on its own
  { kind: 'important', rx: /(?<!\S)!{1,3}(?!\S)/gu, read: () => true },
];

const normalize = (s: string) => s.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** "#family" or "#grocerylist" matches a list by name, ignoring case, spaces and punctuation; a unique start is enough. */
function findList(tag: string, lists: QuickAddContext['lists']): string | null {
  const want = normalize(tag);
  if (!want) return null;
  const exact = lists.find((l) => normalize(l.name) === want);
  if (exact) return exact.id;
  if (want.length < 2) return null;
  const starts = lists.filter((l) => normalize(l.name).startsWith(want));
  return starts.length === 1 ? starts[0].id : null;
}
const LIST_RX = /(?<!\S)#([\p{L}\p{N}_\-]+)/gu;

// ---------- parse ----------

export function parseQuickAdd(text: string, ctx: QuickAddContext): QuickAdd {
  const taken: QuickToken[] = [];
  const values: Partial<Record<QuickKind, Value>> = {};
  const free = (s: number, e: number) => taken.every((t) => e <= t.start || s >= t.end);
  const ignored = (k: QuickKind) => ctx.ignore?.has(k) ?? false;

  const claim = (kind: QuickKind, m: RegExpExecArray, value: Value, keep?: boolean) => {
    taken.push({ kind, start: m.index, end: m.index + m[0].length, text: m[0], ...(keep ? { keep } : {}) });
    values[kind] = value;
  };

  for (const rule of RULES) {
    if (values[rule.kind] !== undefined || ignored(rule.kind)) continue;
    rule.rx.lastIndex = 0;
    for (let m = rule.rx.exec(text); m; m = rule.rx.exec(text)) {
      if (!free(m.index, m.index + m[0].length)) continue;
      const v = rule.read(m, ctx);
      if (v === null) continue;
      claim(rule.kind, m, v, rule.keep);
      break;
    }
  }
  if (!ignored('list')) {
    LIST_RX.lastIndex = 0;
    for (let m = LIST_RX.exec(text); m; m = LIST_RX.exec(text)) {
      const id = findList(m[1], ctx.lists);
      if (id && free(m.index, m.index + m[0].length)) {
        claim('list', m, id);
        break;
      }
    }
  }

  // Whatever was understood leaves the title; if nothing would be left, keep the words as typed.
  taken.sort((a, b) => a.start - b.start);
  // "Weekly report" names the task, but in "Clean dishwasher monthly" the word only says how often:
  // a kept word stays only while more of the title follows it (other understood words don't count)
  const titleAfter = (t: QuickToken) => {
    let rest = '';
    let at = t.end;
    for (const o of taken) {
      if (o.start < t.end) continue;
      rest += text.slice(at, o.start);
      at = o.end;
    }
    return rest + text.slice(at);
  };
  for (const t of taken) if (t.keep && !/[\p{L}\p{N}]/u.test(titleAfter(t))) delete t.keep;
  let title = '';
  let at = 0;
  for (const t of taken) {
    if (t.keep) continue;
    title += text.slice(at, t.start) + ' ';
    at = t.end;
  }
  title += text.slice(at);
  title = title
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '')
    .trim();
  if (!title) title = text.trim();

  const repeat = (values.repeat as Repeat | undefined) ?? null;
  const dueTime = (values.time as string | undefined) ?? null;
  let due = (values.date as string | undefined) ?? null;
  if (!due && repeat) {
    // a repeat with no date starts at its first occurrence: today, or the next chosen weekday
    const wd = repeat.weekdays;
    due = wd?.length && !wd.includes(weekday(ctx.today)) ? nextWeekday(ctx.today, wd.find((d) => d > weekday(ctx.today)) ?? wd[0]) : ctx.today;
  }
  if (!due && dueTime) due = dueTime > ctx.now ? ctx.today : addDays(ctx.today, 1);
  if (repeat && (repeat.unit === 'month' || repeat.unit === 'year') && due) repeat.monthDay = Number(due.slice(8, 10));

  return {
    title,
    due,
    dueTime,
    listId: (values.list as string | undefined) ?? null,
    important: values.important === true,
    repeat,
    tokens: taken,
  };
}
