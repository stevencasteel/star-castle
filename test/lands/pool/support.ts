// Gulp's fight by itself, and somebody who can play it.
import { shortestTurn } from '../../../src/math/index.ts';
import type { Intent } from '../../../src/engine/model/index.ts';
import { NO_INTENT } from '../../../src/engine/model/index.ts';
import type { Pool } from '../../../src/lands/pool/sim/index.ts';
import { GULP, Gulp, MOONPOOL, isInGap, poolOf } from '../../../src/lands/pool/sim/index.ts';
import { Game, TICK, makeTop } from '../../../src/engine/sim/index.ts';

export interface GulpGame extends Game {
  readonly gulp: Gulp;
  readonly pool: Pool;
}
export const asGulp = (game: Game): GulpGame =>
  Object.assign(game, { gulp: game.creature as Gulp, pool: poolOf(game.world) });

export const nightGame = (seed = 11): GulpGame => {
  const game = new Game(seed, MOONPOOL);
  game.start();
  return asGulp(game);
};

export function gulpGame(seed = 11): GulpGame {
  const game = nightGame(seed);
  const { world } = game;
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  world.way = 'creature';
  world.foes.length = world.stalks.length = world.drops.length = 0;
  Object.assign(world.top, makeTop({ x: 0, y: 700 }), { rest: 1 });
  return game;
}

/** Goes round at arm's length, catches, and throws and shoots at the moons between it and Gulp. */
export function gulpBot({ world, gulp, pool }: GulpGame): Intent {
  const { top, boss } = world;
  const away = Math.hypot(top.x, top.y) || 1;
  const [nx, ny] = [top.x / away, top.y / away];
  const angle = Math.atan2(top.y, top.x);
  if (gulp.mood === 'asleep') return { ...NO_INTENT, x: -nx, y: -ny };
  const isComing = world.shots.some(
    (s) => (s.kind === 'pellet' || s.kind === 'mote') && Math.hypot(s.x - top.x, s.y - top.y) < 170,
  );
  const wants = gulp.mood === 'inhaling' ? 640 : boss.isBare ? 330 : 525;
  const out = Math.max(-0.7, Math.min(0.7, (wants - away) / 70));
  const intent = { ...NO_INTENT, x: nx * out - ny * 0.8, y: ny * out + nx * 0.8 };
  const tide = pool.tides.find(({ r }) => r < away && away - r < 60);
  if (tide && !tide.gaps.some((gap) => isInGap(gap, angle)) && top.dashRest <= 0)
    return { ...intent, x: -nx, y: -ny, dash: true };
  const hot = pool.moons.find((moon) => moon.hot > 0 && Math.hypot(moon.x - top.x, moon.y - top.y) < 150);
  if (hot && top.dashRest <= 0)
    return { ...intent, x: (hot.x - top.x) / 150, y: (hot.y - top.y) / 150, dash: true };
  if (gulp.mood === 'bare' && top.charge > 1) return { ...NO_INTENT, x: -nx, y: -ny, dash: true };
  const isLinedUp = top.held > 0 && !isComing && Math.abs(shortestTurn(top.aim, angle + Math.PI)) < 0.25;
  return { ...intent, hold: isComing || (top.held > 0 && !isLinedUp), shoot: !isComing };
}

export function play(game: GulpGame, seconds: number, hands: (game: GulpGame) => Intent): void {
  for (let i = 0; i < seconds / TICK && game.world.phase !== 'won'; i++) game.tick(hands(game));
}
export { GULP };
