// Everything the simulation can say has happened. Picture, sound and words react to these and to nothing else.
export type EventType =
  // You
  | 'dash'
  | 'slingshot' // a dash that left a groove
  | 'charged' // wound up by whirling: the next dash is a ram
  | 'ram' // a loaded slingshot met the heart. n: how hard, angle: the way you came
  | 'groove-in' // dropped into a groove. angle: tangent, size: entry speed 0..1
  | 'shoot'
  | 'catch' // n: how many you now hold
  | 'throw' // n: how many flew
  | 'hurt' // n: blades left
  | 'blade-off'
  | 'blade-gone' // nobody fetched it
  | 'blade-back' // n: blades left
  | 'topple'
  | 'rise'
  | 'wall'
  | 'stalk' // a springy stem let go. size: how hard, 0..1
  // The boss and its shield
  | 'arc-hit' // n: how much it still takes
  | 'arc-crack'
  | 'arc-burst' // ring, slot
  | 'arc-grow'
  | 'ring-gone'
  | 'boss-wake'
  | 'boss-warn' // act: what is coming
  | 'boss-spit'
  | 'boss-blast' // the big one
  | 'boss-hit' // n: how much it still takes, size: how hard, 1 for a bolt into its open mouth
  | 'boss-wound' // n: wounds so far
  | 'boss-freed'
  | 'boss-drink' // it wakes and sucks the colour out of the land round it
  | 'boss-lock' // act: it has stopped aiming. What the ground shows is what will be hit
  | 'boss-open' // its attack is spent and it stands there panting, heart showing. size: 1 if you caught some of it, or less
  | 'boss-counter' // a thrown shot met it while it was winding up
  | 'arc-shed' // an arc blown off when it is wounded. ring, slot
  | 'ring-warn' // a new ring is about to grow. size: how wide
  | 'ring-grow'
  | 'rings-warn' // the rings are about to turn the other way
  | 'rings-turn'
  | 'comet-hit' // n: how much it still takes
  | 'comet-burst'
  | 'comet-through' // passing through an arc
  | 'ricochet'
  // Others
  | 'foe-warn'
  | 'foe-spit'
  | 'clash'
  | 'foe-hit'
  | 'ring-out' // a thief knocked out of its hollow. It bursts right after. angle: which way it flew
  | 'foe-burst'
  | 'foe-notice' // the thieves of a hollow, or a runner, have seen you. n: how many
  | 'foe-rise' // one of a second wave pops up out of the ground
  | 'foe-gulp' // a pod swallowed a shot thrown back at it, and will burst
  | 'foe-block' // a bearer's shield took it. angle: where from
  | 'mote-burst'
  // The land
  | 'drop' // a spilled bead of colour taken. n: how many of its trail so far
  | 'drops-all' // the last of a trail. n: how many there were
  | 'bloom' // a big splash of colour. size: radius
  | 'blanch' // colour taken away. size: radius
  | 'hollow' // the last thief of a hollow has burst and it is yours. n: which
  | 'spring' // the spring of a hollow throws you to the next. n: which, angle: where to
  // Points
  | 'near' // something dangerous passed you by a hair
  | 'payout' // the run ended well and its pot is yours. n: points
  | 'jackpot' // the same, for a hollow or a wound. n: points
  | 'coin' // one coin of it counted in. n: how many so far
  | 'spill' // a blow, and the pot is gone. n: points lost
  | 'milestone' // n: tenths of the land in colour
  | 'won'
  | 'cup-won' // all six beaten. n: how often by now
  | 'cup-bout' // somebody has won against somebody. n: 0 for the first of you, 1 for the second
  // The garden
  | 'cup' // you rolled into a flower, and it gives under you. size: how fast
  | 'toss' // it throws you, or a thief. angle: where to, n: how many flowers in a row, size: how far. Below 0.6 a thief
  | 'land' // you come down in a splash of petals. size: 1 for a dive, n: how many thieves were under it
  | 'sneeze' // a puffball blows everything away. size: 1 if you made it burst
  | 'puff' // it breathes in
  // The Wheelhouse
  | 'whirl' // a wheel turned so fast that everything on it lost its hold. size: how wide it is, n: how many flew, angle: which way round
  | 'carve' // your blades shave the clay. size: how deep, 0..1. ring, tint
  | 'slam' // Lump comes down, and a ring runs out over the ground
  // The Loom
  | 'thread-hum' // a thread was touched, plucked or let go. n: its note, 1 low to 12 high, size: how hard
  | 'thread-snap' // it parted. n: its note, size: how long it was, tint: its colour
  | 'unravel' // stitches pulled off a coat. n: how many are left of it, size: how hard, tint: its colour
  // Nesting dolls, in many lands
  | 'doll-leap' // it is off the ground. n: how many are still inside
  | 'doll-land' // and down again. size: how wide it hits
  | 'doll-crack' // a shell bursts, and the next one jumps out. n: how many were inside, size
  // Charms
  | 'charm-rise' // two of them come up beside the spring. n: which hollow
  | 'charm' // you took one. charm: which
  | 'charm-act' // one that you carry does its thing here. charm: which, size: how far it reaches
  | 'seventh' // the seventh blade grew. n: 1, or 0 when it took a blow for you
  | 'freeze' // a thief or the creature is frozen stiff. size: how big it is
  // The Moon Pool
  | 'sink' // an eye swallows you, or a thief. n: 1 for a thief, tint
  | 'gush' // and the other one spits out. angle: which way, n: 1 for a thief, tint
  | 'tingle' // a jelly's shock. size: how far
  | 'moon-off' // a moon leaves its round. angle: which way, size: how fast, tint
  // The Music Box
  | 'chime' // you rolled over a bar. n: how many in a row, angle: which way, size: how much of the row that is
  | 'chord' // the whole row. size: how far it runs, tint
  | 'drum' // a drummer's beat. size: how far it runs
  | 'note-down' // a note comes down on the floor. size: how wide, tint
  | 'hum-falls' // Old Hum lies there. Now it has to be spun
  | 'hum-turns' // and it turns a little faster. n: eighths
  // The duel
  | 'duel-drop' // a rival top is on its way down. size: how wide its dish is
  | 'duel-land' // and there it is. size
  | 'duel-ready' // you rolled in: each to a side. n: falls it has left
  | 'duel-go'
  | 'duel-hit' // you caught it squarely. angle: which way it flies, size: how hard
  | 'duel-spent' // its dash met nothing: it totters
  | 'duel-out' // it went over the rim. n: falls it has left, angle
  | 'duel-lost' // you did. angle
  | 'duel-won' // for good. size: how wide the dish is, angle: where it lies
  // The Carousel
  | 'round' // a new round begins on this floor. n: which, size: how wide the floor is
  | 'clean' // a round without a scratch
  | 'spared' // once all the way round: a fall is given back. n: how many you have again
  | 'over' // the last fall. n: the round it was
  // The road
  | 'feed' // you have run past a hollow that is still theirs, and its colour leaps ahead of you. n: which
  | 'guard' // the creature puts on a guard that those hollows sent it. n: how many of them
  | 'help-rise' // a hollow that is yours sends a spring to the rim. n: which
  | 'morsel' // a mouthful of colour starts from the rim towards the creature. n: which hollow it is from
  | 'swallow' // and is eaten: the creature gets some life back
  | 'morsel-free' // you rolled into it first
  | 'peak' // the third beat of the last hollow begins. n: which
  | 'trip' // a doll has come down on a toy of this land, and it has her. n: how many are still inside
  | 'help'; // it throws you onto the creature's head. n: which hollow, angle: which way

export interface GameEvent {
  type: EventType;
  x: number;
  y: number;
  angle?: number;
  size?: number;
  n?: number;
  ring?: number;
  slot?: number;
  act?: BossAct;
  /** Which stolen colour comes out: an index into TINTS. Without it, the colour of the ground there. */
  tint?: number;
  charm?: string;
}

/**
 * shot: straight down one lane, several in a row later on. fan: a spread of lanes. motes: buds that leave the shield and
 * hunt you. comet: one big slow thing that goes through everything. blast: the big one, once you have opened a way in.
 */
export type BossAct = 'shot' | 'fan' | 'motes' | 'comet' | 'blast';
