// The Still's shield: three rings of porcelain, each turning against the next. Every arc is on a spring.
import { TAU, mod } from '../../math/index.ts';
import type { Vec } from '../../math/index.ts';
import type { Arc, Boss, Ring, World } from '../model/index.ts';
import { splash } from './paint.ts';
import { addToChain, tell } from './shared.ts';
import { goesThrough } from './hooks.ts';
import { guardsOf } from './road.ts';
import { hurtTop } from './hurt.ts';
import { drill, ramDamage, rebound } from './top.ts';
import { BOSS, MOVE } from './tuning.ts';

const ARC = TAU / BOSS.arcs;
/** Blue, violet, green, red, gold, in the order rings are born. */
const RING_TINTS = [3, 4, 2, 0, 1];

/** A new ring rises arc by arc, all the way round. */
function makeRing(id: number, tint: number): Ring {
  const arcs = Array.from({ length: BOSS.arcs }, (_, slot): Arc => {
    return { life: BOSS.arcLife, push: 0, pushSpeed: 0, grown: -0.07 * slot, sinceHit: 99 };
  });
  return { id, r: BOSS.r + BOSS.arcHalf, turn: 0, speed: 0, tint, arcs };
}

/** None to begin with. The more it is hurt, the more it hides. Hollows that still feed it add one each. */
export function ringsWanted({ wounds, life, mood }: Boss, guards = 0): number {
  if (mood === 'asleep' || mood === 'drinking' || mood === 'reeling' || mood === 'freed') return 0;
  const own = wounds ? wounds + 1 : life <= BOSS.lifePerWound[0]! - BOSS.firstRing ? 1 : 0;
  return Math.min(BOSS.ringRadii.length, own + guards);
}

export function updateRings(world: World, dt: number): void {
  const { boss } = world;
  if (boss.wounds >= BOSS.wounds) return;
  growRing(world, dt);
  turnRings(world, dt);
  boss.rings.forEach((ring, place) => {
    // After its one replacement, a completely broken circle stays open for this wound.
    if (ring.arcs.every((arc) => arc.life <= 0)) return;
    const pace = boss.isBare ? BOSS.openTurn : 1 + 0.35 * boss.wounds;
    const speed = BOSS.ringSpeeds[place]! * boss.way * pace;
    ring.speed += (speed - ring.speed) * (1 - Math.exp(-7 * dt));
    ring.turn = mod(ring.turn + ring.speed * dt, TAU);
    // Subtle living breath on each ring, quicker as the Still grows frightened.
    const breath = 5 * Math.sin(world.time * (1.3 + 0.45 * boss.wounds) + place * 1.9);
    ring.r += (BOSS.ringRadii[place]! + breath - ring.r) * (1 - Math.exp(-4 * dt));
    ring.arcs.forEach((arc, slot) => {
      arc.sinceHit += dt;
      arc.pushSpeed += (-arc.push * 420 - arc.pushSpeed * 9) * dt;
      arc.push += arc.pushSpeed * dt;
      if (arc.life > 0) arc.grown = Math.min(1, arc.grown + dt * 1.9);
      else if (arc.sinceHit > BOSS.regrow && boss.mood !== 'freed') {
        Object.assign(arc, { life: BOSS.arcLife, grown: 0 });
        const at = arcMiddle(boss, ring, slot);
        tell(world, 'arc-grow', at.x, at.y, { ring: place, slot });
      }
    });
  });
  touchTop(world);
}

/** A new ring is born round its heart and pushes the others outward, after a warning. It shoves you out of its way. */
function growRing(world: World, dt: number): void {
  const { boss, top } = world;
  if (boss.rings.length < ringsWanted(boss, guardsOf(world)) && boss.growIn < 0) {
    boss.growIn = BOSS.ringWarn;
    tell(world, 'ring-warn', boss.x, boss.y, { size: BOSS.ringRadii[boss.rings.length]! });
  }
  const isYoung = boss.rings.some(({ arcs }) => arcs.some(({ life, grown }) => life > 0 && grown < 0.6));
  if (boss.growIn < 0 && !isYoung) return;
  const away = Math.hypot(top.x - boss.x, top.y - boss.y) || 1;
  const least = BOSS.ringRadii[Math.max(0, boss.rings.length - (boss.growIn < 0 ? 1 : 0))] ?? 0;
  if (
    top.down < 0 &&
    top.ram <= 0 &&
    away < least + BOSS.arcHalf + MOVE.r + 8 &&
    isWholeOutside(boss, away)
  ) {
    const [nx, ny] = [(top.x - boss.x) / away, (top.y - boss.y) / away];
    const slow = 640 - (top.vx * nx + top.vy * ny);
    if (slow > 0) [top.vx, top.vy] = [top.vx + nx * slow, top.vy + ny * slow];
  }
  if (boss.growIn < 0) return;
  boss.growIn -= dt;
  if (boss.growIn > 0) return;
  boss.growIn = -1;
  // Each its own colour, never the same as its neighbour.
  boss.rings.unshift(makeRing(world.nextId++, RING_TINTS[boss.born++ % RING_TINTS.length]!));
  tell(world, 'ring-grow', boss.x, boss.y, { size: BOSS.ringRadii[0]! });
}

/** Nothing solid lies between a point this far out and the open. */
const isWholeOutside = (boss: Boss, away: number): boolean =>
  boss.rings.every((ring) => ring.r < away || ring.arcs.every(({ life, grown }) => life <= 0 || grown < 0.5));

/** From its first wound on, every so often the whole shield stops and goes the other way. */
function turnRings(world: World, dt: number): void {
  const { boss } = world;
  if (!boss.wounds || !boss.rings.length || boss.mood === 'freed') return;
  // Never reverse the shield right in the middle of a blast so gaps stay fair.
  if (boss.mood === 'blasting' || (boss.mood === 'warning' && boss.act === 'blast')) return;
  const before = boss.turnIn;
  boss.turnIn -= dt;
  if (before > BOSS.turnWarn && boss.turnIn <= BOSS.turnWarn) tell(world, 'rings-warn', boss.x, boss.y);
  if (boss.turnIn > 0) return;
  boss.turnIn = BOSS.turnEvery;
  boss.way = boss.way === 1 ? -1 : 1;
  tell(world, 'rings-turn', boss.x, boss.y);
}

export function arcMiddle(boss: Boss, ring: Ring, slot: number): Vec {
  const angle = ring.turn + (slot + 0.5) * ARC;
  const r = ring.r + ring.arcs[slot]!.push;
  return { x: boss.x + Math.cos(angle) * r, y: boss.y + Math.sin(angle) * r };
}

/** The arc at a point, if one stands there. */
export function arcAt(
  boss: Boss,
  x: number,
  y: number,
  r: number,
): { ring: Ring; place: number; slot: number } | undefined {
  const dx = x - boss.x;
  const dy = y - boss.y;
  const away = Math.hypot(dx, dy);
  for (let place = boss.rings.length - 1; place >= 0; place--) {
    const ring = boss.rings[place]!;
    if (Math.abs(away - ring.r) > BOSS.arcHalf + r) continue;
    const slot = Math.floor(mod(Math.atan2(dy, dx) - ring.turn, TAU) / ARC);
    if (ring.arcs[slot]!.life > 0 && ring.arcs[slot]!.grown > 0.5) return { ring, place, slot };
  }
  return undefined;
}

export function hitArc(world: World, place: number, slot: number, damage: number): void {
  const { boss } = world;
  const ring = boss.rings[place]!;
  const arc = ring.arcs[slot]!;
  const at = arcMiddle(boss, ring, slot);
  arc.life = Math.max(0, arc.life - damage);
  arc.pushSpeed -= 130 * damage;
  // Ripple a smaller spring shudder into the two neighbouring arcs.
  for (const side of [-1, 1]) {
    const neighbour = ring.arcs[(slot + side + BOSS.arcs) % BOSS.arcs]!;
    if (neighbour.life > 0) neighbour.pushSpeed -= 35 * damage;
  }
  arc.sinceHit = 0;
  addToChain(world);
  const more = {
    ring: place,
    slot,
    n: arc.life,
    tint: ring.tint,
    angle: Math.atan2(at.y - boss.y, at.x - boss.x),
  };
  if (arc.life > 0) {
    tell(world, arc.life === BOSS.arcLife - 1 ? 'arc-crack' : 'arc-hit', at.x, at.y, more);
    return;
  }
  tell(world, 'arc-burst', at.x, at.y, more);
  splash(world, at.x, at.y, 135, ring.tint);
  if (ring.arcs.every(({ life }) => life <= 0)) loseRing(world, place);
}

/** As in Star Castle: lose the outermost whole ring and the others move out, and a new one grows in the middle. */
function loseRing(world: World, place: number): void {
  const { boss } = world;
  tell(world, 'ring-gone', boss.x, boss.y, { ring: place, size: boss.rings[place]!.r });
  splash(world, boss.x, boss.y, boss.rings[place]!.r + 130);
  if (place !== boss.rings.length - 1 || !boss.hasSpare) return;
  boss.hasSpare = false;
  boss.rings.pop();
  boss.buds.length = 0; // Buds belong to the lost ring, never to the one behind it.
}

/** Nothing whole stands between it and a point. */
export function hasClearLine({ boss }: World, to: Vec): boolean {
  const angle = Math.atan2(to.y - boss.y, to.x - boss.x);
  return boss.rings.every((ring) => {
    const slot = Math.floor(mod(angle - ring.turn, TAU) / ARC);
    return ring.arcs[slot]!.life <= 0;
  });
}

/** You bounce off it. Ram it hard and it feels that too. */
function touchTop(world: World): void {
  const { top, boss } = world;
  if (top.down >= 0 || boss.mood === 'freed') return;
  const hit = arcAt(boss, top.x, top.y, MOVE.r);
  if (!hit) return;
  const dx = top.x - boss.x;
  const dy = top.y - boss.y;
  const away = Math.hypot(dx, dy) || 1;
  const side = away >= hit.ring.r ? 1 : -1;
  const [nx, ny] = [(dx / away) * side, (dy / away) * side];
  const into = -(top.vx * nx + top.vy * ny);
  // A charged slingshot drills through the piece it breaks. A plain dash still rebounds.
  if (into > 0 && top.dashing > 0) {
    hitArc(world, hit.place, hit.slot, 2);
    if (drill(top)) return;
    if (goesThrough(world)) {
      top.dashRest = 0;
      tell(world, 'charm-act', top.x, top.y, { charm: 'needle', angle: Math.atan2(top.vy, top.vx) });
      return;
    }
    if (top.ram > 0) top.ram = top.dashing = 0;
  }
  const clear = hit.ring.r + side * (BOSS.arcHalf + MOVE.r + 1);
  top.x = boss.x + (dx / away) * clear;
  top.y = boss.y + (dy / away) * clear;
  if (into <= 0) return;
  top.vx += nx * into * 1.7;
  top.vy += ny * into * 1.7;
  if (top.dashing <= 0 && into > 200) tell(world, 'wall', top.x, top.y, { size: Math.min(1, into / 700) });
}

/** The organ itself is hard and hot, unless you come in loaded. Says how hard you struck it. */
export function touchBoss(world: World): number {
  const { top, boss } = world;
  if (boss.mood === 'freed' || top.down >= 0) return 0;
  const away = Math.hypot(top.x - boss.x, top.y - boss.y) || 1;
  const over = boss.r + MOVE.r - away;
  if (over <= 0) return 0;
  const isRam = top.ram > 0 && (top.x - boss.x) * top.vx + (top.y - boss.y) * top.vy < 0;
  top.x += ((top.x - boss.x) / away) * over;
  top.y += ((top.y - boss.y) / away) * over;
  if (!isRam) {
    hurtTop(world, boss.x, boss.y);
    return 0;
  }
  const damage = ramDamage(top);
  rebound(world, damage);
  return damage;
}
