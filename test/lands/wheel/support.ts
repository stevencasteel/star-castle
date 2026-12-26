// Lump's fight by itself, and somebody who can play it.
import { shortestTurn } from '../../../src/math/index.ts';
import type { Intent } from '../../../src/engine/model/index.ts';
import { NO_INTENT } from '../../../src/engine/model/index.ts';
import type { Works } from '../../../src/lands/wheel/sim/index.ts';
import { Lump, WHEELHOUSE, lumpsWheel, worksOf } from '../../../src/lands/wheel/sim/index.ts';
import { Game, TICK, makeTop } from '../../../src/engine/sim/index.ts';

export interface LumpGame extends Game {
  readonly lump: Lump;
  readonly works: Works;
}

export const asLump = (game: Game): LumpGame =>
  Object.assign(game, { lump: game.creature as Lump, works: worksOf(game.world) });

export const houseGame = (seed = 11): LumpGame => {
  const game = new Game(seed, WHEELHOUSE);
  game.start();
  return asLump(game);
};

export function lumpGame(seed = 11): LumpGame {
  const game = houseGame(seed);
  const { world } = game;
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  world.way = 'creature';
  world.foes.length = world.stalks.length = world.drops.length = 0;
  Object.assign(world.top, makeTop({ x: 0, y: 700 }), { rest: 1 });
  return game;
}

/** Runs round something at `r`, one way or the other. */
export function runRound(game: Game, x: number, y: number, r: number, way: number): Intent {
  const { top } = game.world;
  const [dx, dy] = [top.x - x, top.y - y];
  const away = Math.hypot(dx, dy) || 1;
  const pull = Math.max(-0.5, Math.min(0.5, (r - away) / 60));
  return {
    ...NO_INTENT,
    x: (-dy / away) * way + (dx / away) * pull,
    y: (dx / away) * way + (dy / away) * pull,
  };
}

/** Plays Lump the way it wants to be played: catch, run round until it is dizzy, then in for the heart. */
export function lumpBot(game: LumpGame): Intent {
  const { world, lump, works } = game;
  const { top, boss } = world;
  const away = Math.hypot(top.x, top.y);
  const wheel = lumpsWheel(works);
  const angle = Math.atan2(top.y, top.x);
  if (lump.mood === 'asleep') return { ...NO_INTENT, x: -top.x / away, y: -top.y / away };
  const isComing = world.shots.some(
    (s) => (s.kind === 'pellet' || s.kind === 'mote') && Math.hypot(s.x - top.x, s.y - top.y) < 170,
  );
  const wave = works.waves.find(({ r }) => r < away && away - r < 70);
  if (boss.isBare && works.coils.length && lump.isOpenTo(angle) && top.held < 1)
    return {
      ...runRound(game, 0, 0, 485, Math.sign(wheel.speed || 1) * 0.2),
      shoot: true,
      dash: !!wave,
    };
  const way = Math.sign(wheel.rest || 1);
  const intent = runRound(game, 0, 0, 485, way);
  // Through the ring as it comes, and back.
  if (wave && top.dashRest <= 0) return { ...intent, x: -top.x / away, y: -top.y / away, dash: true };
  const isLinedUp = top.held > 0 && !isComing && Math.abs(shortestTurn(top.aim, angle + Math.PI)) < 0.2;
  return { ...intent, hold: isComing || (top.held > 0 && !isLinedUp), shoot: !isComing };
}

export function play(game: LumpGame, seconds: number, hands: (game: LumpGame) => Intent): void {
  for (let i = 0; i < seconds / TICK && game.world.phase !== 'won'; i++) game.tick(hands(game));
}
