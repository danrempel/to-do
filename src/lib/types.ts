interface Base {
  id: string;
  createdAt: number;
  updatedAt: number;
}

export interface ListEntity extends Base {
  type: 'list';
  name: string;
  color: string;
  order: number;
  /** The default list. There is one per vault and it cannot be deleted. */
  isInbox?: boolean;
  /** How open tasks are sorted: by due date (default), as dragged, A–Z or Z–A. Read it with listSort(). */
  sort?: 'due' | 'manual' | 'az' | 'za';
  /** Shown behind the list's tasks. Read it with readBackground() in theme.ts. */
  background?: ListBackground;
  /** In the Trash since this time (ms). Missing means not deleted. */
  trashedAt?: number;
  /** Where an imported list came from (e.g. 'mstodo:<id>'), so importing again doesn't duplicate it. */
  importedFrom?: string;
  /** The sidebar section it is filed under. Missing (or a section that no longer exists) means none. */
  sectionId?: string;
  /** The icon beside its name (an id from listIcons.ts). Missing means the default. */
  icon?: string;
  /** A notes list: its open items can't be completed and stay out of the to-do views (notes.ts). */
  notes?: boolean;
  /**
   * Shared by link (sharedList.ts): the share's server id and its own key, which only the link and
   * this encrypted record hold. Read it with readListShare(). Missing means not shared.
   */
  share?: { id: string; key: string };
}

/** A heading in the sidebar that groups lists (for example Personal and Work). */
export interface SectionEntity extends Base {
  type: 'section';
  name: string;
  order: number;
  /** How its lists are ordered: as dragged (default), A–Z or Z–A. Read it with sectionSort(). */
  sort?: 'manual' | 'az' | 'za';
}

export type ListBackground =
  /** A pattern drawn from the list's color. */
  | { kind: 'preset'; preset: string }
  /** A photo, stored as an encrypted attachment owned by the list; fade 0–90 (% veil over it). */
  | { kind: 'image'; attachmentId: string; fade?: number };

export interface TaskEntity extends Base {
  type: 'task';
  listId: string;
  title: string;
  notes: string;
  /** Local date, YYYY-MM-DD */
  due: string | null;
  /** Local time, HH:MM (only used when due is set) */
  dueTime: string | null;
  done: boolean;
  doneAt: number | null;
  /** Position within its list when the list is sorted manually (lower = higher up). */
  order?: number;
  /** Repeats when completed: the task moves to its next date. Read it with readRepeat(). */
  repeat?: Repeat;
  /** On a completed copy of a repeating task (kept for history): the repeating task's id. */
  repeatOf?: string;
  /** Flagged as important: shown in the Important view. Missing means not important. */
  important?: boolean;
  /** In the Trash since this time (ms). Missing means not deleted. */
  trashedAt?: number;
  /** Deleted together with its list (this list id): restoring the list brings it back too. */
  trashedWith?: string;
  /** Subtasks, in order. Read it with readChecklist(). */
  checklist?: Subtask[];
  /** Where an imported task came from (e.g. 'mstodo:<id>'), so importing again doesn't duplicate it. */
  importedFrom?: string;
  /** In My Day on this local date (YYYY-MM-DD); any other date, or missing, means not in My Day. */
  myDay?: string;
  /**
   * The reminder was snoozed until this time (ms). It applies only while the due date and time
   * are still `due` ('YYYY-MM-DD HH:MM'), so changing them, or a repeat moving on, ends it.
   */
  snoozed?: { until: number; due: string };
}

export interface Subtask {
  id: string;
  text: string;
  done: boolean;
}

export interface Repeat {
  unit: 'day' | 'week' | 'month' | 'year';
  /** Every N units (1 = every day/week/month/year). */
  every: number;
  /** For weekly repeats: which weekdays (0 = Sunday … 6 = Saturday). */
  weekdays?: number[];
  /** For monthly and yearly repeats: the day of the month to keep (the 31st stays the 31st where it exists). */
  monthDay?: number;
  /** 'done': count from the day it is completed, rather than from the due date. */
  from?: 'done';
}

export interface AttachmentEntity extends Base {
  type: 'attachment';
  /** The task it is attached to; for a list background, the list's id. */
  taskId: string;
  /** 'background': a list's background photo, not shown among task attachments. */
  purpose?: 'background';
  name: string;
  mime: string;
  size: number;
  width: number;
  height: number;
  /** Small image preview as a data: URL (inside the encrypted record); '' for non-image files. */
  thumb: string;
}

export type Entity = ListEntity | TaskEntity | AttachmentEntity | SectionEntity;

/** A record as stored locally, on the server and in backups: everything but the id is opaque. */
export interface WireRecord {
  id: string;
  updatedAt: number;
  deleted: boolean;
  /** base64(iv || ciphertext); empty for deleted records */
  data: string;
}

export const LIST_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#64748b'];
