import { listIcon } from '../lib/listIcons';
import { iconColor, useTheme } from '../lib/theme';
import type { ListEntity } from '../lib/types';

/** A list's icon in the list's color, kept visible on light and dark (decorative: the name is beside it). */
export function ListIcon({ list, size = 18, className = '' }: { list: Pick<ListEntity, 'icon' | 'isInbox' | 'color'>; size?: number; className?: string }) {
  const { scheme } = useTheme();
  return (
    <svg
      className={`list-icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={iconColor(list.color, scheme)}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={listIcon(list).d} />
    </svg>
  );
}
