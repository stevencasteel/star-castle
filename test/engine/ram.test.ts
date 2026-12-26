import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameEvent, Intent } from '../../src/engine/model/index.ts';
import { NO_INTENT } from '../../src/engine/model/index.ts';
import { Game, RAM, TICK } from '../../src/engine/sim/index.ts';
import { WHITE } from '../../src/lands/white/sim/index.ts';

/** Whirling round the inner groove of an awake Still that is too tired to throw anything. */
function whirling(seconds: number): {
  game: Game;
  events: GameEvent[];
  run: (s: number, i?: Partial<Intent>) => void;
} {
  const game = new Game(7, WHITE);
  game.start();
  const { world } = game;
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  world.way = 'creature';
  world.foes.length = world.stalks.length = world.drops.length = 0;
  Object.assign(world.top, { x: 500, y: 0, vx: 0, vy: 640 });
  Object.assign(world.boss, { mood: 'awake', rest: 999 });
  const events: GameEvent[] = [];
  const run = (s: number, intent: Partial<Intent> = {}): void => {
    for (let t = 0; t < s; t += TICK) {
      game.tick({ ...NO_INTENT, ...intent });
      world.boss.rest = 999;
      world.boss.bored = 0;
      events.push(...game.takeEvents());
    }
  };
  run(seconds);
  return { game, events, run };
}
const press = (game: Game, run: (s: number, i?: Partial<Intent>) => void): void => {
  const { top } = game.world;
  const away = Math.hypot(top.x, top.y);
  run(TICK, { x: -top.x / away, y: -top.y / away, dash: true });
};

test('whirling loads you, once, and it says so', () => {
  const { game, events } = whirling(RAM.wind + 0.6);
  assert.ok(game.world.top.charge > 1);
  assert.equal(events.filter(({ type }) => type === 'charged').length, 1);
});

test('a loaded slingshot into its open mouth strikes the heart hard and costs you nothing', () => {
  const { game, events, run } = whirling(RAM.wind + 0.3);
  Object.assign(game.world.boss, { open: 2, isBare: true });
  const before = game.world.boss.life;
  press(game, run);
  run(0.6);
  const ram = events.find(({ type }) => type === 'ram');
  assert.ok(ram, 'it never reached the heart');
  assert.ok(before - game.world.boss.life >= 10, `only ${before - game.world.boss.life}`);
  assert.ok(game.world.top.blades.every(Boolean));
  assert.ok(Math.hypot(game.world.top.x, game.world.top.y) > 200, 'you should be flung clear');
});

test('rammed with its mouth shut it feels little, so the moment matters', () => {
  const felt = (open: number): number => {
    const { game, run } = whirling(RAM.wind + 0.3);
    Object.assign(game.world.boss, { open, isBare: open > 0 });
    const before = game.world.boss.life;
    press(game, run);
    run(0.6);
    return before - game.world.boss.life;
  };
  assert.ok(felt(0) > 0 && felt(2) > 4 * felt(0), `${felt(0)} shut, ${felt(2)} open`);
});

test('without the whirl, the same dash hurts you and not the heart', () => {
  const { game, events, run } = whirling(0.3);
  Object.assign(game.world.top, { x: 180, y: 0, vx: 0, vy: 0, safe: 0 });
  for (let i = 0; i < 4; i++) run(0.3, { x: -1 });
  assert.ok(!events.some(({ type }) => type === 'ram'));
  assert.ok(events.some(({ type }) => type === 'hurt'));
});

test('the load is gone soon after you leave the groove', () => {
  const { game, run } = whirling(RAM.wind + 0.3);
  run(0.2, { x: 1 });
  Object.assign(game.world.top, { x: 0, y: 590, vx: 0, vy: 0 });
  run(RAM.keep + 0.1);
  assert.ok(game.world.top.charge <= 1);
});

test('shields cost it strength: the heart feels less behind them', () => {
  const hit = (rings: number): number => {
    const { game, events, run } = whirling(0.1);
    game.world.boss.wounds = rings;
    game.world.boss.life = 50;
    for (let t = 0; t < 400 && game.world.boss.rings.length < rings; t++) run(0.05);
    run(1.5);
    press(game, run);
    run(0.6);
    return events.find(({ type }) => type === 'ram')?.n ?? 0;
  };
  const [bare, one, two] = [hit(0), hit(1), hit(2)];
  assert.ok(bare > one && one > two && two > 0, `${bare} ${one} ${two}`);
});
