// Every number that decides how the Music Box feels. Units: ground units, seconds, radians.

export const CHIME = {
  /** Half a bar across your way and along it. */
  half: 58,
  deep: 17,
  /** Rolled over at least this fast, it rings, and gives you this much of your speed on top, up to so much. */
  least: 230,
  gives: 1.055,
  most: 960,
  /** Seconds you may take from one bar of a row to the next. */
  between: 0.62,
  /** The whole row, one after the other: a chord runs out from you. How far, how fast, how much it hurts. */
  reach: 370,
  speed: 900,
  hurts: 8,
  throws: 520,
  /** Then the row has to stop ringing before it can be played again. */
  rest: 3.2,
  bossRest: 11,
};

/** A tin toy with a drum. It cannot leave it alone. */
export const DRUMMER = {
  r: 32,
  life: 15,
  sees: 620,
  every: 2.6,
  warn: 0.75,
  /** Two beats, and a ring from each. */
  beat: 0.55,
  beats: 2,
  reach: 310,
  speed: 340,
  half: 15,
};

/** A little stray top. Whoever is faster wins. */
export const SPINNER = {
  r: 27,
  life: 13,
  /** It runs its rounds. */
  round: 130,
  speed: 330,
  sees: 520,
  every: 2.2,
  warn: 0.6,
  charge: 660,
  lasts: 0.85,
  /** What a bolt is worth while it still spins. */
  bolt: 0.4,
  /** You need this much speed to win without a dash. */
  wins: 640,
  hurts: 5,
};

export const HUM = {
  r: 88,
  /** How far its blades reach, how many, and how much of its place each fills. */
  blades: 6,
  from: 112,
  to: 232,
  fills: 0.74,
  /** What a blade takes, and what each thing takes from it. */
  holds: 3,
  /** And this much more for each hollow that is still theirs. */
  plated: 1.5,
  bolt: 0.34,
  thrown: 1.6,
  dash: 1.5,
  chord: 1.7,
  wakeWithin: 720,
  life: [80, 134, 190],
  /** Its blades go round, by wounds; and it leans, and the lean goes round too. The high side lets you in underneath. */
  turns: [0.55, -0.7, 0.9],
  sways: [0.5, -0.62, 0.78],
  lean: 0.5,
  /** Half the window under the high side: at rest, and what leaning adds. */
  window: 0.24,
  opens: 0.5,
  rest: [1.25, 0.85, 0.6],
  acts: [
    [['fan'], ['scrape']],
    [['notes'], ['throw', 'fan'], ['scrape'], ['notes', 'fan']],
    [
      ['scrape', 'notes'],
      ['throw', 'throw'],
      ['notes', 'fan'],
      ['scrape', 'scrape'],
    ],
  ] as readonly (readonly (readonly Act[])[])[],
  warn: { fan: 0.95, scrape: 1, notes: 0.7, throw: 0.95 } as Record<Act, number>,
  locked: 0.4,
  fan: [3, 5, 7],
  fanSpeed: 385,
  /** One edge comes down and scrapes over the floor: how far out, how wide, how far round and how long. */
  scrapeTo: 640,
  scrapeHalf: 0.17,
  scrapes: 3.2,
  scrapeFor: 1.35,
  /** Notes fall where you are going. */
  notes: [5, 8, 10],
  noteEvery: 0.2,
  noteFalls: 0.95,
  noteR: 76,
  noteSpeed: 250,
  /** A blade on its way out and back. */
  flies: 2.3,
  far: 520,
  bends: 1.15,
  bladeR: 44,
  open: 1.8,
  reel: 1.9,
  /** After a chord has put it out of step it takes care for so long. */
  braces: 5,
  /** Rounds you have to run to get it spinning again, and what a chord adds. */
  rounds: 2.2,
  helps: 0.14,
};
export type Act = 'fan' | 'scrape' | 'notes' | 'throw';
