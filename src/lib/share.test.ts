import { describe, expect, it } from 'vitest';
import { sharedLink, taskFromShare, type SharedItem } from './share';

const share = (fields: Partial<SharedItem>): SharedItem => ({ title: '', text: '', url: '', files: [], ...fields });

describe('taskFromShare', () => {
  it('a web page from a browser: its title, with the link in the notes', () => {
    expect(taskFromShare(share({ title: 'Best pizza dough', text: 'https://example.com/pizza' }))).toEqual({
      title: 'Best pizza dough',
      notes: 'https://example.com/pizza',
    });
    expect(taskFromShare(share({ title: 'Best pizza dough', url: 'https://example.com/pizza' })).notes).toBe('https://example.com/pizza');
  });

  it('text with a link inside: the words become the title, the link the notes', () => {
    expect(taskFromShare(share({ text: 'Check out this jacket https://shop.example/j?id=4' }))).toEqual({
      title: 'Check out this jacket',
      notes: 'https://shop.example/j?id=4',
    });
  });

  it("doesn't repeat a link sent in both the url and the text", () => {
    const t = taskFromShare(share({ title: 'Video', text: 'Watch https://v.example/1', url: 'https://v.example/1' }));
    expect(t).toEqual({ title: 'Video', notes: 'Watch\n\nhttps://v.example/1' });
  });

  it('plain text: first line is the title, the rest the notes', () => {
    expect(taskFromShare(share({ text: 'Groceries\nmilk\neggs\n\n\n\nbread' }))).toEqual({ title: 'Groceries', notes: 'milk\neggs\n\nbread' });
  });

  it('only a link: the link is the title', () => {
    expect(taskFromShare(share({ url: 'https://example.com/a' }))).toEqual({ title: 'https://example.com/a', notes: '' });
  });

  it("only files: the first file's name", () => {
    const photo = new File(['x'], 'IMG_2041.jpg', { type: 'image/jpeg' });
    expect(taskFromShare(share({ files: [photo] })).title).toBe('IMG_2041');
    expect(taskFromShare(share({})).title).toBe('Shared item');
  });

  it('the same words as title and text appear once', () => {
    expect(taskFromShare(share({ title: 'Call the plumber', text: 'Call the plumber' }))).toEqual({ title: 'Call the plumber', notes: '' });
  });

  it('a very long first line is shortened, and kept whole in the notes', () => {
    const long = 'word '.repeat(80).trim();
    const t = taskFromShare(share({ text: long }));
    expect(t.title.length).toBe(200);
    expect(t.title.endsWith('…')).toBe(true);
    expect(t.notes).toBe(long);
  });
});

describe('sharedLink', () => {
  it('prefers the url field, else finds the first link in the text', () => {
    expect(sharedLink({ url: ' https://a.example ', text: 'https://b.example' })).toBe('https://a.example');
    expect(sharedLink({ url: '', text: 'see http://b.example/x and https://c.example' })).toBe('http://b.example/x');
    expect(sharedLink({ url: '', text: 'no link here' })).toBe('');
  });
});
