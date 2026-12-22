import { useEffect, useRef, useState } from 'react';
import { Icon, useBackToClose, useCoverBar } from './ui';
import { barColors } from '../lib/theme';
import { loadAttachmentUrl, saveUrlAs } from '../lib/attachments';
import { stepIndex, swipeOffset, swipeStep } from '../lib/swipe';
import type { AttachmentEntity } from '../lib/types';

type Loaded = { url: string | null; failed: boolean };

/**
 * Full-screen viewer for a task's photos. Swipe (or drag with the mouse), the arrow buttons or
 * the arrow keys move between them; it stops at the first and last photo.
 */
export function PhotoViewer({
  photos,
  startId,
  onClose,
}: {
  photos: AttachmentEntity[];
  startId: string;
  onClose: () => void;
}) {
  useBackToClose(true, onClose);
  useCoverBar(true, barColors.viewer);
  // Track the photo by id, so a photo removed or added elsewhere (another device) keeps the place.
  const [currentId, setCurrentId] = useState(startId);
  const found = photos.findIndex((p) => p.id === currentId);
  const lastIndex = useRef(0);
  const index = found >= 0 ? found : Math.max(Math.min(lastIndex.current, photos.length - 1), 0);
  lastIndex.current = index;
  const photo = photos[index];
  const count = photos.length;
  const [enter, setEnter] = useState<'next' | 'prev' | null>(null);

  // Decrypted object URLs for the current photo and its neighbours, so a swipe shows the next one at once.
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const urls = useRef(new Map<string, string>());
  const pending = useRef(new Set<string>());
  const closed = useRef(false);
  // The store hands out new arrays on every change, so the effect keys on the neighbours' ids instead.
  const near = photos.slice(Math.max(index - 1, 0), index + 2);
  const nearKey = near.map((p) => p.id).join(' ');
  useEffect(() => {
    const keep = new Set(near.map((p) => p.id));
    for (const p of near) {
      if ( urls.current.has(p.id) || pending.current.has(p.id)) continue;
      pending.current.add(p.id);
      loadAttachmentUrl(p)
        .then((u) => {
          pending.current.delete(p.id);
          if (closed.current) {
            if (u) URL.revokeObjectURL(u);
            return;
          }
          if (u) urls.current.set(p.id, u);
          setLoaded((m) => ({ ...m, [p.id]: { url: u, failed: !u } }));
        })
        .catch(() => {
          pending.current.delete(p.id);
          if (!closed.current) setLoaded((m) => ({ ...m, [p.id]: { url: null, failed: true } }));
        });
    }
    // Let go of photos two or more steps away, so a task with many photos doesn't hold them all in memory.
    for (const [id, u] of urls.current) {
      if (keep.has(id)) continue;
      URL.revokeObjectURL(u);
      urls.current.delete(id);
      setLoaded((m) => {
        const { [id]: _gone, ...rest } = m;
        return rest;
      });
    }
  }, [nearKey]);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true; // anything still decrypting is revoked when it arrives
      for (const u of urls.current.values()) URL.revokeObjectURL(u);
      urls.current.clear();
    };
  }, []);

  const go = (step: number) => {
    const to = stepIndex(index, step, count);
    if (to === index) return;
    setEnter(step > 0 ? 'next' : 'prev');
    setCurrentId(photos[to].id);
  };
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goRef.current(1);
      else if (e.key === 'ArrowLeft') goRef.current(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (photos.length === 0) onClose(); // every photo was removed while open
  }, [photos.length, onClose]);

  // Swipe: follow the finger sideways, then decide on release. The browser keeps vertical
  // panning and pinch-zoom (touch-action in CSS); if it takes over, the pointer is cancelled.
  const [dx, setDx] = useState(0);
  const drag = useRef<{ id: number; x: number; y: number; t: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    if ((window.visualViewport?.scale ?? 1) > 1.01) return; // zoomed in: let the finger pan the photo
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const mx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(mx) < 8 || Math.abs(mx) < Math.abs(e.clientY - d.y)) return;
      d.moved = true;
      // Capture only once it is a drag: capturing on press would turn a tap on the photo into a backdrop click.
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDx(swipeOffset(mx, index, count));
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setDx(0);
    if (!d.moved) return;
    justDragged.current = true; // the click that follows a drag must not close the viewer
    setTimeout(() => (justDragged.current = false), 0);
    if (!cancelled) go(swipeStep(e.clientX - d.x, e.clientY - d.y, e.timeStamp - d.t, e.currentTarget.clientWidth));
  };

  if (!photo) return null;
  const state = loaded[photo.id];
  const url = state?.url ?? null;
  return (
    <div
      className="lightbox"
      role="dialog"
      aria-label={count > 1 ? `Photo ${index + 1} of ${count}` : 'Photo'}
      onClick={() => !justDragged.current && onClose()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
    >
      {count > 1 && (
        <p className="lightbox-count" aria-hidden="true">
          {index + 1} / {count}
        </p>
      )}
      <div className="lightbox-actions">
        {url && (
          <button
            className="icon-btn"
            aria-label="Download"
            onClick={(e) => {
              e.stopPropagation();
              saveUrlAs(url, photo.name);
            }}
          >
            <Icon name="download" />
          </button>
        )}
        <button className="icon-btn" aria-label="Close">
          <Icon name="close" />
        </button>
      </div>
      <div
        key={photo.id}
        className={`lightbox-slide${dx ? ' dragging' : ''}${enter ? ` enter-${enter}` : ''}`}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
      >
        {url ? (
          <img src={url} alt={photo.name} draggable={false} onClick={(e) => e.stopPropagation()} />
        ) : (
          <>
            <img src={photo.thumb} alt={photo.name} draggable={false} className="blurred" />
            <p className="lightbox-msg">{state?.failed ? 'Full image not available offline yet.' : 'Loading…'}</p>
          </>
        )}
      </div>
      {index > 0 && (
        <button
          className="icon-btn lightbox-nav prev"
          aria-label="Previous photo"
          onClick={(e) => {
            e.stopPropagation();
            go(-1);
          }}
        >
          <Icon name="back" size={26} />
        </button>
      )}
      {index < count - 1 && (
        <button
          className="icon-btn lightbox-nav next"
          aria-label="Next photo"
          onClick={(e) => {
            e.stopPropagation();
            go(1);
          }}
        >
          <Icon name="chevron" size={26} />
        </button>
      )}
    </div>
  );
}
