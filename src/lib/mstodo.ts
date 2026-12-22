/**
 * Import from Microsoft To Do: turning Microsoft Graph's To Do objects into this app's tasks.
 * Pure and tested (mstodo.test.ts); fetching is in msgraph.ts and the screen in MsTodoImport.tsx.
 *
 * Imported lists and tasks remember the Microsoft id they came from (`importedFrom`, inside the
 * encrypted record), so running the import again skips what is already here.
 */
import type { Repeat, Subtask, TaskEntity } from './types';

// ---------- the parts of Graph's To Do objects we read ----------

export interface GraphDateTime {
  dateTime: string;
  timeZone: string;
}

export interface GraphList {
  id: string;
  displayName: string;
  /** 'defaultList' is "Tasks" (our Inbox); 'flaggedEmails' holds emails flagged in Outlook. */
  wellknownListName?: string;
}

export interface GraphRecurrence {
  pattern?: {
    type?: string;
    interval?: number;
    daysOfWeek?: string[];
    dayOfMonth?: number;
    month?: number;
    index?: string;
  };
}

export interface GraphTask {
  id: string;
  title?: string;
  body?: { content?: string; contentType?: string };
  importance?: string;
  status?: string;
  createdDateTime?: string;
  completedDateTime?: GraphDateTime | null;
  dueDateTime?: GraphDateTime | null;
  reminderDateTime?: GraphDateTime | null;
  isReminderOn?: boolean;
  recurrence?: GraphRecurrence | null;
  hasAttachments?: boolean;
  checklistItems?: { id?: string; displayName?: string; isChecked?: boolean }[];
  linkedResources?: { displayName?: string; webUrl?: string }[];
}

export const importKey = (graphId: string) => `mstodo:${graphId}`;

// ---------- dates ----------

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * A Graph date-time as a Date. We ask Graph for times in the device's time zone (msgraph.ts sends
 * a Prefer header), but it may still answer in UTC, so both are handled: a UTC time is converted,
 * anything else is read as local wall-clock time.
 */
export function graphDate(v: GraphDateTime | null | undefined): Date | null {
  if (!v?.dateTime) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(v.dateTime);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? 0));
  const utc = /^(utc|gmt|etc\/utc|coordinated universal time)$/i.test(v.timeZone.trim());
  const date = utc ? new Date(Date.UTC(y, mo - 1, d, h, mi, s)) : new Date(y, mo - 1, d, h, mi, s);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The due date and time. To Do's due dates are whole days and its reminder carries the time, so
 * a reminder on the due day (or on a task without a due date) becomes the due time.
 */
export function dueFrom(t: GraphTask): { due: string | null; dueTime: string | null } {
  const due = graphDate(t.dueDateTime);
  const reminder = t.isReminderOn ? graphDate(t.reminderDateTime) : null;
  if (!due) return reminder ? { due: localDate(reminder), dueTime: localTime(reminder) } : { due: null, dueTime: null };
  const day = localDate(due);
  return { due: day, dueTime: reminder && localDate(reminder) === day ? localTime(reminder) : null };
}

// ---------- notes ----------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Notes saved as HTML (from Outlook) as plain text: line breaks kept, tags and styles dropped. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|tr|ul|ol|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
      }
      return ENTITIES[e.toLowerCase()] ?? all;
    })
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ---------- repeats ----------

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const ORDINAL: Record<string, string> = { first: 'first', second: 'second', third: 'third', fourth: 'fourth', last: 'last' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * To Do's repeat as ours. Repeats like "the first Monday of the month" have no match here: they
 * become monthly (or yearly) from the due date, with a note saying what the original was.
 */
export function repeatFrom(r: GraphRecurrence | null | undefined): { repeat: Repeat; note?: string } | null {
  const p = r?.pattern;
  if (!p?.type) return null;
  const every = Number.isInteger(p.interval) && p.interval! >= 1 ? Math.min(p.interval!, 999) : 1;
  const weekdays = [...new Set((p.daysOfWeek ?? []).map((d) => DAYS.indexOf(d.toLowerCase())).filter((d) => d >= 0))].sort();
  const monthDay = Number.isInteger(p.dayOfMonth) && p.dayOfMonth! >= 1 && p.dayOfMonth! <= 31 ? p.dayOfMonth : undefined;
  const relative = () => {
    const which = ORDINAL[(p.index ?? '').toLowerCase()] ?? 'first';
    const days = weekdays.map((d) => cap(DAYS[d])).join(' or ') || 'day';
    const month = p.type === 'relativeYearly' && p.month ? ` of ${MONTHS[p.month - 1] ?? ''}` : ' of the month';
    return `Repeated in Microsoft To Do on the ${which} ${days}${month}.`;
  };
  switch (p.type) {
    case 'daily':
      return { repeat: { unit: 'day', every } };
    case 'weekly':
      return { repeat: weekdays.length ? { unit: 'week', every, weekdays } : { unit: 'week', every } };
    case 'absoluteMonthly':
      return { repeat: monthDay ? { unit: 'month', every, monthDay } : { unit: 'month', every } };
    case 'absoluteYearly':
      return { repeat: monthDay ? { unit: 'year', every, monthDay } : { unit: 'year', every } };
    case 'relativeMonthly':
      return { repeat: { unit: 'month', every }, note: relative() };
    case 'relativeYearly':
      return { repeat: { unit: 'year', every }, note: relative() };
    default:
      return null;
  }
}

// ---------- the task ----------

export type ImportedTask = Pick<
  TaskEntity,
  'title' | 'notes' | 'due' | 'dueTime' | 'done' | 'doneAt' | 'createdAt' | 'importedFrom'
> &
  Partial<Pick<TaskEntity, 'repeat' | 'important' | 'checklist'>>;

/** A To Do task as the fields of a new task here (the list is chosen by the caller). */
export function taskFrom(t: GraphTask, newId: () => string): ImportedTask {
  const done = t.status === 'completed';
  const { due, dueTime } = dueFrom(t);
  const repeat = done ? null : repeatFrom(t.recurrence);

  const body = t.body?.content ?? '';
  const text = t.body?.contentType?.toLowerCase() === 'html' ? htmlToText(body) : body.trim();
  const links = (t.linkedResources ?? [])
    .filter((l) => l.webUrl)
    .map((l) => (l.displayName && l.displayName !== l.webUrl ? `${l.displayName}: ${l.webUrl}` : l.webUrl!));
  const notes = [text, ...links, repeat?.note ?? ''].filter(Boolean).join('\n\n');

  const checklist: Subtask[] = (t.checklistItems ?? [])
    .filter((c) => c.displayName?.trim())
    .map((c) => ({ id: newId(), text: c.displayName!.trim(), done: !!c.isChecked }));

  const created = t.createdDateTime ? Date.parse(t.createdDateTime) : NaN;
  const completed = graphDate(t.completedDateTime)?.getTime() ?? null;
  const now = Date.now();
  return {
    title: t.title?.trim() || 'Untitled',
    notes,
    due,
    dueTime,
    done,
    doneAt: done ? (completed ?? now) : null,
    createdAt: Number.isFinite(created) ? created : now,
    importedFrom: importKey(t.id),
    ...(repeat ? { repeat: repeat.repeat } : {}),
    ...(t.importance === 'high' ? { important: true } : {}),
    ...(checklist.length ? { checklist } : {}),
  };
}

/** Lists to tick by default: everything but Outlook's flagged emails, which aren't really tasks. */
export const importByDefault = (l: GraphList) => l.wellknownListName !== 'flaggedEmails';
