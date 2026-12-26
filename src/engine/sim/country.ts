// A land with everybody in it. The white world is one; each of the others brings its own creature and thieves.
import type { Vec } from '../../math/index.ts';
import type { Foe, GameEvent, Intent, Land, Shot, World } from '../model/index.ts';
import { visit } from '../model/index.ts';

/** A thief as it is born. */
export interface Born extends Vec {
  /** Never the same twice, not even in two lands. The view knows some of them by it. */
  id: number;
  kind: Foe['kind'];
  does?: Foe['does'];
  /** Where a runner runs: always the way you are going, so that the chase takes you on. */
  way?: readonly Vec[];
  life?: number;
  /** What it is in its land, for one that does something nobody else does: see `habits`. */
  role?: string;
}

/** A kind of thief that lives in one land only. Moods, turns, bowling over and bursting work as for the others. */
export interface Kind {
  /** Its radius before it has drunk anything, and what it takes to burst it. */
  r: number;
  life: number;
  /** It never leaves its spot, whatever hits it. */
  isRooted?: boolean;
  /** One tick, except while it is rising. It has to move itself on: see `roll`. */
  update(world: World, foe: Foe, dt: number): void;
  /** Right now you only bounce off it, dash or no dash: it wants another answer. A ram goes through all the same. */
  isSolid?(world: World, foe: Foe): boolean;
  /** One of your shots meets it. True: that was all, the shot is spent. False: it flies on. Undefined: a plain hit. */
  struck?(world: World, foe: Foe, shot: Shot, damage: number): boolean | undefined;
  /** Whether your bolts may find it by themselves now. Without this they always may. */
  canAim?(world: World, foe: Foe): boolean;
  /** You and it meet, on the ground or in the air. True: it has been dealt with. */
  touched?(world: World, foe: Foe): boolean;
}

/** What lives at 0, 0. world.boss is its body, so that camera, sound, aim and warnings understand it. */
export interface Creature {
  update(world: World, intent: Intent, dt: number): void;
  /** The spring of a hollow that is yours has thrown you onto its head: it opens, there and then. Without this no springs
   * come up at its rim. */
  startled?(which: number): void;
}

/** How far you came where there is no end. */
export interface Verdict {
  title: string;
  round: number;
  /** Rounds from one medal to the next, and what to call getting there. */
  per?: number;
  goal?: (round: number) => string;
}

/** What single thieves of a land do besides, each told by its `role`. */
export interface Habits {
  /** Going about its business. True: that was all for this tick. */
  idle?(world: World, foe: Foe, dt: number): boolean;
  /** One of your shots meets it. True: that was all, the shot is spent. */
  struck?(world: World, foe: Foe, shot: Shot): boolean;
  /** It has just burst. */
  burst?(world: World, foe: Foe): void;
  /** It spits a single slow one, for whoever has never caught any. */
  isGentle?: boolean;
  /** It carries a hoard, and nothing scares it or puts it out of the ring. */
  isLaden?: boolean;
}

export interface Country {
  land: Land;
  /** Who is there from the start, and who waits under the ground of each hollow. */
  first: readonly Born[];
  second: readonly (readonly Born[])[];
  kinds?: Readonly<Record<string, Kind>>;
  habits?: Readonly<Record<string, Habits>>;
  /** The last hollow has a third beat: who comes up when its second wave is nearly gone. If one of them is a somebody, the
   * sign says her name while she is about. */
  peak?: { born: readonly Born[]; name?: string };
  /** A doll has come down here. If that is on a toy of this land it has her: which way she goes, or nothing. */
  trips?(world: World, foe: Foe): number | undefined;
  /** Makes it ready, right after the world is made. */
  creature(world: World): Creature;
  /** Whatever else goes on in this land, once a tick after you have moved. */
  update?(world: World, intent: Intent, dt: number): void;
  /** Something draws you while you move the way of `push`. */
  pull?(world: World, push: Vec, dt: number): void;
  /** A line of its own for this very moment, where its own new thing is the answer. The land knows what you have learnt of
   * it. A land that has these no longer offers its grooves by itself. */
  hint?(world: World): string | undefined;
  /** What to say when its creature is wounded, once and twice. */
  wounded?: readonly [string, string];

  // For a land that has rounds instead of a way through it.
  /** Who waits under the ground of a hollow right now, instead of `second`. */
  waiting?(world: World, which: number): readonly Born[];
  /** How hard they are at you, instead of what the hollow says; how fast they live, and how few must be left standing
   * before the next wave comes, what a blow of theirs costs in blades, and how many seconds those last. */
  heat?(world: World):
    | {
        atOnce: number;
        gap: number;
        charge: number;
        pace: number;
        nearly: number;
        blow: number;
        lasts: number;
      }
    | undefined;
  /** Which hollow it is all about, what to call it, and what to call out when it is yours. */
  sign?(world: World): { which: number; name: string; won: string } | undefined;
  /** Its own words for something that has just happened: a big one in the middle, or a small one on the sign. */
  calls?(world: World, event: GameEvent): { big?: string; sign?: string; colour?: string } | undefined;
  /** What stands over the ending, instead of a creature that is free. */
  verdict?(world: World): Verdict;
}

/** The country everybody is in. */
export let HERE: Country;
export function enter(country: Country): void {
  HERE = country;
  visit(country.land);
}
