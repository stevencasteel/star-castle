// The Bud's fight by itself: you stand at the edge of its bowl, and nobody else is there.
import type { Flower } from '../../../src/lands/garden/sim/index.ts';
import { Bud, GARDEN } from '../../../src/lands/garden/sim/index.ts';
import { Game, makeTop } from '../../../src/engine/sim/index.ts';

export interface BudGame extends Game {
  readonly flower: Flower;
  readonly bud: Bud;
}

export function budGame(seed = 11): BudGame {
  const game = new Game(seed, GARDEN);
  const { world } = game;
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  world.way = 'creature';
  world.foes.length = world.stalks.length = world.drops.length = 0;
  const bud = game.creature as Bud;
  const start = (): void => {
    world.phase = 'play';
    world.phaseTime = 0;
    Object.assign(world.top, makeTop({ x: 0, y: 700 }), { rest: 1 });
  };
  return Object.assign(game, { flower: bud.flower, bud, start });
}
