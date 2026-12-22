import { describe, expect, it } from 'vitest';
import { dueFrom, graphDate, htmlToText, importByDefault, repeatFrom, taskFrom, type GraphTask } from './mstodo';

let n = 0;
const newId = () => `id${++n}`;
const local = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();

describe('graphDate', () => {
  it('reads a time in the requested (local) time zone as wall-clock time', () => {
    expect(graphDate({ dateTime: '2026-12-20T09:30:00.0000000', timeZone: 'America/Halifax' })?.getTime()).toBe(local(2026, 12, 20, 9, 30));
  });
  it('converts UTC', () => {
    expect(graphDate({ dateTime: '2026-12-20T09:30:00.0000000', timeZone: 'UTC' })?.getTime()).toBe(Date.UTC(2026, 11, 20, 9, 30));
  });
  it('ignores missing or malformed values', () => {
    expect(graphDate(null)).toBeNull();
    expect(graphDate({ dateTime: 'soon', timeZone: 'UTC' })).toBeNull();
  });
});

describe('dueFrom', () => {
  const tz = 'America/Halifax';
  it('a due date alone has no time', () => {
    expect(dueFrom({ id: 'a', dueDateTime: { dateTime: '2026-12-20T00:00:00', timeZone: tz } })).toEqual({ due: '2026-12-20', dueTime: null });
  });
  it('a reminder on the due day gives the time', () => {
    const t: GraphTask = {
      id: 'a',
      dueDateTime: { dateTime: '2026-12-20T00:00:00', timeZone: tz },
      reminderDateTime: { dateTime: '2026-12-20T17:05:00', timeZone: tz },
      isReminderOn: true,
    };
    expect(dueFrom(t)).toEqual({ due: '2026-12-20', dueTime: '17:05' });
    expect(dueFrom({ ...t, isReminderOn: false })).toEqual({ due: '2026-12-20', dueTime: null });
  });
  it('a reminder on another day keeps the due date without a time', () => {
    expect(
      dueFrom({
        id: 'a',
        dueDateTime: { dateTime: '2026-12-20T00:00:00', timeZone: tz },
        reminderDateTime: { dateTime: '2026-12-19T09:00:00', timeZone: tz },
        isReminderOn: true,
      }),
    ).toEqual({ due: '2026-12-20', dueTime: null });
  });
  it('a reminder without a due date becomes the due date and time', () => {
    expect(dueFrom({ id: 'a', reminderDateTime: { dateTime: '2026-12-22T08:00:00', timeZone: tz }, isReminderOn: true })).toEqual({
      due: '2026-12-22',
      dueTime: '08:00',
    });
  });
});

describe('htmlToText', () => {
  it('keeps line breaks and list items, drops tags, styles and entities', () => {
    const html =
      '<html><head><style>p{color:red}</style></head><body><p>Call&nbsp;the <b>dentist</b></p><div>Ask about &amp; &lt;x&gt; &#8364;5</div><ul><li>one</li><li>two</li></ul>line<br>break</body></html>';
    expect(htmlToText(html)).toBe('Call the dentist\nAsk about & <x> €5\n\n• one\n• two\nline\nbreak');
  });
  it('empty HTML is empty', () => {
    expect(htmlToText('<html><body></body></html>')).toBe('');
  });
});

describe('repeatFrom', () => {
  it('maps daily, weekly (with days), monthly and yearly', () => {
    expect(repeatFrom({ pattern: { type: 'daily', interval: 2 } })).toEqual({ repeat: { unit: 'day', every: 2 } });
    expect(repeatFrom({ pattern: { type: 'weekly', interval: 1, daysOfWeek: ['friday', 'monday', 'Monday'] } })).toEqual({
      repeat: { unit: 'week', every: 1, weekdays: [1, 5] },
    });
    expect(repeatFrom({ pattern: { type: 'absoluteMonthly', interval: 3, dayOfMonth: 31 } })).toEqual({
      repeat: { unit: 'month', every: 3, monthDay: 31 },
    });
    expect(repeatFrom({ pattern: { type: 'absoluteYearly', interval: 1, dayOfMonth: 4, month: 7 } })).toEqual({
      repeat: { unit: 'year', every: 1, monthDay: 4 },
    });
  });
  it('"first Monday of the month" becomes monthly, with a note', () => {
    expect(repeatFrom({ pattern: { type: 'relativeMonthly', interval: 1, daysOfWeek: ['monday'], index: 'first' } })).toEqual({
      repeat: { unit: 'month', every: 1 },
      note: 'Repeated in Microsoft To Do on the first Monday of the month.',
    });
  });
  it('bad intervals become 1; unknown or missing patterns are no repeat', () => {
    expect(repeatFrom({ pattern: { type: 'daily', interval: 0 } })).toEqual({ repeat: { unit: 'day', every: 1 } });
    expect(repeatFrom({ pattern: { type: 'hourly' } })).toBeNull();
    expect(repeatFrom(null)).toBeNull();
  });
});

describe('taskFrom', () => {
  const tz = 'America/Halifax';
  it('carries over everything a task has', () => {
    const t = taskFrom(
      {
        id: 'AAMk1',
        title: '  Renew passport ',
        body: { content: '<p>Bring photos</p>', contentType: 'html' },
        importance: 'high',
        status: 'notStarted',
        createdDateTime: '2026-01-02T03:04:05Z',
        dueDateTime: { dateTime: '2027-01-15T00:00:00', timeZone: tz },
        recurrence: { pattern: { type: 'absoluteYearly', interval: 10, dayOfMonth: 15, month: 1 } },
        checklistItems: [
          { displayName: 'Photos', isChecked: true },
          { displayName: ' ' },
          { displayName: 'Form' },
        ],
        linkedResources: [{ displayName: 'Passport office', webUrl: 'https://example.org/passport' }],
      },
      newId,
    );
    expect(t).toMatchObject({
      title: 'Renew passport',
      notes: 'Bring photos\n\nPassport office: https://example.org/passport',
      due: '2027-01-15',
      dueTime: null,
      done: false,
      doneAt: null,
      createdAt: Date.UTC(2026, 0, 2, 3, 4, 5),
      importedFrom: 'mstodo:AAMk1',
      repeat: { unit: 'year', every: 10, monthDay: 15 },
      important: true,
    });
    expect(t.checklist?.map((c) => [c.text, c.done])).toEqual([
      ['Photos', true],
      ['Form', false],
    ]);
  });

  it('completed: done with its completion time, and no longer repeating', () => {
    const t = taskFrom(
      {
        id: 'x',
        title: 'Water plants',
        status: 'completed',
        completedDateTime: { dateTime: '2026-11-30T00:00:00', timeZone: tz },
        recurrence: { pattern: { type: 'weekly', interval: 1, daysOfWeek: ['sunday'] } },
      },
      newId,
    );
    expect(t.done).toBe(true);
    expect(t.doneAt).toBe(local(2026, 11, 30));
    expect(t.repeat).toBeUndefined();
  });

  it('a bare task gets defaults and no optional fields', () => {
    const t = taskFrom({ id: 'y', body: { content: '', contentType: 'text' } }, newId);
    expect(t.title).toBe('Untitled');
    expect(t.notes).toBe('');
    expect('important' in t || 'repeat' in t || 'checklist' in t).toBe(false);
  });
});

it('Outlook flagged emails are not ticked by default', () => {
  expect(importByDefault({ id: '1', displayName: 'Flagged email', wellknownListName: 'flaggedEmails' })).toBe(false);
  expect(importByDefault({ id: '2', displayName: 'Tasks', wellknownListName: 'defaultList' })).toBe(true);
  expect(importByDefault({ id: '3', displayName: 'Groceries' })).toBe(true);
});
