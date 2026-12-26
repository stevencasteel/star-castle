// Old Hum: a very old humming top, the biggest there ever was. It is running down, and it is afraid of falling over. That is
// what all the colour was for.
//   humming   it leans, and the lean goes round. Its blades stop everything, but not under its high side
//   winding   the floor shows what comes
//   scraping  one edge of it goes round over the floor
//   swaying   a breath in which it stands quite open
//   reeling   out of step: a chord, or something of its own, met it as it was winding up
//   falling   nothing left to fight. It lies there, and all it needs is somebody to get it spinning again
// world.boss is its body, so that camera, sound, aim and warnings understand it.
import { TAU, clamp, shortestTurn } from '../../../math/index.ts';
import type { Intent, World } from '../../../engine/model/index.ts';
import { tintAt } from '../../../engine/model/index.ts';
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
import type { Box, Thrown } from './state.ts';
import { boxOf } from './state.ts';
import type { Act } from './tuning.ts';
import { HUM } from './tuning.ts';

export type HumMood =
  'asleep' | 'humming' | 'winding' | 'scraping' | 'swaying' | 'reeling' | 'falling' | 'freed';

/** What the camera and the sounds know: one of the first land's acts. */
const LIKE = { fan: 'fan', scrape: 'blast', notes: 'motes', throw: 'comet' } as const;

export class Hum implements Creature {
  mood: HumMood = 'asleep';
  since = 0;
  act: Act = 'fan';
  readonly box: Box;
  private readonly world: World;
  private next: Act[] = [];
  private turns = 0;
  private dropped = 0;
  private braces = 0;
  /** Where you were a tick ago, seen from the middle. */
  private before = 0;

  constructor(world: World) {
    this.world = world;
    this.box = boxOf(world);
    Object.assign(world.boss, { r: HUM.r, life: HUM.life[0]!, act: 'fan' });
  }

  update(world: World, _intent: Intent, dt: number): void {
    const { box } = this;
    const { boss } = world;
    this.since += dt;
    boss.since += dt;
    this.braces = Math.max(0, this.braces - dt);
    const isOpen = this.mood === 'swaying' || this.mood === 'reeling';
    boss.isBare = isOpen;
    boss.open = isOpen ? Math.max(0, this.lasts() - this.since) : 0;
    this.sway(dt);
    this.updateNotes(dt);
    this.updateThrown(dt);
    this.keepTime();
    this.touchIt();
    if (this.mood !== 'freed' && this.mood !== 'falling') this.strike();
    for (const blade of box.blades) {
      blade.jolt = Math.max(0, blade.jolt - 4 * dt);
      if (blade.holds > 0) blade.grown = Math.min(1, blade.grown + 1.4 * dt);
    }
  }

  private lasts(): number {
    return this.mood === 'swaying' ? HUM.open : HUM.reel;
  }

  private become(mood: HumMood, body: World['boss']['mood']): void {
    this.mood = mood;
    this.since = 0;
    const { boss } = this.world;
    Object.assign(boss, { mood: body, since: 0, isLocked: false });
    boss.lanes.length = 0;
    this.box.aims.length = 0;
    if (mood !== 'scraping') this.box.scrape = undefined;
  }

  /** Blades and lean go round. */
  private sway(dt: number): void {
    const { box, mood } = this;
    const phase = Math.min(2, this.world.boss.wounds);
    const isUp = mood === 'humming' || mood === 'winding';
    const wants =
      mood === 'asleep'
        ? 0.15
        : mood === 'scraping'
          ? 1
          : mood === 'falling'
            ? 1 - box.spun
            : mood === 'freed'
              ? 0.08
              : isUp
                ? HUM.lean
                : 0.8;
    box.lean += (wants - box.lean) * (1 - Math.exp(-6 * dt));
    if (mood === 'scraping' && box.scrape) {
      box.low = box.scrape.from + box.scrape.way * HUM.scrapes * box.scrape.at;
      return;
    }
    if (mood === 'winding' && this.act === 'scrape' && box.scrape) {
      box.low += shortestTurn(box.low, box.scrape.from) * (1 - Math.exp(-7 * dt));
      return;
    }
    const slow = mood === 'winding' ? 0.35 : isUp ? 1 : mood === 'asleep' ? 0.4 : 1.6;
    box.low += HUM.sways[phase]! * slow * (mood === 'falling' ? 0.3 + 1.5 * box.spun : 1) * dt;
    const spin = mood === 'freed' ? 9 : mood === 'falling' ? 7 * box.spun ** 2 : HUM.turns[phase]!;
    box.turn += spin * dt;
  }

  private keepTime(): void {
    const { world, since } = this;
    const { boss, top } = world;
    const phase = Math.min(2, boss.wounds);
    if (this.mood === 'asleep') {
      if (Math.hypot(top.x, top.y) > HUM.wakeWithin || top.down >= 0 || world.thrown >= 0) return;
      this.become('humming', 'awake');
      this.since = -0.6;
      tell(world, 'boss-wake', 0, 0);
      this.guard();
    } else if (this.mood === 'humming') {
      if (since < HUM.rest[phase]! || Math.hypot(top.x, top.y) > 930 || top.down >= 0) return;
      if (!this.next.length) {
        const rows = HUM.acts[phase]!;
        this.next = [...rows[this.turns++ % rows.length]!];
      }
      this.begin(this.next.shift()!);
    } else if (this.mood === 'winding') this.windUp(phase);
    else if (this.mood === 'scraping') this.scrape();
    else if (this.mood === 'swaying' || this.mood === 'reeling') {
      if (since < this.lasts()) return;
      this.unfold(phase);
      this.become('humming', 'awake');
    } else if (this.mood === 'falling') this.beSpun();
    else if (world.phase === 'play' && since > 5) {
      world.phase = 'won';
      world.phaseTime = 0;
      tell(world, 'won', 0, 0);
    }
  }

  private begin(act: Act): void {
    const { world, box } = this;
    const { top, boss } = world;
    this.act = act;
    this.become('winding', 'warning');
    boss.act = LIKE[act];
    boss.gaze = Math.atan2(top.y, top.x);
    this.dropped = 0;
    if (act === 'scrape') {
      // From behind you, the way you are going: turn and go through it, or stay ahead.
      const round = top.x * top.vy - top.y * top.vx;
      const way =
        Math.abs(round) > 60 * Math.hypot(top.x, top.y) ? Math.sign(round) : chance(world) < 0.5 ? -1 : 1;
      box.scrape = { from: boss.gaze - way * 0.75, way, at: 0, hasHit: false };
    }
    tell(world, 'boss-warn', 0, 0, { act: LIKE[act] });
  }

  /** The ground shows what comes; for the last part of it nothing moves any more. */
  private windUp(phase: number): void {
    const { world, act, since, box } = this;
    const { boss, top } = world;
    const lasts = HUM.warn[act];
    if (!boss.isLocked) {
      boss.gaze = Math.atan2(top.y, top.x);
      if (act === 'fan') {
        const count = HUM.fan[phase]!;
        boss.lanes = Array.from(
          { length: count },
          (_, i) => boss.gaze + (i - (count - 1) / 2) * BOSS.fanApart,
        );
      } else if (act === 'throw') {
        // Where you will be when it is out there.
        const on = clamp(
          (top.x * top.vy - top.y * top.vx) / Math.max(9e4, top.x ** 2 + top.y ** 2),
          -1.5,
          1.5,
        );
        const at = boss.gaze + on * 0.75;
        box.aims = (phase === 2 ? [-1, 1] : [Math.sign(on) || 1]).map((way) => ({ angle: at, way }));
      } else if (act === 'scrape' && box.scrape) box.scrape.from = boss.gaze - box.scrape.way * 0.75;
      if (since > lasts - HUM.locked) {
        boss.isLocked = true;
        tell(world, 'boss-lock', 0, 0, { act: LIKE[act] });
      }
    }
    if (since < lasts) return;
    if (act === 'scrape') {
      const { scrape } = box;
      this.become('scraping', 'awake');
      box.scrape = scrape;
      tell(world, 'slam', 0, 0, { size: 0.7 });
      return;
    }
    if (act === 'notes') return this.drop(phase);
    if (act === 'fan') {
      for (const lane of boss.lanes)
        fire(world, 'pellet', Math.cos(lane) * 120, Math.sin(lane) * 120, lane, HUM.fanSpeed);
      tell(world, 'boss-spit', 0, 0, { angle: boss.gaze });
    } else {
      for (const aim of box.aims) {
        const blade = box.blades.findIndex((each) => each.holds > 0 && !each.isOut);
        if (blade < 0) break;
        box.blades[blade]!.isOut = true;
        box.thrown.push({ blade, since: 0, ...aim, x: 0, y: 0, hasHit: false });
      }
      tell(world, 'boss-spit', 0, 0, { angle: boss.gaze, act: 'comet' });
    }
    this.finish();
  }

  /** Where you are going, one after the other. */
  private drop(phase: number): void {
    const { world, box } = this;
    const { top } = world;
    const since = this.since - HUM.warn.notes;
    while (this.dropped < HUM.notes[phase]! && this.dropped * HUM.noteEvery <= since) {
      const isWide = this.dropped % 3 === 2;
      const [x, y] = [
        top.x + top.vx * (isWide ? 0.15 : 0.55) + (chance(world) - 0.5) * (isWide ? 320 : 70),
        top.y + top.vy * (isWide ? 0.15 : 0.55) + (chance(world) - 0.5) * (isWide ? 320 : 70),
      ];
      const away = Math.hypot(x, y) || 1;
      const kept = Math.min(840, Math.max(300, away)) / away;
      box.notes.push({
        x: x * kept,
        y: y * kept,
        in: HUM.noteFalls,
        tint: Math.round(tintAt(x * kept, y * kept)),
        gives: this.dropped % 2 === 0,
      });
      this.dropped++;
    }
    if (this.dropped >= HUM.notes[phase]!) this.finish();
  }

  private updateNotes(dt: number): void {
    const { world, box } = this;
    const { top } = world;
    for (const note of box.notes) {
      note.in -= dt;
      if (note.in > 0) continue;
      const away = Math.hypot(top.x - note.x, top.y - note.y);
      tell(world, 'note-down', note.x, note.y, { tint: note.tint, size: HUM.noteR });
      if (away < HUM.noteR + MOVE.r * 0.4 && top.down < 0 && !top.lift && top.safe <= 0 && top.dashing <= 0)
        hurtTop(world, note.x, note.y);
      // It jumps up again, and that one you can catch.
      else if (note.gives && this.mood !== 'falling' && this.mood !== 'freed')
        fire(world, 'pellet', note.x, note.y, Math.atan2(top.y - note.y, top.x - note.x), HUM.noteSpeed);
    }
    box.notes = box.notes.filter((note) => note.in > 0);
  }

  private scrape(): void {
    const { world, box } = this;
    const { top } = world;
    const { scrape } = box;
    if (!scrape) return this.finish();
    const was = scrape.at;
    scrape.at = Math.min(1, this.since / HUM.scrapeFor);
    const edge = (at: number): number => scrape.from + scrape.way * HUM.scrapes * at;
    const away = Math.hypot(top.x, top.y);
    const at = Math.atan2(top.y, top.x);
    // It sweeps: whatever lies between then and now.
    const [off, moved] = [shortestTurn(edge(was), at) * scrape.way, HUM.scrapes * (scrape.at - was)];
    const wide = HUM.scrapeHalf * 0.6 + (MOVE.r * 0.5) / Math.max(200, away);
    if (!scrape.hasHit && top.down < 0 && away < HUM.scrapeTo && off > -wide && off < moved + wide) {
      scrape.hasHit = true;
      if (top.dashing > 0 || top.lift > 0 || top.safe > 0) {
        addToChain(world);
        tell(world, 'near', top.x, top.y);
      } else hurtTop(world, 0, 0);
    }
    if (scrape.at >= 1) this.finish();
  }

  private updateThrown(dt: number): void {
    const { world, box } = this;
    const { top } = world;
    box.thrown = box.thrown.filter((it) => {
      it.since += dt;
      const { x, y } = flightOf(it, it.since / HUM.flies);
      Object.assign(it, { x, y });
      const blade = box.blades[it.blade]!;
      const away = Math.hypot(top.x - x, top.y - y);
      if (!it.hasHit && top.down < 0 && away < HUM.bladeR + MOVE.r) {
        it.hasHit = true;
        if (top.dashing > 0 || top.lift > 0 || top.safe > 0) {
          addToChain(world);
          tell(world, 'near', top.x, top.y);
        } else hurtTop(world, x, y);
      }
      // A good hit in the air, and it never comes home.
      for (const shot of world.shots) {
        if ((shot.kind !== 'bolt' && shot.kind !== 'thrown') || shot.life <= 0) continue;
        if (Math.hypot(shot.x - x, shot.y - y) > HUM.bladeR + shot.r) continue;
        shot.life = 0;
        this.hitBlade(it.blade, shot.kind === 'thrown' ? HUM.holds : HUM.bolt, x, y);
      }
      world.shots = world.shots.filter((shot) => shot.life > 0);
      if (blade.holds <= 0) return false;
      if (it.since < HUM.flies) return true;
      blade.isOut = false;
      return false;
    });
  }

  private finish(): void {
    if (this.next.length) {
      this.become('humming', 'awake');
      this.since = HUM.rest[Math.min(2, this.world.boss.wounds)]! - 0.4;
      return;
    }
    this.become('swaying', 'awake');
    tell(this.world, 'boss-open', 0, 0, { size: 0.8 });
  }

  /** Every blade it has lost grows again, one at a time, except while you are in its way. */
  private unfold(phase: number): void {
    const gone = this.box.blades.filter(({ holds }) => holds <= 0);
    const guards = guardsOf(this.world);
    if (gone.length < Math.max(1, 3 - Math.min(1, phase) - guards)) return;
    for (const blade of gone.slice(0, 2 + phase + guards))
      Object.assign(blade, { holds: this.sturdy, grown: 0, isOut: false });
    tell(this.world, 'ring-grow', 0, 0, { size: HUM.to });
  }

  /** What one of its blades takes: more for every hollow that still sends it colour to plate them with. */
  private get sturdy(): number {
    return HUM.holds + HUM.plated * guardsOf(this.world);
  }

  private guard(): void {
    const { world, box, sturdy } = this;
    const guards = guardsOf(world);
    if (!guards) return;
    for (const blade of box.blades) if (blade.holds > 0) blade.holds = sturdy;
    tell(world, 'guard', 0, 0, { n: guards, size: HUM.to });
  }

  /** You on its head: it is out of step. */
  startled(): void {
    this.hitHeart(ROAD.hits, false);
    if (this.mood === 'reeling' || this.mood === 'falling' || this.mood === 'freed') return;
    this.next.length = 0;
    this.become('reeling', 'reeling');
    this.world.boss.reelFor = HUM.reel;
    tell(this.world, 'boss-counter', 0, 0, { act: this.world.boss.act });
  }

  /** Whether something coming in from this angle gets past its blades: under the high side, or where one is missing. */
  isOpenTo(angle: number): boolean {
    const { box } = this;
    if (this.world.boss.isBare) return true;
    if (Math.abs(shortestTurn(box.low + Math.PI, angle)) < HUM.window + HUM.opens * box.lean) return true;
    return this.bladeAt(angle) < 0;
  }

  /** The blade that stands at this angle, or -1. */
  bladeAt(angle: number): number {
    const { box } = this;
    const step = TAU / HUM.blades;
    const at = (((angle - box.turn) % TAU) + TAU) % TAU;
    const i = Math.floor(at / step);
    const blade = box.blades[i]!;
    const isThere = blade.holds > 0 && !blade.isOut && blade.grown > 0.5;
    return isThere && at / step - i < HUM.fills ? i : -1;
  }

  private hitBlade(i: number, takes: number, x: number, y: number): void {
    const { world, box } = this;
    const blade = box.blades[i]!;
    if (blade.holds <= 0) return;
    blade.holds -= takes;
    blade.jolt = 1;
    const angle = Math.atan2(y, x);
    if (blade.holds > 0)
      return tell(world, 'arc-hit', x, y, {
        n: Math.ceil(blade.holds),
        angle,
        ring: 0,
        slot: i,
        tint: i % 5,
      });
    blade.isOut = false;
    addToChain(world);
    splash(world, x, y, 150, i % 5);
    tell(world, 'arc-burst', x, y, { angle, ring: 0, slot: i, tint: i % 5 });
  }

  private strike(): void {
    const { world } = this;
    const spent = new Set(
      [...world.shots].filter((shot) => {
        if (shot.kind !== 'bolt' && shot.kind !== 'thrown') return false;
        const away = Math.hypot(shot.x, shot.y);
        const isThrown = shot.kind === 'thrown';
        const angle = Math.atan2(shot.y, shot.x);
        const isInward = shot.x * shot.vx + shot.y * shot.vy < 0;
        if (isInward && away < HUM.to + shot.r && away > HUM.from && !this.isOpenTo(angle)) {
          this.hitBlade(this.bladeAt(angle), isThrown ? HUM.thrown : HUM.bolt, shot.x, shot.y);
          if (!isThrown || shot.life <= 1) return true;
          shot.life--;
          return false;
        }
        if (away >= HUM.r + shot.r + 14) return false;
        const { soft, shut } = BOSS;
        const isUnder = this.isUnder(angle);
        const worth = (world.boss.isBare || isUnder ? soft : shut)[isThrown ? 'thrown' : 'bolt'];
        this.hitHeart((isThrown ? FIGHT.thrownHit : FIGHT.boltHit) * worth * (isUnder ? 0.7 : 1), isThrown);
        return true;
      }),
    );
    if (spent.size) world.shots = world.shots.filter((shot) => !spent.has(shot));
  }

  /** Under the high side: that is its belly. */
  private isUnder(angle: number): boolean {
    const { low, lean } = this.box;
    return (
      !this.world.boss.isBare && Math.abs(shortestTurn(low + Math.PI, angle)) < HUM.window + HUM.opens * lean
    );
  }

  private touchIt(): void {
    const { world } = this;
    const { top, boss } = world;
    const away = Math.hypot(top.x, top.y) || 1;
    if (top.down >= 0 || top.lift) return;
    const [nx, ny] = [top.x / away, top.y / away];
    const isDone = this.mood === 'falling' || this.mood === 'freed';
    const isIn = top.vx * nx + top.vy * ny < 0;
    const angle = Math.atan2(top.y, top.x);
    if (!isDone && away < HUM.to + MOVE.r * 0.7 && away > HUM.from && isIn && !this.isOpenTo(angle)) {
      const blade = this.bladeAt(angle);
      if (blade >= 0) {
        const isHard = top.dashing > 0 || top.ram > 0;
        this.hitBlade(blade, top.ram > 0 ? HUM.holds : isHard ? HUM.dash : 0, top.x, top.y);
        // A loaded slingshot goes straight through. Anything else bounces off it: steel on steel.
        if (top.ram > 0) return;
        tell(world, 'clash', top.x, top.y, { size: isHard ? 1 : 0.5 });
        [top.vx, top.vy] = [nx * 700, ny * 700];
        top.dashing = 0;
        top.safe = Math.max(top.safe, 0.2);
        return;
      }
    }
    if (away > HUM.r + MOVE.r) return;
    const clear = HUM.r + MOVE.r + 1;
    [top.x, top.y] = [nx * clear, ny * clear];
    if (!isDone && top.ram > 0 && isIn) {
      const damage = ramDamage(top);
      rebound(world, damage);
      this.hitHeart(damage * (boss.isBare || this.isUnder(angle) ? BOSS.soft.ram : 0.6), false);
      return;
    }
    // Two tops: you bounce off each other, and a dash is felt.
    [top.vx, top.vy] = [nx * 640, ny * 640];
    if (top.dashing <= 0) return;
    top.dashing = 0;
    top.safe = Math.max(top.safe, 0.5);
    tell(world, 'clash', nx * HUM.r, ny * HUM.r, { size: 1 });
    if (!isDone) this.hitHeart(3, false);
  }

  /** A whole row of chimes round its floor. */
  hearChord(angle: number): void {
    const { box, mood } = this;
    if (mood === 'asleep' || mood === 'freed') return;
    if (mood === 'falling') {
      box.spun += HUM.helps;
      return;
    }
    // The blades on your side ring with it, and break.
    for (const off of [-0.45, 0.45]) {
      const blade = this.bladeAt(angle + off);
      if (blade >= 0)
        this.hitBlade(blade, HUM.chord, Math.cos(angle + off) * 190, Math.sin(angle + off) * 190);
    }
    if (mood !== 'winding' || this.braces > 0) return;
    this.hitHeart(5, true);
  }

  private hitHeart(damage: number, isCounter: boolean): void {
    const { world, mood } = this;
    const { boss } = world;
    if (mood === 'asleep' || mood === 'freed' || mood === 'falling') return;
    const isMet = isCounter && mood === 'winding';
    boss.life -= damage * (isMet ? 1.5 : 1);
    addToChain(world);
    tell(world, 'boss-hit', 0, 0, {
      n: Math.max(0, Math.ceil(boss.life)),
      angle: boss.gaze,
      size: boss.isBare ? 1 : 0.4,
    });
    if (boss.life <= 0) this.wound();
    else if (isMet) {
      tell(world, 'boss-counter', 0, 0, { act: boss.act });
      this.next.length = 0;
      this.braces = HUM.reel + HUM.braces;
      this.become('reeling', 'reeling');
      boss.reelFor = HUM.reel;
    }
  }

  private wound(): void {
    const { world, box } = this;
    const { boss, top } = world;
    boss.wounds++;
    boss.full = 1 - boss.wounds / BOSS.wounds;
    box.blades.forEach((blade, i) => {
      const angle = box.turn + ((i + 0.37) * TAU) / HUM.blades;
      if (blade.holds > 0)
        tell(world, 'arc-shed', Math.cos(angle) * 170, Math.sin(angle) * 170, {
          ring: 0,
          slot: i,
          angle,
          tint: i % 5,
        });
      Object.assign(blade, { holds: 0, isOut: false, grown: 0 });
    });
    box.thrown.length = box.notes.length = 0;
    this.next.length = 0;
    this.turns = 0;
    splash(world, 0, 0, 400 + 130 * boss.wounds);
    tell(world, 'boss-wound', 0, 0, { n: boss.wounds });
    const away = Math.hypot(top.x, top.y) || 1;
    if (away < 460) {
      [top.vx, top.vy] = [(top.x / away) * 900, (top.y / away) * 900];
      top.safe = Math.max(top.safe, 1);
    }
    if (boss.wounds >= BOSS.wounds) {
      world.shots.length = 0;
      box.ripples = box.ripples.filter(({ isYours }) => isYours);
      this.become('falling', 'reeling');
      boss.reelFor = 999;
      this.before = Math.atan2(top.y, top.x);
      tell(world, 'hum-falls', 0, 0);
      return;
    }
    boss.life = HUM.life[boss.wounds]!;
    this.become('reeling', 'reeling');
    boss.reelFor = HUM.reel;
    this.since = 0.4;
    // It takes all of them back when it stands again.
    for (const blade of box.blades) blade.holds = 0;
  }

  /** Round and round it, whichever way you like. It never loses what you have given it. */
  private beSpun(): void {
    const { world, box } = this;
    const { top, boss } = world;
    const at = Math.atan2(top.y, top.x);
    const away = Math.hypot(top.x, top.y);
    const step = Math.abs(shortestTurn(this.before, at));
    this.before = at;
    if (top.down < 0 && away < 900 && away > HUM.r && step < 0.1) {
      const was = box.spun;
      box.spun += step / (HUM.rounds * TAU);
      if (Math.floor(was * 8) !== Math.floor(box.spun * 8)) {
        const n = Math.floor(box.spun * 8);
        tell(world, 'hum-turns', 0, 0, { n, size: box.spun });
        splash(world, 0, 0, 260 + 90 * n);
      }
    }
    if (box.spun < 1) return;
    box.spun = 1;
    for (const blade of box.blades) Object.assign(blade, { holds: HUM.holds, grown: 0 });
    splash(world, 0, 0, 1000);
    this.become('freed', 'freed');
    boss.reelFor = 0;
    tell(world, 'boss-freed', 0, 0);
  }
}

/** Where a blade is, `share` of its way out and back. */
export function flightOf(
  { angle, way }: Pick<Thrown, 'angle' | 'way'>,
  share: number,
): { x: number; y: number } {
  const r = 170 + HUM.far * Math.sin(Math.PI * share);
  const at = angle + way * HUM.bends * (share - 0.5);
  return { x: Math.cos(at) * r, y: Math.sin(at) * r };
}
