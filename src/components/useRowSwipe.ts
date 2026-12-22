import { useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { DRAWER_EDGE, rowSwipeAction, rowSwipeOffset, type RowSwipe } from '../lib/swipe';
import { FULL_SCREEN_DIALOGS } from './ui';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** dnd-kit's press-and-hold (dnd.ts) starts at 250 ms; a sideways move after that belongs to the drag. */
const HOLD_MS = 240;
/** Holding a row still this long starts picking several tasks. */
const LONG_PRESS_MS = 500;

/**
 * Swiping a task row with a finger: right completes, left reschedules. Mouse and pen are left
 * alone (desktop has the checkbox and the task panel). The row follows the finger; letting go
 * past the threshold acts, otherwise it springs back. The browser keeps vertical scrolling
 * (touch-action: pan-y), and if it takes the gesture over, the pointer is cancelled.
 *
 * Holding a row still (long press) calls onLongPress: at once in most lists, but in a manual
 * list only when let go without moving, since there holding and moving drags the row.
 */
export function useRowSwipe({
  sortable,
  disabled = false,
  canReschedule,
  canComplete = true,
  onComplete,
  onReschedule,
  onLongPress,
}: {
  /** In a manually sorted list, where press-and-hold drags the row. */
  sortable: boolean;
  /** While picking several tasks, rows don't swipe. */
  disabled?: boolean;
  canReschedule: boolean;
  /** Notes can't be completed: swiping right only gives way a little. */
  canComplete?: boolean;
  onComplete: () => Promise<void> | void;
  onReschedule: () => void;
  onLongPress?: () => void;
}) {
  const [dx, setDxState] = useState(0);
  const dxNow = useRef(0);
  const setDx = (v: number) => {
    dxNow.current = v;
    setDxState(v);
  };
  const [leaving, setLeaving] = useState(false);
  /** Finger down and moving the row (no transition); otherwise changes animate. */
  const [active, setActive] = useState(false);
  /** Springing back to rest after letting go. */
  const [settling, setSettling] = useState(false);
  const width = useRef(0);
  const start = useRef<{
    id: number;
    x: number;
    y: number;
    t: number;
    swiping: boolean;
    gaveUp: boolean;
    /** Moved past a tap's wobble: no long press. */
    moved: boolean;
    /** Held long enough for a long press. */
    held: boolean;
  } | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** Clicks until this time are the end of a long press, not a tap. */
  const longPressUntil = useRef(0);
  const armed = useRef<RowSwipe | null>(null);
  /** The click that follows a swipe must not open the task. */
  const justSwiped = useRef(false);

  const reset = () => {
    start.current = null;
    armed.current = null;
    setActive(false);
    if (dxNow.current) {
      setSettling(true);
      setTimeout(() => setSettling(false), 200);
    }
    setDx(0);
  };

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'touch' || leaving || disabled) return;
    // near the left edge, a swipe slides the menu drawer open instead (useDrawerSwipe)
    if (e.clientX < DRAWER_EDGE && window.matchMedia(FULL_SCREEN_DIALOGS).matches) return;
    width.current = e.currentTarget.clientWidth;
    const s = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, swiping: false, gaveUp: false, moved: false, held: false };
    start.current = s;
    clearTimeout(holdTimer.current);
    if (onLongPress) {
      holdTimer.current = setTimeout(() => {
        if (start.current !== s || s.moved || s.swiping) return;
        s.held = true;
        navigator.vibrate?.(12);
        if (!sortable) onLongPress();
      }, LONG_PRESS_MS);
    }
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId || s.gaveUp) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!s.swiping) {
      if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
      s.moved = true;
      clearTimeout(holdTimer.current);
      if (s.held && !sortable) {
        s.gaveUp = true; // the long press already happened
        return;
      }
      // mostly vertical is a scroll; after the hold, it is a drag to reorder
      if (Math.abs(mx) <= Math.abs(my) * 1.2 || (sortable && e.timeStamp - s.t > HOLD_MS)) {
        s.gaveUp = true;
        return;
      }
      s.swiping = true;
      setActive(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const offset = rowSwipeOffset(mx, width.current, canReschedule, canComplete);
    const action = rowSwipeAction(offset, width.current, canReschedule, canComplete);
    if (action !== armed.current) {
      armed.current = action;
      if (action) navigator.vibrate?.(8); // a small tick when letting go would now act
    }
    setDx(offset);
  };

  const finish = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    clearTimeout(holdTimer.current);
    if (s.held && !s.moved) {
      start.current = null;
      longPressUntil.current = Date.now() + 350;
      if (sortable && !cancelled) onLongPress?.();
      return;
    }
    const action = cancelled ? null : armed.current;
    if (s.swiping) {
      justSwiped.current = true;
      setTimeout(() => (justSwiped.current = false), 0);
    }
    if (action === 'complete') {
      start.current = null;
      armed.current = null;
      setActive(false);
      // slide the row out, then complete (the row usually leaves the list; if not, it comes back)
      setLeaving(true);
      setDx(width.current);
      setTimeout(
        async () => {
          try {
            await onComplete();
          } finally {
            setLeaving(false);
            setDx(0);
          }
        },
        reducedMotion() ? 0 : 180,
      );
      return;
    }
    reset();
    if (action === 'reschedule') onReschedule();
  };

  const ease = reducedMotion() ? 'none' : 'transform 0.18s ease-out';
  const style: CSSProperties | undefined = dx
    ? { transform: `translateX(${dx}px)`, transition: active ? 'none' : ease }
    : settling
      ? { transition: ease }
      : undefined;
  return {
    dx,
    /** Which action letting go would take now (for the coloured background). */
    armed: leaving ? ('complete' as const) : armed.current,
    swiping: dx !== 0 || leaving,
    style,
    /** Wrap the row's click: skipped if it ended a swipe. */
    guard:
      <E,>(fn: (e: E) => void) =>
      (e: E) => {
        if (!justSwiped.current && Date.now() > longPressUntil.current) fn(e);
      },
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: PointerEvent<HTMLElement>) => finish(e, false),
      onPointerCancel: (e: PointerEvent<HTMLElement>) => finish(e, true),
      // a long press with a finger would otherwise open the browser's menu or select text
      onContextMenu: (e: MouseEvent) => {
        if (start.current || Date.now() <= longPressUntil.current) e.preventDefault();
      },
    },
  };
}
