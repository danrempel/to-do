import { describe, expect, it } from 'vitest';
import { describeRepeat, nextDue, readRepeat, repeatPresets, weekday } from './repeat';
import type { Repeat } from './types';

const r = (x: Partial<Repeat> & Pick<Repeat, 'unit'>): Repeat => ({ every: 1, ...x });

describe('nextDue', () => {
  it('daily, and every N days', () => {
    expect(nextDue(r({ unit: 'day' }), '2026-12-19', '2026-12-19')).toBe('2026-12-20');
    expect(nextDue(r({ unit: 'day', every: 3 }), '2026-12-30', '2026-12-30')).toBe('2027-01-02');
  });

  it('completed early: the next date after the due date, not after today', () => {
    expect(nextDue(r({ unit: 'week' }), '2026-12-25', '2026-12-19')).toBe('2027-01-01');
  });

  it('overdue: skips past dates, landing on the first date after today', () => {
    expect(nextDue(r({ unit: 'day' }), '2026-12-01', '2026-12-19')).toBe('2026-12-20');
    expect(nextDue(r({ unit: 'week', weekdays: [1] }), '2026-11-30', '2026-12-19')).toBe('2026-12-21'); // Mondays
  });

  it('weekdays only (Mon–Fri): Friday goes to Monday', () => {
    const wk = r({ unit: 'week', weekdays: [1, 2, 3, 4, 5] });
    expect(weekday('2026-12-18')).toBe(5);
    expect(nextDue(wk, '2026-12-18', '2026-12-18')).toBe('2026-12-21');
    expect(nextDue(wk, '2026-12-21', '2026-12-21')).toBe('2026-12-22');
  });

  it('several weekdays every 2 weeks', () => {
    const r2 = r({ unit: 'week', every: 2, weekdays: [1, 4] }); // Mon and Thu, every other week
    expect(nextDue(r2, '2026-12-21', '2026-12-21')).toBe('2026-12-24'); // Mon → Thu same week
    expect(nextDue(r2, '2026-12-24', '2026-12-24')).toBe('2027-01-04'); // Thu → Mon two weeks on
  });

  it('monthly keeps the day, using the last day in short months, and comes back to the 31st', () => {
    const m = r({ unit: 'month', monthDay: 31 });
    expect(nextDue(m, '2027-01-31', '2027-01-31')).toBe('2027-02-28');
    expect(nextDue(m, '2027-02-28', '2027-02-28')).toBe('2027-03-31');
    expect(nextDue(r({ unit: 'month', monthDay: 29 }), '2028-01-29', '2028-01-29')).toBe('2028-02-29'); // leap year
    expect(nextDue(r({ unit: 'month', every: 3, monthDay: 15 }), '2026-11-15', '2026-11-15')).toBe('2027-02-15');
  });

  it('yearly, including 29 February', () => {
    expect(nextDue(r({ unit: 'year', monthDay: 19 }), '2026-12-19', '2026-12-19')).toBe('2027-12-19');
    const leap = r({ unit: 'year', monthDay: 29 });
    expect(nextDue(leap, '2028-02-29', '2028-02-29')).toBe('2029-02-28');
    expect(nextDue(leap, '2031-02-28', '2031-02-28')).toBe('2032-02-29');
  });

  it('repeating from completion counts from today', () => {
    expect(nextDue(r({ unit: 'day', every: 3, from: 'done' }), '2026-12-01', '2026-12-19')).toBe('2026-12-22');
    expect(nextDue(r({ unit: 'day', from: 'done' }), null, '2026-12-19')).toBe('2026-12-20');
  });

  it('crosses daylight-saving changes without slipping a day', () => {
    expect(nextDue(r({ unit: 'day' }), '2027-03-13', '2027-03-13')).toBe('2027-03-14');
    expect(nextDue(r({ unit: 'week' }), '2027-03-10', '2027-03-10')).toBe('2027-03-17');
    expect(nextDue(r({ unit: 'week' }), '2027-11-01', '2027-11-01')).toBe('2027-11-08');
  });
});

describe('describing and reading repeats', () => {
  it('describes in plain words', () => {
    expect(describeRepeat(r({ unit: 'day' }))).toBe('Every day');
    expect(describeRepeat(r({ unit: 'week', weekdays: [1, 2, 3, 4, 5] }))).toBe('Every weekday');
    expect(describeRepeat(r({ unit: 'week', every: 2, weekdays: [4, 1] }))).toBe('Every 2 weeks on Mon, Thu');
    expect(describeRepeat(r({ unit: 'week', weekdays: [0, 6] }))).toBe('Every week on Sat, Sun');
    expect(describeRepeat(r({ unit: 'month', monthDay: 1 }))).toBe('Every month on the 1st');
    expect(describeRepeat(r({ unit: 'month', monthDay: 22 }))).toBe('Every month on the 22nd');
    expect(describeRepeat(r({ unit: 'day', every: 3, from: 'done' }))).toBe('Every 3 days after completion');
  });

  it('offers presets from the due date', () => {
    const p = repeatPresets('2026-12-31'); // a Thursday
    expect(p.map((x) => x.label)).toEqual([
      'Every day',
      'Every weekday (Mon–Fri)',
      'Every week on Thu',
      'Every month on the 31st',
      'Every year',
    ]);
  });

  it('reads stored repeats defensively', () => {
    expect(readRepeat(undefined)).toBeNull();
    expect(readRepeat({ unit: 'fortnight' })).toBeNull();
    expect(readRepeat({ unit: 'week', every: 0, weekdays: [5, 1, 1, 9, 'x'] })).toEqual({ unit: 'week', every: 1, weekdays: [1, 5] });
    expect(readRepeat({ unit: 'month', every: 2, monthDay: 40, from: 'whenever' })).toEqual({ unit: 'month', every: 2 });
    expect(readRepeat({ unit: 'day', every: 2.5, from: 'done' })).toEqual({ unit: 'day', every: 1, from: 'done' });
  });
});
