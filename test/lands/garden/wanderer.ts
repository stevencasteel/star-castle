// Plays the whole garden honestly: it sees what you see, pushes one of eight directions and needs a moment to react.
// The skilled one knows what flowers and winds are for. The newcomer runs at things, shoots, and finds out by accident.
// The lazy one is a newcomer who never does anything but walk and shoot.
import type { Foe, Intent, World } from '../../../src/engine/model/index.ts';
import { NO_INTENT, outside } from '../../../src/engine/model/index.ts';
import { Game, HOLLOW, TICK } from '../../../src/engine/sim/index.ts';
import { CUP, GARDEN, SNEEZER, blowAt, mindOf, toysOf } from '../../../src/lands/garden/sim/index.ts';
import type { Cup } from '../../../src/lands/garden/sim/index.ts';

export type Hands = 'skilled' | 'newcomer' | 'lazy';
type Vec = { x: number; y: number };

const CELL = 40;
const { bounds, hollows, start } = GARDEN.land;
const WIDE = Math.ceil((bounds.x1 - bounds.x0) / CELL);
const HIGH = Math.ceil((bounds.y1 - bounds.y0) / CELL);
let floor: Uint8Array | undefined;
const fields = new Map<string, Float64Array>();

/** How far every place is from a goal on foot, never through a hedge. */
function field(goal: Vec): Float64Array {
  const name = `${goal.x},${goal.y}`;
  const known = fields.get(name);
  if (known) return known;
  floor ??= Uint8Array.from({ length: WIDE * HIGH }, (_, i) =>
    outside(bounds.x0 + (i % WIDE) * CELL, bounds.y0 + Math.floor(i / WIDE) * CELL) < -46 ? 1 : 0,
  );
  const far = new Float64Array(WIDE * HIGH).fill(Infinity);
  const begin = cellOf(goal);
  far[begin] = 0;
  let edge = [begin];
  while (edge.length) {
    const next: number[] = [];
    for (const at of edge)
      for (const [dx, dy] of STEPS) {
        const to = at + dx + dy * WIDE;
        if (!floor[to]) continue;
        const cost = far[at]! + Math.hypot(dx, dy) * CELL;
        if (cost < far[to]! - 0.01) {
          far[to] = cost;
          next.push(to);
        }
      }
    edge = next;
  }
  fields.set(name, far);
  return far;
}
const STEPS = [-1, 0, 1]
  .flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy] as const))
  .filter(([a, b]) => a || b);
const cellOf = ({ x, y }: Vec): number =>
  Math.round((x - bounds.x0) / CELL) + Math.round((y - bounds.y0) / CELL) * WIDE;

/** Real hands press one of eight directions. */
function toward(x: number, y: number): Vec {
  const eighth = Math.round(Math.atan2(y, x) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: Math.cos(eighth), y: Math.sin(eighth) };
}

const isOpenWalk = (a: Vec, b: Vec): boolean => {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 50);
  for (let i = 1; i < steps; i++)
    if (outside(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps) > -30) return false;
  return true;
};

export class Wanderer {
  private readonly isGood: boolean;
  private seed: number;
  private reactAt = 0;
  private side = 1;
  private last: Intent = NO_INTENT;
  /** Bored of one thief for a while. */
  private bored = new Map<number, number>();
  private target?: { id: number; since: number };
  /** Whether this time, while the Bud is shut, those red flowers look worth a try. */
  private tries = { cycle: -1, isKeen: false };

  private readonly isLazy: boolean;

  /** Hollows it runs past. */
  private readonly skips: readonly number[];

  constructor(hands: Hands, seed: number, skips: readonly number[] = []) {
    this.skips = skips;
    this.isLazy = hands === 'lazy';
    this.isGood = hands === 'skilled';
    this.seed = seed * 7919 + 13;
  }

  private random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2 ** 32;
  }

  play(world: World): Intent {
    const { top } = world;
    if (top.down >= 0 || world.thrown >= 0 || world.phase !== 'play') return NO_INTENT;
    if (world.time < this.reactAt) return { ...this.last, dash: false };
    this.reactAt = world.time + (this.isGood ? 0.1 : 0.24) + this.random() * (this.isGood ? 0.04 : 0.16);
    if (this.random() < 0.05) this.side = -this.side;
    this.last = this.decide(world);
    if (this.isLazy) this.last = { ...this.last, shoot: true, hold: false, dash: false };
    return this.last;
  }

  private walk({ top }: World, goal: Vec): Vec {
    const far = field(goal);
    const from = cellOf(top);
    let [best, at] = [Infinity, from];
    // Looks a little ahead, and cuts corners it can see round.
    for (let dy = -6; dy <= 6; dy++)
      for (let dx = -6; dx <= 6; dx++) {
        const to = from + dx + dy * WIDE;
        const cost = (far[to] ?? Infinity) + Math.hypot(dx, dy) * CELL * 0.9;
        if (cost >= best) continue;
        const place = { x: bounds.x0 + (to % WIDE) * CELL, y: bounds.y0 + Math.floor(to / WIDE) * CELL };
        if (!isOpenWalk(top, place)) continue;
        [best, at] = [cost, to];
      }
    const x = bounds.x0 + (at % WIDE) * CELL - top.x;
    const y = bounds.y0 + Math.floor(at / WIDE) * CELL - top.y;
    return Math.hypot(x, y) < 20 ? toward(goal.x - top.x, goal.y - top.y) : toward(x, y);
  }

  private decide(world: World): Intent {
    const { top, shots, foes } = world;
    const { isGood } = this;
    const far = (p: Vec): number => Math.hypot(p.x - top.x, p.y - top.y);
    const toys = toysOf(world);
    if (Math.hypot(top.x, top.y) < 830) return this.fight(world);

    const which = hollows.findIndex((_, i) => world.clearedAt[i]! < 0 && !this.skips.includes(i));
    const middle = which >= 0 ? hollows[which]! : { x: 0, y: 0 };
    const isIn = which >= 0 && far(middle) < HOLLOW.r;

    if (toys.flight) {
      // Up in the air: steer to somebody, and dive on them.
      const below = foes.filter((foe) => foe.life > 0 && foe.kind !== 'kite');
      const prey = below.sort((a, b) => far(a) - far(b))[0];
      if (!prey || far(prey) > 520) return { ...NO_INTENT, ...toward(top.vx, top.vy) };
      const dash = isGood
        ? Math.hypot(prey.x - top.x - top.vx * CUP.dive, prey.y - top.y - top.vy * CUP.dive) < 170
        : this.random() < 0.12;
      return { ...NO_INTENT, ...toward(prey.x - top.x, prey.y - top.y), dash };
    }
    const held = toys.cups.find((cup) => cup.held >= 0);
    if (held && isGood) {
      const prey = foes
        .filter((foe) => foe.life > 0 && foe.kind !== 'kite')
        .sort((a, b) => Math.hypot(a.x - held.x, a.y - held.y) - Math.hypot(b.x - held.x, b.y - held.y))
        .find((foe) => Math.hypot(foe.x - held.x, foe.y - held.y) > CUP.helpNear);
      if (prey && Math.hypot(prey.x - held.x, prey.y - held.y) < CUP.helpFar)
        return { ...NO_INTENT, ...toward(prey.x - held.x, prey.y - held.y) };
    }
    const isComing = shots.some(
      (shot) =>
        (shot.kind === 'pellet' || shot.kind === 'mote') &&
        far(shot) < (isGood ? 220 : 170) &&
        (isGood || this.random() < 0.45),
    );
    const puffs = foes.find(
      (foe) => foe.kind === 'sneezer' && foe.mood === 'warning' && far(foe) < SNEEZER.blows + 30,
    );
    const charger = foes.find(
      (foe) =>
        far(foe) < 380 &&
        (foe.mood === 'charging' || (foe.mood === 'warning' && foe.kind !== 'pod' && foe.kind !== 'kite')) &&
        foe.kind !== 'sneezer',
    );
    const near = foes.filter(
      (foe) =>
        foe.life > 0 &&
        foe.does !== 'run' &&
        (isIn || !this.skips.length) &&
        (this.bored.get(foe.id) ?? 0) < world.time &&
        (isIn ? Math.hypot(foe.home.x - middle.x, foe.home.y - middle.y) < HOLLOW.r : far(foe) < 420) &&
        (isIn || isOpenWalk(top, foe)),
    );
    const target = near.sort((a, b) => far(a) - far(b))[0];
    if (target?.id !== this.target?.id) this.target = target && { id: target.id, since: world.time };
    else if (target && world.time - this.target!.since > (isIn ? 14 : 5))
      this.bored.set(target.id, world.time + (isIn ? 5 : 60));
    if (!target) return { ...NO_INTENT, ...this.walk(world, middle), hold: isComing };
    const [dx, dy] = [target.x - top.x, target.y - top.y];
    const away = Math.hypot(dx, dy);
    if (isComing) return { ...NO_INTENT, ...toward(dx, dy), hold: true };
    if (isGood && puffs && !top.held) {
      if (far(puffs) > 240 || puffs.since < 0.4)
        return { ...NO_INTENT, ...toward(top.x - puffs.x, top.y - puffs.y), shoot: true };
    }
    if (charger && isGood) {
      const at = Math.atan2(top.y - charger.y, top.x - charger.x) + this.side * 1.35;
      return { ...NO_INTENT, ...toward(Math.cos(at), Math.sin(at)), shoot: true };
    }
    if (isGood) {
      const clever = this.useToy(world, target, away, isIn ? middle : undefined);
      if (clever) return clever;
    }
    const isOpening =
      target.mood === 'dizzy' || (isGood && target.kind !== 'pod' && target.kind !== 'sneezer');
    if (away < (isGood ? 230 : 170) && isOpening && top.dashRest <= 0 && this.random() < (isGood ? 0.8 : 0.3))
      return { ...NO_INTENT, ...toward(dx, dy), dash: true, shoot: true };
    const seen = isOpenWalk(top, target);
    if (!seen) return { ...NO_INTENT, ...this.walk(world, target), shoot: true };
    if (isGood && away < 150)
      return { ...NO_INTENT, ...toward(-dy * this.side - dx, dx * this.side - dy), shoot: true };
    const lean = isGood && away < 420 ? 0.6 * this.side : 0;
    return { ...NO_INTENT, ...toward(dx - dy * lean, dy + dx * lean), shoot: true };
  }

  /** Flowers for what only bursts from above, winds for what hangs in them. */
  private useToy(world: World, target: Foe, away: number, middle?: Vec): Intent | undefined {
    const { top } = world;
    const toys = toysOf(world);
    if (target.kind === 'kite') {
      const wind = toys.winds[mindOf(toys, target.id).wind];
      if (!wind) return undefined;
      const blow = blowAt(wind, top.x, top.y);
      if (blow) return { ...NO_INTENT, ...toward(target.x - top.x, target.y - top.y), shoot: true };
      const way = wind.points.reduce((a, b) =>
        Math.hypot(b.x - top.x, b.y - top.y) < Math.hypot(a.x - top.x, a.y - top.y) ? b : a,
      );
      return { ...NO_INTENT, ...toward(way.x - top.x, way.y - top.y) };
    }
    if (target.mood === 'dizzy' || (target.kind !== 'sneezer' && away < 420)) return undefined;
    const reach = (cup: Cup): number => Math.hypot(cup.x - top.x, cup.y - top.y) + (cup.rest > 0 ? 300 : 0);
    const cup = toys.cups
      .filter(
        (cup) =>
          cup.isOpen &&
          Math.hypot(cup.x - target.x, cup.y - target.y) < CUP.helpFar &&
          Math.hypot(cup.x - target.x, cup.y - target.y) > CUP.helpNear &&
          reach(cup) < 900 &&
          (!middle || Math.hypot(cup.x - middle.x, cup.y - middle.y) < HOLLOW.r),
      )
      .sort((a, b) => reach(a) - reach(b))[0];
    if (!cup) return undefined;
    const seen = isOpenWalk(top, cup);
    return {
      ...NO_INTENT,
      ...(seen ? toward(cup.x - top.x, cup.y - top.y) : this.walk(world, cup)),
      shoot: true,
    };
  }

  /** The Bud. The newcomer stands about and shoots at whatever shows. */
  private fight(world: World): Intent {
    const { top, shots, boss } = world;
    const away = Math.hypot(top.x, top.y) || 1;
    const [nx, ny] = [top.x / away, top.y / away];
    const toys = toysOf(world);
    const wants = this.isGood ? 500 : 560;
    const out = Math.max(-1, Math.min(1, (wants - away) / 60));
    const isNear = shots.some(
      ({ kind, x, y }) =>
        (kind === 'pellet' || kind === 'mote') &&
        Math.hypot(x - top.x, y - top.y) < (this.isGood ? 190 : 150),
    );
    if (toys.flight) return { ...NO_INTENT, ...toward(-top.x, -top.y), dash: this.isGood && away < 190 };
    if (toys.cups.some(({ held }) => held >= 0)) return { ...NO_INTENT, ...toward(-top.x, -top.y) };
    const cup = toys.cups
      .filter((it) => it.isRim && it.isOpen && it.rest <= 0)
      .sort((a, b) => Math.hypot(a.x - top.x, a.y - top.y) - Math.hypot(b.x - top.x, b.y - top.y))[0];
    // The newcomer tries one now and then: they stand open whenever there is nothing else to do.
    const cycle = cup ? this.tries.cycle : -1;
    if (cup && cycle < 0) this.tries = { cycle: world.time, isKeen: this.isGood || this.random() < 0.4 };
    if (!cup) this.tries.cycle = -1;
    const near = cup ? Math.hypot(cup.x - top.x, cup.y - top.y) : Infinity;
    if (cup && this.tries.isKeen && boss.mood === 'awake' && near < (this.isGood ? 330 : 420) && !isNear)
      return { ...NO_INTENT, ...toward(cup.x - top.x, cup.y - top.y), shoot: true };
    const canRam = this.isGood && top.charge > 1 && !isNear;
    if (canRam && boss.mood !== 'asleep' && boss.mood !== 'freed')
      return { ...NO_INTENT, ...toward(-top.x, -top.y), dash: true };
    const hold = isNear || (top.held > 0 && boss.mood !== 'warning' && this.random() < 0.7);
    return {
      ...NO_INTENT,
      ...toward(nx * out - ny * 0.75 * this.side, ny * out + nx * 0.75 * this.side),
      shoot: !hold,
      hold,
    };
  }
}

export interface Walkthrough {
  wonAt: number;
  hurts: number;
  topples: number;
  /** When each hollow was won, and when the Bud woke. */
  hollows: number[];
  woke: number;
  /** How often each thing happened. */
  counts: Record<string, number>;
  /** The longest time in which it went nowhere. */
  stuck: number;
  spots: string[];
  game: Game;
}

export function walkThrough(hands: Hands, seed: number, seconds: number): Walkthrough {
  const game = new Game(seed, GARDEN);
  game.start();
  const { world } = game;
  const bot = new Wanderer(hands, seed);
  const result: Walkthrough = {
    wonAt: -1,
    hurts: 0,
    topples: 0,
    hollows: [],
    woke: -1,
    counts: {},
    stuck: 0,
    spots: [],
    game,
  };
  let [x, y, since] = [start.x, start.y, 0];
  while (world.time < seconds && result.wonAt < 0) {
    game.tick(bot.play(world));
    since += TICK;
    if (Math.hypot(world.top.x - x, world.top.y - y) > 60) [x, y, since] = [world.top.x, world.top.y, 0];
    result.stuck = Math.max(result.stuck, since);
    for (const event of game.takeEvents()) {
      const { type } = event;
      result.counts[type] = (result.counts[type] ?? 0) + 1;
      if (type === 'hurt') {
        result.hurts++;
        result.spots.push(`${Math.round(event.x)},${Math.round(event.y)}`);
      }
      if (type === 'topple') result.topples++;
      if (type === 'hollow') result.hollows.push(Math.round(world.time));
      if (type === 'boss-wake') result.woke = Math.round(world.time);
      if (type === 'boss-freed') result.wonAt = world.time;
    }
  }
  return result;
}
