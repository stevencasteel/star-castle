// Old Hum's fight by itself, and somebody who can play it.
import { shortestTurn } from '../../../src/math/index.ts';
import type { Box, Row } from '../../../src/lands/box/sim/index.ts';
import { HUM, Hum, MUSICBOX, boxOf } from '../../../src/lands/box/sim/index.ts';
import type { Intent } from '../../../src/engine/model/index.ts';
import { NO_INTENT } from '../../../src/engine/model/index.ts';
import { Game, TICK, makeTop } from '../../../src/engine/sim/index.ts';

export interface HumGame extends Game {
  readonly hum: Hum;
  readonly box: Box;
}
export const asHum = (game: Game): HumGame =>
  Object.assign(game, { hum: game.creature as Hum, box: boxOf(game.world) });

export const boxGame = (seed = 11): HumGame => {
  const game = new Game(seed, MUSICBOX);
  game.start();
  return asHum(game);
};

export function humGame(seed = 11): HumGame {
  const game = boxGame(seed);
  const { world } = game;
  // The creature as it is by itself: no hollow that is still theirs feeds it.
  world.way = 'creature';
  world.foes.length = world.stalks.length = world.drops.length = 0;
  Object.assign(world.top, makeTop({ x: 0, y: 700 }), { rest: 1 });
  return game;
}

/** Rolls along a row from whichever end is nearer. */
export function alongRow({ world }: Game, row: Row): Intent {
  const { top } = world;
  const ends = [row.bars[0]!, row.bars[row.bars.length - 1]!];
  if (row.count > 0) {
    const way = row.count > 1 ? row.way : row.last < row.bars.length / 2 ? 1 : -1;
    const goal = row.bars[row.last + way] ?? row.bars[row.last - way]!;
    const away = Math.hypot(goal.x - top.x, goal.y - top.y) || 1;
    return { ...NO_INTENT, x: (goal.x - top.x) / away, y: (goal.y - top.y) / away, shoot: true };
  }
  const end = ends.sort(
    (a, b) => Math.hypot(a.x - top.x, a.y - top.y) - Math.hypot(b.x - top.x, b.y - top.y),
  )[0]!;
  const away = Math.hypot(end.x - top.x, end.y - top.y) || 1;
  return { ...NO_INTENT, x: (end.x - top.x) / away, y: (end.y - top.y) / away, shoot: true };
}

/** Runs round over the chimes, stays by the high side, catches and throws, dashes through what sweeps. */
export function humBot({ world, hum, box }: HumGame): Intent {
  const { top } = world;
  const away = Math.hypot(top.x, top.y) || 1;
  const [nx, ny] = [top.x / away, top.y / away];
  const angle = Math.atan2(top.y, top.x);
  if (hum.mood === 'asleep') return { ...NO_INTENT, x: -nx, y: -ny };
  const round = (way: number, wants = 520): Intent => {
    const out = Math.max(-0.6, Math.min(0.6, (wants - away) / 60));
    return { ...NO_INTENT, x: nx * out - ny * way, y: ny * out + nx * way };
  };
  if (hum.mood === 'falling') return round(1);
  const isComing = world.shots.some(
    (s) => (s.kind === 'pellet' || s.kind === 'mote') && Math.hypot(s.x - top.x, s.y - top.y) < 160,
  );
  const { scrape } = box;
  if (scrape && hum.mood === 'scraping') {
    const edge = scrape.from + scrape.way * HUM.scrapes * scrape.at;
    const off = shortestTurn(edge, angle) * scrape.way;
    if (off > 0 && off < 0.32 && top.dashRest <= 0) return { ...round(-scrape.way), dash: true };
  }
  const near = box.thrown.find((it) => Math.hypot(it.x - top.x, it.y - top.y) < 130);
  if (near && top.dashRest <= 0) return { ...round(1), dash: true };
  const way = Math.sign(-ny * top.vx + nx * top.vy) || 1;
  const isLinedUp = top.held > 0 && !isComing && Math.abs(shortestTurn(top.aim, angle + Math.PI)) < 0.25;
  return { ...round(way), hold: isComing || (top.held > 0 && !isLinedUp), shoot: !isComing };
}

export function play(game: HumGame, seconds: number, hands: (game: HumGame) => Intent): void {
  for (let i = 0; i < seconds / TICK && game.world.phase !== 'won'; i++) game.tick(hands(game));
}
