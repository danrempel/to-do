import { useEffect } from 'react';
import { dismissUndo, undoLast, useUndo } from '../lib/undo';
import { Icon } from './ui';

/** The "Undo" message at the bottom of the screen. Ctrl+Z (Cmd+Z) also undoes, outside text fields. */
export function UndoToast() {
  const msg = useUndo();

  useEffect(() => {
    if (!msg) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.matches('input, textarea, select') || t.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        void undoLast();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [msg]);

  return (
    <div className="undo-region" role="status" aria-live="polite">
      {msg && (
        <div className="undo-toast" key={msg.id}>
          <span className="undo-text">{msg.text}</span>
          <button className="undo-btn" onClick={() => void undoLast()}>
            Undo
          </button>
          <button className="icon-btn small" onClick={dismissUndo} aria-label="Dismiss">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
