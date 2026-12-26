// The whole state of play, as plain data. Only the simulation writes to it.
import type { Vec } from '../../math/index.ts';
import type { Gift, Toys, Way } from './charms.ts';
import type { BossAct, GameEvent } from './events.ts';

/** What the hands want. */
export interface Intent {
  x: number;
  y: number;
  /** Held. */
  shoot: boolean;
  /** Held: open to catch. Letting go throws. */
  hold: boolean;
  /** One press, one tick. */
  dash: boolean;
}
export const NO_INTENT: Intent = { x: 0, y: 0, shoot: false, hold: false, dash: false };

export interface Top extends Vec {
  vx: number;
  vy: number;
  /** Where bolts go. */
  aim: number;
  /** Turns of the body, for the picture. */
  turn: number;
  /** 0..1. Power: harder hits, wider colour. Never health, and it never runs out by itself. */
  spin: number;
  /** Six. Health: true while the blade is on. */
  blades: boolean[];
  /** Caught shots circling you. */
  held: number;
  isOpen: boolean;
  /** Which groove you are running in, or -1. */
  groove: number;
  /** Seconds left of each. */
  dashing: number;
  /** How far whirling has wound you up, 0 to 1. Above 1 you are loaded: the next dash is a ram. */
  charge: number;
  /** Seconds left of a ram: you go through shields and foes, and the heart feels it instead of you. */
  ram: number;
  dashRest: number;
  safe: number;
  /** How high up in the air you are, or 0. Up there only the land moves you, and nothing touches you.
   * Hardly more than 0 is under water: you do not show. */
  lift: number;
  shootRest: number;
  /** Seconds since you toppled, or -1 while up. */
  down: number;
  /** Index into RESTS. */
  rest: number;
}

export interface Shot extends Vec {
  id: number;
  vx: number;
  vy: number;
  r: number;
  /** pellet, mote and comet hurt you and can be caught. bolt, thrown and chip (what glances off a hit) are yours. */
  kind: 'pellet' | 'mote' | 'comet' | 'bolt' | 'thrown' | 'chip';
  /** Hits it takes to break. Only a comet takes more than one. */
  life: number;
  age: number;
  /** It has already been counted as a near miss. */
  isDodged?: boolean;
  /** It came out of another of yours: a charm has already had its way with it. */
  isChild?: boolean;
  /** A throw on its way back to you. */
  isBack?: boolean;
}

/** A blade knocked off, waiting to be picked up. */
export interface LooseBlade extends Vec {
  id: number;
  vx: number;
  vy: number;
  turn: number;
  age: number;
  /** Seconds until it breaks, if that is not the usual. */
  lasts?: number;
  /** Flying home by itself, and whom it has cut on the way. */
  cuts?: number[];
}

export interface Arc {
  /** 2 whole, 1 cracked, 0 gone. */
  life: number;
  /** How far it has been knocked in, and how fast it is moving. Sprung. */
  push: number;
  pushSpeed: number;
  /** 0..1 while growing. */
  grown: number;
  /** Seconds since it was last struck. */
  sinceHit: number;
}
export interface Ring {
  id: number;
  r: number;
  turn: number;
  speed: number;
  /** The stolen colour it is made of: an index into TINTS. */
  tint: number;
  arcs: Arc[];
}

export interface Boss extends Vec {
  r: number;
  mood: 'asleep' | 'drinking' | 'awake' | 'warning' | 'blasting' | 'reeling' | 'freed';
  act: BossAct;
  /** Seconds in this mood. */
  since: number;
  /** Where it looks. */
  gaze: number;
  life: number;
  wounds: number;
  /** Seconds it has had a clear line to you. */
  clear: number;
  rest: number;
  rings: Ring[];
  /** Where the act it is winding up will go, as angles. Exactly what the ground must show. */
  lanes: number[];
  /** It has stopped aiming: the lanes will not move again. */
  isLocked: boolean;
  /** Arcs about to let a mote go, counted on the outermost ring. */
  buds: number[];
  /** Shots of a row still to come, and seconds to the next. */
  shotsLeft: number;
  shotRest: number;
  /** 0..1. Stand still and it fills; full, it sends a comet. */
  bored: number;
  sinceBlast: number;
  reelFor: number;
  /** Rings it has ever grown. */
  born: number;
  /** Seconds to the next new ring, or -1. */
  growIn: number;
  /** Seconds until the rings turn the other way, and which way they go now. */
  turnIn: number;
  way: 1 | -1;
  /** 0..1. How much stolen colour it is holding. */
  full: number;
  /** Whether it can still grow a new ring to replace a lost one. Once for each wound. */
  hasSpare: boolean;
  /** Heart showing: it takes double. */
  isBare: boolean;
  /** Seconds it still stands there panting, mouth open, after an attack that missed you. The moment to strike. */
  open: number;
  /** How fast you go round it, in radians a second, as far as it can tell: it is slow to notice that you turned. */
  pace: number;
  /** The attack it is in the middle of. */
  plan: {
    /** Acts still to come. */
    next: BossAct[];
    /** Which attack of this phase it is, and how many there have been. */
    pick: number;
    turns: number;
    /** Seconds since the last act of it, while what it threw is on its way to you, or -1. */
    landing: number;
    /** What you made of it so far. */
    caught: boolean;
    isHurt: boolean;
    /** Your blades and catches a tick ago, to notice. */
    blades: number;
    held: number;
  };
}

export interface Foe extends Vec {
  id: number;
  /** rival: a blank top that duels you. pod: a rooted thing that spits. bearer: hides behind a shield it turns to you. Others live in one land only. */
  kind: 'rival' | 'pod' | 'bearer' | (string & {});
  /** What it does while it is not fighting. Without one it strolls round its home, or stays put if it is rooted. */
  does?: 'hold' | 'skate' | 'run';
  /** What it alone does in its land, if anything. */
  role?: string;
  /** Where a runner runs. */
  way?: readonly Vec[];
  home: Vec;
  vx: number;
  vy: number;
  r: number;
  life: number;
  /** rising: popping up out of the ground. stuffed: it has swallowed a shot thrown back at it, and is about to burst. */
  mood: 'idle' | 'warning' | 'charging' | 'dizzy' | 'rising' | 'stuffed';
  since: number;
  /** Seconds before it may attack again. Thieves of a hollow take turns. */
  rest: number;
  /** Seconds of fright left: a neighbour has burst. */
  fright: number;
  /** Seconds since it noticed you, or -1. */
  alert: number;
  /** How many points of its way a runner has passed. */
  leg: number;
  angle: number;
  turn: number;
  /** 0..1. How much stolen colour it is holding. It bursts back out. */
  full: number;
  /** Sucking colour out of the ground right now. */
  isDrinking: boolean;
  /** This charge has already been counted as a near miss. */
  isDodged?: boolean;
  /** Seconds left of being frozen stiff. */
  frozen?: number;
  /** world.time from which a charm may touch it again. */
  cutAt?: number;
}

/** What good play has earned. */
export interface Score {
  /** Counted in, and yours. */
  points: number;
  /** Paid out, and still being counted in coin by coin. */
  owed: number;
  /** Won in this combo and not yet yours. */
  pot: number;
  /** How far the combo has been driven, and what it multiplies the pot by: 1 and up. */
  drive: number;
  times: number;
  /** The highest it has multiplied. */
  best: number;
  /** Seconds played, until the Still is free. */
  time: number;
  falls: number;
  /** The payout being counted: points in one coin, coins so far, seconds to the next. */
  coin: number;
  coins: number;
  coinIn: number;
}

/** A bead of spilled colour, one of a trail. */
export interface Drop extends Vec {
  trail: number;
  /** world.time when it was taken, or -1. */
  takenAt: number;
}

/** A tall springy stem. Lean on it, it bends; let it go, it flings you. */
export interface Stalk extends Vec {
  bendX: number;
  bendY: number;
  speedX: number;
  speedY: number;
  isPressed: boolean;
}

/** How much colour has come back, square by square. */
export interface Paint {
  columns: number;
  rows: number;
  cell: number;
  /** 0 blank to 1 full. */
  amount: Float32Array;
  /** Goes up whenever amount changes. */
  version: number;
  /** 0..1 of all the land. */
  share: number;
  /** The most whole tenths there have ever been. */
  best: number;
}

export interface World {
  time: number;
  phase: 'title' | 'play' | 'won';
  phaseTime: number;
  seed: number;
  nextId: number;
  top: Top;
  /** Seconds since you were flung into the air, from the title or by a spring, or -1. Nobody can do anything meanwhile. */
  thrown: number;
  /** From where to where you are being flung, and how long it takes. */
  flight: { from: Vec; to: Vec; lasts: number; rolls?: Vec };
  /** For each of the HOLLOWS: when its last thief burst, or -1. */
  clearedAt: number[];
  /** For each of the HOLLOWS: when its second wave popped up, or -1. */
  secondAt: number[];
  /** The same for the third beat of the last hollow. */
  peakAt: number;
  boss: Boss;
  foes: Foe[];
  stalks: Stalk[];
  drops: Drop[];
  shots: Shot[];
  loose: LooseBlade[];
  paint: Paint;
  /** Hits in a row without being hurt: drives the climbing ding. Falls to 0 after a pause. */
  chain: number;
  chainLeft: number;
  score: Score;
  /** What you carry, in the order you found it. */
  charms: string[];
  /** Decides which charms are offered. Its own number, so that it changes nothing else. */
  luck: number;
  gifts: Gift[];
  toys: Toys;
  way: Way;
  events: GameEvent[];
}
