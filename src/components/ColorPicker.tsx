import { LIST_COLORS } from '../lib/types';

/** The preset swatches plus a "custom" swatch that opens the system color picker. */
export function ColorPicker({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  const custom = !LIST_COLORS.includes(value.toLowerCase());
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {LIST_COLORS.map((c) => (
        <button
          type="button"
          key={c}
          role="radio"
          aria-checked={c === value.toLowerCase()}
          className={`swatch ${c === value.toLowerCase() ? 'active' : ''}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
          aria-label={`Color ${c}`}
        />
      ))}
      <label
        className={`swatch custom ${custom ? 'active' : ''}`}
        style={custom ? { background: value } : undefined}
        title="Custom color"
      >
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Custom color" />
      </label>
    </div>
  );
}
