// The battle with the Still as a whole: its rhythm, that it is fair, and that courage pays.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BossAct, GameEvent, Intent, World } from '../../../src/engine/model/index.ts';
import { NO_INTENT } from '../../../src/engine/model/index.ts';
import { BOSS, Game, RAM, TICK } from '../../../src/engine/sim/index.ts';
import { Bot } from '../../engine/support/bot.ts';
import { WHITE } from '../../../src/lands/white/sim/index.ts';

/** You in the inner groove, going round, and the Still awake with a whole shield. */
function duel(wounds: number, angle = Math.PI / 2, way = 1, seed = 7): Game {
  const game = new Game(seed, WHITE);
  game.start();
  const { world } = game;
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  world.way = 'creature';
  world.foes.length = world.stalks.length = world.drops.length = 0;
  Object.assign(world.boss, { mood: 'awake', wounds, life: 40, rest: 99, shotRest: 0 });
  const [x, y] = [Math.cos(angle) * 500, Math.sin(angle) * 500];
  for (let t = 0; t < wounds * 1.1 + 1.3; t += TICK) {
    Object.assign(world.top, { x, y, vx: 0, vy: 0, safe: 0.1 });
    Object.assign(world.boss, { rest: 99, bored: 0 });
    game.tick(NO_INTENT);
  }
  Object.assign(world.top, { x, y, vx: -y * 1.28 * way, vy: x * 1.28 * way, safe: 0 });
  Object.assign(world.boss, { pace: 1.28 * way });
  game.takeEvents();
  return game;
}

/** The hands of a circler: round and round, this far out, always shooting. */
const circle = ({ top }: World, r: number): Intent => {
  const away = Math.hypot(top.x, top.y) || 1;
  const out = (r - away) / 60;
  const [x, y] = [(-top.y + top.x * out) / away, (top.x + top.y * out) / away];
  const eighth = Math.round(Math.atan2(y, x) / (Math.PI / 4)) * (Math.PI / 4);
  return { ...NO_INTENT, x: Math.cos(eighth), y: Math.sin(eighth), shoot: true };
};

function battle(seed: number, hands: (world: World) => Intent) {
  const game = new Game(seed, WHITE);
  game.start();
  const { world } = game;
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  world.way = 'creature';
  world.foes.length = 0;
  Object.assign(world.top, { x: 60, y: 690, rest: 3 });
  let [woke, blades, quiet, longest] = [0, 0, 0, 0];
  while (world.time < 260 && world.boss.mood !== 'freed') {
    game.tick(world.top.down < 0 ? hands(world) : NO_INTENT);
    for (const { type } of game.takeEvents()) {
      if (type === 'boss-wake') woke = world.time;
      if (type === 'blade-off') blades++;
    }
    const { boss, shots, top } = world;
    const isBusy =
      !woke ||
      top.down >= 0 ||
      boss.mood !== 'awake' ||
      boss.open > 0 ||
      boss.growIn >= 0 ||
      shots.some(({ kind }) => kind === 'pellet' || kind === 'mote' || kind === 'comet');
    quiet = isBusy ? 0 : quiet + TICK;
    longest = Math.max(longest, quiet);
  }
  return { isWon: world.boss.mood === 'freed', time: world.time - woke, blades, longest };
}

test('catching, throwing back and ramming frees it far sooner than circling far out and shooting', () => {
  for (const seed of [37, 74]) {
    const bot = new Bot('skilled');
    const brave = battle(seed, (world) => bot.play(world));
    const lazy = battle(seed, (world) => circle(world, 690));
    assert.ok(brave.isWon);
    assert.ok(brave.time > 35 && brave.time < 90, `brave took ${brave.time.toFixed(0)} s`);
    assert.ok(lazy.time > brave.time * 2, `lazy ${lazy.time.toFixed(0)}, brave ${brave.time.toFixed(0)}`);
    assert.ok(lazy.blades >= 6 && brave.blades <= 3, `lazy lost ${lazy.blades}, brave ${brave.blades}`);
    assert.ok(brave.longest < 2, `${brave.longest.toFixed(1)} s with nothing to do`);
  }
});

test('its shots find whoever keeps going round without a thought', () => {
  const game = duel(1);
  Object.assign(game.world.boss, { mood: 'warning', act: 'shot', since: 0 });
  const events: GameEvent[] = [];
  for (let t = 0; t < 2.2; t += TICK) {
    game.tick(NO_INTENT);
    events.push(...game.takeEvents());
  }
  assert.ok(events.some(({ type }) => type === 'hurt'));
});

test('its breath runs out after an attack you escape, longer if you caught some, and not if it got you', () => {
  const opens = (what: 'missed' | 'caught' | 'hurt'): number => {
    const game = duel(1);
    const { boss, top } = game.world;
    Object.assign(boss, { rest: 0 });
    boss.plan.next = ['shot'];
    let most = 0;
    for (let t = 0; t < 3; t += TICK) {
      top.safe = what === 'missed' ? 0.4 : top.safe;
      game.tick({ ...NO_INTENT, hold: what === 'caught' });
      if (what === 'missed') boss.plan.isHurt = false;
      most = Math.max(most, boss.open);
      if (boss.open > 0) assert.ok(boss.isBare);
    }
    return most;
  };
  assert.equal(opens('hurt'), 0);
  assert.ok(opens('missed') > 1);
  assert.ok(opens('caught') > opens('missed') + 0.5);
});

test('a ram down its throat stops the big one', () => {
  const game = duel(0);
  const { boss, top } = game.world;
  for (let t = 0; t < RAM.wind + 0.2; t += TICK) {
    game.tick(NO_INTENT);
    Object.assign(boss, { rest: 99, bored: 0 });
  }
  Object.assign(boss, { mood: 'warning', act: 'blast', since: 0, isBare: true });
  const away = Math.hypot(top.x, top.y);
  const inward = { x: -top.x / away, y: -top.y / away };
  const seen: string[] = [];
  for (let t = 0; t < 1.5; t += TICK) {
    game.tick(t === 0 ? { ...NO_INTENT, ...inward, dash: true } : NO_INTENT);
    seen.push(...game.takeEvents().map(({ type }) => type));
  }
  assert.ok(seen.includes('boss-counter'));
  assert.ok(!seen.includes('boss-blast') && !seen.includes('hurt'));
});

test('every attack, and every pair at the end, can be escaped by moving alone', () => {
  const attacks = BOSS.attacks.flatMap((all, wounds) => all.map((acts) => ({ acts, wounds })));
  const big: { acts: readonly BossAct[]; wounds: number } = { acts: ['blast', 'fan'], wounds: 2 };
  for (const { acts, wounds } of [...attacks, big]) {
    for (const way of [1, -1]) {
      // Hands that only ever push one way or another, for a third of a second or so, never catching nor dashing.
      const isUnhurt = (hand: number): boolean => {
        const game = duel(wounds, 0.7 + hand, way);
        const { boss, top } = game.world;
        Object.assign(boss, { rest: 0, bored: 0, sinceBlast: 0 });
        boss.plan.next = [...acts];
        // Hands-off until a person could have seen it coming.
        let push: Partial<Intent> = {};
        for (let i = 0; i < 4.5 / TICK; i++) {
          if (i > 40 && i % 44 === 0) {
            const angle = (Math.floor(((Math.sin(hand * 91.7 + i * 7.3) * 9999) % 1) * 8) * Math.PI) / 4;
            push = { x: Math.cos(angle), y: Math.sin(angle) };
          }
          game.tick({ ...NO_INTENT, ...push });
          boss.bored = 0;
          if (!top.blades.every(Boolean)) return false;
          if (!boss.plan.next.length && boss.mood === 'awake') boss.rest = 99;
        }
        return true;
      };
      const isFree = Array.from({ length: 24 }, (_, hand) => hand).some(isUnhurt);
      assert.ok(isFree, `${acts.join(' then ')} in phase ${wounds + 1} cannot be escaped`);
    }
  }
});
