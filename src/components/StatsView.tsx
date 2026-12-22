import { useState, type CSSProperties } from 'react';
import { useStore } from '../lib/store';
import { addDays, localDate } from '../lib/dates';
import { describeRepeat, readRepeat } from '../lib/repeat';
import { byList, completedIn, dayStreak, doneBars, doneDay, onTime, periodRange, repeatStreaks, type Period } from '../lib/stats';
import { iconColor, THEMES, useTheme } from '../lib/theme';
import { Icon } from './ui';
import { ListIcon } from './ListIcon';
import type { ListEntity, TaskEntity } from '../lib/types';

const parse = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const short = (date: string) => parse(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function periodLabel(period: Period, offset: number, start: string, end: string): string {
  if (offset === 0) return period === 'week' ? 'This week' : 'This month';
  if (offset === -1) return period === 'week' ? 'Last week' : 'Last month';
  if (period === 'month') return parse(start).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return `${short(start)} – ${short(end)}`;
}

/** What you've finished: counts, a chart, streaks for repeating tasks and the tasks themselves (stats.ts). */
export function StatsView({ onMenu, onSelect }: { onMenu: () => void; onSelect: (id: string) => void }) {
  const s = useStore();
  const { scheme } = useTheme();
  const [period, setPeriod] = useState<Period>('week');
  const [offset, setOffset] = useState(0);
  const today = localDate();
  const tasks = s.tasks();
  const lists = s.lists();
  const range = periodRange(period, offset, today);
  const before = periodRange(period, offset - 1, today);
  const done = completedIn(tasks, range);
  const previous = completedIn(tasks, before).length;
  const bars = doneBars(done, period, range);
  const most = Math.max(1, ...bars.map((b) => b.count));
  const timely = onTime(done);
  const run = dayStreak(tasks, today);
  const streaks = repeatStreaks(tasks, today);
  const perList = byList(done, lists);
  const topList = Math.max(1, ...perList.map((r) => r.count));
  // the windowed themes draw chunky bars: heights in eighths, like their gauge's steps
  const chunky = !!THEMES[scheme].style?.windows;
  const height = (count: number) => (chunky ? Math.ceil((count / most) * 8) * 12.5 : (count / most) * 100);
  const unit = period === 'week' ? 'week' : 'month';
  const diff = done.length - previous;
  const versus = offset === 0 ? `last ${unit}` : `the ${unit} before`;

  // the finished tasks, by day, the latest first
  const days: { day: string; tasks: TaskEntity[] }[] = [];
  for (const t of done) {
    const day = doneDay(t)!;
    if (days[days.length - 1]?.day !== day) days.push({ day, tasks: [] });
    days[days.length - 1].tasks.push(t);
  }
  const dayTitle = (day: string) =>
    day === today
      ? 'Today'
      : day === addDays(today, -1)
        ? 'Yesterday'
        : parse(day).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const listOf = (id: string) => lists.find((l) => l.id === id);

  return (
    <main className="tasks-pane stats-pane">
      <header className="pane-header">
        <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Menu">
          <Icon name="menu" />
        </button>
        <h1>Stats</h1>
      </header>
      <div className="task-scroll stats-scroll">
        <div className="stats-period">
          <button className="icon-btn" onClick={() => setOffset(offset - 1)} aria-label={`Previous ${unit}`}>
            <Icon name="back" />
          </button>
          <span className="stats-period-label">{periodLabel(period, offset, range.start, range.end)}</span>
          <button className="icon-btn stats-next" onClick={() => setOffset(offset + 1)} disabled={offset >= 0} aria-label={`Next ${unit}`}>
            <Icon name="back" />
          </button>
          <div className="segmented" role="radiogroup" aria-label="Period">
            {(
              [
                ['week', 'Week'],
                ['month', 'Month'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                role="radio"
                aria-checked={period === value}
                className={period === value ? 'on' : ''}
                onClick={() => {
                  setPeriod(value);
                  setOffset(0);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="stat-cards">
          <section className="stat-card">
            <b className="stat-num">{done.length}</b>
            <span className="stat-label">completed</span>
            <span className="stat-sub">
              {diff === 0 ? `Same as ${versus}` : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)} vs ${versus}`}
            </span>
          </section>
          <section className="stat-card">
            <b className="stat-num">{plural(run, 'day')}</b>
            <span className="stat-label">in a row</span>
            <span className="stat-sub">with something done</span>
          </section>
          <section className="stat-card">
            <b className="stat-num">{timely.rate === null ? '–' : `${Math.round(timely.rate * 100)}%`}</b>
            <span className="stat-label">on time</span>
            <span className="stat-sub">{timely.of ? `of ${plural(timely.of, 'task')} with a date` : 'No dated tasks done'}</span>
          </section>
        </div>

        <h3 className="group-title">{period === 'week' ? 'Done per day' : 'Done per week'}</h3>
        <div className="stat-chart" role="img" aria-label={bars.map((b) => `${short(b.date)}: ${b.count}`).join(', ')}>
          {bars.map((b) => (
            <div key={b.date} className="stat-bar">
              <span className="stat-bar-count">{b.count || ''}</span>
              <span className="stat-bar-track">
                <span className="stat-bar-fill" style={{ height: `${height(b.count)}%` }} />
              </span>
              <span className="stat-bar-label">
                {period === 'week' ? parse(b.date).toLocaleDateString(undefined, { weekday: 'short' }) : short(b.date)}
              </span>
            </div>
          ))}
        </div>

        {streaks.length > 0 && (
          <section>
            <h3 className="group-title">Streaks</h3>
            <ul className="task-list stat-streaks">
              {streaks.map(({ task, current, best, lastMiss }) => {
                const repeat = readRepeat(task.repeat);
                return (
                  <li key={task.id} className="task-row stat-row" onClick={() => onSelect(task.id)}>
                    <span className={`stat-flame ${current ? 'lit' : ''}`} aria-hidden="true">
                      <Icon name="flame" size={18} />
                    </span>
                    <div className="task-main">
                      <span className="task-title">{task.title || 'Untitled'}</span>
                      <span className="task-meta">{repeat ? describeRepeat(repeat) : ''}</span>
                    </div>
                    <div className="stat-streak-side">
                      <b>{current ? `${current} in a row` : lastMiss ? `Missed ${short(lastMiss)}` : 'Not started'}</b>
                      <span>best {best}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {perList.length > 0 && (
          <section>
            <h3 className="group-title">By list</h3>
            <ul className="stat-lists">
              {perList.map(({ listId, list, count }) => (
                <li key={listId}>
                  <span className="stat-list-name">
                    {list ? <ListIcon list={list} size={16} /> : <Icon name="list" size={16} />}
                    {list?.name ?? 'Deleted list'}
                  </span>
                  <span className="stat-list-bar">
                    <span
                      style={
                        {
                          width: `${(count / topList) * 100}%`,
                          '--bar': list ? iconColor(list.color, scheme) : 'var(--muted)',
                        } as CSSProperties
                      }
                    />
                  </span>
                  <span className="count">{count}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <h3 className="group-title">Finished{offset === 0 ? ` this ${unit}` : offset === -1 ? ` last ${unit}` : ''}</h3>
        {days.length === 0 && <p className="empty">Nothing completed {offset === 0 ? `this ${unit}` : 'in this period'} yet.</p>}
        {days.map(({ day, tasks }) => (
          <section key={day}>
            <h3 className="group-title stat-day">{dayTitle(day)}</h3>
            <ul className="task-list">
              {tasks.map((t) => {
                const list = listOf(t.listId);
                return (
                  <li key={t.id} className="task-row done stat-row" onClick={() => onSelect(t.id)}>
                    <span className="checkbox checked" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                    <div className="task-main">
                      <span className="task-title">{t.title || 'Untitled'}</span>
                      {list && (
                        <span className="task-meta">
                          <span className="list-chip">
                            <ListIcon list={list as ListEntity} size={13} />
                            {list.name}
                          </span>
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
