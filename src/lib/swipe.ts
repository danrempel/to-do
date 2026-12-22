/**
 * Decides what a finished horizontal swipe in the photo viewer does: 1 shows the next photo
 * (finger moved left), -1 the previous one, 0 stays. A swipe counts when it is mostly sideways
 * and either long enough (a fifth of the width, at least 50 px) or quick (a flick).
 */
export function swipeStep(dx: number, dy: number, ms: number, width: number): -1 | 0 | 1 {
  const ax = Math.abs(dx);
  if (ax < 30 || ax < Math.abs(dy)) return 0;
  const far = ax >= Math.max(50, width * 0.2);
  const flick = ms > 0 && ax / ms >= 0.5;
  if (!far && !flick) return 0;
  return dx < 0 ? 1 : -1;
}

/** How far the photo follows the finger: freely, but with resistance past the first or last photo. */
export function swipeOffset(dx: number, index: number, count: number): number {
  const atEdge = (dx > 0 && index <= 0) || (dx < 0 && index >= count - 1);
  return atEdge ? dx / 4 : dx;
}

/** The index a step lands on, staying put at either end (no wrap-around). */
export function stepIndex(index: number, step: number, count: number): number {
  return Math.min(Math.max(index + step, 0), Math.max(count - 1, 0));
}

// ---------- swiping a task row (phone) ----------

export type RowSwipe = 'complete' | 'reschedule';

/** How far a row must be dragged before letting go acts: about a third of the row, at most 120 px. */
export const rowSwipeThreshold = (width: number) => Math.min(120, Math.max(width * 0.3, 60));

/** The action a row dragged by `dx` would take if let go now: right completes, left reschedules. */
export function rowSwipeAction(dx: number, width: number, canReschedule: boolean, canComplete = true): RowSwipe | null {
  if (Math.abs(dx) < rowSwipeThreshold(width)) return null;
  if (dx > 0) return canComplete ? 'complete' : null;
  return canReschedule ? 'reschedule' : null;
}

/** How far the row follows the finger: freely, but with resistance in a direction that does nothing. */
export function rowSwipeOffset(dx: number, width: number, canReschedule: boolean, canComplete = true): number {
  if (dx < 0 && !canReschedule) return dx / 4;
  if (dx > 0 && !canComplete) return dx / 4;
  return Math.max(Math.min(dx, width), -width);
}

// ---------- sliding the menu drawer (phone) ----------

/**
 * Touches starting this close to the left edge open the drawer even over a task row. Android's
 * own Back gesture takes the outermost part when gesture navigation is on, so this reaches past it.
 */
export const DRAWER_EDGE = 48;

/** Where the drawer sits (translateX, from -width closed to 0 open) while dragged by `dx`. */
export function drawerOffset(dx: number, width: number, wasOpen: boolean): number {
  const at = wasOpen ? dx : dx - width;
  return Math.min(0, Math.max(-width, at));
}

/**
 * Whether the drawer ends up open when let go: a quick flick decides by its direction,
 * otherwise it stays on whichever side of halfway it was dragged to.
 */
export function drawerSettle(dx: number, ms: number, width: number, wasOpen: boolean): boolean {
  const speed = ms > 0 ? dx / ms : 0;
  if (Math.abs(speed) >= 0.4 && Math.abs(dx) >= 20) return speed > 0;
  return drawerOffset(dx, width, wasOpen) > -width / 2;
}
