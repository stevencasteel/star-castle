// Plays any of the six lands from the shore to its creature, winning the hollows or running past them. For the tests and for
// the table in scripts/road.ts.
import { Wanderer } from '../lands/garden/wanderer.ts';
import { asHum, humBot } from '../lands/box/support.ts';
import { Bot as Weaving } from '../lands/loom/bot.ts';
import { asGulp, gulpBot } from '../lands/pool/support.ts';
import { asLump, lumpBot } from '../lands/wheel/support.ts';
import { Bot } from '../engine/support/bot.ts';
import { GARDEN } from '../../src/lands/garden/sim/index.ts';
import { MUSICBOX } from '../../src/lands/box/sim/index.ts';
import { LOOM } from '../../src/lands/loom/sim/index.ts';
import { ISLET, MOONPOOL } from '../../src/lands/pool/sim/index.ts';
import { WHEELHOUSE } from '../../src/lands/wheel/sim/index.ts';
import type { Intent } from '../../src/engine/model/index.ts';
import type { Country, Game } from '../../src/engine/sim/index.ts';
import { WHITE } from '../../src/lands/white/sim/index.ts';
import type { Hands, Walk } from './walker.ts';
import { walkLand } from './walker.ts';

export const LANDS: readonly Country[] = [WHITE, GARDEN, LOOM, WHEELHOUSE, MOONPOOL, MUSICBOX];
export const ALL = [0, 1, 2] as const;

type Play = (game: Game) => Intent;
/** Somebody who plays a whole land by itself, and does not need to be told how to walk. */
const own: Record<string, (isGood: boolean, seed: number, skips: readonly number[]) => Play> = {
  garden: (isGood, seed, skips) => {
    const bot = new Wanderer(isGood ? 'skilled' : 'newcomer', seed, skips);
    return ({ world }) => bot.play(world);
  },
  loom: (isGood, seed, skips) => {
    const bot = new Weaving(isGood ? 1 : 0, seed, skips);
    return (game) => bot.play(game);
  },
};
const fights: Record<string, (isGood: boolean) => Play> = {
  white: (isGood) => {
    const bot = new Bot(isGood ? 'skilled' : 'newcomer');
    return ({ world }) => bot.fight(world);
  },
  wheel: () => (game) => lumpBot(asLump(game)),
  pool: () => (game) => gulpBot(asGulp(game)),
  box: () => (game) => humBot(asHum(game)),
};

/** From the shore until its creature is free, or time is up. */
export function takeRoad(
  country: Country,
  isGood: boolean,
  skips: readonly number[],
  seed: number,
  seconds = 900,
): Walk {
  const { id } = country.land;
  const play = own[id]?.(isGood, seed, skips);
  const hands: Hands = {
    isGood,
    skips,
    isClumsy: !isGood,
    fight: fights[id]?.(isGood) ?? play!,
    ...(play && { whole: play }),
    ...(id === 'pool' && { lost: () => ISLET }),
  };
  return walkLand(country, hands, seed, seconds);
}
