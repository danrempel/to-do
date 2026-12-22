import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { DRAWER_EDGE, drawerOffset, drawerSettle } from '../lib/swipe';

/** dnd-kit's press-and-hold starts at 250 ms; a sideways move after a hold belongs to the drag. */
const HOLD_MS = 240;
/** Movement before deciding whether this is a sideways swipe. */
const SLOP = 10;
/** Where a swipe can't start opening the drawer: rows swipe themselves, controls keep their touches. */
const OWN_TOUCHES = '.task-row, button, a, input, textarea, select, label, [contenteditable], .undo-toast';

/**
 * Whether the touch is in something that scrolls sideways and can still scroll back toward its
 * start (the Stats cards on a phone): a right swipe there scrolls it, not the drawer. Once it is
 * back at the start, the swipe opens the drawer as anywhere else.
 */
function inSidewaysScroller(target: Element): boolean {
  for (let el: Element | null = target; el && !el.matches('.content'); el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth || el.scrollLeft <= 0) continue;
    const overflow = getComputedStyle(el).overflowX;
    if (overflow === 'auto' || overflow === 'scroll') return true;
  }
  return false;
}

/**
 * Sliding the menu drawer with a finger (phone layout only): swipe right from empty space,
 * the header or near the left edge to open it, swipe left on it or beside it to close. The
 * drawer follows the finger by inline styles (no re-render per move); letting go hands over to
 * the open state, so Back, the bar color and the rest work as when using the menu button.
 * Returns whether a drag is under way (the backdrop shows while opening).
 */
export function useDrawerSwipe(open: boolean, setOpen: (open: boolean) => void, enabled: boolean): boolean {
  const [dragging, setDragging] = useState(false);
  const state = useRef({ open, setOpen });
  state.current = { open, setOpen };

  useEffect(() => {
    if (!enabled) return;
    let g: { x: number; y: number; t: number; wasOpen: boolean; width: number; claimed: boolean; dx: number } | null = null;
    const sidebar = () => document.querySelector<HTMLElement>('.sidebar');
    const backdrop = () => document.querySelector<HTMLElement>('.drawer-backdrop');

    const clearStyles = () => {
      const s = sidebar();
      if (s) s.style.transform = s.style.transition = s.style.boxShadow = '';
      const b = backdrop();
      if (b) b.style.opacity = '';
    };

    const onStart = (e: TouchEvent) => {
      g = null;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const target = e.target instanceof Element ? e.target : null;
      if (!target || document.querySelector('.modal-backdrop, .lightbox')) return;
      const wasOpen = state.current.open;
      const starts = wasOpen
        ? !!target.closest('.sidebar, .drawer-backdrop')
        : !!target.closest('.content') && !inSidewaysScroller(target) && (t.clientX < DRAWER_EDGE || !target.closest(OWN_TOUCHES));
      if (!starts) return;
      g = { x: t.clientX, y: t.clientY, t: e.timeStamp, wasOpen, width: sidebar()?.offsetWidth || 280, claimed: false, dx: 0 };
    };

    const onMove = (e: TouchEvent) => {
      if (!g || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (!g.claimed) {
        if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
        const sideways = Math.abs(dx) > Math.abs(dy) * 1.2;
        const right = g.wasOpen ? dx < 0 : dx > 0;
        // a hold first means a drag (dnd-kit) or a long press; up and down is scrolling
        if (e.timeStamp - g.t > HOLD_MS || !sideways || !right) {
          g = null;
          return;
        }
        g.claimed = true;
        setDragging(true);
        const s = sidebar();
        if (s) {
          s.style.transition = 'none';
          s.style.boxShadow = 'var(--shadow)';
        }
      }
      if (e.cancelable) e.preventDefault(); // the page mustn't scroll under a sliding drawer
      g.dx = dx;
      const off = drawerOffset(dx, g.width, g.wasOpen);
      const s = sidebar();
      if (s) s.style.transform = `translateX(${off}px)`;
      const b = backdrop();
      if (b) b.style.opacity = String(1 + off / g.width);
    };

    const onEnd = (e: TouchEvent) => {
      const done = g;
      g = null;
      if (!done?.claimed) return;
      const next = e.type === 'touchcancel' ? done.wasOpen : drawerSettle(done.dx, e.timeStamp - done.t, done.width, done.wasOpen);
      flushSync(() => {
        if (next !== state.current.open) state.current.setOpen(next);
        setDragging(false);
      });
      // with the class now right, dropping the inline position animates from where the finger left it
      clearStyles();
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
      clearStyles();
      setDragging(false);
    };
  }, [enabled]);

  return dragging;
}
