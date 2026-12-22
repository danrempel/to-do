import { describe, expect, it } from 'vitest';
import { excerpt, highlight, queryWords, searchTasks, type Piece } from './search';
import type { TaskEntity } from './types';

const task = (id: string, title: string, notes = ''): TaskEntity => ({
  type: 'task',
  id,
  title,
  notes,
  listId: 'L',
  due: null,
  dueTime: null,
  done: false,
  doneAt: null,
  createdAt: 0,
  updatedAt: 0,
});
const hits = (p: Piece[] | null) => (p ?? []).filter((x) => x.hit).map((x) => x.text);
const plain = (p: Piece[] | null) => (p ?? []).map((x) => x.text).join('');

describe('search', () => {
  const tasks = [
    task('1', 'Buy milk'),
    task('2', 'Call Sam', 'Ask about oat MILK and the café on Main St'),
    task('3', 'Taxes', 'Find last year’s return'),
    task('4', 'Book flights'),
  ];
  const files: Record<string, string[]> = { '3': ['Receipt March.pdf'] };
  const run = (q: string) => searchTasks(tasks, q, (id) => files[id] ?? []).map((h) => h.task.id);

  it('ignores capitals and accents, both ways', () => {
    expect(run('MILK')).toEqual(['1', '2']);
    expect(run('cafe')).toEqual(['2']);
    expect(queryWords('Café  ')).toEqual(['cafe']);
  });

  it('needs every word, anywhere in the task', () => {
    expect(run('sam oat')).toEqual(['2']);
    expect(run('milk flights')).toEqual([]);
  });

  it('finds attachment names', () => {
    const [hit] = searchTasks(tasks, 'receipt', (id) => files[id] ?? []);
    expect(hit.task.id).toBe('3');
    expect(hit.files.map(plain)).toEqual(['Receipt March.pdf']);
    expect(hit.files.map(hits)).toEqual([['Receipt']]);
  });

  it('puts title matches first', () => {
    expect(run('milk')[0]).toBe('1');
    expect(searchTasks([tasks[1], tasks[0]], 'milk', () => []).map((h) => h.task.id)).toEqual(['1', '2']);
  });

  it('finds subtasks and shows the matching one', () => {
    const packing = { ...task('5', 'Packing'), checklist: [{ id: 'x', text: 'Sun cream', done: true }] };
    const [hit] = searchTasks([packing], 'cream', () => []);
    expect(hit.task.id).toBe('5');
    expect(plain(hit.snippet)).toBe('☑ Sun cream');
    expect(hits(hit.snippet)).toEqual(['cream']);
  });

  it('matches nothing for an empty query', () => {
    expect(run('   ')).toEqual([]);
  });

  it('highlights the original text, accents and capitals included', () => {
    const p = highlight('Le Café Crème', queryWords('cafe creme'));
    expect(hits(p)).toEqual(['Café', 'Crème']);
    expect(plain(p)).toBe('Le Café Crème');
  });

  it('merges overlapping matches', () => {
    expect(hits(highlight('banana', ['ana', 'nan']))).toEqual(['anana']);
  });

  it('excerpts notes around the first match, without cutting words', () => {
    const long = 'Lorem ipsum dolor sit amet '.repeat(10) + 'remember the passport photos ' + 'and more text '.repeat(20);
    const ex = excerpt(long, ['passport'], 30)!;
    expect(hits(ex)).toEqual(['passport']);
    const text = plain(ex);
    expect(text.startsWith('…')).toBe(true);
    expect(text.endsWith('…')).toBe(true);
    expect(text.length).toBeLessThan(140);
    expect(text).not.toMatch(/…\S*[a-z]{1,2} rem/); // starts at a word boundary
    expect(excerpt('short note', ['zzz'])).toBeNull();
    expect(plain(excerpt('line one\nline two', ['two']))).toBe('line one line two');
  });
});
