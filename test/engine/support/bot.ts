// Honest bots: a skilled player and a curious newcomer, navigating room-to-room over LAND with 8-way hands.
import type { Intent, World } from '../../../src/engine/model/index.ts';
import { GROOVES, LAND, NO_INTENT, outside } from '../../../src/engine/model/index.ts';
import type { Setup } from '../../../src/engine/sim/index.ts';
import { enter, Game, hasClearLine } from '../../../src/engine/sim/index.ts';
import { WHITE } from '../../../src/lands/white/sim/index.ts';

enter(WHITE);

export type Skill = 'skilled' | 'newcomer';

export type Country = 'Shore' | 'Poppy Cup' | 'Honeycomb' | 'Fern Lake' | 'Fork & Bowl' | 'The Still';

export function countryAt(x: number, y: number): Country {
  if (Math.hypot(x, y) <= 840) return 'The Still';
  if (y > 8150) return 'Shore';
  if (y > 6200) return 'Poppy Cup';
  if (y > 4350) return 'Honeycomb';
  if (y > 2550) return 'Fern Lake';
  return 'Fork & Bowl';
}

interface Node {
  x: number;
  y: number;
  next: number; // Next node index along shortest safe path toward The Still (0, 0).
  dist: number; // Graph distance to The Still.
}

/** True when a straight walk from a to b stays comfortably inside LAND. */
function isSafeWalk(ax: number, ay: number, bx: number, by: number): boolean {
  const len = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(4, Math.ceil(len / 95));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (outside(ax + (bx - ax) * t, ay + (by - ay) * t) > -42) return false;
  }
  return true;
}

/** Builds a room-to-room navigation graph directly from LAND so the bot adapts to any bends automatically. */
function buildNavGraph(): readonly Node[] {
  const pts: { x: number; y: number }[] = [{ x: 0, y: 0 }];
  const pushUnique = (x: number, y: number): void => {
    if (outside(x, y) > -50) return;
    if (pts.some((p) => Math.hypot(p.x - x, p.y - y) < 110)) return;
    pts.push({ x, y });
  };
  for (const s of LAND) {
    pushUnique(s.ax, s.ay);
    pushUnique(s.bx, s.by);
    const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
    if (len > 420) {
      const segs = Math.ceil(len / 420);
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        pushUnique(s.ax + (s.bx - s.ax) * t, s.ay + (s.by - s.ay) * t);
      }
    }
  }
  const n = pts.length;
  const edges: { to: number; w: number }[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(pts[j]!.x - pts[i]!.x, pts[j]!.y - pts[i]!.y);
      if (d > 1450) continue;
      if (!isSafeWalk(pts[i]!.x, pts[i]!.y, pts[j]!.x, pts[j]!.y)) continue;
      edges[i]!.push({ to: j, w: d });
      edges[j]!.push({ to: i, w: d });
    }
  }
  // Dijkstra from node 0 (The Still) so every node knows its best next step toward (0, 0).
  const dist = new Float64Array(n).fill(Infinity);
  const next = new Int32Array(n).fill(-1);
  const used = new Uint8Array(n);
  dist[0] = 0;
  next[0] = 0;
  for (let iter = 0; iter < n; iter++) {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      if (!used[i] && dist[i]! < bestD) {
        best = i;
        bestD = dist[i]!;
      }
    }
    if (best < 0) break;
    used[best] = 1;
    for (const { to, w } of edges[best]!) {
      const cand = bestD + w;
      if (cand < dist[to]!) {
        dist[to] = cand;
        next[to] = best;
      }
    }
  }
  return pts.map((p, i) => ({ x: p.x, y: p.y, next: next[i]!, dist: dist[i]! }));
}

const NAV = buildNavGraph();

/** Real hands press one of eight directions. */
function toward(x: number, y: number): Pick<Intent, 'x' | 'y'> {
  const eighth = Math.round(Math.atan2(y, x) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: Math.cos(eighth), y: Math.sin(eighth) };
}

export class Bot {
  private readonly skill: Skill;
  private heldFor = 0;
  private reactAt = 0;
  private dir = 1;
  private lastIntent: Intent = NO_INTENT;
  private curiousTarget?: { x: number; y: number; until: number };
  private visited = new Set<number>();

  constructor(skill: Skill = 'skilled') {
    this.skill = skill;
  }

  play(world: World): Intent {
    const { top, boss } = world;
    if (top.down >= 0 || world.phase !== 'play' || world.thrown >= 0) return NO_INTENT;
    // Honest reaction cadence: newcomer reacts every ~0.26s, skilled every ~0.10s.
    if (world.time < this.reactAt) return { ...this.lastIntent, dash: false };
    this.reactAt = world.time + (this.skill === 'newcomer' ? 0.26 : 0.1);
    if (Math.hypot(top.x, top.y) > 780) {
      this.lastIntent = this.travel(world);
      return this.lastIntent;
    }
    this.lastIntent = this.fight(world, boss);
    return this.lastIntent;
  }

  private travel(world: World): Intent {
    const { top } = world;

    // Curious newcomer: briefly detours toward nearby thieves or grooves before continuing toward the Still.
    if (this.skill === 'newcomer') {
      if (this.curiousTarget) {
        const d = Math.hypot(this.curiousTarget.x - top.x, this.curiousTarget.y - top.y);
        if (world.time >= this.curiousTarget.until || d < 130) this.curiousTarget = undefined;
      }
      if (!this.curiousTarget) {
        const foe = world.foes.find(
          (f) =>
            f.life > 0 &&
            !this.visited.has(f.id) &&
            Math.hypot(f.x - top.x, f.y - top.y) < 520 &&
            isSafeWalk(top.x, top.y, f.x, f.y),
        );
        if (foe) {
          this.visited.add(foe.id);
          this.curiousTarget = { x: foe.x, y: foe.y, until: world.time + 2.4 };
        } else {
          const gIdx = GROOVES.findIndex(
            (g, i) =>
              i >= 3 &&
              !this.visited.has(1000 + i) &&
              Math.hypot(g.x - top.x, g.y - top.y) < g.r + 220 &&
              isSafeWalk(top.x, top.y, g.x, g.y),
          );
          if (gIdx >= 0) {
            this.visited.add(1000 + gIdx);
            const g = GROOVES[gIdx]!;
            this.curiousTarget = { x: g.x, y: g.y, until: world.time + 2.0 };
          }
        }
      }
      if (this.curiousTarget) {
        return {
          ...NO_INTENT,
          ...toward(this.curiousTarget.x - top.x, this.curiousTarget.y - top.y),
          shoot: true,
        };
      }
    }

    // Dynamic room-to-room pathing: pick the reachable NAV node that makes the most progress toward (0, 0).
    let bestTarget: Node | undefined;
    let bestScore = Infinity;
    for (const node of NAV) {
      if (!Number.isFinite(node.dist)) continue;
      const d = Math.hypot(node.x - top.x, node.y - top.y);
      if (d < 75 || d > 1400) continue;
      if (!isSafeWalk(top.x, top.y, node.x, node.y)) continue;
      const score = node.dist + d * 0.85;
      if (score < bestScore) {
        bestScore = score;
        bestTarget = node;
      }
    }
    const aimX = bestTarget ? bestTarget.x - top.x : -top.x;
    const aimY = bestTarget ? bestTarget.y - top.y : -top.y;
    const threat = world.shots.some(
      (shot) =>
        (shot.kind === 'pellet' || shot.kind === 'mote') && Math.hypot(shot.x - top.x, shot.y - top.y) < 160,
    );
    return { ...NO_INTENT, ...toward(aimX, aimY), shoot: !threat, hold: threat };
  }

  fight(world: World, boss: World['boss'] = world.boss): Intent {
    const { top } = world;
    const away = Math.hypot(top.x, top.y) || 1;
    const isSkilled = this.skill === 'skilled';
    const isBlast = boss.act === 'blast' && (boss.mood === 'warning' || boss.mood === 'blasting');

    // Skilled bot catches comets too (worth 4) and releases held orbs into a winding-up Still to counter.
    const catchRange = isSkilled ? 195 : 135;
    const threat = world.shots.some(
      (shot) =>
        (shot.kind === 'pellet' || shot.kind === 'mote' || (isSkilled && shot.kind === 'comet')) &&
        Math.hypot(shot.x - top.x, shot.y - top.y) < catchRange,
    );
    const shouldCounter = isSkilled && top.held > 0 && boss.mood === 'warning' && !threat;
    this.heldFor = threat || (top.held > 0 && this.heldFor < 0.35 && !shouldCounter) ? this.heldFor + 0.1 : 0;
    const hold = !shouldCounter && (threat || (top.held > 0 && this.heldFor > 0 && this.heldFor < 0.35));

    // Whip-reverse when a locked fan threatens the skilled bot's orbit.
    if (isSkilled && boss.isLocked && boss.act === 'fan' && boss.since > 0.5 && boss.since < 0.65) {
      this.dir = -this.dir;
    }

    const wantR = isSkilled ? 500 : 540;
    const out = (wantR - away) / 60;
    const way = (isBlast ? 1.4 : 1) * this.dir;
    const go = toward(
      (-top.y / away) * way + (top.x / away) * out,
      (top.x / away) * way + (top.y / away) * out,
    );
    const dash = isBlast && boss.since > (isSkilled ? 0.65 : 0.85) && hasClearLine(world, top);
    // Loaded, and the way in is open: ram the heart.
    const canRam = isSkilled && top.charge > 1 && !hold && hasClearLine(world, top);
    if (canRam && boss.mood !== 'drinking' && boss.mood !== 'freed')
      return { ...NO_INTENT, ...toward(-top.x, -top.y), dash: true };
    return { ...go, shoot: !hold, hold, dash };
  }
}

/** Plays until it is won or the time runs out, reporting per-country time along the way. */
export function playThrough(
  seconds: number,
  seed = 7,
  skill: Skill = 'skilled',
  setup?: Setup,
): {
  game: Game;
  hurts: number;
  topples: number;
  wonAt: number;
  hurtSpots: { x: number; y: number }[];
  countries: Record<Country, number>;
} {
  const game = new Game(seed, WHITE, setup);
  const bot = new Bot(skill);
  let hurts = 0;
  let topples = 0;
  let wonAt = -1;
  const hurtSpots: { x: number; y: number }[] = [];
  const countries: Record<Country, number> = {
    Shore: 0,
    'Poppy Cup': 0,
    Honeycomb: 0,
    'Fern Lake': 0,
    'Fork & Bowl': 0,
    'The Still': 0,
  };
  game.start();
  let lastT = game.world.time;
  while (game.world.time < seconds && wonAt < 0) {
    game.tick(bot.play(game.world));
    const dt = game.world.time - lastT;
    lastT = game.world.time;
    const c = countryAt(game.world.top.x, game.world.top.y);
    countries[c] += dt;
    for (const event of game.takeEvents()) {
      if (event.type === 'hurt') {
        hurts++;
        hurtSpots.push({ x: Math.round(event.x), y: Math.round(event.y) });
      }
      if (event.type === 'topple') topples++;
      if (event.type === 'won') wonAt = game.world.time;
    }
  }
  for (const k of Object.keys(countries) as Country[]) countries[k] = Number(countries[k].toFixed(1));
  return { game, hurts, topples, wonAt, hurtSpots, countries };
}
