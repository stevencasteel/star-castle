// Gulp: it has drunk every colour there is, and is still thirsty. It lies in the deepest place with its mouth up, and moons
// go round it.
//   lying     moons turn. Then it does one or two things to you
//   inhaling  it breathes everything in: you, if you let it, and whatever you feed it
//   panting   a breath with its mouth open
//   bare      no moon left: the best moment there is. Then new ones come up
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
import { loosen, raise, strikeMoon, updateMoons } from './moons.ts';
import type { Moon, Pool } from './state.ts';
import { poolOf } from './state.ts';
import type { Act } from './tuning.ts';
import { GULP, MOON } from './tuning.ts';

export type GulpMood = 'asleep' | 'lying' | 'winding' | 'inhaling' | 'panting' | 'bare' | 'choking' | 'freed';

/** What the camera and the sounds know: one of the first land's acts. */
const LIKE = { fan: 'fan', swallow: 'motes', tide: 'motes', moonfall: 'shot' } as const;

export class Gulp implements Creature {
  mood: GulpMood = 'asleep';
  since = 0;
  act: Act = 'fan';
  readonly pool: Pool;
  private readonly world: World;
  private next: Act[] = [];
  private turns = 0;

  constructor(world: World) {
    this.world = world;
    this.pool = poolOf(world);
    raise(world, this.pool);
    for (const moon of this.pool.moons) moon.grown = 1;
    Object.assign(world.boss, { r: GULP.r, life: GULP.life[0]!, act: 'fan' });
  }

  update(world: World, _intent: Intent, dt: number): void {
    const { pool } = this;
    const { boss } = world;
    this.since += dt;
    boss.since += dt;
    const isTired = this.mood === 'panting' || this.mood === 'bare' || this.mood === 'choking';
    boss.isBare = isTired || this.mood === 'inhaling';
    boss.open = isTired ? Math.max(0, this.lasts() - this.since) : 0;
    const wanted = this.mood === 'inhaling' ? 1 : 0;
    pool.breath += (wanted - pool.breath) * (1 - Math.exp(-7 * dt));
    this.updateTides(dt);
    this.keepTime();
    if (this.mood === 'freed') return;
    if (this.mood === 'inhaling') this.inhale(dt);
    updateMoons(world, pool, this.mood !== 'choking', (moon) => this.takeMoon(moon), dt);
    if (this.isFreed()) return;
    if (!pool.moons.length && this.mood !== 'bare' && this.mood !== 'asleep') this.lieBare();
    this.touchHeart();
    if (!this.isFreed()) this.strike();
  }

  /** Asked again after anything that may have ended it. */
  private isFreed(): boolean {
    return this.mood === 'freed';
  }

  private lasts(): number {
    return this.mood === 'panting' ? GULP.open : this.mood === 'bare' ? GULP.bare : GULP.choke;
  }

  private become(mood: GulpMood, body: World['boss']['mood']): void {
    this.mood = mood;
    this.since = 0;
    const { boss } = this.world;
    Object.assign(boss, { mood: body, since: 0, isLocked: false });
    boss.lanes.length = 0;
    this.pool.gaps.length = 0;
    this.pool.fall = undefined;
  }

  private keepTime(): void {
    const { world, pool, since } = this;
    const { boss, top } = world;
    const phase = Math.min(2, boss.wounds);
    if (this.mood === 'asleep') {
      if (Math.hypot(top.x, top.y) > GULP.wakeWithin || top.down >= 0 || world.thrown >= 0) return;
      this.become('lying', 'awake');
      this.since = -0.6;
      tell(world, 'boss-wake', 0, 0);
      if (guardsOf(world)) this.riseMoons();
    } else if (this.mood === 'lying') {
      if (since < GULP.rest[phase]! || Math.hypot(top.x, top.y) > 930 || top.down >= 0) return;
      if (!this.next.length) {
        const rows = GULP.acts[phase]!;
        this.next = [...rows[this.turns++ % rows.length]!];
      }
      this.act = this.next.shift()!;
      this.become('winding', 'warning');
      boss.act = LIKE[this.act];
      if (this.act === 'tide') {
        const first = Math.atan2(top.y, top.x) + 0.8 + chance(world) * 1.6;
        pool.gaps = [first, first + Math.PI];
      }
      tell(world, 'boss-warn', 0, 0, { act: LIKE[this.act] });
    } else if (this.mood === 'winding') this.windUp(phase);
    else if (this.mood === 'inhaling') {
      if (since < GULP.inhale) return;
      // What it cannot keep down.
      const count = GULP.burp[phase]!;
      const turn = chance(world) * TAU;
      for (let i = 0; i < count; i++) {
        const lane = turn + (i / count) * TAU;
        fire(world, 'pellet', Math.cos(lane) * boss.r, Math.sin(lane) * boss.r, lane, GULP.burpSpeed);
      }
      tell(world, 'boss-spit', 0, 0, { angle: boss.gaze });
      this.finish();
    } else if (this.mood === 'panting' || this.mood === 'bare' || this.mood === 'choking') {
      if (since < this.lasts()) return;
      if (!pool.moons.length) {
        this.riseMoons();
        tell(world, 'ring-grow', 0, 0, { size: MOON.radii[phase]! });
      }
      this.become('lying', 'awake');
    } else if (world.phase === 'play' && since > 5) {
      world.phase = 'won';
      world.phaseTime = 0;
      tell(world, 'won', 0, 0);
    }
  }

  /** The ground shows what comes; for the last part of it nothing moves any more. */
  private windUp(phase: number): void {
    const { world, act, since, pool } = this;
    const { boss, top } = world;
    const lasts = GULP.warn[act];
    if (!boss.isLocked) {
      boss.gaze = Math.atan2(top.y, top.x);
      if (act === 'fan') {
        const count = GULP.fan[phase]!;
        boss.lanes = Array.from(
          { length: count },
          (_, i) => boss.gaze + (i - (count - 1) / 2) * BOSS.fanApart,
        );
      } else if (act === 'moonfall') this.aimMoon();
      if (since > lasts - GULP.locked) {
        boss.isLocked = true;
        tell(world, 'boss-lock', 0, 0, { act: LIKE[act] });
      }
    }
    if (since < lasts) return;
    if (act === 'swallow') return this.become('inhaling', 'awake');
    if (act === 'fan') {
      for (const lane of boss.lanes)
        fire(world, 'pellet', Math.cos(lane) * boss.r, Math.sin(lane) * boss.r, lane, GULP.fanSpeed);
      tell(world, 'boss-spit', 0, 0, { angle: boss.gaze });
    } else if (act === 'tide') {
      pool.tides.push({ r: GULP.tideFrom, gaps: [...pool.gaps], hasHit: false });
      tell(world, 'slam', 0, 0, { size: 0.7 });
    } else if (pool.fall && !pool.fall.moon.isLoose) {
      const { moon, angle } = pool.fall;
      loosen(world, moon, angle, GULP.thrown, 0);
      moon.hot = MOON.hot;
    }
    this.finish();
  }

  /** The moon that is nearest to you on its round. It leads you a little. */
  private aimMoon(): void {
    const { world, pool } = this;
    const { top } = world;
    const at = { x: top.x + top.vx * 0.25, y: top.y + top.vy * 0.25 };
    let moon = pool.fall?.moon;
    if (!moon || moon.isLoose || !pool.moons.includes(moon))
      moon = pool.moons
        .filter((each) => !each.isLoose)
        .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
    pool.fall = moon && { moon, angle: Math.atan2(at.y - moon.y, at.x - moon.x) };
  }

  /** Each hollow that still feeds it sends it one more round of moons. */
  private riseMoons(): void {
    const { world, pool } = this;
    const guards = guardsOf(world);
    raise(world, pool, guards);
    if (guards)
      tell(world, 'guard', 0, 0, {
        n: guards,
        size: Math.max(...pool.moons.map(({ place }) => MOON.radii[place]!)),
      });
  }

  /** You on its head: it chokes, and the outermost moons lose their hold. */
  startled(): void {
    const { world, pool } = this;
    this.hitHeart(ROAD.hits, true);
    if (this.mood !== 'choking' || world.boss.reelFor < GULP.choke) return;
    const out = Math.max(...pool.moons.map(({ place }) => place));
    for (const moon of pool.moons)
      if (moon.place === out && !moon.isLoose) loosen(world, moon, moon.angle + 1.9, MOON.byBolt, 0);
  }

  private finish(): void {
    if (this.next.length) {
      this.become('lying', 'awake');
      this.since = GULP.rest[Math.min(2, this.world.boss.wounds)]! - 0.35;
      return;
    }
    this.become('panting', 'awake');
    tell(this.world, 'boss-open', 0, 0, { size: 0.8 });
  }

  private lieBare(): void {
    this.next.length = 0;
    this.become('bare', 'reeling');
    this.world.boss.reelFor = GULP.bare;
    tell(this.world, 'boss-open', 0, 0, { size: 1 });
  }

  /** Slower than you run, so that running always gets you out. */
  private inhale(dt: number): void {
    const { world, pool } = this;
    const { top, boss } = world;
    boss.gaze = Math.atan2(top.y, top.x);
    const draw = (at: { x: number; y: number }, most: number): void => {
      const away = Math.hypot(at.x, at.y) || 1;
      if (away > GULP.from || away < 40) return;
      const step = most * (1 - 0.6 * (away / GULP.from)) * pool.breath * dt;
      at.x -= (at.x / away) * step;
      at.y -= (at.y / away) * step;
    };
    if (top.down < 0 && !top.lift && top.dashing <= 0) draw(top, GULP.draws);
    for (const moon of pool.moons) if (moon.isLoose) draw(moon, GULP.draws * 1.6);
    for (const drop of world.drops) draw(drop, GULP.draws * 0.5);
  }

  /** One of its own comes down on its head, or right into its mouth. */
  private takeMoon(moon: Moon): void {
    const { world } = this;
    const angle = Math.atan2(moon.y, moon.x);
    tell(world, 'arc-burst', moon.x, moon.y, { tint: moon.tint, angle, ring: moon.place });
    splash(world, moon.x, moon.y, 160, moon.tint);
    const isFed = this.mood === 'inhaling';
    this.hitHeart(MOON.hits * (isFed ? 1.5 : 1), isFed || this.mood === 'winding');
  }

  private updateTides(dt: number): void {
    const { world, pool } = this;
    const { top } = world;
    const [away, at] = [Math.hypot(top.x, top.y), Math.atan2(top.y, top.x)];
    for (const tide of pool.tides) {
      tide.r += GULP.tideSpeed * dt;
      if (tide.hasHit || top.down >= 0 || Math.abs(away - tide.r) > GULP.tideHalf + MOVE.r * 0.6) continue;
      if (tide.gaps.some((gap) => isInGap(gap, at))) continue;
      tide.hasHit = true;
      if (top.dashing > 0 || top.lift > 0 || top.safe > 0) {
        addToChain(world);
        tell(world, 'near', top.x, top.y);
      } else hurtTop(world, 0, 0);
    }
    pool.tides = pool.tides.filter(({ r }) => r < GULP.tideTo);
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
      this.hitHeart(damage * (boss.isBare ? BOSS.soft.ram : 0.6), this.mood === 'inhaling');
    } else if (this.mood === 'inhaling' && top.dashing <= 0) {
      // It has you: once round its mouth, and out.
      hurtTop(world, 0, 0);
      top.vx = (top.x / away) * 900;
      top.vy = (top.y / away) * 900;
    } else if (boss.isBare || top.dashing > 0) {
      top.vx = (top.x / away) * 620;
      top.vy = (top.y / away) * 620;
      if (top.dashing <= 0) return;
      top.dashing = 0;
      top.safe = Math.max(top.safe, 0.5);
      this.hitHeart(3, false);
    } else hurtTop(world, 0, 0);
  }

  private strike(): void {
    const { world, pool } = this;
    const spent = new Set(
      [...world.shots].filter((shot) => {
        if (shot.kind !== 'bolt' && shot.kind !== 'thrown') return false;
        if (strikeMoon(world, pool, shot)) return true;
        if (Math.hypot(shot.x, shot.y) >= world.boss.r + shot.r + 14) return false;
        const isThrown = shot.kind === 'thrown';
        const { soft, shut } = BOSS;
        const worth = (world.boss.isBare ? soft : shut)[isThrown ? 'thrown' : 'bolt'];
        this.hitHeart(
          (isThrown ? FIGHT.thrownHit : FIGHT.boltHit) * worth,
          isThrown && (this.mood === 'winding' || this.mood === 'inhaling'),
        );
        return true;
      }),
    );
    if (spent.size) world.shots = world.shots.filter((shot) => !spent.has(shot));
  }

  /** `chokes`: it got something down the wrong way. */
  private hitHeart(damage: number, chokes: boolean): void {
    const { world, mood } = this;
    const { boss } = world;
    if (mood === 'asleep' || mood === 'freed') return;
    boss.life -= damage * (chokes ? 1.5 : 1);
    addToChain(world);
    tell(world, 'boss-hit', 0, 0, {
      n: Math.max(0, Math.ceil(boss.life)),
      angle: boss.gaze,
      size: boss.isBare ? 1 : 0.4,
    });
    if (boss.life <= 0) this.wound();
    else if (chokes) {
      tell(world, 'boss-counter', 0, 0, { act: boss.act });
      this.next.length = 0;
      this.become('choking', 'reeling');
      boss.reelFor = GULP.choke;
    }
  }

  private wound(): void {
    const { world, pool } = this;
    const { boss, top } = world;
    boss.wounds++;
    boss.full = 1 - boss.wounds / BOSS.wounds;
    for (const moon of pool.moons)
      tell(world, 'arc-burst', moon.x, moon.y, { tint: moon.tint, angle: Math.atan2(moon.y, moon.x) });
    pool.moons = [];
    pool.tides.length = 0;
    this.next.length = 0;
    this.turns = 0;
    splash(world, 0, 0, 420 + 150 * boss.wounds);
    if (boss.wounds >= BOSS.wounds) {
      world.shots.length = 0;
      this.become('freed', 'freed');
      tell(world, 'boss-freed', 0, 0);
      return;
    }
    tell(world, 'boss-wound', 0, 0, { n: boss.wounds });
    boss.life = GULP.life[boss.wounds]!;
    const away = Math.hypot(top.x, top.y) || 1;
    if (away < 460) {
      [top.vx, top.vy] = [(top.x / away) * 900, (top.y / away) * 900];
      top.safe = Math.max(top.safe, 1);
    }
    // It gets its breath back, and nothing it says in that time counts as an opening.
    this.become('choking', 'reeling');
    this.since = GULP.choke - 1.4;
    boss.reelFor = 1.4;
  }
}

/** Whether something at this angle slips through. */
export const isInGap = (gap: number, at: number): boolean => {
  const off = ((((at - gap) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
  return Math.abs(off) < GULP.gap;
};
