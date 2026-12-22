import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { confettiPalette, useTheme } from '../lib/theme';

/**
 * A short burst of CSS confetti over its parent (hidden when reduced motion is asked for), in
 * colors built around the accent shown there.
 */
export function Confetti() {
  const { scheme } = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const [accent, setAccent] = useState<string | null>(null);
  // the accent as applied here (adjusted for contrast, or a list's own), before the first paint
  useLayoutEffect(() => {
    if (ref.current) setAccent(getComputedStyle(ref.current).getPropertyValue('--accent').trim());
  }, [scheme]);
  const shape = useMemo(
    () =>
      Array.from({ length: 48 }, (_, i) => ({
        left: `${Math.random() * 100}%`,
        animationDelay: `${Math.random() * 0.35}s`,
        animationDuration: `${1.4 + Math.random() * 0.9}s`,
        '--drift': `${(Math.random() - 0.5) * 160}px`,
        '--spin': `${(Math.random() - 0.5) * 1080}deg`,
        width: `${6 + Math.random() * 5}px`,
        height: `${8 + Math.random() * 8}px`,
        borderRadius: i % 3 === 0 ? '50%' : '2px',
      })),
    [],
  );
  const colors = accent === null ? null : confettiPalette(accent, scheme);
  return (
    <div className="confetti" aria-hidden="true" ref={ref}>
      {colors && shape.map((style, i) => <span key={i} style={{ ...style, background: colors[i % colors.length] } as CSSProperties} />)}
    </div>
  );
}
