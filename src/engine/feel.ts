// How long the world stands still after a heavy blow, slow-motion curves, how long a press waits, and how the gamepad shakes.
import type { GameEvent, World } from './model/index.ts';

export const STOPS: Partial<Record<GameEvent['type'], number>> = {
  'arc-burst': 0.032,
  'foe-burst': 0.055,
  'comet-burst': 0.05,
  'ring-gone': 0.07,
  'boss-counter': 0.12,
  'thread-snap': 0.035,
  'morsel-free': 0.03,
  trip: 0.09,
  'doll-crack': 0.07,
  'ring-out': 0.1,
  'duel-hit': 0.06,
  'duel-out': 0.12,
  'duel-lost': 0.12,
  ram: 0.12,
  hollow: 0.14,
  charm: 0.06,
  seventh: 0.05,
  hurt: 0.085,
  land: 0.03,
  'boss-wound': 0.16,
  'boss-freed': 0.28,
};

/** After the greatest moments time crawls, then eases back: for how long, in seconds. */
export const SLOWS: Partial<Record<GameEvent['type'], number>> = {
  'ring-gone': 0.22,
  'boss-counter': 0.35,
  ram: 0.3,
  hollow: 0.6,
  'boss-wound': 0.68,
  'boss-freed': 1.2,
};
/** How slow it goes. */
export const SLOWEST = 0.25;

/** Seconds a press waits for its moment: a dash asked for just before it is ready happens when it is. */
export const WAITS = { dash: 0.13, shoot: 0.1 };

/** One shake: how many milliseconds, how hard the light motor and the heavy one. */
type Shake = readonly [number, number, number];

/** What the hands feel. Hits tick, blows thump, greater things have a shape of their own. */
export const RUMBLE: Partial<Record<GameEvent['type'], Shake | readonly Shake[]>> = {
  'foe-hit': [18, 0.22, 0],
  'arc-hit': [18, 0.26, 0.04],
  'boss-hit': [24, 0.34, 0.1],
  'foe-block': [26, 0.1, 0.22],
  catch: [30, 0.32, 0.06],
  'blade-back': [45, 0.4, 0.1],
  'groove-in': [35, 0.12, 0.05],
  charged: [
    [60, 0.7, 0.15],
    [50, 0, 0],
    [80, 0.45, 0.1],
  ],
  charm: [120, 0.6, 0.2],
  'doll-land': [50, 0.15, 0.35],
  'doll-crack': [110, 0.6, 0.45],
  'ring-out': [170, 0.8, 0.6],
  'duel-land': [130, 0.4, 0.8],
  'duel-hit': [90, 0.7, 0.5],
  'duel-out': [190, 0.8, 0.7],
  'duel-lost': [220, 0.5, 0.9],
  seventh: [90, 0.5, 0.3],
  freeze: [50, 0.4, 0],
  near: [30, 0.25, 0],
  jackpot: [240, 0.7, 0.5],
  'thread-snap': [70, 0.45, 0.2],
  unravel: [22, 0.18, 0],
  slingshot: [90, 0.45, 0.3],
  dash: [40, 0.2, 0.16],
  stalk: [75, 0.35, 0.2],
  toss: [90, 0.5, 0.25],
  land: [90, 0.45, 0.45],
  sneeze: [110, 0.55, 0.35],
  throw: [65, 0.3, 0.18],
  'arc-burst': [55, 0.4, 0.2],
  'foe-burst': [80, 0.45, 0.32],
  'boss-counter': [120, 0.6, 0.5],
  peak: [180, 0.3, 0.7],
  trip: [130, 0.7, 0.6],
  feed: [110, 0.12, 0.3],
  guard: [160, 0.35, 0.6],
  'help-rise': [50, 0.35, 0.1],
  help: [
    [70, 0.2, 0.5],
    [130, 0.6, 0.3],
  ],
  swallow: [80, 0.1, 0.35],
  'morsel-free': [60, 0.5, 0.2],
  spring: [
    [70, 0.2, 0.5],
    [150, 0.6, 0.3],
  ],
  hollow: [
    [120, 0.6, 0.7],
    [90, 0.1, 0],
    [160, 0.5, 0.25],
  ],
  ram: [
    [110, 0.9, 1],
    [150, 0.35, 0.3],
  ],
  hurt: [150, 0.5, 0.7],
  topple: [
    [160, 0.5, 0.8],
    [120, 0.3, 0.35],
    [200, 0.15, 0.1],
  ],
  'boss-blast': [180, 0.55, 0.7],
  whirl: [140, 0.7, 0.6],
  slam: [130, 0.4, 0.9],
  carve: [20, 0.24, 0.04],
  sink: [160, 0.2, 0.5],
  gush: [120, 0.6, 0.3],
  chime: [20, 0.3, 0],
  chord: [130, 0.7, 0.45],
  'hum-falls': [
    [130, 0.6, 0.9],
    [70, 0, 0],
    [90, 0.3, 0.5],
    [70, 0, 0],
    [60, 0.15, 0.25],
  ],
  'hum-turns': [70, 0.45, 0.2],
  'boss-wound': [
    [140, 0.9, 1],
    [90, 0.2, 0.1],
    [180, 0.6, 0.6],
  ],
  // A long shiver: it shakes itself free, softer and softer.
  'boss-freed': [
    [260, 0.8, 1],
    [110, 0.1, 0],
    [180, 0.75, 0.6],
    [90, 0.1, 0],
    [160, 0.65, 0.35],
    [90, 0.08, 0],
    [160, 0.5, 0.16],
    [100, 0.05, 0],
    [220, 0.35, 0.05],
    [500, 0.12, 0],
  ],
};
/** While you wind up in a groove it swells, a little push every so often. Glowing, it beats like a heart. */
const SWELL = { every: 0.09, from: 0.12, weak: 0.42, strong: 0.16 };
const BEAT = { every: 0.55, shake: [55, 0.3, 0.08] as Shake };

const weight = (shake: Shake | readonly Shake[]): number => {
  const [, weak, strong] = (typeof shake[0] === 'number' ? shake : shake[0]) as Shake;
  return strong + weak * 0.3;
};

/** Shakes the gamepad. `send` is the motor itself, so that tests can listen. */
export class Rumble {
  /** How much of it you want, 0 to 1. */
  strength = 1;
  private readonly send: (shake: Shake) => void;
  private row: Shake[] = [];
  /** Seconds until the one that runs is over, and how heavy it is. */
  private busy = 0;
  private heavy = 0;
  private rests = 0;

  constructor(send: (shake: Shake) => void = shakePad) {
    this.send = send;
  }

  update({ top, thrown }: Pick<World, 'top' | 'thrown'>, events: readonly GameEvent[], dt: number): void {
    this.busy -= dt;
    this.rests -= dt;
    let best: Shake | readonly Shake[] | undefined;
    for (const { type } of events) {
      const shake = RUMBLE[type];
      if (shake && (!best || weight(shake) > weight(best))) best = shake;
    }
    if (best && (this.busy <= 0 || weight(best) >= this.heavy)) {
      this.row = (typeof best[0] === 'number' ? [best] : [...best]) as Shake[];
      this.heavy = weight(best);
      this.busy = 0;
    }
    if (this.busy <= 0) {
      const next = this.row.shift();
      if (next) this.play(next);
      else {
        this.heavy = 0;
        this.swell(top, thrown);
      }
    }
  }

  private swell({ charge, groove, down }: World['top'], thrown: number): void {
    if (this.rests > 0 || down >= 0 || thrown >= 0) return;
    if (charge > 1) {
      this.rests = BEAT.every;
      this.play(BEAT.shake);
    } else if (groove >= 0 && charge > SWELL.from) {
      this.rests = SWELL.every;
      const share = charge * charge;
      this.play([SWELL.every * 1300, 0.05 + SWELL.weak * share, SWELL.strong * share]);
      this.busy = 0;
    }
  }

  private play([lasts, weak, strong]: Shake): void {
    this.busy = lasts / 1000;
    const { strength } = this;
    if (strength > 0 && weak + strong > 0) this.send([lasts, weak * strength, strong * strength]);
  }

  /** One of middle weight, to choose the strength by. */
  sample(): void {
    this.play([140, 0.55, 0.6]);
    this.busy = 0;
  }

  /** The game stands still. */
  stop(): void {
    this.row = [];
    this.busy = this.heavy = 0;
  }
}

function shakePad([duration, weakMagnitude, strongMagnitude]: Shake): void {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
  // Only for whoever plays with one: on the table beside the keyboard it only rattles.
  if (!document.body.classList.contains('pad')) return;
  for (const pad of navigator.getGamepads()) {
    const motor = pad?.connected && pad.vibrationActuator;
    if (!motor || !motor.playEffect) continue;
    void motor
      .playEffect('dual-rumble', { startDelay: 0, duration, weakMagnitude, strongMagnitude })
      .catch(() => {});
  }
}
