// The moons round Gulp: its shield, and the best thing to throw at it. Each goes round on its own round until it has been
// knocked often enough. Then it falls the way real moons fall: round and round, nearer and nearer, into each other and at
// last into Gulp.
import { TAU, shortestTurn } from '../../../math/index.ts';
import type { World } from '../../../engine/model/index.ts';
import { FIGHT, MOVE, addToChain, hurtTop, tell } from '../../../engine/sim/index.ts';
import type { Moon, Pool } from './state.ts';
import { MOON } from './tuning.ts';

/** New moons, one round more than last time, and one more for each of its guards. */
export function raise(world: World, pool: Pool, guards = 0): void {
  pool.moons = MOON.counts[Math.min(2, world.boss.wounds + guards)]!.flatMap((count, place) =>
    Array.from({ length: count }, (_, i): Moon => ({
      id: world.nextId++,
      place,
      angle: (i / count) * TAU + place * 0.5,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      tint: [1, 3, 4][place]!,
      isLoose: false,
      holds: MOON.holds,
      hot: 0,
      grown: 0,
      jolt: 0,
    })),
  );
  for (const moon of pool.moons) settle(moon, 0);
}

function settle(moon: Moon, turn: number): void {
  moon.angle += turn;
  const r = MOON.radii[moon.place]!;
  [moon.x, moon.y] = [Math.cos(moon.angle) * r, Math.sin(moon.angle) * r];
}

/** Off its round and away. Meant roughly for the heart, it goes to the heart. */
export function loosen(world: World, moon: Moon, angle: number, speed: number, helps = MOON.helps): void {
  const home = Math.atan2(-moon.y, -moon.x);
  const off = shortestTurn(angle, home);
  const way = Math.abs(off) < helps ? home : angle;
  moon.isLoose = true;
  moon.holds = 0;
  moon.jolt = 1;
  moon.hot = 0;
  [moon.vx, moon.vy] = [Math.cos(way) * speed, Math.sin(way) * speed];
  addToChain(world);
  tell(world, 'moon-off', moon.x, moon.y, { angle: way, size: Math.min(1, speed / 900), tint: moon.tint });
}

/** Everything moves; whatever comes down on Gulp is handed to `lands`. */
export function updateMoons(
  world: World,
  pool: Pool,
  isTurning: boolean,
  lands: (moon: Moon) => void,
  dt: number,
): void {
  const { moons } = pool;
  const down: Moon[] = [];
  for (const moon of moons) {
    moon.jolt = Math.max(0, moon.jolt - 4 * dt);
    moon.hot = Math.max(0, moon.hot - dt);
    moon.grown = Math.min(1, moon.grown + dt / MOON.grows);
    if (!moon.isLoose) {
      settle(moon, isTurning ? MOON.speeds[moon.place]! * dt : 0);
      continue;
    }
    fall(world, moon, dt);
    if (Math.hypot(moon.x, moon.y) < world.boss.r + MOON.r * 0.8) down.push(moon);
  }
  knockTogether(world, moons);
  for (const moon of moons) meetYou(world, moon);
  if (!down.length) return;
  pool.moons = moons.filter((moon) => !down.includes(moon));
  for (const moon of down) lands(moon);
}

function fall(world: World, moon: Moon, dt: number): void {
  const away = Math.max(120, Math.hypot(moon.x, moon.y));
  // While it is hot it flies straight, as the ground has shown.
  if (moon.hot <= 0) {
    const pull = (MOON.gravity / away ** 3) * dt;
    moon.vx -= moon.x * pull;
    moon.vy -= moon.y * pull;
    const slowed = Math.exp(-MOON.drag * dt);
    moon.vx *= slowed;
    moon.vy *= slowed;
  }
  moon.x += moon.vx * dt;
  moon.y += moon.vy * dt;
  // Off the bank and back in.
  const far = Math.hypot(moon.x, moon.y) || 1;
  const over = far + MOON.r - MOON.bowl;
  if (over <= 0) return;
  const [nx, ny] = [moon.x / far, moon.y / far];
  moon.x -= nx * over;
  moon.y -= ny * over;
  moon.hot = 0;
  const into = moon.vx * nx + moon.vy * ny;
  if (into <= 0) return;
  moon.vx -= nx * into * 1.75;
  moon.vy -= ny * into * 1.75;
  tell(world, 'clash', moon.x, moon.y, { angle: Math.atan2(-ny, -nx), size: 0.6 });
}

/** Like balls on a table: what the one loses the other gets. */
function knockTogether(world: World, moons: readonly Moon[]): void {
  for (const a of moons) {
    if (!a.isLoose || a.grown < 1) continue;
    for (const b of moons) {
      if (a === b || b.grown < 1) continue;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const away = Math.hypot(dx, dy) || 1;
      const over = MOON.r * 2 - away;
      if (over <= 0) continue;
      const [nx, ny] = [dx / away, dy / away];
      const meets = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (meets <= 0) continue;
      a.x -= nx * over;
      a.y -= ny * over;
      a.vx -= nx * meets * 0.9;
      a.vy -= ny * meets * 0.9;
      if (b.isLoose) {
        b.vx += nx * meets * 0.9;
        b.vy += ny * meets * 0.9;
        b.jolt = 1;
      } else loosen(world, b, Math.atan2(ny, nx), Math.max(260, meets * 0.95), 0.4);
      tell(world, 'clash', (a.x + b.x) / 2, (a.y + b.y) / 2, { angle: Math.atan2(ny, nx), size: 1 });
    }
  }
}

/** You roll off a moon. Dash into it and it is on its way; one that glows hurts. */
function meetYou(world: World, moon: Moon): void {
  const { top } = world;
  if (top.down >= 0 || top.lift || moon.grown < 1) return;
  const [dx, dy] = [top.x - moon.x, top.y - moon.y];
  const away = Math.hypot(dx, dy) || 1;
  const over = MOON.r + MOVE.r - away;
  if (over <= 0) return;
  const [nx, ny] = [dx / away, dy / away];
  if (top.dashing > 0 || top.ram > 0) {
    if (moon.isLoose && moon.jolt > 0.5) return;
    const speed = top.ram > 0 ? MOON.byRam : MOON.byDash;
    loosen(world, moon, Math.atan2(top.vy, top.vx), speed);
    tell(world, 'clash', moon.x + nx * MOON.r, moon.y + ny * MOON.r, { angle: Math.atan2(ny, nx), size: 1 });
    if (top.ram > 0) return;
    // It takes your swing with it.
    top.dashing = 0;
    top.vx = nx * 300;
    top.vy = ny * 300;
    top.safe = Math.max(top.safe, 0.3);
    return;
  }
  if (moon.hot > 0 && hurtTop(world, moon.x, moon.y)) {
    moon.hot = 0;
    return;
  }
  top.x += nx * over;
  top.y += ny * over;
  const into = (top.vx - moon.vx) * nx + (top.vy - moon.vy) * ny;
  if (into >= 0) return;
  top.vx -= nx * into * 1.4;
  top.vy -= ny * into * 1.4;
}

/** One of yours meets a moon. True if that was all of it. */
export function strikeMoon(world: World, pool: Pool, shot: World['shots'][number]): boolean {
  const moon = pool.moons.find(
    (each) => each.grown >= 1 && Math.hypot(each.x - shot.x, each.y - shot.y) < MOON.r + shot.r,
  );
  if (!moon) return false;
  const isThrown = shot.kind === 'thrown';
  const angle = Math.atan2(shot.vy, shot.vx);
  const speed = isThrown ? MOON.byThrown : MOON.byBolt;
  moon.jolt = 1;
  if (moon.isLoose) {
    // A nudge on its way.
    moon.vx += Math.cos(angle) * speed * 0.22 * (isThrown ? 3 : 1);
    moon.vy += Math.sin(angle) * speed * 0.22 * (isThrown ? 3 : 1);
  } else {
    moon.holds -= isThrown ? MOON.thrown : MOON.bolt * FIGHT.boltHit;
    if (moon.holds <= 0) loosen(world, moon, angle, speed);
    else addToChain(world);
  }
  tell(world, 'arc-hit', shot.x, shot.y, {
    tint: moon.tint,
    angle: Math.atan2(shot.y - moon.y, shot.x - moon.x),
  });
  return true;
}
