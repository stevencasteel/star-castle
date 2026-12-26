// The Still. It cannot reach you, so it throws; and if you open a way in to its heart, you have opened a way out for it.
// Its habits come from the last Star Castle: it follows you, locks, shows exactly what it will hit, and only then acts.
import { clamp, shortestTurn } from '../../math/index.ts';
import type { Boss, BossAct, World } from '../model/index.ts';
import { splash, spread } from './paint.ts';
import { guardsOf } from './road.ts';
import { arcMiddle, hasClearLine, touchBoss } from './rings.ts';
import { addToChain, chance, fire, tell } from './shared.ts';
import { hurtTop } from './hurt.ts';
import { BOSS, MOVE, RESTLESS } from './tuning.ts';

export function makeBoss(): Boss {
  return {
    x: 0,
    y: 0,
    r: BOSS.r,
    mood: 'asleep',
    act: 'shot',
    since: 0,
    gaze: Math.PI / 2,
    life: BOSS.lifePerWound[0]!,
    wounds: 0,
    clear: 0,
    rest: 1,
    rings: [],
    lanes: [],
    isLocked: false,
    buds: [],
    shotsLeft: 0,
    shotRest: 0,
    bored: 0,
    sinceBlast: 99,
    reelFor: BOSS.reel,
    born: 0,
    growIn: -1,
    turnIn: BOSS.turnEvery,
    way: 1,
    full: 0.3,
    hasSpare: true,
    isBare: false,
    open: 0,
    pace: 0,
    plan: { next: [], pick: -1, turns: 0, landing: -1, caught: false, isHurt: false, blades: 6, held: 0 },
  };
}

const become = (boss: Boss, mood: Boss['mood']): void => {
  boss.mood = mood;
  boss.since = 0;
  boss.isBare = mood === 'warning' && boss.act === 'blast';
  boss.open = 0;
  if (mood !== 'warning') {
    boss.isLocked = false;
    boss.lanes.length = boss.buds.length = 0;
  }
};

export function updateBoss(world: World, dt: number): void {
  const { boss, top } = world;
  boss.since += dt;
  boss.sinceBlast += dt;
  if (boss.mood === 'freed') {
    if (boss.since > 6 && world.phase === 'play') {
      world.phase = 'won';
      world.phaseTime = 0;
      tell(world, 'won', boss.x, boss.y);
    }
    return;
  }
  if (boss.wounds >= BOSS.wounds) {
    finish(world);
    return;
  }
  const away = Math.hypot(top.x - boss.x, top.y - boss.y) || 1;
  const isUp = top.down < 0;
  if (boss.mood === 'asleep') {
    if (away < BOSS.wakeWithin && isUp) {
      become(boss, 'drinking');
      tell(world, 'boss-drink', boss.x, boss.y, { size: BOSS.drinkFrom });
    }
    return;
  }
  if (boss.mood === 'drinking') return drink(world, away, dt);
  look(world, away, dt);
  const rammed = touchBoss(world);
  if (rammed) {
    // Against a shut mouth you bounce off with less cover.
    if (!boss.isBare) top.safe = Math.min(top.safe, BOSS.shutSafe);
    hitBoss(world, rammed, 'ram');
  }
  const canSee = isUp && away < 920;
  const isOpen = boss.rings.length > 0 && hasClearLine(world, top);
  boss.clear = canSee && isOpen ? boss.clear + dt : 0;
  updateBoredom(world, away, canSee, dt);
  watchYou(world);
  fireRow(world, dt);

  // Hold back briefly right after you rise so you always get your bearings.
  const justRisen = top.safe > 0.5 && top.safe <= 2.1;
  if (boss.mood === 'awake') {
    if (boss.shotsLeft <= 0 && !justRisen) boss.rest -= dt;
    if (boss.open > 0) pant(boss, dt);
    else if (boss.plan.landing >= 0) land(world, away, dt);
    else if (canSee && !justRisen && boss.shotsLeft <= 0) {
      const next = choose(world);
      if (next) warn(world, next);
    }
  } else if (boss.mood === 'warning') {
    if (!boss.isLocked) aimLanes(world);
    if (!boss.isLocked && boss.since > BOSS.warn[boss.act] - BOSS.locked[boss.act]) {
      boss.isLocked = true;
      tell(world, 'boss-lock', boss.x, boss.y, { act: boss.act, angle: boss.gaze });
    }
    if (boss.since > BOSS.warn[boss.act]) act(world);
  } else if (boss.mood === 'blasting') {
    blast(world, dt);
    if (boss.since > BOSS.blastFor) settle(boss);
  } else if (boss.since > boss.reelFor) {
    become(boss, 'awake');
    boss.rest = BOSS.restByWound[boss.wounds]!;
  }
}

/** Its first breath: the colour of the whole bowl goes into it, and you are drawn a little way too. */
function drink(world: World, away: number, dt: number): void {
  const { boss, top } = world;
  boss.gaze += clamp(shortestTurn(boss.gaze, Math.atan2(top.y, top.x)), -3 * dt, 3 * dt);
  if (away > 320) {
    top.vx -= (top.x / away) * BOSS.drinkPull * dt;
    top.vy -= (top.y / away) * BOSS.drinkPull * dt;
  }
  if (boss.since < BOSS.drinkFor) return;
  become(boss, 'awake');
  boss.rest = 0.4;
  boss.shotRest = -1; // The first row after drinking is a single slow invitation.
  tell(world, 'boss-wake', boss.x, boss.y);
  const guards = guardsOf(world);
  if (guards) tell(world, 'guard', boss.x, boss.y, { n: guards, size: BOSS.ringRadii[guards - 1]! });
}

/** Its eye is always on you, a little ahead of you for shots, until it locks. */
function look(world: World, away: number, dt: number): void {
  const { boss, top } = world;
  const pace = ((top.x - boss.x) * top.vy - (top.y - boss.y) * top.vx) / (away * away);
  boss.pace += (pace - boss.pace) * (1 - Math.exp(-dt / BOSS.notices));
  if (boss.isLocked || boss.mood === 'blasting' || boss.shotsLeft > 0) return;
  const toTop = Math.atan2(top.y - boss.y, top.x - boss.x);
  const isLeading = boss.mood === 'warning' && boss.act !== 'comet' && boss.act !== 'motes';
  const wanted = isLeading ? toTop + leadOn(boss, away) : toTop;
  const turn = isLeading ? 8 : 4;
  boss.gaze += clamp(shortestTurn(boss.gaze, wanted), -turn * dt, turn * dt);
}

// Before the first pellet the row timer has never been armed.
const opening = (boss: Boss): boolean => boss.wounds === 0 && boss.shotRest < 0;

const shotSpeed = ({ wounds }: Boss): number => BOSS.shotSpeed * BOSS.shotPace[wounds]!;

/** How far round you will have gone by the time its shot gets there. */
function leadOn(boss: Boss, away: number): number {
  const wait = Math.max(0, BOSS.warn[boss.act] - boss.since);
  if (boss.act === 'blast') return boss.pace * wait * BOSS.blastLead;
  const speed = opening(boss) ? BOSS.firstSpeed : boss.act === 'shot' ? shotSpeed(boss) : BOSS.fanSpeed;
  return boss.pace * (wait + Math.max(0, away - boss.r) / speed) * BOSS.lead;
}

/** Going nowhere, or firing from one spot, wakes its impatience faster. */
function updateBoredom({ boss, top }: World, away: number, canSee: boolean, dt: number): void {
  const round = Math.abs(top.x * top.vy - top.y * top.vx) / away;
  const isStill = canSee && round < 150;
  const firingStill = isStill && top.shootRest > 0;
  const gain = firingStill ? (dt * 1.75) / BOSS.boredom : dt / BOSS.boredom;
  boss.bored = clamp(boss.bored + (isStill ? gain : -dt), 0, 1);
}

const count = ({ shots }: World, kind: 'mote' | 'comet'): number =>
  shots.filter((shot) => shot.kind === kind).length;

/** Whether its attack got you, or you caught some of it. */
function watchYou({ boss: { plan }, top }: World): void {
  const blades = top.blades.filter(Boolean).length;
  if (blades < plan.blades || top.down >= 0) plan.isHurt = true;
  if (top.held > plan.held) plan.caught = true;
  plan.blades = blades;
  plan.held = top.held;
}

/** The attack is spent. Once what it threw has reached you, it is out of breath: longer if you caught some of it. */
function land(world: World, away: number, dt: number): void {
  const { boss, shots, top } = world;
  const { plan } = boss;
  plan.landing += dt;
  const isComing = shots.some(
    ({ kind, x, y }) => kind === 'pellet' && Math.hypot(x - boss.x, y - boss.y) < away + 40,
  );
  if (isComing && plan.landing < BOSS.landing) return;
  plan.landing = -1;
  boss.rest = BOSS.restByWound[boss.wounds]!;
  if (plan.isHurt || top.down >= 0) {
    boss.rest = BOSS.smirk;
    return;
  }
  boss.open = plan.caught ? BOSS.openCaught : BOSS.openMissed;
  boss.isBare = true;
  tell(world, 'boss-open', boss.x, boss.y, { size: boss.open / BOSS.openCaught });
}

function pant(boss: Boss, dt: number): void {
  boss.open = Math.max(0, boss.open - dt);
  boss.isBare = boss.open > 0;
}

/** What it does next: the next act of its attack, or a new one. Never stacks two un-escapable threats at once. */
function choose(world: World): BossAct | undefined {
  const { boss, top } = world;
  const { plan } = boss;
  if (opening(boss)) {
    if (boss.rest > 0) return undefined;
    plan.next = ['shot']; // To throw the first one back into.
    return 'shot';
  }
  const hasComet = count(world, 'comet') > 0;
  const cometClose = world.shots.some(
    (shot) => shot.kind === 'comet' && Math.hypot(shot.x - top.x, shot.y - top.y) < 300,
  );
  // Never fire the big blast while a ring is growing and shoving you, or while a comet is on top of you.
  if (boss.clear > BOSS.clearFor && boss.sinceBlast > BOSS.blastEvery && boss.growIn < 0 && !cometClose) {
    // It takes all its breath, except at the very end: there you had better not stand still after it.
    plan.next = boss.wounds > 1 ? ['fan'] : [];
    return 'blast';
  }
  if (boss.bored >= 1 && !hasComet) return 'comet';
  if (boss.rest > 0) return undefined;
  if (!plan.next.length) plan.next = [...newAttack(world)];
  const act = plan.next.shift()!;
  if (act === 'comet' && hasComet) return 'fan';
  const canBud = count(world, 'mote') < 3 && boss.rings.at(-1)?.arcs.some((arc) => arc.life > 0);
  if (act === 'motes' && !canBud) return 'fan';
  return act === 'fan' && !boss.rings.length ? 'shot' : act;
}

/** Each phase first shows what it has, one thing at a time, and then mixes it up. */
function newAttack(world: World): readonly BossAct[] {
  const { plan } = world.boss;
  const ahead = world.way === 'restless' ? RESTLESS.ahead : 0;
  const wounds = Math.min(BOSS.wounds - 1, world.boss.wounds + ahead);
  const all = BOSS.attacks[wounds]!;
  let pick = plan.turns;
  if (pick >= BOSS.lessons[wounds]!) {
    pick = Math.floor(chance(world) * (all.length - 1));
    if (pick >= plan.pick) pick++;
  }
  Object.assign(plan, { pick, turns: plan.turns + 1, caught: false, isHurt: false });
  return all[pick]!;
}

function warn(world: World, act: BossAct): void {
  const { boss } = world;
  boss.act = act;
  become(boss, 'warning');
  if (act === 'comet') boss.bored = 0;
  if (act === 'motes') boss.buds = pickBuds(world);
  aimLanes(world);
  tell(world, 'boss-warn', boss.x, boss.y, { act, angle: boss.gaze });
}

function aimLanes({ boss }: World): void {
  if (boss.act === 'motes') return;
  const prongs = boss.act !== 'fan' ? 1 : boss.wounds > 1 ? 5 : 3;
  boss.lanes = Array.from({ length: prongs }, (_, i) => boss.gaze + (i - (prongs - 1) / 2) * BOSS.fanApart);
}

/** Motes let go of the outermost ring, from the arcs on your side. */
function pickBuds({ boss, top }: World): number[] {
  const ring = boss.rings.at(-1);
  if (!ring) return [];
  const toTop = Math.atan2(top.y - boss.y, top.x - boss.x);
  const off = (slot: number): number =>
    Math.abs(shortestTurn(toTop, ring.turn + ((slot + 0.5) * Math.PI * 2) / BOSS.arcs));
  const whole = ring.arcs.flatMap(({ life }, slot) => (life > 0 ? [slot] : []));
  return whole
    .sort((a, b) => off(a) - off(b))
    .filter((_, i) => i % 2 === 0)
    .slice(0, 1 + boss.wounds);
}

/** On to the next act, or, after the last one, see what came of it. */
function settle(boss: Boss): void {
  become(boss, 'awake');
  boss.rest = BOSS.beat[boss.wounds]!;
  if (!boss.plan.next.length) boss.plan.landing = 0;
  boss.clear = 0;
}

/** What it throws passes between its own arcs as if they were not there. */
function act(world: World): void {
  const { boss } = world;
  const from = (angle: number): [number, number] => [
    boss.x + Math.cos(angle) * boss.r,
    boss.y + Math.sin(angle) * boss.r,
  ];
  const [x, y] = from(boss.gaze);
  tell(world, boss.act === 'blast' ? 'boss-blast' : 'boss-spit', x, y, { act: boss.act, angle: boss.gaze });
  if (boss.act === 'blast') {
    boss.sinceBlast = 0;
    become(boss, 'blasting');
    return;
  }
  if (boss.act === 'fan')
    for (const lane of boss.lanes) fire(world, 'pellet', ...from(lane), lane, BOSS.fanSpeed);
  else if (boss.act === 'comet')
    fire(world, 'comet', x, y, boss.gaze, BOSS.comet.speed).life = BOSS.comet.life;
  else if (boss.act === 'motes') dropMotes(world);
  const isRow = boss.act === 'shot';
  settle(boss);
  if (!isRow) return;
  // Down one line, no aiming again: the lane stays until the last of them is out.
  boss.lanes = [boss.gaze];
  boss.isLocked = true;
  boss.shotsLeft = 1 + boss.wounds;
  if (!opening(boss)) boss.shotRest = 0;
}

function fireRow(world: World, dt: number): void {
  const { boss } = world;
  if (boss.shotsLeft <= 0) return;
  const first = opening(boss);
  boss.shotRest -= dt;
  if (boss.shotRest > 0) return;
  const lane = boss.lanes[0] ?? boss.gaze;
  const [x, y] = [boss.x + Math.cos(lane) * boss.r, boss.y + Math.sin(lane) * boss.r];
  fire(world, 'pellet', x, y, lane, first ? BOSS.firstSpeed : shotSpeed(boss));
  // The next tell opens while the first catch is coming home.
  if (first) boss.rest = 0.85;
  boss.shotRest = BOSS.shotGap;
  if (--boss.shotsLeft > 0) {
    tell(world, 'boss-spit', x, y, { act: 'shot', angle: lane });
    return;
  }
  boss.isLocked = false;
  boss.lanes.length = 0;
}

function dropMotes(world: World): void {
  const { boss } = world;
  const ring = boss.rings.at(-1);
  if (!ring) return;
  for (const slot of boss.buds) {
    if (ring.arcs[slot]!.life <= 0) continue;
    const at = arcMiddle(boss, ring, slot);
    fire(world, 'mote', at.x, at.y, Math.atan2(at.y - boss.y, at.x - boss.x), BOSS.moteSpeed);
    ring.arcs[slot]!.pushSpeed -= 120;
  }
}

/** A wall of blank straight down its gaze. It takes two blades, and the colour with them. */
function blast(world: World, dt: number): void {
  const { boss, top } = world;
  const [cos, sin] = [Math.cos(boss.gaze), Math.sin(boss.gaze)];
  const reach = Math.min(1200, 200 + boss.since * 5200);
  for (let far = 420; far < reach; far += 70)
    spread(world, boss.x + cos * far, boss.y + sin * far, BOSS.blastHalf + 25, -7 * dt);
  const along = (top.x - boss.x) * cos + (top.y - boss.y) * sin;
  const across = Math.abs((top.y - boss.y) * cos - (top.x - boss.x) * sin);
  if (along > 0 && along < reach && across < BOSS.blastHalf + MOVE.r) hurtTop(world, boss.x, boss.y, 2);
}

/** Shut, it is hard: bolts only chip at it and a ram loses half. What you caught it always feels. */
export function hitBoss(world: World, damage: number, by: keyof typeof BOSS.shut): void {
  const { boss } = world;
  if (boss.mood === 'freed' || boss.mood === 'asleep' || boss.mood === 'drinking') return;
  if (boss.wounds >= BOSS.wounds) return;
  // Its own shot thrown back stops any wind-up. A ram only stops the big one, straight down its throat.
  const isCounter = boss.mood === 'warning' && (by === 'thrown' || (by === 'ram' && boss.isBare));
  const isSoft = boss.isBare || isCounter;
  const felt = damage * (isSoft ? BOSS.soft[by] : BOSS.shut[by]);
  boss.life -= felt;
  // Fresh from a wound it cannot be wounded again until it has its breath back.
  if (boss.mood === 'reeling' && boss.reelFor === BOSS.reel)
    boss.life = Math.max(boss.life, BOSS.lifePerWound[boss.wounds]! * 0.6);
  addToChain(world);
  const size = Math.min(1, felt / 2);
  tell(world, 'boss-hit', boss.x, boss.y, { n: Math.max(0, boss.life), angle: boss.gaze, size });
  if (boss.life <= 0) wound(world);
  else if (isCounter) {
    tell(world, 'boss-counter', boss.x, boss.y, { act: boss.act });
    splash(world, boss.x, boss.y, 260);
    boss.reelFor = BOSS.counterReel;
    become(boss, 'reeling');
    boss.isBare = true;
    // Whatever was to follow is forgotten.
    boss.plan.next.length = 0;
    boss.plan.landing = -1;
  } else if (by === 'ram') boss.open = Math.min(boss.open, BOSS.afterRam);
}

/** Everything it was hiding behind flies off, and with it a third of the colour it stole. */
function wound(world: World): void {
  const { boss, top } = world;
  boss.wounds++;
  boss.shotsLeft = 0;
  Object.assign(boss.plan, { next: [], pick: -1, turns: 0, landing: -1 });
  boss.full = 1 - boss.wounds / BOSS.wounds;
  boss.growIn = -1;
  if (boss.wounds >= BOSS.wounds) {
    world.shots.length = 0;
    boss.turnIn = BOSS.turnEvery;
    become(boss, 'reeling');
    finish(world);
    return;
  }
  while (boss.rings.length) shedOuter(world);
  boss.life = BOSS.lifePerWound[boss.wounds]!;
  boss.hasSpare = true;
  boss.turnIn = BOSS.turnEvery;
  splash(world, boss.x, boss.y, 420 + 140 * boss.wounds);
  tell(world, 'boss-wound', boss.x, boss.y, { n: boss.wounds });
  const away = Math.hypot(top.x, top.y) || 1;
  if (away < 440) {
    [top.vx, top.vy] = [(top.x / away) * 900, (top.y / away) * 900];
    top.safe = Math.max(top.safe, 1);
  }
  boss.reelFor = BOSS.reel;
  become(boss, 'reeling');
}

/** One ceramic crash per beat, closing in on the heart. Movement stays live throughout. */
function finish(world: World): void {
  const { boss } = world;
  const beat = 0.17;
  const left = Math.max(0, BOSS.ringRadii.length - 1 - Math.floor(boss.since / beat));
  while (boss.rings.length > left) shedOuter(world);
  if (boss.since < BOSS.ringRadii.length * beat) return;
  become(boss, 'freed');
  world.shots.length = 0;
  tell(world, 'boss-freed', boss.x, boss.y);
}

function shedOuter(world: World): void {
  const { boss } = world;
  const ring = boss.rings.pop()!;
  const place = boss.rings.length;
  ring.arcs.forEach((arc, slot) => {
    if (arc.life <= 0) return;
    const at = arcMiddle(boss, ring, slot);
    const angle = Math.atan2(at.y - boss.y, at.x - boss.x);
    tell(world, 'arc-shed', at.x, at.y, { ring: place, slot, angle, tint: ring.tint });
  });
}
