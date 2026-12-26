// The Weaver: something small and shy in the middle of a great knitted coat, on eight plush legs.
//   its coat     round after round of its own silk, with a loose end tied to a pin at the edge of the room
//   you          run into the loose end and keep running: it unravels, and what is inside spins like a top
//   its legs     lift, show where they will come down, and stamp; one that stands there can be tickled
//   its hoops    rings of silk thrown outward, with places to stand in
//   undressed    it is dizzy and hides its eyes: now
// world.boss stands in for its body, so that camera, sound, aim and warnings understand it.
import { TAU, clamp, mod, shortestTurn } from '../../../math/index.ts';
import type { Vec } from '../../../math/index.ts';
import type { Boss, BossAct, Intent, Shot, World } from '../../../engine/model/index.ts';
import type { Creature } from '../../../engine/sim/index.ts';
import {
  BOSS,
  FIGHT,
  MOVE,
  RAM,
  ROAD,
  addToChain,
  chance,
  fire,
  guardsOf,
  hurtTop,
  ramDamage,
  rebound,
  splash,
  spread,
  tell,
} from '../../../engine/sim/index.ts';
import type { Thread } from './threads.ts';
import { silkOf, snap, spin } from './threads.ts';
import type { WeaverAct } from './tuning.ts';
import { WEAVER } from './tuning.ts';

/** One round of its coat. */
export interface Coat {
  place: number;
  r: number;
  tint: number;
  /** 1 whole, 0 gone. It covers that share of the way round, from its loose end on. */
  left: number;
  /** Where the loose end is. */
  head: number;
  /** Seconds since something pulled at it. */
  idle: number;
  /** 0 to 1 while it is being knitted. */
  grown: number;
}

export interface Foot extends Vec {
  /** Where it belongs. */
  home: number;
  /** 0 on the ground, 1 high up. */
  up: number;
  does: 'stand' | 'step' | 'aim' | 'fall' | 'planted' | 'flinch';
  since: number;
  /** Where it came from and where it is going. */
  from: Vec;
  to: Vec;
  isLocked: boolean;
  /** What it stands before it gives a twitch. */
  life: number;
}

/** A ring of silk on its way out, or about to be. */
export interface Hoop {
  /** Its middle gaps, as angles, and half of one. */
  gaps: number[];
  half: number;
  since: number;
  isLocked: boolean;
  r: number;
  tint: number;
  hasHit: boolean;
}

/** Where a coat ends the other way round. */
export const coatEnd = ({ head, left }: Coat): number => head + left * TAU;
export const footOf = (home: number): Vec => ({
  x: Math.cos(home) * WEAVER.feet,
  y: Math.sin(home) * WEAVER.feet,
});

const covers = (coat: Coat, angle: number, half = 0): boolean =>
  coat.left > 0.02 && mod(angle - coat.head + half, TAU) < coat.left * TAU + 2 * half;

export class Weaver implements Creature {
  /** From the inside out. */
  readonly coats: Coat[] = [];
  readonly feet: Foot[];
  readonly hoops: Hoop[] = [];
  /** The threads it has strung round the room. */
  readonly chords: Thread[] = [];
  /** The loose end of the outermost round. */
  tail: Thread | undefined;
  /** How far round its body has been spun, and how fast it is going. */
  turn = 0;
  whirl = 0;
  /** Seconds it still stands there undressed. */
  bare = 0;
  /** 0 to 1: how much of the rug it has knitted, when it is all over. */
  rug = 0;
  /** What the current act shows to the view. */
  act: WeaverAct | undefined;
  /** How ticklish it feels just now, 1 to 0. */
  giggle = 0;
  private readonly world: World;
  private next: WeaverAct[] = [];
  private pick = -1;
  private turns = 0;
  private nextPin = 0;
  /** Coats still to be knitted, and seconds to the next. */
  private toKnit = 0;
  private knitIn = 0;

  constructor(world: World) {
    this.world = world;
    Object.assign(world.boss, { life: WEAVER.life[0]!, act: 'fan', wounds: 0 });
    this.feet = Array.from({ length: 8 }, (_, i) => {
      // Four to each side, like anybody with eight legs, and all of them asleep under it.
      const home = (i < 4 ? 0 : Math.PI) + ((i % 4) - 1.5) * 0.56;
      const at = { x: Math.cos(home) * 190, y: Math.sin(home) * 190 };
      return {
        ...at,
        home,
        up: 0,
        does: 'stand',
        since: i * 0.13,
        from: at,
        to: at,
        isLocked: false,
        life: 3,
      };
    });
  }

  update(world: World, _intent: Intent, dt: number): void {
    const { boss, top } = world;
    boss.since += dt;
    boss.sinceBlast += dt;
    this.giggle = Math.max(0, this.giggle - dt * 1.4);
    this.turn += this.whirl * dt;
    this.whirl *= Math.exp(-1.5 * dt);
    if (boss.mood === 'freed') return this.rejoice(dt);
    const away = Math.hypot(top.x, top.y) || 1;
    if (boss.mood === 'asleep') {
      if (away > 700 || top.down >= 0) return;
      this.become('drinking');
      tell(world, 'boss-drink', 0, 0, { size: BOSS.drinkFrom });
      return;
    }
    if (boss.mood === 'drinking') return this.dress(away, dt);
    this.knit(dt);
    this.unravel(dt);
    this.moveFeet(dt);
    this.moveHoops(dt);
    this.look(away, dt);
    this.strike();
    if (world.boss.mood === 'freed') return;
    this.touchCoats();
    this.touchBody();
    this.think(away, dt);
  }

  private become(mood: Boss['mood']): void {
    const { boss } = this.world;
    Object.assign(boss, { mood, since: 0, isLocked: false });
    boss.isBare = this.bare > 0 || (mood === 'warning' && boss.act === 'blast');
    boss.lanes.length = 0;
  }

  /** It wakes, pulls the colour of the room round itself, gets up on its legs, and knits. */
  private dress(away: number, dt: number): void {
    const { world } = this;
    const { boss, top } = world;
    boss.gaze += clamp(shortestTurn(boss.gaze, Math.atan2(top.y, top.x)), -3 * dt, 3 * dt);
    if (away > 320) {
      top.vx -= (top.x / away) * BOSS.drinkPull * 0.6 * dt;
      top.vy -= (top.y / away) * BOSS.drinkPull * 0.6 * dt;
    }
    this.whirl = Math.max(this.whirl, 5);
    this.feet.forEach((foot, i) => {
      if (foot.does === 'stand' && boss.since > 0.5 + i * 0.11 && Math.hypot(foot.x, foot.y) < 300)
        this.step(foot, footOf(foot.home));
    });
    this.moveFeet(dt);
    if (boss.since < BOSS.drinkFor) return;
    this.become('awake');
    boss.rest = 1.1;
    this.dressIn(1);
    this.string();
    tell(world, 'boss-wake', 0, 0);
    const guards = guardsOf(world);
    if (guards) tell(world, 'guard', 0, 0, { n: guards, size: WEAVER.coats[this.toKnit - 1]! });
  }

  // Its coat.

  /** So many rounds, and one more for each hollow that still sends it wool. */
  private dressIn(rounds: number): void {
    this.toKnit = Math.min(WEAVER.coats.length, rounds + guardsOf(this.world));
    this.knitIn = 0;
  }

  /** You on its head: every stitch slides down. */
  startled(): void {
    this.hit(ROAD.hits, 'ram');
    const { mood } = this.world.boss;
    if (mood === 'freed' || mood === 'reeling') return;
    this.toKnit = 0;
    if (!this.coats.length) return this.undress();
    while (this.coats.length) this.loosen(this.coats.at(-1)!, 2, true);
  }

  private get outer(): Coat | undefined {
    return this.coats.at(-1);
  }

  private knit(dt: number): void {
    const { world } = this;
    for (const coat of this.coats) coat.grown = Math.min(1, coat.grown + dt / 0.7);
    if (this.toKnit <= 0) return;
    this.knitIn -= dt;
    if (this.knitIn > 0) return;
    const place = this.coats.length;
    this.coats.push({
      place,
      r: WEAVER.coats[place]!,
      tint: WEAVER.wools[world.boss.wounds]![place]!,
      left: 1,
      head: Math.atan2(world.top.y, world.top.x) + 1,
      idle: 0,
      grown: 0,
    });
    tell(world, 'ring-grow', 0, 0, { size: WEAVER.coats[place]! });
    this.whirl += 3;
    this.toKnit--;
    this.knitIn = WEAVER.dresses;
    if (!this.toKnit) this.tie();
  }

  /** The loose end of the outermost round is tied to the pin a third of the room away from you, where you can see it. */
  private tie(): void {
    const { world, outer } = this;
    if (!outer) return;
    this.untie();
    const at = Math.atan2(world.top.y, world.top.x);
    this.nextPin = this.nextPin > 0 ? -1 : 1;
    const pin = Math.round(((at + this.nextPin * 0.95) / TAU) * WEAVER.many);
    const angle = (pin / WEAVER.many) * TAU;
    outer.head = angle;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    this.tail = spin(
      world,
      { x: cos * outer.r, y: sin * outer.r },
      { x: cos * WEAVER.pins, y: sin * WEAVER.pins },
      outer.tint,
      { isTail: true },
    );
    tell(world, 'thread-hum', cos * 450, sin * 450, { n: 7 + outer.place * 2, size: 0.8 });
  }

  private untie(): void {
    if (!this.tail) return;
    this.tail.lasts = 1;
    snap(this.world, this.tail);
    this.tail = undefined;
  }

  /** You at its loose end. */
  private unravel(dt: number): void {
    const { world, tail, outer } = this;
    if (!outer) return;
    if (!tail) {
      if (!this.toKnit) this.tie();
      return;
    }
    outer.idle += dt;
    const { held } = tail;
    const drawn = held && !held.isLoose ? held.drawn : 0;
    // The end slides round to where you pull from.
    const { top } = world;
    if (drawn > 0) {
      const lag = shortestTurn(outer.head, Math.atan2(top.y, top.x));
      outer.head += clamp(lag, -0.5, 0.5) * 1.4 * dt;
    }
    if (drawn > WEAVER.gives && outer.grown >= 1) {
      const share = WEAVER.unravels * Math.min(1.35, drawn / 0.7) * dt;
      const way = held!.side;
      this.loosen(outer, share, false);
      // Paid out only while there is some left: at the end of a round it goes slack in your hands.
      tail.give += share * WEAVER.yarn;
      this.whirl += (way * 9 - this.whirl) * (1 - Math.exp(-5 * dt));
    } else if (outer.idle > WEAVER.idle && outer.left < 1 && this.bare <= 0)
      outer.left = Math.min(1, outer.left + WEAVER.knits * dt);
    if (this.tail !== tail) return;
    [tail.a.x, tail.a.y] = [Math.cos(outer.head) * outer.r, Math.sin(outer.head) * outer.r];
  }

  /** Stitches come off the outermost round. */
  private loosen(coat: Coat, share: number, isBlow: boolean): void {
    const { world } = this;
    const before = Math.ceil(coat.left * WEAVER.stitches);
    coat.left -= share;
    coat.idle = 0;
    const now = Math.max(0, Math.ceil(coat.left * WEAVER.stitches));
    if (now < before) {
      const angle = isBlow ? coatEnd(coat) : coat.head;
      const [x, y] = [Math.cos(angle) * coat.r, Math.sin(angle) * coat.r];
      tell(world, 'unravel', x, y, { n: now, angle, tint: coat.tint, size: isBlow ? 1 : 0.5 });
      splash(world, x, y, 90, coat.tint);
      addToChain(world);
    }
    if (coat.left > 0.02) return;
    // Off it comes.
    this.coats.splice(this.coats.indexOf(coat), 1);
    const isOuter = !this.coats[coat.place];
    if (isOuter) this.untie();
    splash(world, 0, 0, coat.r + 130, coat.tint);
    tell(world, 'ring-gone', 0, 0, { ring: coat.place, tint: coat.tint, size: coat.r });
    if (this.coats.length || this.toKnit) return;
    this.undress();
  }

  private undress(): void {
    const { world } = this;
    const { boss } = world;
    this.bare = boss.open = WEAVER.bare;
    this.whirl = Math.sign(this.whirl || 1) * 16;
    this.next.length = 0;
    this.act = undefined;
    boss.shotsLeft = 0;
    this.become('reeling');
    tell(world, 'boss-open', 0, 0, { size: 1 });
  }

  /** Whether anything still covers it on that side. */
  private isOpenAt(angle: number, half = 0.12): boolean {
    return this.coats.every((coat) => !covers(coat, angle, half));
  }

  private touchCoats(): void {
    const { world } = this;
    const { top } = world;
    if (top.down >= 0) return;
    for (const coat of [...this.coats].reverse()) {
      const away = Math.hypot(top.x, top.y) || 1;
      if (coat.grown < 1 && top.ram <= 0 && away < coat.r + WEAVER.half + MOVE.r) {
        // It wants the room for itself: nobody is left inside.
        const [nx, ny] = [top.x / away, top.y / away];
        const lacks = WEAVER.shoves - (top.vx * nx + top.vy * ny);
        if (lacks > 0) [top.vx, top.vy] = [top.vx + nx * lacks, top.vy + ny * lacks];
        [top.dashing, top.safe] = [0, Math.max(top.safe, 0.5)];
        continue;
      }
      const edge = coat.r * coat.grown + WEAVER.half + MOVE.r;
      if (away > edge || away < coat.r - WEAVER.half) continue;
      const angle = Math.atan2(top.y, top.x);
      if (!covers(coat, angle)) continue;
      const [nx, ny] = [top.x / away, top.y / away];
      const speedIn = -(top.vx * nx + top.vy * ny);
      if (top.ram > 0 && speedIn > 0) {
        // Right through the wool, once for each round.
        if (coat.idle === 0) continue;
        this.loosen(coat, WEAVER.ram, true);
        top.vx *= 1 - RAM.perArc / 1200;
        top.vy *= 1 - RAM.perArc / 1200;
        continue;
      }
      if (top.ram > 0 || speedIn <= 0) continue;
      // Soft, and thick: it swallows your run and hands some of it back.
      [top.x, top.y] = [nx * edge, ny * edge];
      top.vx += nx * speedIn * 1.45;
      top.vy += ny * speedIn * 1.45;
      if (speedIn > 260) {
        const { arrow } = silkOf(world);
        if (arrow > 0) this.loosen(coat, WEAVER.thrown * arrow, true);
        tell(world, 'wall', top.x, top.y, { size: Math.min(0.6, speedIn / 1400) });
      }
      return;
    }
  }

  private touchBody(): void {
    const { world } = this;
    const { top, boss } = world;
    const away = Math.hypot(top.x, top.y) || 1;
    if (top.down >= 0 || away > boss.r + MOVE.r) return;
    const clear = boss.r + MOVE.r + 1;
    [top.x, top.y] = [(top.x / away) * clear, (top.y / away) * clear];
    const isInward = top.x * top.vx + top.y * top.vy < 0;
    if (top.ram > 0 && isInward) {
      const damage = ramDamage(top);
      rebound(world, damage);
      this.hit(damage, 'ram');
    } else if (this.bare > 0) {
      // It has nothing left to hurt you with. You bounce off its belly.
      if (top.dashing > 0) this.hit(3, 'ram');
      [top.vx, top.vy] = [(top.x / away) * 620, (top.y / away) * 620];
      top.dashing = 0;
    } else if (isInward && silkOf(world).arrow > 0) {
      // In through the hole you made: an arrow to its belly, and out again.
      const { arrow } = silkOf(world);
      const damage = Math.max(2, Math.round(WEAVER.poke * arrow));
      rebound(world, damage);
      this.hit(damage, 'ram', arrow >= WEAVER.stops);
    } else if (top.dashing > 0) {
      // Only your own legs behind it: all plush, and out you go.
      [top.vx, top.vy] = [(top.x / away) * 760, (top.y / away) * 760];
      top.dashing = 0;
      top.safe = Math.max(top.safe, 0.3);
      this.giggle = 1;
      tell(world, 'wall', top.x, top.y, { size: 0.5 });
    } else hurtTop(world, 0, 0);
  }

  /** Yours against its wool, its feet and itself, before anything else gets to move them. */
  private strike(): void {
    const { world } = this;
    const { boss } = world;
    const spent = new Set<Shot>();
    for (const shot of [...world.shots]) {
      if (shot.kind !== 'bolt' && shot.kind !== 'thrown') continue;
      const isThrown = shot.kind === 'thrown';
      const away = Math.hypot(shot.x, shot.y);
      const foot = this.feet.find(
        ({ does, x, y }) => does === 'planted' && Math.hypot(x - shot.x, y - shot.y) < 40 + shot.r,
      );
      if (foot) {
        spent.add(shot);
        this.tickle(foot, isThrown ? 3 : 1);
        continue;
      }
      if (away > 420) continue;
      const angle = Math.atan2(shot.y, shot.x);
      const isTired = !isThrown && shot.age * FIGHT.boltSpeed > WEAVER.boltReach;
      const isInward = shot.x * shot.vx + shot.y * shot.vy < 0;
      const coat = isInward
        ? [...this.coats]
            .reverse()
            .find((it) => Math.abs(away - it.r) < WEAVER.half + shot.r && covers(it, angle))
        : undefined;
      if (coat) {
        spent.add(shot);
        const { idle } = coat;
        if (!isTired) this.loosen(coat, isThrown ? WEAVER.thrown : WEAVER.bolt, isThrown);
        // Pecking at it does not keep it from knitting.
        if (!isThrown) coat.idle = idle;
        if (!isThrown) tell(world, 'foe-block', shot.x, shot.y, { angle });
      } else if (away < boss.r + shot.r + 14) {
        spent.add(shot);
        this.hit(isThrown ? 3 : isTired ? WEAVER.tired : 1, shot.kind);
      }
      // It can be over with any of them.
      if ((boss.mood as string) === 'freed') return;
    }
    if (spent.size) world.shots = world.shots.filter((shot) => !spent.has(shot));
  }

  private hit(damage: number, by: 'bolt' | 'thrown' | 'ram', isStrong = by !== 'bolt'): void {
    const { world } = this;
    const { boss } = world;
    if (boss.mood === 'asleep' || boss.mood === 'drinking' || boss.mood === 'freed') return;
    // While it still sees stars from the last time, nothing counts.
    if (boss.mood === 'reeling' && this.bare <= 0) return;
    // Its own shot, or you, down its throat while it winds up.
    const isCounter = boss.mood === 'warning' && isStrong;
    const isSoft = this.bare > 0 || isCounter;
    const felt = damage * (isSoft ? WEAVER.soft : WEAVER.shut)[by];
    boss.life -= felt;
    addToChain(world);
    const more = { n: Math.max(0, boss.life), angle: boss.gaze, size: Math.min(1, felt / 2) };
    tell(world, 'boss-hit', 0, 0, more);
    if (boss.life <= 0) this.wound();
    else if (isCounter && this.bare <= 0) {
      tell(world, 'boss-counter', 0, 0, { act: boss.act });
      splash(world, 0, 0, 260);
      this.next.length = 0;
      // Whatever was left of its coat slides down.
      while (this.coats.length) this.loosen(this.coats.at(-1)!, 2, true);
    }
  }

  private wound(): void {
    const { world } = this;
    const { boss, top } = world;
    boss.wounds++;
    boss.full = 1 - boss.wounds / WEAVER.wounds;
    this.bare = boss.open = 0;
    this.next.length = 0;
    this.act = undefined;
    [this.pick, this.turns] = [-1, 0];
    this.hoops.length = 0;
    boss.shotsLeft = 0;
    this.coats.length = 0;
    this.untie();
    for (const foot of this.feet)
      if (foot.does === 'aim' || foot.does === 'fall') this.step(foot, footOf(foot.home));
    splash(world, 0, 0, 440 + 160 * boss.wounds);
    if (boss.wounds >= WEAVER.wounds) {
      world.shots.length = 0;
      this.become('freed');
      for (const chord of this.chords) snap(world, chord);
      tell(world, 'boss-freed', 0, 0);
      return;
    }
    tell(world, 'boss-wound', 0, 0, { n: boss.wounds });
    boss.life = WEAVER.life[boss.wounds]!;
    boss.reelFor = WEAVER.reel;
    const away = Math.hypot(top.x, top.y) || 1;
    if (away < 460) {
      [top.vx, top.vy] = [(top.x / away) * 900, (top.y / away) * 900];
      top.safe = Math.max(top.safe, 1);
    }
    this.become('reeling');
  }

  /** New threads round the room: one, and one more with each wound. They are as much yours as its own. */
  private string(): void {
    const { world } = this;
    const { boss, top } = world;
    const at = Math.round((Math.atan2(top.y, top.x) / TAU) * WEAVER.many);
    const pin = (i: number): Vec => ({
      x: Math.cos((i / WEAVER.many) * TAU) * WEAVER.pins,
      y: Math.sin((i / WEAVER.many) * TAU) * WEAVER.pins,
    });
    for (const chord of this.chords) if (chord.isWhole) Object.assign(chord, { lasts: 1, since: 1 });
    this.chords.length = 0;
    const starts = [[3], [2, 5], [1, 3, 6]][boss.wounds]!;
    for (const start of starts)
      this.chords.push(spin(world, pin(at + start), pin(at + start + 2), WEAVER.webs[boss.wounds]!));
  }

  // What it does to you.

  private look(away: number, dt: number): void {
    const { boss, top } = this.world;
    const pace = (top.x * top.vy - top.y * top.vx) / (away * away);
    boss.pace += (pace - boss.pace) * (1 - Math.exp(-dt / BOSS.notices));
    if (boss.isLocked || boss.mood === 'blasting' || boss.shotsLeft > 0 || this.bare > 0) return;
    const isLeading = boss.mood === 'warning' && boss.act !== 'comet' && boss.act !== 'motes';
    const wait = Math.max(0, BOSS.warn[boss.act] - boss.since);
    const speed = boss.act === 'shot' ? BOSS.shotSpeed : BOSS.fanSpeed;
    const flight = boss.act === 'blast' ? 0 : Math.max(0, away - boss.r) / speed;
    const wanted = Math.atan2(top.y, top.x) + (isLeading ? boss.pace * (wait + flight) * BOSS.lead : 0);
    boss.gaze += clamp(shortestTurn(boss.gaze, wanted), -8 * dt, 8 * dt);
  }

  private think(away: number, dt: number): void {
    const { world } = this;
    const { boss, top } = world;
    const canSee = top.down < 0 && away < 960;
    const isOpen = this.coats.length > 0 && this.isOpenAt(Math.atan2(top.y, top.x));
    boss.clear = canSee && isOpen ? boss.clear + dt : 0;
    const round = Math.abs(top.x * top.vy - top.y * top.vx) / away;
    const isIdle = canSee && round < 130 && !this.tail?.held;
    boss.bored = clamp(boss.bored + (isIdle ? dt / WEAVER.boredom : -dt), 0, 1);
    this.fireRow(dt);
    const justRisen = top.safe > 0.7 && top.dashing <= 0;
    if (this.bare > 0) {
      this.bare = boss.open = Math.max(0, this.bare - dt);
      if (this.bare > 0) return;
      // You let it get dressed again.
      this.become('awake');
      boss.rest = 0.9;
      this.dressIn(Math.max(1, boss.wounds));
      tell(world, 'ring-warn', 0, 0, { size: WEAVER.coats[0]! });
    } else if (boss.mood === 'reeling') {
      if (boss.since < boss.reelFor) return;
      this.become('awake');
      boss.rest = 1.4;
      this.dressIn(boss.wounds + 1);
      this.string();
    } else if (boss.mood === 'warning') this.windUp();
    else if (boss.mood === 'blasting') {
      this.blast(dt);
      if (boss.since > BOSS.blastFor) this.settle();
    } else if (boss.mood === 'awake') {
      if (boss.shotsLeft > 0 || justRisen || !canSee) return;
      boss.rest -= dt;
      if (boss.clear > WEAVER.clearFor && boss.sinceBlast > WEAVER.blastEvery) {
        this.next.length = 0;
        return this.warn('blast');
      }
      const hasComet = world.shots.some(({ kind }) => kind === 'comet');
      if (boss.bored >= 1 && !hasComet && boss.rest <= 0) {
        boss.bored = 0;
        return this.warn('comet');
      }
      if (boss.rest > 0) return;
      if (!this.next.length) this.next = [...this.newAttack()];
      const act = this.next.shift()!;
      if (act === 'stamp') this.stamp();
      else if (act === 'hoop') this.throwHoop();
      else this.warn(act === 'comet' && hasComet ? 'fan' : act);
    }
  }

  /** Each phase first shows what it has, one thing at a time, and then mixes it up. */
  private newAttack(): readonly WeaverAct[] {
    const { world } = this;
    const all = WEAVER.attacks[world.boss.wounds]!;
    let pick = this.turns;
    if (pick >= WEAVER.lessons[world.boss.wounds]!) {
      pick = Math.floor(chance(world) * (all.length - 1));
      if (pick >= this.pick) pick++;
    }
    this.pick = pick;
    this.turns++;
    return all[pick]!;
  }

  private rest(): void {
    const { boss } = this.world;
    boss.rest = (this.next.length ? WEAVER.beat : WEAVER.rest)[boss.wounds]!;
  }

  private settle(): void {
    this.become('awake');
    this.act = undefined;
    this.rest();
  }

  private warn(act: BossAct): void {
    const { world } = this;
    world.boss.act = act;
    this.act = act;
    this.become('warning');
    this.aim();
    tell(world, 'boss-warn', 0, 0, { act, angle: world.boss.gaze });
  }

  private aim(): void {
    const { boss } = this.world;
    if (boss.act === 'motes') return;
    const prongs = boss.act !== 'fan' ? 1 : 3 + 2 * Math.min(1, boss.wounds);
    boss.lanes = Array.from({ length: prongs }, (_, i) => boss.gaze + (i - (prongs - 1) / 2) * BOSS.fanApart);
  }

  private windUp(): void {
    const { world } = this;
    const { boss } = world;
    if (!boss.isLocked) this.aim();
    if (!boss.isLocked && boss.since > BOSS.warn[boss.act] - BOSS.locked[boss.act]) {
      boss.isLocked = true;
      tell(world, 'boss-lock', 0, 0, { act: boss.act, angle: boss.gaze });
    }
    if (boss.since < BOSS.warn[boss.act]) return;
    const { act, gaze } = boss;
    const from = (angle: number): [number, number] => [Math.cos(angle) * boss.r, Math.sin(angle) * boss.r];
    tell(world, act === 'blast' ? 'boss-blast' : 'boss-spit', ...from(gaze), { act, angle: gaze });
    if (act === 'blast') {
      boss.sinceBlast = 0;
      return this.become('blasting');
    }
    if (act === 'fan')
      for (const lane of boss.lanes) fire(world, 'pellet', ...from(lane), lane, BOSS.fanSpeed);
    else if (act === 'comet')
      fire(world, 'comet', ...from(gaze), gaze, BOSS.comet.speed).life = BOSS.comet.life;
    else if (act === 'motes')
      for (let i = 0; i <= boss.wounds; i++) {
        const angle = gaze + (i - boss.wounds / 2) * 0.9;
        const far = (this.outer?.r ?? boss.r) + 60;
        fire(world, 'mote', Math.cos(angle) * far, Math.sin(angle) * far, angle, BOSS.moteSpeed);
      }
    this.settle();
    if (act !== 'shot') return;
    boss.lanes = [gaze];
    boss.isLocked = true;
    boss.shotsLeft = 2 + boss.wounds;
    boss.shotRest = 0;
  }

  /** Down one line, one after the other. */
  private fireRow(dt: number): void {
    const { world } = this;
    const { boss } = world;
    if (boss.shotsLeft <= 0) return;
    boss.shotRest -= dt;
    if (boss.shotRest > 0) return;
    const lane = boss.lanes[0] ?? boss.gaze;
    const [x, y] = [Math.cos(lane) * boss.r, Math.sin(lane) * boss.r];
    fire(world, 'pellet', x, y, lane, BOSS.shotSpeed * BOSS.shotPace[boss.wounds]!);
    boss.shotRest = BOSS.shotGap;
    if (--boss.shotsLeft > 0) return tell(world, 'boss-spit', x, y, { act: 'shot', angle: lane });
    boss.isLocked = false;
    boss.lanes.length = 0;
  }

  private blast(dt: number): void {
    const { world } = this;
    const { boss, top } = world;
    const [cos, sin] = [Math.cos(boss.gaze), Math.sin(boss.gaze)];
    const reach = Math.min(1200, 200 + boss.since * 5200);
    for (let far = 420; far < reach; far += 70)
      spread(world, cos * far, sin * far, BOSS.blastHalf + 25, -7 * dt);
    const along = top.x * cos + top.y * sin;
    const across = Math.abs(top.y * cos - top.x * sin);
    if (along > 0 && along < reach && across < BOSS.blastHalf + MOVE.r) hurtTop(world, 0, 0, 2);
  }

  // Its legs.

  /** The leg nearest to you that has nothing else to do. */
  private stamp(): void {
    const { world } = this;
    const { top } = world;
    const at = Math.atan2(top.y, top.x);
    const free = this.feet.filter(({ does }) => does === 'stand' || does === 'step');
    const foot = free.sort(
      (a, b) => Math.abs(shortestTurn(at, a.home)) - Math.abs(shortestTurn(at, b.home)),
    )[0];
    this.rest();
    if (!foot) return;
    Object.assign(foot, { does: 'aim', since: 0, isLocked: false, from: { x: foot.x, y: foot.y } });
    this.mark(foot);
    tell(world, 'foe-warn', foot.x, foot.y, { angle: at });
  }

  /** Where it will come down: where you are going. */
  private mark(foot: Foot): void {
    const { top } = this.world;
    const left = WEAVER.stampWarn - foot.since;
    const [x, y] = [top.x + top.vx * left * 0.5, top.y + top.vy * left * 0.5];
    const away = Math.hypot(x, y) || 1;
    // Never further than its leg, and never into its own wool.
    const inside = clamp(away, (this.outer?.r ?? 120) + 90, WEAVER.pins + 20) / away;
    foot.to = { x: x * inside, y: y * inside };
  }

  private step(foot: Foot, to: Vec): void {
    Object.assign(foot, { does: 'step', since: 0, isLocked: false, from: { x: foot.x, y: foot.y }, to });
  }

  private moveFeet(dt: number): void {
    const { world } = this;
    const { top } = world;
    for (const foot of this.feet) {
      foot.since += dt;
      const { from, to } = foot;
      if (foot.does === 'step' || foot.does === 'flinch') {
        const share = Math.min(1, foot.since / (foot.does === 'step' ? 0.42 : 0.3));
        const eased = share * share * (3 - 2 * share);
        foot.x = from.x + (to.x - from.x) * eased;
        foot.y = from.y + (to.y - from.y) * eased;
        foot.up = Math.sin(share * Math.PI) * 0.45;
        if (share >= 1) Object.assign(foot, { does: 'stand', since: 0, up: 0 });
      } else if (foot.does === 'aim') {
        if (!foot.isLocked) {
          this.mark(foot);
          if (foot.since > WEAVER.stampWarn - WEAVER.stampLocked) {
            foot.isLocked = true;
            tell(world, 'boss-lock', foot.to.x, foot.to.y, { act: 'motes' });
          }
        }
        foot.up += (1 - foot.up) * (1 - Math.exp(-7 * dt));
        const near = 1 - Math.exp(-5 * dt);
        foot.x += (foot.to.x - foot.x) * near;
        foot.y += (foot.to.y - foot.y) * near;
        if (foot.since > WEAVER.stampWarn) Object.assign(foot, { does: 'fall', since: 0 });
      } else if (foot.does === 'fall') {
        const share = Math.min(1, foot.since / WEAVER.stampLands);
        foot.up = 1 - share * share;
        foot.x += (foot.to.x - foot.x) * share;
        foot.y += (foot.to.y - foot.y) * share;
        if (share < 1) continue;
        Object.assign(foot, { does: 'planted', since: 0, up: 0, life: 3 });
        tell(world, 'wall', foot.x, foot.y, { size: 1 });
        spread(world, foot.x, foot.y, WEAVER.stamp, -0.5);
        const away = Math.hypot(top.x - foot.x, top.y - foot.y);
        if (away < WEAVER.stamp) hurtTop(world, foot.x, foot.y);
      } else if (foot.does === 'planted') {
        const away = Math.hypot(top.x - foot.x, top.y - foot.y) || 1;
        if (away < 34 + MOVE.r && top.down < 0) {
          if (top.dashing > 0 || top.ram > 0) this.tickle(foot, 3);
          else {
            // Plush: you bounce off.
            const [nx, ny] = [(top.x - foot.x) / away, (top.y - foot.y) / away];
            const into = -(top.vx * nx + top.vy * ny);
            [top.x, top.y] = [foot.x + nx * (34 + MOVE.r), foot.y + ny * (34 + MOVE.r)];
            if (into > 0) [top.vx, top.vy] = [top.vx + nx * into * 1.6, top.vy + ny * into * 1.6];
          }
        }
        if (foot.does === 'planted' && foot.since > WEAVER.planted) this.step(foot, footOf(foot.home));
      } else if (foot.does === 'stand') {
        // It shuffles after its body, now and then.
        const home = footOf(foot.home);
        if (Math.hypot(home.x - foot.x, home.y - foot.y) > 30 && this.world.boss.mood !== 'drinking')
          this.step(foot, home);
        else if (Math.abs(this.whirl) > 3 && foot.since > 0.5 + ((foot.home * 7) % 1) * 0.3)
          this.step(foot, home);
      }
    }
  }

  /** Under the sole it is ticklish: it squirms, and stitches jump off its coat. */
  private tickle(foot: Foot, much: number): void {
    const { world, outer } = this;
    foot.life -= much;
    tell(world, 'foe-hit', foot.x, foot.y, { n: Math.max(0, foot.life) });
    if (foot.life > 0) return;
    this.giggle = 1;
    Object.assign(foot, { does: 'flinch', since: 0, from: { x: foot.x, y: foot.y }, to: footOf(foot.home) });
    addToChain(world);
    tell(world, 'boss-counter', foot.x, foot.y, {});
    world.boss.rest = Math.max(world.boss.rest, 0.7);
    if (outer) this.loosen(outer, WEAVER.tickle, true);
  }

  // Its hoops.

  private throwHoop(): void {
    const { world } = this;
    const { boss, top } = world;
    const count = WEAVER.gaps[boss.wounds]!;
    const side = chance(world) < 0.5 ? -1 : 1;
    const first = Math.atan2(top.y, top.x) + side * (0.45 + 0.35 * chance(world));
    this.hoops.push({
      gaps: Array.from({ length: count }, (_, i) => first + (i / count) * TAU),
      half: WEAVER.gapHalf[boss.wounds]!,
      since: 0,
      isLocked: false,
      r: WEAVER.hoopFrom,
      tint: WEAVER.webs[boss.wounds]!,
      hasHit: false,
    });
    boss.rest = WEAVER.hoopWarn + (this.next.length ? WEAVER.beat : WEAVER.rest)[boss.wounds]!;
    tell(world, 'ring-warn', 0, 0, { size: WEAVER.hoopFrom });
  }

  private moveHoops(dt: number): void {
    const { world } = this;
    const { top } = world;
    for (const hoop of this.hoops) {
      const before = hoop.since;
      hoop.since += dt;
      if (hoop.since < WEAVER.hoopWarn) continue;
      if (before < WEAVER.hoopWarn) tell(world, 'boss-spit', 0, 0, { act: 'fan' });
      hoop.r = WEAVER.hoopFrom + (hoop.since - WEAVER.hoopWarn) * WEAVER.hoopSpeed;
      const away = Math.hypot(top.x, top.y);
      if (hoop.hasHit || Math.abs(away - hoop.r) > WEAVER.hoopHalf + MOVE.r * 0.6) continue;
      const at = Math.atan2(top.y, top.x);
      if (hoop.gaps.some((gap) => Math.abs(shortestTurn(gap, at)) < hoop.half)) continue;
      // Dash through it, and it only tickles you.
      if (hurtTop(world, 0, 0)) hoop.hasHit = true;
    }
    while (this.hoops[0] && this.hoops[0].r > WEAVER.hoopTo) this.hoops.shift();
  }

  /** Nothing left to hide. It looks at its bare self, looks at you, and starts to knit: a rug for the whole room. */
  private rejoice(dt: number): void {
    const { world } = this;
    const { boss } = world;
    const before = this.rug;
    this.rug = clamp((boss.since - 1) / (WEAVER.joy - 2), 0, 1);
    this.whirl += (Math.sin(boss.since * 2.2) * 3 - this.whirl) * dt * 2;
    this.feet.forEach((foot, i) => {
      if (foot.does === 'stand' && foot.since > 0.16 + (i % 3) * 0.09) this.step(foot, footOf(foot.home));
    });
    this.moveFeet(dt);
    const rounds = 12;
    if (Math.floor(before * rounds) < Math.floor(this.rug * rounds)) {
      const n = Math.floor(this.rug * rounds);
      const far = 90 + n * 62;
      tell(world, 'thread-hum', Math.cos(n * 2.4) * far, Math.sin(n * 2.4) * far, { n, size: 0.6 });
      splash(world, 0, 0, 120 + n * 66);
    }
    if (boss.since < WEAVER.joy || world.phase !== 'play') return;
    world.phase = 'won';
    world.phaseTime = 0;
    tell(world, 'won', 0, 0);
  }
}
