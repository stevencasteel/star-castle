import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Intent } from '../../../src/engine/model/index.ts';
import { GROOVES, NO_INTENT, START, outside } from '../../../src/engine/model/index.ts';
import { BOSS, Game, MOVE, TICK, ringsWanted } from '../../../src/engine/sim/index.ts';
import { playThrough } from '../../engine/support/bot.ts';
import { WHITE } from '../../../src/lands/white/sim/index.ts';

const started = (): Game => {
  const game = new Game(7, WHITE);
  game.start();
  return game;
};
const run = (game: Game, seconds: number, intent: Partial<Intent>): void => {
  for (let t = 0; t < seconds; t += TICK) game.tick({ ...NO_INTENT, ...intent });
};

test('the level can be won, by several differently seeded bots', () => {
  for (const seed of [1, 2, 3, 4]) {
    const { wonAt, game } = playThrough(420, seed);
    assert.ok(wonAt > 0, `seed ${seed} never won`);
    assert.ok(game.world.paint.share > 0.97, `only ${game.world.paint.share} of the land has its colour`);
  }
});

test('the same presses always give the same game', () => {
  const [one, two] = [playThrough(30, 5).game.world, playThrough(30, 5).game.world];
  assert.deepEqual(one.top, two.top);
  assert.deepEqual(one.boss, two.boss);
});

test('you are up to speed, and stopped again, in under a third of a second', () => {
  const game = started();
  run(game, 0.3, { x: 1 });
  assert.ok(game.world.top.vx > MOVE.cruise * 0.97);
  run(game, 0.34, {});
  assert.ok(Math.hypot(game.world.top.vx, game.world.top.vy) < 5);
});

test('from anywhere in any groove, pushing out or in leaves it within a quarter of a second', () => {
  for (const [index, groove] of GROOVES.entries())
    for (let step = 0; step < 8; step++)
      for (const side of [1, -1]) {
        const game = started();
        const { top, boss, foes, stalks } = game.world;
        boss.mood = 'freed';
        foes.length = stalks.length = 0;
        const angle = (step * Math.PI) / 4;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        Object.assign(top, {
          x: groove.x + cos * groove.r,
          y: groove.y + sin * groove.r,
          vx: -sin * 600,
          vy: cos * 600,
        });
        run(game, 0.1, {});
        assert.equal(top.groove, index, 'it should be whirling');
        const [dx, dy] = [top.x - groove.x, top.y - groove.y];
        const away = Math.hypot(dx, dy);
        run(game, 0.25, { x: (dx / away) * side, y: (dy / away) * side });
        assert.notEqual(top.groove, index, `still held at ${step} going ${side}`);
        const now = Math.hypot(top.x - groove.x, top.y - groove.y) - groove.r;
        assert.ok(now * side > 25, `only got ${now} away`);
      }
});

test('let go in a groove and it carries you round, all the way', () => {
  const game = started();
  const { top, boss, foes, stalks } = game.world;
  boss.mood = 'freed';
  foes.length = stalks.length = 0;
  Object.assign(top, { x: 0, y: 500, vx: 480, vy: 0 });
  let turned = 0;
  let last = Math.atan2(top.y, top.x);
  for (let t = 0; t < 6; t += TICK) {
    game.tick(NO_INTENT);
    const now = Math.atan2(top.y, top.x);
    turned += Math.atan2(Math.sin(now - last), Math.cos(now - last));
    last = now;
  }
  assert.ok(Math.abs(turned) > Math.PI * 2, `turned ${turned}`);
});

test('nobody is ever stuck: random hands always get moving again, and never leave the land', () => {
  let seed = 11;
  const random = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const game = started();
  const { top } = game.world;
  for (let press = 0; press < 400; press++) {
    const angle = Math.floor(random() * 8) * (Math.PI / 4);
    const from = { x: top.x, y: top.y };
    run(game, 0.6, { x: Math.cos(angle), y: Math.sin(angle), shoot: random() < 0.5 });
    assert.ok(outside(top.x, top.y) < 0);
    if (top.down >= 0 || outside(from.x, from.y) > -300 || top.safe > 0) continue;
    if (Math.hypot(from.x, from.y) < 620) continue;
    if (game.world.stalks.some((stalk) => Math.hypot(stalk.x - from.x, stalk.y - from.y) < 200)) continue;
    if (game.world.foes.some((foe) => Math.hypot(foe.x - from.x, foe.y - from.y) < 260)) continue;
    const moved = (top.x - from.x) * Math.cos(angle) + (top.y - from.y) * Math.sin(angle);
    assert.ok(moved > 15, `press ${press}: moved ${moved} at ${from.x},${from.y}`);
  }
});

/** You against the Still, awake, with nothing else about. */
const facing = (x: number, y: number): Game => {
  const game = started();
  const { top, boss, foes, stalks } = game.world;
  foes.length = stalks.length = 0;
  // As it is by itself: no hollow that is still theirs feeds it.
  game.world.way = 'creature';
  Object.assign(boss, { mood: 'awake', rest: 99 });
  Object.assign(top, { x, y });
  return game;
};

test('you make no colour: running about blank land leaves it blank, and only breaking a thief brings it back', () => {
  const game = started();
  const { paint, top, foes, stalks } = game.world;
  // Without the drops that thieves spilled: those hold colour too.
  stalks.length = game.world.drops.length = 0;
  foes.length = 1;
  paint.amount.fill(0);
  Object.assign(top, { x: -200, y: 2250 });
  for (const way of [1, -1, 1, -1]) run(game, 0.5, { x: way });
  assert.equal(Math.max(...paint.amount), 0);
  const [thief] = foes;
  Object.assign(top, { x: thief!.x - 60, y: thief!.y + 260, safe: 99 });
  run(game, 2, { shoot: true });
  assert.equal(game.world.foes.length, 0, 'the thief should have broken');
  assert.ok(Math.max(...paint.amount) > 0.9);
});

test('a thief sucks the colour out of the ground round it', () => {
  const game = started();
  const { foes, paint } = game.world;
  const before = paint.share;
  Object.assign(game.world.top, { x: foes[0]!.x, y: foes[0]!.y + 700 });
  run(game, 6, {});
  assert.ok(foes[0]!.isDrinking);
  assert.ok(paint.share < before - 0.003, `${before} to ${paint.share}`);
});

test('the Still wakes bare, drinks its bowl white, and grows one more ring each time it is hurt enough', () => {
  const game = started();
  const { boss, paint, top } = game.world;
  Object.assign(top, { x: 0, y: 740, safe: 99 });
  const before = paint.share;
  run(game, BOSS.drinkFor + 0.2, {});
  assert.equal(boss.mood, 'awake');
  assert.equal(boss.rings.length, 0);
  assert.ok(paint.share < before * 0.6);
  for (const [wounds, rings] of [
    [0, 1],
    [1, 2],
    [2, 3],
  ] as const) {
    Object.assign(boss, { mood: 'awake', wounds, life: 10, rest: 99, bored: 0 });
    assert.equal(ringsWanted(boss), rings);
    run(game, BOSS.ringWarn + 0.2, {});
    assert.equal(boss.rings.length, rings);
  }
});

test('a ring growing round you puts you outside it, wherever you stand', () => {
  for (let step = 0; step < 8; step++) {
    const angle = (step * Math.PI) / 4;
    const game = facing(Math.cos(angle) * 140, Math.sin(angle) * 140);
    const { boss, top } = game.world;
    top.safe = 99;
    boss.life = 10;
    // Even pushing straight in at it.
    run(game, BOSS.ringWarn + 1.6, { x: -Math.cos(angle), y: -Math.sin(angle) });
    assert.equal(boss.rings.length, 1);
    assert.ok(Math.hypot(top.x, top.y) > BOSS.ringRadii[0]!, `held inside at ${step}`);
  }
});

test('what the ground shows is what comes: a locked lane never moves, and every shot flies down one', () => {
  for (const act of ['shot', 'fan', 'comet'] as const) {
    const game = facing(0, 560);
    const { boss, top } = game.world;
    Object.assign(boss, { mood: 'warning', act, since: 0, wounds: 2, life: 30 });
    boss.growIn = 99;
    top.safe = 99;
    let locked: number[] | undefined;
    for (let t = 0; t < BOSS.warn[act] + 0.6 && !game.world.shots.length; t += TICK) {
      game.tick({ ...NO_INTENT, x: 1 });
      if (!boss.isLocked) continue;
      locked ??= [...boss.lanes];
      if (boss.mood === 'warning') assert.deepEqual(boss.lanes, locked);
    }
    assert.ok(locked?.length, `${act} never locked`);
    assert.ok(game.world.shots.length > 0);
    for (const { vx, vy } of game.world.shots) {
      const off = Math.min(...locked.map((lane) => Math.abs(Math.sin(Math.atan2(vy, vx) - lane))));
      assert.ok(off < 0.03, `${act} went ${off} off its lane`);
    }
  }
});

test('a thrown shot that meets it winding up stops it, and hurts twice as much', () => {
  const game = facing(0, 400);
  const { boss, top } = game.world;
  Object.assign(boss, { mood: 'warning', act: 'shot', since: 0 });
  top.held = 1;
  top.isOpen = true;
  Object.assign(top, { aim: -Math.PI / 2 });
  const before = boss.life;
  run(game, 0.5, {});
  assert.equal(boss.mood, 'reeling');
  assert.equal(before - boss.life, 6);
});

test('From the title you are flung to the shore, land there, and may play', () => {
  const game = new Game(7, WHITE);
  game.launch();
  const near = Math.hypot(game.world.top.x, game.world.top.y);
  for (let i = 0; i < 150; i++) game.tick({ ...NO_INTENT, x: 1, shoot: true });
  assert.ok(Math.hypot(game.world.top.x, game.world.top.y) > near + 1000);
  assert.equal(game.world.shots.filter(({ kind }) => kind === 'bolt').length, 0);
  for (let i = 0; i < 200; i++) game.tick(NO_INTENT);
  assert.equal(game.world.thrown, -1);
  assert.ok(Math.hypot(game.world.top.x - START.x, game.world.top.y - START.y) < 5);
});
