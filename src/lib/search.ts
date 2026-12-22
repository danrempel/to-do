/**
 * Search across all lists. It runs entirely on the device, over the data the app has already
 * decrypted in memory, so nothing about a search is sent anywhere.
 *
 * Matching ignores capitals and accents ("cafe" finds "Café"), and every word of the query must
 * appear somewhere in the task: its title, notes, subtasks or an attachment's file name.
 */
import type { TaskEntity } from './types';
import { readChecklist } from './checklist';

/** A part of a text, marked if it matched the query. */
export interface Piece {
  text: string;
  hit: boolean;
}

export interface SearchHit {
  task: TaskEntity;
  /** The title, split into matched and unmatched pieces. */
  title: Piece[];
  /** A short excerpt around the first match in the notes (or a matching subtask). */
  snippet: Piece[] | null;
  /** Attachment names that matched, highlighted. */
  files: Piece[][];
  /** Whether the title itself matched every word (these come first). */
  inTitle: boolean;
}

/** Lowercase, accents removed, with a map from each folded character back to the original text. */
function fold(text: string): { folded: string; map: number[] } {
  let folded = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of text) {
    const f = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (let k = 0; k < f.length; k++) map.push(i);
    folded += f;
    i += ch.length;
  }
  map.push(text.length);
  return { folded, map };
}

export function queryWords(query: string): string[] {
  return fold(query.trim()).folded.split(/\s+/).filter(Boolean);
}

/** Ranges [start, end) in `text` where any of the words occur (merged where they overlap). */
function ranges(text: string, words: string[]): [number, number][] {
  const { folded, map } = fold(text);
  const found: [number, number][] = [];
  for (const w of words) {
    for (let at = folded.indexOf(w); at !== -1; at = folded.indexOf(w, at + 1)) {
      found.push([map[at], map[at + w.length]]);
    }
  }
  found.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of found) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged;
}

/** Split text into pieces, marking the matched parts. */
export function highlight(text: string, words: string[]): Piece[] {
  const pieces: Piece[] = [];
  let pos = 0;
  for (const [a, b] of ranges(text, words)) {
    if (a > pos) pieces.push({ text: text.slice(pos, a), hit: false });
    pieces.push({ text: text.slice(a, b), hit: true });
    pos = b;
  }
  if (pos < text.length) pieces.push({ text: text.slice(pos), hit: false });
  return pieces;
}

/** About `radius` characters either side of the first match, on one line, with … where cut. */
export function excerpt(text: string, words: string[], radius = 50): Piece[] | null {
  const first = ranges(text, words)[0];
  if (!first) return null;
  let start = Math.max(0, first[0] - radius);
  let end = Math.min(text.length, first[1] + radius * 2);
  // don't cut words in half
  if (start > 0) start = text.indexOf(' ', start) + 1 || start;
  if (end < text.length) end = text.lastIndexOf(' ', end) > first[1] ? text.lastIndexOf(' ', end) : end;
  const body = text.slice(start, end).replace(/\s+/g, ' ');
  const pieces = highlight(body, words);
  if (start > 0) pieces.unshift({ text: '…', hit: false });
  if (end < text.length) pieces.push({ text: '…', hit: false });
  return pieces;
}

/**
 * Tasks matching every word of the query, title matches first. `filesFor` gives a task's
 * attachment names. An empty query matches nothing.
 */
export function searchTasks(tasks: TaskEntity[], query: string, filesFor: (taskId: string) => string[]): SearchHit[] {
  const words = queryWords(query);
  if (!words.length) return [];
  const hits: SearchHit[] = [];
  for (const task of tasks) {
    const title = fold(task.title).folded;
    const notes = fold(task.notes).folded;
    const names = filesFor(task.id);
    const folded = names.map((n) => fold(n).folded);
    const subtasks = readChecklist(task.checklist);
    const subFolded = subtasks.map((s) => fold(s.text).folded);
    const everywhere = [title, notes, ...folded, ...subFolded].join('\n');
    if (!words.every((w) => everywhere.includes(w))) continue;
    const sub = subtasks.find((_, i) => words.some((w) => subFolded[i].includes(w)));
    hits.push({
      task,
      title: highlight(task.title, words),
      snippet: words.some((w) => notes.includes(w))
        ? excerpt(task.notes, words)
        : sub
          ? [{ text: sub.done ? '☑ ' : '☐ ', hit: false }, ...highlight(sub.text, words)]
          : null,
      files: names.filter((_, i) => words.some((w) => folded[i].includes(w))).map((n) => highlight(n, words)),
      inTitle: words.every((w) => title.includes(w)),
    });
  }
  return hits.sort((a, b) => Number(b.inTitle) - Number(a.inTitle));
}
