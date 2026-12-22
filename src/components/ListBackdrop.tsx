import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { backgroundUrl } from '../lib/attachments';
import { SCHEME_BG, accentVars, mix, presetTopColor, readBackground, type Scheme } from '../lib/theme';
import type { AttachmentEntity, ListEntity } from '../lib/types';

type Background = NonNullable<ReturnType<typeof readBackground>>;

/** The layer behind a list's tasks: a pattern, or a photo under a veil that keeps text readable. */
export function ListBackdrop({ bg }: { bg: Background }) {
  if (bg.kind === 'preset') return <div className={`list-bg bg-${bg.preset}`} aria-hidden="true" />;
  return <PhotoBackdrop attachmentId={bg.attachmentId} fade={bg.fade} />;
}

function PhotoBackdrop({ attachmentId, fade }: { attachmentId: string; fade: number }) {
  const s = useStore();
  const att = s.get(attachmentId) as AttachmentEntity | undefined;
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    setUrl(null);
    if (!att) return;
    let live = true;
    void backgroundUrl(att).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
    // the attachment record can be re-emitted by the store; only a different photo matters
  }, [att?.id]);

  // until the full photo is decrypted (or fetched, on another device), show its blurred thumbnail
  const src = url ?? att?.thumb;
  return (
    <div className="list-bg photo" aria-hidden="true">
      {src && <div className={`photo-img ${url ? '' : 'blurred'}`} style={{ backgroundImage: `url("${src}")` }} />}
      <div className="photo-veil" style={{ opacity: fade / 100 }} />
    </div>
  );
}

const topColors = new Map<string, Promise<string | null>>();

/** The average color along the top edge of a picture (its small thumbnail is plenty). */
function sampleTopColor(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d');
      if (!g) return resolve(null);
      g.drawImage(img, 0, 0, 32, 32);
      const d = g.getImageData(0, 0, 32, 1).data; // just the top edge, next to the status bar
      const sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
      const n = d.length / 4;
      resolve('#' + sum.map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join(''));
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * The color at the top of a list's screen, for the status bar / title bar: the list's tint, the
 * top of its pattern, or the top of its photo under the fade. Null means the plain background.
 */
export function useListBarColor(list: ListEntity | undefined, scheme: Scheme, listColors: boolean): string | null {
  const s = useStore();
  const bg = list ? readBackground(list.background) : null;
  const photo = bg?.kind === 'image' ? (s.get(bg.attachmentId) as AttachmentEntity | undefined) : undefined;
  const [photoTop, setPhotoTop] = useState<{ id: string; color: string | null } | null>(null);

  useEffect(() => {
    if (!photo?.thumb) return;
    let live = true;
    let p = topColors.get(photo.id);
    if (!p) topColors.set(photo.id, (p = sampleTopColor(photo.thumb)));
    void p.then((color) => live && setPhotoTop({ id: photo.id, color }));
    return () => {
      live = false;
    };
  }, [photo?.id, photo?.thumb]);

  if (!list) return null;
  if (!bg) return listColors ? accentVars(list.color, scheme)['--accent-soft'] : null;
  if (bg.kind === 'preset') return presetTopColor(bg.preset, list.color, scheme);
  const top = photoTop?.id === photo?.id ? photoTop?.color : null;
  return top ? mix(top, SCHEME_BG[scheme], bg.fade / 100) : null;
}
