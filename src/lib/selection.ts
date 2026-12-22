/** Picking several tasks at once (pure, tested). The picked set holds ids only, in memory. */

/** Pick or unpick one task. */
export function togglePick(picked: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(picked);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/**
 * Shift-click: pick every task shown between the last one clicked (`anchor`) and `id`,
 * keeping what was already picked. Without a usable anchor it picks just `id`.
 */
export function pickRange(picked: ReadonlySet<string>, shown: readonly string[], anchor: string | null, id: string): Set<string> {
  const next = new Set(picked);
  const to = shown.indexOf(id);
  const from = anchor ? shown.indexOf(anchor) : -1;
  if (to < 0) return next;
  if (from < 0) {
    next.add(id);
    return next;
  }
  const [a, b] = from < to ? [from, to] : [to, from];
  for (const x of shown.slice(a, b + 1)) next.add(x);
  return next;
}

/** The picked tasks still shown, in the order they are shown (tasks completed or moved elsewhere drop out). */
export function pickedInOrder(picked: ReadonlySet<string>, shown: readonly string[]): string[] {
  return shown.filter((id) => picked.has(id));
}
