// Who lives in the Wheelhouse. Each workshop asks for the new thing in its own way:
//   Great Turn    one big wheel with everybody on it: run round its rim until they fly
//   Three Gears   the middle wheel turns the outer two, backwards. Clingers hold the train until you knock them off
//   The Nest      two wheels inside each other: whirl the inner one, then the outer one, and mind which way they go
import type { Born, Country } from '../../../engine/sim/index.ts';
import { doll, dollLife, FOES, tell } from '../../../engine/sim/index.ts';
import { FIRST as LITTLE, GEARS, NEST, TURN, WHEEL_LAND } from './land.ts';
import { Lump } from './lump.ts';
import { worksOf } from './state.ts';
import { KINDS } from './thieves.ts';
import { WHEEL } from './tuning.ts';
import { isOn, updateWheels } from './wheels.ts';

const RIVAL = FOES.rivalLife + 8;
const at = ({ x, y }: { x: number; y: number }, angle: number, r: number): { x: number; y: number } => ({
  x: x + Math.cos(angle) * r,
  y: y + Math.sin(angle) * r,
});

const FIRST: readonly Born[] = [
  // The little wheel by the shore: two that are too full to fight, going round and round.
  { id: -400, kind: 'pod', ...at(LITTLE, -2, 130) },
  { id: -401, kind: 'rival', ...at(LITTLE, 0.8, 120), does: 'hold' },
  // Great Turn.
  { id: -410, kind: 'rival', ...at(TURN, 0.4, 260), does: 'hold', life: RIVAL },
  { id: -411, kind: 'rival', ...at(TURN, 2.5, 260), does: 'hold', life: RIVAL },
  { id: -412, kind: 'rival', ...at(TURN, 4.6, 260), does: 'hold', life: RIVAL },
  { id: -413, kind: 'spout', x: TURN.x, y: TURN.y },
  // Round the back of it, and on the way.
  { id: -420, kind: 'pod', x: 1090, y: 6500 },
  {
    id: -421,
    kind: 'rival',
    x: 40,
    y: 5950,
    does: 'run',
    life: FOES.runnerLife,
    way: [
      { x: 140, y: 5650 },
      { x: 520, y: 5340 },
      { x: 780, y: 5760 },
    ],
  },
  // Three Gears.
  { id: -430, kind: 'clinger', ...at(GEARS, -1.6, 200) },
  { id: -431, kind: 'clinger', ...at({ x: GEARS.x - 500, y: GEARS.y }, 0.5, 100) },
  { id: -432, kind: 'spout', x: GEARS.x + 500, y: GEARS.y },
  { id: -433, kind: 'rival', ...at(GEARS, 0.6, 180), does: 'hold', life: RIVAL },
  { id: -434, kind: 'rival', ...at(GEARS, 2.6, 180), does: 'hold', life: RIVAL },
  // The drying yard, and the other way round.
  { id: -440, kind: 'bearer', x: 1040, y: 3900 },
  {
    id: -441,
    kind: 'rival',
    x: -820,
    y: 3920,
    does: 'run',
    life: FOES.runnerLife,
    way: [
      { x: -1130, y: 3780 },
      { x: -930, y: 3560 },
      { x: -700, y: 3280 },
    ],
  },
  // The Nest.
  { id: -450, kind: 'spout', x: NEST.x, y: NEST.y },
  { id: -451, kind: 'rival', ...at(NEST, 0.2, 400), does: 'hold', life: RIVAL },
  { id: -452, kind: 'rival', ...at(NEST, 2.3, 400), does: 'hold', life: RIVAL },
  { id: -453, kind: 'clinger', ...at(NEST, 4.2, 400) },
  { id: -454, kind: 'pod', ...at(NEST, 1.2, 670), life: FOES.podLife + 5 },
  // One last one before the rest.
  { id: -460, kind: 'pod', x: -1130, y: 1560 },
];

const SECOND: readonly (readonly Born[])[] = [
  [
    { id: -414, kind: 'rival', ...at(TURN, 1.3, 180), life: RIVAL },
    { id: -415, kind: 'rival', ...at(TURN, 3.4, 180), life: RIVAL },
    { id: -416, kind: 'clinger', ...at(TURN, 5.2, 300) },
    { id: -417, kind: 'pod', ...at(TURN, 5.6, 600), life: FOES.podLife + 5 },
  ],
  [
    { id: -435, kind: 'spout', x: GEARS.x - 500, y: GEARS.y },
    { id: -436, kind: 'spout', x: GEARS.x, y: GEARS.y },
    { id: -437, kind: 'rival', ...at(GEARS, 1.6, 200), does: 'hold', life: RIVAL },
    { id: -438, kind: 'bearer', ...at(GEARS, -1.6, 620) },
  ],
  [
    { id: -455, kind: 'clinger', ...at(NEST, 0.6, 130) },
    { id: -456, kind: 'spout', ...at(NEST, -1, 400) },
    { id: -457, kind: 'rival', ...at(NEST, 2.8, 400), does: 'hold', life: RIVAL },
    { id: -458, kind: 'rival', ...at(NEST, 5, 400), does: 'hold', life: RIVAL },
  ],
];

export const WHEELHOUSE: Country = {
  land: WHEEL_LAND,
  first: FIRST,
  second: SECOND,
  kinds: { ...KINDS, doll },
  peak: {
    name: 'Mother Crock',
    born: [
      { id: -459, kind: 'doll', ...at(NEST, 1.57, 420), life: dollLife(3) },
      { id: -449, kind: 'clinger', ...at(NEST, 4, 400) },
    ],
  },
  /** Onto a wheel that is going round: her feet go one way and she goes the other. */
  trips(world, foe) {
    const wheel = worksOf(world).wheels.find((it) => isOn(it, foe.x, foe.y));
    if (!wheel || wheel.share < WHEEL.trips) return undefined;
    wheel.flung = 1;
    tell(world, 'whirl', wheel.x, wheel.y, { size: wheel.r, n: 1, angle: Math.sign(wheel.speed) });
    return Math.atan2(foe.y - wheel.y, foe.x - wheel.x);
  },
  creature: (world) => new Lump(world),
  update(world, _intent, dt) {
    updateWheels(world, worksOf(world), dt);
  },
};
