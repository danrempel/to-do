import { useSyncExternalStore } from 'react';
import { Icon } from './ui';
import { quoteFor, quoteSearchUrl } from '../lib/quotes';
import { showUndo } from '../lib/undo';

// device-local: only the date it was hidden on, so it comes back by itself the next day
const HIDDEN_KEY = 'todo-quote-hidden';

function read(): string | null {
  try {
    return localStorage.getItem(HIDDEN_KEY);
  } catch {
    return null;
  }
}

// shared by the card, the header button and Settings, so each sees a change at once
let hiddenOn = typeof localStorage === 'undefined' ? null : read();
const listeners = new Set<() => void>();

function setHidden(date: string | null) {
  hiddenOn = date;
  try {
    if (date) localStorage.setItem(HIDDEN_KEY, date);
    else localStorage.removeItem(HIDDEN_KEY);
  } catch {
    // private mode without storage: this visit only
  }
  listeners.forEach((l) => l());
}

/** Bring today's quote back (header button, Undo, or turning the setting back on). */
export function showQuote() {
  setHidden(null);
}

export function useQuoteHidden(today: string): boolean {
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => hiddenOn,
  );
  return on === today;
}

/** Today's quote at the top of My Day (quotes.ts), with × to hide it until tomorrow. */
export function DailyQuote({ today }: { today: string }) {
  const hidden = useQuoteHidden(today);
  if (hidden) return null;
  const q = quoteFor(today);
  const hide = () => {
    setHidden(today);
    showUndo('Quote hidden until tomorrow', async () => showQuote());
  };
  return (
    <figure className="daily-quote">
      <span className="daily-quote-mark" aria-hidden="true">
        “
      </span>
      {/* tapping searches the web for it: only the built-in quote goes out, never anything of the user's */}
      <a className="daily-quote-link" href={quoteSearchUrl(q)} target="_blank" rel="noopener noreferrer" title="Search the web for this quote">
        <blockquote>{q.text}</blockquote>
        <figcaption>
          {q.who} · {q.from}
        </figcaption>
      </a>
      <button className="icon-btn daily-quote-close" onClick={hide} aria-label="Hide until tomorrow" title="Hide until tomorrow">
        <Icon name="close" size={16} />
      </button>
    </figure>
  );
}
