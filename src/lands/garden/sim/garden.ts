// Who lives in the garden. Each hollow asks for the new thing in its own way:
//   Tumble Bells    puffballs that bolts only tickle, and three flowers round them: come down on them from above
//   Whisper Round   a hill hides everybody from you, but the wind goes all the way round it, and so do your bolts
//   Pinwheel Lawn   both at once: a wind like a long S, and a flower in the eye of each half
// On the road between them you meet each new thief once, alone, where its answer lies next to it.
import type { Born, Country } from '../../../engine/sim/index.ts';
import { doll, dollLife, FOES, tell } from '../../../engine/sim/index.ts';
import { Bud } from './bud.ts';
import { updateCups } from './cups.ts';
import { BELLS, GARDEN_LAND, LAWN, ROUND } from './land.ts';
import { toysOf } from './state.ts';
import { KINDS } from './thieves.ts';
import { CUP } from './tuning.ts';
import { updateWinds } from './winds.ts';

const POD = FOES.podLife + 5;
const RIVAL = FOES.rivalLife + 4;
const at = ({ x, y }: { x: number; y: number }, angle: number, r: number): { x: number; y: number } => ({
  x: x + Math.cos(angle) * r,
  y: y + Math.sin(angle) * r,
});

const FIRST: readonly Born[] = [
  // The glade: a pod that spits across the wind, so that you see its shots bend; then the first puffball.
  { id: -200, kind: 'pod', x: 210, y: 7690 },
  { id: -201, kind: 'sneezer', x: 1090, y: 7330 },
  { id: -202, kind: 'pod', x: 1430, y: 7900 },
  // Tumble Bells.
  { id: -210, kind: 'sneezer', ...at(BELLS, 2.4, 170) },
  { id: -211, kind: 'sneezer', ...at(BELLS, -0.6, 190) },
  { id: -212, kind: 'pod', ...at(BELLS, -2.6, 610), life: POD },
  { id: -213, kind: 'rival', ...at(BELLS, 0.2, 420), life: RIVAL },
  // The terraces: a gardener that rolls at you beside a flower, and the first kite in its wind.
  { id: -220, kind: 'gardener', x: -190, y: 5770 },
  { id: -221, kind: 'kite', x: -230, y: 5300 },
  {
    id: -222,
    kind: 'rival',
    x: 430,
    y: 5170,
    does: 'run',
    life: FOES.runnerLife,
    way: [
      { x: 60, y: 5250 },
      { x: -420, y: 5290 },
      { x: -790, y: 5000 },
    ],
  },
  // Whisper Round.
  { id: -230, kind: 'kite', ...at(ROUND, -1.2, 470) },
  { id: -231, kind: 'kite', ...at(ROUND, 2.6, 470) },
  { id: -232, kind: 'pod', ...at(ROUND, -2.1, 610), life: POD },
  { id: -233, kind: 'pod', ...at(ROUND, 0.1, 700), life: POD },
  { id: -234, kind: 'rival', ...at(ROUND, -0.5, 600), life: RIVAL },
  // On to the lawn, and the back way.
  { id: -240, kind: 'bearer', x: 120, y: 3560 },
  { id: -241, kind: 'gardener', x: -640, y: 3060 },
  { id: -242, kind: 'pod', x: -1390, y: 3240 },
  // Pinwheel Lawn.
  { id: -250, kind: 'kite', ...at(LAWN, -1.0, 420) },
  { id: -251, kind: 'gardener', ...at(LAWN, 0.1, 480) },
  { id: -252, kind: 'gardener', ...at(LAWN, 3.2, 480) },
  { id: -253, kind: 'sneezer', ...at(LAWN, 2.2, 520) },
  { id: -254, kind: 'rival', ...at(LAWN, -2.2, 405), does: 'skate', life: RIVAL },
  // By the quiet pool nobody but one with something to lose.
  {
    id: -260,
    kind: 'rival',
    x: -1130,
    y: 1760,
    does: 'run',
    life: FOES.runnerLife,
    way: [
      { x: -700, y: 1690 },
      { x: -330, y: 1500 },
      { x: -600, y: 1090 },
    ],
  },
];

const SECOND: readonly (readonly Born[])[] = [
  [
    { id: -214, kind: 'gardener', ...at(BELLS, 1.2, 420) },
    { id: -215, kind: 'gardener', ...at(BELLS, -2, 420) },
    { id: -216, kind: 'sneezer', x: BELLS.x, y: BELLS.y },
    { id: -217, kind: 'rival', ...at(BELLS, -0.5, 520), life: RIVAL },
    { id: -218, kind: 'sneezer', ...at(BELLS, 3.1, 380) },
    { id: -219, kind: 'pod', ...at(BELLS, 0.05, 640), life: POD },
  ],
  [
    { id: -235, kind: 'sneezer', ...at(ROUND, -1.57, 640) },
    { id: -236, kind: 'kite', ...at(ROUND, 0.4, 470) },
    { id: -237, kind: 'rival', ...at(ROUND, 3.1, 600), life: RIVAL },
    { id: -238, kind: 'gardener', ...at(ROUND, 1.5, 620) },
    { id: -239, kind: 'kite', ...at(ROUND, 3.6, 470) },
    { id: -229, kind: 'pod', ...at(ROUND, 2.3, 690), life: POD },
  ],
  [
    { id: -255, kind: 'kite', ...at(LAWN, 2, 420) },
    { id: -256, kind: 'sneezer', ...at(LAWN, -0.7, 520) },
    { id: -257, kind: 'gardener', ...at(LAWN, 1.6, 560) },
    { id: -258, kind: 'rival', ...at(LAWN, -1.8, 405), does: 'skate', life: RIVAL },
    { id: -259, kind: 'pod', ...at(LAWN, 0.15, 640), life: POD },
  ],
];

export const GARDEN: Country = {
  land: GARDEN_LAND,
  first: FIRST,
  second: SECOND,
  kinds: { ...KINDS, doll },
  peak: {
    name: 'Old Petunia',
    born: [
      { id: -265, kind: 'doll', ...at(LAWN, 3.4, 420), life: dollLife(3) },
      { id: -266, kind: 'sneezer', ...at(LAWN, 0.4, 560) },
    ],
  },
  /** Into a flower: up she goes. */
  trips(world, foe) {
    const cup = toysOf(world).cups.find(
      ({ x, y, isOpen }) => isOpen && Math.hypot(x - foe.x, y - foe.y) < CUP.takes + foe.r + 20,
    );
    if (!cup) return undefined;
    cup.flung = 1;
    tell(world, 'toss', cup.x, cup.y, { size: 1 });
    return Math.atan2(foe.y - cup.y, foe.x - cup.x);
  },
  creature: (world) => new Bud(world),
  update(world, intent, dt) {
    const toys = toysOf(world);
    if (world.top.lift)
      for (const shot of world.shots) if (shot.kind === 'bolt' && shot.age === 0) toys.lifted.add(shot);
    updateCups(world, toys, intent, dt);
    updateWinds(world, toys, intent, dt);
  },
};
