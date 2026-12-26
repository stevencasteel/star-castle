// A quiet corner of the Loom to try things in.
import type { Foe, Intent, World } from '../../../src/engine/model/index.ts';
import { NO_INTENT } from '../../../src/engine/model/index.ts';
import { Game } from '../../../src/engine/sim/index.ts';
import { LOOM, silkOf, spin } from '../../../src/lands/loom/sim/index.ts';
import type { Thread, Weaver } from '../../../src/lands/loom/sim/index.ts';

export const push = (x: number, y: number, more: Partial<Intent> = {}): Intent => ({
  ...NO_INTENT,
  x,
  y,
  ...more,
});

export function begin(seed = 7): { game: Game; world: World; weaver: Weaver } {
  const game = new Game(seed, LOOM);
  game.start();
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  game.world.way = 'creature';
  return { game, world: game.world, weaver: game.creature as Weaver };
}

/** The empty lantern walk with one thread across it, and you below its middle. Nobody else, no other silk. */
export function corner(long = 420): { game: Game; world: World; thread: Thread } {
  const { game, world } = begin();
  world.foes.length = 0;
  silkOf(world).threads.length = 0;
  silkOf(world).posts.length = 0;
  const thread = spin(world, { x: 900 - long / 2, y: 2050 }, { x: 900 + long / 2, y: 2050 }, 1);
  Object.assign(world.top, { x: 900, y: 2150, vx: 0, vy: 0 });
  return { game, world, thread };
}

export function run(game: Game, seconds: number, hands: Intent | ((at: number) => Intent)): void {
  for (let i = 0; i < Math.round(seconds * 120); i++)
    game.tick(typeof hands === 'function' ? hands(i / 120) : hands);
}

/** Puts a thief there, awake, rested and with nothing on its mind. */
export function place(foe: Foe, x: number, y: number): void {
  Object.assign(foe, { x, y, vx: 0, vy: 0, home: { x, y }, mood: 'idle', since: 0, rest: 0 });
}
