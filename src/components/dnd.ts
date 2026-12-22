import { useRef } from 'react';
import { MouseSensor, TouchSensor, useSensor, useSensors, type Modifier } from '@dnd-kit/core';

/** Drag settings for App's DragArea: sidebar lists and sections, and task rows. */
export function useDragSensors() {
  return useSensors(
    // mouse: start dragging after moving 6px, so a plain click still works
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // touch: press and hold, so tapping and scrolling still work
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
}

/** Items only move up and down. */
export const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/**
 * The mouse-up that ends a drag also fires a click on the dragged item. This swallows it,
 * so dropping an item doesn't also open it.
 */
export function useDragClickGuard() {
  const dragging = useRef(false);
  return {
    onDragStart: () => {
      dragging.current = true;
    },
    onDragFinish: () => {
      setTimeout(() => (dragging.current = false));
    },
    /** Whether a click now would be the one ending a drag. */
    dragging: () => dragging.current,
    /** Wrap a click handler: it is skipped if the click ended a drag. */
    guard: (fn: () => void) => () => {
      if (!dragging.current) fn();
    },
  };
}
