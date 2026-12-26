// Everybody in the Loom, and the silk that is there from the start.
import type { World } from '../../../engine/model/index.ts';
import type { Born, Country } from '../../../engine/sim/index.ts';
import { doll, dollLife } from '../../../engine/sim/index.ts';
import { BARE_POSTS, LOOM_LAND, THREADS } from './land.ts';
import { hintOf, learn } from './hints.ts';
import { LOOM_KINDS } from './thieves.ts';
import { hum, silkOf, spin, updateThreads } from './threads.ts';
import { Weaver } from './weaver.ts';

const FIRST: readonly Born[] = [
  // Right where the first arrow goes.
  { id: -300, kind: 'rival', x: -650, y: 7960, does: 'hold', life: 4 },
  // Bobbin Yard: three reels on a pinwheel of thread, and something to catch.
  { id: -301, kind: 'bobbin', x: 420, y: 7560 },
  { id: -302, kind: 'bobbin', x: 625, y: 7190 },
  { id: -303, kind: 'bobbin', x: 215, y: 7175 },
  { id: -304, kind: 'pod', x: 420, y: 7010 },
  // Warp and weft.
  { id: -305, kind: 'rival', x: -170, y: 6120 },
  { id: -306, kind: 'pod', x: 420, y: 5980 },
  {
    id: -307,
    kind: 'rival',
    x: -1160,
    y: 6900,
    does: 'run',
    way: [
      { x: -1080, y: 6480 },
      { x: -1050, y: 5950 },
      { x: -860, y: 5600 },
    ],
  },
  { id: -308, kind: 'bobbin', x: 1185, y: 6550 },
  // The Pompon Loft: they hang over a gang that has not looked up.
  { id: -310, kind: 'pompon', x: -620, y: 4835 },
  { id: -311, kind: 'pompon', x: -1066, y: 5607 },
  { id: -312, kind: 'pompon', x: -174, y: 5607 },
  { id: -313, kind: 'rival', x: -770, y: 4900 },
  { id: -314, kind: 'rival', x: -930, y: 5480 },
  { id: -315, kind: 'rival', x: -330, y: 5700 },
  // On to the hall, by either road.
  { id: -316, kind: 'pod', x: -160, y: 4150 },
  { id: -317, kind: 'rival', x: -300, y: 4500 },
  { id: -318, kind: 'pompon', x: -1190, y: 4480 },
  { id: -319, kind: 'bobbin', x: 1100, y: 4650 },
  // The Tailor's Hall.
  { id: -320, kind: 'tailor', x: 300, y: 2960 },
  { id: -321, kind: 'tailor', x: -420, y: 3400 },
  { id: -322, kind: 'bobbin', x: 530, y: 3625 },
  { id: -323, kind: 'rival', x: 620, y: 3280 },
  // The gallery, for those who go round.
  { id: -324, kind: 'pompon', x: -1060, y: 2320 },
  { id: -325, kind: 'rival', x: -1000, y: 1800 },
  // The squeeze is being sewn shut.
  { id: -326, kind: 'tailor', x: 330, y: 1010 },
];

const SECOND: readonly (readonly Born[])[] = [
  [
    { id: -340, kind: 'rival', x: 170, y: 7330 },
    { id: -341, kind: 'bobbin', x: 625, y: 7190 },
    { id: -342, kind: 'rival', x: 680, y: 7450 },
    { id: -343, kind: 'bobbin', x: 420, y: 7560 },
  ],
  [
    { id: -350, kind: 'pompon', x: -620, y: 4835 },
    { id: -351, kind: 'bearer', x: -620, y: 5080 },
    { id: -352, kind: 'rival', x: -1000, y: 5380 },
    { id: -353, kind: 'pompon', x: -174, y: 5607 },
    { id: -354, kind: 'rival', x: -260, y: 5420 },
  ],
  [
    { id: -360, kind: 'tailor', x: 760, y: 3300 },
    { id: -361, kind: 'pompon', x: 130, y: 3075 },
    { id: -362, kind: 'bearer', x: 130, y: 3260 },
    { id: -363, kind: 'rival', x: -260, y: 3560 },
    { id: -364, kind: 'pod', x: 330, y: 3880 },
    { id: -365, kind: 'pompon', x: 530, y: 3625 },
  ],
];

/** The silk that is there from the start. */
function string(world: World): void {
  const silk = silkOf(world);
  for (const [ax, ay, bx, by, tint] of THREADS) {
    spin(world, { x: ax, y: ay }, { x: bx, y: by }, tint);
    silk.posts.push({ x: ax, y: ay }, { x: bx, y: by });
  }
  for (const [x, y] of BARE_POSTS) silk.posts.push({ x, y });
}

const weavers = new WeakMap<World, Weaver>();

export const LOOM: Country = {
  land: LOOM_LAND,
  first: FIRST,
  second: SECOND,
  kinds: { ...LOOM_KINDS, doll },
  peak: {
    name: 'Madam Bobbin',
    born: [
      { id: -366, kind: 'doll', x: 130, y: 3560, life: dollLife(3) },
      { id: -367, kind: 'bobbin', x: -200, y: 3300 },
    ],
  },
  /** Onto a thread: it sings, and off she goes. */
  trips(world, foe) {
    for (const thread of silkOf(world).threads) {
      const { a, b, isWhole, isTail } = thread;
      if (!isWhole || isTail) continue;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const long = dx * dx + dy * dy || 1;
      const along = ((foe.x - a.x) * dx + (foe.y - a.y) * dy) / long;
      if (along < 0 || along > 1) continue;
      const [ox, oy] = [foe.x - a.x - dx * along, foe.y - a.y - dy * along];
      if (Math.hypot(ox, oy) > foe.r + 14) continue;
      hum(world, thread, foe.x, foe.y, 1);
      return ox || oy ? Math.atan2(oy, ox) : Math.atan2(dx, -dy);
    }
    return undefined;
  },
  update(world, intent, dt) {
    updateThreads(world, intent, dt);
    // The Carousel has our threads without our Weaver: nothing to learn there.
    const weaver = weavers.get(world);
    if (weaver) learn(world, weaver);
  },
  creature(world) {
    string(world);
    const weaver = new Weaver(world);
    weavers.set(world, weaver);
    return weaver;
  },
  hint: (world) => hintOf(world, weavers.get(world)!),
  wounded: ['It came undone!', 'Undone again!'],
};
