import { describe, expect, it } from 'vitest';
import { LIST_ICONS, listIcon } from './listIcons';

describe('list icons', () => {
  it('every icon has a unique id, a label and a path', () => {
    expect(new Set(LIST_ICONS.map((i) => i.id)).size).toBe(LIST_ICONS.length);
    for (const i of LIST_ICONS) {
      expect(i.label).toBeTruthy();
      expect(i.d).toMatch(/^M[0-9MmLlHhVvCcSsQqTtAaZz .,-]+$/);
    }
  });

  it('a list shows its own icon, else the default; unknown ids (from a newer version) fall back', () => {
    expect(listIcon({ icon: 'cart' }).id).toBe('cart');
    expect(listIcon({}).id).toBe('list');
    expect(listIcon({ isInbox: true }).id).toBe('inbox');
    expect(listIcon({ icon: 'rocket-from-the-future' }).id).toBe('list');
    expect(listIcon({ icon: 'rocket-from-the-future', isInbox: true }).id).toBe('inbox');
  });
});
