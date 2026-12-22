/**
 * Which "All done" celebration plays (pure, tested): one of these at random, never the same one
 * twice in a row.
 */
export type Celebration = 'confetti' | 'suplex' | JrpgMove;

/** The moves drawn from the owner's sprite sheets (Final Fantasy IV and VI, then Chrono Trigger). */
export type JrpgMove = 'jump' | 'titan' | 'darkness' | 'drill' | 'quadra' | 'slots' | 'shuriken' | 'steal' | 'aquarake' | 'cyclone' | 'shock' | 'flame' | 'triplekick' | 'darkmatter' | 'xstrike';

export const JRPG_MOVES: readonly JrpgMove[] = ['jump', 'titan', 'darkness', 'drill', 'quadra', 'slots', 'shuriken', 'steal', 'aquarake', 'cyclone', 'shock', 'flame', 'triplekick', 'darkmatter', 'xstrike'];

export const CELEBRATIONS: readonly Celebration[] = ['confetti', 'suplex', ...JRPG_MOVES];

/** Names for Settings, where each can be previewed. */
export const CELEBRATION_NAMES: Record<Celebration, string> = {
  confetti: 'Confetti',
  suplex: 'Sabin · Suplex',
  jump: 'Kain · Jump',
  titan: 'Rydia · Summon Titan',
  darkness: 'Cecil · Darkness',
  drill: 'Edgar · Drill',
  quadra: 'Cyan · Quadra Slam',
  slots: 'Setzer · Slots',
  shuriken: 'Shadow · Throw',
  steal: 'Locke · Steal',
  aquarake: 'Strago · Aqua Rake',
  cyclone: 'Crono · Cyclone',
  shock: 'Robo · Shock',
  flame: 'Lucca · Flame Toss',
  triplekick: 'Ayla · Triple Kick',
  darkmatter: 'Magus · Dark Matter',
  xstrike: 'Crono & Frog · X-Strike',
};

/** Each move runs once over this many ms (its keyframes are percentages of it). */
export const MOVE_MS = 4400;

/** How long each one runs, in ms, before its layer is taken away. */
export const CELEBRATION_MS: Record<Celebration, number> = {
  confetti: 2600,
  suplex: 3500,
  ...(Object.fromEntries(JRPG_MOVES.map((m) => [m, MOVE_MS])) as Record<JrpgMove, number>),
};

/** When "All done for today" appears under it, in seconds (confetti falls over it from the start). */
export const DONE_DELAY: Record<Celebration, number> = {
  confetti: 0,
  suplex: 2.9,
  // the moves' keyframes bring it in at 72%
  ...(Object.fromEntries(JRPG_MOVES.map((m) => [m, (MOVE_MS * 0.72) / 1000])) as Record<JrpgMove, number>),
};

export function isJrpgMove(c: Celebration): c is JrpgMove {
  return (JRPG_MOVES as readonly string[]).includes(c);
}

/** `random` is in [0, 1), as from Math.random(). */
export function pickCelebration(random: number, last: Celebration | null): Celebration {
  const options = CELEBRATIONS.filter((c) => c !== last);
  return options[Math.min(options.length - 1, Math.max(0, Math.floor(random * options.length)))];
}
