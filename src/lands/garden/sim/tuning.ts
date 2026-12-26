// Every number that decides how the Bud feels. Units: ground units and seconds.
export const BUD = {
  /** Hits on its heart for each of its three wounds. */
  heartLife: [40, 56, 72] as readonly number[],
  /** What a bolt does to it, one that has flown farther than this, and a caught shot. Bolts alone take a long time: come down on it, ram it, or
   *  throw its own back. */
  bolt: 0.6,
  tired: 0.4,
  reach: 540,
  thrown: 3,
  /** How far a blade skids in its bowl. */
  skid: 300,
  /** Seconds it takes to notice that you go another way. */
  notices: 0.25,
  /** From the inside out: where the petals are hinged, how far they reach when they lie flat, and how many. */
  layers: [
    { r: 138, long: 120, petals: 5 },
    { r: 226, long: 132, petals: 7 },
    { r: 314, long: 140, petals: 9 },
  ] as readonly { r: number; long: number; petals: number }[],
  /** How fast each layer turns: against its neighbours. */
  turns: [0.26, -0.2, 0.15] as readonly number[],
  /** Half as thick as a shut petal is. */
  half: 24,
  /** The rhythm, for each wound: shut, then swelling as a warning, then open, then trembling before it folds. */
  shut: [2.3, 2, 1.7] as readonly number[],
  /** Shut this much longer for every hollow that still feeds it. */
  guarded: 0.45,
  swell: 0.95,
  /** For the last part of the swelling it no longer turns: what the ground shows is what will be hit. */
  still: 0.5,
  open: [3.4, 3.5, 3.6] as readonly number[],
  tremble: 0.6,
  /** Between one layer and the next: they open from the outside in and fold from the inside out. */
  apart: 0.24,
  /** The spring in every petal. */
  stiff: 700,
  damp: 26,
  /** A shut petal swallows this many bolts, then throws them back as one. */
  swallows: 3,
  returnSpeed: 340,
  /** Two caught shots thrown back break a shut petal. */
  petalLife: 2,
  regrow: 14,
  /** How it hurries you out from under petals that are folding. */
  shove: 3000,
  /** While it is open: how soon it aims, and how many lanes. */
  aimAfter: 0.55,
  fan: [3, 5, 7] as readonly number[],
  reel: 1.7,
  counterReel: 0.9,
  grow: 0.9,
  /** Down on its head out of the air, the bravest way in: hits on the heart, more for a dive; how it throws you off again, and how long you are safe. */
  pounce: 6,
  dive: 9,
  bounce: 980,
  bounceSafe: 1.1,
  /** The flowers at the rim need this long to stand up again. */
  rimRests: 3.2,
  /** Its last trick: a sigh. When it begins after folding, how long it breathes in, how long it blows and how hard. */
  sighAt: 0.35,
  sighWarn: 0.85,
  sighFor: 0.95,
  sigh: 4400,
  /** The fastest it blows you. */
  sighMost: 640,
  /** Pushing this squarely towards it, you stand firm. */
  firm: 0.3,
};

/** The flowers that throw you. */
export const CUP = {
  /** How wide a cup is, and how near its middle you must roll before it takes you. */
  r: 62,
  takes: 40,
  /** The blink it holds you, and how squarely you must push back out of it to refuse. */
  holds: 0.13,
  refuse: -0.4,
  /** How far it throws you: rolling in, and dashing or whirling in; and how fast is fast. */
  far: 560,
  farther: 760,
  fast: 640,
  /** Seconds in the air whatever the distance, and what each unit adds. */
  up: 0.52,
  perUnit: 0.00058,
  high: 235,
  /** Within this angle of your push it finds a thief, another cup or its favourite place by itself, this far off. */
  help: 0.52,
  helpNear: 260,
  helpFar: 860,
  likes: 1,
  /** How fast you can still steer up there. */
  steer: 400,
  /** How fast the place you were aimed at follows a thief that walks away. */
  follows: 260,
  /** Before it takes you again. */
  rests: 0.55,
  /** Coming down: how far the petals of the splash reach, how hard, and what is left of your speed. */
  splash: 150,
  hit: 4,
  leaves: 500,
  /** Diving out of the air: how long the drop takes, how near a thief it finds, and its splash. */
  dive: 0.12,
  diveFinds: 210,
  diveSplash: 195,
  /** Enough to burst any of the old friends. */
  diveHit: 10,
  /** How hard the splash throws thieves off, and how long you are safe after it. */
  bowls: 620,
  safe: 0.4,
  /** A thief that tumbles into one flies this fast at the next. */
  flings: 900,
};

/** The winds that carry pollen, and everything else. */
export const WIND = {
  /** How fast you ride, how soon you do, and how it holds you in its middle while you do not steer across. */
  ride: 860,
  gain: 3000,
  centre: 5,
  settle: 9,
  /** Pushing along it must not hold you at its edge: it draws you in by this share of the way a second. */
  draws: 3.5,
  /** Pushing this squarely against it, it does nothing to you at all. */
  against: -0.25,
  spin: 0.12,
  /** Shots follow its bends: radians a second for a slow one, and more the faster they fly. */
  bend: 3.2,
  bendPer: 0.0068,
  /** Your shots must go this nearly its way to be lifted by it. */
  lifts: 1.2,
  /** How long your own bolts stay in it, and how fast it drives a tired pellet. */
  bolts: 1.5,
  pellets: 330,
  motes: 190,
  /** What it does to thieves: those out of control, and those on their feet. */
  sweeps: 520,
  leans: 90,
};

/** The thieves of this land. */
export const SNEEZER = {
  r: 34,
  /** More than bolts can do while it gasps once: whoever only shoots has to tickle it again and again. */
  life: 26,
  sees: 560,
  every: 2.6,
  /** Breathing in; for the last part of it the seeds no longer turn. Tickled, it is quicker. */
  warn: 1,
  locked: 0.4,
  /** How far it blows, and how hard. */
  blows: 360,
  force: 860,
  seeds: 6,
  seedSpeed: 260,
  /** Bolts tickle it: this many and it cannot hold it in. */
  tickles: 6,
  /** Flat and gasping afterwards. */
  flat: 1.8,
  shortFlat: 1.1,
  /** What a dash into it does while it is flat. */
  dashed: 6,
};
export const GARDENER = {
  r: 30,
  life: 15,
  walk: 150,
  sees: 480,
  warn: 0.85,
  locked: 0.28,
  rolls: 600,
  rollFor: 1.05,
  rest: 2.2,
  /** On its back, belly up: tossed, or after bumping a bank. */
  tossed: 2.3,
  bumped: 1,
  /** How bolts push the shut shell along, and how a dash and a throw send it rolling. */
  nudge: 46,
  kicked: 760,
};
export const KITE = {
  r: 26,
  life: 6,
  /** What a bolt does that reaches it. Flying into it bursts it at once. */
  bolt: 1,
  sees: 640,
  every: 3.4,
  warn: 0.75,
  motes: 2,
  /** Never more of them in the air than this. */
  most: 5,
  /** How far it drifts to and fro along its wind, and how fast it goes round one that has no end. */
  sways: 170,
  drifts: 85,
};
