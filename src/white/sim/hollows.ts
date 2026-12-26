// The three hollows on the way. Break the last thief of one and it is yours: all its colour comes back, a ring of drops
// lands in its groove for a lap of honour, and a spring rises in the middle that throws you on to the next.
import type { Vec } from '../../math/index.ts';
import type { Foe, Hollow, World } from '../model/index.ts';
import { GROOVES, HOLLOWS, START } from '../model/index.ts';
import { dropTrails } from './drops.ts';
import { HERE } from './country.ts';
import type { Born } from './country.ts';
import { raiseGifts } from './gifts.ts';
import { makeFoe } from './thieves.ts';
import { splash } from './paint.ts';
import { tell } from './shared.ts';
import { CHARM, FOES, HOLLOW, RESTLESS } from './tuning.ts';

const isNear = ({ home }: Foe, middle: Vec): boolean =>
  Math.hypot(home.x - middle.x, home.y - middle.y) < HOLLOW.r;

/** Which hollow a thief lives in, or -1 for those along the road. */
export const hollowOf = (foe: Foe): number => HOLLOWS.findIndex((middle) => isNear(foe, middle));

/** How many thieves a hollow still has, the ones waiting under the ground included. */
export const thievesIn = (world: World, which: number): number =>
  standingIn(world, which).length +
  (world.secondAt[which]! < 0 ? waitingIn(world, which).length : 0) +
  peakOf(world, which).length;

/** Who is still to come for the third beat. Only the last hollow has one. */
const peakOf = (world: World, which: number): readonly Born[] =>
  which === HOLLOWS.length - 1 && world.peakAt < 0 && !HERE.waiting ? (HERE.peak?.born ?? []) : [];

/** The one with a name, while she is standing. */
export function chiefIn(world: World, which: number): string | undefined {
  if (which !== HOLLOWS.length - 1 || world.peakAt < 0 || !HERE.peak?.name) return undefined;
  const { id } = HERE.peak.born[0]!;
  return world.foes.some((foe) => foe.id === id && foe.life > 0) ? HERE.peak.name : undefined;
}

const waitingIn = (world: World, which: number): readonly Born[] =>
  HERE.waiting?.(world, which) ?? HERE.second[which]!;
/** Seconds between two attacks in it, how many may be at it at once, and how fast they charge. */
export const heatOf = (world: World, which: number): Pick<Hollow, 'gap' | 'atOnce' | 'charge'> =>
  HERE.heat?.(world) ?? HOLLOWS[which]!;

const standingIn = (world: World, which: number): Foe[] =>
  world.foes.filter((foe) => foe.life > 0 && isNear(foe, HOLLOWS[which]!));

/** You come in, and they all look up. After that they attack in turns. */
export function noticeYou(world: World): void {
  const { top } = world;
  HOLLOWS.forEach((middle, i) => {
    // Whatever became of the last one, a hollow with nobody left in it is yours.
    if (!HERE.waiting && world.clearedAt[i]! < 0 && world.secondAt[i]! >= 0 && !thievesIn(world, i))
      win(world, i);
    const away = Math.hypot(top.x - middle.x, top.y - middle.y);
    const isHere = away < HOLLOW.sees && top.down < 0 && world.thrown < 0;
    if (!isHere && away < HOLLOW.forgets && top.down < 0) return;
    if (isHere && world.way === 'restless' && RESTLESS.bothWaves && world.secondAt[i]! < 0)
      raiseSecond(world, i);
    // Those that spit come first: a pellet is the gentlest way to begin.
    const theirs = standingIn(world, i).sort((a, b) => Number(b.kind === 'pod') - Number(a.kind === 'pod'));
    let turn = 0;
    for (const foe of theirs) {
      if (!isHere) foe.alert = -1;
      else if (foe.alert < 0) {
        foe.alert = 0;
        foe.rest = Math.max(foe.rest, HOLLOW.first + turn++ * heatOf(world, i).gap);
      }
    }
    if (turn) tell(world, 'foe-notice', middle.x, middle.y, { n: turn });
  });
}

/** Whether a thief may begin an attack now. In a hollow they take turns, and let you get up first. */
export function hasTurn(world: World, foe: Foe): boolean {
  const { top } = world;
  if (foe.rest > 0 || foe.fright > 0 || top.down >= 0 || world.thrown >= 0 || top.y > START.y - FOES.shore)
    return false;
  const which = hollowOf(foe);
  if (which < 0) return true;
  if (foe.alert < 0 || top.safe > 0.6) return false;
  const busy = standingIn(world, which).filter(({ mood }) => mood === 'warning' || mood === 'charging');
  return busy.length < heatOf(world, which).atOnce + (world.way === 'restless' ? RESTLESS.atOnce : 0);
}

/** It has begun: the others hold back for a moment. */
export function takeTurn(world: World, foe: Foe): void {
  const which = hollowOf(foe);
  if (which < 0) return;
  for (const other of standingIn(world, which))
    if (other !== foe) other.rest = Math.max(other.rest, heatOf(world, which).gap);
}

/** The first wave is nearly gone: the rest pop up out of the ground, never right under you. */
function raiseSecond(world: World, which: number): void {
  world.secondAt[which] = world.time;
  raise(world, which, waitingIn(world, which));
}

/** The third beat. */
function raisePeak(world: World, which: number): void {
  const born = peakOf(world, which);
  world.peakAt = world.time;
  raise(world, which, born);
  tell(world, 'peak', born[0]!.x, born[0]!.y, { n: which });
}

function raise(world: World, which: number, wave: readonly Born[]): void {
  const { top } = world;
  const middle = HOLLOWS[which]!;
  wave.forEach((born, i) => {
    const isClose = Math.hypot(born.x - top.x, born.y - top.y) < 190;
    const at = isClose ? { x: 2 * middle.x - born.x, y: 2 * middle.y - born.y } : born;
    const foe = makeFoe({ ...born, x: at.x, y: at.y });
    // One after the other, like popcorn.
    Object.assign(foe, {
      mood: 'rising',
      since: -0.13 * i,
      alert: 0,
      rest: 1 + i * heatOf(world, which).gap,
    });
    world.foes.push(foe);
    tell(world, 'foe-rise', foe.x, foe.y);
  });
}

/** The ring of drops for the lap of honour. */
export function layLap(world: World, which: number): void {
  const hollow = HOLLOWS[which]!;
  const { r } = GROOVES[hollow.groove]!;
  for (let k = 0; k < HOLLOW.lap; k++) {
    const angle = (k / HOLLOW.lap) * Math.PI * 2;
    const [x, y] = [hollow.x + Math.cos(angle) * r, hollow.y + Math.sin(angle) * r];
    world.drops.push({ x, y, trail: dropTrails() + which, takenAt: -1 });
  }
}

/** Called when a thief has burst. */
export function clearHollow(world: World, burst: Foe): void {
  HOLLOWS.forEach((hollow, i) => {
    if (world.clearedAt[i]! >= 0 || !isNear(burst, hollow)) return;
    if (standingIn(world, i).length <= (HERE.heat?.(world)?.nearly ?? HOLLOW.nearly))
      if (world.secondAt[i]! < 0) raiseSecond(world, i);
      else if (peakOf(world, i).length) raisePeak(world, i);
    if (!thievesIn(world, i)) win(world, i);
  });
}

function win(world: World, i: number): void {
  const hollow = HOLLOWS[i]!;
  world.clearedAt[i] = world.time;
  splash(world, hollow.x, hollow.y, HOLLOW.r * 1.15);
  const { top } = world;
  if (top.down < 0 && top.blades.includes(false)) {
    top.blades.fill(true);
    world.loose.length = 0;
    tell(world, 'blade-back', top.x, top.y, { n: top.blades.length });
  }
  layLap(world, i);
  tell(world, 'hollow', hollow.x, hollow.y, { n: i, size: HOLLOW.r });
  raiseGifts(world, i);
}

/** The spring in the middle of a hollow that is yours: roll onto it and off you go. */
export function updateSprings(world: World): void {
  const { top } = world;
  if (top.down >= 0 || top.lift > 0 || world.phase !== 'play') return;
  HOLLOWS.forEach(({ x, y, to, rolls }, i) => {
    const at = world.clearedAt[i]!;
    if (at < 0) return;
    const isOnIt = Math.hypot(top.x - x, top.y - y) < HOLLOW.pad;
    // Nobody is thrown on before they have seen what is offered: if it came up under you, roll off it once.
    const offered = world.gifts.filter(({ which, taken, sunk }) => which === i && taken < 0 && sunk < 0);
    // Whoever stays there all the same has made up their mind.
    for (const gift of offered) gift.isPassed ||= gift.age > (isOnIt ? CHARM.patience : CHARM.rises);
    if (!isOnIt || world.time - at < HOLLOW.rises || offered.some(({ isPassed }) => !isPassed)) return;
    world.thrown = 0;
    world.flight = { from: { x, y }, to, lasts: HOLLOW.flight, ...(rolls && { rolls }) };
    Object.assign(top, { x, y, vx: 0, vy: 0, groove: -1, dashing: 0, ram: 0, charge: 0, isOpen: false });
    tell(world, 'spring', x, y, { n: i, size: 1, angle: Math.atan2(to.y - y, to.x - x) });
  });
}
