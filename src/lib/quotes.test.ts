import { describe, expect, it } from 'vitest';
import { QUOTES, quoteFor, quoteSearchUrl } from './quotes';
import { addDays } from './dates';

describe('quoteSearchUrl', () => {
  it('searches for the exact words and the source', () => {
    const url = new URL(quoteSearchUrl({ text: "Don't stop & go?", who: 'Auron', from: 'Final Fantasy X' }));
    expect(url.origin + url.pathname).toBe('https://www.google.com/search');
    expect(url.searchParams.get('q')).toBe('"Don\'t stop & go?" Auron Final Fantasy X');
  });
});

describe('quoteFor', () => {
  it('gives the same quote for the same date', () => {
    expect(quoteFor('2026-12-20')).toBe(quoteFor('2026-12-20'));
  });

  it('shows every quote once before any repeats', () => {
    const seen = new Set<string>();
    let date = '2026-01-01';
    for (let i = 0; i < QUOTES.length; i++) {
      seen.add(quoteFor(date).text);
      date = addDays(date, 1);
    }
    expect(seen.size).toBe(QUOTES.length);
  });

  it('never repeats a quote two days running', () => {
    let date = '2026-01-01';
    for (let i = 0; i < 400; i++) {
      const next = addDays(date, 1);
      expect(quoteFor(next).text).not.toBe(quoteFor(date).text);
      date = next;
    }
  });

  it('works for a short list and across years', () => {
    const two = [
      { text: 'a', who: 'x', from: 'y' },
      { text: 'b', who: 'x', from: 'y' },
    ];
    expect(quoteFor('2026-12-31', two).text).not.toBe(quoteFor('2027-01-01', two).text);
    expect(quoteFor('1999-03-04', [two[0]]).text).toBe('a');
  });

  it('keeps quotes short and attributed', () => {
    for (const q of QUOTES) {
      expect(q.text.length).toBeLessThanOrEqual(140);
      expect(q.who).toBeTruthy();
      expect(q.from).toBeTruthy();
    }
    expect(new Set(QUOTES.map((q) => q.text)).size).toBe(QUOTES.length);
  });
});
