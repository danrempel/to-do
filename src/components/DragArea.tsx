import { useState, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCenter,
  pointerWithin,
  useDroppable,
  type CollisionDetection,
  type Modifier,
} from '@dnd-kit/core';
import { useDragSensors } from './dnd';
import { useStore } from '../lib/store';
import type { ListEntity, TaskEntity } from '../lib/types';
import { inMyDay } from '../lib/myDay';
import { isNote } from '../lib/notes';
import { localDate } from '../lib/dates';
import { TaskRow } from './TaskList';

/**
 * One drag area for the whole app, so a task can be dragged out of the list and dropped on the
 * sidebar: on a list to move it there, on My Day to add it, on Important to flag it.
 *
 * Every draggable says what it is in its data: `{ type: 'task', ids }` for a task row (ids: the
 * tasks it carries, several when it is one of the picked ones) and `{ type: 'sidebar' }` for a list
 * or section in the sidebar. Drop targets are `{ type: 'drop', to }`. The sidebar and the task list
 * act on drops themselves (useDndMonitor), as they did with their own drag areas.
 */

export type DropTo = { kind: 'list'; listId: string } | { kind: 'myday' } | { kind: 'important' };

export interface TaskDrag {
  type: 'task';
  /** The tasks being moved: this one, or every picked task when it is one of them. */
  ids: string[];
  /** In a manually sorted list, the row can also be dropped among its neighbours. */
  sortable: boolean;
}

/** Wide layout: the sidebar is beside the list, so tasks can travel to it. */
const sidebarShown = () => typeof matchMedia === 'function' && matchMedia('(min-width: 721px)').matches;

const typeOf = (data: unknown) => (data as { type?: string } | undefined)?.type;

// a task finds a sidebar target under the pointer first, then its neighbours in a manual list;
// sidebar rows only ever land among other sidebar rows
const collide: CollisionDetection = (args) => {
  const only = (type: string) => args.droppableContainers.filter((c) => typeOf(c.data.current) === type);
  if (typeOf(args.active.data.current) === 'task') {
    const hit = pointerWithin({ ...args, droppableContainers: only('drop') });
    if (hit.length) return hit;
    return closestCenter({ ...args, droppableContainers: only('task') });
  }
  return closestCenter({ ...args, droppableContainers: only('sidebar') });
};

// tasks move freely where the sidebar is there to reach; everything else stays in its column
const axis: Modifier = ({ transform, active }) =>
  typeOf(active?.data.current) === 'task' && sidebarShown() ? transform : { ...transform, x: 0 };

// the copy hangs just below and right of the pointer, like a label on it: the sidebar item under
// the pointer stays in view, and the title stays on screen (grabbed in the middle, a wide row
// would reach past the window's left edge)
const nearPointer: Modifier = ({ transform, activatorEvent, activeNodeRect }) => {
  const e = activatorEvent as MouseEvent | null;
  if (!sidebarShown() || typeof e?.clientX !== 'number' || !activeNodeRect) return transform;
  return {
    ...transform,
    x: transform.x + e.clientX - activeNodeRect.left + 14,
    y: transform.y + e.clientY - activeNodeRect.top + 14,
  };
};

export function DragArea({ children }: { children: ReactNode }) {
  const s = useStore();
  const sensors = useDragSensors();
  const [dragged, setDragged] = useState<TaskDrag | null>(null);
  const first = dragged ? (s.get(dragged.ids[0]) as TaskEntity | undefined) : undefined;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collide}
      modifiers={[axis]}
      onDragStart={({ active }) => setDragged(typeOf(active.data.current) === 'task' ? (active.data.current as TaskDrag) : null)}
      onDragEnd={() => setDragged(null)}
      onDragCancel={() => setDragged(null)}
    >
      {children}
      {/* a copy of the row follows the pointer, so it isn't clipped by the list's scrolling pane.
          Only for tasks: sidebar rows move themselves, and an overlay, even an empty one, would
          take their place in working out where they land */}
      {dragged && first?.type === 'task' && (
        <DragOverlay dropAnimation={null} modifiers={[nearPointer]}>
          <ul className="task-list drag-overlay">
            <TaskRow task={first} selected={false} onSelect={() => {}} />
            {dragged.ids.length > 1 && <span className="drag-count">{dragged.ids.length}</span>}
          </ul>
        </DragOverlay>
      )}
    </DndContext>
  );
}

/**
 * Makes a sidebar item a place to drop tasks. `over` is true while tasks that would change are
 * held over it (not, say, over the list they are already in).
 */
export function useTaskDrop(to: DropTo) {
  const s = useStore();
  const id = to.kind === 'list' ? `to:${to.listId}` : `to:${to.kind}`;
  const { setNodeRef, isOver, active } = useDroppable({ id, data: { type: 'drop', to } });
  const drag = typeOf(active?.data.current) === 'task' ? (active!.data.current as TaskDrag) : null;
  const tasks = (drag?.ids ?? []).map((i) => s.get(i) as TaskEntity | undefined).filter((t) => t?.type === 'task');
  const today = localDate();
  const changes = tasks.some((t) =>
    to.kind === 'list'
      ? t!.listId !== to.listId
      : to.kind === 'important'
        ? !t!.important
        : !t!.done && !inMyDay(t!, today) && !isNote(t!, s.get(t!.listId) as ListEntity | undefined),
  );
  return { ref: setNodeRef, over: isOver && changes, dragging: !!drag };
}
