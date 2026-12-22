import { useEffect, useRef, type CSSProperties } from 'react';
import { Confetti } from './Confetti';
import { Icon, useBackToClose, useCoverBar } from './ui';
import { JrpgMoveFx } from './JrpgMoves';
import { CELEBRATION_MS, CELEBRATION_NAMES, DONE_DELAY, isJrpgMove, pickCelebration, type Celebration as Kind } from '../lib/celebrate';
import { barColors } from '../lib/theme';

// in memory only: so the same one doesn't play twice in a row
let last: Kind | null = null;

/** The next celebration to play; with reduced motion, confetti, which then hides itself. */
export function nextCelebration(): Kind {
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return 'confetti';
  last = pickCelebration(Math.random(), last);
  return last;
}

/**
 * The "All done" moment over the task pane. Besides confetti, each one plays over copies of the
 * tasks just completed (the real rows are already gone), then "All done for today" shows under it.
 * Styles are in styles.css (.fx) and celebrations.css (the sprite moves); reduced motion hides them all.
 */
export function Celebration({ kind, done }: { kind: Kind; done: string[] }) {
  if (kind === 'confetti') return <Confetti />;
  return (
    <div className={`fx fx-${kind}${isJrpgMove(kind) ? ' fx-jrpg' : ''}`} aria-hidden="true">
      {/* the pane darkens under the fight, and clears as "All done for today" comes in */}
      <div className="fx-dim" style={{ animationDuration: `${DONE_DELAY[kind] + 0.25}s` }} />
      {isJrpgMove(kind) ? <JrpgMoveFx move={kind} rows={done.length} ghosts={<Ghosts done={done} />} /> : <Suplex done={done} />}
    </div>
  );
}

/**
 * Copies of the tasks just completed, where the list was. They use the task list's own classes,
 * so each theme draws them as its rows (a window of rows in the 16-bit themes).
 */
function Ghosts({ done, className, rowStyle }: { done: string[]; className?: string; rowStyle?: (i: number) => CSSProperties }) {
  return (
    <div className={`fx-ghosts task-list ${className ?? ''}`}>
      {done.map((title, i) => (
        <div key={i} className="task-row done fx-row" style={rowStyle?.(i)}>
          <span className="checkbox checked">
            <Icon name="check" size={14} />
          </span>
          <div className="task-main">
            <span className="task-title">{title || 'Untitled'}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Sabin from Final Fantasy VI suplexes the finished list, using the owner's own sprite sheet
 * (public/celebrate/sabin.png, 16×24 frames, drawn at 5×).
 */
function Suplex({ done }: { done: string[] }) {
  return (
    <div className="fx-shake fx-suplex-shake">
      <div className="fx-stage">
        <Ghosts done={done} className="fx-slammed" />
        <div className="fx-menu">Suplex</div>
        <div className="fx-sabin" />
        <div className="fx-puff" style={{ left: '10%', animationDelay: '1.9s' }} />
        <div className="fx-puff" style={{ left: '50%', width: 110, animationDelay: '1.95s' }} />
        <div className="fx-damage">9999</div>
      </div>
    </div>
  );
}

const SAMPLE = ['Water plants', 'Morning stretch', 'Answer email'];

/**
 * Settings → Appearance → Celebrations: plays one over three sample tasks, laid out as in My Day,
 * then shows "All done for today". It closes by itself when done, on a tap, or with Back.
 */
export function CelebrationPreview({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  useBackToClose(true, onClose);
  useCoverBar(true, barColors.page);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const timer = setTimeout(() => close.current(), CELEBRATION_MS[kind] + 1800);
    return () => clearTimeout(timer);
  }, [kind]);
  const afterFx = kind !== 'confetti';
  return (
    <div className="fx-preview" role="dialog" aria-label={`Preview: ${CELEBRATION_NAMES[kind]}`} onClick={onClose}>
      <h1 className="fx-preview-title">My Day</h1>
      <div
        className={`all-done fresh${afterFx ? ' after-fx' : ''}`}
        style={afterFx ? ({ '--done-delay': `${DONE_DELAY[kind]}s` } as CSSProperties) : undefined}
      >
        <span className="all-done-mark">
          <Icon name="check" size={32} />
        </span>
        <h2>All done for today</h2>
      </div>
      <Celebration kind={kind} done={SAMPLE} />
      <button className="btn fx-preview-close" onClick={onClose}>
        Close
      </button>
    </div>
  );
}
