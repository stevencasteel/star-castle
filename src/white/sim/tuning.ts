// Every number that decides how it feels. Units: ground units and seconds.
import type { BossAct, EventType } from '../model/index.ts';

export const MOVE = {
  /** Running speed, and how fast you get there, turn round, and stop. */
  cruise: 510,
  start: 2350,
  reverse: 3400,
  stop: 1700,
  /** Above cruising speed you steer the momentum instead: radians a second, and how fast the extra bleeds off. */
  turn: 8,
  bleed: 1.05,
  most: 1200,
  dash: 860,
  dashTime: 0.16,
  dashRest: 0.52,
  /** Small backward nudge on each bolt fired (agreed with P2). */
  shootRecoil: 18,
  r: 24,
};
export const GROOVE = {
  /** Hands-off orbit speed, and top speed when you lean forward along the curve. */
  cruise: 640,
  run: 800,
  gain: 380,
  /** Extra acceleration when you actively lean forward along the curve. */
  leanGain: 280,
  /** Crisp braking along the curve when you push back to whip-reverse out of a locked lane. */
  whipBrake: 3900,
  /** How fast it turns you along itself, and the most it may push you toward its middle line. */
  follow: 12,
  centre: 950,
  /** Pushing this squarely across it always lets you out. */
  escape: 0.55,
  /** Extra speed for a dash out of it, at full whirl. */
  sling: 340,
};
/** The loaded slingshot: whirl until you glow, then dash. The more shield it has to break, the less is left for the heart. */
export const RAM = {
  /** Seconds of whirling to load it, and how long it stays loaded once you leave the groove. */
  wind: 1.15,
  keep: 0.5,
  speed: 1200,
  lasts: 0.52,
  /** Speed lost with every piece of shield. Below `through` it bounces off. */
  perArc: 110,
  through: 910,
  /** What the heart and the thieves feel at full speed. */
  hit: 12,
  foeHit: 6,
  /** It finds the heart by itself when you push within this angle of it. */
  help: 0.65,
  /** How it throws you back out. */
  rebound: 1000,
};
/** After a fall: seconds until you are up, how far from the Still at least, and how far off thieves are swept aside. */
export const RISE = { after: 1.2, clear: 620, sweeps: 420 };
export const STALK = {
  r: 20,
  /** Spring stiffness and damping for the stem's bend and after-wobble. */
  stiff: 240,
  damp: 4.2,
  /** Deepest bend before progressive stiffening holds the stem firm. */
  maxBend: 88,
  /** Minimum bend needed to trigger a tension-loaded fling on release. */
  minFling: 22,
  /** How much livelier a stem is once its ground has colour. */
  colourKick: 0.45,
};
export const FIGHT = {
  boltEvery: 0.14,
  boltSpeed: 1150,
  boltHit: 1,
  thrownHit: 3,
  thrownSpeed: 1250,
  /** Distance at which opening your catch field curves shots in, and where they snap into orbit. */
  catchPull: 225,
  catchReach: 135,
  /** Catching a shot within this distance of your body counts as a brave late catch. */
  lateCatch: 72,
  mostHeld: 8,
  safeAfterHurt: 1.6,
  safeAfterRise: 2,
  bladeLasts: 10,
  chainLasts: 2.8,
  /** What glances off a hit: how many, how far apart, how fast, for how long. */
  chips: 2,
  chipApart: 0.56,
  chipSpeed: 820,
  chipLasts: 0.26,
  /** Half the angle in which bolts find something to hit by themselves. */
  aimHelp: 0.6,
  aimReach: 900,
};
export const BOSS = {
  r: 92,
  wakeWithin: 760,
  /** Its first breath: how long, how far it sucks the colour in from, and how hard it draws you. */
  drinkFor: 1.7,
  drinkFrom: 900,
  drinkPull: 520,
  /** Hits for each of its three wounds. */
  lifePerWound: [72, 78, 92],
  wounds: 3,
  /** It starts bare. This many hits make it grow its first ring; each wound adds another. */
  firstRing: 30,
  /** What each thing you hit it with is worth while its mouth is shut, and while it is open or you meet it winding up. */
  shut: { bolt: 0.5, thrown: 1, ram: 0.25 },
  soft: { bolt: 1.5, thrown: 2, ram: 1.5 },
  /** Seconds nothing can touch you after ramming it shut. Open, it is what every ram gives. */
  shutSafe: 0.3,
  /** What is left of a bolt that has flown further than this. */
  boltReach: 440,
  tired: 0.4,
  /** A ram down its throat makes it swallow: its mouth stays open no longer than this. */
  afterRam: 0.4,
  /**
   * Its attacks in each phase: one or two acts, then a breath with its mouth open. The first `lessons` come in this order,
   * the rest by chance, never the same twice running. The big one is in none of them: it comes when you open a way out.
   */
  attacks: [
    [['shot', 'shot'], ['shot', 'shot'], ['fan'], ['shot', 'fan']],
    [['fan', 'shot'], ['motes'], ['comet'], ['shot', 'fan'], ['motes', 'shot']],
    [
      ['fan', 'fan'],
      ['comet', 'fan'],
      ['motes', 'shot', 'shot'],
      ['shot', 'fan', 'shot'],
      ['comet', 'shot'],
    ],
  ] as readonly (readonly (readonly BossAct[])[])[],
  lessons: [3, 3, 2],
  /** Seconds between two acts of one attack, by phase. */
  beat: [0.45, 0.3, 0.12],
  /** The longest it waits for what it threw to reach you. */
  landing: 1.5,
  /** How long it stands open: you got out of the way, or you caught some of it. If it hit you it only smirks this long. */
  openMissed: 1.2,
  openCaught: 2.1,
  smirk: 0.7,
  /** Its shield turns this much slower meanwhile, so that a gap stays a gap. */
  openTurn: 0.25,
  ringWarn: 0.85,
  /** From its first wound on, the rings turn the other way this often, after this much warning. */
  turnEvery: 7,
  turnWarn: 0.9,
  ringRadii: [180, 275, 370],
  ringSpeeds: [0.34, -0.26, 0.2],
  arcs: 12,
  arcLife: 2,
  arcHalf: 22,
  /** A burst arc grows back after this long. */
  regrow: 20,
  firstSpeed: 350,
  shotSpeed: 560,
  /** How its shots quicken, phase by phase. */
  shotPace: [0.8, 1, 1.1],
  shotGap: 0.16,
  fanSpeed: 380,
  fanApart: 0.24,
  moteSpeed: 195,
  comet: { life: 6, speed: 340, least: 130, drag: 0.35, turn: 1.9, lasts: 6.5, worth: 4 },
  /** Seconds of going nowhere before it loses patience. */
  boredom: 2.4,
  /** How well it guesses where you will be: 0 not at all, 1 perfectly. Going round and round for ever must not save you. */
  lead: 1,
  blastLead: 0.9,
  /** Seconds it takes to notice that you go another way. */
  notices: 0.25,
  /** Winding up, from the first sign to the act; for the last part of it the aim is locked. */
  warn: { shot: 0.78, fan: 0.92, motes: 0.78, comet: 1.05, blast: 1.35 },
  locked: { shot: 0.34, fan: 0.42, motes: 0.32, comet: 0.44, blast: 0.58 },
  /** Rest between attacks for each of the three characters: drowsy, curious, frightened. */
  restByWound: [0.7, 0.5, 0.3] as readonly number[],
  /** How long it must see you through its shield before the big one, how wide that is, and how long it lasts. */
  clearFor: 0.25,
  blastHalf: 62,
  blastFor: 0.55,
  /** At least this long between two of them. */
  blastEvery: 5,
  reel: 1.7,
  /** Reeling, mouth open, from a thrown shot or a ram that met it while it was winding up. */
  counterReel: 1.5,
};
export const FOES = {
  rivalSees: 400,
  rivalCharge: 620,
  rivalLife: 6,
  podSees: 620,
  podEvery: 2.6,
  podLife: 5,
  bearerLife: 8,
  runnerLife: 8,
  /** Thieves of a hollow take this much more, so that its own trick beats plain shooting. */
  hollowLife: 6,
  /** Pods most of all: they are there to be fed. */
  hollowPod: 16,
  /** What is left of a throw turns to the next thief this near. */
  passOn: 720,
  /** A dash into one; and how hard one lands on another: at least this much, one more for each step of speed. */
  dashHit: 4,
  bowlHit: 2,
  bowlStep: 90,
  /** Winding up a charge, and the last part of it in which the aim no longer moves. */
  warn: 0.55,
  locked: 0.17,
  charge: 0.9,
  /** Reeling from a blow, when bolts count double; and for how long after a charge that met nothing. */
  dizzy: 1.4,
  spent: 0.85,
  dizzyHit: 2,
  /** Nobody attacks you while you are still this near the row you started on. */
  shore: 470,
  /** One bursts: those this near get a fright, for so long, and lose their turn. */
  frightNear: 430,
  fright: 0.8,
  /** A pod that has swallowed a thrown shot swells for so long, then flings this many seeds at the others. */
  stuffed: 0.42,
  seeds: 8,
  /** Popping up out of the ground. */
  rise: 0.7,
  /** One knocked away by a dash flies at another that is roughly on its way: how far off, and how wide an angle. */
  bowlReach: 560,
  bowlHelp: 0.7,
  /** A bearer: how far round its shield reaches, how fast it turns, walks, and shoves. */
  shieldHalf: 1.15,
  shieldTurn: 1.5,
  bearerWalk: 130,
  bearerSees: 330,
  bearerWarn: 0.7,
  bearerShove: 640,
  bearerRest: 1.6,
  /** Round Fern Lake: how wide, and how fast before and after they have seen you. */
  skateR: 405,
  skate: 260,
  skateFast: 430,
  /** A runner bolts when you are this near, a little slower than you, and waits when you fall this far behind. */
  runnerSees: 430,
  runner: 465,
  runnerWaits: 640,
  /** How far round it a thief sucks the colour up, how fast, and how much bursts back out of it. */
  drinks: 270,
  drinkRate: 0.05,
  release: 400,
};

/** A hollow whose thieves are all gone. */
export const HOLLOW = {
  r: 800,
  /** Its thieves see you all at once this near its middle, and lose interest this far off. */
  sees: 690,
  forgets: 1050,
  /** Whoever is knocked this far from its middle is out of the ring, and bursts. */
  out: 950,
  /** From seeing you to the first attack, and between the first of each of them. */
  first: 0.7,
  /** With this many left standing, the second wave pops up. */
  nearly: 1,
  /** Drops in its lap of honour. */
  lap: 14,
  /** Seconds before its spring can be used, how near you must come, and how long the flight takes. */
  rises: 1.9,
  pad: 50,
  flight: 1.7,
};

/** What a hollow does to the creature: feeds it while it is theirs, helps you once it is yours. */
export const ROAD = {
  /** You have run past a hollow when you are this much nearer to the creature than its middle is. */
  past: 760,
  /** The springs at the rim: how far out, and at which angle that of each hollow stands. */
  r: 795,
  at: [Math.PI, -Math.PI / 2, 0] as readonly number[],
  /** Seconds after the creature woke, between two of them, and until one can be used. */
  waits: 0.8,
  apart: 0.35,
  rises: 0.7,
  /** How near its middle you must roll: whoever whirls in the outer groove goes by. */
  pad: 38,
  flight: 0.8,
  /** What comes down the stream: seconds until the first after a wound, then between two from the same hollow; how many each
   * hollow sends at most before the next wound, how fast they roll, and how much life each brings. */
  firstMorsel: 4,
  every: 9,
  morsels: 3,
  rolls: 165,
  heals: 9,
  /** How near you must roll to take one, how wide its colour spills, and what it adds to your spin. */
  catches: 56,
  frees: 190,
  spins: 0.12,
  /** Down on its head: what that costs it, and how long the ram of the third one stays loaded, in half seconds. */
  hits: 9,
  loaded: 5,
};

/** Trails of spilled colour between the hollows. */
export const DROPS = {
  apart: 105,
  /** Round the first groove. */
  ring: 12,
  pulls: 150,
  pullSpeed: 330,
  reach: MOVE.r + 26,
  /** How far each one spreads its colour, and the last of a trail. */
  spill: 105,
  last: 340,
  spin: 0.035,
  push: 26,
};

/** What good play pays. Points go into a pot, and the combo multiplies it: a blow spills the pot, a pause pays it out. */
export const SCORE = {
  /** Points in the pot, and how far each good thing drives the combo. Bolts drive it little, daring a lot. */
  worth: {
    'foe-hit': [10, 0.25],
    'foe-burst': [150, 2],
    'ring-out': [300, 4],
    trip: [400, 4],
    'morsel-free': [120, 2],
    help: [150, 2],
    'arc-hit': [10, 0.1],
    'arc-crack': [10, 0.1],
    'arc-burst': [30, 0.4],
    'ring-gone': [300, 3],
    'comet-hit': [10, 0.2],
    'comet-burst': [200, 3],
    'mote-burst': [40, 0.7],
    'boss-hit': [10, 0.12],
    'boss-counter': [300, 5],
    ram: [400, 6],
    drop: [10, 0.4],
    'drops-all': [200, 3],
    near: [50, 3],
    catch: [30, 1],
    'thread-snap': [40, 0.8],
    unravel: [20, 0.35],
  } as Partial<Record<EventType, readonly [number, number]>>,
  /** A catch at the last moment. */
  brave: [100, 3],
  /** Coming down on thieves from the air. */
  pounce: [150, 4],
  /** Paid at once, times the combo, with everything in the pot. Wounds one, two, three. */
  hollow: 3000,
  wounds: [1500, 2000, 3000],
  /** How far it must be driven for twice, three times and so on. */
  steps: [4, 10, 20, 34, 52, 76, 110],
  /** How close a shot or a charging thief must pass to count as a near miss, edge to edge. */
  near: 34,
  /** Share of the points a fall costs. */
  fall: 0.1,
  /** Counting a payout in: how many coins at most, and seconds between two. */
  coins: 16,
  coinEvery: 0.055,
  /** At the end: a point rate for every second under `par`, and for each blade, trail and hollow. */
  par: 240,
  second: 25,
  blade: 400,
  trail: 250,
  allHollows: 5000,
  /** What the medals ask for, and the share of it where there is only a creature. */
  alone: 0.8,
  ranks: [
    ['Bud', 0],
    ['Bloom', 40000],
    ['Garland', 80000],
    ['Rainbow', 150000],
  ] as readonly (readonly [string, number])[],
};

/** What each charm does, in numbers. The rules are in charms.ts. */
export const CHARM = {
  /** Beside the spring: how far to each side, seconds before it can be taken, and how near you must roll. */
  aside: 175,
  /** Seconds after the hollow is won: first the cheer, then the choice. */
  waits: 1,
  rises: 0.75,
  /** Stay on the spring this long without choosing, and it throws you on all the same. */
  patience: 6,
  reach: 56,
  sinks: 0.8,
  carousel: { r: 66, wide: 20, every: 0.3, hit: 1, more: 3 },
  cherries: { apart: 0.75, reach: 640 },
  ribbon: { step: 24, wide: 46, lasts: 2.6, speed: 900, push: 1500, rest: 1.7, flies: 560, sticks: 0.8 },
  house: { waits: 1.3, reach: 640, speed: 780, hit: 3, most: 2 },
  drum: { r: 310, hit: 2, push: 520, shots: 10, early: 0.12 },
  hourglass: { lasts: 0.55, rest: 1.7, pace: 0.28 },
  pinwheel: { every: 0.42, reach: 430, speed: 820, early: 0.26 },
  star: { from: 4, shards: 7, safe: 0.9 },
  pebbles: { reach: 470, over: 62 },
  globe: { lasts: 1.9, reach: 950, wide: 0.6, hit: 2, chill: 1.1, rest: 4, pace: 0.12 },
  needle: { rest: 0.4 },
  domino: { r: 275, hit: 2, push: 380, after: 0.13, arcs: 150 },
  /** Seconds of whirling that a second of running over colour is worth, how fast you must run, and how much colour. */
  brush: { rate: 0.42, speed: 380, colour: 0.5 },
  yoyo: { after: 0.4, turn: 10, speed: 1050, reach: 48 },
};

/** A freed land again, but restless. Nothing else in the game knows these numbers. */
export const RESTLESS = {
  /** How much faster thieves, the creature and all they throw live. You do not. */
  pace: 1.2,
  /** Both waves of a hollow at once, and this many more of them at you at a time. */
  bothWaves: true,
  atOnce: 1,
  /** The Still begins with the attacks of this many wounds later. */
  ahead: 1,
};
