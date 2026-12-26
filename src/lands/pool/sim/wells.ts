// Whirlpools. Go round and one takes you along; go in and it swallows you, and its twin spits you out again. The same goes
// for a thief who has lost its footing, only that a thief cannot swim. And for everything that is shot.
import { TAU } from '../../../math/index.ts';
import type { Foe, Intent, Shot, World } from '../../../engine/model/index.ts';
import { chance, hitFoe, isRooted, splash, tell } from '../../../engine/sim/index.ts';
import type { Pool, Well } from './state.ts';
import { WELL } from './tuning.ts';

/** When a shot may go through again. */
const shotRests = new WeakMap<Shot, number>();

export function updateWells(world: World, pool: Pool, intent: Intent, dt: number): void {
  for (const well of pool.wells) {
    well.rest = Math.max(0, well.rest - dt);
    well.gulped = Math.max(0, well.gulped - 1.8 * dt);
  }
  if (pool.dive) swim(world, pool, intent, dt);
  else drawYou(world, pool, dt);
  for (const foe of world.foes) drawThief(world, pool, foe, dt);
  for (const shot of world.shots) if (shot.kind !== 'comet') carry(world, pool, shot);
}

const wellNear = (pool: Pool, x: number, y: number, within: number): Well | undefined =>
  pool.wells.find((well) => Math.hypot(x - well.x, y - well.y) < within);

function drawYou(world: World, pool: Pool, dt: number): void {
  const { top } = world;
  if (top.down >= 0 || top.lift > 0 || world.thrown >= 0 || world.phase !== 'play') return;
  const well = wellNear(pool, top.x, top.y, WELL.reach);
  if (!well) return;
  const [dx, dy] = [well.x - top.x, well.y - top.y];
  const away = Math.hypot(dx, dy) || 1;
  if (away < WELL.eye && well.rest <= 0) return sinkYou(world, pool, well);
  // In the groove you hold yourself up; a dash cuts through.
  if (top.groove >= 0 || top.dashing > 0) return;
  const near = 1 - away / WELL.reach;
  const way = top.vx * dy - top.vy * dx < 0 ? -1 : 1;
  const [pull, swirl] = [WELL.pull * near * dt, WELL.swirl * near * dt * way];
  top.vx += (dx / away) * pull + (dy / away) * swirl;
  top.vy += (dy / away) * pull - (dx / away) * swirl;
}

function sinkYou(world: World, pool: Pool, well: Well): void {
  const { top } = world;
  const to = pool.wells[well.twin]!;
  pool.dive = { from: pool.wells.indexOf(well), to: well.twin, since: 0, angle: Math.atan2(top.vy, top.vx) };
  Object.assign(top, { x: well.x, y: well.y, vx: 0, vy: 0, groove: -1, dashing: 0, ram: 0, lift: 0.01 });
  top.safe = Math.max(top.safe, WELL.under + WELL.hop + 0.25);
  well.gulped = 1;
  well.rest = to.rest = WELL.under + WELL.hop + WELL.rest;
  tell(world, 'sink', well.x, well.y, { size: 1, tint: well.tint });
}

/** Under water you are on your way. Then up, and out the way you push. */
function swim(world: World, pool: Pool, intent: Intent, dt: number): void {
  const { top } = world;
  const dive = pool.dive!;
  const [from, to] = [pool.wells[dive.from]!, pool.wells[dive.to]!];
  const before = dive.since;
  dive.since += dt;
  if (Math.hypot(intent.x, intent.y) > 0.15) dive.angle = Math.atan2(intent.y, intent.x);
  if (dive.since < WELL.under) {
    const t = dive.since / WELL.under;
    const share = t * t * (3 - 2 * t);
    top.x = from.x + (to.x - from.x) * share;
    top.y = from.y + (to.y - from.y) * share;
    return;
  }
  if (before < WELL.under) {
    Object.assign(top, { x: to.x, y: to.y });
    top.vx = Math.cos(dive.angle) * WELL.out;
    top.vy = Math.sin(dive.angle) * WELL.out;
    to.gulped = 1;
    tell(world, 'gush', to.x, to.y, { size: 1, tint: to.tint, angle: dive.angle });
  }
  const t = (dive.since - WELL.under) / WELL.hop;
  top.x += top.vx * dt;
  top.y += top.vy * dt;
  top.lift = Math.max(0.01, 4 * WELL.high * t * (1 - t));
  if (t < 1) return;
  Object.assign(top, { lift: 0, dashRest: 0, spin: Math.min(1, top.spin + 0.06) });
  pool.dive = undefined;
  tell(world, 'land', top.x, top.y, { size: 0.5 });
}

/** One on its feet keeps away from the water. One that charges or reels goes down. */
function drawThief(world: World, pool: Pool, foe: Foe, dt: number): void {
  if (foe.life <= 0 || foe.mood === 'rising' || isRooted(foe)) return;
  if (foe.mood !== 'dizzy' && foe.mood !== 'charging') return;
  // A doll that charges is up in the air. Where she comes down is another matter: see `trips`.
  if (foe.kind === 'doll' && foe.mood === 'charging') return;
  const well = wellNear(pool, foe.x, foe.y, WELL.reach);
  if (!well) return;
  const [dx, dy] = [well.x - foe.x, well.y - foe.y];
  const away = Math.hypot(dx, dy) || 1;
  if (away < WELL.eye + foe.r * 0.4) return sinkThief(world, pool, well, foe);
  if (foe.mood === 'charging' && away > WELL.eye * 2.6) return;
  // The nearer, the harder. The last stretch goes round and round.
  const near = 1 - away / WELL.reach;
  const pull = WELL.thiefPull * (0.25 + 0.75 * near) * dt;
  foe.vx += (dx / away) * pull + (dy / away) * WELL.thiefSwirl * near * dt;
  foe.vy += (dy / away) * pull - (dx / away) * WELL.thiefSwirl * near * dt;
  const slowed = Math.exp(-1.6 * near * dt);
  foe.vx *= slowed;
  foe.vy *= slowed;
}

function sinkThief(world: World, pool: Pool, well: Well, foe: Foe): void {
  const to = pool.wells[well.twin]!;
  well.gulped = to.gulped = 1;
  tell(world, 'sink', well.x, well.y, { size: 0.6, tint: well.tint, n: 1 });
  Object.assign(foe, { x: to.x, y: to.y, vx: 0, vy: 0 });
  tell(world, 'gush', to.x, to.y, { size: 0.8, tint: to.tint, angle: chance(world) * TAU, n: 1 });
  splash(world, to.x, to.y, 150, to.tint);
  hitFoe(world, foe, WELL.sinks);
}

/** In here, out there, the same way on. */
function carry(world: World, pool: Pool, shot: Shot): void {
  if ((shotRests.get(shot) ?? -1) > world.time) return;
  const well = wellNear(pool, shot.x, shot.y, WELL.eye);
  if (!well) return;
  const to = pool.wells[well.twin]!;
  shot.x += to.x - well.x;
  shot.y += to.y - well.y;
  shot.age = Math.max(0, shot.age - 1);
  shotRests.set(shot, world.time + WELL.shotRest);
  if (shot.kind === 'chip') return;
  well.gulped = Math.max(well.gulped, 0.4);
  to.gulped = Math.max(to.gulped, 0.4);
}
