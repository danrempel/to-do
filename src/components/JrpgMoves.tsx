import type { CSSProperties, ReactNode } from 'react';
import type { JrpgMove } from '../lib/celebrate';

/**
 * Celebration moves acted out by characters from the owner's own sprite sheets (Final Fantasy IV and
 * VI, and Chrono Trigger). The full sheets are in art/celebrate (not served); frames.json there lists
 * the frames cut from them into the small strips in public/celebrate (cut.mjs there makes new ones). Edgar's drill pose is the
 * owner's own image. Every move runs once over MOVE_MS: keyframes are percentages of it, with the
 * hit (flash and shake) at 52–62% and "All done for today" at 72% (DONE_DELAY). Styles are in
 * src/celebrations.css.
 */

// each strip: one row of equal frames, w×h pixels each, and optionally the padding (top, right,
// bottom, left) art/celebrate/recut.mjs added around every frame so none is clipped; negative
// margins take it back, so a sprite sits where it did before the recut
type StripDef = readonly [w: number, h: number, frames: number, pad?: readonly [number, number, number, number]];
const STRIPS = {
  kain: [24, 24, 4], 'lance-glint': [58, 7, 1], rydia: [18, 24, 5], titan: [41, 64, 2],
  cecil: [24, 24, 5], 'drain-slash': [28, 42, 4], 'dark-burst': [32, 32, 4],
  edgar: [16, 24, 4], 'edgar-drill': [53, 28, 2], cyan: [16, 23, 4], 'cyan-slash': [128, 128, 1],
  setzer: [17, 25, 4, [0, 0, 1, 1]], slots: [28, 15, 4], 'slots-boom': [32, 32, 5], shadow: [16, 24, 4, [1, 1, 1, 1]], shuriken: [16, 16, 2],
  locke: [16, 24, 6], strago: [16, 22, 4], bubble: [32, 32, 6], wave: [64, 16, 1],
  ayla: [27, 42, 8, [0, 0, 3, 0]], 'kick-burst': [32, 32, 4], magus: [32, 32, 6], 'dark-orb': [12, 12, 4], 'dark-matter': [32, 64, 1],
  crono: [39, 39, 7], cyclone: [24, 24, 1], robo: [32, 32, 7], shock: [96, 160, 1], lucca: [27, 37, 5],
  flame: [26, 28, 6], 'crono-dash': [56, 32, 2], 'frog-dash': [42, 24, 2], 'x-slash': [29, 48, 1],
} satisfies Record<string, StripDef>;
type Strip = keyof typeof STRIPS;

/** Which frame shows from when: [percent, frame], each held until the next. */
type Timeline = [number, number][];

/** Keyframes that step through a strip's frames, named after their content (so repeats are harmless). */
function frameKeyframes(strip: Strip, scale: number, tl: Timeline) {
  const [w] = STRIPS[strip];
  const steps = tl.map(([p, f]) => `${p}%{background-position:${-f * w * scale}px 0}`).join('');
  let hash = 0;
  for (const ch of strip + scale + steps) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const name = `fx-f${(hash >>> 0).toString(36)}`;
  return { name, css: `@keyframes ${name}{${steps}}` };
}

/** Keyframes moving an element by `translate` through [percent, x, y] steps (CSS lengths), named from their content. */
function pathKeyframes(steps: [number, string, string][]) {
  const body = steps.map(([p, x, y]) => `${p}%{transform:translate(${x},${y})}`).join('');
  let hash = 0;
  for (const ch of body) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  const name = `fx-p${(hash >>> 0).toString(36)}`;
  return { name, css: `@keyframes ${name}{${body}}` };
}

/** Repeats `frames` from `from`% to `to`%, one every `step`%. */
const cycle = (from: number, to: number, frames: number[], step: number): Timeline => {
  const out: Timeline = [];
  for (let p = from, i = 0; p < to; p += step, i++) out.push([Math.round(p * 100) / 100, frames[i % frames.length]]);
  return out;
};

const css = (v: Record<string, string | number | undefined>) => v as CSSProperties;

type SpriteProps = { strip: Strip; scale: number; tl?: Timeline; frame?: number; className?: string; style?: CSSProperties };

function Sprite({ strip, scale, tl, frame = 0, className = '', style }: SpriteProps) {
  const [w, h, n, pad]: StripDef = STRIPS[strip];
  const kf = tl && frameKeyframes(strip, scale, tl);
  const margin = pad?.map((p) => `${-p * scale}px`).join(' ');
  return (
    <>
      {kf && <style>{kf.css}</style>}
      <span
      className={`fx-px ${className}`}
      style={css({
        width: w * scale,
        height: h * scale,
        backgroundImage: `url(/celebrate/${strip}.png)`,
        backgroundSize: `${w * n * scale}px ${h * scale}px`,
        backgroundPosition: `${-frame * w * scale}px 0`,
        '--frames': kf?.name,
        margin,
        ...style,
      })}
      />
    </>
  );
}

/** The character's battle command, in a menu window. */
const Command = ({ cmd, move }: { cmd: string; move: string }) => (
  <div className="fx-cmd">
    {cmd}
    <br />
    <i>▶</i> {move}
  </div>
);

/** `rows`: the copied tasks the move acts on (1–3); `count`: all the tasks just completed. */
type MoveProps = { rows: number; count: number };

/** The white starburst from the weapon swings sheet, landing at the hit (52%). */
const HIT_BURST: Timeline = [[0, 0], [53, 0], [54, 1], [55, 2], [56, 3], [100, 3]];

/** Kain crouches and leaps off the top. His shadow grows over the middle of the list while he's
 * gone, then he dives lance first, lands in a starburst and leaps back to his place. */
function Jump(_: MoveProps) {
  // frames: 0 stand, 1 crouch, 2 leap (and victory), 3 lance
  const mid = 'calc(72px - 50cqw)'; // from his corner to the middle across
  const land = 'calc(26px + var(--rows) * 28px)'; // feet on the middle of the rows
  const up = '-230px'; // just out of sight above the top
  // falling: k of the way down by then (k = t², so he speeds up)
  const fall = (k: number) => `calc(-230px + (256px + var(--rows) * 28px) * ${k.toFixed(3)})`;
  const rig = pathKeyframes([
    [0, '0px', '0px'], [16, '0px', '0px'], [22, '0px', up], [23, mid, up], [40, mid, up],
    [44, mid, fall(1 / 9)], [48, mid, fall(4 / 9)], [50, mid, fall(25 / 36)], [52, mid, land], [58, mid, land],
    [64, mid, up], [65, '0px', up], [70, '0px', '0px'], [100, '0px', '0px'],
  ]);
  return (
    <>
      <style>{rig.css}</style>
      <span className="fx-jump-shadow" />
      <div className="fx-rig" style={{ animationName: rig.name, animationTimingFunction: 'linear' }}>
        <Sprite strip="lance-glint" scale={3} className="fx-trail" />
        <Sprite strip="kain" scale={4} className="fx-hero fx-dive" tl={[[0, 0], [12, 1], [16, 2], [40, 3], [52, 1], [58, 2], [66, 3], [70, 1], [72, 2]]} />
      </div>
      <span className="fx-dust" />
      <Sprite strip="kick-burst" scale={4} className="fx-kick fx-kick-hit fx-landing" tl={HIT_BURST} />
    </>
  );
}

/** Rydia calls, and Titan rises out of the ground behind the list. He pounds it twice, the ground
 * splits open across the tasks and they tumble into the crack. */
function Titan(_: MoveProps) {
  // Rydia: 0 stand, 1–2 chant, 3 cast, 4 victory; Titan: 0 fists down, 1 arm raised
  return (
    <>
      <Sprite strip="rydia" scale={4} className="fx-hero fx-aura" style={css({ '--glow': '#9dff9a' })} tl={[[0, 0], ...cycle(10, 28, [1, 2], 3), [28, 3], [33, 0], [72, 4]]} />
      <div className="fx-earth">
        <Sprite strip="titan" scale={3} className="fx-titan" tl={[[0, 0], [36, 1], [40, 0], [45, 1], [52, 0], [100, 0]]} />
      </div>
      <div className="fx-crack" />
      {['4%', '26%', '48%'].map((left, i) => (
        <Sprite key={i} strip="kick-burst" scale={3} className="fx-kick fx-kick-hit fx-on-crack" tl={HIT_BURST} style={{ left, animationDelay: `${i * 0.05}s` }} />
      ))}
    </>
  );
}

/** Cecil, still the Dark Knight, swings and sends a wave of darkness rolling across the list; each
 * task bursts as it passes. It costs him, as in the game: his own damage bounces up over him. */
function Darkness({ rows }: MoveProps) {
  // frames: 0 stand, 1 wind-up, 2 swing, 3 hurt, 4 victory
  const swing: Timeline = [[0, 0], [30, 0], [31.5, 1], [33, 2], [34.5, 3], [100, 3]];
  const pop: Timeline = [[0, 0], [37, 0], [38, 1], [39, 2], [40, 3], [100, 3]];
  return (
    <>
      <Sprite strip="cecil" scale={4} className="fx-hero fx-aura" style={css({ '--glow': '#a35cff' })} tl={[[0, 0], [12, 1], [30, 2], [40, 3], [46, 0], [72, 4]]} />
      <Sprite strip="drain-slash" scale={3} className="fx-swing" tl={swing} />
      <div className="fx-darkwave" />
      {Array.from({ length: rows }, (_, r) =>
        [0.7, 0.36, 0.02].map((f, i) => {
          // when the wave's edge reaches this point (f across), on a phone-wide stage
          const delay = `calc(var(--d) * ${(0.01 + (0.7 - f) * 0.093).toFixed(3)})`;
          return (
            <Sprite
              key={`${r}-${i}`}
              strip="dark-burst"
              scale={2}
              className="fx-dark-burst"
              tl={pop}
              style={{ left: `${f * 100}%`, top: 122 + 56 * r, animationDelay: `${delay}, ${delay}` }}
            />
          );
        }),
      )}
      <div className="fx-cost">48</div>
    </>
  );
}

/** Edgar drops beside each task and drills across it, then goes back for his victory pose. */
function Drill({ rows }: MoveProps) {
  return (
    <>
      <div className={`fx-rig fx-rig-${rows}`}>
        <Sprite strip="edgar" scale={4} className="fx-hero fx-hide-while" tl={[[0, 0], [15, 1], [49, 0], [72, 3]]} />
        <Sprite strip="edgar-drill" scale={4} className="fx-drill-pose" tl={[[0, 0], [50, 1], [100, 1]]} />
      </div>
      <div className="fx-sparks" />
    </>
  );
}

/** Cyan's slash from his sheet, four times at different angles. */
function Quadra(_: MoveProps) {
  const cuts = ['none', 'scaleX(-1)', 'rotate(30deg)', 'scaleX(-1) rotate(-60deg)'];
  return (
    <>
      <Sprite strip="cyan" scale={4} className="fx-hero" tl={[[0, 0], [14, 1], [17, 2], [21, 1], [24, 2], [28, 1], [31, 2], [36, 1], [39, 2], [46, 0], [72, 3]]} />
      {cuts.map((t, i) => (
        <Sprite key={i} strip="cyan-slash" scale={2.5} className="fx-cut" style={{ transform: t, animationDelay: `${i * 0.33}s` }} />
      ))}
    </>
  );
}

/** Setzer's reels stop on 7-7-7, then the slots sheet's explosions knock the tasks off. */
function Slots(_: MoveProps) {
  // symbols from the slots sheet (0 is the 7), ending on the 7
  const order = [1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 0];
  const reel = (r: number) => (
    <div className="fx-reel" key={r}>
      <div className="fx-strip" style={{ animationDelay: `${r * 0.22}s` }}>
        {order.map((f, i) => (
          <Sprite key={i} strip="slots" scale={3} frame={f} className="fx-sym" />
        ))}
      </div>
    </div>
  );
  const booms = [
    ['8%', 120], ['44%', 168], ['70%', 220], ['26%', 228], ['64%', 120],
  ] as const;
  return (
    <>
      <Sprite strip="setzer" scale={4} className="fx-hero" tl={[[0, 0], [10, 1], [12, 2], [16, 0], [72, 3]]} />
      <div className="fx-slot-window">{[0, 1, 2].map(reel)}</div>
      <div className="fx-jackpot">JACKPOT!</div>
      {booms.map(([left, top], i) => (
        <Sprite
          key={i}
          strip="slots-boom"
          scale={3}
          className="fx-boom"
          style={{ left, top, animationDelay: `0s, ${i * 0.04}s` }}
          tl={[[0, 0], [54, 0], [56, 1], [58, 2], [60, 3], [62, 4], [100, 4]]}
        />
      ))}
    </>
  );
}

/** Shadow pins each task with a star, then they vanish in smoke. */
function Shuriken({ rows }: MoveProps) {
  return (
    <>
      <Sprite strip="shadow" scale={4} className="fx-hero" tl={[[0, 0], [12, 1], [14, 2], [19, 1], [21, 2], [26, 1], [28, 2], [33, 0], [72, 3]]} />
      {Array.from({ length: rows }, (_, i) => (
        <Sprite key={i} strip="shuriken" scale={3} className="fx-star" tl={[[0, 0], [50, 1], [100, 1]]} style={css({ '--row': i, animationDelay: `${i * 0.3}s, 0s` })} />
      ))}
      {['4%', '38%', '68%'].map((left, i) => (
        <span key={i} className="fx-smoke" style={{ left, top: 120 + (i % 2) * 40, animationDelay: `${i * 0.08}s` }} />
      ))}
    </>
  );
}

/** Locke runs to each task in turn, swipes it and runs back: "Stole 3 tasks!" */
function Steal({ rows, count }: MoveProps) {
  // frames: 0 stand, 1–2 run, 3–4 swipe, 5 victory; a visit every 7% from 12%, as the rig moves
  const tl: Timeline = [[0, 0]];
  for (let k = 0; k < rows; k++) {
    const t = 12 + 7 * k;
    tl.push(...cycle(t, t + 3, [1, 2], 1), [t + 3, 3], [t + 4.5, 4], [t + 6, 3]);
  }
  const back = 12 + 7 * rows;
  tl.push(...cycle(back, back + 5, [1, 2], 1), [back + 5, 0], [44, 5], [52, 0], [72, 5]);
  return (
    <>
      <div className={`fx-rig fx-steal-${rows}`}>
        <Sprite strip="locke" scale={4} className="fx-hero" tl={tl} />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className="fx-glint" style={css({ '--row': i })} />
      ))}
      <div className="fx-cmd fx-stole">
        Stole {count} task{count === 1 ? '' : 's'}!
      </div>
    </>
  );
}

/** Strago chants while bubbles rise, then the water floods over the list and washes it away. */
function AquaRake(_: MoveProps) {
  const grow: Timeline = [[0, 0], [20, 1], [25, 2], [30, 3], [35, 4], [40, 5], [100, 5]];
  const bubbles = [
    ['6%', 250, 0], ['30%', 280, 0.25], ['52%', 240, 0.1], ['74%', 270, 0.35], ['18%', 200, 0.45], ['62%', 190, 0.2], ['40%', 160, 0.5],
  ] as const;
  return (
    <>
      <Sprite strip="strago" scale={4} className="fx-hero" tl={[[0, 0], ...cycle(12, 44, [1, 2], 3), [44, 2], [50, 0], [72, 3]]} />
      {bubbles.map(([left, top, d], i) => (
        <Sprite key={i} strip="bubble" scale={2} className="fx-bubble" tl={grow} style={{ left, top, animationDelay: `${d}s, ${d}s` }} />
      ))}
      <div className="fx-flood">
        <div className="fx-water" />
      </div>
    </>
  );
}

/** Crono steps into the middle and spins inside a widening ring of his Cyclone crescents. */
function Cyclone(_: MoveProps) {
  return (
    <>
      <Sprite strip="crono" scale={3} className="fx-hero fx-to-middle" tl={[[0, 0], ...cycle(16, 48, [1, 2, 3, 4, 5], 1.6), [48, 0], [72, 6]]} />
      <div className="fx-orbit">
        {[0, 90, 180, 270].map((a) => (
          <div key={a} style={{ rotate: `${a}deg` }}>
            <Sprite strip="cyclone" scale={3} style={{ left: -36, top: -36, translate: '48px 0' }} />
          </div>
        ))}
      </div>
    </>
  );
}

/** Robo spins and calls down the lightning from his techs sheet. */
function Shock(_: MoveProps) {
  return (
    <>
      <Sprite strip="robo" scale={3} className="fx-hero fx-centred" tl={[[0, 0], ...cycle(16, 50, [1, 2, 3, 4, 5], 2), [50, 0], [72, 6]]} />
      {['0%', '33%', '62%'].map((left, i) => (
        <Sprite key={i} strip="shock" scale={1.5} className="fx-bolt" style={{ left, animationDelay: `${i * 0.06}s` }} />
      ))}
    </>
  );
}

/** Lucca's fire runs across the list; embers float up. */
function Flame(_: MoveProps) {
  const fire: Timeline = [[0, 0], [17, 0], [19, 1], [21, 2], [23, 3], [25, 4], ...cycle(27, 56, [5, 4], 2.5), [100, 5]];
  return (
    <>
      <Sprite strip="lucca" scale={3} className="fx-hero" tl={[[0, 0], [12, 1], [14, 2], [17, 3], [24, 0], [72, 4]]} />
      {Array.from({ length: 6 }, (_, i) => (
        <Sprite key={i} strip="flame" scale={3} className="fx-fire" tl={fire} style={css({ '--i': i, top: 134 + (i % 2) * 56, animationDelay: `0s, ${i * 0.09}s` })} />
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <Sprite key={i} strip="flame" scale={1.5} frame={4} className="fx-ember" style={{ left: `${4 + i * 12}%`, animationDelay: `${(i % 3) * 0.1}s` }} />
      ))}
    </>
  );
}

/** Ayla leaps onto the tasks with three kicks (one per task, the last task taking the rest), each
 * landing with a starburst, then spins in the middle and sends them all flying. */
function TripleKick({ rows }: MoveProps) {
  // frames: 0 stance, 1 leap, 2 tuck, 3 kick, 4–6 spin, 7 victory; a kick every 10% from 12%
  const row = (k: number) => Math.min(k, rows - 1);
  const tl: Timeline = [[0, 0]];
  const path: [number, string, string][] = [[0, '0px', '0px'], [12, '0px', '0px']];
  for (let k = 0; k < 3; k++) {
    const s = 12 + 10 * k;
    tl.push([s, 1], [s + 2, 2], [s + 4, 3], [s + 8, 1]);
    const y = `${50 + 56 * row(k)}px`;
    path.push([s + 2, '-20px', `${20 + 56 * row(k) - 30}px`], [s + 4, '-44px', y], [s + 8, '-44px', y]);
  }
  tl.push(...cycle(42, 53, [4, 5, 6], 1), [53, 1], [56, 0], [72, 7]);
  path.push([44, 'calc(130px - 50cqw)', '120px'], [52, 'calc(130px - 50cqw)', '120px'], [58, '0px', '0px'], [100, '0px', '0px']);
  const rig = pathKeyframes(path);
  const burst: Timeline = [[0, 0], [17, 0], [17.7, 1], [18.4, 2], [19.1, 3], [100, 3]];
  const hit: Timeline = [[0, 0], [53, 0], [54, 1], [55, 2], [56, 3], [100, 3]];
  return (
    <>
      <style>{rig.css}</style>
      <div className="fx-rig" style={{ animationName: rig.name }}>
        <Sprite strip="ayla" scale={3} className="fx-hero" tl={tl} />
      </div>
      {[0, 1, 2].map((k) => (
        <Sprite key={k} strip="kick-burst" scale={3} className="fx-kick" tl={burst} style={css({ top: 106 + 56 * row(k), animationDelay: `calc(var(--d) * ${k * 0.1})` })} />
      ))}
      {[['10%', 118], ['46%', 176], ['72%', 128]].map(([left, top], i) => (
        <Sprite key={i} strip="kick-burst" scale={3} className="fx-kick fx-kick-hit" tl={hit} style={{ left, top, animationDelay: `${i * 0.05}s` }} />
      ))}
    </>
  );
}

/** Magus raises his arms as orbs circle him; a starfield swallows the pane, a dark triangle turns
 * over the tasks, and they dissolve into it. */
function DarkMatter(_: MoveProps) {
  const grow: Timeline = [[0, 0], [14, 0], [17, 1], [20, 2], [23, 3], [100, 3]];
  return (
    <>
      <div className="fx-void" />
      <div className="fx-tri">
        <div />
      </div>
      <Sprite strip="magus" scale={3} className="fx-hero" tl={[[0, 0], [12, 1], [15, 2], [18, 3], [50, 0], [72, 4], [75, 5]]} />
      <div className="fx-orbs">
        {[0, 90, 180, 270].map((a) => (
          <div key={a} style={{ rotate: `${a}deg` }}>
            <Sprite strip="dark-orb" scale={3} tl={grow} style={{ left: -18, top: -18, translate: '54px 0' }} />
          </div>
        ))}
      </div>
    </>
  );
}

/** Crono and Frog cross in an X over the list, leaving slashes along both lines. */
function XStrike(_: MoveProps) {
  const dash: Timeline = [[0, 0], [28, 1], [38, 0], [100, 0]];
  const slashes = [
    ['8%', 120, 'rotate(-40deg)', 0], ['40%', 172, 'rotate(-40deg)', 0.05], ['72%', 236, 'rotate(-40deg)', 0.1],
    ['72%', 120, 'scaleX(-1) rotate(-40deg)', 0], ['40%', 172, 'scaleX(-1) rotate(-40deg)', 0.05], ['8%', 236, 'scaleX(-1) rotate(-40deg)', 0.1],
  ] as const;
  return (
    <>
      <Sprite strip="crono-dash" scale={2.5} className="fx-dash" tl={dash} />
      <Sprite strip="frog-dash" scale={2.5} className="fx-dash fx-dash-b" tl={dash} />
      {slashes.map(([left, top, t, d], i) => (
        <Sprite key={i} strip="x-slash" scale={2} className="fx-xs" style={{ left, top, transform: t, animationDelay: `${d}s` }} />
      ))}
    </>
  );
}

const MOVES: Record<JrpgMove, { cmd: string; name: string; out: string; play: (p: MoveProps) => ReactNode }> = {
  jump: { cmd: 'Dragoon', name: 'Jump', out: 'bounce', play: Jump },
  titan: { cmd: 'Summon', name: 'Titan', out: 'fall', play: Titan },
  darkness: { cmd: 'Dark Knight', name: 'Darkness', out: 'darken', play: Darkness },
  drill: { cmd: 'Tools', name: 'Drill', out: 'crumble', play: Drill },
  quadra: { cmd: 'Bushido', name: 'Quadra Slam', out: 'split', play: Quadra },
  slots: { cmd: 'Slot', name: '7 7 7', out: 'drop', play: Slots },
  shuriken: { cmd: 'Throw', name: 'Shuriken', out: 'puff', play: Shuriken },
  steal: { cmd: 'Steal', name: 'Tasks', out: 'steal', play: Steal },
  aquarake: { cmd: 'Lore', name: 'Aqua Rake', out: 'wash', play: AquaRake },
  cyclone: { cmd: 'Tech', name: 'Cyclone', out: 'blow', play: Cyclone },
  shock: { cmd: 'Tech', name: 'Shock', out: 'zap', play: Shock },
  flame: { cmd: 'Tech', name: 'Flame Toss', out: 'burn', play: Flame },
  triplekick: { cmd: 'Tech', name: 'Triple Kick', out: 'kick', play: TripleKick },
  darkmatter: { cmd: 'Tech', name: 'Dark Matter', out: 'void', play: DarkMatter },
  xstrike: { cmd: 'Dual Tech', name: 'X-Strike', out: 'split', play: XStrike },
};

/** One move over the copies of the tasks just completed (`ghosts`, rendered by Celebration). */
export function JrpgMoveFx({ move, rows, ghosts }: { move: JrpgMove; rows: number; ghosts: ReactNode }) {
  const m = MOVES[move];
  const Play = m.play;
  const scene = <Play rows={Math.max(1, Math.min(rows, 3))} count={rows} />;
  return (
    <div className="fx-shake fx-quake">
      <div className={`fx-stage fx-out-${m.out}`} style={css({ '--rows': Math.max(1, Math.min(rows, 3)) })}>
        {ghosts}
        <Command cmd={m.cmd} move={m.name} />
        {scene}
      </div>
      <div className="fx-hit" />
    </div>
  );
}
