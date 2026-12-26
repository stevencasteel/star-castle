// The third beat of the last hollow, and the doll with a name who comes down on the toys of her land.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameEvent, World } from '../../src/engine/model/index.ts';
import { HOLLOWS, NO_INTENT } from '../../src/engine/model/index.ts';
import {
  DOLL,
  Game,
  HOLLOW,
  TICK,
  chiefIn,
  dollLife,
  dollOf,
  hitFoe,
  thievesIn,
} from '../../src/engine/sim/index.ts';
import { silkOf } from '../../src/lands/loom/sim/index.ts';
import { toysOf } from '../../src/lands/garden/sim/index.ts';
import { poolOf } from '../../src/lands/pool/sim/index.ts';
import { boxOf } from '../../src/lands/box/sim/index.ts';
import { worksOf } from '../../src/lands/wheel/sim/index.ts';
import { LANDS } from '../support/road.ts';

/** Everybody who stands in the last hollow bursts. */
function beat(world: World): void {
  const { x, y } = HOLLOWS[2]!;
  for (const foe of [...world.foes])
    if (Math.hypot(foe.home.x - x, foe.home.y - y) < HOLLOW.r && foe.life > 0 && foe.mood !== 'rising')
      hitFoe(world, foe, 99);
}

/** Beats the last hollow down until its third beat, and hands you over to it. */
function peak(index: number) {
  const game = new Game(9, LANDS[index]!);
  game.start();
  const { world } = game;
  const { x, y } = HOLLOWS[2]!;
  const events: GameEvent[] = [];
  const tick = (): void => {
    Object.assign(world.top, { safe: 1 });
    game.tick(NO_INTENT);
    events.push(...game.takeEvents());
  };
  Object.assign(world.top, { x, y: y + 300 });
  for (let i = 0; i < 40 / TICK && world.peakAt < 0; i++) {
    beat(world);
    tick();
  }
  return { game, world, events, tick };
}

for (const [index, country] of LANDS.entries())
  test(`${country.land.id}: its last hollow has a third beat, and is yours only after that`, () => {
    const { world, events, tick } = peak(index);
    assert.ok(
      events.some(({ type }) => type === 'peak'),
      'nothing came',
    );
    assert.ok(world.clearedAt[2]! < 0 && thievesIn(world, 2) >= country.peak!.born.length);
    assert.equal(chiefIn(world, 2), country.peak!.name);
    for (let i = 0; i < 1.5 / TICK; i++) tick();
    for (let i = 0; i < 60 / TICK && world.clearedAt[2]! < 0; i++) {
      beat(world);
      tick();
    }
    assert.ok(world.clearedAt[2]! >= 0, 'it never became yours');
  });

/** Somewhere on a toy of each land. */
const toys: Record<string, (world: World) => { x: number; y: number }> = {
  garden: (world) => near(toysOf(world).cups),
  loom: (world) =>
    near(silkOf(world).threads.map(({ a, b }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }))),
  wheel(world) {
    const wheel = near(worksOf(world).wheels);
    // You have run round it.
    Object.assign(wheel, { share: 0.6, speed: 1 });
    return { x: wheel.x + wheel.r * 0.7, y: wheel.y };
  },
  pool: (world) => near(poolOf(world).wells),
  box: (world) => near(boxOf(world).rows.map(({ bars }) => bars[1]!)),
};
const near = <T extends { x: number; y: number }>(all: readonly T[]): T => {
  const { x, y } = HOLLOWS[2]!;
  const far = (p: T): number => Math.hypot(p.x - x, p.y - y);
  return [...all].sort((a, b) => far(a) - far(b))[0]!;
};

for (const [index, country] of LANDS.entries())
  if (index)
    test(`${country.land.id}: lure ${country.peak!.name} onto a toy of the land and it cracks a whole shell`, () => {
      const { world, events, tick } = peak(index);
      const chief = world.foes.find(({ id }) => id === country.peak!.born[0]!.id)!;
      world.foes = [chief];
      for (let i = 0; i < 2 / TICK; i++) tick();
      assert.equal(dollOf(chief).inside, 3);
      const spot = toys[country.land.id]!(world);
      const it = dollOf(chief);
      Object.assign(chief, { mood: 'charging', since: DOLL.air[3]! - 2 * TICK });
      it.from = { x: chief.x, y: chief.y };
      it.to = { x: spot.x, y: spot.y };
      events.length = 0;
      for (let i = 0; i < 5; i++) tick();
      assert.ok(events.some(({ type }) => type === 'trip'));
      assert.equal(chief.life, dollLife(2));
      assert.ok(events.some(({ type }) => type === 'doll-crack'));
    });
