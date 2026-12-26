// Somebody who plays the Loom with a plan: finds the way, uses the silk, reads the ground. `skill` 1 is good, 0 is new to it:
// reacts late, forgets to dodge, and mostly shoots.
import { TAU, clamp, mod, shortestTurn } from '../../../src/math/index.ts';
import type { Vec } from '../../../src/math/index.ts';
import type { Foe, Intent, World } from '../../../src/engine/model/index.ts';
import { HOLLOWS, outside } from '../../../src/engine/model/index.ts';
import type { Game } from '../../../src/engine/sim/index.ts';
import { HOLLOW, thievesIn } from '../../../src/engine/sim/index.ts';
import { LOOM_LAND, WEAVER, drawnOf, lengthOf, riderOf, silkOf } from '../../../src/lands/loom/sim/index.ts';
import type { Thread, Weaver } from '../../../src/lands/loom/sim/index.ts';

const STEP = 64;
interface Nav {
  columns: number;
  rows: number;
  open: Uint8Array;
}
let nav: Nav | undefined;
function navHere(): Nav {
  if (nav) return nav;
  const { x0, x1, y0, y1 } = LOOM_LAND.bounds;
  const [columns, rows] = [Math.ceil((x1 - x0) / STEP), Math.ceil((y1 - y0) / STEP)];
  const open = new Uint8Array(columns * rows);
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++)
      if (outside(x0 + column * STEP, y0 + row * STEP) < -44) open[row * columns + column] = 1;
  return (nav = { columns, rows, open });
}

const fields = new Map<string, Int32Array>();
/** How many squares it is from everywhere to a place. */
function fieldTo(to: Vec): Int32Array {
  const { columns, rows, open } = navHere();
  const { x0, y0 } = LOOM_LAND.bounds;
  const start = Math.round((to.y - y0) / STEP) * columns + Math.round((to.x - x0) / STEP);
  const key = String(start);
  let far = fields.get(key);
  if (far) return far;
  far = new Int32Array(columns * rows).fill(1e6);
  far[start] = 0;
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]!;
    for (const next of [here - 1, here + 1, here - columns, here + columns])
      if (open[next] && far[next]! > far[here]! + 1) {
        far[next] = far[here]! + 1;
        queue.push(next);
      }
  }
  fields.set(key, far);
  return far;
}

/** Which way to run to get there, round the corners. */
export function wayTo(from: Vec, to: Vec): Vec {
  const direct = { x: to.x - from.x, y: to.y - from.y };
  const away = Math.hypot(direct.x, direct.y) || 1;
  let isClear = true;
  for (let far = 60; far < away; far += 60)
    if (outside(from.x + (direct.x / away) * far, from.y + (direct.y / away) * far) > -40) isClear = false;
  if (isClear) return { x: direct.x / away, y: direct.y / away };
  const { columns } = navHere();
  const { x0, y0 } = LOOM_LAND.bounds;
  const far = fieldTo(to);
  const [column, row] = [Math.round((from.x - x0) / STEP), Math.round((from.y - y0) / STEP)];
  let best = { x: direct.x / away, y: direct.y / away };
  let least = 1e6;
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++) {
      const cost = far[(row + dy) * columns + column + dx] ?? 1e6;
      if (cost + Math.hypot(dx, dy) * 0.3 >= least || !(dx || dy)) continue;
      const long = Math.hypot(dx, dy);
      [best, least] = [{ x: dx / long, y: dy / long }, cost + long * 0.3];
    }
  return best;
}

export class Bot {
  private readonly skill: number;
  private seed: number;
  /** What it saw a moment ago, for slow hands. */
  private wait = 0;
  private strafe = 1;
  private strafeFor = 0;
  /** What it did, by name, in seconds. */
  readonly did: Record<string, number> = {};
  private stuck = 0;
  private last: Vec = { x: 0, y: 0 };
  private shake = 0;
  private detour: Vec = { x: 0, y: 0 };
  private detourFor = 0;
  private into = 0;

  /** Hollows it runs past. */
  private readonly skips: readonly number[];

  constructor(skill = 1, seed = 1, skips: readonly number[] = []) {
    this.skips = skips;
    this.skill = skill;
    this.seed = seed * 7919 + 13;
  }

  private roll(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2 ** 32;
  }

  play(game: Game): Intent {
    const { world } = game;
    const { top } = world;
    this.wait = Math.max(0, this.wait - 1 / 120);
    this.strafeFor -= 1 / 120;
    if (this.strafeFor <= 0) {
      this.strafeFor = 0.7 + this.roll() * 1.6;
      this.strafe = this.roll() < 0.5 ? -1 : 1;
    }
    const intent: Intent = { x: 0, y: 0, shoot: false, hold: false, dash: false };
    if (top.down >= 0 || world.thrown >= 0) return intent;
    // Nobody stands in a corner for long.
    if (Math.hypot(top.x - this.last.x, top.y - this.last.y) > 60) {
      this.last = { x: top.x, y: top.y };
      this.stuck = 0;
    } else this.stuck += 1 / 120;
    if (this.stuck > 6) [this.shake, this.stuck] = [0.7, 0];
    this.shake -= 1 / 120;
    if (this.shake > 0) {
      const at = this.seed % 7;
      return { ...intent, x: Math.cos(at), y: Math.sin(at) };
    }
    const danger = this.dodge(game);
    if (danger) return this.note('dodge', { ...intent, ...danger, shoot: true });
    const { boss } = world;
    if (Math.hypot(top.x, top.y) < 860 && boss.mood !== 'freed') return this.unravel(game, intent);
    return this.travel(world, intent);
  }

  private note(what: string, intent: Intent): Intent {
    this.did[what] = (this.did[what] ?? 0) + 1 / 120;
    return intent;
  }

  /** What is about to hit, and the way out of it. */
  private dodge(game: Game): Partial<Intent> | undefined {
    const { world } = game;
    const { top, boss } = world;
    const weaver = game.creature as Weaver;
    const late = 0.12 + 0.28 * (1 - this.skill);
    if (this.wait > 0 || top.dashing > 0) return undefined;
    const forgets = (): boolean => {
      // Somebody new to it does not see everything.
      if (this.roll() < 0.55 * (1 - this.skill)) {
        this.wait = 0.5;
        return true;
      }
      return false;
    };
    const away = (from: Vec, push = 1): Partial<Intent> => {
      const far = Math.hypot(top.x - from.x, top.y - from.y) || 1;
      let [x, y] = [((top.x - from.x) / far) * push, ((top.y - from.y) / far) * push];
      if (outside(top.x + x * 90, top.y + y * 90) > -30) [x, y] = [-y, x];
      return { x, y };
    };
    for (const foot of weaver.feet) {
      if (foot.does !== 'aim' && foot.does !== 'fall') continue;
      const far = Math.hypot(top.x - foot.to.x, top.y - foot.to.y);
      if (far > WEAVER.stamp + 30 || (foot.does === 'aim' && foot.since < 0.2 + late)) continue;
      if (forgets()) return undefined;
      return { ...away(foot.to), dash: foot.isLocked && far < 60 && top.dashRest <= 0 };
    }
    for (const foe of world.foes) {
      const [dx, dy] = [foe.x - top.x, foe.y - top.y];
      const far = Math.hypot(dx, dy) || 1;
      if (foe.kind === 'pompon') {
        const { does, mark, since } = riderOf(world, foe);
        const near = Math.hypot(top.x - mark.x, top.y - mark.y);
        if ((does === 'warn' && since > 0.2 + late && near < 100) || (does === 'drop' && near < 90)) {
          if (forgets()) return undefined;
          return away(mark);
        }
        continue;
      }
      const isRunning = foe.mood === 'charging' || (foe.mood === 'warning' && foe.since > 0.3 + late * 0.6);
      if (!isRunning || foe.kind === 'pod' || far > 420) continue;
      const [cos, sin] = [Math.cos(foe.angle), Math.sin(foe.angle)];
      const along = -dx * cos - dy * sin;
      const across = dx * sin - dy * cos;
      if (along < 0 || Math.abs(across) > 62) continue;
      if (forgets()) return undefined;
      const side = across > 0 ? 1 : -1;
      const spot = { x: -sin * side, y: cos * side };
      const isOut = outside(top.x + spot.x * 100, top.y + spot.y * 100) > -25;
      return {
        x: isOut ? -spot.x : spot.x,
        y: isOut ? -spot.y : spot.y,
        dash: foe.mood === 'charging' && far < 190 && top.dashRest <= 0,
      };
    }
    if (boss.mood === 'warning' && boss.act === 'blast' && boss.since > 0.5 + late) {
      const across = top.y * Math.cos(boss.gaze) - top.x * Math.sin(boss.gaze);
      // It takes aim through the hole you made. Wound up on its own loose end? Then down its throat.
      const held = weaver.tail?.held;
      if (this.skill > 0.8 && held && !held.isLoose && boss.since < 1.1) {
        if (held.load < 1) return undefined;
        const far = Math.hypot(top.x, top.y) || 1;
        return { x: -top.x / far, y: -top.y / far, dash: true };
      }
      if (Math.abs(across) < 110) {
        const side = across > 0 ? 1 : -1;
        return { x: -Math.sin(boss.gaze) * side, y: Math.cos(boss.gaze) * side, dash: boss.isLocked };
      }
    }
    for (const hoop of weaver.hoops) {
      const far = Math.hypot(top.x, top.y) - hoop.r;
      if (hoop.since < 0.3 + late || far < 0 || far > 420) continue;
      const at = Math.atan2(top.y, top.x);
      const gap = [...hoop.gaps].sort(
        (a, b) => Math.abs(shortestTurn(at, a)) - Math.abs(shortestTurn(at, b)),
      )[0]!;
      const off = shortestTurn(at, gap);
      if (Math.abs(off) < hoop.half * 0.7) continue;
      if (forgets()) return undefined;
      // No time left to get there: through it.
      if (far < 70 && top.dashRest <= 0) return { x: -Math.cos(at), y: -Math.sin(at), dash: true };
      return { x: -Math.sin(at) * Math.sign(off), y: Math.cos(at) * Math.sign(off) };
    }
    for (const shot of world.shots) {
      if (shot.kind !== 'pellet' && shot.kind !== 'mote' && shot.kind !== 'comet') continue;
      const [dx, dy] = [top.x - shot.x, top.y - shot.y];
      const speed = Math.hypot(shot.vx, shot.vy) || 1;
      const soon = (dx * shot.vx + dy * shot.vy) / speed / speed;
      const across = (dx * shot.vy - dy * shot.vx) / speed;
      if (soon < 0 || soon > 0.55 - 0.3 * (1 - this.skill) || Math.abs(across) > shot.r + 34) continue;
      if (forgets()) return undefined;
      // Open your arms. Good hands do it often, new ones step aside.
      if (shot.kind !== 'comet' && top.held < 6 && this.skill > 0.5)
        return { x: 0, y: 0, hold: true, shoot: false };
      const side = across > 0 ? 1 : -1;
      return { x: (shot.vy / speed) * side, y: (-shot.vx / speed) * side, dash: soon < 0.12 };
    }
    return undefined;
  }

  /** On the road: to the next hollow, clear it, to its spring, and on. */
  private travel(world: World, intent: Intent): Intent {
    const { top } = world;
    for (const [i, hollow] of HOLLOWS.entries()) {
      const at = world.clearedAt[i]!;
      const isPast = top.y < hollow.y - 900;
      if ((isPast || this.skips.includes(i)) && at < 0) continue;
      if (at >= 0) {
        if (top.y > hollow.y - 350 && Math.hypot(top.x - hollow.x, top.y - hollow.y) < 1000)
          return this.go(world, intent, hollow, 'road');
        continue;
      }
      const inside = Math.hypot(top.x - hollow.x, top.y - hollow.y) < HOLLOW.sees + 40;
      if (inside && thievesIn(world, i)) return this.fight(world, intent, i);
      return this.go(world, intent, hollow, 'road');
    }
    return this.go(world, intent, { x: 0, y: 120 }, 'road');
  }

  private go(world: World, intent: Intent, to: Vec, what: string): Intent {
    const { top } = world;
    const way = wayTo(top, to);
    // Somebody in the way: fight only who is close.
    const near = world.foes.find(
      (foe) => Math.hypot(foe.x - top.x, foe.y - top.y) < 330 && foe.kind !== 'pompon',
    );
    const [x, y] = this.pastPosts(world, way.x, way.y);
    return this.note(what, { ...intent, x, y, shoot: !!near && !(top.held > 0), hold: false });
  }

  /** Round a post rather than into it; round a thread's end, if it is not wanted. */
  private pastPosts(world: World, x: number, y: number): readonly [number, number] {
    const { top } = world;
    this.detourFor -= 1 / 120;
    if (this.detourFor > 0) {
      const way = toward(top, this.detour);
      if (Math.hypot(this.detour.x - top.x, this.detour.y - top.y) < 40) this.detourFor = 0;
      return [way.x, way.y];
    }
    for (const thread of silkOf(world).threads) {
      if (!thread.isWhole || !thread.held || thread.held.since < 0.7) continue;
      // In the way: round the nearer end of it.
      const { a, b, held } = thread;
      const long = lengthOf(thread);
      const isA = held.at < 0.5;
      const out = isA ? -80 : 80;
      const end = isA ? a : b;
      this.detour = { x: end.x + ((b.x - a.x) / long) * out, y: end.y + ((b.y - a.y) / long) * out };
      if (outside(this.detour.x, this.detour.y) > -30)
        this.detour = {
          x: a.x + b.x - end.x + ((a.x - b.x) / long) * out,
          y: a.y + b.y - end.y + ((a.y - b.y) / long) * out,
        };
      this.detourFor = 1.2;
    }
    for (const post of silkOf(world).posts) {
      const [dx, dy] = [post.x - top.x, post.y - top.y];
      const far = Math.hypot(dx, dy);
      if (far > 90 || dx * x + dy * y < 0) continue;
      const side = dx * y - dy * x > 0 ? 1 : -1;
      return [x + (dy / far) * side, y - (dx / far) * side];
    }
    return [x, y];
  }

  private fight(world: World, intent: Intent, which: number): Intent {
    const { top } = world;
    const mates = world.foes
      .filter((foe) => foe.life > 0 && foe.mood !== 'rising')
      .filter((foe) => Math.hypot(foe.home.x - HOLLOWS[which]!.x, foe.home.y - HOLLOWS[which]!.y) < HOLLOW.r);
    if (!mates.length) return this.go(world, intent, HOLLOWS[which]!, 'wait');
    // Something in hand, and somebody to give it to.
    const near = (foe: Foe): number =>
      Math.hypot(foe.x - top.x, foe.y - top.y) + (foe.kind === 'pompon' ? 260 : 0);
    const foe = mates.sort((a, b) => near(a) - near(b))[0]!;
    if (top.held > 0) return this.note('throw', { ...intent, ...toward(top, foe) });
    if (foe.kind === 'bobbin' && riderOf(world, foe).isOn) return this.useBow(world, intent, foe, false);
    if (foe.kind === 'pompon') {
      const { does, mark } = riderOf(world, foe);
      if (does === 'sit') {
        const way = toward(top, mark);
        return this.note('pound', {
          ...intent,
          ...way,
          shoot: true,
          dash: top.dashRest <= 0 && near(foe) < 480,
        });
      }
      return this.useBow(world, intent, foe, true);
    }
    if (foe.kind === 'tailor') {
      const { thread, isOn, since } = riderOf(world, foe);
      if (isOn && thread?.isWhole && since > 0.5) return this.draw(world, intent, thread, 0.6, 'tug');
    }
    return this.duel(world, intent, foe);
  }

  /** Dash in while it is dizzy, shoot from the side while it is not. */
  private duel(world: World, intent: Intent, foe: Foe): Intent {
    const { top } = world;
    const [dx, dy] = [foe.x - top.x, foe.y - top.y];
    const away = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / away, dy / away];
    const isOpen =
      foe.mood === 'dizzy' || (foe.mood === 'idle' && foe.kind !== 'bearer') || foe.kind === 'pod';
    if (isOpen && away < 260 && top.dashRest <= 0 && this.skill > 0.3)
      return this.note('dash', { ...intent, x: ux, y: uy, dash: true });
    const want = away > 300 ? 1 : away < 200 && foe.mood !== 'dizzy' ? -0.6 : 0.25;
    let [x, y] = [ux * want - uy * this.strafe * 0.8, uy * want + ux * this.strafe * 0.8];
    if (outside(top.x + x * 120, top.y + y * 120) > -30) [x, y] = [ux, uy];
    [x, y] = this.pastPosts(world, x, y);
    // Face it to shoot.
    if (this.strafeFor % 0.5 < 0.3 && away < 520) [x, y] = [ux * 0.6 + x * 0.4, uy * 0.6 + y * 0.4];
    return this.note('duel', { ...intent, x, y, shoot: away < 620 });
  }

  /** Its thread is the answer: draw it and let go, or draw it until it parts. */
  private useBow(world: World, intent: Intent, foe: Foe, toSnap: boolean): Intent {
    const { thread } = riderOf(world, foe);
    if (!thread?.isWhole) return this.duel(world, intent, foe);
    if (this.skill < 0.3 && this.roll() < 0.3) return this.duel(world, intent, foe);
    return this.draw(world, intent, thread, toSnap ? 2 : 0.66, toSnap ? 'snap' : 'flick');
  }

  /** Stand across from its middle, run in, lean until it is drawn that far, let go. */
  private draw(world: World, intent: Intent, thread: Thread, until: number, what: string): Intent {
    const { top } = world;
    const { a, b, held } = thread;
    const long = lengthOf(thread);
    const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
    const [nx, ny] = [-uy, ux];
    const along = (top.x - a.x) * ux + (top.y - a.y) * uy;
    const across = (top.x - a.x) * nx + (top.y - a.y) * ny;
    if (held) {
      if (held.isLoose) return this.note(what, { ...intent, x: nx * held.side, y: ny * held.side });
      if (drawnOf(thread) >= until)
        return this.note(what, { ...intent, x: nx * held.side, y: ny * held.side });
      return this.note(what, { ...intent, x: -nx * held.side, y: -ny * held.side });
    }
    if (along > long * 0.2 && along < long * 0.8)
      return this.note(what, { ...intent, x: -nx * Math.sign(across || 1), y: -ny * Math.sign(across || 1) });
    const side = Math.sign(across || 1);
    const spot = { x: (a.x + b.x) / 2 + nx * side * 110, y: (a.y + b.y) / 2 + ny * side * 110 };
    const way = wayTo(top, spot);
    const [x, y] = this.pastPosts(world, way.x, way.y);
    return this.note(what, { ...intent, x, y });
  }

  /** The Weaver: run into its loose end and keep running; when a hole opens or it stands undressed, go for it. */
  private unravel(game: Game, intent: Intent): Intent {
    const { world } = game;
    const { top, boss } = world;
    const weaver = game.creature as Weaver;
    const away = Math.hypot(top.x, top.y) || 1;
    const at = Math.atan2(top.y, top.x);
    const inward = { x: -top.x / away, y: -top.y / away };
    const round = (way: number, out = 0): Partial<Intent> => ({
      x: -Math.sin(at) * way + Math.cos(at) * out,
      y: Math.cos(at) * way + Math.sin(at) * out,
    });
    if (weaver.bare > 0) {
      if (top.held > 0) return this.note('throw', { ...intent, ...inward });
      const isRam = top.charge > 1;
      const dash = top.dashRest <= 0 && away < 420 && (isRam || this.skill > 0.6);
      return this.note('bare', {
        ...intent,
        ...(away > 230 ? inward : round(this.strafe, -0.6)),
        shoot: true,
        dash,
      });
    }
    if (boss.mood === 'drinking' || boss.mood === 'reeling' || !weaver.tail) {
      return this.note('wait', { ...intent, ...round(this.strafe, (520 - away) / 160), shoot: true });
    }
    if (top.held > 0 && (boss.mood === 'warning' || top.held > 3))
      return this.note('throw', { ...intent, ...inward });
    const { tail, coats } = weaver;
    // Newcomers mostly shoot, and find the loose end by accident.
    if (this.skill < 0.3 && this.strafeFor > 1.2)
      return this.note('shoot', { ...intent, ...round(this.strafe, (480 - away) / 160), shoot: true });
    const coat = coats.at(-1)!;
    const { held } = tail;
    if (held && !held.isLoose) {
      const { a, b } = tail;
      const long = lengthOf(tail);
      const [nx, ny] = [-(b.y - a.y) / long, (b.x - a.x) / long];
      // Wound up, with a hole on this side, and only one round left: through it.
      const gapHere = coats.every((it) => mod(at - it.head, TAU) > it.left * TAU + 0.15);
      if (this.skill > 0.8 && held.load >= 1 && gapHere && coat.left < 0.75)
        return this.note('arrow', { ...intent, ...inward, dash: true });
      return this.note('unravel', { ...intent, x: -nx * held.side, y: -ny * held.side });
    }
    const tailAt = Math.atan2(tail.b.y, tail.b.x);
    const off = shortestTurn(at, tailAt);
    const want = clamp((490 - away) / 110, -1, 1);
    // Close to it, make up your mind: straight on through, not to and fro.
    if (Math.abs(off) > 0.16 || !this.into) this.into = Math.sign(off) || 1;
    return this.note('toTail', { ...intent, ...round(this.into, want), shoot: true });
  }
}

function toward(from: Vec, to: Vec): { x: number; y: number } {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const away = Math.hypot(dx, dy) || 1;
  return { x: dx / away, y: dy / away };
}

export interface Told {
  seconds: number;
  hurts: number;
  falls: number;
  /** When the bowl was reached, and each wound. */
  woke: number;
  wounds: number[];
  hollows: number[];
  counts: Record<string, number>;
  did: Record<string, number>;
}

/** Plays until it is won, or until time is up, and tells about it. */
export function playThrough(game: Game, bot: { play(game: Game): Intent }, most = 900): Told {
  const { world } = game;
  const told: Told = {
    seconds: 0,
    hurts: 0,
    falls: 0,
    woke: 0,
    wounds: [],
    hollows: [],
    counts: {},
    did: {},
  };
  for (let i = 0; i < most * 120 && world.phase !== 'won'; i++) {
    game.tick(bot.play(game));
    told.seconds = i / 120;
    for (const { type } of game.takeEvents()) {
      told.counts[type] = (told.counts[type] ?? 0) + 1;
      if (type === 'hurt') told.hurts++;
      if (type === 'topple') told.falls++;
      if (type === 'boss-wake') told.woke = told.seconds;
      if (type === 'boss-wound' || type === 'boss-freed') told.wounds.push(told.seconds);
      if (type === 'hollow') told.hollows.push(told.seconds);
    }
  }
  if (bot instanceof Bot) told.did = bot.did;
  return told;
}
