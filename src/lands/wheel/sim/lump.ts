// Lump: a grumpy heap of clay that somebody left on the wheel. It hides behind coils it rolls round itself.
//   turning    the coils go round, and it smooths out what you have cut. Then it does one or two things to you
//   panting    a breath with its mouth open, its wheel nearly still: the moment for the heart
//   dizzy      you have run round its wheel until everything flew off it, Lump's wits first of all
// world.boss is its body, so that camera, sound, aim and warnings understand it.
import { TAU } from '../../../math/index.ts';
import type { Intent, World } from '../../../engine/model/index.ts';
import type { Creature } from '../../../engine/sim/index.ts';
import {
  BOSS,
  FIGHT,
  MOVE,
  ROAD,
  addToChain,
  chance,
  fire,
  guardsOf,
  hurtTop,
  ramDamage,
  rebound,
  splash,
  tell,
} from '../../../engine/sim/index.ts';
import { cut, isClear, rollOut, stopShot, updateClay } from './clay.ts';
import type { Works } from './state.ts';
import { lumpsWheel, worksOf } from './state.ts';
import type { Act } from './tuning.ts';
import { CLAY, LUMP, WHEEL } from './tuning.ts';

export type LumpMood =
  'asleep' | 'turning' | 'winding' | 'pouring' | 'panting' | 'dizzy' | 'reeling' | 'freed';

/** What the ground has to show, and what the camera and the sounds know: one of the first land's acts. */
const LIKE = { fan: 'fan', pinwheel: 'fan', motes: 'motes', slam: 'blast' } as const;

/** The colour of each coil, from the inside out. */
const TINTS = [0, 1, 3] as const;

export class Lump implements Creature {
  mood: LumpMood = 'asleep';
  since = 0;
  act: Act = 'fan';
  readonly works: Works;
  private readonly world: World;
  private next: Act[] = [];
  private turns = 0;
  private poured = 0;
  private braces = 0;
  /** Which way round its wheel goes by itself. */
  private way = 1;

  constructor(world: World) {
    this.world = world;
    this.works = worksOf(world);
    this.works.coils.push(rollOut(0, 0));
    this.works.coils[0]!.grown = CLAY.grows;
    lumpsWheel(this.works).rest = 0.12;
    Object.assign(world.boss, { r: LUMP.r, life: LUMP.life[0]!, act: 'fan' });
  }

  update(world: World, _intent: Intent, dt: number): void {
    const { works } = this;
    const { boss } = world;
    this.since += dt;
    boss.since += dt;
    this.braces = Math.max(0, this.braces - dt);
    works.hop = 0;
    const wheel = lumpsWheel(works);
    const isTired = this.mood === 'panting' || this.mood === 'reeling' || this.mood === 'dizzy';
    wheel.gives = this.braces > 0 ? LUMP.bracing : LUMP.heavy;
    wheel.rest =
      this.mood === 'freed' || this.mood === 'asleep'
        ? 0.12
        : LUMP.pace[boss.wounds]! * this.way * (isTired ? LUMP.openTurn : 1);
    boss.isBare = isTired;
    boss.open = isTired && this.works.coils.length ? Math.max(0, this.lasts() - this.since) : 0;
    this.updateWaves(dt);
    this.keepTime();
    if (this.mood === 'freed') return;
    updateClay(world, works, this.mood === 'turning' || this.mood === 'winding', dt);
    this.watchWheel();
    this.touchHeart();
    this.strike();
  }

  /** How long it takes to come to its senses. */
  private lasts(): number {
    return this.mood === 'panting' ? LUMP.open : this.mood === 'dizzy' ? LUMP.dizzy : LUMP.reel;
  }

  private become(mood: LumpMood): void {
    this.mood = mood;
    this.since = 0;
  }

  private rest(mood: World['boss']['mood']): void {
    const { boss } = this.world;
    Object.assign(boss, { mood, since: 0, isLocked: false });
    boss.lanes.length = 0;
  }

  private keepTime(): void {
    const { world, works, since } = this;
    const { boss, top } = world;
    const phase = Math.min(2, boss.wounds);
    if (this.mood === 'asleep') {
      const isNear = Math.hypot(top.x, top.y) < LUMP.wakeWithin && top.down < 0;
      if (!isNear || world.thrown >= 0) return;
      this.rest('awake');
      this.become('turning');
      this.since = -0.6;
      tell(world, 'boss-wake', 0, 0);
      this.guard();
    } else if (this.mood === 'turning') {
      if (since < LUMP.rest[phase]!) return;
      if (Math.hypot(top.x, top.y) > 900 || top.down >= 0) return;
      if (!this.next.length) {
        const rows = LUMP.acts[phase]!;
        // The first time round in order, then as it likes, but never the same twice running.
        const row = rows[this.turns++ % rows.length]!;
        this.next = [...row];
      }
      this.act = this.next.shift()!;
      this.become('winding');
      Object.assign(boss, { mood: 'warning', act: LIKE[this.act], since: 0, isLocked: false });
      tell(world, 'boss-warn', 0, 0, { act: LIKE[this.act] });
    } else if (this.mood === 'winding') this.windUp(phase);
    else if (this.mood === 'pouring') this.pour(phase);
    else if (this.mood === 'panting' || this.mood === 'dizzy' || this.mood === 'reeling') {
      if (since < this.lasts()) return;
      if (!works.coils.length) this.rollCoils();
      this.rest('awake');
      this.become('turning');
    } else if (world.phase === 'play' && since > 5) {
      world.phase = 'won';
      world.phaseTime = 0;
      tell(world, 'won', 0, 0);
    }
  }

  /** The ground shows what comes; for the last part of it nothing moves any more. */
  private windUp(phase: number): void {
    const { world, act, since } = this;
    const { boss, top } = world;
    const lasts = LUMP.warn[act];
    if (!boss.isLocked) {
      boss.gaze = Math.atan2(top.y, top.x);
      if (act === 'fan') {
        const count = LUMP.fan[phase]!;
        boss.lanes = Array.from(
          { length: count },
          (_, i) => boss.gaze + (i - (count - 1) / 2) * BOSS.fanApart,
        );
      } else if (act === 'pinwheel') {
        const arms = LUMP.arms[phase]!;
        boss.lanes = Array.from({ length: arms }, (_, i) => boss.gaze + 0.35 + (i * TAU) / arms);
      }
      if (since > lasts - LUMP.locked) {
        boss.isLocked = true;
        tell(world, 'boss-lock', 0, 0, { act: LIKE[act] });
      }
    }
    if (act === 'slam') this.works.hop = Math.sin(Math.min(1, since / lasts) ** 2 * Math.PI);
    if (since < lasts) return;
    if (act === 'pinwheel') {
      this.become('pouring');
      this.poured = 0;
      boss.lanes = [...boss.lanes];
      return;
    }
    if (act === 'fan') {
      for (const lane of boss.lanes)
        fire(world, 'pellet', Math.cos(lane) * boss.r, Math.sin(lane) * boss.r, lane, LUMP.fanSpeed);
      tell(world, 'boss-spit', 0, 0, { angle: boss.gaze });
    } else if (act === 'motes') {
      for (let i = 0; i <= phase; i++) {
        const angle = boss.gaze + Math.PI + (i - phase / 2) * 1.1;
        fire(world, 'mote', Math.cos(angle) * 130, Math.sin(angle) * 130, angle, BOSS.moteSpeed);
      }
      tell(world, 'boss-spit', 0, 0, { act: 'motes' });
    } else {
      this.works.waves.push({ r: LUMP.waveFrom, hasHit: false });
      tell(world, 'slam', 0, 0, { size: 1 });
    }
    this.finish();
  }

  /** Arms of shots, one after the other, swept round by the wheel. */
  private pour(phase: number): void {
    const { world, since } = this;
    const { boss } = world;
    const { speed } = lumpsWheel(this.works);
    while (this.poured * LUMP.pourGap <= since && since < LUMP.pours) {
      const swept = Math.sign(speed || 1) * this.poured * 0.13;
      const lanes = LUMP.arms[phase]!;
      for (let i = 0; i < lanes; i++) {
        const lane = (boss.lanes[i] ?? 0) + swept;
        fire(world, 'pellet', Math.cos(lane) * boss.r, Math.sin(lane) * boss.r, lane, LUMP.pourSpeed);
      }
      if (this.poured % 2 === 0) tell(world, 'boss-spit', 0, 0, { angle: boss.lanes[0]! + swept });
      this.poured++;
    }
    if (since >= LUMP.pours) this.finish();
  }

  /** That was one. After the last of a row it has to catch its breath. */
  private finish(): void {
    if (this.next.length) {
      this.rest('awake');
      this.become('turning');
      this.since = LUMP.rest[Math.min(2, this.world.boss.wounds)]! - 0.35;
      return;
    }
    this.rest('awake');
    this.become('panting');
    tell(this.world, 'boss-open', 0, 0, { size: 0.8 });
  }

  /** Everything flies off a wheel that whirls: the clay, and its wits. */
  private watchWheel(): void {
    if (lumpsWheel(this.works).flung < 1 || this.mood === 'reeling' || this.mood === 'dizzy') return;
    this.daze();
  }

  startled(): void {
    this.hitHeart(ROAD.hits, false);
    if (this.mood === 'reeling' || this.mood === 'freed') return;
    this.daze();
  }

  private daze(): void {
    const { world, works } = this;
    for (const coil of works.coils) {
      for (let i = 0; i < CLAY.slots; i++) {
        // Never even: here it holds, there a whole piece goes.
        const loose = CLAY.flung * (0.55 + 0.9 * chance(world));
        coil.thick[i] = Math.max(0, coil.thick[i]! - loose);
        coil.alone[i] = 0;
      }
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * TAU + coil.place;
        const [x, y] = [Math.cos(angle) * coil.r, Math.sin(angle) * coil.r];
        tell(world, 'arc-shed', x, y, { ring: coil.place, slot: i, angle, tint: coil.tint });
      }
    }
    tell(world, 'boss-counter', 0, 0, { act: world.boss.act });
    this.way *= -1;
    this.braces = LUMP.dizzy + LUMP.braces;
    this.next.length = 0;
    this.rest('reeling');
    world.boss.reelFor = LUMP.dizzy;
    this.become('dizzy');
  }

  private updateWaves(dt: number): void {
    const { world, works } = this;
    const { top } = world;
    for (const wave of works.waves) {
      wave.r += LUMP.waveSpeed * dt;
      const off = Math.abs(Math.hypot(top.x, top.y) - wave.r);
      if (wave.hasHit || off > LUMP.waveHalf + MOVE.r * 0.6 || top.down >= 0) continue;
      wave.hasHit = true;
      // Dashing through it is what a dash is for.
      if (top.dashing > 0 || top.lift > 0 || top.safe > 0) {
        addToChain(world);
        tell(world, 'near', top.x, top.y);
        continue;
      }
      hurtTop(world, 0, 0);
    }
    works.waves = works.waves.filter(({ r }) => r < LUMP.waveTo);
  }

  private touchHeart(): void {
    const { world } = this;
    const { top, boss } = world;
    const away = Math.hypot(top.x, top.y) || 1;
    if (top.down >= 0 || top.lift || away > boss.r + MOVE.r) return;
    const clear = boss.r + MOVE.r + 1;
    [top.x, top.y] = [(top.x / away) * clear, (top.y / away) * clear];
    if (top.ram > 0 && top.x * top.vx + top.y * top.vy < 0) {
      const damage = ramDamage(top);
      rebound(world, damage);
      this.hitHeart(damage * (boss.isBare ? BOSS.soft.ram : 0.6), false);
    } else if (boss.isBare || top.dashing > 0) {
      // Soft as a cushion while it is dizzy: you bounce off and it hurts nobody but Lump.
      top.vx = (top.x / away) * 620;
      top.vy = (top.y / away) * 620;
      if (top.dashing > 0) {
        top.dashing = 0;
        top.safe = Math.max(top.safe, 0.5);
        this.hitHeart(3, false);
      }
    } else hurtTop(world, 0, 0);
  }

  /** Yours against the clay and the heart, before anything else gets to move them. */
  private strike(): void {
    const { world, works } = this;
    const spent = new Set(
      [...world.shots].filter((shot) => {
        if (shot.kind !== 'bolt' && shot.kind !== 'thrown') return false;
        const isInward = shot.x * shot.vx + shot.y * shot.vy < 0;
        const isThrown = shot.kind === 'thrown';
        if (isInward && stopShot(world, works, shot.x, shot.y, shot.r, isThrown)) {
          if (!isThrown || shot.life <= 1) return true;
          shot.life--;
          return false;
        }
        if (Math.hypot(shot.x, shot.y) >= world.boss.r + shot.r + 14) return false;
        const { soft, shut } = BOSS;
        const worth = (world.boss.isBare ? soft : shut)[isThrown ? 'thrown' : 'bolt'];
        this.hitHeart((isThrown ? FIGHT.thrownHit : FIGHT.boltHit) * worth, isThrown);
        return true;
      }),
    );
    if (spent.size) world.shots = world.shots.filter((shot) => !spent.has(shot));
  }

  private hitHeart(damage: number, isThrown: boolean): void {
    const { world, works, mood } = this;
    const { boss } = world;
    if (mood === 'asleep' || mood === 'freed' || !works.coils.length) return;
    const isCounter = isThrown && boss.mood === 'warning';
    boss.life -= damage * (isCounter ? 2 : 1);
    addToChain(world);
    tell(world, 'boss-hit', 0, 0, {
      n: Math.max(0, Math.ceil(boss.life)),
      angle: boss.gaze,
      size: boss.isBare ? 1 : 0.4,
    });
    if (boss.life <= 0) this.wound();
    else if (isCounter) {
      tell(world, 'boss-counter', 0, 0, { act: boss.act });
      this.next.length = 0;
      this.rest('reeling');
      boss.reelFor = LUMP.reel;
      this.become('reeling');
    }
  }

  /** All its clay falls down, and a third of its colour comes out. */
  private wound(): void {
    const { world, works } = this;
    const { boss, top } = world;
    boss.wounds++;
    boss.full = 1 - boss.wounds / BOSS.wounds;
    for (const coil of works.coils)
      for (let slot = 0; slot < 10; slot++) {
        const angle = (slot / 10) * TAU;
        const [x, y] = [Math.cos(angle) * coil.r, Math.sin(angle) * coil.r];
        tell(world, 'arc-shed', x, y, { ring: coil.place, slot, angle, tint: coil.tint });
      }
    works.coils.length = 0;
    works.waves.length = 0;
    this.next.length = 0;
    this.turns = 0;
    this.way = 1;
    splash(world, 0, 0, 420 + 150 * boss.wounds);
    if (boss.wounds >= BOSS.wounds) {
      world.shots.length = 0;
      this.rest('freed');
      this.become('freed');
      tell(world, 'boss-freed', 0, 0);
      return;
    }
    tell(world, 'boss-wound', 0, 0, { n: boss.wounds });
    boss.life = LUMP.life[boss.wounds]!;
    boss.reelFor = LUMP.reel;
    const away = Math.hypot(top.x, top.y) || 1;
    if (away < 460) {
      [top.vx, top.vy] = [(top.x / away) * 900, (top.y / away) * 900];
      top.safe = Math.max(top.safe, 1);
    }
    this.rest('reeling');
    this.become('reeling');
  }

  /** One more than last time, from the inside out. */
  private rollCoils(): void {
    const { world, works } = this;
    for (let place = 0; place <= world.boss.wounds; place++) works.coils.push(rollOut(place, TINTS[place]!));
    this.guard();
    tell(world, 'ring-grow', 0, 0, { size: works.coils.at(-1)!.r });
    // It never closes on you: whatever would grow where you stand is left out.
    const angle = Math.atan2(world.top.y, world.top.x);
    for (const coil of works.coils)
      if (Math.abs(Math.hypot(world.top.x, world.top.y) - coil.r) < 70)
        cut(coil, angle, lumpsWheel(works).turn, 1, 5);
  }

  /** One coil more for each hollow that still feeds it, as far as its wheel is wide. */
  private guard(): void {
    const { world, works } = this;
    const guards = guardsOf(world);
    if (!guards) return;
    const many = Math.min(CLAY.radii.length, works.coils.length + guards);
    while (works.coils.length < many) {
      const place = works.coils.length;
      works.coils.push(rollOut(place, TINTS[place]!));
    }
    tell(world, 'guard', 0, 0, { n: guards, size: works.coils.at(-1)!.r });
  }

  /** Whether its heart shows from where you are. */
  isOpenTo(angle: number): boolean {
    return isClear(this.works, angle);
  }
}
export const isWhirling = (works: Works): boolean => lumpsWheel(works).share * WHEEL.whirls > 400;
