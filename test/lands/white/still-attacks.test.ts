import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NO_INTENT } from '../../../src/engine/model/index.ts';
import { BOSS, Game, TICK } from '../../../src/engine/sim/index.ts';
import { WHITE } from '../../../src/lands/white/sim/index.ts';

function duel(wounds = 2) {
  const game = new Game(7, WHITE);
  game.start();
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  game.world.way = 'creature';
  const { boss, top, foes, stalks } = game.world;
  foes.length = stalks.length = 0;
  Object.assign(top, { x: 0, y: 520 });
  Object.assign(boss, { mood: 'awake', wounds, life: 12, rest: 99 });
  for (let i = 0; i < 480; i++) {
    boss.bored = 0;
    game.tick(NO_INTENT);
  }
  game.takeEvents();
  assert.equal(boss.rings.length, wounds + 1);
  return game;
}

test('last hit clears hostile shots immediately, then the shield collapses outside in', () => {
  const game = duel();
  const { boss, top, shots } = game.world;
  // Less than a bolt does while its mouth is shut.
  boss.life = 0.4;
  shots.push(
    { id: 100, kind: 'bolt', x: 0, y: 100, vx: 0, vy: -1000, age: 0, life: 1, r: 9 },
    { id: 101, kind: 'pellet', x: top.x, y: top.y, vx: 0, vy: 100, age: 0, life: 1, r: 13 },
  );
  const beats: number[] = [];
  for (let i = 0; i < 90; i++) {
    game.tick(NO_INTENT);
    const events = game.takeEvents();
    assert.ok(!events.some((e) => e.type === 'hurt'));
    const shed = events.filter((e) => e.type === 'arc-shed');
    if (shed.length) {
      assert.equal(shed.length, BOSS.arcs);
      beats.push(shed[0]!.ring!);
    }
  }
  assert.deepEqual(beats, [2, 1, 0]);
  assert.equal(boss.mood, 'freed');
});

test('a timed single return breaks a shield and interrupts the tell behind it', () => {
  const game = duel(0);
  const { boss, top } = game.world;
  Object.assign(boss, { mood: 'warning', act: 'fan', since: 0 });
  Object.assign(top, { aim: -Math.PI / 2, held: 1, isOpen: true });
  for (let i = 0; i < 60; i++) game.tick(NO_INTENT);
  assert.ok(game.takeEvents().some((e) => e.type === 'boss-counter'));
});

test('only marked surviving buds launch, and a player reacting after 300ms can dodge them', () => {
  const game = duel();
  const { boss } = game.world;
  Object.assign(boss, { mood: 'warning', act: 'motes', since: 0, buds: [0, 3, 6] });
  const lost = boss.rings.at(-1)!.arcs[3]!;
  Object.assign(lost, { life: 0, sinceHit: 0 });
  let most = 0;
  for (let t = 0; t < 2.4; t += TICK) {
    game.tick(t < 0.3 ? NO_INTENT : { ...NO_INTENT, x: 1 });
    most = Math.max(most, game.world.shots.filter((s) => s.kind === 'mote').length);
  }
  assert.equal(most, 2);
  assert.ok(!game.takeEvents().some((e) => e.type === 'hurt'));
});

test('the first lane sends one slow pellet into a hands-off orbit, ready to return', () => {
  const game = new Game(7, WHITE);
  game.start();
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  game.world.way = 'creature';
  const { top, boss, foes, stalks } = game.world;
  foes.length = stalks.length = 0;
  Object.assign(top, { x: 0, y: 500, vx: -640, vy: 0 });
  let sent = 0;
  let caught = false;
  let countered = false;
  for (let t = 0; t < 6 && !countered; t += TICK) {
    game.tick({ ...NO_INTENT, hold: !caught || boss.mood !== 'warning' });
    for (const e of game.takeEvents()) {
      if (e.type === 'boss-spit') sent++;
      if (e.type === 'catch') caught = true;
      if (e.type === 'boss-counter') countered = true;
    }
    const pellet = game.world.shots.find((s) => s.kind === 'pellet');
    if (pellet) assert.ok(Math.hypot(pellet.vx, pellet.vy) < BOSS.shotSpeed);
  }
  assert.equal(sent, 1);
  assert.ok(caught);
  assert.ok(countered);
});

function encounter(...ids: number[]) {
  const game = new Game(7, WHITE);
  game.start();
  const w = game.world;
  w.foes = w.foes.filter((f) => ids.includes(f.id));
  w.stalks.length = w.drops.length = 0;
  return game;
}

test('the Poppy draw bends a run sideways without slowing it and holding catch resists it', () => {
  const travel = (hold: boolean) => {
    const game = encounter(-110);
    const { top, foes } = game.world;
    const pod = foes[0]!;
    Object.assign(top, { x: pod.x + 230, y: pod.y + 120 });
    Object.assign(pod, { mood: 'warning', since: 0.25 });
    for (let i = 0; i < 20; i++) game.tick({ ...NO_INTENT, y: -1, hold });
    return top;
  };
  const free = travel(false),
    braced = travel(true);
  assert.ok(free.x < braced.x - 12);
  assert.equal(free.y, braced.y);
  assert.ok(free.vy < 0);
});

test('a single return opens the honey guard and charges a fresh dash', () => {
  const game = encounter(-116);
  const { top, foes, shots } = game.world;
  const pod = foes[0]!;
  Object.assign(top, { x: pod.x, y: pod.y + 100, dashRest: 0.4, spin: 0.45 });
  shots.push({ id: 999, kind: 'thrown', x: pod.x, y: pod.y + 36, vx: 0, vy: -1000, r: 13, life: 1, age: 0 });
  game.tick(NO_INTENT);
  assert.equal(pod.life, 0);
  assert.equal(top.dashRest, 0);
  assert.equal(top.spin, 1);
});

test('the Fern pod calls its skater from beyond ordinary sight with a separate warning', () => {
  for (const paired of [false, true]) {
    const game = encounter(-123, -125);
    const { top, foes } = game.world;
    const [skater, pod] = foes;
    Object.assign(top, { x: pod!.x + 80, y: pod!.y });
    if (!paired) foes.pop();
    // They look up first and only then attack: hence a second, not at once. The skater races round the lake meanwhile.
    Object.assign(skater!, { x: -223, y: 3917 });
    for (let i = 0; i < 126; i++) game.tick(NO_INTENT);
    const warns = game.takeEvents().filter((e) => e.type === 'foe-warn');
    assert.equal(warns.length, paired ? 2 : 0);
    assert.equal(skater!.mood, paired ? 'warning' : 'idle');
    if (paired) assert.ok(skater!.since < 0.1);
  }
});
