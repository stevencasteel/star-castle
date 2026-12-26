// The Bud: a flower of heavy petals round something shy. It opens and shuts in a rhythm you learn.
//   shut       a wall. Bolts are swallowed and thrown back at you: catch those and throw them to crack a petal
//   swelling   the floor shows where the petals will fall; then they slam down, from the outside in
//   open       its heart shows. Shoot it, or dash through a petal to tear it off for good. It aims back at you
//   folding    a tremble, then petals fold from the inside out and flip you off
// It borrows the first land: its movement, shots, colour and arena. world.boss stands in for the heart, so that
// camera, sound, aim and warnings understand it.
import type { Intent, World } from '../../../engine/model/index.ts';
import { outside } from '../../../engine/model/index.ts';
import type { Creature } from '../../../engine/sim/index.ts';
import {
  BOSS,
  FIGHT,
  MOVE,
  ROAD,
  ramDamage,
  rebound,
  addToChain,
  chance,
  fire,
  guardsOf,
  hurtTop,
  splash,
  tell,
} from '../../../engine/sim/index.ts';
import type { Layer } from './petals.ts';
import {
  makeLayer,
  middleOf,
  movePetals,
  petalOver,
  strikePetal,
  tear,
  touchPetals,
  wallAt,
} from './petals.ts';
import { toysOf } from './state.ts';
import { BUD } from './tuning.ts';

export interface Flower {
  mood: 'asleep' | 'shut' | 'swelling' | 'open' | 'folding' | 'reeling' | 'freed';
  /** Seconds in this mood. */
  since: number;
  /** From the inside out. */
  layers: Layer[];
  /** It has already aimed since it opened. */
  hasAimed: boolean;
  /** Seconds since it began to breathe in for its big sigh, or -1. */
  sigh: number;
  /** How fast you go round it, as far as it has noticed: radians a second. */
  pace: number;
}

export class Bud implements Creature {
  readonly flower: Flower = {
    mood: 'asleep',
    since: 0,
    layers: [makeLayer(0)],
    hasAimed: false,
    sigh: -1,
    pace: 0,
  };
  private readonly world: World;
  private push = { x: 0, y: 0 };
  private readonly flung = new WeakSet<object>();

  constructor(world: World) {
    this.world = world;
    this.flower.layers[0]!.grown = 1;
    Object.assign(world.boss, { life: BUD.heartLife[0]!, act: 'fan' });
  }

  update(world: World, intent: Intent, dt: number): void {
    const { flower } = this;
    this.push = intent;
    flower.since += dt;
    world.boss.since += dt;
    const { top } = world;
    const pace = (top.x * top.vy - top.y * top.vx) / (top.x ** 2 + top.y ** 2 || 1);
    flower.pace += (pace - flower.pace) * (1 - Math.exp(-dt / BUD.notices));
    this.keepTime();
    // Nothing turns while the floor is showing what will be hit, nor while it lies open.
    const isStill =
      flower.mood === 'open' || (flower.mood === 'swelling' && flower.since > BUD.swell - BUD.still);
    movePetals(world, flower.layers, isStill ? 0 : 1, dt);
    if (flower.mood === 'freed') return;
    this.pounce();
    this.breathe(dt);
    this.scatter();
    touchPetals(world, flower.layers, dt);
    this.touchHeart();
    this.strike();
  }

  private become(mood: Flower['mood']): void {
    this.flower.mood = mood;
    this.flower.since = 0;
  }

  private keepTime(): void {
    const { world, flower } = this;
    const { boss, top } = world;
    const { mood, since, layers } = flower;
    const last = (layers.length - 1) * BUD.apart;
    if (mood === 'asleep') {
      const away = Math.hypot(top.x, top.y);
      if (away > 600 && (away > 900 || !world.shots.length)) return;
      this.rest('awake');
      this.become('shut');
      flower.since = BUD.shut[0]! - 1;
      tell(world, 'boss-wake', 0, 0);
      this.guard();
    } else if (mood === 'shut') {
      if (since < BUD.shut[boss.wounds]! + BUD.guarded * guardsOf(world)) return;
      this.become('swelling');
      tell(world, 'boss-warn', 0, 0, { act: 'fan' });
    } else if (mood === 'swelling') {
      // From the outside in, so that no petal ever falls on another.
      layers.forEach((layer, i) => {
        const at = BUD.swell + (layers.length - 1 - i) * BUD.apart;
        if (layer.isOpening || since < at) return;
        layer.isOpening = true;
        tell(world, 'stalk', 0, 0, { size: 0.8 });
      });
      if (since < BUD.swell + last) return;
      this.become('open');
      flower.hasAimed = false;
    } else if (mood === 'open') {
      this.takeAim();
      if (since < BUD.open[boss.wounds]!) return;
      this.rest('awake');
      this.become('folding');
      tell(world, 'rings-warn', 0, 0);
    } else if (mood === 'folding') {
      layers.forEach((layer, i) => {
        if (since >= BUD.tremble + i * BUD.apart) layer.isOpening = false;
      });
      if (since < BUD.tremble + last + 0.2) return;
      this.become('shut');
      if (boss.wounds) this.sowSeeds();
    } else if (mood === 'reeling') {
      if (since < boss.reelFor) return;
      this.rest('awake');
      if (layers.length) {
        this.become('open');
        flower.hasAimed = true;
        return;
      }
      for (let place = 0; place <= boss.wounds; place++) layers.push(makeLayer(place));
      this.guard();
      this.become('shut');
      flower.since = -BUD.grow;
      tell(world, 'ring-grow', 0, 0, { size: layers.at(-1)!.r });
    } else if (mood === 'freed' && world.phase === 'play' && since > 5) {
      world.phase = 'won';
      world.phaseTime = 0;
      tell(world, 'won', 0, 0);
    }
  }

  /** One more layer for each hollow that feeds it, as far as there is room; and it stays shut longer. */
  private guard(): void {
    const { world, flower } = this;
    const guards = guardsOf(world);
    if (!guards) return;
    const many = Math.min(BUD.layers.length, flower.layers.length + guards);
    while (flower.layers.length < many) flower.layers.push(makeLayer(flower.layers.length));
    tell(world, 'guard', 0, 0, { n: guards, size: flower.layers.at(-1)!.r });
  }

  startled(): void {
    this.hitHeart(ROAD.hits, false);
    this.gape();
  }

  /** It flies open with fright. */
  private gape(): void {
    const { flower } = this;
    if (flower.mood === 'open' || flower.mood === 'reeling' || flower.mood === 'freed') return;
    for (const layer of flower.layers) layer.isOpening = true;
    flower.sigh = -1;
    this.rest('awake');
    this.become('open');
    flower.hasAimed = false;
  }

  /** Thrown over its petals by a flower at the rim, you come down on its head. It gets such a fright that it flies open. */
  private pounce(): void {
    const { world, flower } = this;
    const { boss, top } = world;
    const { landed } = toysOf(world);
    if (!landed || flower.mood === 'asleep') return;
    const away = Math.hypot(landed.x, landed.y);
    if (away > boss.r + MOVE.r + 34 || !flower.layers.length) {
      // On a petal that lies flat: a dive goes through it.
      if (landed.isDive)
        for (const layer of flower.layers) {
          const slot = layer.open > 0.75 ? petalOver(layer, landed.x, landed.y, MOVE.r) : -1;
          if (slot >= 0) tear(world, layer, slot);
        }
      return;
    }
    // Off again, back the way you came, or the way you flew if you hit it in the middle.
    const speed = Math.hypot(top.vx, top.vy) || 1;
    const [nx, ny] = away > 12 ? [landed.x / away, landed.y / away] : [-top.vx / speed, -top.vy / speed];
    const clear = boss.r + MOVE.r + 2;
    Object.assign(top, { x: nx * clear, y: ny * clear, vx: nx * BUD.bounce, vy: ny * BUD.bounce });
    top.safe = Math.max(top.safe, BUD.bounceSafe);
    top.dashRest = 0;
    const damage = landed.isDive ? BUD.dive : BUD.pounce;
    tell(world, 'ram', top.x, top.y, { n: damage, angle: Math.atan2(-ny, -nx) });
    const { wounds } = boss;
    this.hitHeart(damage, false);
    if (boss.wounds === wounds) this.gape();
  }

  /** A blade knocked off in its bowl skids farther than anywhere else: you have to go and fetch it, or come away without. */
  private scatter(): void {
    const { loose, top } = this.world;
    if (this.flower.mood === 'asleep') return;
    for (const blade of loose) {
      if (this.flung.has(blade)) continue;
      this.flung.add(blade);
      const way = Math.atan2(blade.vy, blade.vx);
      const side = blade.id % 2 ? 1 : -1;
      for (const turn of [0, 0.5 * side, -0.5 * side, 1.1 * side, -1.1 * side, 1.7 * side, -1.7 * side]) {
        const [x, y] = [Math.cos(way + turn), Math.sin(way + turn)];
        const [far, half] = [BUD.skid, BUD.skid / 2];
        if (outside(top.x + x * far, top.y + y * far) > -40) continue;
        if (outside(top.x + x * half, top.y + y * half) > -30) continue;
        Object.assign(blade, { vx: x * far * 2.6, vy: y * far * 2.6 });
        break;
      }
    }
  }

  /** What its breath does to the bowl: a ring of wind from the first wound on, and from the second a great sigh. */
  private breathe(dt: number): void {
    const { world, flower } = this;
    const { boss, top } = world;
    const { mood, since } = flower;
    const toys = toysOf(world);
    const isAwake = mood !== 'asleep' && mood !== 'freed';
    // Flower and flowers take turns: those at the rim stand open while it is shut, and fold while it lies open.
    const isShutNow = mood === 'shut' || mood === 'swelling';
    for (const cup of toys.cups) if (cup.isRim) cup.isOpen = isShutNow;
    for (const wind of toys.winds) {
      if (!wind.isBud) continue;
      // It dies down while the petals fold, and then comes from the other side.
      const blows = isAwake && boss.wounds > 0 && mood !== 'folding' && mood !== 'reeling' ? 1 : 0;
      const before = wind.strength;
      wind.strength = Math.max(0, Math.min(1, before + (blows ? 1.6 : -2.6) * dt));
      if (before > 0 && wind.strength === 0) wind.way = wind.way === 1 ? -1 : 1;
    }
    if (flower.sigh < 0) {
      if (boss.wounds < 2 || mood !== 'shut' || since < BUD.sighAt || since - dt >= BUD.sighAt) return;
      flower.sigh = 0;
      tell(world, 'puff', 0, 0, { size: 1 });
      return;
    }
    const before = flower.sigh;
    flower.sigh += dt;
    if (mood === 'reeling' || mood === 'freed' || flower.sigh > BUD.sighWarn + BUD.sighFor) {
      flower.sigh = -1;
      return;
    }
    if (flower.sigh < BUD.sighWarn) return;
    if (before < BUD.sighWarn) tell(world, 'sneeze', 0, 0, { size: 1 });
    // The grooves hold you, and so do you if you push towards it. Otherwise off to the rim, where the flowers are.
    const away = Math.hypot(top.x, top.y) || 1;
    const [nx, ny] = [top.x / away, top.y / away];
    if (top.down >= 0 || top.lift || top.groove >= 0 || top.ram > 0) return;
    if (this.push.x * nx + this.push.y * ny < -BUD.firm) return;
    const gain = Math.min(BUD.sigh * dt, Math.max(0, BUD.sighMost - top.vx * nx - top.vy * ny));
    top.vx += nx * gain;
    top.vy += ny * gain;
  }

  /** The heart follows you, locks, shows its lanes, and then spits: the first land's fan. */
  private takeAim(): void {
    const { world, flower } = this;
    const { boss, top } = world;
    if (boss.mood === 'awake') {
      if (flower.hasAimed || flower.since < BUD.aimAfter) return;
      flower.hasAimed = true;
      Object.assign(boss, { mood: 'warning', act: 'fan', since: 0, isLocked: false });
      tell(world, 'boss-warn', 0, 0, { act: 'fan' });
    }
    if (boss.mood !== 'warning') return;
    const count = BUD.fan[boss.wounds]!;
    if (!boss.isLocked) {
      // Where you will be when it gets there. Going round and round without a thought must not save you.
      const away = Math.hypot(top.x, top.y);
      const wait = Math.max(0, BOSS.warn.fan - boss.since) + Math.max(0, away - boss.r) / BOSS.fanSpeed;
      boss.gaze = Math.atan2(top.y, top.x) + flower.pace * wait;
      boss.lanes = Array.from({ length: count }, (_, i) => boss.gaze + (i - (count - 1) / 2) * BOSS.fanApart);
      if (boss.since < BOSS.warn.fan - BOSS.locked.fan) return;
      boss.isLocked = true;
      tell(world, 'boss-lock', 0, 0, { act: 'fan' });
    }
    if (boss.since < BOSS.warn.fan) return;
    for (const lane of boss.lanes)
      fire(world, 'pellet', Math.cos(lane) * boss.r, Math.sin(lane) * boss.r, lane, BOSS.fanSpeed);
    tell(world, 'boss-spit', 0, 0, { angle: boss.gaze });
    this.rest('awake');
  }

  /** From its first wound on, every time it folds two seeds drift off and look for you. */
  private sowSeeds(): void {
    const { world, flower } = this;
    const layer = flower.layers.at(-1)!;
    const first = Math.floor(chance(world) * layer.petals.length);
    for (let i = 0; i <= world.boss.wounds; i++) {
      const slot =
        (first + Math.round((i * layer.petals.length) / (world.boss.wounds + 1))) % layer.petals.length;
      if (layer.petals[slot]!.life <= 0) continue;
      const angle = middleOf(layer, slot);
      const out = layer.r + 50;
      fire(world, 'mote', Math.cos(angle) * out, Math.sin(angle) * out, angle, BOSS.moteSpeed);
    }
    tell(world, 'boss-spit', 0, 0, { act: 'motes' });
  }

  private rest(mood: World['boss']['mood']): void {
    const { boss } = this.world;
    Object.assign(boss, { mood, since: 0, isLocked: false });
    boss.lanes.length = 0;
  }

  private touchHeart(): void {
    const { top, boss } = this.world;
    const away = Math.hypot(top.x, top.y) || 1;
    if (top.down >= 0 || top.lift || away > boss.r + MOVE.r) return;
    const clear = boss.r + MOVE.r + 1;
    [top.x, top.y] = [(top.x / away) * clear, (top.y / away) * clear];
    if (top.ram > 0 && top.x * top.vx + top.y * top.vy < 0) {
      const damage = ramDamage(top);
      rebound(this.world, damage);
      this.hitHeart(damage, false);
    } else hurtTop(this.world, 0, 0);
  }

  /** Yours against the petals and the heart, before anything else gets to move them. */
  private strike(): void {
    const { world, flower } = this;
    // Hits add shots and may clear them all, so go through a copy and take out only what was used up.
    const spent = new Set(
      [...world.shots].filter((shot) => {
        const isIn = Math.hypot(shot.x, shot.y) < world.boss.r + shot.r + 14;
        // Splinters do nothing to it.
        if (shot.kind === 'chip') return isIn;
        if (shot.kind !== 'bolt' && shot.kind !== 'thrown') return false;
        const isInward = shot.x * shot.vx + shot.y * shot.vy < 0;
        const wall = isInward ? wallAt(flower.layers, shot.x, shot.y, shot.r) : undefined;
        if (wall) strikePetal(world, wall.layer, wall.slot, shot.x, shot.y, shot.kind === 'thrown');
        else if (!isIn) return false;
        else if (shot.kind === 'thrown') this.hitHeart(BUD.thrown, true);
        // A bolt from far out arrives tired.
        else this.hitHeart(shot.age * FIGHT.boltSpeed > BUD.reach ? BUD.tired : BUD.bolt, false);
        return true;
      }),
    );
    if (spent.size) world.shots = world.shots.filter((shot) => !spent.has(shot));
  }

  private hitHeart(damage: number, isThrown: boolean): void {
    const { world, flower } = this;
    const { boss } = world;
    if (flower.mood === 'asleep' || flower.mood === 'freed' || !flower.layers.length) return;
    const isCounter = isThrown && boss.mood === 'warning';
    boss.life -= damage * (isCounter ? 2 : 1);
    addToChain(world);
    tell(world, 'boss-hit', 0, 0, { n: Math.max(0, boss.life), angle: boss.gaze });
    if (boss.life <= 0) this.wound();
    else if (isCounter) {
      tell(world, 'boss-counter', 0, 0, { act: boss.act });
      boss.reelFor = BUD.counterReel;
      this.rest('reeling');
      this.become('reeling');
    }
  }

  /** Every petal flies, and a third of its colour with them. */
  private wound(): void {
    const { world, flower } = this;
    const { boss, top } = world;
    boss.wounds++;
    boss.full = 1 - boss.wounds / BOSS.wounds;
    for (const layer of flower.layers)
      layer.petals.forEach(({ life }, slot) => {
        if (life <= 0) return;
        const angle = middleOf(layer, slot);
        const out = layer.r + layer.long * layer.open * 0.5;
        const more = { ring: layer.place, slot, angle, tint: layer.tint };
        tell(world, 'arc-shed', Math.cos(angle) * out, Math.sin(angle) * out, more);
      });
    flower.layers.length = 0;
    splash(world, 0, 0, 420 + 150 * boss.wounds);
    if (boss.wounds >= BOSS.wounds) {
      world.shots.length = 0;
      this.rest('freed');
      this.become('freed');
      tell(world, 'boss-freed', 0, 0);
      // One last time it opens, for joy.
      for (let place = 0; place < BUD.layers.length; place++)
        flower.layers.push({ ...makeLayer(place), isOpening: true, grown: -0.5 * place });
      return;
    }
    tell(world, 'boss-wound', 0, 0, { n: boss.wounds });
    boss.life = BUD.heartLife[boss.wounds]!;
    boss.reelFor = BUD.reel;
    const away = Math.hypot(top.x, top.y) || 1;
    if (away < 460) {
      [top.vx, top.vy] = [(top.x / away) * 900, (top.y / away) * 900];
      top.safe = Math.max(top.safe, 1);
    }
    this.rest('reeling');
    this.become('reeling');
  }
}
