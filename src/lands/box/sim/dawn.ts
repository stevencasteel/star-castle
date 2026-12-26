// Who lives in the Music Box. Each room asks for the music in its own way:
//   The Keys      three rows side by side, thieves between them: play one, and its chord clears the next
//   The Round     three rows on one bend round a drummer. Keep going and they never stop ringing
//   The Crossing  long rows from corner to corner, and somebody at the end of each
import type { Born, Country } from '../../../engine/sim/index.ts';
import { doll, dollLife, FOES, tell } from '../../../engine/sim/index.ts';
import { updateChimes } from './chimes.ts';
import { Hum } from './hum.ts';
import { BOX_LAND, CROSS, KEYS, ROUND } from './land.ts';
import { boxOf } from './state.ts';
import { KINDS } from './thieves.ts';

const LIFE = FOES.rivalLife + 10;
const at = ({ x, y }: { x: number; y: number }, angle: number, r: number): { x: number; y: number } => ({
  x: x + Math.cos(angle) * r,
  y: y + Math.sin(angle) * r,
});

const FIRST: readonly Born[] = [
  // Two at the end of the first row, just where its chord comes out.
  { id: -600, kind: 'rival', x: 270, y: 7780, does: 'hold' },
  { id: -601, kind: 'pod', x: 520, y: 7700 },
  // The Keys.
  { id: -610, kind: 'rival', x: KEYS.x - 150, y: KEYS.y - 250, does: 'hold', life: LIFE },
  { id: -611, kind: 'rival', x: KEYS.x + 150, y: KEYS.y - 250, does: 'hold', life: LIFE },
  { id: -612, kind: 'spinner', x: KEYS.x + 150, y: KEYS.y + 120 },
  { id: -613, kind: 'drummer', x: KEYS.x - 150, y: KEYS.y + 60 },
  // The gallery, and the other way.
  {
    id: -620,
    kind: 'rival',
    x: -560,
    y: 5640,
    does: 'run',
    life: FOES.runnerLife,
    way: [
      { x: -540, y: 5380 },
      { x: -240, y: 5140 },
      { x: 60, y: 4900 },
    ],
  },
  { id: -621, kind: 'spinner', x: 860, y: 5780 },
  // The Round.
  { id: -630, kind: 'drummer', x: ROUND.x, y: ROUND.y },
  { id: -631, kind: 'spinner', ...at(ROUND, 0.9, 580) },
  { id: -632, kind: 'spinner', ...at(ROUND, 3.2, 580) },
  { id: -633, kind: 'rival', ...at(ROUND, 5.2, 240), does: 'hold', life: LIFE },
  // The quiet landing, and the shelf.
  { id: -640, kind: 'pod', x: 1080, y: 3380 },
  { id: -641, kind: 'bearer', x: -640, y: 3740 },
  // The Crossing.
  { id: -650, kind: 'drummer', ...at(CROSS, -2.4, 640) },
  { id: -651, kind: 'drummer', ...at(CROSS, -0.74, 640) },
  { id: -652, kind: 'spinner', ...at(CROSS, 0, 330) },
  { id: -653, kind: 'rival', ...at(CROSS, 3.1, 330), does: 'hold', life: LIFE },
  { id: -654, kind: 'rival', ...at(CROSS, -1.57, 430), does: 'hold', life: LIFE },
  // One last one before the rest.
  { id: -660, kind: 'spinner', x: -1080, y: 1420 },
];

const SECOND: readonly (readonly Born[])[] = [
  [
    { id: -614, kind: 'drummer', x: KEYS.x + 150, y: KEYS.y - 40 },
    { id: -615, kind: 'spinner', x: KEYS.x - 460, y: KEYS.y },
    { id: -616, kind: 'rival', x: KEYS.x - 150, y: KEYS.y + 240, life: LIFE },
    { id: -618, kind: 'doll', x: KEYS.x, y: KEYS.y + 420, life: dollLife(1) },
    { id: -617, kind: 'rival', x: KEYS.x + 460, y: KEYS.y, life: LIFE },
  ],
  [
    { id: -634, kind: 'spinner', ...at(ROUND, 2, 600) },
    { id: -635, kind: 'spinner', ...at(ROUND, 5.4, 600) },
    { id: -636, kind: 'drummer', ...at(ROUND, 1.2, 200) },
    { id: -637, kind: 'rival', ...at(ROUND, 4.2, 230), life: LIFE },
  ],
  [
    { id: -655, kind: 'spinner', ...at(CROSS, 1.57, 480) },
    { id: -656, kind: 'spinner', ...at(CROSS, 3.14, 480) },
    { id: -657, kind: 'drummer', x: CROSS.x, y: CROSS.y },
    { id: -658, kind: 'rival', ...at(CROSS, 0.74, 640), life: LIFE },
    { id: -659, kind: 'rival', ...at(CROSS, 2.4, 640), life: LIFE },
  ],
];

export const MUSICBOX: Country = {
  land: BOX_LAND,
  first: FIRST,
  second: SECOND,
  kinds: { ...KINDS, doll },
  peak: {
    name: 'Dame Dingdong',
    born: [
      { id: -661, kind: 'doll', ...at(CROSS, 4.5, 420), life: dollLife(3) },
      { id: -662, kind: 'spinner', ...at(CROSS, 1.2, 420) },
    ],
  },
  /** Onto the chimes: they all ring at once, and there is no standing on that. */
  trips(world, foe) {
    for (const row of boxOf(world).rows) {
      const bar = row.bars.find(({ x, y }) => Math.hypot(x - foe.x, y - foe.y) < foe.r + 34);
      if (!bar || row.isLast) continue;
      row.struck.fill(world.time);
      tell(world, 'chord', bar.x, bar.y, { size: 220, tint: 1 });
      return Math.atan2(foe.y - bar.y, foe.x - bar.x) || bar.angle;
    }
    return undefined;
  },
  creature: (world) => {
    const hum = new Hum(world);
    hums.set(world, hum);
    return hum;
  },
  update(world, _intent, dt) {
    updateChimes(world, boxOf(world), (angle) => hums.get(world)?.hearChord(angle), dt);
  },
};
const hums = new WeakMap<object, Hum>();
