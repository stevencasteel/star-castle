// The road matters: what a hollow does to the creature while it is theirs, and what it does for you once it is yours.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameEvent } from '../../src/engine/model/index.ts';
import { NO_INTENT } from '../../src/engine/model/index.ts';
import type { Country, Setup } from '../../src/engine/sim/index.ts';
import { BOSS, FIGHT, Game, ROAD, TICK, guardsOf, roadOf } from '../../src/engine/sim/index.ts';
import { LANDS, takeRoad } from '../support/road.ts';

/** In the bowl, with the creature awake and only these hollows yours. */
function meet(country: Country, yours: readonly number[], setup: Setup = {}) {
  const game = new Game(5, country, setup);
  game.start();
  const { world } = game;
  world.foes.length = world.stalks.length = world.drops.length = 0;
  for (const which of yours) world.clearedAt[which] = 0.01;
  const events: GameEvent[] = [];
  const stay = (seconds: number, x = 250, y = 500, until?: () => boolean): void => {
    for (let t = 0; t < seconds && !until?.(); t += TICK) {
      if (world.thrown < 0) Object.assign(world.top, { x, y, vx: 0, vy: 0, safe: 0.2 });
      game.tick(NO_INTENT);
      events.push(...game.takeEvents());
    }
  };
  const count = (type: string): number => events.filter((event) => event.type === type).length;
  stay(12, 250, 500, () => count('boss-wake') > 0 || !['asleep', 'drinking'].includes(world.boss.mood));
  return { game, world, events, stay, count, road: roadOf(world) };
}

for (const country of LANDS) {
  const { id } = country.land;
  test(`${id}: every hollow that is still theirs is one guard more, and those that are yours are none`, () => {
    for (const yours of [[], [1], [0, 2], [0, 1, 2]])
      assert.equal(guardsOf(meet(country, yours).world), 3 - yours.length);
    const alone = meet(country, [], { way: 'creature' });
    alone.stay(6);
    assert.equal(guardsOf(alone.world), 0, 'a creature by itself has only its own');
    assert.equal(alone.count('guard') + alone.count('morsel') + alone.count('help-rise'), 0);
  });

  test(`${id}: they feed it, but not for ever, and you can roll into it first`, () => {
    const { world, road, stay, count, events } = meet(country, [1]);
    world.boss.life = 20;
    stay(ROAD.firstMorsel + 1, 250, 500, () => road.morsels.length > 0);
    assert.ok(road.morsels.length, 'nothing came');
    const [first] = road.morsels;
    assert.notEqual(first!.which, 1, 'what is yours feeds nobody');
    stay(0.1, first!.x, first!.y, () => count('morsel-free') > 0);
    assert.equal(count('morsel-free'), 1);
    const before = world.boss.life;
    stay(20, 250, 500, () => count('swallow') > 0);
    assert.ok(count('swallow') > 0);
    assert.ok(world.boss.life > before - 3 && world.boss.life <= BOSS.lifePerWound[0]!);
    stay(60);
    assert.equal(events.filter(({ type }) => type === 'morsel').length, 2 * ROAD.morsels);
  });
}

test('white: whoever wins all three hollows meets the Still as it always was: bare, and nobody helps', () => {
  const { world, stay, count, road } = meet(LANDS[0]!, [0, 1, 2]);
  stay(8);
  assert.equal(world.boss.rings.length, 0);
  assert.equal(road.helps.length + count('guard') + count('morsel'), 0);
});

for (const country of LANDS.slice(1))
  test(`${country.land.id}: the springs of your hollows throw you onto its head, each once, and it opens`, () => {
    for (const which of [0, 1, 2]) {
      const { world, stay, count, road } = meet(country, [which]);
      stay(4, 250, 500, () => count('help-rise') > 0);
      stay(ROAD.rises + 0.1);
      assert.equal(road.helps.length, 1);
      const [{ x, y }] = road.helps as [(typeof road.helps)[number]];
      world.top.blades[1] = false;
      const { life } = world.boss;
      stay(1, x, y, () => count('help') > 0);
      assert.equal(count('help'), 1);
      stay(ROAD.flight + 0.1, x, y, () => world.thrown < 0 && road.riding < 0);
      const { boss, top } = world;
      assert.ok(boss.life < life || boss.wounds > 0, 'it feels you land');
      if (which === 0) assert.ok(top.blades.every(Boolean), 'your blades are back');
      if (which === 1) assert.equal(top.held, FIGHT.mostHeld);
      if (which === 2) assert.ok(top.charge > 1, 'loaded');
      stay(5, x, y);
      assert.equal(count('help'), 1, 'only once');
    }
  });

test('whoever runs past everything has the harder fight, and wins it all the same', () => {
  for (const country of LANDS) {
    const [honest, hasty] = [[], [0, 1, 2]].map((skips) => takeRoad(country, true, skips, 2, 700));
    const { id } = country.land;
    assert.ok(honest!.wonAt > 0 && hasty!.wonAt > 0, `${id} cannot be won`);
    assert.ok(hasty!.counts.guard! > 0 && !honest!.counts.guard, id);
    assert.ok(hasty!.counts.feed === 3, `${id}: it is seen as you run past`);
  }
});
