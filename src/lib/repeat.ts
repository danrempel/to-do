/**
 * Recurring tasks. A repeating task keeps one record that moves forward to its next date when
 * completed (keeping its notes, attachments and list); a completed copy is saved for history.
 * All date math is on local calendar dates ('YYYY-MM-DD'), so time zones and daylight saving
 * never shift a day.
 */
import type { Repeat } from './types';

export type RepeatUnit = Repeat['unit'];
const UNITS: RepeatUnit[] = ['day', 'week', 'month', 'year'];

/** Read a stored repeat defensively (it may come from another version or be malformed). */
export function readRepeat(raw: unknown): Repeat | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!UNITS.includes(r.unit as RepeatUnit)) return null;
  const every = typeof r.every === 'number' && Number.isInteger(r.every) && r.every >= 1 && r.every <= 999 ? r.every : 1;
  const out: Repeat = { unit: r.unit as RepeatUnit, every };
  if (out.unit === 'week' && Array.isArray(r.weekdays)) {
    const days = [...new Set(r.weekdays.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (days.length) out.weekdays = days;
  }
  if ((out.unit === 'month' || out.unit === 'year') && Number.isInteger(r.monthDay) && (r.monthDay as number) >= 1 && (r.monthDay as number) <= 31) {
    out.monthDay = r.monthDay as number;
  }
  if (r.from === 'done') out.from = 'done';
  return out;
}

// ---------- calendar math ----------

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y, m, d];
}
const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
/** Days since 1970-01-01 for a calendar date (UTC arithmetic, so no DST surprises). */
const dayNumber = (date: string) => {
  const [y, m, d] = parts(date);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
};
const fromDayNumber = (n: number) => {
  const t = new Date(n * 86_400_000);
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};
/** 0 = Sunday … 6 = Saturday. */
export const weekday = (date: string) => (((dayNumber(date) + 4) % 7) + 7) % 7;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Monday-based week number, for "every N weeks". */
const weekNumber = (date: string) => Math.floor((dayNumber(date) + 3) / 7);

function addMonths(date: string, months: number, day: number): string {
  const [y, m] = parts(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(day, daysInMonth(ny, nm)));
}

/** The occurrence right after `date`. */
function step(r: Repeat, date: string): string {
  switch (r.unit) {
    case 'day':
      return fromDayNumber(dayNumber(date) + r.every);
    case 'week': {
      if (!r.weekdays?.length) return fromDayNumber(dayNumber(date) + 7 * r.every);
      // the next chosen weekday, in this week or a week that is a multiple of `every` away
      for (let n = dayNumber(date) + 1; ; n++) {
        const d = fromDayNumber(n);
        if (r.weekdays.includes(weekday(d)) && (weekNumber(d) - weekNumber(date)) % r.every === 0) return d;
      }
    }
    case 'month':
      return addMonths(date, r.every, r.monthDay ?? parts(date)[2]);
    case 'year':
      return addMonths(date, 12 * r.every, r.monthDay ?? parts(date)[2]);
  }
}

/**
 * The next due date after completing a task due on `due` today. Repeating from the due date, it
 * is the first occurrence after today (an overdue daily task doesn't leave a trail of past
 * dates); repeating from completion, it is counted from today.
 */
export function nextDue(r: Repeat, due: string | null, today: string): string {
  if (r.from === 'done' || !due) {
    // weekdays still apply: the next chosen day after today
    return step(r, today);
  }
  let next = step(r, due);
  for (let guard = 0; next <= today && guard < 10_000; guard++) next = step(r, next);
  return next;
}

// ---------- words ----------

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Every day", "Every 2 weeks on Mon, Thu", "Every month on the 31st", "Every week after completion". */
export function describeRepeat(r: Repeat): string {
  const unit = r.every === 1 ? r.unit : `${r.every} ${r.unit}s`;
  let text = `Every ${unit}`;
  if (r.unit === 'week' && r.weekdays?.length) {
    const wd = r.weekdays;
    if (wd.length === 5 && [1, 2, 3, 4, 5].every((d) => wd.includes(d))) text = r.every === 1 ? 'Every weekday' : `${text} on weekdays`;
    else text += ' on ' + [...wd].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_NAMES[d]).join(', ');
  }
  if (r.unit === 'month' && r.monthDay) text += ` on the ${ordinal(r.monthDay)}`;
  if (r.from === 'done') text += ' after completion';
  return text;
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}

/** Ready-made choices for the repeat menu, based on the task's due date. */
export function repeatPresets(due: string): { id: string; label: string; repeat: Repeat }[] {
  const wd = weekday(due);
  const day = parts(due)[2];
  return [
    { id: 'day', label: 'Every day', repeat: { unit: 'day', every: 1 } },
    { id: 'weekdays', label: 'Every weekday (Mon–Fri)', repeat: { unit: 'week', every: 1, weekdays: [1, 2, 3, 4, 5] } },
    { id: 'week', label: `Every week on ${DAY_NAMES[wd]}`, repeat: { unit: 'week', every: 1, weekdays: [wd] } },
    { id: 'month', label: `Every month on the ${ordinal(day)}`, repeat: { unit: 'month', every: 1, monthDay: day } },
    { id: 'year', label: 'Every year', repeat: { unit: 'year', every: 1, monthDay: day } },
  ];
}

export const SAME_REPEAT = (a: Repeat | null, b: Repeat | null) => JSON.stringify(a) === JSON.stringify(b);
