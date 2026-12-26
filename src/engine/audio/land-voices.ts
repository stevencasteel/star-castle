// What only one land sounds like: wheels that let go, clay under your blades, water that
// swallows you, moons that leave their round.
import { TAU } from '../../math/index.ts';
import type { EventType } from '../model/index.ts';

export type LandVoice =
  | 'whirl'
  | 'carve'
  | 'slam'
  | 'sink'
  | 'gush'
  | 'tingle'
  | 'moonOff'
  | 'tine'
  | 'chord'
  | 'drum'
  | 'noteDown'
  | 'humFalls'
  | 'humTurns'
  | 'boing'
  | 'knock'
  | 'split'
  | 'slurp'
  | 'swallow';

export const LAND_VOICES: readonly LandVoice[] = [
  'whirl',
  'carve',
  'slam',
  'sink',
  'gush',
  'tingle',
  'moonOff',
  'tine',
  'chord',
  'drum',
  'noteDown',
  'humFalls',
  'humTurns',
  'boing',
  'knock',
  'split',
  'slurp',
  'swallow',
];

/** The voice of an event of one of the lands, and how loud. */
export const LAND_EVENTS: Partial<Record<EventType, readonly [voice: LandVoice, level: number]>> = {
  whirl: ['whirl', 0.95],
  carve: ['carve', 0.34],
  slam: ['slam', 1],
  sink: ['sink', 0.7],
  gush: ['gush', 0.62],
  tingle: ['tingle', 0.6],
  'moon-off': ['moonOff', 0.72],
  chime: ['tine', 0.6],
  chord: ['chord', 0.85],
  drum: ['drum', 0.6],
  'note-down': ['noteDown', 0.5],
  'hum-falls': ['humFalls', 0.9],
  'hum-turns': ['humTurns', 0.75],
  'doll-leap': ['boing', 0.45],
  'doll-land': ['knock', 0.7],
  'doll-crack': ['split', 0.85],
  'duel-drop': ['boing', 0.5],
  'duel-land': ['slam', 0.8],
  'duel-ready': ['drum', 0.7],
  'duel-go': ['chord', 0.6],
  'duel-hit': ['knock', 0.9],
  'duel-spent': ['humTurns', 0.35],
  'duel-out': ['whirl', 1],
  'duel-lost': ['gush', 0.8],
  'duel-won': ['split', 0.9],
  'cup-won': ['chord', 1],
  'cup-bout': ['chord', 0.9],
  round: ['chord', 0.6],
  'ring-out': ['whirl', 0.9],
  clean: ['whirl', 0.6],
  spared: ['gush', 0.7],
  over: ['humFalls', 0.9],
  peak: ['drum', 0.95],
  trip: ['boing', 0.9],
  feed: ['slurp', 0.5],
  guard: ['slurp', 0.95],
  morsel: ['slurp', 0.28],
  swallow: ['swallow', 0.7],
};

/** Seconds. */
export const LAND_LASTS: Record<LandVoice, number> = {
  whirl: 1.15,
  carve: 0.13,
  slam: 0.85,
  sink: 0.5,
  gush: 0.5,
  tingle: 0.4,
  moonOff: 0.9,
  tine: 0.85,
  chord: 1.5,
  drum: 0.3,
  noteDown: 0.7,
  humFalls: 2.2,
  humTurns: 1.1,
  boing: 0.42,
  knock: 0.36,
  split: 0.75,
  slurp: 0.8,
  swallow: 0.6,
};

const dies = (t: number, speed: number, attack = 0.004): number =>
  t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-speed * t);

/** These go up the scale with `step`. */
export const LAND_TUNED: readonly string[] = ['tine', 'humTurns'];
/** Hertz of the five notes, from the G below middle C. */
const note = (step: number): number => 196 * 2 ** ([0, 2, 4, 7, 9][step % 5]! / 12 + Math.floor(step / 5));

/** One voice, sample by sample. */
export function landSound(
  kind: LandVoice,
  rate: number,
  random: () => number,
  size: number,
  step = 1,
): Float32Array {
  const lasts = LAND_LASTS[kind];
  const out = new Float32Array(Math.ceil(rate * lasts));
  let [phase, other, low, lower] = [0, 0, 0, 0];
  /** Runs an oscillator on, whatever its pitch does. */
  const run = (hz: number): number => Math.sin((phase += (TAU * hz) / rate));
  const run2 = (hz: number): number => Math.sin((other += (TAU * hz) / rate));
  /** Noise with the top cut off, then with the bottom cut off too. */
  const hush = (top: number, bottom = 0): number => {
    low += (random() * 2 - 1 - low) * top;
    lower += (low - lower) * bottom;
    return low - lower;
  };
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const u = t / lasts;
    let s = 0;
    switch (kind) {
      case 'whirl': {
        // It sings, lets go, and everything that was on it goes past your ears.
        const after = t - 0.07;
        s = run(240 * 2 ** (1.6 * Math.min(1, t / 0.09) - 2.4 * Math.max(0, after))) * dies(t, 3.6) * 0.45;
        s += Math.sin(TAU * (88 - 34 * Math.min(1, t / 0.3)) * t) * dies(after, 6) * 0.75;
        const past = 0.5 + 0.5 * Math.cos(TAU * (7.5 * t - 4 * t * t));
        s += hush(0.24, 0.03) * past * dies(after, 3.4, 0.05) * 1.1;
        for (let k = 0; k < 4; k++)
          s += Math.sin(TAU * [784, 880, 988, 1175][k]! * t) * dies(t - 0.1 - 0.07 * k, 9) * 0.11;
        break;
      }
      case 'boing':
        // A spring lets go, and wobbles.
        s = run(170 + 330 * u + 38 * Math.sin(TAU * 19 * t) * (1 - u)) * dies(t, 7, 0.006) * 0.6;
        s += run2(340 + 660 * u) * dies(t, 13, 0.006) * 0.16;
        break;
      case 'knock':
        // Hollow wood on the floor.
        s = run(128 - 40 * Math.min(1, t * 9)) * dies(t, 13, 0.002) * 0.85;
        s += run2(392) * dies(t, 34, 0.001) * 0.4 + hush(0.5, 0.1) * dies(t, 60, 0.001) * 0.7;
        break;
      case 'split':
        // Crack, and pop: the next one is out.
        s = hush(0.6, 0.12) * (dies(t, 38, 0.001) + 0.7 * dies(t - 0.045, 42, 0.001)) * 1.1;
        s +=
          run(210 * 2 ** (2.2 * Math.min(1, Math.max(0, t - 0.06) / 0.11))) * dies(t - 0.06, 9, 0.006) * 0.5;
        for (let k = 0; k < 3; k++)
          s += Math.sin(TAU * [784, 988, 1175][k]! * t) * dies(t - 0.16 - 0.06 * k, 10) * 0.13;
        break;
      case 'slurp':
        // Up a straw: a wet flutter that climbs.
        s = hush(0.5, 0.08) * (0.5 + 0.5 * Math.sin(TAU * (17 + 22 * u) * t)) * dies(t, 3.6, 0.05) * 0.8;
        s += run(150 * 2 ** (1.5 * u)) * (0.6 + 0.4 * Math.sin(TAU * 19 * t)) * dies(t, 4, 0.04) * 0.5;
        break;
      case 'swallow':
        // Down it goes, and a small sigh of content after it.
        s = run(320 * 2 ** (-2.4 * Math.min(1, t / 0.16))) * dies(t, 11, 0.004) * 0.9;
        s += run2(132 * 2 ** (0.35 * Math.sin(Math.PI * u))) * dies(t - 0.2, 7, 0.05) * 0.42;
        break;
      case 'carve':
        // A wire through wet clay.
        s = hush(0.42, 0.14) * dies(t, 20, 0.008) * 1.2 + run(300 + 260 * u) * dies(t, 26, 0.006) * 0.28;
        break;
      case 'slam': {
        const thud = Math.sin(TAU * (92 - 52 * Math.min(1, t * 5)) * t) * dies(t, 6, 0.003);
        // Wet: the slap comes with it, and then the ground rolls away.
        s = thud * 0.95 + hush(0.5, 0.06) * dies(t, 26, 0.002) * 0.9;
        s += run(46 + 8 * Math.sin(TAU * 11 * t)) * dies(t - 0.08, 3.4, 0.05) * 0.4;
        break;
      }
      case 'sink': {
        // Down the drain: bubbles, each lower and rounder than the last.
        const each = 0.062;
        const [k, since] = [Math.floor(t / each), t % each];
        s = run((620 - 62 * k) * (1 + 6 * since)) * dies(since, 34, 0.004) * 0.6;
        s += run2(210 * 2 ** (-1.8 * u)) * dies(t, 5, 0.03) * 0.35;
        break;
      }
      case 'gush':
        // And up again: plop, and a handful of drops.
        s = run(170 * 2 ** (2.6 * Math.min(1, t / 0.13))) * dies(t, 11) * 0.7;
        s += hush(0.35, 0.06) * dies(t - 0.03, 9, 0.02) * 0.6;
        for (let k = 0; k < 3; k++)
          s += Math.sin(TAU * (1175 + 390 * k + 900 * (t - 0.18)) * t) * dies(t - 0.17 - 0.07 * k, 30) * 0.16;
        break;
      case 'tingle':
        // A glass bell with cold fingers.
        s = Math.sin(TAU * 1568 * t) * 0.4 + Math.sin(TAU * 2349 * t) * 0.3 + Math.sin(TAU * 1661 * t) * 0.2;
        s *= dies(t, 8) * (0.55 + 0.45 * Math.sin(TAU * 34 * t));
        break;
      case 'moonOff':
        // A big stone bowl, struck once.
        s = Math.sin(TAU * 146.8 * t) * dies(t, 3.4) * 0.6 + Math.sin(TAU * 405 * t) * dies(t, 5) * 0.3;
        s += Math.sin(TAU * 792 * t) * dies(t, 8) * 0.18 + hush(0.6, 0.2) * dies(t, 60, 0.001) * 0.6;
        break;
      case 'tine': {
        // A steel tooth of the comb, plucked by a pin.
        const f = note(step + 6);
        s = Math.sin(TAU * f * t) * dies(t, 4.5, 0.002) * 0.6;
        s += Math.sin(TAU * f * 6.27 * t) * dies(t, 22, 0.001) * 0.16;
        s +=
          Math.sin(TAU * f * 2 * t + 0.4) * dies(t, 9, 0.002) * 0.14 +
          hush(0.6, 0.3) * dies(t, 190, 0.001) * 0.4;
        break;
      }
      case 'chord':
        // All of them, one after the other so quickly that they are one.
        for (let k = 0; k < 6; k++) {
          const f = note([5, 7, 9, 10, 12, 15][k]!);
          const since = t - k * 0.026;
          s += Math.sin(TAU * f * since) * dies(since, 2.8, 0.003) * 0.24;
          s += Math.sin(TAU * f * 6.27 * since) * dies(since, 16, 0.001) * 0.05;
        }
        s += Math.sin(TAU * 98 * t) * dies(t, 5, 0.01) * 0.4 + hush(0.5, 0.2) * dies(t, 7, 0.06) * 0.22;
        break;
      case 'drum':
        // Tin, not skin.
        s = run(190 - 60 * Math.min(1, t * 14)) * dies(t, 19, 0.002) * 0.7;
        s += (Math.sin(TAU * 1130 * t) + Math.sin(TAU * 1710 * t)) * dies(t, 40, 0.001) * 0.13;
        s += hush(0.7, 0.2) * dies(t, 34, 0.001) * 0.5;
        break;
      case 'noteDown':
        s =
          Math.sin(TAU * 293.7 * t) * dies(t, 6, 0.002) * 0.5 +
          Math.sin(TAU * 1840 * t) * dies(t, 24, 0.001) * 0.12;
        s += Math.sin(TAU * (120 - 40 * u) * t) * dies(t, 14, 0.003) * 0.6;
        break;
      case 'humFalls': {
        // The hum goes out of it, slower and lower, and it comes to lie on its side.
        const f = 220 * 2 ** (-2.2 * u);
        s =
          (run(f) + 0.5 * run2(f * 1.5)) *
          (0.6 + 0.4 * Math.sin(TAU * (9 * t - 1.7 * t * t))) *
          dies(t, 1.1, 0.02) *
          0.5;
        s +=
          Math.sin(TAU * 74 * (t - 1.5)) * dies(t - 1.5, 9) * 0.8 + hush(0.4, 0.1) * dies(t - 1.5, 26) * 0.5;
        break;
      }
      case 'humTurns': {
        // And comes back, a step higher every time.
        const f = note(step + 1);
        const swell = Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.7;
        s = (run(f) * 0.42 + run2(f * 1.5) * 0.22 + Math.sin(TAU * f * 2 * t) * 0.14) * swell;
        s *= 0.8 + 0.2 * Math.sin(TAU * (6 + step) * t);
        s += Math.sin(TAU * f * 4 * t) * dies(t, 7) * 0.16;
        break;
      }
    }
    const end = Math.min(1, (lasts - t) / 0.02);
    out[i] = Math.tanh(s * end * (0.75 + 0.35 * size));
  }
  return out;
}
