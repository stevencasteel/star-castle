// The road matters. The thieves of a hollow that is still theirs go on sending its colour to the creature, and it wakes with
// one guard more for each of them. A hollow that is yours sends its colour to you instead: when the creature wakes, a spring
// comes up for it at the rim of the bowl. Once, it throws you over everything onto the creature's head.
// Nothing is ever closed: whoever runs past gets a harder fight, and may still go back and win one.
import type { World } from '../model/index.ts';
import { HOLLOWS } from '../model/index.ts';
import type { Creature } from './country.ts';
import { HERE } from './country.ts';
import { splash } from './paint.ts';
import { tell } from './shared.ts';
import { BOSS, FIGHT, MOVE, ROAD } from './tuning.ts';

/** A spring at the rim, in the colour of the hollow that sent it. */
export interface Help {
  which: number;
  x: number;
  y: number;
  /** Seconds since it was sent, or since it threw you. */
  age: number;
  isSpent: boolean;
}
/** A mouthful of colour on its way over the floor of the bowl, from the rim to the creature. */
export interface Morsel {
  which: number;
  x: number;
  y: number;
  /** How far it still is from the middle. */
  away: number;
}
export interface Road {
  /** world.time at which its colour leapt ahead of you, for each hollow you ran past, or -1. */
  passedAt: number[];
  helps: Help[];
  /** Which of them has thrown you, while you are in the air, or -1. */
  riding: number;
  morsels: Morsel[];
  /** Seconds until the next one, and how many have come since the creature was last wounded. */
  nextIn: number;
  sent: number;
  wounds: number;
}

const all = new WeakMap<World, Road>();
export function roadOf(world: World): Road {
  let road = all.get(world);
  if (!road) {
    road = {
      passedAt: HOLLOWS.map(() => -1),
      helps: [],
      riding: -1,
      morsels: [],
      nextIn: ROAD.firstMorsel,
      sent: 0,
      wounds: 0,
    };
    all.set(world, road);
  }
  return road;
}

/** Whether this is a way through a land at all: not a creature by itself, nor a place with rounds. */
const hasRoad = ({ way }: World): boolean => way !== 'creature' && !HERE.waiting;

/** The thieves of this hollow are still sending its colour on. */
export const isFeeding = (world: World, which: number): boolean =>
  hasRoad(world) && world.clearedAt[which]! < 0 && world.boss.mood !== 'freed';

/** How many guards more than its own the creature has. */
export const guardsOf = (world: World): number =>
  HOLLOWS.reduce((sum, _, which) => sum + Number(isFeeding(world, which)), 0);

export function updateRoad(world: World, creature: Creature, dt: number): void {
  if (!hasRoad(world)) return;
  const { boss, top } = world;
  const road = roadOf(world);
  HOLLOWS.forEach((hollow, i) => {
    if (road.passedAt[i]! >= 0 || !isFeeding(world, i) || top.down >= 0) return;
    // You are out of it, on the side where the creature is.
    const isPast = Math.hypot(top.x, top.y) < Math.hypot(hollow.x, hollow.y) - ROAD.past;
    if (!isPast) return;
    road.passedAt[i] = world.time;
    tell(world, 'feed', hollow.x, hollow.y, { n: i });
  });
  feedIt(world, road, dt);
  if (road.riding >= 0) return land(world, road, creature);
  if (boss.mood === 'asleep' || boss.mood === 'drinking' || !creature.startled) return;
  const isOver = boss.mood === 'freed' || boss.wounds > 2;
  HOLLOWS.forEach((_, which) => {
    if (isOver || world.clearedAt[which]! < 0 || road.helps.some((help) => help.which === which)) return;
    const angle = ROAD.at[which % ROAD.at.length]!;
    const [x, y] = [Math.cos(angle) * ROAD.r, Math.sin(angle) * ROAD.r];
    road.helps.push({ which, x, y, age: -ROAD.waits - ROAD.apart * road.helps.length, isSpent: false });
  });
  for (const help of road.helps) {
    const before = help.age;
    help.age += dt;
    if (help.isSpent) continue;
    if (before < 0 && help.age >= 0) tell(world, 'help-rise', help.x, help.y, { n: help.which });
    if (help.age < ROAD.rises || isOver || boss.mood === 'reeling') continue;
    if (top.down >= 0 || top.lift > 0 || Math.hypot(top.x - help.x, top.y - help.y) > ROAD.pad) continue;
    const [nx, ny] = [help.x / ROAD.r, help.y / ROAD.r];
    const near = boss.r + MOVE.r + 4;
    world.thrown = 0;
    world.flight = {
      from: { x: help.x, y: help.y },
      to: { x: nx * near, y: ny * near },
      lasts: ROAD.flight,
      rolls: { x: nx, y: ny },
    };
    Object.assign(top, { x: help.x, y: help.y, vx: 0, vy: 0, groove: -1 });
    Object.assign(top, { dashing: 0, ram: 0, isOpen: false });
    Object.assign(help, { isSpent: true, age: 0 });
    road.riding = help.which;
    tell(world, 'help', help.x, help.y, { n: help.which, angle: Math.atan2(-ny, -nx), size: 1 });
    return;
  }
}

/** Mouthfuls roll in, by turns from every hollow that is still theirs. What it swallows makes it whole again. Roll into one
 * on its way and that colour is free: it gives you a push. Only so many come, so nobody ever fights without end. */
function feedIt(world: World, road: Road, dt: number): void {
  const { boss, top } = world;
  if (boss.wounds !== road.wounds)
    Object.assign(road, { wounds: boss.wounds, sent: 0, nextIn: ROAD.firstMorsel });
  const theirs = HOLLOWS.flatMap((_, i) => (isFeeding(world, i) ? [i] : []));
  const isOff = ['asleep', 'drinking', 'reeling', 'freed'].includes(boss.mood);
  if (!isOff && theirs.length && road.sent < ROAD.morsels * theirs.length) {
    road.nextIn -= dt;
    if (road.nextIn <= 0) {
      const which = theirs[road.sent % theirs.length]!;
      const angle = ROAD.at[which % ROAD.at.length]!;
      const away = ROAD.r + 40;
      road.morsels.push({ which, away, x: Math.cos(angle) * away, y: Math.sin(angle) * away });
      road.sent++;
      road.nextIn = ROAD.every / theirs.length;
      tell(world, 'morsel', Math.cos(angle) * away, Math.sin(angle) * away, { n: which });
    }
  }
  for (const morsel of road.morsels) {
    const angle = ROAD.at[morsel.which % ROAD.at.length]!;
    if (boss.mood !== 'reeling') morsel.away -= ROAD.rolls * dt;
    Object.assign(morsel, { x: Math.cos(angle) * morsel.away, y: Math.sin(angle) * morsel.away });
    const isYours =
      top.down < 0 && world.thrown < 0 && Math.hypot(top.x - morsel.x, top.y - morsel.y) < ROAD.catches;
    if (isYours || boss.mood === 'freed') {
      morsel.away = -1;
      if (!isYours) continue;
      splash(world, morsel.x, morsel.y, ROAD.frees, morsel.which);
      top.spin = Math.min(1, top.spin + ROAD.spins);
      top.dashRest = 0;
      tell(world, 'morsel-free', morsel.x, morsel.y, { n: morsel.which, tint: morsel.which });
    } else if (morsel.away < boss.r) {
      morsel.away = -1;
      const most = BOSS.lifePerWound[Math.min(boss.wounds, 2)]!;
      boss.life = Math.max(boss.life, Math.min(most, boss.life + ROAD.heals));
      tell(world, 'swallow', morsel.x, morsel.y, { n: morsel.which, tint: morsel.which });
    }
  }
  road.morsels = road.morsels.filter(({ away }) => away >= 0);
}

/** Down on its head. It gets a fright, and you get what this hollow has for you: your blades, both hands full, or a ram. */
function land(world: World, road: Road, creature: Creature): void {
  const { top } = world;
  const which = road.riding;
  road.riding = -1;
  creature.startled?.(which);
  if (which === 0) {
    if (top.blades.includes(false)) {
      top.blades.fill(true);
      world.loose.length = 0;
      tell(world, 'blade-back', top.x, top.y, { n: top.blades.length });
    }
  } else if (which === 1) {
    top.held = FIGHT.mostHeld;
    tell(world, 'catch', top.x, top.y, { n: top.held });
  } else {
    top.charge = 1 + ROAD.loaded;
    top.dashRest = 0;
    tell(world, 'charged', top.x, top.y);
  }
}
