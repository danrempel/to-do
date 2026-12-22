import { describe, expect, it } from 'vitest';
import { parseQuickAdd, type QuickKind } from './quickAdd';

// Wednesday 16 December 2026, 10:00
const lists = [
  { id: 'inbox', name: 'Inbox' },
  { id: 'fam', name: 'Family' },
  { id: 'groc', name: 'Grocery list' },
  { id: 'work', name: 'Work' },
  { id: 'works', name: 'Workshop' },
];
const p = (text: string, ignore?: QuickKind[]) =>
  parseQuickAdd(text, { today: '2026-12-16', now: '10:00', lists, ignore: ignore && new Set(ignore) });

describe('parseQuickAdd', () => {
  it('reads the example from the roadmap', () => {
    const r = p('Call mom tomorrow 5pm #Family');
    expect(r).toMatchObject({ title: 'Call mom', due: '2026-12-17', dueTime: '17:00', listId: 'fam', important: false, repeat: null });
    expect(r.tokens.map((t) => [t.kind, t.text])).toEqual([
      ['date', 'tomorrow'],
      ['time', '5pm'],
      ['list', '#Family'],
    ]);
  });

  it('leaves plain titles alone', () => {
    for (const t of ['Buy 3 apples', 'Eat 5 a day', 'Sun cream', 'Get wed invitations', 'I may call', 'Plan the weekend trip', 'Read chapter 12', '#hashtag ideas', 'Wow!great']) {
      expect(p(t)).toMatchObject({ title: t, due: null, dueTime: null, listId: null, important: false, repeat: null, tokens: [] });
    }
  });

  it('understands relative days and weekdays', () => {
    expect(p('Report today').due).toBe('2026-12-16');
    expect(p('Party tonight').due).toBe('2026-12-16');
    expect(p('Bins tmrw').due).toBe('2026-12-17');
    expect(p('Thing the day after tomorrow')).toMatchObject({ title: 'Thing', due: '2026-12-18' });
    expect(p('Pay rent on friday')).toMatchObject({ title: 'Pay rent', due: '2026-12-18' });
    expect(p('Gym Mon').due).toBe('2026-12-21');
    expect(p('Meeting next tuesday').due).toBe('2026-12-22');
    // the same weekday as today means next week's
    expect(p('Standup wednesday').due).toBe('2026-12-23');
    expect(p('Report due thurs').title).toBe('Report');
    expect(p('Clean this weekend').due).toBe('2026-12-19');
    expect(p('Plan next week').due).toBe('2026-12-21');
    expect(p('Budget next month').due).toBe('2027-01-01');
    expect(p('Call back in 3 days').due).toBe('2026-12-19');
    expect(p('Check in a week')).toMatchObject({ title: 'Check', due: '2026-12-23' });
    expect(p('Renew in two months').due).toBe('2027-02-16');
  });

  it('understands calendar dates, rolling over to next year once passed', () => {
    expect(p('Gift dec 24').due).toBe('2026-12-24');
    expect(p('Gift December 24th, 2027').due).toBe('2027-12-24');
    expect(p('Taxes April 30').due).toBe('2027-04-30');
    expect(p('Dentist on the 3rd of March').due).toBe('2027-03-03');
    expect(p('Dentist 5 jan')).toMatchObject({ title: 'Dentist', due: '2027-01-05' });
    expect(p('Old thing dec 1').due).toBe('2027-12-01');
    expect(p('Release 2027-02-03').due).toBe('2027-02-03');
    expect(p('Nope feb 30')).toMatchObject({ title: 'Nope feb 30', due: null });
  });

  it('understands times, and puts a time without a date on the next time it comes round', () => {
    expect(p('Call at 5:30 pm')).toMatchObject({ title: 'Call', dueTime: '17:30', due: '2026-12-16' });
    expect(p('Wake 7am').dueTime).toBe('07:00');
    expect(p('Wake 6:45a').dueTime).toBe('06:45');
    expect(p('Lunch at noon').dueTime).toBe('12:00');
    expect(p('Train 17:05').dueTime).toBe('17:05');
    expect(p('Midnight snack 12am').dueTime).toBe('00:00');
    expect(p('Pick up kids at 3').dueTime).toBe('15:00');
    expect(p('Standup at 9')).toMatchObject({ title: 'Standup', dueTime: '09:00', due: '2026-12-17' });
    expect(p('Nope 25:00')).toMatchObject({ dueTime: null });
    expect(p('Breakfast 8am').due).toBe('2026-12-17'); // 8am has passed at 10:00
  });

  it('picks a list by name, ignoring case and spaces, or by a unique start', () => {
    expect(p('Milk #grocerylist')).toMatchObject({ title: 'Milk', listId: 'groc' });
    expect(p('Milk #groc').listId).toBe('groc');
    expect(p('Slides #work').listId).toBe('work'); // exact beats Workshop
    expect(p('Slides #wor').listId).toBe(null); // ambiguous start
    expect(p('Idea #nonsense')).toMatchObject({ title: 'Idea #nonsense', listId: null });
    expect(p('#family call grandma').title).toBe('call grandma');
  });

  it('flags a task with a standalone !', () => {
    expect(p('Pay fine !')).toMatchObject({ title: 'Pay fine', important: true });
    expect(p('! Pay fine !!')).toMatchObject({ title: 'Pay fine !!', important: true });
    expect(p('!urgent fix').important).toBe(false);
  });

  it('understands repeats, starting on the first occurrence', () => {
    expect(p('Water plants every day')).toMatchObject({ title: 'Water plants', repeat: { unit: 'day', every: 1 }, due: '2026-12-16' });
    expect(p('Bins every monday')).toMatchObject({ title: 'Bins', repeat: { unit: 'week', every: 1, weekdays: [1] }, due: '2026-12-21' });
    expect(p('Gym every mon, wed and fri').repeat).toEqual({ unit: 'week', every: 1, weekdays: [1, 3, 5] });
    expect(p('Gym every mon, wed and fri').due).toBe('2026-12-16');
    expect(p('Timesheet every weekday').repeat).toEqual({ unit: 'week', every: 1, weekdays: [1, 2, 3, 4, 5] });
    expect(p('Mow every other week').repeat).toEqual({ unit: 'week', every: 2 });
    expect(p('Filter every 3 months').repeat).toEqual({ unit: 'month', every: 3, monthDay: 16 });
    expect(p('Rent every month jan 1')).toMatchObject({ due: '2027-01-01', repeat: { unit: 'month', every: 1, monthDay: 1 } });
    // single words set the repeat but stay in the title while they name the task...
    expect(p('Weekly report friday')).toMatchObject({ title: 'Weekly report', repeat: { unit: 'week', every: 1 }, due: '2026-12-18' });
    expect(p('Pay the monthly invoice')).toMatchObject({ title: 'Pay the monthly invoice', repeat: { unit: 'month', every: 1 } });
    // ...and leave it at the end, where they only say how often
    expect(p('Clean dishwasher monthly')).toMatchObject({ title: 'Clean dishwasher', repeat: { unit: 'month', every: 1 } });
    expect(p('Water plants Weekly')).toMatchObject({ title: 'Water plants', repeat: { unit: 'week', every: 1 } });
    expect(p('Stretch daily at 7am')).toMatchObject({ title: 'Stretch', dueTime: '07:00', repeat: { unit: 'day', every: 1 } });
    expect(p('Review budget yearly, jan 5')).toMatchObject({ title: 'Review budget', due: '2027-01-05', repeat: { unit: 'year', every: 1 } });
    // a title that is only the word keeps it
    expect(p('Monthly')).toMatchObject({ title: 'Monthly', repeat: { unit: 'month', every: 1 } });
  });

  it('takes only the first of each kind', () => {
    expect(p('Move meeting from monday to friday')).toMatchObject({ title: 'Move meeting from to friday', due: '2026-12-21' });
  });

  it('keeps what the user turned back into text', () => {
    expect(p('Call mom tomorrow 5pm #Family', ['date', 'list'])).toMatchObject({
      title: 'Call mom tomorrow #Family',
      due: '2026-12-16',
      dueTime: '17:00',
      listId: null,
    });
  });

  it('keeps the words as the title when nothing else is left', () => {
    expect(p('tomorrow')).toMatchObject({ title: 'tomorrow', due: '2026-12-17' });
  });

  it('tidies punctuation left behind', () => {
    expect(p('Dentist, tomorrow at 3').title).toBe('Dentist');
    expect(p('Dentist - friday').title).toBe('Dentist');
  });
});
