import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Foe, GameEvent, Intent, Shot, World } from '../../src/engine/model/index.ts';
import { GROOVES, HOLLOWS, NO_INTENT, outside } from '../../src/engine/model/index.ts';
import type { Setup } from '../../src/engine/sim/index.ts';
import {
  CHARM,
  FIGHT,
  Game,
  HOLLOW,
  RESTLESS,
  TICK,
  allTrails,
  charms,
  draw,
  fire,
  hurtTop,
  paceOf,
} from '../../src/engine/sim/index.ts';
import { playThrough } from './support/bot.ts';
import { brawl } from './support/brawler.ts';
import { Pilgrim, pilgrimage } from './support/pilgrim.ts';
import { Teacher } from '../../src/engine/ui/teach.ts';
import { WHITE } from '../../src/lands/white/sim/index.ts';

/** The first bowl, empty, with you in the middle of it and what you carry. */
function bowl(...ids: string[]) {
  const game = new Game(5, WHITE, { charms: ids });
  game.start();
  const { world } = game;
  world.foes.length = world.drops.length = world.stalks.length = 0;
  Object.assign(world.top, { x: 760, y: 1290 });
  const events: GameEvent[] = [];
  const run = (seconds: number, intent: Partial<Intent> = {}): GameEvent[] => {
    const from = events.length;
    for (let t = 0; t < seconds; t += TICK) {
      game.tick({ ...NO_INTENT, ...intent });
      events.push(...game.takeEvents());
    }
    return events.slice(from);
  };
  let id = -1;
  const thief = (x: number, y: number, more: Partial<Foe> = {}): Foe => {
    const [foe] = new Game(7, WHITE).world.foes.filter((each) => each.id === -112);
    Object.assign(foe!, { id: id--, x, y, home: { x, y }, life: 12, rest: 99, ...more });
    world.foes.push(foe!);
    return foe!;
  };
  const pellet = (x: number, y: number, vx: number, vy = 0): Shot =>
    Object.assign(fire(world, 'pellet', x, y, 0, 0), { vx, vy });
  return { game, world, top: world.top, run, thief, pellet, events };
}
const acts = (events: readonly GameEvent[], id: string): number =>
  events.filter(({ type, charm }) => type === 'charm-act' && charm === id).length;

test('there are at least twelve charms, each with a name and one short line', () => {
  assert.ok(charms().length >= 12);
  assert.equal(new Set(charms().map(({ id }) => id)).size, charms().length);
  for (const { name, line } of charms()) {
    assert.ok(name.length <= 16, name);
    assert.ok(line.length <= 60, line);
    assert.ok(!line.includes('%'), 'a charm is never only a number');
  }
});

test('carousel: caught shots cut a thief you brush past, and a full one shreds what still comes', () => {
  for (const id of ['', 'carousel']) {
    const { world, top, run, thief, pellet } = bowl(id);
    const foe = thief(top.x + 95, top.y, { does: 'hold' });
    top.held = 3;
    world.shots.length = 0;
    run(0.1, { hold: true });
    assert.equal(foe.life < 12, id !== '', id || 'without it nothing is cut');
    foe.life = 0;
    top.held = FIGHT.mostHeld;
    pellet(top.x + 85, top.y, 0);
    run(0.05, { hold: true });
    assert.equal(
      world.shots.some(({ kind }) => kind === 'pellet'),
      id === '',
    );
  }
});

test('twin cherries: a throw goes on to two more thieves, and no further', () => {
  const { world, top, run, thief } = bowl('cherries');
  const first = thief(top.x, top.y - 200, { mood: 'dizzy' });
  const others = [thief(top.x - 190, top.y - 330), thief(top.x + 190, top.y - 330)];
  for (const foe of [first, ...others]) foe.vx = foe.vy = 0;
  top.aim = -Math.PI / 2;
  fire(world, 'thrown', top.x, top.y - 60, -Math.PI / 2, FIGHT.thrownSpeed);
  const events = run(0.4);
  assert.equal(acts(events, 'cherries'), 1);
  for (const foe of [first, ...others]) assert.ok(foe.life < 12, 'each of the three is struck');
});

test('silk ribbon: a dash leaves silk that makes a thief slip and you faster', () => {
  const { world, top, run, thief } = bowl('ribbon');
  run(0.3, { x: 1 });
  run(0.01, { x: 1, dash: true });
  run(0.2, { x: 1 });
  const { ribbon } = world.toys;
  assert.ok(ribbon.length > 4);
  const at = ribbon[2]!;
  const foe = thief(at.x, at.y + 10);
  run(0.05);
  assert.equal(foe.mood, 'dizzy');
  foe.life = 0;
  run(0.2);
  const from = ribbon[0]!;
  Object.assign(top, { x: from.x, y: from.y, vx: 300, vy: 0, dashing: 0 });
  run(0.1, { x: 1 });
  assert.ok(Math.hypot(top.vx, top.vy) > 560, 'gliding is faster than running');
  run(CHARM.ribbon.lasts + 0.1);
  assert.equal(world.toys.ribbon.length, 0, 'it fades');
});

test('little house: a lost blade cuts through a thief and comes home; with nobody about it waits', () => {
  const { world, top, run, thief } = bowl('house');
  top.blades[5] = false;
  world.loose.push({ id: 900, x: top.x + 330, y: top.y, vx: 0, vy: 0, turn: 0, age: 0 });
  run(2);
  assert.equal(world.loose.length, 1, 'nobody is there');
  const foe = thief(top.x + 300, top.y - 250, { does: 'hold' });
  run(2);
  assert.ok(foe.life < 12);
  assert.equal(world.loose.length, 0);
  assert.ok(top.blades.every(Boolean));
});

test('tin drum: a ram ends in a wave that throws thieves about and sweeps their shots away', () => {
  const { world, top, run, thief, pellet } = bowl('drum');
  Object.assign(top, { ram: 0.02, dashing: 0.02, vx: 900 });
  const foe = thief(top.x + 150, top.y + 150);
  const shot = pellet(top.x + 30, top.y - 240, 0);
  const events = run(0.1);
  assert.equal(acts(events, 'drum'), 1);
  assert.ok(foe.life < 12);
  assert.ok(!world.shots.includes(shot));
});

test('hourglass: a near miss slows everybody but you', () => {
  const { world, top, run, pellet } = bowl('hourglass');
  const shot = pellet(top.x - 100, top.y + 52, 400);
  run(0.4);
  assert.ok(world.toys.breath > 0);
  assert.equal(paceOf(world), CHARM.hourglass.pace);
  const before = shot.x;
  run(0.1);
  assert.ok(shot.x - before < 0.1 * 400 * 0.5);
  run(0.3, { x: 1 });
  assert.ok(top.vx > 480, 'you are as quick as ever');
  run(1);
  assert.equal(paceOf(world), 1);
});

test('pinwheel: whirling flicks sparks at a thief', () => {
  const { top, run, thief } = bowl('pinwheel');
  const groove = GROOVES[0]!;
  const foe = thief(groove.x, groove.y, { does: 'hold' });
  Object.assign(top, { x: groove.x + groove.r, y: groove.y, vx: 0, vy: -640 });
  run(1.5);
  assert.ok(foe.life < 10, `it still has ${foe.life}`);
});

test('seven-star: a ×4 combo grows a blade that takes a blow, combo and all', () => {
  const { world, top, run } = bowl('star');
  Object.assign(world.score, { drive: 25, times: 4, pot: 100 });
  Object.assign(world, { chain: 9, chainLeft: 2.5 });
  assert.equal(run(0.05).filter(({ type }) => type === 'seventh').length, 1);
  assert.ok(hurtTop(world, top.x + 50, top.y));
  run(0.05);
  assert.ok(top.blades.every(Boolean));
  assert.equal(world.score.times, 4);
  assert.ok(!world.toys.hasSeventh, 'it is gone, and does not grow straight back');
  run(1);
  assert.ok(!world.toys.hasSeventh);
  hurtTop(world, top.x + 50, top.y);
  assert.ok(!top.blades.every(Boolean));
});

test('skipping stones: a bolt goes on from one thief to the next, once', () => {
  const { world, top, run, thief } = bowl('pebbles');
  const [a, b] = [
    thief(top.x, top.y - 200, { does: 'hold' }),
    thief(top.x + 260, top.y - 260, { does: 'hold' }),
  ];
  fire(world, 'bolt', top.x, top.y - 100, -Math.PI / 2, FIGHT.boltSpeed);
  const events = run(0.5);
  assert.equal(acts(events, 'pebbles'), 1);
  assert.ok(a.life < 12 && b.life < 12);
});

test('snow globe: a last-moment catch freezes who threw it, and frozen it takes twice as much', () => {
  const { world, top, run, thief, pellet } = bowl('globe');
  const foe = thief(top.x + 500, top.y, { kind: 'pod', rest: 0, since: 0 });
  pellet(top.x + 90, top.y, -900);
  // Open only when it is already on you.
  run(0.045);
  run(0.06, { hold: true });
  assert.ok((foe.frozen ?? 0) > 1);
  const life = foe.life;
  fire(world, 'bolt', foe.x - 40, foe.y, 0, FIGHT.boltSpeed);
  run(0.05);
  assert.equal(foe.life, life - 2);
  run(CHARM.globe.lasts);
  assert.ok(foe.frozen! <= 0);
});

test('needle: a dash goes through thieves, hits each once, and you can dash again', () => {
  const { top, run, thief } = bowl('needle');
  const foe = thief(top.x + 120, top.y, { does: 'hold' });
  run(0.01, { x: 1, dash: true });
  run(0.2, { x: 1 });
  assert.ok(top.x > foe.x, 'you are on the other side');
  assert.equal(foe.life, 8);
  assert.equal(top.dashRest, 0);
});

test('domino: one thief that bursts takes its neighbours with it, one after the other', () => {
  const { world, top, run, thief, pellet } = bowl('domino');
  const row = [0, 1, 2, 3].map((i) =>
    thief(top.x - 300 + i * 200, top.y - 240, { life: i ? 2 : 0.5, does: 'hold' }),
  );
  const shot = pellet(row[0]!.x + 40, row[0]!.y + 60, 0);
  fire(world, 'bolt', row[0]!.x, row[0]!.y + 60, -Math.PI / 2, FIGHT.boltSpeed);
  run(0.12);
  assert.ok(row[1]!.life > 0, 'not all at once');
  run(0.8);
  assert.equal(world.foes.length, 0);
  assert.equal(shot.kind, 'thrown', 'what was in the air there is yours');
});

test('ladle: a dash catches the shots it goes through', () => {
  const { top, run, pellet } = bowl('ladle');
  pellet(top.x + 140, top.y, 0);
  pellet(top.x + 180, top.y + 40, 0);
  run(0.01, { x: 1, dash: true });
  run(0.2, { x: 1 });
  assert.ok(top.held >= 2);
  const events = run(0.05, { hold: true }).concat(run(0.05));
  assert.ok(
    events.some(({ type }) => type === 'throw'),
    'and lets them go like any other',
  );
});

test('paintbrush: running over colour winds you up to a ram, blank ground does not', () => {
  for (const amount of [0, 1]) {
    const { world, top, run } = bowl('brush');
    world.paint.amount.fill(amount);
    for (let i = 0; i < 6; i++) {
      Object.assign(top, { x: 560, y: 1290 + i, vx: 510, vy: 0 });
      run(0.55, { x: 1 });
    }
    assert.equal(top.charge > 1, amount === 1);
  }
});

test('yo-yo: a throw that misses comes back to your hands', () => {
  const { top, run } = bowl('yoyo');
  top.held = 3;
  top.isOpen = true;
  run(0.02);
  assert.equal(top.held, 0);
  run(1.6);
  assert.equal(top.held, 3);
});

test('a hollow won offers two charms you do not have; one is taken, the other sinks', () => {
  for (const [which, hollow] of HOLLOWS.entries()) {
    const game = new Game(3, WHITE, { charms: ['drum', 'needle'], luck: 40 + which });
    game.start();
    const { world } = game;
    // All its waves have come, the third beat of the last hollow too.
    world.secondAt[which] = world.peakAt = 0;
    const [last, ...rest] = world.foes.filter(
      ({ home }) => Math.hypot(home.x - hollow.x, home.y - hollow.y) < HOLLOW.r,
    );
    for (const foe of rest) foe.life = 0;
    Object.assign(last!, { life: 0.5, x: hollow.x, y: hollow.y + 300 });
    Object.assign(world.top, { x: hollow.x, y: hollow.y + 300, ram: 0.1, dashing: 0.1 });
    for (let i = 0; i < 20; i++) game.tick(NO_INTENT);
    assert.equal(world.gifts.length, 2);
    const [one, two] = world.gifts;
    assert.notEqual(one!.charm, two!.charm);
    for (const { charm, x, y } of world.gifts) {
      assert.ok(!['drum', 'needle'].includes(charm));
      assert.ok(outside(x, y) < -50, 'within reach');
      assert.ok(Math.hypot(x - hollow.x, y - hollow.y) > HOLLOW.pad + CHARM.reach, 'clear of the spring');
    }
    world.foes.length = world.stalks.length = 0;
    Object.assign(world.top, { x: one!.x, y: one!.y + 130, vx: 0, vy: 0, ram: 0, dashing: 0 });
    for (let t = 0; t < 2; t += TICK) game.tick(NO_INTENT);
    for (let t = 0; t < 0.6; t += TICK) game.tick({ ...NO_INTENT, y: -1 });
    assert.deepEqual(world.charms, ['drum', 'needle', one!.charm]);
    assert.ok(two!.sunk > 0);
    Object.assign(world.top, { x: two!.x, y: two!.y });
    for (let t = 0; t < 0.6; t += TICK) game.tick(NO_INTENT);
    assert.equal(world.charms.length, 3, 'the other is gone');
  }
});

test('a quiet moment: the charms are named before the spring, and never again once they are taken', () => {
  const game = new Game(4, WHITE);
  const [bot, teacher] = [new Pilgrim(true, 4), new Teacher()];
  game.start();
  const lines: string[] = [];
  let taken = -1;
  while (game.world.time < 40 && taken < 1.6) {
    const { world } = game;
    game.tick(bot.play(world));
    const events = game.takeEvents();
    const line = teacher.update(world, events);
    if (world.clearedAt[0]! >= 0 && line && line !== lines.at(-1)) lines.push(line);
    taken = world.gifts.find((gift) => gift.taken >= 0)?.taken ?? -1;
  }
  assert.ok(taken >= 1.6, 'in the air it goes on leaving, so that its name is not waiting where you land');
  assert.ok(lines.includes('charm'), lines.join());
  assert.ok(!lines.includes('spring') || lines.indexOf('charm') < lines.indexOf('spring'), lines.join());
});

test('what is offered comes from the luck of the journey, and runs dry in peace', () => {
  const offer = (luck: number, setup: Setup = {}): string =>
    draw(new Game(7, WHITE, { luck, ...setup }).world, 0).join();
  assert.equal(offer(3), offer(3));
  assert.ok(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((luck) => offer(luck))).size > 4);
  const all = charms().map(({ id }) => id);
  assert.equal(offer(1, { charms: all.slice(1) }), all[0]);
  assert.equal(offer(1, { charms: all }), '');
});

test('every pair of charms can live together', () => {
  const all = charms().map(({ id }) => id);
  let which = 0;
  for (const [i, a] of all.entries())
    for (const b of all.slice(i + 1)) {
      const result = brawl(which++ % 3, which % 2 ? 'good' : 'clumsy', which, 60, { charms: [a, b] });
      assert.ok(result.isWon, `${a} with ${b} never won the hollow`);
    }
});

/** The Still awake behind one ring, and you above it with a clear view. */
function atTheStill(...ids: string[]) {
  const game = new Game(5, WHITE, { charms: ids, way: 'creature' });
  game.start();
  const { world } = game;
  Object.assign(world.top, { x: 0, y: 520 });
  Object.assign(world.boss, { mood: 'awake', wounds: 0, life: 40, rest: 99 });
  const run = (seconds: number, intent: Partial<Intent> = {}): GameEvent[] => {
    const events: GameEvent[] = [];
    for (let t = 0; t < seconds; t += TICK) {
      world.boss.rest = 99;
      world.boss.bored = 0;
      game.tick({ ...NO_INTENT, ...intent });
      events.push(...game.takeEvents());
    }
    return events;
  };
  run(2.6);
  world.boss.life = 60;
  return { game, world, top: world.top, boss: world.boss, run };
}

test('no charm sleeps through the fight: needle, domino, stones, silk and house all act on the Still', () => {
  const needle = atTheStill('needle');
  Object.assign(needle.top, { x: 0, y: 290 });
  needle.run(0.01, { y: -1, dash: true });
  needle.run(0.1, { y: -1 });
  assert.ok(needle.top.y < 190, `through the shield, not off it: ${needle.top.y}`);
  assert.equal(needle.top.dashRest, 0);

  const whole = ({ boss }: { boss: World['boss'] }): number =>
    boss.rings[0]!.arcs.reduce((sum, { life }) => sum + life, 0);
  const left = ['', 'domino', 'pebbles'].map((id) => {
    const still = atTheStill(id);
    const life = still.boss.life;
    for (let i = 0; i < 2; i++) fire(still.world, 'bolt', 0, 330 + i * 40, -Math.PI / 2, FIGHT.boltSpeed);
    still.run(0.5);
    return { ring: whole(still), hurt: life - still.boss.life };
  });
  assert.ok(left[1]!.ring < left[0]!.ring, 'the neighbours crack too');
  assert.ok(left[2]!.hurt > left[0]!.hurt, 'one skips over the shield');

  const [bare, silk] = ['', 'ribbon'].map((id) => {
    const still = atTheStill(id);
    still.run(0.01, { x: 1, dash: true });
    still.run(0.1);
    const { x, y } = still.world.toys.ribbon[2] ?? still.top;
    const shot = fire(still.world, 'pellet', x, y - 20, Math.PI / 2, 200);
    still.top.safe = 9;
    still.run(0.1);
    return shot.y - (y - 20);
  });
  assert.ok(silk! < bare! * 0.4, 'it sticks in the silk');

  const house = atTheStill('house');
  const life = house.boss.life;
  house.top.blades[5] = false;
  house.world.loose.push({ id: 900, x: 0, y: -420, vx: 0, vy: 0, turn: 0, age: 0 });
  house.run(3);
  assert.ok(house.boss.life < life, 'home by way of its heart');
  assert.ok(house.top.blades.every(Boolean));
});

test('open hands are no hiding place: once they are full, the next shot gets you', () => {
  const { world, top, run, pellet } = bowl();
  top.held = FIGHT.mostHeld - 1;
  pellet(top.x + 60, top.y, -300);
  run(0.3, { hold: true });
  assert.equal(top.held, FIGHT.mostHeld);
  assert.ok(top.blades.every(Boolean));
  pellet(top.x + 60, top.y, -300);
  run(0.3, { hold: true });
  assert.equal(top.blades.filter(Boolean).length, 5);
  assert.equal(world.shots.length, 0);
});

test('all of them at once, hammered at random: nothing breaks and nobody is stuck', () => {
  const game = new Game(9, WHITE, { charms: charms().map(({ id }) => id) });
  game.start();
  const { world } = game;
  let seed = 77;
  const random = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  let intent: Intent = NO_INTENT;
  let still = 0;
  let longest = 0;
  for (let tick = 0; tick < 120 * 90; tick++) {
    if (tick % 18 === 0) {
      const angle = Math.floor(random() * 8) * (Math.PI / 4);
      intent = {
        x: Math.cos(angle),
        y: Math.sin(angle),
        shoot: random() < 0.4,
        hold: random() < 0.4,
        dash: random() < 0.3,
      };
    }
    if (tick % 1200 === 0) {
      const { x, y } = HOLLOWS[(tick / 1200) % 3]!;
      Object.assign(world.top, tick % 2400 ? { x, y } : { x: 0, y: 480 });
    }
    game.tick(intent);
    game.takeEvents();
    const { x, y, vx, vy, down } = world.top;
    assert.ok([x, y, vx, vy].every(Number.isFinite));
    assert.ok(outside(x, y) < 1);
    still = Math.hypot(vx, vy) < 12 && down < 0 ? still + TICK : 0;
    longest = Math.max(longest, still);
  }
  assert.ok(longest < 0.6, `stood still for ${longest.toFixed(2)} s`);
  assert.ok(world.shots.length < 400);
});

test('restless: everybody but you is quicker, both waves are there at once, and nothing else has changed', () => {
  const calm = new Game(3, WHITE);
  const wild = new Game(3, WHITE, { way: 'restless' });
  for (const game of [calm, wild]) {
    game.start();
    const { x, y } = HOLLOWS[0]!;
    Object.assign(game.world.top, { x: x + 400, y, safe: 9 });
    for (let i = 0; i < 10; i++) game.tick(NO_INTENT);
  }
  assert.equal(paceOf(calm.world), 1);
  assert.equal(paceOf(wild.world), RESTLESS.pace);
  assert.ok(calm.world.secondAt[0]! < 0);
  assert.ok(wild.world.secondAt[0]! >= 0);
});

test('creature: nobody is there but the creature, and you stand at the edge of its bowl', () => {
  const game = new Game(3, WHITE, { way: 'creature', charms: ['drum'] });
  assert.equal(game.world.foes.length, 0);
  game.launch();
  for (let t = 0; t < 3; t += TICK) game.tick(NO_INTENT);
  const { x, y } = game.world.top;
  assert.ok(Math.hypot(x, y) < 1300);
  assert.equal(game.world.thrown, -1);
});

test('you can leave a land and come back to what was yours', () => {
  const game = new Game(3, WHITE);
  game.start();
  const { world } = game;
  world.clearedAt[0] = 4;
  for (const drop of world.drops) if (drop.trail === 1) drop.takenAt = 3;
  world.drops.find(({ trail }) => trail === 2)!.takenAt = 3;
  Object.assign(world.top, { rest: 4 });
  Object.assign(world.score, { points: 900, owed: 100, time: 33, falls: 2 });
  const back = new Game(3, WHITE, { from: game.memento() });
  back.start();
  assert.ok(back.world.clearedAt[0]! >= 0 && back.world.clearedAt[1]! < 0);
  assert.equal(back.world.score.points, 1000);
  assert.deepEqual(
    back.memento().trails,
    [1],
    'a trail once followed pays once, and half of one is there again',
  );
  assert.equal(allTrails() - HOLLOWS.length + 1, new Set(back.world.drops.map(({ trail }) => trail)).size);
  assert.ok(
    !back.world.foes.some(
      (foe) => Math.hypot(foe.home.x - HOLLOWS[0]!.x, foe.home.y - HOLLOWS[0]!.y) < HOLLOW.r,
    ),
  );
  assert.ok(Math.abs(back.world.top.y - 7410) < 5, 'where you last rested');
});

test('restless: it hurts more than the first time, and honest hands still win it', () => {
  const hurts = { plain: 0, restless: 0 };
  for (const way of ['plain', 'restless'] as const)
    for (const seed of [1, 7]) {
      const result = playThrough(300, seed, 'skilled', { way });
      assert.ok(result.wonAt > 0, `${way} with seed ${seed}`);
      hurts[way] += result.hurts;
    }
  assert.ok(hurts.restless > hurts.plain);
});

test('a whole land the way it is meant: every hollow offers, and no spring throws you on before you could choose', () => {
  for (const isSkilled of [true, false]) {
    const { game, wonAt, hollows, waits } = pilgrimage(4, isSkilled);
    assert.ok(wonAt > 0);
    assert.equal(waits.length, hollows.length);
    assert.equal(game.world.charms.length, hollows.length);
  }
});
