// Who lives in the Moon Pool. Each pool asks for the water in its own way:
//   Two Eyes         one in front of the other: whoever is knocked down one comes up the other
//   The Round Dance  jellies drift round the eye in the middle. Break their round
//   Four Moons       two pairs across each other, and thieves in all the corners
import type { Born, Country } from '../../../engine/sim/index.ts';
import { doll, dollLife, FOES, tell } from '../../../engine/sim/index.ts';
import { Gulp } from './gulp.ts';
import { CROSS, DANCE, EYES, POOL_LAND } from './land.ts';
import { poolOf } from './state.ts';
import { KINDS } from './thieves.ts';
import { WELL } from './tuning.ts';
import { updateWells } from './wells.ts';

const LIFE = FOES.rivalLife + 9;
const at = ({ x, y }: { x: number; y: number }, angle: number, r: number): { x: number; y: number } => ({
  x: x + Math.cos(angle) * r,
  y: y + Math.sin(angle) * r,
});

const FIRST: readonly Born[] = [
  // One beside the first eye, begging to be pushed.
  { id: -500, kind: 'rival', x: -240, y: 8000, does: 'hold' },
  { id: -501, kind: 'pod', x: 520, y: 7640 },
  // Two Eyes.
  { id: -510, kind: 'rival', ...at(EYES, 0.5, 430), does: 'hold', life: LIFE },
  { id: -511, kind: 'rival', ...at(EYES, 2.6, 430), does: 'hold', life: LIFE },
  { id: -512, kind: 'rival', ...at(EYES, -1.6, 300), does: 'hold', life: LIFE },
  { id: -513, kind: 'clam', x: EYES.x, y: EYES.y + 20 },
  // The long bank.
  {
    id: -520,
    kind: 'rival',
    x: -330,
    y: 6190,
    does: 'run',
    life: FOES.runnerLife,
    way: [
      { x: -600, y: 5860 },
      { x: -620, y: 5500 },
      { x: -520, y: 5200 },
    ],
  },
  { id: -521, kind: 'jelly', x: 640 + 190, y: 5710 },
  { id: -522, kind: 'pod', x: 1190, y: 4890 },
  // The Round Dance.
  { id: -530, kind: 'jelly', ...at(DANCE, 0, 210) },
  { id: -531, kind: 'jelly', ...at(DANCE, 2.1, 210) },
  { id: -532, kind: 'jelly', ...at(DANCE, 4.2, 210) },
  { id: -533, kind: 'clam', ...at(DANCE, 0.9, 520) },
  { id: -534, kind: 'rival', ...at(DANCE, 3.6, 480), does: 'hold', life: LIFE },
  // The shallows.
  { id: -540, kind: 'bearer', x: 540, y: 3700 },
  { id: -541, kind: 'clam', x: -930, y: 3300 },
  // Four Moons.
  { id: -550, kind: 'clam', x: CROSS.x, y: CROSS.y },
  { id: -551, kind: 'jelly', x: CROSS.x - 350 - 190, y: CROSS.y },
  { id: -552, kind: 'jelly', x: CROSS.x + 350 + 190, y: CROSS.y },
  { id: -553, kind: 'rival', ...at(CROSS, -0.78, 380), does: 'hold', life: LIFE },
  { id: -554, kind: 'rival', ...at(CROSS, 2.36, 380), does: 'hold', life: LIFE },
  { id: -560, kind: 'pod', x: 1010, y: 1300 },
];

const SECOND: readonly (readonly Born[])[] = [
  [
    { id: -514, kind: 'clam', ...at(EYES, 1.57, 420) },
    { id: -515, kind: 'clam', ...at(EYES, -1.57, 420) },
    { id: -516, kind: 'rival', ...at(EYES, 0, 560), life: LIFE },
    { id: -517, kind: 'rival', ...at(EYES, 3.1, 560), life: LIFE },
  ],
  [
    { id: -535, kind: 'jelly', ...at(DANCE, 1, 215) },
    { id: -536, kind: 'jelly', ...at(DANCE, 4.1, 215) },
    { id: -537, kind: 'bearer', ...at(DANCE, 5.4, 560) },
    { id: -538, kind: 'clam', ...at(DANCE, 2.6, 520) },
  ],
  [
    { id: -555, kind: 'clam', ...at(CROSS, 0.78, 420) },
    { id: -556, kind: 'clam', ...at(CROSS, -2.36, 420) },
    { id: -557, kind: 'rival', ...at(CROSS, 2.36, 470), life: LIFE },
    { id: -558, kind: 'rival', ...at(CROSS, -0.78, 470), life: LIFE },
    { id: -559, kind: 'jelly', x: CROSS.x + 185, y: CROSS.y - 330 },
  ],
];

export const MOONPOOL: Country = {
  land: POOL_LAND,
  first: FIRST,
  second: SECOND,
  kinds: { ...KINDS, doll },
  peak: {
    name: 'Auntie Brine',
    born: [
      { id: -561, kind: 'doll', ...at(CROSS, 1.57, 330), life: dollLife(3) },
      { id: -562, kind: 'clam', ...at(CROSS, -0.78, 420) },
    ],
  },
  /** Into a whirlpool: one bubble, and the shell comes up without her. */
  trips(world, foe) {
    const { wells } = poolOf(world);
    const well = wells.find(({ x, y }) => Math.hypot(x - foe.x, y - foe.y) < WELL.eye + foe.r + 22);
    if (!well) return undefined;
    const to = wells[well.twin]!;
    well.gulped = to.gulped = 1;
    tell(world, 'sink', well.x, well.y, { size: 1, tint: well.tint, n: 1 });
    tell(world, 'gush', to.x, to.y, { size: 1, tint: to.tint, angle: 0, n: 1 });
    return Math.atan2(foe.y - well.y, foe.x - well.x);
  },
  creature: (world) => new Gulp(world),
  update(world, intent, dt) {
    updateWells(world, poolOf(world), intent, dt);
  },
};
