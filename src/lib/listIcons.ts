/**
 * The icons a list can show beside its name, drawn as 24×24 line art in the list's color
 * (ListIcon.tsx). A list stores only the icon's id (`ListEntity.icon`); an id this version
 * doesn't know, from a newer device, falls back like a missing one.
 */
import type { ListEntity } from './types';

export interface ListIconDef {
  id: string;
  label: string;
  d: string;
}

export const LIST_ICONS: ListIconDef[] = [
  { id: 'list', label: 'List', d: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01' },
  { id: 'inbox', label: 'Inbox', d: 'M3 13h5l1 3h6l1-3h5M5 5h14l2 8v6H3v-6z' },
  { id: 'check', label: 'Checklist', d: 'M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11' },
  { id: 'star', label: 'Star', d: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z' },
  { id: 'heart', label: 'Heart', d: 'M12 20s-7-4.4-9.3-9A5 5 0 0112 6a5 5 0 019.3 5c-2.3 4.6-9.3 9-9.3 9z' },
  { id: 'home', label: 'Home', d: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6' },
  { id: 'briefcase', label: 'Work', d: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18' },
  { id: 'building', label: 'Office', d: 'M4 21V3h11v18M15 9h5v12M2 21h20M8 7h3M8 11h3M8 15h3' },
  { id: 'cart', label: 'Groceries', d: 'M3 4h2l2.4 11h11.2L21 8H6.2M9 20h.01M18 20h.01' },
  { id: 'bag', label: 'Shopping', d: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2' },
  { id: 'gift', label: 'Gifts', d: 'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C10 4 6 4 6 6.5S12 8 12 8zM12 8c2-4 6-4 6-1.5S12 8 12 8' },
  { id: 'food', label: 'Food', d: 'M6 3v6a2 2 0 004 0V3M8 9v12M16 21V3c2 1 3 4 3 7h-3' },
  { id: 'coffee', label: 'Coffee', d: 'M4 8h13v6a5 5 0 01-5 5H9a5 5 0 01-5-5zM17 10h1.5a2.5 2.5 0 010 5H17M8 2v3M12 2v3' },
  { id: 'dumbbell', label: 'Fitness', d: 'M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12' },
  { id: 'health', label: 'Health', d: 'M10.5 20.5a5 5 0 01-7-7l10-10a5 5 0 017 7zM8.5 8.5l7 7' },
  { id: 'leaf', label: 'Garden', d: 'M5 21c0-9 6-15 16-16-1 10-7 16-16 16zM5 21l8-8' },
  { id: 'paw', label: 'Pets', d: 'M8 9a2 2 0 100-4 2 2 0 000 4zM16 9a2 2 0 100-4 2 2 0 000 4zM4.5 14a2 2 0 100-4 2 2 0 000 4zM19.5 14a2 2 0 100-4 2 2 0 000 4zM12 20c-3 0-5-1.5-5-3.5S9.5 12 12 12s5 2.5 5 4.5-2 3.5-5 3.5z' },
  { id: 'user', label: 'Personal', d: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21v-1a8 8 0 0116 0v1' },
  { id: 'users', label: 'Family', d: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21v-1a6 6 0 0112 0v1M16 3.5a4 4 0 010 7.5M22 21v-1a6 6 0 00-4-5.7' },
  { id: 'money', label: 'Money', d: 'M12 3v18M16 7h-6a2.5 2.5 0 000 5h4a2.5 2.5 0 010 5H8' },
  { id: 'card', label: 'Bills', d: 'M3 6h18v12H3zM3 10h18M7 15h3' },
  { id: 'file', label: 'Documents', d: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6' },
  { id: 'book', label: 'Reading', d: 'M4 19V5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zm0 0a2 2 0 002 2h13M8 7h7' },
  { id: 'school', label: 'School', d: 'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5' },
  { id: 'idea', label: 'Ideas', d: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z' },
  { id: 'target', label: 'Goals', d: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16a4 4 0 100-8 4 4 0 000 8zM12 12h.01' },
  { id: 'calendar', label: 'Events', d: 'M3 6a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2zM16 2v4M8 2v4M3 10h18' },
  { id: 'clock', label: 'Later', d: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2' },
  { id: 'map', label: 'Travel', d: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14' },
  { id: 'car', label: 'Car', d: 'M3 13l2-6h14l2 6v5H3zM3 13h18M7 18v2M17 18v2M7 15.5h.01M17 15.5h.01' },
  { id: 'tool', label: 'Repairs', d: 'M15 4a5 5 0 00-4.6 7L4 17.4V20h2.6l6.4-6.4A5 5 0 0020 9l-3 1-2-2 1-3z' },
  { id: 'code', label: 'Code', d: 'M8 7l-5 5 5 5M16 7l5 5-5 5' },
  { id: 'laptop', label: 'Computer', d: 'M4 5h16v11H4zM2 19h20' },
  { id: 'mail', label: 'Email', d: 'M3 5h18v14H3zM3 6l9 7 9-7' },
  { id: 'phone', label: 'Calls', d: 'M8 2h8a1 1 0 011 1v18a1 1 0 01-1 1H8a1 1 0 01-1-1V3a1 1 0 011-1zM11 18h2' },
  { id: 'music', label: 'Music', d: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z' },
  { id: 'film', label: 'Movies', d: 'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4' },
  { id: 'camera', label: 'Photos', d: 'M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 100-8 4 4 0 000 8z' },
  { id: 'game', label: 'Games', d: 'M6 9h12a4 4 0 014 4v1a3 3 0 01-5.2 2L15 14H9l-1.8 2A3 3 0 012 14v-1a4 4 0 014-4zM8 11v4M6 13h4M15.5 12.5h.01M17.5 14.5h.01' },
  { id: 'palette', label: 'Hobbies', d: 'M12 3a9 9 0 000 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.2 0-1.1.9-2 2-2h2.5A4.5 4.5 0 0022 10c0-3.9-4.5-7-10-7zM7.5 11h.01M10 7h.01M15 7h.01' },
  { id: 'tag', label: 'Tag', d: 'M3 3h8l10 10-8 8L3 11zM7.5 7.5h.01' },
  { id: 'flag', label: 'Flag', d: 'M5 21V4M5 4h11l-2 4.5L16 13H5' },
];

const BY_ID = new Map(LIST_ICONS.map((i) => [i.id, i]));

/** The icon a list shows: its own, else an inbox for the Inbox and a plain list for others. */
export function listIcon(list: Pick<ListEntity, 'icon' | 'isInbox'>): ListIconDef {
  return (list.icon && BY_ID.get(list.icon)) || BY_ID.get(list.isInbox ? 'inbox' : 'list')!;
}
