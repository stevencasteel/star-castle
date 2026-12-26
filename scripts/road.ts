// How hard is each land, and does its road matter? Bots with good hands and new ones play all six lands: winning every
// hollow, only one of them, or none. One line for each: node scripts/road.ts [--seeds=3] [--land=loom] [--who=good]
import { ALL, LANDS, takeRoad } from '../test/support/road.ts';

const option = (name: string, fallback: string): string =>
  process.argv.find((it) => it.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const seeds = Array.from({ length: Number(option('seeds', '3')) }, (_, i) => i + 1);
const [only, who, most] = [option('land', ''), option('who', ''), Number(option('most', '900'))];
const ROADS = { all: [], first: [1, 2], none: ALL } as const;

const mean = (of: readonly number[]): string =>
  of.length ? (of.reduce((sum, each) => sum + each, 0) / of.length).toFixed(1) : '-';
const row = (cells: readonly unknown[]): void =>
  console.log(cells.map((cell, i) => String(cell).padEnd(i ? 9 : 14)).join(''));

row(['land', 'hands', 'wins', 'freed', 'seconds', 'on road', 'fight', 'hurts', 'falls', 'in fight', 'stuck']);
for (const country of LANDS.filter(({ land }) => !only || only.split(',').includes(land.id)))
  for (const hands of ['good', 'new'].filter((each) => !who || each === who))
    for (const [road, skips] of Object.entries(ROADS)) {
      const walks = seeds.map((seed) => takeRoad(country, hands === 'good', skips, seed, most));
      const won = walks.filter(({ wonAt }) => wonAt >= 0);
      const of = (get: (walk: (typeof walks)[number]) => number): string => mean(walks.map(get));
      row([
        country.land.id,
        hands,
        road,
        `${won.length}/${walks.length}`,
        mean(won.map(({ wonAt }) => wonAt)),
        of(({ woke }) => woke),
        mean(won.map(({ wonAt, woke }) => wonAt - woke)),
        of(({ hurts }) => hurts),
        of(({ topples }) => topples),
        of(({ fightHurts, fightTopples }) => fightHurts + fightTopples),
        Math.max(...walks.map(({ stuck }) => stuck)).toFixed(1),
      ]);
    }
