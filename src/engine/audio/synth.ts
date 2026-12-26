// Pure offline porcelain & Star Castle synthesis. Deterministic, zero clicks, zero clipping, testable in Node.
import type { LandVoice } from './land-voices.ts';
import { LAND_EVENTS, LAND_LASTS, LAND_VOICES, landSound } from './land-voices.ts';
import { TAU, clamp, seededRandom } from '../../math/index.ts';
import type { BossAct, GameEvent } from '../model/index.ts';

/** A warm pentatonic ladder: 12 steps so a run of hits climbs in tune toward a jackpot. */
export const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 28] as const;

export type VoiceKind =
  | LandVoice
  | 'ding'
  | 'glazeTap'
  | 'glazeCrack'
  | 'glazeBurst'
  | 'grooveIn'
  | 'dash'
  | 'slingshot'
  | 'stalk'
  | 'shoot'
  | 'ricochet'
  | 'catch'
  | 'throw'
  | 'hurt'
  | 'lock'
  | 'warnShot'
  | 'warnFan'
  | 'warnMotes'
  | 'warnComet'
  | 'warnBlast'
  | 'drink'
  | 'blast'
  | 'shedCollapse'
  | 'counter'
  | 'wound'
  | 'freed'
  | 'courierFlee'
  | 'courierBurst'
  | 'launchFlight'
  | 'cupLand'
  | 'brookLoop'
  | 'poppyPull'
  | 'honeyGuard'
  | 'fernCall'
  | 'ram'
  | 'hollowWon'
  | 'springUp'
  | 'charged'
  | 'gasp'
  | 'notice'
  | 'popUp'
  | 'gulp'
  | 'block'
  | 'whiff'
  | 'payout'
  | 'jackpot'
  | 'spill'
  | 'toss'
  | 'plop'
  | 'puffIn'
  | 'sneeze'
  | 'silk'
  | 'silkSnap'
  | 'unpick';

export const ALL_VOICES: readonly VoiceKind[] = [
  ...LAND_VOICES,
  'ding',
  'glazeTap',
  'glazeCrack',
  'glazeBurst',
  'grooveIn',
  'dash',
  'slingshot',
  'stalk',
  'shoot',
  'ricochet',
  'catch',
  'throw',
  'hurt',
  'lock',
  'warnShot',
  'warnFan',
  'warnMotes',
  'warnComet',
  'warnBlast',
  'drink',
  'blast',
  'shedCollapse',
  'counter',
  'wound',
  'freed',
  'courierFlee',
  'courierBurst',
  'launchFlight',
  'cupLand',
  'brookLoop',
  'poppyPull',
  'honeyGuard',
  'fernCall',
  'ram',
  'hollowWon',
  'springUp',
  'charged',
  'gasp',
  'notice',
  'popUp',
  'gulp',
  'block',
  'whiff',
  'payout',
  'jackpot',
  'spill',
  'toss',
  'plop',
  'puffIn',
  'sneeze',
  'silk',
  'silkSnap',
  'unpick',
];

export interface VoiceOptions {
  hz?: number;
  chain?: number;
  size?: number;
  seed?: number;
}

const env = (t: number, dur: number, attack = 0.005): number => {
  const up = Math.min(1, t / Math.max(0.001, attack));
  const down = Math.exp((-4.8 * Math.max(0, t - attack)) / Math.max(0.01, dur - attack));
  const tail = t > dur - 0.01 ? Math.max(0, (dur - t) / 0.01) : 1;
  return up * down * tail;
};

/** Renders a single procedural voice into a Float32Array bounded cleanly within [-0.95, 0.95]. */
export function renderVoice(kind: VoiceKind, rate = 22050, opts: VoiceOptions = {}): Float32Array {
  const rng = seededRandom(opts.seed ?? 7);
  const size = clamp(opts.size ?? 0.6, 0.15, 1);
  const chain = opts.chain ?? 1;
  const step = LADDER[Math.min(LADDER.length - 1, Math.max(0, chain - 1))]!;
  const baseHz = opts.hz ?? 392 * 2 ** (step / 12);
  if (kind in LAND_LASTS) return landSound(kind as LandVoice, rate, rng, size, chain);

  const dur = durationOf(kind as Exclude<VoiceKind, LandVoice>);
  const len = Math.max(16, Math.ceil(rate * dur));
  const out = new Float32Array(len);

  let phase1 = 0;
  let phase2 = 0;
  let phase3 = 0;
  let lp = 0;

  for (let i = 0; i < len; i++) {
    const t = i / rate;
    const u = t / dur;
    const noise = rng() * 2 - 1;
    let s = 0;

    if (kind === 'ding' || kind === 'catch') {
      const f = kind === 'catch' ? baseHz * 1.25 : baseHz;
      const e = env(t, dur, 0.004);
      s =
        (Math.sin(TAU * f * t) +
          0.35 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 8) +
          0.14 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 14)) *
        e;
      // Top of a run (or brave late catch) adds a warm octave shimmer.
      if (chain >= 8 || (kind === 'catch' && size >= 0.95))
        s += 0.35 * Math.sin(TAU * f * 2 * t) * env(t, dur, 0.015);
    } else if (kind === 'silk' || kind === 'silkSnap') {
      // A thick string, plucked a quarter of the way along: it starts a little sharp, and its high voices die first.
      const f = (kind === 'silk' ? baseHz * 0.5 : baseHz * 0.36) * (1 + 0.03 * Math.exp(-t * 22));
      phase1 += (TAU * f) / rate;
      for (let k = 1; k <= 8; k++)
        s += (Math.sin(k * 0.8) / k) * Math.sin(phase1 * k) * Math.exp(-t * (2.2 + 1.5 * k));
      s *= 0.95 * Math.min(1, t / 0.002) * Math.min(1, (dur - t) / 0.05);
      if (kind === 'silkSnap') {
        // The crack of a whip, and both ends flying home.
        lp += (noise - lp) * 0.6;
        s = s * 0.55 + lp * 0.8 * env(t, 0.09, 0.001);
        phase2 += (TAU * (420 + 1500 * Math.exp(-t * 16))) / rate;
        s += 0.3 * Math.sin(phase2) * env(t, 0.24, 0.002);
      }
    } else if (kind === 'unpick') {
      // A few stitches slipping off, one after the other.
      for (let k = 0; k < 4; k++) {
        const dt = t - k * 0.034;
        if (dt > 0) s += Math.sin(TAU * baseHz * (1 + 0.06 * k) * dt) * env(dt, 0.07, 0.002) * 0.4;
      }
      lp += (noise - lp) * 0.2;
      s += lp * 0.35 * env(t, dur, 0.01);
    } else if (kind === 'glazeTap' || kind === 'glazeCrack') {
      const f = kind === 'glazeTap' ? baseHz * 1.15 : baseHz * 0.92;
      s = (Math.sin(TAU * f * t) + 0.45 * Math.sin(TAU * f * 3.12 * t)) * env(t, dur, 0.002);
      if (kind === 'glazeCrack') {
        lp += (noise - lp) * 0.35;
        s += lp * 0.45 * env(Math.max(0, t - 0.02), dur * 0.6, 0.002);
      }
    } else if (kind === 'glazeBurst') {
      lp += (noise - lp) * 0.45;
      s =
        Math.sin(TAU * baseHz * t) * env(t, dur * 0.65, 0.003) * 0.55 + lp * env(t, dur * 0.45, 0.002) * 0.6;
      // Tinkling ceramic shards landing after the burst.
      for (let k = 0; k < 3; k++) {
        const dt = t - (0.06 + k * 0.055);
        if (dt > 0) s += Math.sin(TAU * (1500 + k * 420) * dt) * env(dt, 0.14, 0.002) * 0.22;
      }
    } else if (kind === 'grooveIn') {
      // Soft glazed-ceramic click & seat into the trough.
      const f = 520 + 240 * size;
      s = (Math.sin(TAU * f * t) * 0.6 + Math.sin(TAU * f * 2.4 * t) * 0.25) * env(t, dur, 0.002);
    } else if (kind === 'dash' || kind === 'slingshot') {
      const f = (kind === 'slingshot' ? 110 : 160) * 2 ** (u * (kind === 'slingshot' ? 2.2 : 1.5));
      phase1 += (TAU * f) / rate;
      const sub = kind === 'slingshot' ? Math.sin(TAU * 68 * t) * env(t, 0.16, 0.004) * 0.65 : 0;
      s = Math.sin(phase1) * env(t, dur, 0.005) * 0.55 + sub;
    } else if (kind === 'stalk') {
      const f = 220 * (1 + 0.65 * Math.sin(TAU * 7.5 * t) * Math.exp(-t * 5));
      phase1 += (TAU * f) / rate;
      s = Math.sin(phase1) * env(t, dur, 0.004) * (0.5 + 0.4 * size);
    } else if (kind === 'shoot') {
      const f = 920 * 2 ** (-u * 1.15);
      phase1 += (TAU * f) / rate;
      s = Math.sin(phase1) * env(t, dur, 0.002) * 0.45;
    } else if (kind === 'ricochet') {
      const f = 1480 * 2 ** (u * 0.35);
      phase1 += (TAU * f) / rate;
      s = Math.sin(phase1) * env(t, dur, 0.001) * 0.38;
    } else if (kind === 'throw') {
      const f = 210 * 2 ** (u * 1.9);
      phase1 += (TAU * f) / rate;
      s = (Math.sin(phase1) + 0.35 * Math.sin(phase1 * 2)) * env(t, dur, 0.004) * 0.6;
    } else if (kind === 'hurt') {
      const f = 190 * 2 ** (-u * 1.8);
      phase1 += (TAU * f) / rate;
      lp += (noise - lp) * 0.18;
      s = (Math.sin(phase1) * 0.65 + lp * 0.45) * env(t, dur, 0.004);
    } else if (kind === 'lock') {
      // Short, certain dry rack at the moment any attack locks.
      lp += (noise - lp) * 0.6;
      s = (Math.sin(TAU * 1320 * t) * 0.55 + lp * 0.45) * env(t, dur, 0.001);
    } else if (kind === 'warnShot') {
      const f = 240 * 2 ** (u * 1.3);
      phase1 += (TAU * f) / rate;
      s = Math.sin(phase1) * env(t, dur, 0.02) * 0.5;
    } else if (kind === 'warnFan') {
      const f = 220 * 2 ** (u * 1.1);
      phase1 += (TAU * f) / rate;
      phase2 += (TAU * f * 1.25) / rate;
      s = (Math.sin(phase1) + 0.5 * Math.sin(phase2)) * env(t, dur, 0.02) * 0.42;
    } else if (kind === 'warnMotes') {
      const f = 520 + 180 * Math.sin(TAU * 14 * t);
      phase1 += (TAU * f) / rate;
      s = Math.sin(phase1) * env(t, dur, 0.015) * 0.45;
    } else if (kind === 'warnComet') {
      const f = 92 * 2 ** (u * 1.7) + 18 * Math.sin(TAU * 8 * t);
      phase1 += (TAU * f) / rate;
      s = (Math.sin(phase1) + 0.35 * Math.sin(phase1 * 1.5)) * env(t, dur, 0.03) * 0.55;
    } else if (kind === 'warnBlast') {
      // Rising charge hum over the first 86%, then a hushed breath of silence right before the blast hits.
      if (u < 0.86) {
        const p = u / 0.86;
        const f = 68 * 2 ** (p * 2.4);
        phase1 += (TAU * f) / rate;
        phase2 += (TAU * f * 1.5) / rate;
        phase3 += (TAU * 48) / rate;
        const rise = Math.min(1, p * 4) * (0.35 + 0.65 * p * p);
        const hush = p > 0.92 ? Math.max(0, (1 - p) / 0.08) : 1;
        s = (Math.sin(phase1) * 0.5 + Math.sin(phase2) * 0.25 + Math.sin(phase3) * 0.45) * rise * hush;
      } else {
        s = 0;
      }
    } else if (kind === 'drink') {
      // Great inhale drawing everything in, then a hushed beat of stillness at the end.
      const inhale = u < 0.84 ? Math.sin((u / 0.84) * Math.PI) : 0;
      const f = 55 * 2 ** (Math.min(1, u / 0.84) * 3.1);
      phase1 += (TAU * f) / rate;
      lp += (noise - lp) * (0.04 + 0.28 * Math.min(1, u / 0.84));
      s = (Math.sin(phase1) * 0.45 + lp * 0.65) * inhale;
    } else if (kind === 'blast') {
      lp += (noise - lp) * (0.35 - 0.2 * u);
      const sub = Math.sin(TAU * (62 - 22 * u) * t);
      s = (lp * 0.65 + sub * 0.55) * env(t, dur, 0.008);
    } else if (kind === 'shedCollapse') {
      // One glorious cascading ceramic collapse, climbing across A4's 3-beat ring shedding.
      lp += (noise - lp) * 0.3;
      const lift = 1 + (clamp(chain, 1, 3) - 1) * 0.22;
      let cascade = lp * env(t, dur * 0.8, 0.01) * 0.45;
      for (let k = 0; k < 6; k++) {
        const dt = t - k * 0.075;
        if (dt > 0) cascade += Math.sin(TAU * (780 + k * 190) * lift * dt) * env(dt, 0.22, 0.003) * 0.22;
      }
      s = cascade;
    } else if (kind === 'courierFlee') {
      // Playful leaf-bell trill when A5's orchard courier bolts down the spring route.
      const trill = [659.25, 783.99, 987.77, 1174.66] as const;
      lp += (noise - lp) * 0.25;
      let notes = lp * env(t, dur * 0.55, 0.008) * 0.14;
      for (let k = 0; k < trill.length; k++) {
        const dt = t - k * 0.068;
        if (dt > 0) {
          const f = trill[k]!;
          notes +=
            (Math.sin(TAU * f * dt) + 0.28 * Math.sin(TAU * f * 2.5 * dt)) * env(dt, 0.13, 0.003) * 0.34;
        }
      }
      s = notes;
    } else if (kind === 'courierBurst') {
      // Lush orchard colour-cache chime when the courier pops into its 1.45x splash.
      const chime = [392, 493.88, 587.33, 739.99, 880, 1174.66] as const;
      let bloom = 0;
      for (let k = 0; k < chime.length; k++) {
        const dt = t - k * 0.055;
        if (dt > 0) {
          const f = chime[k]!;
          bloom +=
            (Math.sin(TAU * f * dt) + 0.35 * Math.sin(TAU * f * 1.005 * dt)) * env(dt, 0.45, 0.005) * 0.24;
        }
      }
      s = bloom;
    } else if (kind === 'launchFlight') {
      // 2.6 s flight: sleepy grunt (0-0.11s) -> crisp wrist flick (0.135s) -> long wind rush across the land.
      let v = 0;
      if (t < 0.14) {
        const gEnv = Math.sin(Math.PI * clamp(t / 0.12, 0, 1));
        const gruntF = 94 - 22 * (t / 0.14);
        v += (Math.sin(TAU * gruntF * t) * 0.42 + Math.sin(TAU * gruntF * 2.02 * t) * 0.18) * gEnv;
      }
      const fdt = t - 0.115;
      if (fdt >= 0 && fdt < 0.14) {
        const snapF = 420 + 680 * Math.exp(-fdt * 38);
        v += (Math.sin(TAU * snapF * fdt) * 0.55 + noise * 0.28) * env(fdt, 0.11, 0.002);
      }
      const wdt = t - 0.16;
      if (wdt > 0) {
        const wu = clamp(wdt / (dur - 0.18), 0, 1);
        const arc = Math.sin(Math.PI * wu) ** 0.72;
        lp += (noise - lp) * (0.06 + 0.22 * arc);
        phase1 += (TAU * (210 + 190 * arc)) / rate;
        phase2 += (TAU * (420 + 360 * arc)) / rate;
        const tail = t > dur - 0.08 ? Math.max(0, (dur - t) / 0.08) : 1;
        v += (lp * 0.52 + Math.sin(phase1) * 0.14 + Math.sin(phase2) * 0.06) * arc * tail;
      }
      s = v;
    } else if (kind === 'cupLand') {
      // A porcelain cup set down on a table: solid wooden thump + crisp ceramic ring + soft settle.
      const thump = Math.sin(TAU * (138 - 58 * Math.min(1, t * 14)) * t) * env(t, 0.11, 0.002) * 0.52;
      const ring =
        (Math.sin(TAU * 1180 * t) * 0.36 +
          Math.sin(TAU * 2460 * t) * 0.22 * Math.exp(-t * 9) +
          Math.sin(TAU * 3890 * t) * 0.1 * Math.exp(-t * 16)) *
        env(t, dur, 0.002);
      const sdt = t - 0.072;
      const settle =
        sdt > 0
          ? (Math.sin(TAU * 1340 * sdt) * 0.22 + Math.sin(TAU * 2690 * sdt) * 0.1) * env(sdt, 0.22, 0.002)
          : 0;
      s = thump + ring + settle;
    } else if (kind === 'brookLoop') {
      // Soft babbling porcelain brook: layered water shimmer with gentle droplet bubbles, seamless fade edges.
      lp += (noise - lp) * (0.12 + 0.06 * Math.sin(TAU * 1.5 * t));
      const hp = noise - lp;
      const babble = 0.55 + 0.25 * Math.sin(TAU * 2.5 * t) + 0.2 * Math.sin(TAU * 4.0 * t + 1.1);
      const drop =
        Math.sin(TAU * (920 + 260 * Math.sin(TAU * 3.0 * t)) * t) *
        Math.max(0, Math.sin(TAU * 5.5 * t)) ** 6 *
        0.12;
      const edge = Math.min(1, t / 0.05) * Math.min(1, (dur - t) / 0.05);
      s = (lp * 0.42 * babble + hp * 0.09 + drop) * edge;
    } else if (kind === 'poppyPull') {
      // Resonant vase-like inhale hum for A4's Poppy Cup puller (-110).
      const f = 310 + 250 * u * u;
      phase1 += (TAU * f) / rate;
      phase2 += (TAU * f * 1.5) / rate;
      lp += (noise - lp) * (0.08 + 0.18 * u);
      const shape = Math.sin(Math.PI * u) ** 0.7;
      s = (Math.sin(phase1) * 0.4 + Math.sin(phase2) * 0.18 + lp * 0.32) * shape;
    } else if (kind === 'honeyGuard') {
      // Heavy hexagonal ceramic clank & golden bell for A4's Honeycomb guard (-116).
      const clank =
        (Math.sin(TAU * 262 * t) * 0.42 +
          Math.sin(TAU * 524 * t) * 0.3 +
          Math.sin(TAU * 786 * t) * 0.2 * Math.exp(-t * 8)) *
        env(t, dur, 0.003);
      lp += (noise - lp) * 0.4;
      s = clank + lp * env(t, 0.06, 0.001) * 0.26;
    } else if (kind === 'fernCall') {
      // Mirrored two-tone reed whistle for A4's Fern Lake caller/skater pair (-123/-125).
      const a = Math.sin(TAU * 740 * t) * env(t, 0.19, 0.006) * 0.42;
      const dt2 = t - 0.14;
      const b = dt2 > 0 ? Math.sin(TAU * 987.77 * dt2) * env(dt2, 0.24, 0.006) * 0.42 : 0;
      s = a + b;
    } else if (kind === 'ram') {
      // The heaviest hit you can deal: a crack, a kettledrum that falls through the floor, a struck bowl, then shards.
      lp += (noise - lp) * (0.7 * Math.exp(-t * 22) + 0.08);
      phase1 += (TAU * (44 + 130 * Math.exp(-t * 17))) / rate;
      const drum = Math.sin(phase1) * env(t, 0.75, 0.002) * 0.95;
      const crack = lp * env(t, 0.16, 0.001) * 0.9;
      const bowl =
        (Math.sin(TAU * 233 * t) * 0.3 +
          Math.sin(TAU * 641 * t) * 0.2 * Math.exp(-t * 4) +
          Math.sin(TAU * 1190 * t) * 0.12 * Math.exp(-t * 9)) *
        env(t, dur, 0.003);
      let shards = 0;
      for (let k = 0; k < 7; k++) {
        const dt = t - (0.13 + k * 0.062 + 0.011 * ((k * 5) % 3));
        if (dt > 0) shards += Math.sin(TAU * (1320 + ((k * 7) % 5) * 330) * dt) * env(dt, 0.15, 0.002) * 0.13;
      }
      s = drum + crack + bowl + shards;
    } else if (kind === 'hollowWon') {
      // A little fanfare on glass: three steps up, the top note struck twice, and the chord left ringing.
      const notes = [
        [392, 0],
        [493.88, 0.1],
        [587.33, 0.2],
        [783.99, 0.32],
        [783.99, 0.46],
        [987.77, 0.6],
        [1174.66, 0.6],
        [392, 0.6],
      ] as const;
      let tune = 0;
      for (const [f, at] of notes) {
        const dt = t - at;
        if (dt < 0) continue;
        const ring = env(dt, at < 0.5 ? 0.42 : dur - at, 0.004);
        tune +=
          (Math.sin(TAU * f * dt) + 0.3 * Math.sin(TAU * f * 2.76 * dt) * Math.exp(-dt * 9)) * ring * 0.27;
      }
      s = tune;
    } else if (kind === 'springUp') {
      // Boing: a coil let go, wobbling as it dies away, and the wind of the flight over it.
      const wobble = Math.sin(TAU * (11 - 4 * u) * t) * Math.exp(-t * 3.6);
      phase1 += (TAU * (118 + 150 * Math.min(1, t * 7) + 96 * wobble)) / rate;
      const coil = (Math.sin(phase1) * 0.6 + Math.sin(phase1 * 2.01) * 0.22) * env(t, 0.95, 0.003);
      const arc = Math.sin(Math.PI * clamp((t - 0.05) / (dur - 0.05), 0, 1)) ** 0.8;
      lp += (noise - lp) * (0.05 + 0.2 * arc);
      phase2 += (TAU * (240 + 260 * arc)) / rate;
      s = coil + (lp * 0.5 + Math.sin(phase2) * 0.09) * arc;
    } else if (kind === 'charged') {
      // Wound up: a quick climb into one clear, ready note.
      phase1 += (TAU * (520 + 527 * Math.min(1, t / 0.09))) / rate;
      const ready = Math.max(0, t - 0.08);
      s =
        Math.sin(phase1) * env(t, 0.2, 0.006) * 0.4 +
        (Math.sin(TAU * 1046.5 * ready) * 0.5 + Math.sin(TAU * 1568 * ready) * 0.25) *
          (ready > 0 ? env(ready, dur - 0.08, 0.004) : 0);
    } else if (kind === 'gasp') {
      // Out of breath: a big soft mouth falls open. Air rushes in, and a rising note asks you in.
      const draw = Math.sin(Math.PI * Math.min(1, u * 1.25)) ** 1.4;
      lp += (noise - lp) * (0.06 + 0.3 * u);
      phase1 += (TAU * (150 + 210 * u * u)) / rate;
      phase2 += (TAU * (392 + 392 * Math.min(1, t / 0.12))) / rate;
      s = lp * draw * 0.95 + Math.sin(phase1) * draw * 0.4 + Math.sin(phase2) * env(t, 0.42, 0.01) * 0.3;
    } else if (kind === 'notice') {
      // Several small voices, one after another: oh! oh!
      for (let k = 0; k < 3; k++) {
        const dt = t - k * 0.075;
        if (dt < 0) continue;
        const hz = [587, 494, 740][k]!;
        const bend = TAU * (hz * dt + hz * 1.4 * dt * dt);
        s += (Math.sin(bend) + 0.35 * Math.sin(bend * 2)) * env(dt, 0.15, 0.012) * 0.42;
      }
    } else if (kind === 'popUp') {
      phase1 += (TAU * (170 + 620 * Math.min(1, t / 0.07))) / rate;
      lp += (noise - lp) * 0.3;
      s = Math.sin(phase1) * env(t, 0.17, 0.004) * 0.85 + lp * env(t, 0.05, 0.001) * 0.7;
    } else if (kind === 'gulp') {
      // Down it goes, and then the belly strains.
      const swallow = Math.min(1, t / 0.13);
      phase1 += (TAU * (420 - 290 * swallow + 260 * Math.max(0, t - 0.16))) / rate;
      const strain = t > 0.16 ? 0.5 + 0.5 * Math.sin(TAU * 21 * t) : 1;
      s = Math.sin(phase1) * strain * (t < 0.16 ? 1 : 0.6) * env(t, dur, 0.006) * 0.95;
    } else if (kind === 'block') {
      // A dull, thick plate: no ring to it, so that you hear it did nothing.
      s =
        (Math.sin(TAU * 311 * t) * 0.6 + Math.sin(TAU * 503 * t) * 0.35) * env(t, 0.11, 0.001) +
        noise * env(t, 0.012, 0.0005) * 0.5;
    } else if (kind === 'toss') {
      // A stem let go: up in a bound, with a wobble, and petals fluttering after it.
      const bound = 1 - Math.exp(-t * 11);
      const wobble = 1 + 0.07 * Math.sin(TAU * 13 * t) * Math.exp(-t * 5);
      phase1 += (TAU * (190 + 430 * bound * (0.6 + 0.5 * size)) * wobble) / rate;
      const flutter = (0.5 + 0.5 * Math.sin(TAU * 27 * t)) * Math.exp(-Math.max(0, t - 0.06) * 9);
      lp += (noise - lp) * 0.3;
      s = (Math.sin(phase1) + 0.28 * Math.sin(phase1 * 2)) * env(t, dur, 0.004) * 0.72 + lp * flutter * 0.34;
    } else if (kind === 'plop') {
      // Down on something soft: a round low thump and a little glass in it.
      phase1 += (TAU * (92 + 150 * Math.exp(-t * 26))) / rate;
      lp += (noise - lp) * 0.22;
      s =
        Math.sin(phase1) * env(t, dur, 0.003) * (0.6 + 0.3 * size) +
        lp * Math.exp(-t * 20) * 0.5 +
        Math.sin(TAU * baseHz * 2 * t) * Math.exp(-t * 13) * 0.16;
    } else if (kind === 'puffIn') {
      // Ah, ah: two breaths in, each higher than the last.
      const breath = t < 0.34 ? t / 0.34 : (t - 0.34) / (dur - 0.34);
      const second = t < 0.34 ? 0 : 1;
      const swell = Math.sin(Math.PI * Math.min(1, breath)) ** 0.7;
      phase1 += (TAU * (300 + 130 * second + 170 * breath)) / rate;
      lp += (noise - lp) * (0.2 + 0.3 * breath);
      s =
        (Math.sin(phase1) * 0.34 + lp * 0.52) * swell * (0.7 + 0.3 * second) * clamp((dur - t) / 0.03, 0, 1);
    } else if (kind === 'sneeze') {
      // Tchoo: a sharp breath through the teeth, then a round hoot that falls.
      const sharp = Math.exp(-t * 24);
      phase1 += (TAU * (240 + 420 * Math.exp(-t * 9))) / rate;
      lp += (noise - lp) * (0.75 * sharp + 0.12);
      const hoot = t > 0.035 ? env(t - 0.035, dur - 0.035, 0.012) : 0;
      s =
        lp * (0.75 * sharp + 0.5 * Math.exp(-t * 6)) +
        (Math.sin(phase1) + 0.3 * Math.sin(2 * phase1)) * hoot * 0.55;
      s *= clamp((dur - t) / 0.03, 0, 1) * (0.7 + 0.25 * size);
    } else if (kind === 'whiff') {
      const pass = Math.sin(Math.PI * u) ** 2;
      lp += (noise - lp) * (0.12 + 0.45 * pass);
      phase1 += (TAU * (980 - 420 * u)) / rate;
      s = lp * pass * 1.1 + Math.sin(phase1) * pass * 0.16;
    } else if (kind === 'payout' || kind === 'jackpot') {
      // Coins on glass. A jackpot is a whole bell struck fast, over a rising run.
      const isBig = kind === 'jackpot';
      const strikes = isBig ? 13 : 3;
      for (let k = 0; k < strikes; k++) {
        const dt = t - k * (isBig ? 0.066 : 0.07);
        if (dt < 0) break;
        const hz = isBig ? (k % 2 ? 1568 : 1174.66) : [1174.66, 1568, 1975.5][k]!;
        const ring = env(dt, isBig ? 0.24 : 0.3, 0.002);
        s += (Math.sin(TAU * hz * dt) + 0.4 * Math.sin(TAU * hz * 2.71 * dt)) * ring * (isBig ? 0.24 : 0.36);
      }
      if (isBig) {
        const run = Math.min(9, Math.floor(t / 0.09));
        const dt = t - run * 0.09;
        s +=
          Math.sin(TAU * 392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 24][run]! / 12) * dt) *
          env(dt, 0.34, 0.004) *
          0.34;
      }
    } else if (kind === 'spill') {
      // The pot tips over: coins tumble down and away.
      for (let k = 0; k < 8; k++) {
        const dt = t - (k * 0.055 + 0.012 * ((k * 3) % 4));
        if (dt < 0) continue;
        const hz = 1175 * 2 ** (-[0, 3, 5, 8, 10, 12, 15, 17][k]! / 12);
        s += (Math.sin(TAU * hz * dt) + 0.3 * Math.sin(TAU * hz * 2.4 * dt)) * env(dt, 0.13, 0.002) * 0.4;
      }
    } else if (kind === 'freed') {
      // The whole land's chord opening up: G major-9th porcelain bloom with detuned warmth and glass droplets.
      const notes = [196, 293.66, 392, 493.88, 587.33, 880, 1568] as const;
      let chord = 0;
      for (let k = 0; k < notes.length; k++) {
        const start = k * 0.14;
        if (t < start) continue;
        const dt = t - start;
        const f = notes[k]!;
        const w = k < 2 ? 0.32 : k < 5 ? 0.22 : 0.12;
        const bloom = Math.min(1, dt / 0.18) * Math.exp(-dt * (0.85 + k * 0.15));
        chord += (Math.sin(TAU * f * dt) + 0.5 * Math.sin(TAU * f * 1.004 * dt)) * w * bloom;
      }
      const tail = t > dur - 0.12 ? Math.max(0, (dur - t) / 0.12) : 1;
      s = chord * tail;
    } else if (kind === 'counter' || kind === 'wound') {
      const root = kind === 'counter' ? 523.25 : 293.66;
      phase1 += (TAU * root) / rate;
      phase2 += (TAU * root * 1.5) / rate;
      phase3 += (TAU * root * 2) / rate;
      const chord = Math.sin(phase1) + 0.6 * Math.sin(phase2) + 0.45 * Math.sin(phase3);
      s = chord * 0.38 * env(t, dur, 0.01);
    }

    out[i] = Math.tanh(s * 0.95);
  }
  return out;
}

export function durationOf(kind: Exclude<VoiceKind, LandVoice>): number {
  switch (kind) {
    case 'shoot':
    case 'ricochet':
      return 0.06;
    case 'lock':
      return 0.09;
    case 'grooveIn':
      return 0.11;
    case 'glazeTap':
    case 'dash':
      return 0.18;
    case 'glazeCrack':
    case 'throw':
      return 0.24;
    case 'slingshot':
    case 'stalk':
    case 'ding':
    case 'catch':
      return 0.34;
    case 'courierFlee':
    case 'toss':
    case 'plop':
      return 0.38;
    case 'sneeze':
      return 0.5;
    case 'puffIn':
      return 0.85;
    case 'fernCall':
      return 0.4;
    case 'unpick':
      return 0.2;
    case 'silk':
      return 0.95;
    case 'silkSnap':
      return 0.6;
    case 'charged':
      return 0.45;
    case 'gasp':
      return 0.8;
    case 'notice':
      return 0.34;
    case 'popUp':
      return 0.2;
    case 'gulp':
      return 0.62;
    case 'block':
      return 0.14;
    case 'whiff':
      return 0.24;
    case 'payout':
      return 0.46;
    case 'jackpot':
      return 1.25;
    case 'spill':
      return 0.62;
    case 'ram':
      return 1;
    case 'hollowWon':
      return 1.6;
    case 'springUp':
      return 1.7;
    case 'glazeBurst':
    case 'hurt':
      return 0.42;
    case 'honeyGuard':
      return 0.44;
    case 'poppyPull':
      return 0.52;
    case 'warnShot':
    case 'warnMotes':
      return 0.55;
    case 'cupLand':
      return 0.62;
    case 'warnFan':
    case 'blast':
    case 'shedCollapse':
    case 'counter':
      return 0.68;
    case 'courierBurst':
      return 0.82;
    case 'warnComet':
    case 'wound':
      return 0.92;
    case 'warnBlast':
      return 1.32;
    case 'drink':
      return 1.65;
    case 'brookLoop':
      return 2.0;
    case 'freed':
      return 2.6;
    case 'launchFlight':
      return 2.62;
  }
}

export function warnVoiceFor(act?: BossAct): VoiceKind {
  if (act === 'fan') return 'warnFan';
  if (act === 'motes') return 'warnMotes';
  if (act === 'comet') return 'warnComet';
  if (act === 'blast') return 'warnBlast';
  return 'warnShot';
}

/** Maps a simulation event to its voice kind, or undefined if silent. */
export function voiceForEvent(event: GameEvent): VoiceKind | undefined {
  switch (event.type) {
    case 'arc-hit':
    case 'foe-hit':
    case 'comet-hit':
      return 'glazeTap';
    case 'arc-crack':
    case 'blade-gone':
      return 'glazeCrack';
    case 'arc-burst':
    case 'foe-burst':
    case 'comet-burst':
      return 'glazeBurst';
    case 'arc-shed':
      return 'shedCollapse';
    case 'boss-hit':
    case 'blade-back':
    case 'milestone':
    case 'comet-through':
    case 'rings-warn':
    case 'drop':
    case 'coin':
      return 'ding';
    case 'catch':
      return 'catch';
    case 'throw':
      return 'throw';
    case 'shoot':
      return 'shoot';
    case 'ricochet':
      return 'ricochet';
    case 'groove-in':
      return 'grooveIn';
    case 'dash':
      return 'dash';
    case 'slingshot':
      return 'slingshot';
    case 'stalk':
      return 'stalk';
    case 'wall':
      return event.size === 1 ? 'cupLand' : undefined;
    case 'bloom':
      return (event.size ?? 0) >= 300 ? 'ding' : undefined;
    case 'hurt':
    case 'topple':
      return 'hurt';
    case 'boss-warn':
      return warnVoiceFor(event.act);
    case 'boss-lock':
      return 'lock';
    case 'spring':
    case 'help':
      return 'springUp';
    case 'hollow':
      return 'hollowWon';
    case 'charged':
      return 'charged';
    case 'boss-open':
      return 'gasp';
    case 'foe-notice':
      return 'notice';
    case 'foe-rise':
      return 'popUp';
    case 'foe-gulp':
      return 'gulp';
    case 'foe-block':
      return 'block';
    case 'near':
    case 'cup':
      return 'whiff';
    case 'toss':
      return 'toss';
    case 'land':
      return 'plop';
    case 'puff':
      return 'puffIn';
    case 'sneeze':
      return 'sneeze';
    case 'thread-hum':
      return 'silk';
    case 'thread-snap':
      return 'silkSnap';
    case 'unravel':
      return 'unpick';
    case 'charm-rise':
    case 'help-rise':
      return 'popUp';
    case 'morsel-free':
      return 'payout';
    case 'charm':
      return 'payout';
    case 'seventh':
      return event.n ? 'charged' : 'block';
    case 'freeze':
      return 'glazeCrack';
    case 'charm-act':
      return voiceForCharm(event.charm);
    case 'payout':
      return 'payout';
    case 'jackpot':
      return 'jackpot';
    case 'spill':
      return 'spill';
    case 'ram':
      return 'ram';
    case 'boss-drink':
      return 'drink';
    case 'boss-blast':
      return 'blast';
    case 'boss-counter':
      return 'counter';
    case 'boss-wound':
    case 'ring-gone':
      return 'wound';
    case 'boss-freed':
    case 'won':
      return 'freed';
    case 'boss-spit':
    case 'ring-warn':
    case 'ring-grow':
    case 'rings-turn':
      return 'throw';
    default:
      return LAND_EVENTS[event.type]?.[0];
  }
}

/** What a charm sounds like when it does its thing: borrowed from what it is most like. */
function voiceForCharm(charm: string | undefined): VoiceKind | undefined {
  switch (charm) {
    case 'drum':
      return 'cupLand';
    case 'domino':
      return 'block';
    case 'hourglass':
      return 'lock';
    case 'ladle':
    case 'yoyo':
      return 'catch';
    case 'cherries':
    case 'pebbles':
      return 'ricochet';
    case 'needle':
    case 'ribbon':
      return 'whiff';
    case 'house':
      return 'ding';
    default:
      return undefined;
  }
}

/** Per-event playback gain so rapid fire (7/s) stays softest while bursts, drink and blast command the mix. */
export function gainForEvent(event: Pick<GameEvent, 'type' | 'size'>): number {
  switch (event.type) {
    case 'thread-hum':
      return 0.62 * (event.size ?? 0.5);
    case 'unravel':
      return 0.3;
    case 'shoot':
      return 0.16;
    case 'ricochet':
      return 0.22;
    case 'groove-in':
    case 'drop':
      return 0.34;
    case 'catch':
      return event.size && event.size >= 0.95 ? 0.54 : 0.44;
    case 'arc-hit':
    case 'arc-crack':
    case 'foe-hit':
    case 'comet-hit':
    case 'boss-hit':
      return 0.46;
    case 'arc-burst':
    case 'foe-burst':
    case 'comet-burst':
    case 'throw':
    case 'slingshot':
    case 'stalk':
    case 'sneeze':
      return 0.68;
    case 'toss':
      return (event.size ?? 0) < 0.6 ? 0.4 : 0.66;
    case 'puff':
      return 0.42;
    case 'ram':
      return 0.95;
    case 'charged':
    case 'foe-block':
    case 'payout':
      return 0.4;
    case 'coin':
    case 'charm-act':
      return 0.24;
    case 'charm':
      return 0.74;
    case 'boss-open':
      return 0.8;
    case 'jackpot':
      return 0.7;
    case 'hollow':
    case 'spring':
    case 'boss-drink':
    case 'boss-blast':
    case 'boss-wound':
    case 'boss-counter':
    case 'boss-freed':
    case 'arc-shed':
    case 'hurt':
      return 0.88;
    default:
      return LAND_EVENTS[event.type]?.[1] ?? 0.52;
  }
}

/** Offline stress mixer: renders a batch of simultaneous events through a soft limiter, always under full scale. */
export function mixEventsOffline(events: readonly GameEvent[], rate = 16000, chain = 4): Float32Array {
  let sawShed = false;
  const rendered: Float32Array[] = [];
  let maxLen = 1;
  for (let i = 0; i < events.length; i++) {
    const event = events[i]!;
    if (event.type === 'arc-shed') {
      if (sawShed) continue;
      sawShed = true;
    }
    const kind = voiceForEvent(event);
    if (!kind) continue;
    const buf = renderVoice(kind, rate, { chain, size: event.size, seed: i + 1 });
    rendered.push(buf);
    if (buf.length > maxLen) maxLen = buf.length;
    if (rendered.length >= 24) break;
  }
  const mix = new Float32Array(maxLen);
  const scale = rendered.length > 1 ? 0.55 / Math.sqrt(rendered.length) : 0.85;
  for (const buf of rendered) {
    for (let i = 0; i < buf.length; i++) mix[i]! += buf[i]! * scale;
  }
  for (let i = 0; i < mix.length; i++) mix[i] = Math.tanh(mix[i]!);
  return mix;
}
