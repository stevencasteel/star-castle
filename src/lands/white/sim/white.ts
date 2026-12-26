// Who lives in the white world. Each hollow is a small arena with an idea of its own:
//   Poppy Cup   pods all round you. Catch what they spit and feed it back: they burst and shoot the others
//   Honeycomb   thieves stand together like skittles. Knock one into the next, or whirl and go right through them
//   Fern Lake   skaters race round the water. You are faster on it: cut across and run into them
// Along the road between them there is never more than one or two, and you can always run past.

import type { Born, Country } from '../../../engine/sim/index.ts';
import { FOES, updateBoss, updateRings } from '../../../engine/sim/index.ts';
import { ambush, HABITS, inhale } from './habits.ts';
import { WHITE_LAND } from './land.ts';

const POD = FOES.hollowPod;
const RIVAL = FOES.rivalLife + FOES.hollowLife;

const FIRST: readonly Born[] = [
  { id: -100, kind: 'pod', role: 'gentle', x: 180, y: 1760 },
  { id: -101, kind: 'rival', x: 560, y: 1500 },
  { id: -102, kind: 'rival', x: 900, y: 1330 },
  { id: -103, kind: 'pod', x: 1060, y: 1240 },
  { id: -104, kind: 'pod', x: 560, y: 1080 },
  { id: -105, kind: 'rival', x: -900, y: 1060 },
  { id: -106, kind: 'rival', x: -1100, y: 960 },
  { id: -107, kind: 'pod', x: -760, y: 1000 },
  { id: -108, kind: 'pod', x: 180, y: 830 },
  { id: -109, kind: 'rival', role: 'courier', x: -1080, y: 1940 },
  // Poppy Cup, and two on its outer lip.
  { id: -110, kind: 'pod', role: 'puller', x: -60, y: 7970, life: POD },
  { id: -111, kind: 'pod', x: -760, y: 7720, life: POD },
  { id: -112, kind: 'rival', x: -320, y: 7420, life: RIVAL },
  { id: -113, kind: 'pod', x: -850, y: 7150, life: POD },
  { id: -114, kind: 'pod', x: 1000, y: 7520 },
  { id: -115, kind: 'rival', x: 850, y: 7000 },
  // Honeycomb: three on the cells in the middle. The guard keeps clear of the groove, so that you can whirl.
  { id: -116, kind: 'pod', role: 'guard', x: 770, y: 5990, life: POD },
  { id: -117, kind: 'rival', x: 530, y: 5542, does: 'hold', life: RIVAL },
  { id: -118, kind: 'rival', x: 400, y: 5542, does: 'hold', life: RIVAL },
  { id: -128, kind: 'rival', x: 465, y: 5430, does: 'hold', life: RIVAL },
  // Its western lobe.
  { id: -119, kind: 'pod', x: -450, y: 5470 },
  { id: -120, kind: 'rival', x: -850, y: 5790 },
  { id: -121, kind: 'rival', x: -890, y: 5120 },
  // Fern Lake: three skaters and the two that spit across the water; then the sentries on the outside paths.
  { id: -122, kind: 'rival', x: -490, y: 3930, does: 'skate', life: RIVAL },
  { id: -123, kind: 'rival', role: 'skater', x: -690, y: 3290, does: 'skate', life: RIVAL },
  { id: -129, kind: 'rival', x: 30, y: 3450, does: 'skate', life: RIVAL },
  { id: -124, kind: 'pod', x: -950, y: 3590, life: POD },
  { id: -125, kind: 'pod', role: 'caller', x: -130, y: 3010, life: POD },
  { id: -126, kind: 'rival', x: 1010, y: 3730 },
  { id: -127, kind: 'pod', x: -960, y: 2480 },
  // The road. Two runners, each with something worth chasing, and somebody on every way round.
  {
    id: -130,
    kind: 'rival',
    x: -330,
    y: 6600,
    does: 'run',
    life: FOES.runnerLife,
    way: [
      { x: -350, y: 6410 },
      { x: -120, y: 6150 },
      { x: 60, y: 5930 },
    ],
  },
  {
    id: -131,
    kind: 'rival',
    x: 600,
    y: 4600,
    does: 'run',
    life: FOES.runnerLife,
    way: [
      { x: 500, y: 4430 },
      { x: 290, y: 4220 },
      { x: 110, y: 4030 },
    ],
  },
  { id: -132, kind: 'pod', x: -650, y: 6320 },
  { id: -133, kind: 'rival', x: -480, y: 4680 },
  { id: -134, kind: 'bearer', x: 350, y: 1890 },
];

/** Under the ground of each hollow, until its first wave is nearly gone. */
const SECOND: readonly (readonly Born[])[] = [
  [
    { id: -140, kind: 'pod', x: -40, y: 7010, life: POD },
    { id: -141, kind: 'pod', x: -560, y: 6870, life: POD },
    { id: -142, kind: 'rival', x: -420, y: 7480, life: RIVAL },
  ],
  [
    { id: -150, kind: 'bearer', x: 465, y: 5610 },
    { id: -153, kind: 'bearer', x: 465, y: 5230 },
    { id: -151, kind: 'rival', x: 530, y: 5318, does: 'hold', life: RIVAL },
    { id: -152, kind: 'rival', x: 400, y: 5318, does: 'hold', life: RIVAL },
  ],
  [
    { id: -160, kind: 'rival', x: -170, y: 3890, does: 'skate', life: RIVAL },
    { id: -161, kind: 'bearer', x: -370, y: 3540 },
    { id: -162, kind: 'rival', x: -560, y: 3180, does: 'skate', life: RIVAL },
  ],
];

export const WHITE: Country = {
  land: WHITE_LAND,
  first: FIRST,
  second: SECOND,
  habits: HABITS,
  pull: inhale,
  update: (world, _intent, dt) => ambush(world, dt),
  // Four in a row round the lake: get up speed in its groove, and one good ram has them all.
  peak: {
    born: [0, 1, 2, 3].map((i) => ({
      id: -163 - i,
      kind: 'rival' as const,
      x: -370 + Math.cos(i * 0.42) * FOES.skateR,
      y: 3540 + Math.sin(i * 0.42) * FOES.skateR,
      does: 'skate' as const,
      life: RIVAL,
    })),
  },
  creature: () => ({
    update(world, _intent, dt) {
      updateRings(world, dt);
      updateBoss(world, dt);
    },
  }),
};
