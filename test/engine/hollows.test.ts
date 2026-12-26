import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameEvent, Intent } from '../../src/engine/model/index.ts';
import { GROOVES, HOLLOWS, NO_INTENT, outside } from '../../src/engine/model/index.ts';
import { enter, dropTrails, Game, HOLLOW, TICK, paintAt, thievesIn } from '../../src/engine/sim/index.ts';
import { WHITE } from '../../src/lands/white/sim/index.ts';

enter(WHITE);

function start(): { game: Game; events: GameEvent[]; run: (s: number, i?: Partial<Intent>) => void } {
  const game = new Game(7, WHITE);
  game.start();
  const events: GameEvent[] = [];
  return {
    game,
    events,
    run: (seconds, intent = {}) => {
      for (let t = 0; t < seconds; t += TICK) {
        game.tick({ ...NO_INTENT, ...intent });
        events.push(...game.takeEvents());
      }
    },
  };
}

/** Rams every thief of a hollow, one after the other, leaving the last `keep` alone. */
function clear({ game, run }: ReturnType<typeof start>, which: number, keep = 0): void {
  const { world } = game;
  const { x, y } = HOLLOWS[which]!;
  const theirs = world.foes.filter(({ home }) => Math.hypot(home.x - x, home.y - y) < HOLLOW.r);
  assert.ok(theirs.length > keep, `nobody lives in hollow ${which}`);
  for (const foe of theirs.slice(0, theirs.length - keep)) {
    foe.life = 1;
    Object.assign(world.top, { x: foe.x, y: foe.y - 20, vx: 0, vy: 1000, ram: 0.1, dashing: 0.1, safe: 1 });
    run(TICK * 2);
    assert.ok(!world.foes.includes(foe), 'it should have burst');
  }
}

for (const [which, hollow] of HOLLOWS.entries())
  test(`hollow ${which}: the last thief gives it all back, and its spring throws you whirling into the next groove`, () => {
    const all = start();
    const { game, events, run } = all;
    const { world } = game;
    clear(all, which, 1);
    assert.ok(!events.some(({ type }) => type === 'hollow'), 'one of them still stands');
    clear(all, which);
    // The last hollow has a third beat.
    if (thievesIn(world, which)) {
      run(1.3);
      clear(all, which);
    }
    world.top.blades[2] = false;
    const drops = world.drops.filter(({ trail }) => trail === dropTrails() + which);
    assert.equal(events.filter(({ type }) => type === 'hollow').length, 1);
    assert.equal(drops.length, HOLLOW.lap);
    for (const { x, y } of drops) assert.ok(outside(x, y) < -30, `a drop out of reach at ${x}, ${y}`);
    assert.ok(paintAt(world.paint, hollow.x, hollow.y) > 0.9);

    world.foes.length = world.stalks.length = 0;
    Object.assign(world.top, { x: hollow.x + 200, y: hollow.y, vx: 0, vy: 0, dashing: 0, ram: 0 });
    run(HOLLOW.rises);
    run(1, { x: -1 });
    assert.ok(
      events.some(({ type }) => type === 'spring'),
      'the spring did nothing',
    );
    run(HOLLOW.flight);
    assert.equal(world.thrown, -1);
    run(0.2);
    assert.ok(world.top.groove >= 0, 'you should land whirling');
    assert.ok(GROOVES[world.top.groove]!.y < hollow.y);
  });

test('before a hollow is yours, its middle is only floor', () => {
  const { game, events, run } = start();
  const { world } = game;
  world.foes.length = world.stalks.length = 0;
  Object.assign(world.top, { x: HOLLOWS[0]!.x, y: HOLLOWS[0]!.y });
  run(2);
  assert.ok(!events.some(({ type }) => type === 'spring'));
});

test('a hollow whose last thief has gone some other way is yours all the same', () => {
  const game = new Game(7, WHITE);
  game.start();
  const { world } = game;
  world.secondAt[0] = world.time;
  world.foes = [];
  game.tick(NO_INTENT);
  assert.ok(world.clearedAt[0]! >= 0);
  assert.ok(world.clearedAt[1]! < 0);
});
