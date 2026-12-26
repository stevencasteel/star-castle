// The nesting doll: a round wooden thief with a smaller, quicker one inside, and perhaps one more inside that. It leaps at
// where you stand; a mark on the ground shows where it comes down. After its last leap it wobbles, and that is when to go
// at it. Stand so that she comes down on a toy of the land, and it cracks a whole shell at once. How much life it has left says which of them you see. Any land may invite it.
import { clamp } from '../../math/index.ts';
import type { Foe, World } from '../model/index.ts';
import { outside } from '../model/index.ts';
import type { Kind } from './country.ts';
import { HERE } from './country.ts';
import { become, daze, hitFoe, pullTo, reel, roll, slow, warn } from './foes.ts';
import { hasTurn } from './hollows.ts';
import { hurtTop } from './hurt.ts';
import { splash } from './paint.ts';
import { tell } from './shared.ts';
import { MOVE } from './tuning.ts';

/** Smallest first: how big it is, what it takes, its leaps in a row, how long each and the crouch before it are, and how
 * wide it comes down. */
export const DOLL = {
  r: [21, 31, 43, 60],
  life: [7, 10, 13, 18],
  leaps: [3, 2, 1, 2],
  crouch: [0.42, 0.55, 0.75, 0.9],
  air: [0.5, 0.62, 0.8, 0.95],
  hits: [66, 98, 138, 176],
  /** What a toy costs the last of them, who has nobody inside. */
  trips: 4,
  /** It jumps no further than this, and sees you from here. */
  far: 420,
  sees: 640,
  /** Seconds on its feet between two attacks, and swaying after them. */
  every: 1.5,
  sways: 1.5,
  /** One hop while it strolls: its beat, and how fast. */
  hop: 0.62,
  walks: 210,
  /** The next one jumps out of a cracked shell for so long, and this far. */
  pops: 0.55,
  popFar: 250,
};
/** What a doll with so many inside it has to begin with. */
export const dollLife = (inside: number): number =>
  DOLL.life.slice(0, inside + 1).reduce((all, each) => all + each, 0);

export interface Doll {
  /** How many are still inside. */
  inside: number;
  /** In the air, or about to be: from where to where. */
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** Leaps left in a row. */
  leaps: number;
  /** Seconds since it popped out of the one before, or -1. */
  popped: number;
}
const all = new WeakMap<Foe, Doll>();
const insideOf = ({ life }: Foe): number =>
  life > dollLife(2) ? 3 : life > dollLife(1) ? 2 : life > dollLife(0) ? 1 : 0;
export function dollOf(foe: Foe): Doll {
  let doll = all.get(foe);
  if (!doll) {
    const { x, y } = foe;
    doll = { inside: insideOf(foe), from: { x, y }, to: { x, y }, leaps: 0, popped: -1 };
    all.set(foe, doll);
  }
  return doll;
}
/** Out of reach: it goes over your head. */
const isUp = (foe: Foe): boolean => foe.mood === 'charging' || dollOf(foe).popped >= 0;

/** A place on the land on the way from here to there. */
function reach(from: { x: number; y: number }, x: number, y: number, most: number, r: number) {
  const away = Math.hypot(x - from.x, y - from.y) || 1;
  for (let far = Math.min(most, away); far > 20; far -= 20) {
    const at = { x: from.x + ((x - from.x) / away) * far, y: from.y + ((y - from.y) / away) * far };
    if (outside(at.x, at.y) < -r) return at;
  }
  return { x: from.x, y: from.y };
}

/** The shell bursts, and out comes the next one, over your head. */
function crack(world: World, foe: Foe, doll: Doll, inside: number): void {
  const { top } = world;
  tell(world, 'doll-crack', foe.x, foe.y, { n: doll.inside, size: DOLL.r[doll.inside]! });
  splash(world, foe.x, foe.y, 150 + 40 * doll.inside);
  doll.inside = inside;
  doll.popped = 0;
  doll.leaps = 0;
  doll.from = { x: foe.x, y: foe.y };
  // To the far side of you, as seen from here. Where there is no room, back the other way.
  const [dx, dy] = [top.x - foe.x, top.y - foe.y];
  const away = Math.hypot(dx, dy) || 1;
  const spot = (way: number) =>
    reach(foe, foe.x + (dx / away) * way, foe.y + (dy / away) * way, DOLL.popFar, 60);
  const [over, back] = [spot(DOLL.popFar), spot(-DOLL.popFar)];
  const far = (p: { x: number; y: number }): number => Math.hypot(p.x - foe.x, p.y - foe.y);
  doll.to = far(over) >= 160 ? over : back;
  become(foe, 'idle');
  foe.rest = Math.max(foe.rest, 0.5);
}

const glide = (foe: Foe, { from, to }: Doll, share: number): void => {
  foe.x = from.x + (to.x - from.x) * share;
  foe.y = from.y + (to.y - from.y) * share;
  foe.vx = foe.vy = 0;
};

export const doll: Kind = {
  r: DOLL.r[2]!,
  life: dollLife(2),
  update(world, foe, dt) {
    const it = dollOf(foe);
    const { top } = world;
    foe.r = DOLL.r[it.inside]!;
    const inside = insideOf(foe);
    if (inside < it.inside) crack(world, foe, it, inside);
    if (it.popped >= 0) {
      it.popped += dt;
      glide(foe, it, clamp(it.popped / DOLL.pops, 0, 1));
      if (it.popped >= DOLL.pops) it.popped = -1;
      return;
    }
    const [dx, dy] = [top.x - foe.x, top.y - foe.y];
    const away = Math.hypot(dx, dy) || 1;
    if (foe.mood === 'idle') {
      foe.angle = Math.atan2(dy, dx);
      // Only while its feet are off the ground does it get anywhere.
      const isOff = foe.since % DOLL.hop < DOLL.hop * 0.6;
      const wants = foe.fright > 0 ? -1 : foe.alert >= 0 && away > 230 ? 1 : 0;
      if (!isOff) slow(foe, 14, dt);
      else if (wants)
        pullTo(foe, foe.x + (dx / away) * 200 * wants, foe.y + (dy / away) * 200 * wants, DOLL.walks, dt);
      else pullTo(foe, foe.home.x, foe.home.y, DOLL.walks * 0.5, dt);
      if (foe.since > DOLL.every && away < DOLL.sees && hasTurn(world, foe)) {
        it.leaps = DOLL.leaps[it.inside]!;
        aim(world, foe, it);
      }
    } else if (foe.mood === 'warning') {
      slow(foe, 9, dt);
      const long = DOLL.crouch[it.inside]!;
      // It keeps an eye on you until just before it jumps.
      if (foe.since < long * 0.65) {
        it.to = reach(foe, top.x, top.y, DOLL.far, foe.r);
        foe.angle = Math.atan2(dy, dx);
      }
      if (foe.since > long) {
        it.from = { x: foe.x, y: foe.y };
        become(foe, 'charging');
        tell(world, 'doll-leap', foe.x, foe.y, { n: it.inside });
      }
    } else if (foe.mood === 'charging') {
      const share = foe.since / DOLL.air[it.inside]!;
      glide(foe, it, clamp(share, 0, 1));
      if (share < 1) return;
      const hits = DOLL.hits[it.inside]!;
      tell(world, 'doll-land', foe.x, foe.y, { n: it.inside, size: hits });
      if (Math.hypot(top.x - foe.x, top.y - foe.y) < hits + MOVE.r * 0.3) hurtTop(world, foe.x, foe.y);
      const way = HERE.trips?.(world, foe);
      if (way !== undefined) return trip(world, foe, it, way);
      it.leaps--;
      if (it.leaps > 0) aim(world, foe, it);
      else daze(foe, DOLL.sways);
    } else reel(foe, dt);
    roll(world, foe, dt);
  },
  canAim: (_world, foe) => !isUp(foe),
  struck: (_world, foe) => (isUp(foe) ? false : undefined),
  touched: (_world, foe) => isUp(foe),
};

/** She came down on something that has a will of its own: off comes the shell. The last of them is only knocked about. */
function trip(world: World, foe: Foe, it: Doll, way: number): void {
  tell(world, 'trip', foe.x, foe.y, { n: it.inside, angle: way });
  // Whoever is inside jumps clear by herself.
  if (it.inside) {
    become(foe, 'idle');
    return hitFoe(world, foe, foe.life - dollLife(it.inside - 1));
  }
  daze(foe, DOLL.sways);
  foe.vx = Math.cos(way) * 420;
  foe.vy = Math.sin(way) * 420;
  hitFoe(world, foe, DOLL.trips);
}

function aim(world: World, foe: Foe, it: Doll): void {
  const { top } = world;
  it.to = reach(foe, top.x, top.y, DOLL.far, foe.r);
  warn(world, foe, Math.atan2(top.y - foe.y, top.x - foe.x));
}
