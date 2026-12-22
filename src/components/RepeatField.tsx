import { useState } from 'react';
import { localDate } from '../lib/dates';
import { describeRepeat, readRepeat, repeatPresets, SAME_REPEAT, weekday } from '../lib/repeat';
import type { Repeat, TaskEntity } from '../lib/types';

const WEEKDAYS: [number, string][] = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
];

/** The Repeat setting in the task panel: common choices, or a custom interval. */
export function RepeatField({ task, onChange }: { task: TaskEntity; onChange: (patch: Partial<TaskEntity>) => void }) {
  const repeat = readRepeat(task.repeat);
  const due = task.due ?? localDate();
  const presets = repeatPresets(due);
  const preset = repeat ? presets.find((p) => SAME_REPEAT(p.repeat, repeat)) : undefined;
  const [customOpen, setCustomOpen] = useState(false);
  const custom = !!repeat && (!preset || customOpen);

  // a repeat needs a date to move from: setting one on an undated task starts it today
  const set = (r: Repeat | null) => onChange(r ? { repeat: r, ...(task.due ? {} : { due }) } : { repeat: undefined });
  const patch = (p: Partial<Repeat>) => {
    if (!repeat) return;
    const next: Repeat = { ...repeat, ...p };
    if (next.unit !== 'week') delete next.weekdays;
    if (next.unit !== 'month' && next.unit !== 'year') delete next.monthDay;
    else next.monthDay ??= Number(due.slice(8));
    if (next.from !== 'done') delete next.from;
    set(next);
  };

  return (
    <div className="field repeat-field">
      <label>
        <span>Repeat</span>
        <select
          aria-label="Repeat"
          value={custom ? 'custom' : (preset?.id ?? 'none')}
          onChange={(e) => {
            const v = e.target.value;
            setCustomOpen(v === 'custom');
            if (v === 'none') set(null);
            else if (v === 'custom') set(repeat ?? { unit: 'week', every: 1, weekdays: [weekday(due)] });
            else set(presets.find((p) => p.id === v)!.repeat);
          }}
        >
          <option value="none">Does not repeat</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value="custom">{custom && repeat ? describeRepeat(repeat) : 'Custom…'}</option>
        </select>
      </label>

      {custom && repeat && (
        <div className="repeat-custom">
          <div className="row">
            <span className="muted small">Every</span>
            <input
              type="number"
              min={1}
              max={999}
              value={repeat.every}
              aria-label="Repeat every"
              onChange={(e) => patch({ every: Math.min(999, Math.max(1, Math.round(Number(e.target.value)) || 1)) })}
            />
            <select value={repeat.unit} aria-label="Repeat unit" onChange={(e) => patch({ unit: e.target.value as Repeat['unit'] })}>
              {(['day', 'week', 'month', 'year'] as const).map((u) => (
                <option key={u} value={u}>
                  {repeat.every === 1 ? u : `${u}s`}
                </option>
              ))}
            </select>
          </div>
          {repeat.unit === 'week' && (
            <div className="weekday-picks" role="group" aria-label="On these days">
              {WEEKDAYS.map(([d, name]) => {
                const on = repeat.weekdays?.includes(d) ?? false;
                return (
                  <button
                    type="button"
                    key={d}
                    aria-pressed={on}
                    className={on ? 'on' : ''}
                    onClick={() => {
                      const days = new Set(repeat.weekdays ?? []);
                      if (on) days.delete(d);
                      else days.add(d);
                      patch({ weekdays: days.size ? [...days].sort() : undefined });
                    }}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          )}
          <label className="row">
            <span className="muted small">Count from</span>
            <select
              value={repeat.from ?? 'due'}
              aria-label="Count from"
              onChange={(e) => patch({ from: e.target.value === 'done' ? 'done' : undefined })}
            >
              <option value="due">the due date</option>
              <option value="done">when I complete it</option>
            </select>
          </label>
        </div>
      )}
      {repeat && (
        <p className="muted small repeat-hint">
          {describeRepeat(repeat)}. Completing it moves it to the next date; the finished one is kept in Completed.
        </p>
      )}
    </div>
  );
}
