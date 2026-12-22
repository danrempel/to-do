/** The quick choices for moving a task to another day (pure, tested). */
import { addDays } from './dates';
import { weekday } from './repeat';

export interface RescheduleChoice {
  id: 'today' | 'tomorrow' | 'weekend' | 'nextweek';
  label: string;
  date: string;
}

/** Today, Tomorrow, the coming Saturday (next week's if it is already the weekend), and next Monday, in date order. */
export function rescheduleChoices(today: string): RescheduleChoice[] {
  const wd = weekday(today);
  const toSaturday = (6 - wd + 7) % 7 || 7; // on Saturday, the next one
  const weekendIsNow = wd === 6 || wd === 0;
  const toMonday = (1 - wd + 7) % 7 || 7;
  const choices: RescheduleChoice[] = [
    { id: 'today', label: 'Today', date: today },
    { id: 'tomorrow', label: 'Tomorrow', date: addDays(today, 1) },
    { id: 'weekend', label: weekendIsNow ? 'Next weekend' : 'This weekend', date: addDays(today, wd === 0 ? 6 : toSaturday) },
    { id: 'nextweek', label: 'Next week', date: addDays(today, toMonday) },
  ];
  return choices.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
