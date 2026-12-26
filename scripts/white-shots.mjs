#!/usr/bin/env node
// Photographs the white world at fixed moments, so that everyone judges the same pictures.
//   node scripts/white-shots.mjs                    all of them, into captures/white
//   node scripts/white-shots.mjs shore fight        only these
//   node scripts/white-shots.mjs --out=DIR --size=1920x1080 --bare fight
//   node scripts/white-shots.mjs --land=garden title  the same, in another land
//   node scripts/white-shots.mjs --do="w.launch(); w.step(1, {})" mine   a scene of your own
// --bare leaves out the words. Needs Playwright. It takes the machine's heavy lock, so two never run at once.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const LOCK = '/tmp/pluck-heavy';
if (!process.env.PLUCK_LOCKED && spawnSync('which', ['flock']).status === 0) {
  const env = { ...process.env, PLUCK_LOCKED: '1' };
  const run = spawnSync('flock', [LOCK, process.execPath, ...process.argv.slice(1)], {
    stdio: 'inherit',
    env,
  });
  process.exit(run.status ?? 1);
}

/** Each sets the stage with plain changes to the world, then plays on for a moment. Runs inside the page. */
const SCENES = {
  title: `w.world.phase = 'title'; w.step(0.4, {})`,
  flick: `w.launch(); w.step(0.22, {})`,
  flung: `w.launch(); w.step(1.3, {})`,
  start: `w.start(); w.step(0.1, {})`,
  shore: `w.start(); w.step(0.4, { x: 1, y: -0.6 })`,
  poppy: `paint(-320, 7410, 670); put(-305, 7890, 310, -60); w.step(0.28, { x: 1 })`,
  honey: `paint(465, 5430, 750); put(470, 5940, -320, -40); w.step(0.25, { x: -1 })`,
  fern: `paint(-370, 3540, 700); put(-220, 4010, 280, -55); w.step(0.25, { x: 1 })`,
  lake: `paint(-370, 3540, 900); put(-560, 3700, 620, -260); w.step(0.62, { x: 1, y: -0.4 })`,
  trail: `put(900, 4250, 60, -420); w.step(0.75, { y: -1 })`,
  slope: `put(180, 1850, 420, -260); paint(-200, 2250, 420); paint(0, 2020, 260); w.step(0.35, { x: 0.8, y: -0.6 })`,
  bowl: `paint(300, 1700, 380); paint(560, 1480, 260); put(760, 1560, 560, 0); w.step(0.9, {})`,
  yours: `w.world.clearedAt[0] = 0.01; paint(-320, 7410, 950); w.world.foes.length = 0; put(-100, 7560, -320, -100); w.world.clearedAt[0] = w.world.time - 1; w.step(0.4, { x: -1 })`,
  // The fights on the way.
  popped: `paint(-320, 7410, 620); put(-320, 7640, 0, 0); w.world.foes = w.world.foes.filter((f) => f.id !== -112); w.world.shots.push({id: 9001, kind: 'thrown', x: -640, y: 7690, vx: -1200, vy: 0, r: 13, life: 1, age: 0}); w.step(0.38, {})`,
  pins: `paint(465, 5430, 700); put(465, 5760, 0, 0); w.step(0.2, { y: -1 })`,
  strike: `paint(465, 5430, 700); put(465, 5700, 0, -500); w.step(0.02, { y: -1, dash: true }); w.step(0.2, { y: -1 })`,
  bearers: `paint(465, 5430, 700); put(200, 5480, 0, 0); second(1); w.step(1.95, (world) => { world.top.safe = 0.5; return {}; })`,
  rising: `paint(-370, 3540, 700); put(-370, 3820, 0, 0); second(2); w.step(0.3, {})`,
  charged: `paint(-320, 7410, 700); put(-320, 7700, 0, 0); w.world.foes = w.world.foes.filter((f) => f.id === -112); Object.assign(w.world.foes[0], { x: -320, y: 7430, alert: 1, rest: 0, since: 2 }); w.step(0.42, {})`,
  spent: `paint(-320, 7410, 700); put(-320, 7700, 0, 0); w.world.foes = w.world.foes.filter((f) => f.id === -112); Object.assign(w.world.foes[0], { x: -200, y: 7600, mood: 'dizzy', since: 0 }); w.step(0.3, {})`,
  hare: `put(-330, 6900, 0, -400); w.step(1.1, { y: -1 })`,
  togo: `w.world.secondAt[0] = 0; put(-320, 7560, 0, 0); w.world.foes.find((f) => f.id === -112).life = 0.5; w.world.foes.find((f) => f.id === -112).x = -320; w.world.foes.find((f) => f.id === -112).y = 7440; w.step(0.3, { y: -1, shoot: true })`,
  cleared: `w.world.secondAt[0] = 0; w.world.foes = w.world.foes.filter((f) => ![-110, -111, -113].includes(f.id)); put(-320, 7640, 0, 0); Object.assign(w.world.foes.find((f) => f.id === -112), { life: 0.5, x: -320, y: 7470 }); w.step(1.9, { x: 1, y: -0.2, shoot: true })`,
  comb: `w.world.clearedAt[1] = 0.01; paint(465, 5430, 950); w.world.foes.length = 0; put(700, 5560, -320, -100); w.step(0.2, { x: -1 })`,
  lakepad: `w.world.clearedAt[2] = 0.01; paint(-370, 3540, 950); w.world.foes.length = 0; put(-130, 3680, -420, -100); w.step(0.2, { x: -1 })`,
  sprung: `w.world.clearedAt[0] = 0.01; paint(-320, 7410, 950); w.world.foes.length = 0; put(-240, 7410, -320, 0); w.step(0.85, { x: -1 })`,
  duel: `paint(700, 1350, 330); put(900, 1420, 0, -300); w.step(0.75, { y: -1, shoot: true })`,
  orchard: `paint(-1140, 1760, 480); put(-990, 1990, -180, -240); w.step(0.2, { y: -1 })`,
  meadow: `paint(-960, 1080, 520); put(-960, 1250, 100, -400); w.step(0.4, { y: -1 })`,
  reveal: `paint(200, 850, 460); put(80, 800, -60, -460); w.step(0.6, { y: -1 })`,
  asleep: `foesOff(); put(80, 790, 0, 0); w.step(0.3, {})`,
  drink: `foesOff(); put(0, 560, 0, 0); w.step(1.25, {})`,
  invitation: `foesOff(); Object.assign(w.world.top, {x:0, y:500, vx:-640, vy:0}); w.step(3.60, {hold:true})`,
  bare: `foesOff(); awake(0, 0); put(0, 500, 600, 0); w.step(0.62, {})`,
  first: `foesOff(); awake(0, 1); put(0, 500, 600, 0); w.step(2.2, { shoot: true })`,
  fight: `foesOff(); awake(1, 2); put(0, 500, 600, 0); w.step(2.6, { shoot: true })`,
  fan: `foesOff(); awake(2, 3); put(0, 500, 200, 0); warn('fan', 0.8)`,
  comet: `foesOff(); awake(1, 2); put(0, 520, 100, 0); warn('comet', 0.8)`,
  panting: `foesOff(); awake(1, 2); put(0, 500, 640, 0); w.world.boss.plan.landing = 0; w.world.boss.rest = 9; w.step(0.6, {})`,
  gasping: `foesOff(); awake(0, 0); put(0, 440, 640, 0); w.world.boss.plan.landing = 0; w.world.boss.plan.caught = true; w.world.boss.rest = 9; w.step(0.5, { shoot: true })`,
  winding: `foesOff(); awake(1, 2); put(0, 500, 640, 0); w.world.boss.rest = 9; w.step(0.75, {})`,
  loaded: `foesOff(); awake(1, 2); put(0, 500, 640, 0); w.world.boss.rest = 9; w.step(1.45, {})`,
  ram: `foesOff(); awake(1, 2); put(0, 500, 640, 0); w.world.boss.rest = 9; w.step(1.4, {}); w.step(0.01, { dash: true }); w.step(0.13, {})`,
  rammed: `foesOff(); awake(1, 2); put(0, 500, 640, 0); w.world.boss.rest = 9; w.step(1.4, {}); w.step(0.01, { dash: true }); w.step(0.44, {})`,
  loose: `foesOff(); awake(1, 2); put(0, 560, 300, 0); warn('comet', 1.7)`,
  motes: `foesOff(); awake(2, 3); put(0, 520, 200, 0); warn('motes', 0.62)`,
  turning: `foesOff(); awake(2, 3); put(0, 520, 500, 0); w.world.boss.turnIn = 0.95; w.step(0.5, {})`,
  open: `foesOff(); awake(2, 3); put(0, 500, 620, 0); breakTo(1); w.step(1.6, { shoot: true })`,
  warned: `paint(0, 480, 460); foesOff(); awake(1, 2); put(0, 500, 0, 0); breakTo(0); warn('blast', 1.05)`,
  blast: `paint(0, 480, 460); foesOff(); awake(1, 2); put(330, 420, 0, 0); breakTo(0); warn('blast', 1.42)`,
  hurt: `paint(0, 500, 420); foesOff(); awake(1, 2); put(0, 520, 0, 0); breakTo(0); w.world.top.blades[1] = false; warn('blast', 1.5)`,
  wound: `foesOff(); awake(0, 1); put(0, 480, 500, 0); w.world.boss.life = 1; breakTo(0); w.step(0.8, { shoot: true })`,
  jackpot: `foesOff(); awake(0, 1); put(120, 500, 300, 0); w.world.boss.life = 1; breakTo(0); Object.assign(w.world.score, { pot: 3000, drive: 22, times: 4 }); w.world.chain = 20; w.world.chainLeft = 2; w.world.boss.wounds = 0; w.world.shots.push({id: w.world.nextId++, kind: 'thrown', x: 20, y: 140, vx: 0, vy: -900, r: 13, life: 1, age: 0}); w.step(0.5, {})`,
  gathered: `foesOff(); awake(0, 1); put(120, 500, 300, 0); w.world.boss.life = 1; breakTo(0); w.world.shots.push({id: w.world.nextId++, kind: 'thrown', x: 20, y: 140, vx: 0, vy: -900, r: 13, life: 1, age: 0}); w.step(0.95, {})`,
  spilled: `foesOff(); awake(0, 1); put(0, 560, 0, 0); w.world.top.safe = 0; Object.assign(w.world.score, { pot: 3000, drive: 22, times: 4 }); w.world.chain = 20; w.world.chainLeft = 2; w.world.shots.push({id: w.world.nextId++, kind: 'pellet', x: 0, y: 470, vx: 0, vy: 400, r: 13, life: 1, age: 0}); w.step(0.42, {})`,
  collapse: `foesOff(); awake(2, 3); put(0, 520, 0, 0); w.world.boss.life = 1; w.world.shots.push({id: w.world.nextId++, kind: 'thrown', x: 0, y: 110, vx: 0, vy: -1250, r: 13, life: 1, age: 0}); w.step(0.24, {})`,
  freed: `foesOff(); awake(2, 3); put(0, 520, 0, 0); breakTo(1); free(); w.step(2.4, {})`,
  won: `foesOff(); put(0, 640, 0, 0); free(); w.step(9, {})`,
  // What the hollows do to the creature: straws from those that are still theirs, springs from those that are yours.
  straw: `put(-150, 6500, 0, -420); w.step(0.9, { y: -1 })`,
  fed: `foesOff(); put(0, 780, 0, 0); w.step(0.3, { y: -1 }); w.step(7.4, () => { w.world.top.safe = 1; return {}; })`,
  helped: `foesOff(); w.world.clearedAt.fill(1); put(60, 780, 0, 0); w.step(0.3, { y: -1 }); w.step(5.4, () => { w.world.top.safe = 1; return {}; })`,
  // The charms: all of them round one hollow, two that are offered, and what some of them do.
  charms: `foesOff(); w.world.clearedAt[1] = 0.01; paint(465, 5430, 950); put(465, 5560, 0, 0); all.forEach((charm, i) => w.world.gifts.push({ charm, which: i, age: 0, isReady: false, taken: -1, sunk: -1, x: 205 + (i % 5) * 130, y: 5290 + Math.floor(i / 5) * 150 })); w.step(1.2, {})`,
  offer: `offer(0, 'globe', 'cherries'); w.step(1.1, {})`,
  take: `offer(0, 'globe', 'cherries'); w.step(0.9, {}); w.step(0.62, { x: -1, y: -0.42 })`,
  carried: `carry('drum', 'house', 'star', 'cherries', 'yoyo'); foesOff(); awake(1, 2); put(0, 500, 500, 0); w.step(1.6, { shoot: true })`,
  silk: `carry('ribbon'); paint(465, 5430, 700); put(200, 5700, 0, 0); w.step(0.1, { x: 1 }); w.step(0.02, { x: 1, dash: true }); w.step(0.7, { x: 1, y: -0.5 }); w.step(0.02, { y: -1, dash: true }); w.step(0.3, { y: -1, x: -0.3 })`,
  saw: `carry('carousel'); paint(465, 5430, 700); put(465, 5600, 0, 0); w.world.top.held = 6; w.step(0.4, { hold: true, x: 1 })`,
  seventh: `carry('star', 'needle'); foesOff(); awake(1, 2); put(0, 500, 500, 0); Object.assign(w.world.score, { pot: 900, drive: 25, times: 4 }); w.world.chain = 12; w.world.chainLeft = 2; w.step(0.8, { shoot: true })`,
  frozen: `carry('globe'); paint(465, 5430, 700); put(465, 5700, 0, 0); for (const foe of w.world.foes) if (Math.hypot(foe.x - 465, foe.y - 5500) < 460) foe.frozen = 2; w.step(0.3, { y: -1 })`,
  hush: `carry('hourglass'); foesOff(); awake(2, 3); put(0, 520, 100, 0); warn('fan', 1.1); w.world.toys.breath = 0.7; w.step(0.1, { x: 1 })`,
  // What they do to the Still.
  threaded: `carry('needle'); foesOff(); awake(1, 2); put(0, 400, 0, 0); w.world.boss.rest = 9; w.step(0.02, { y: -1, dash: true }); w.step(0.12, { y: -1 })`,
  toppling: `carry('domino', 'pebbles'); foesOff(); awake(1, 2); put(0, 520, 0, 0); w.world.boss.rest = 9; w.step(0.55, { shoot: true, y: -0.2 })`,
  snagged: `carry('ribbon'); foesOff(); awake(2, 3); put(-260, 470, 0, 0); w.world.boss.rest = 9; w.step(0.02, { x: 1, dash: true }); w.step(0.4, { x: 1 }); warn('fan', 0.95); w.step(0.75, { x: 1 })`,
  boom: `carry('drum'); paint(465, 5430, 700); put(465, 5700, 0, 0); Object.assign(w.world.top, { ram: 0.03, dashing: 0.03, vx: 0, vy: -700 }); w.step(0.13, { y: -1 })`,
};
const options = process.argv.slice(2).filter((word) => word.startsWith('--'));
const names = process.argv.slice(2).filter((word) => !word.startsWith('--'));
const option = (name) => options.find((word) => word.startsWith(`--${name}=`))?.split('=')[1];
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(option('out') ?? join(root, 'captures/white'));
const [width, height] = (option('size') ?? '1280x720').split('x').map(Number);
mkdirSync(out, { recursive: true });

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({
  root,
  server: { port: 5500 + (process.pid % 900), host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failures = 0;
const land = option('land') ?? 'white';
if (option('do')) SCENES[(names[0] ??= 'mine')] = options.find((word) => word.startsWith('--do=')).slice(5);
for (const name of names.length ? names : Object.keys(SCENES)) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (error) => (failures++, console.error(`${name}: ${error.message}`)));
  page.on(
    'console',
    (line) => line.type() === 'error' && (failures++, console.error(`${name}: ${line.text()}`)),
  );
  const loadStart = Date.now();
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/white.html?qa=1&land=${land}`);
  await page.waitForFunction(() => window.__white);
  const loadMs = Date.now() - loadStart;
  await page.addStyleTag({
    content: `#ui * { transition: none !important } ${options.includes('--bare') ? '#ui { display: none }' : ''}`,
  });
  const started = Date.now();
  const stats = await page.evaluate(`(() => {
    const w = window.__white;
    w.world.phase = 'play';
    const put = (x, y, vx, vy) => { const before = w.world.boss.mood; Object.assign(w.world.top, { x, y, vx, vy }); w.step(1.2, (world) => { Object.assign(world.top, { x, y, vx: 0, vy: 0, safe: 0.1 }); world.boss.mood = before === 'asleep' ? 'asleep' : 'awake'; world.boss.rest = 9; world.boss.bored = 0; world.boss.turnIn = 7; return {}; }); Object.assign(w.world.top, { x, y, vx, vy, safe: 0 }); w.world.boss.rest = 0; };
    const paint = (x, y, r) => { const p = w.world.paint; for (let i = 0; i < p.amount.length; i++) { const dx = -1504 + (i % p.columns + .5) * p.cell - x, dy = -1024 + (Math.floor(i / p.columns) + .5) * p.cell - y; p.amount[i] = Math.max(p.amount[i], Math.min(1, Math.max(0, (1 - Math.hypot(dx, dy) / r) * 2.2))); } };
    const awake = (wounds, rings) => {
      Object.assign(w.world.boss, { mood: 'awake', wounds, full: 1 - wounds / 3, life: wounds ? 30 : rings ? 12 : 72, rest: 9 });
      w.world.paint.amount.fill(0); paint(0, 0, 300); paint(260, 520, 330);
      Object.assign(w.world.top, { x: 0, y: 720 });
      w.step(rings * 1.2 + 0.4, (world) => { Object.assign(world.top, { x: 0, y: 720, vx: 0, vy: 0, safe: 0.1 }); world.boss.rest = 9; world.boss.bored = 0; return {}; });
    };
    const warn = (act, seconds) => { Object.assign(w.world.boss, { mood: 'warning', act, since: 0, isLocked: false, bored: 0, isBare: act === 'blast', buds: act === 'motes' ? [2, 4, 6] : [] }); w.step(seconds, {}); };
    // Bursts the first wave of a hollow, so that the second comes.
    const second = (which) => { const m = [[-320, 7410], [465, 5430], [-370, 3540]][which]; const { x, y } = w.world.top; for (const f of w.world.foes) if (Math.hypot(f.home.x - m[0], f.home.y - m[1]) < 800) { w.world.shots.push({ id: 9000 - f.id, kind: 'bolt', x: f.x, y: f.y, vx: 0, vy: 1, r: 9, life: 1, age: 0 }); f.life = 0.5; } w.step(0.05, {}); Object.assign(w.world.top, { x, y, vx: 0, vy: 0 }); };
    const foesOff = () => { w.world.foes.length = 0; };
    const breakTo = (left) => w.world.boss.rings.forEach((ring, place) => ring.arcs.forEach((arc, i) => { if (place >= left || i % 3 === 0) Object.assign(arc, { life: 0, sinceHit: 0 }); }));
    const free = () => { Object.assign(w.world.boss, { mood: 'freed', since: 0 }); };
    const all = ['carousel', 'cherries', 'ribbon', 'house', 'drum', 'hourglass', 'pinwheel', 'star', 'pebbles', 'globe', 'needle', 'domino', 'ladle', 'brush', 'yoyo'];
    const carry = (...charms) => { w.world.charms = charms; };
    const offer = (which, ...charms) => { const m = [[-320, 7410], [465, 5430], [-370, 3540]][which]; foesOff(); w.world.clearedAt[which] = 0.01; paint(...m, 950); put(m[0], m[1] + 210, 0, 0); charms.forEach((charm, i) => w.world.gifts.push({ charm, which, age: 0, isReady: false, taken: -1, sunk: -1, x: m[0] + (i ? 210 : -210), y: m[1] + 120 })); };
    ${SCENES[name]};
    w.draw();
    const { calls, triangles } = w.view.renderer.info.render;
    return { calls, triangles };
  })()`);
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(
    `${name.padEnd(8)} ${((Date.now() - started) / 1000).toFixed(1)}s  load=${loadMs}ms  calls=${stats.calls}  tris=${stats.triangles}`,
  );
  await page.close();
}
await browser.close();
await server.close();
process.exit(failures ? 1 : 0);
