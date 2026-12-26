// Every number that decides how the Loom feels. Units: ground units and seconds.
export const SILK = {
  /** Half its thickness, and how many beads it is worked out with between its posts. */
  r: 7,
  beads: 13,
  /** How deep it can be drawn, as a share of its length, and at most. That deep it snaps. */
  deep: 0.52,
  deepest: 215,
  /** Where it holds you when you lean on it with all your weight, as a share of that depth, and how much stiffer it gets. */
  holds: 0.7,
  stiffer: 1.5,
  /** Your weight: how hard you push. The same as in the first land. */
  weight: 2350,
  /** It takes the sting out of a run into it: this much of your speed a second. */
  soft: 7.5,
  /** Drawn this deep for this long, you are wound up and glow, as from whirling. */
  loadedAt: 0.5,
  loadsIn: 0.4,
  /** Held longer than this it creeps, and creaks, and in the end it snaps. */
  creepsAfter: 1.3,
  creeps: 0.27,
  /** The arrow: how fast from the shallowest draw to the deepest, and how long nothing stops you. */
  slowest: 420,
  fastest: 1200,
  flies: [0.12, 0.42] as readonly [number, number],
  /** Letting go before this deep is only a nudge. */
  least: 0.16,
  /** How far you may turn an arrow by pushing, and how far it finds a target by itself. */
  steer: 0.7,
  finds: 0.4,
  findsWithin: 760,
  /** How fast a wave runs along it, and how fast it dies away. */
  wave: 5200,
  damp: 2.6,
  /** How hard a bolt going through sets it swinging, and anything heavier. */
  stirs: [130, 420] as readonly [number, number],
  /** What it stands: bolts take one, what it bats back takes three. It mends that many a second after a rest. */
  life: 14,
  bolt: 1,
  thrown: 5,
  bats: 3.5,
  mends: 2.5,
  /** Something batted back is yours: how fast, and how far off its way it looks for somebody to hit. */
  returns: 860,
  returnFinds: 0.6,
  /** Snapped, it is spun again after this long. */
  mendsIn: 9,
  /** A thread with something heavy hanging from it is near its end already: it creeps this much sooner and faster. */
  strained: 3.2,
  /** For thieves: how stiff it is, and how much faster they come out than they went in. */
  foeStiff: 62,
  foeBack: 1.3,
  foeLeast: 170,
  post: 19,
  /** Push against one, and you slip round it this fast. */
  rounds: 330,
};

export const BOBBIN = {
  r: 25,
  life: 12,
  /** Along its thread: strolling, and rushing at you. */
  stroll: 120,
  rush: 640,
  warn: 0.6,
  sees: 520,
  every: 2.3,
  /** How near its thread you must be for it to rush, rather than spit. */
  near: 85,
  spit: 300,
  /** Flicked off: what that costs it at the deepest draw, how fast it flies, and how long until it climbs back on. */
  flick: 17,
  flies: 760,
  climbs: 2.6,
  walks: 190,
};

export const POMPON = {
  r: 38,
  life: 20,
  sees: 400,
  /** How far its cord reaches from where it hangs. */
  reach: 330,
  warn: 0.95,
  locked: 0.38,
  /** Down, sitting there, and up again. */
  drop: 0.14,
  sits: 1.05,
  /** Padded all round: what is left of a bolt or a dash, even then. */
  padded: 0.5,
  back: 0.5,
  every: 1.5,
  /** The circle on the ground is what gets hit. */
  hits: 82,
  /** Its thread snaps: how long it falls, how wide it bursts, and what that does to the others. */
  falls: 0.42,
  bursts: 235,
  hurts: 20,
};

export const TAILOR = {
  r: 24,
  life: 15,
  sees: 640,
  walks: 330,
  /** How far from the middle of its hall it backs off before you. */
  roams: 560,
  warn: 0.75,
  locked: 0.22,
  dash: 880,
  /** The posts it sews between may be this far apart, and its seam lasts this long. */
  least: 230,
  most: 640,
  lasts: 8,
  /** Out of breath at the far post, holding the end. Tug at its seam and it is yours. */
  pants: 2.2,
  yank: 17,
  /** Until it has sewn for this long it parries with its thimble: bait it, then take its seam. Seconds. */
  parries: 4.5,
  /** How wide its charge is on the ground. */
  half: 30,
};

export const WEAVER = {
  /** Hits on what is under the coat, for each of its three wounds. */
  life: [44, 48, 54] as readonly number[],
  wounds: 3,
  /** Its coat, from the inside out. */
  coats: [165, 232, 299] as readonly number[],
  half: 27,
  /** What each round is knitted from, from the inside out, for each wound; and its other threads. Nothing red, which is what
   * the floor there turns into, and never its web in the colour of its loose end. */
  wools: [
    [1, 4, 2],
    [4, 2, 1],
    [3, 4, 1],
  ] as readonly (readonly number[])[],
  webs: [3, 3, 2] as readonly number[],
  /** The coat goes round in this many stitches, for counting only: it comes off smoothly. */
  stitches: 14,
  /** How much of one coat you pull off in a second when you lean on its loose end with all your weight. */
  unravels: 0.52,
  /** Drawn less than this it does not give. */
  gives: 0.4,
  /** The yarn of one whole coat, as extra slack in your thread. */
  yarn: 330,
  /** Stitches taken off by what you throw at it, by a bolt, a ram and a tickled foot, as a share of a coat. */
  thrown: 0.12,
  bolt: 0.0075,
  ram: 0.26,
  tickle: 0.2,
  /** Left alone this long it knits again, this much of a coat a second. */
  idle: 3.2,
  knits: 0.045,
  /** Undressed: how long it stands there, dizzy and covering its eyes. */
  bare: 4.4,
  /** What a hit is worth then, and what one is worth through a hole in the coat. */
  soft: { bolt: 1, thrown: 3, ram: 1.6 },
  shut: { bolt: 0.34, thrown: 1.5, ram: 1 },
  /** An arrow from a thread, not fully wound, through a hole in the coat: this much at the deepest draw. A dash of your
   *  own only bounces off its belly. */
  poke: 8,
  /** Drawn this far, an arrow stops it in the middle of winding up, and down slides the coat. */
  stops: 0.45,
  /** Bolts from further out than this are too tired for wool, and hardly felt under it. */
  boltReach: 430,
  tired: 0.35,
  /** While a round is being knitted it shoves you clear of it, this fast. */
  shoves: 880,
  /** The pins its threads are tied to stand on this circle. */
  pins: 640,
  many: 8,
  /** Its feet: where they stand, how wide they stamp, how long that is announced, how long the aim is fixed. */
  feet: 372,
  stamp: 86,
  stampWarn: 0.95,
  stampLocked: 0.42,
  stampLands: 0.12,
  planted: 1.15,
  /** The hoop: a ring of silk thrown outward, with gaps to stand in. */
  hoopWarn: 1.15,
  hoopLocked: 0.5,
  hoopFrom: 330,
  hoopSpeed: 430,
  hoopTo: 850,
  hoopHalf: 15,
  gaps: [3, 3, 4] as readonly number[],
  gapHalf: [0.36, 0.32, 0.25] as readonly number[],
  /** Rest between two attacks, for each wound; and between two acts of one. */
  rest: [1.15, 0.8, 0.6] as readonly number[],
  beat: [0.5, 0.36, 0.26] as readonly number[],
  /** Its attacks: the first ones in this order, then by chance, never the same twice running. */
  attacks: [
    [['stamp'], ['shot'], ['stamp', 'stamp'], ['fan'], ['stamp', 'shot']],
    [['hoop'], ['stamp', 'stamp', 'fan'], ['shot', 'stamp'], ['hoop', 'stamp'], ['fan', 'stamp'], ['comet']],
    [
      ['stamp', 'stamp', 'stamp', 'shot'],
      ['motes'],
      ['hoop', 'fan'],
      ['comet', 'stamp'],
      ['fan', 'stamp', 'stamp'],
      ['hoop', 'stamp', 'stamp'],
    ],
  ] as readonly (readonly (readonly WeaverAct[])[])[],
  lessons: [3, 4, 3],
  /** You have opened a way in, and it has seen you through it this long: the big one. At most this often. */
  clearFor: 0.45,
  blastEvery: 8,
  /** After a wound it gathers itself, and knits a new coat round by round. */
  reel: 1.9,
  dresses: 0.55,
  /** Standing about this long wakes its impatience. */
  boredom: 3,
  /** Freed: it knits for joy for this long before the land is won. */
  joy: 7,
};

export type WeaverAct = 'stamp' | 'hoop' | 'shot' | 'fan' | 'motes' | 'comet' | 'blast';
