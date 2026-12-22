import { describe, expect, it } from 'vitest';
import { rescheduleChoices } from './reschedule';

const dates = (today: string) => Object.fromEntries(rescheduleChoices(today).map((c) => [c.id, `${c.label} ${c.date}`]));

describe('rescheduleChoices', () => {
  it('on a Wednesday', () => {
    expect(dates('2026-12-16')).toEqual({
      today: 'Today 2026-12-16',
      tomorrow: 'Tomorrow 2026-12-17',
      weekend: 'This weekend 2026-12-19',
      nextweek: 'Next week 2026-12-21',
    });
  });
  it('on a Friday, the weekend is tomorrow', () => {
    expect(dates('2026-12-18').weekend).toBe('This weekend 2026-12-19');
  });
  it('at the weekend, offers next weekend', () => {
    expect(dates('2026-12-19').weekend).toBe('Next weekend 2026-12-26'); // Saturday
    expect(dates('2026-12-20').weekend).toBe('Next weekend 2026-12-26'); // Sunday
  });
  it('next week is the coming Monday, a week ahead on a Monday', () => {
    expect(dates('2026-12-20').nextweek).toBe('Next week 2026-12-21');
    expect(dates('2026-12-21').nextweek).toBe('Next week 2026-12-28');
  });
  it('lists the choices in date order', () => {
    expect(rescheduleChoices('2026-12-19').map((c) => c.id)).toEqual(['today', 'tomorrow', 'nextweek', 'weekend']);
    expect(rescheduleChoices('2026-12-16').map((c) => c.id)).toEqual(['today', 'tomorrow', 'weekend', 'nextweek']);
  });
  it('crosses month and year ends', () => {
    expect(dates('2026-12-31')).toMatchObject({ tomorrow: 'Tomorrow 2027-01-01', weekend: 'This weekend 2027-01-02', nextweek: 'Next week 2027-01-04' });
  });
});
