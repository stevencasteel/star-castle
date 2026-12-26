// Every number that decides how the Wheelhouse feels. Units: ground units, seconds, radians.

export const WHEEL = {
  /** How much of its turning a wheel gives to you. You stand on a point; thieves stand on their bellies. */
  grip: 0.5,
  /** How fast it follows you when you run round its rim, and how much faster than you it wants to go. */
  drive: 0.8,
  ahead: 1.3,
  /** Left alone it goes back to its own pace. */
  calm: 0.4,
  /** The rim is this fast: everything on it loses its hold and flies. Then this much of the turning is left. */
  whirls: 610,
  left: 0.3,
  /** Turning at this share of that, it has whoever leaps onto it. */
  trips: 0.3,
  /** What it does to whoever flew: how hard outward, how hard onward, and how much it hurts. */
  out: 520,
  on: 0.55,
  hurts: 9,
  /** With somebody holding on to it, it is this hard to turn, and never gets faster than this share of whirling. */
  held: 0.4,
  heldMost: 0.62,
};

/** A thief sitting on the hub of a wheel: it pours out shots while it is turned round and round. */
export const SPOUT = {
  r: 30,
  life: 20,
  sees: 620,
  every: 2.4,
  warn: 0.8,
  pours: 1.5,
  gap: 0.13,
  speed: 290,
  turns: 1.5,
  /** Lid off after it has been whirled. */
  popped: 2.4,
};

/** A thief that holds on to a wheel with everything it has, so that it will not turn. Harmless, and always in the way. */
export const CLINGER = { r: 25, life: 5, bolt: 0.5 };

/** The coils of clay round Lump. */
export const CLAY = {
  /** How many places round it are kept, each with its own thickness. */
  slots: 72,
  radii: [185, 268, 351],
  /** Half its depth where it is thin, and what a full coil adds. */
  thin: 8,
  thick: 17,
  /** Below this it is only a smear on the wheel: nothing is stopped by it. */
  smear: 0.16,
  /** What each thing cuts out of it, and how wide: places to each side. */
  bolt: 0.3,
  thrown: 0.9,
  ram: 1,
  spread: 1.7,
  wide: 3.4,
  /** Leaning against it as it turns shaves it off: at this difference in speed, so much each second. */
  lathe: 7,
  latheAt: 600,
  /** Lump smooths it out again: this fast by wounds, once a place has been left alone this long. */
  heals: [0.035, 0.05, 0.065],
  healsAfter: 2.6,
  /** What a whirl throws off. */
  flung: 0.62,
  grows: 1.3,
};

export const LUMP = {
  r: 92,
  wakeWithin: 720,
  life: [58, 96, 136],
  /** Its own turning, by wounds, and how much harder its wheel is to drive than the others. */
  pace: [0.42, -0.6, 0.72],
  heavy: 0.8,
  /** After it has been made dizzy it digs its heels in for so long. */
  braces: 4.5,
  bracing: 0.45,
  /** Seconds between two acts, by wounds. */
  rest: [1.3, 0.95, 0.7],
  /** What it does in each phase, over and over. A breath with its mouth open follows each row. */
  acts: [
    [['fan'], ['pinwheel']],
    [['pinwheel', 'fan'], ['slam'], ['motes', 'fan']],
    [
      ['slam', 'fan'],
      ['pinwheel', 'slam'],
      ['motes', 'pinwheel'],
      ['slam', 'slam'],
    ],
  ] as readonly (readonly (readonly Act[])[])[],
  warn: { fan: 0.95, pinwheel: 1, motes: 0.8, slam: 1.05 } as Record<Act, number>,
  locked: 0.42,
  fan: [3, 5, 5],
  fanSpeed: 380,
  arms: [3, 4, 5],
  pours: 1.35,
  pourGap: 0.15,
  pourSpeed: 330,
  /** Its landing sends a ring out over the ground. Dash through it. */
  waveSpeed: 520,
  waveHalf: 20,
  waveFrom: 120,
  waveTo: 800,
  open: 1.7,
  openTurn: 0.3,
  dizzy: 2.9,
  reel: 1.8,
};
export type Act = 'fan' | 'pinwheel' | 'motes' | 'slam';
