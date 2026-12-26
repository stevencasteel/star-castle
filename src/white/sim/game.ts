// The order things happen in. Each step lives in its own file.
import type { GameEvent, Intent, World } from '../model/index.ts';
import type { Way } from '../model/index.ts';
import { HOLLOWS, PLACE, RESTS, START, noToys } from '../model/index.ts';
import type { Vec } from '../../math/index.ts';
import { makeBoss } from './boss.ts';
import './charms.ts';
import type { Country, Creature } from './country.ts';
import { HERE, enter } from './country.ts';
import { makeFoes, updateFoes } from './foes.ts';
import { DUEL, duelOf, settle, updateDuel } from './duel.ts';
import { raiseGifts, updateGifts } from './gifts.ts';
import { hollowOf, layLap, updateSprings } from './hollows.ts';
import { creaturePace, paceOf, tickCharms } from './hooks.ts';
import { updateFight } from './fight.ts';
import { makeDrops, updateDrops } from './drops.ts';
import { leaveSome, makePaint, splash, updatePaint } from './paint.ts';
import { findNearMisses, makeScore, updateScore } from './score.ts';
import { tell } from './shared.ts';
import { updateRoad } from './road.ts';
import { updateShots } from './shots.ts';
import { makeStalks, updateStalks } from './stalks.ts';
import { makeTop, updateTop } from './top.ts';
import { FIGHT, GROOVE, HOLLOW } from './tuning.ts';
import { WHITE } from './white.ts';

export const TICK = 1 / 120;

/** From the title you are flung right across the land to the far shore, and see the whole way back. */
const FLIGHT = 2.6;
/** The clock begins here when you come back to a land. */
const LONG_AGO = 10;

/** How far you had come in a land when you left it. */
export interface Memento {
  /** For each hollow, whether it was yours. */
  hollows: readonly boolean[];
  /** Which of its RESTS you had reached. */
  rest: number;
  points: number;
  time: number;
  falls: number;
  /** Trails you had followed to the end. */
  trails?: readonly number[];
  /** Hollows where two charms were still waiting for you. */
  waiting?: readonly number[];
  /** Its rival top has been beaten. */
  duel?: boolean;
}

/** What you bring along, and how you want to play. */
export interface Setup {
  charms?: readonly string[];
  /** Which charms are offered. Without it, the seed decides. */
  luck?: number;
  way?: Way;
  /** Go on from where you left. */
  from?: Memento;
}

export class Game {
  readonly world: World;
  readonly country: Country;
  readonly creature: Creature;
  /** Where you set foot in the land. */
  readonly door: Vec;

  constructor(seed = 7, country = WHITE, { charms = [], luck = seed, way = 'plain', from }: Setup = {}) {
    this.country = country;
    enter(country);
    this.world = {
      time: 0,
      phase: 'title',
      phaseTime: 0,
      seed,
      nextId: 1,
      top: makeTop(PLACE.overlook),
      thrown: -1,
      flight: { from: PLACE.overlook, to: START, lasts: FLIGHT },
      clearedAt: HOLLOWS.map(() => -1),
      secondAt: HOLLOWS.map(() => -1),
      peakAt: -1,
      boss: makeBoss(),
      foes: makeFoes(),
      stalks: makeStalks(),
      drops: makeDrops(),
      shots: [],
      loose: [],
      paint: makePaint(),
      chain: 0,
      chainLeft: 0,
      score: makeScore(),
      charms: [...charms],
      luck,
      gifts: [],
      toys: noToys(),
      way,
      events: [],
    };
    leaveSome(this.world);
    if (way === 'creature') this.world.foes.length = this.world.drops.length = 0;
    if (from) this.goOn(from);
    const isBack = !!from && from.rest > 0;
    this.door = way === 'creature' ? lastRest() : isBack ? RESTS[from.rest]! : START;
    this.world.flight.to = this.door;
    this.creature = country.creature(this.world);
    this.world.events.length = 0;
  }

  /** What was yours when you left still is. */
  private goOn({ hollows, points, time, falls, trails = [], waiting = [], duel }: Memento): void {
    const { world } = this;
    // All of it is long past: nothing leaps or rises again.
    world.time = LONG_AGO;
    Object.assign(world.score, { points, time, falls });
    hollows.forEach((isYours, i) => {
      const hollow = HOLLOWS[i];
      if (!isYours || !hollow) return;
      world.clearedAt[i] = world.secondAt[i] = 0;
      if (i === HOLLOWS.length - 1) world.peakAt = 0;
      world.foes = world.foes.filter((foe) => hollowOf(foe) !== i);
      splash(world, hollow.x, hollow.y, HOLLOW.r * 1.15);
      layLap(world, i);
    });
    for (const drop of world.drops) if (trails.includes(drop.trail)) drop.takenAt = 0;
    for (const which of waiting) if (world.clearedAt[which]! >= 0) raiseGifts(world, which);
    const { dish } = PLACE;
    if (!duel || !dish) return;
    settle(world);
    splash(world, dish.x, dish.y, dish.r + DUEL.room);
    if (waiting.includes(DUEL.gift)) raiseGifts(world, DUEL.gift, dish);
  }

  memento(): Memento {
    const { clearedAt, top, score, gifts, drops } = this.world;
    const { points, owed, time, falls } = score;
    const open = new Set(drops.filter(({ takenAt }) => takenAt < 0).map(({ trail }) => trail));
    const left = gifts.filter(({ taken, sunk }) => taken < 0 && sunk < 0).map(({ which }) => which);
    return {
      hollows: clearedAt.map((at) => at >= 0),
      rest: top.rest,
      points: points + owed,
      time,
      falls,
      trails: [...new Set(drops.map(({ trail }) => trail))].filter((trail) => !open.has(trail)),
      waiting: [...new Set(left)],
      ...(duelOf(this.world)?.mood === 'over' && { duel: true }),
    };
  }

  /** Straight to the shore, ready to play. */
  start(): void {
    this.world.phase = 'play';
    this.world.phaseTime = 0;
    this.world.thrown = -1;
    Object.assign(this.world.top, makeTop(this.door));
  }

  /** Another go: straight to the shore, with a splash. */
  again(): void {
    this.start();
    this.land();
  }

  /** From the title: flung to the shore first. */
  launch(): void {
    this.world.phase = 'play';
    this.world.phaseTime = 0;
    this.world.thrown = 0;
    this.world.flight = { from: PLACE.overlook, to: this.door, lasts: FLIGHT };
    tell(this.world, 'stalk', PLACE.overlook.x, PLACE.overlook.y, { size: 1 });
  }

  private fly(): void {
    const { world } = this;
    const { top, flight } = world;
    const { from, to } = flight;
    world.thrown += TICK;
    const share = Math.min(1, world.thrown / flight.lasts);
    const eased = share * share * (3 - 2 * share);
    const [x, y] = [from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased];
    [top.vx, top.vy] = [(x - top.x) / TICK, (y - top.y) / TICK];
    [top.x, top.y] = [x, y];
    top.turn += 30 * TICK;
    if (share < 1) return;
    if (from !== PLACE.overlook) {
      // Down into the next groove, already whirling. The colour you took with you spills where you land.
      world.thrown = -1;
      const { x: vx, y: vy } = flight.rolls ?? { x: 0, y: -1 };
      Object.assign(top, { vx: vx * GROOVE.cruise, vy: vy * GROOVE.cruise, safe: FIGHT.safeAfterRise });
      splash(world, to.x, to.y, 360);
      tell(world, 'wall', to.x, to.y, { size: 1 });
      return;
    }
    this.start();
    this.land();
  }

  private land(): void {
    const { x, y } = this.door;
    tell(this.world, 'wall', x, y, { size: 1 });
    tell(this.world, 'bloom', x, y, { size: 400 });
  }

  tick(intent: Intent): void {
    const { world } = this;
    if (HERE !== this.country) enter(this.country);
    world.time += TICK;
    world.phaseTime += TICK;
    if (world.phase === 'title') return;
    const before = world.events.length;
    this.play(intent);
    findNearMisses(world);
    tickCharms(world, before, TICK);
    updateScore(world, before, TICK);
  }

  private play(intent: Intent): void {
    const { world, country, creature } = this;
    if (world.thrown >= 0) {
      this.fly();
      if (world.flight.from === PLACE.overlook) return;
      // Off a spring the land goes on below you, and nothing down there can touch you.
      world.top.safe = Math.max(world.top.safe, 0.2);
      updateFoes(world, TICK * paceOf(world));
      updateShots(world, TICK);
      updatePaint(world, TICK);
      updateGifts(world, TICK);
      return;
    }
    updateTop(world, intent, TICK);
    updateDuel(world, intent, TICK);
    updateStalks(world, TICK);
    updateDrops(world, TICK);
    updateFight(world, intent, TICK);
    country.update?.(world, intent, TICK);
    creature.update(world, intent, TICK * creaturePace(world));
    updateFoes(world, TICK * paceOf(world));
    updateShots(world, TICK);
    updatePaint(world, TICK);
    updateGifts(world, TICK);
    updateSprings(world);
    updateRoad(world, creature, TICK);
  }

  takeEvents(): GameEvent[] {
    return this.world.events.splice(0);
  }
}

/** The last place you rest at before the creature. */
const lastRest = (): Vec =>
  RESTS.reduce((best, each) => (Math.hypot(each.x, each.y) < Math.hypot(best.x, best.y) ? each : best));
