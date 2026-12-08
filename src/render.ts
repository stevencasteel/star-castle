import { ACTIONS, BINDINGS, CONFIG, PALETTE, TAU } from './config';
import type { Action } from './config';
import { angleDelta, wrappedDelta, WRAP_STEPS } from './math';
import { blobAt, sparkAt } from './threats';
import { reactorPhase, thrustAuthority } from './game';
import { WarpGrid } from './grid';
import type { Game, GameEvent, Ship } from './game';
import type { Input } from './input';
import { ringBounds, ringAngle, SECTOR_ANGLE } from './geometry';

interface Particle { x: number; y: number; vx: number; vy: number; age: number; lifetime: number; color: string; size: number; angle: number; spin: number; arcRadius?: number; points?: readonly (readonly [number, number])[]; }
interface Pulse { x: number; y: number; age: number; lifetime: number; start: number; end: number; color: string; wave: boolean; }
interface Shake { age: number; duration: number; strength: number; phase: number; }
interface KeyFeedback { level: number; actual: boolean; pressed?: boolean; }
interface Banner { title: string; subtitle: string; color: string; age: number; lifetime: number; }
interface FloatText { text: string; x: number; y: number; color: string; age: number; lifetime: number; }
interface Star { x: number; y: number; size: number; phase: number; speed: number; }

const FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const RING_COLORS = [PALETTE.shieldOuter, PALETTE.shieldMiddle, PALETTE.shieldInner];
const PHASE_NAMES = ['', 'REACTOR STRAINED', 'REACTOR CRITICAL'];
const BEST_KEY = 'star-castle-best-round';
const SPARK_POINTS: readonly (readonly [number, number])[] = [
  [9, 0], [6, -2], [5, -6], [1, -6], [-3, -7], [-5, -4],
  [-9, -1], [-6, 2], [-5, 6], [-1, 6], [3, 7], [5, 4],
];

function loadBest(): number {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
}
// Cosmetic randomness only; the simulation keeps its own seeded stream.
function mulberry(seed: number): () => number {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Renderer {
  private particles: Particle[] = [];
  private pulses: Pulse[] = [];
  private thrustAge = 0;
  private plume = 0;
  private emission = 0;
  private hintAge = 0;
  private hintOpacity = 1;
  private hintFading = false;
  private triedRotate = false;
  private triedThrust = false;
  private triedFire = false;
  private presentationTime = 0;
  private coreAccent = 0;
  private roundAccent = 0;
  private lifeGain = 0;
  private earnedLife = -1;
  private lifeLoss = 0;
  private lostLife = -1;
  private cannonRecoil = 0;
  private weapon = 0;
  private muteAccent = 0;
  private shipDestroyed = false;
  private shakes: Shake[] = [];
  private keys = new Map<Action, KeyFeedback>();
  private rebuildAccents = CONFIG.castle.ringRadii.map(() => 0);
  private banner: Banner | undefined;
  private floats: FloatText[] = [];
  private flash = 0;
  private flashColor: string = PALETTE.player;
  private flashStrength = 0;
  private bloomBoost = 0;
  private phaseAccent = 0;
  private dischargeAccents = CONFIG.castle.ringRadii.map(() => 0);
  private best = loadBest();
  private background: HTMLCanvasElement | undefined;
  private bloom: HTMLCanvasElement | undefined;
  private bloomContext: CanvasRenderingContext2D | null = null;
  private readonly twinkles: Star[] = [];
  private readonly grid = new WarpGrid();
  private trail: { x: number; y: number }[] = [];
  private kickX = 0;
  private kickY = 0;
  private zoom = 0;
  private coreSquash = 0;
  private shownHealth: number = CONFIG.castle.coreHealth;
  private chipDelay = 0;

  constructor(private readonly ctx: CanvasRenderingContext2D) {
    const random = mulberry(7);
    for (let i = 0; i < 36; i++) this.twinkles.push({ x: random() * CONFIG.arena.width, y: random() * CONFIG.arena.height, size: 0.8 + random() * 1.2, phase: random() * TAU, speed: 0.6 + random() * 1.8 });
  }

  private recordBest(round: number): void {
    if (round <= this.best) return;
    this.best = round;
    try { localStorage.setItem(BEST_KEY, String(round)); } catch { /* storage unavailable */ }
  }
  private showBanner(title: string, subtitle: string, color: string, lifetime: number = CONFIG.feedback.banner): void {
    this.banner = { title, subtitle, color, age: 0, lifetime };
  }
  private screenFlash(color: string, strength: number, bloom = 0): void {
    this.flashColor = color; this.flashStrength = strength; this.flash = CONFIG.feedback.flash;
    this.bloomBoost = Math.max(this.bloomBoost, bloom);
  }

  replayHint(): void {
    this.hintAge = 0; this.hintOpacity = 0; this.hintFading = false;
    this.triedRotate = false; this.triedThrust = false; this.triedFire = false;
    this.keys.clear();
  }

  muteChanged(): void { this.muteAccent = CONFIG.feedback.statusAccent; }
  keyPressed(action: Action): void {
    this.keys.set(action, { level: 1, actual: true, pressed: true });
    if (action === 'left' || action === 'right') this.triedRotate = true;
    if (action === 'thrust') this.triedThrust = true;
  }
  suspend(): void {
    this.keys.clear(); this.shakes.length = 0;
    this.plume = 0; this.thrustAge = 0; this.emission = 0; this.weapon = 0;
  }
  private shake(strength: number, duration: number): void {
    if (this.shakes.length >= CONFIG.feedback.shakeImpulses) this.shakes.shift();
    this.shakes.push({ age: 0, duration, strength, phase: Math.random() * TAU });
  }

  consume(events: readonly GameEvent[], game?: Game): void {
    const g = this.grid;
    for (const event of events) {
      // Every meaningful impact ripples the warp grid.
      if (event.type === 'shield-hit') g.impulse(event.x, event.y, 60, 70);
      else if (event.type === 'segment-break') g.impulse(event.x, event.y, 140, 110);
      else if (event.type === 'core-hit') g.impulse(event.x, event.y, event.counter ? 420 : 200, event.counter ? 260 : 150);
      else if (event.type === 'spark-kill') g.impulse(event.x, event.y, 120, 90);
      else if (event.type === 'spark-detach') g.impulse(event.x, event.y, 55, 65);
      else if (event.type === 'boost') g.impulse(event.x, event.y, 160, 110);
      else if (event.type === 'phase-charge') g.impulse(CONFIG.castle.x, CONFIG.castle.y, -220, 240);
      else if (event.type === 'phase-fire') g.impulse(event.x, event.y, 320, 210);
      else if (event.type === 'blob-pierce') g.impulse(event.x, event.y, 260, 150);
      else if (event.type === 'blob-hit') g.impulse(event.x, event.y, 130, 95);
      else if (event.type === 'blob-kill') g.impulse(event.x, event.y, 340, 210);
      else if (event.type === 'ricochet-hit') g.impulse(event.x, event.y, 45, 55);
      else if (event.type === 'cannon-fire') g.impulse(event.x, event.y, 260, 170);
      else if (event.type === 'death') g.impulse(event.x, event.y, 380, 220);
      else if (event.type === 'zap' || event.type === 'discharge') g.impulse(event.x, event.y, 110, 90);
      else if (event.type === 'castle-kill') g.impulse(CONFIG.castle.x, CONFIG.castle.y, 900, 520);
      else if (event.type === 'phase') g.impulse(CONFIG.castle.x, CONFIG.castle.y, -260, 300);

      if (event.type === 'reset') {
        this.particles.length = 0; this.pulses.length = 0;
        this.plume = 0; this.thrustAge = 0; this.emission = 0;
        this.coreAccent = 0; this.roundAccent = 0; this.lifeGain = 0; this.lifeLoss = 0;
        this.earnedLife = -1; this.lostLife = -1; this.cannonRecoil = 0;
        this.weapon = 0; this.shipDestroyed = false;
        this.shakes.length = 0; this.keys.clear(); this.muteAccent = 0;
        this.rebuildAccents.fill(0); this.dischargeAccents.fill(0);
        this.floats.length = 0; this.flash = 0; this.bloomBoost = 0; this.phaseAccent = 0;
        this.trail.length = 0; this.kickX = 0; this.kickY = 0; this.zoom = 0; this.coreSquash = 0;
        this.shownHealth = CONFIG.castle.coreHealth; this.chipDelay = 0;
        this.showBanner('ROUND 01', this.best > 1 ? `BEST ${String(this.best).padStart(2, '0')}` : 'BREAK A PATH TO THE CORE', PALETTE.text);
      } else if (event.type === 'fire') {
        this.weapon = CONFIG.feedback.weaponRecovery;
        this.kickX -= Math.cos(event.angle) * 1.2; this.kickY -= Math.sin(event.angle) * 1.2;
        this.pulse(event.x, event.y, CONFIG.feedback.muzzleDuration, CONFIG.feedback.muzzleStart, CONFIG.feedback.muzzleEnd, PALETTE.playerAccent);
        this.triedFire = true;
      } else if (event.type === 'boost') {
        this.pulse(event.x, event.y, 0.28, 6, 32, PALETTE.playerAccent);
        for (let i = 0; i < 10; i++) {
          const angle = event.angle + Math.PI + (Math.random() - 0.5) * 0.8;
          const speed = 90 + Math.random() * 110;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, lifetime: 0.22, color: PALETTE.playerAccent, size: 2.5, angle, spin: 0 });
        }
      } else if (event.type === 'phase-charge') {
        this.pulse(CONFIG.castle.x, CONFIG.castle.y, 0.45, 76, CONFIG.castle.coreRadius, PALETTE.phase, true);
      } else if (event.type === 'phase-fire') {
        this.pulse(event.x, event.y, 0.42, 10, 56, PALETTE.phase, true);
        this.pulse(CONFIG.castle.x, CONFIG.castle.y, 0.36, CONFIG.castle.coreRadius, 92, PALETTE.hostile, true);
        this.shake(2.0, 0.18);
        this.screenFlash(PALETTE.phase, 0.08, 0.5);
        for (let i = 0; i < 10; i++) {
          const angle = event.angle + (Math.random() - 0.5) * 1.2;
          const speed = 70 + Math.random() * 110;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, lifetime: 0.28, color: i % 2 === 0 ? PALETTE.phase : PALETTE.warning, size: 3, angle, spin: 0 });
        }
      } else if (event.type === 'phase-absorb') {
        this.grid.impulse(event.x, event.y, 90, 80);
        this.pulse(event.x, event.y, 0.16, 4, 16, PALETTE.phase);
      } else if (event.type === 'blob-pierce') {
        // Warped ripple right on the shield barrier as the energy blob crosses it.
        const color = RING_COLORS[event.ring] ?? PALETTE.shieldOuter;
        this.pulse(event.x, event.y, 0.38, 8, 44, PALETTE.phase, true);
        this.pulse(event.x, event.y, 0.28, 6, 28, color);
        const tangent = Math.atan2(event.y - CONFIG.castle.y, event.x - CONFIG.castle.x) + Math.PI / 2;
        for (let i = 0; i < 6; i++) {
          const side = i % 2 === 0 ? 1 : -1;
          const direction = tangent + (side < 0 ? Math.PI : 0) + (Math.random() - 0.5) * 0.5;
          const speed = 55 + Math.random() * 75;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed, age: 0, lifetime: 0.26, color: i < 3 ? PALETTE.phase : color, size: 2.8, angle: direction, spin: 0 });
        }
      } else if (event.type === 'zap') {
        this.plume = 0; this.thrustAge = 0; this.emission = 0;
        this.pulse(event.x, event.y, CONFIG.feedback.zapFlash, 8, 0, PALETTE.warning);
      } else if (event.type === 'core-hit') {
        this.coreAccent = CONFIG.feedback.coreHit;
        this.coreSquash = 1; this.chipDelay = 0.35;
        this.pulse(event.x, event.y, CONFIG.feedback.coreHit, 6, 0, PALETTE.player);
        this.floats.push({ text: `-${event.damage}`, x: event.x + (Math.random() - 0.5) * 16, y: event.y - 8, color: event.counter ? PALETTE.warning : PALETTE.player, age: 0, lifetime: 0.6 });
        for (let i = 0; i < 10; i++) {
          const angle = Math.atan2(event.y - CONFIG.castle.y, event.x - CONFIG.castle.x) + (Math.random() - 0.5) * 1.6;
          const speed = 80 + Math.random() * 140;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, lifetime: 0.3 + Math.random() * 0.2, color: Math.random() < 0.5 ? PALETTE.warning : PALETTE.hostile, size: 3, angle, spin: 0 });
        }
        this.screenFlash(PALETTE.player, 0.05, 0.3);
        if (event.counter) {
          this.floats.push({ text: `COUNTER ×${event.damage}`, x: CONFIG.castle.x, y: CONFIG.castle.y + CONFIG.castle.ringRadii[0] + 44, color: PALETTE.warning, age: 0, lifetime: CONFIG.feedback.counter });
          this.pulse(CONFIG.castle.x, CONFIG.castle.y, 0.4, CONFIG.castle.coreRadius, 70, PALETTE.warning, true);
          this.screenFlash(PALETTE.warning, 0.12, 0.8);
          this.shake(2, 0.15);
        }
      } else if (event.type === 'phase') {
        this.phaseAccent = CONFIG.feedback.phase;
        this.showBanner(PHASE_NAMES[event.phase] ?? '', event.phase === 2 ? 'SHIELDS AT FULL SPIN' : 'SHIELDS ACCELERATING', PALETTE.hostile, 1.3);
        this.pulse(CONFIG.castle.x, CONFIG.castle.y, 0.6, CONFIG.castle.coreRadius, 160, PALETTE.hostile, true);
        this.shake(2.5, 0.25);
      } else if (event.type === 'reverse') {
        this.pulse(CONFIG.castle.x, CONFIG.castle.y, 0.4, CONFIG.castle.ringRadii[2]!, CONFIG.castle.ringRadii[0]! + 20, PALETTE.hostile, true);
        this.shake(2, 0.2);
      } else if (event.type === 'segment-heal' && game) {
        const ring = game.rings[event.ring];
        if (ring) {
          const angle = ring.angle + (event.sector + 0.5) * SECTOR_ANGLE;
          const x = CONFIG.castle.x + Math.cos(angle) * ring.radius; const y = CONFIG.castle.y + Math.sin(angle) * ring.radius;
          this.pulse(x, y, 0.35, 14, 3, RING_COLORS[event.ring] ?? PALETTE.shieldOuter);
        }
      } else if (event.type === 'discharge') {
        this.dischargeAccents[event.ring] = CONFIG.feedback.discharge;
        this.pulse(event.x, event.y, 0.3, 4, 26, PALETTE.warning);
        this.shake(1.5, 0.12);
      } else if (event.type === 'game-over') {
        const record = event.round > this.best;
        this.recordBest(event.round);
        this.showBanner('GAME OVER', record ? `NEW BEST · ROUND ${String(event.round).padStart(2, '0')}` : `REACHED ROUND ${String(event.round).padStart(2, '0')} · BEST ${String(this.best).padStart(2, '0')}`, PALETTE.hostile, CONFIG.transitions.gameOver);
      } else if (event.type === 'blob-dissipate') {
        this.pulse(event.x, event.y, 0.28, CONFIG.phaseBlob.radius, CONFIG.phaseBlob.radius + 14, PALETTE.phase);
        for (let i = 0; i < 6; i++) {
          const angle = i * TAU / 6 + Math.random() * 0.4;
          const speed = 40 + Math.random() * 55;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, lifetime: 0.24, color: PALETTE.phase, size: 2.5, angle, spin: 0 });
        }
      } else if (event.type === 'blob-hit') {
        this.pulse(event.x, event.y, 0.14, 4, 18, PALETTE.warning);
        for (let i = 0; i < 4; i++) {
          const angle = Math.random() * TAU;
          const speed = 60 + Math.random() * 85;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, lifetime: 0.18, color: i % 2 === 0 ? PALETTE.phase : PALETTE.warning, size: 2.5, angle, spin: 0 });
        }
      } else if (event.type === 'blob-kill') {
        this.pulse(event.x, event.y, 0.36, CONFIG.phaseBlob.radius * 0.7, CONFIG.phaseBlob.radius + 36, PALETTE.phase, true);
        this.pulse(event.x, event.y, 0.24, 6, 28, PALETTE.warning);
        this.shake(1.8, 0.16);
        this.screenFlash(PALETTE.phase, 0.07, 0.45);
        for (let i = 0; i < 14; i++) {
          const angle = i * TAU / 14 + (Math.random() - 0.5) * 0.3;
          const speed = 65 + Math.random() * 145;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, lifetime: 0.28 + Math.random() * 0.16, color: i % 3 === 0 ? '#FFF2D2' : i % 2 === 0 ? PALETTE.phase : PALETTE.warning, size: 3.2, angle, spin: 0 });
        }
      } else if (event.type === 'ricochet-hit') {
        this.pulse(event.x, event.y, 0.11, 3, 12, PALETTE.warning);
        for (let i = 0; i < 2; i++) {
          const angle = Math.random() * TAU;
          const speed = 55 + Math.random() * 75;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, lifetime: 0.14, color: PALETTE.warning, size: 2, angle, spin: 0 });
        }
      } else if (event.type === 'cannon-lock' && game) {
        const a = game.threats.cannon.angle;
        const px = CONFIG.castle.x + Math.cos(a) * 26;
        const py = CONFIG.castle.y + Math.sin(a) * 26;
        this.pulse(px, py, 0.16, 4, 18, PALETTE.warning);
        for (const side of [-1, 1]) {
          const dir = a + side * (Math.PI / 2) + (Math.random() - 0.5) * 0.35;
          const speed = 70 + Math.random() * 60;
          this.particle({ x: px, y: py, vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed, age: 0, lifetime: 0.16, color: '#FFF2D2', size: 2.5, angle: dir, spin: 0 });
        }
      } else if (event.type === 'cannon-fire' || event.type === 'cannon-blocked') {
        this.cannonRecoil = CONFIG.feedback.cannonRelease;
        const blocked = event.type === 'cannon-blocked';
        this.pulse(event.x, event.y, blocked ? CONFIG.feedback.cannonBlocked : 0.22,
          blocked ? 10 : 6, blocked ? 0 : 34, blocked ? PALETTE.hostile : PALETTE.warning, !blocked);
        if (!blocked) {
          this.shake(1.8, 0.14);
          this.screenFlash(PALETTE.warning, 0.06, 0.45);
          this.kickX -= Math.cos(event.angle) * 2.4; this.kickY -= Math.sin(event.angle) * 2.4;
          for (let i = 0; i < 8; i++) {
            const spread = (Math.random() - 0.5) * 0.7;
            const dir = event.angle + spread;
            const speed = 130 + Math.random() * 190;
            this.particle({ x: event.x, y: event.y, vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed,
              age: 0, lifetime: 0.18 + Math.random() * 0.12, color: i < 3 ? '#FFF5D6' : PALETTE.hostile, size: 3.2, angle: dir, spin: 0 });
          }
        }
      } else if (event.type === 'orb-absorbed') {
        this.pulse(event.x, event.y, CONFIG.feedback.orbAbsorb, CONFIG.feedback.orbAbsorbRadius, 0, PALETTE.hostile);
      } else if (event.type === 'spark-kill') {
        for (let i = 0; i < CONFIG.feedback.sparkFragments; i++) {
          const angle = i * TAU / CONFIG.feedback.sparkFragments;
          this.particle({ x: event.x, y: event.y, vx: Math.cos(angle) * 65, vy: Math.sin(angle) * 65,
            age: 0, lifetime: CONFIG.feedback.sparkLifetime, color: PALETTE.warning, size: 3, angle, spin: 0 });
        }
      } else if (event.type === 'shield-hit' || event.type === 'segment-break') {
        const broken = event.type === 'segment-break';
        if (broken) this.shake(CONFIG.feedback.breakShake, CONFIG.feedback.breakShakeTime);
        const color = RING_COLORS[event.ring] ?? PALETTE.shieldOuter;
        this.pulse(event.x, event.y, CONFIG.feedback.hitFlash, 5, 0, event.siphoned ? PALETTE.phase : PALETTE.player);
        const count = broken ? CONFIG.feedback.breakFragments : CONFIG.feedback.hitFlecks;
        for (let i = 0; i < count; i++) {
          const incoming = Math.hypot(event.vx, event.vy) || 1;
          const direction = Math.atan2(event.ny - event.vy / incoming * 0.35, event.nx - event.vx / incoming * 0.35) + (Math.random() - 0.5) * 1.6;
          const speed = CONFIG.feedback.breakSpeedMin + Math.random() * (CONFIG.feedback.breakSpeedMax - CONFIG.feedback.breakSpeedMin);
          this.particle({ x: event.x, y: event.y,
            vx: Math.cos(direction) * speed + (broken ? event.tangentialX : 0),
            vy: Math.sin(direction) * speed + (broken ? event.tangentialY : 0),
            age: 0, lifetime: broken ? CONFIG.feedback.breakLifetime : CONFIG.feedback.hitLifetime,
            color, size: broken ? 3 + Math.random() * 3 : 2, angle: direction, spin: (Math.random() - 0.5) * 10 });
        }
        // Stationary shield spam visibly siphons phase energy inward to the core.
        if (event.siphoned) {
          const toCore = Math.atan2(CONFIG.castle.y - event.y, CONFIG.castle.x - event.x);
          const dist = Math.hypot(CONFIG.castle.x - event.x, CONFIG.castle.y - event.y);
          const speed = Math.max(180, dist * 3.2);
          for (let i = 0; i < 2; i++) {
            const spread = toCore + (Math.random() - 0.5) * 0.25;
            this.particle({ x: event.x, y: event.y, vx: Math.cos(spread) * speed, vy: Math.sin(spread) * speed,
              age: 0, lifetime: Math.min(0.32, dist / speed), color: PALETTE.phase, size: 3.5, angle: spread, spin: 0 });
          }
        }
      } else if (event.type === 'death') {
        this.particles.splice(0, Math.max(0, this.particles.length + CONFIG.feedback.deathFragments - CONFIG.limits.particles));
        this.shipDestroyed = true; this.weapon = 0; this.trail.length = 0;
        this.shake(CONFIG.feedback.deathShake, CONFIG.feedback.deathShakeTime);
        this.screenFlash(PALETTE.hostile, 0.12, 0.6);
        this.pulse(event.x, event.y, 0.4, 6, 46, PALETTE.player);
        this.lostLife = event.lifeIndex; this.lifeLoss = CONFIG.feedback.lifeLoss;
        this.plume = 0; this.cannonRecoil = 0;
        const hull = [[16, 0], [-8, -8], [-8, 8], [16, 0]] as const;
        for (let edge = 0; edge < 3; edge++) {
          const a = hull[edge]!; const b = hull[edge + 1]!;
          const count = edge === 1 ? 4 : 5;
          for (let part = 0; part < count; part++) {
            const x1 = a[0] + (b[0] - a[0]) * part / count;
            const y1 = a[1] + (b[1] - a[1]) * part / count;
            const x2 = a[0] + (b[0] - a[0]) * (part + 1) / count;
            const y2 = a[1] + (b[1] - a[1]) * (part + 1) / count;
            const x = (x1 + x2) / 2; const y = (y1 + y2) / 2;
            const direction = event.angle + Math.atan2(y, x); const speed = 35 + Math.random() * 70;
            this.particle({ x: event.x + Math.cos(event.angle) * x - Math.sin(event.angle) * y,
              y: event.y + Math.sin(event.angle) * x + Math.cos(event.angle) * y,
              vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed,
              age: 0, lifetime: CONFIG.feedback.deathLifetime, color: PALETTE.player, size: 1,
              angle: event.angle, spin: (Math.random() - 0.5) * 8, points: [[x1 - x, y1 - y], [x2 - x, y2 - y]] });
          }
        }
      } else if (event.type === 'castle-kill') {
        this.rebuildAccents.fill(0);
        this.particles.splice(0, Math.max(0, this.particles.length + event.arcs.length * 3 + 12 - CONFIG.limits.particles));
        this.weapon = 0;
        this.shake(CONFIG.feedback.castleShake, CONFIG.feedback.castleShakeTime);
        this.plume = 0; this.cannonRecoil = 0;
        this.pulse(CONFIG.castle.x, CONFIG.castle.y, CONFIG.feedback.waveLifetime, CONFIG.castle.coreRadius, CONFIG.feedback.waveRadius, PALETTE.warning, true);
        this.pulse(CONFIG.castle.x, CONFIG.castle.y, CONFIG.feedback.waveLifetime * 1.6, CONFIG.castle.coreRadius, CONFIG.feedback.waveRadius * 1.9, PALETTE.hostile, true);
        this.screenFlash(PALETTE.warning, 0.22, 1.2);
        this.zoom = 1;
        for (let i = 0; i < 40; i++) {
          const angle = Math.random() * TAU; const speed = 60 + Math.random() * 260;
          this.particle({ x: CONFIG.castle.x, y: CONFIG.castle.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: -Math.random() * 0.1, lifetime: 0.5 + Math.random() * 0.6, color: Math.random() < 0.6 ? PALETTE.warning : PALETTE.player, size: 2 + Math.random() * 4, angle, spin: 0 });
        }
        // Do not overwrite the Game Over banner on a posthumous core kill.
        if (!game || game.lives > 0) this.showBanner('CASTLE DESTROYED', 'NEXT FORTRESS INBOUND', PALETTE.warning, CONFIG.transitions.castle);
        event.arcs.forEach((arc, index) => {
          const color = RING_COLORS[arc.ring] ?? PALETTE.shieldOuter;
          for (let i = 0; i < 3; i++) {
            const angle = arc.angle + (i - 1) * SECTOR_ANGLE / 3;
            const x = Math.cos(angle) * arc.radius; const y = Math.sin(angle) * arc.radius;
            const delay = event.arcs.length > 0 ? index / event.arcs.length * CONFIG.feedback.castleStagger : 0;
            this.particle({ x: CONFIG.castle.x + x, y: CONFIG.castle.y + y,
              vx: Math.cos(angle) * 95 - y * arc.speed, vy: Math.sin(angle) * 95 + x * arc.speed,
              age: -delay, lifetime: CONFIG.feedback.castleLifetime - delay, color, size: arc.radius * SECTOR_ANGLE / 7, angle: angle + Math.PI / 2, spin: arc.speed * 3, arcRadius: arc.radius });
          }
        });
        for (let i = 0; i < 12; i++) {
          const angle = i * TAU / 12;
          this.particle({ x: CONFIG.castle.x, y: CONFIG.castle.y, vx: Math.cos(angle) * 120, vy: Math.sin(angle) * 120,
            age: 0, lifetime: 0.4, color: PALETTE.hostile, size: 5, angle, spin: 4, points: [[-4, -3], [4, -3], [6, 2]] });
        }
      } else if (event.type === 'life-gain') {
        this.earnedLife = event.index; this.lifeGain = CONFIG.feedback.lifeGain;
      } else if (event.type === 'round-start') {
        this.coreAccent = 0; this.phaseAccent = 0; this.shownHealth = CONFIG.castle.coreHealth;
        this.roundAccent = CONFIG.feedback.roundAccent;
        this.recordBest(event.round);
        const subtitle = event.round === CONFIG.gravity.fromRound
          ? 'GRAVITY WELL & LEAD CANNON ONLINE'
          : event.round === CONFIG.castle.healFromRound
            ? 'SHIELD REGENERATION & 4 SPARKS'
            : event.round % CONFIG.lives.clearInterval === 0
              ? 'CLEAR THIS ONE FOR AN EXTRA LIFE'
              : 'FORTRESS ONLINE';
        this.showBanner(`ROUND ${String(event.round).padStart(2, '0')}`, subtitle, PALETTE.text);
      } else if (event.type === 'rebuilt') {
        this.rebuildAccents[event.ring] = CONFIG.feedback.rebuildAccent;
      } else if (event.type === 'spawn') {
        this.weapon = 0; this.shipDestroyed = false;
        this.plume = 0; this.thrustAge = 0; this.emission = 0;
      }
    }
  }

  private particle(particle: Particle): void {
    if (this.particles.length < CONFIG.limits.particles) this.particles.push(particle);
  }
  private pulse(x: number, y: number, lifetime: number, start: number, end: number, color: string, wave = false): void {
    if (this.pulses.length < CONFIG.limits.playerShots * 2) this.pulses.push({ x, y, lifetime, start, end, color, wave, age: 0 });
  }

  update(dt: number, game: Game, input: Input, reducedMotion: boolean): void {
    this.presentationTime += dt;
    this.coreAccent = Math.max(0, this.coreAccent - dt);
    this.muteAccent = Math.max(0, this.muteAccent - dt);
    this.weapon = Math.max(0, this.weapon - dt);
    for (let i = 0; i < this.rebuildAccents.length; i++) this.rebuildAccents[i] = Math.max(0, (this.rebuildAccents[i] ?? 0) - dt);
    if (reducedMotion) this.shakes.length = 0;
    else for (let i = this.shakes.length - 1; i >= 0; i--) {
      const shake = this.shakes[i];
      if (!shake) continue;
      shake.age += dt;
      if (shake.age >= shake.duration) { this.shakes[i] = this.shakes[this.shakes.length - 1]!; this.shakes.pop(); }
    }
    this.roundAccent = Math.max(0, this.roundAccent - dt);
    this.lifeGain = Math.max(0, this.lifeGain - dt);
    this.lifeLoss = Math.max(0, this.lifeLoss - dt);
    this.cannonRecoil = Math.max(0, this.cannonRecoil - dt);
    this.flash = Math.max(0, this.flash - dt);
    const phase = game.threats.phase;
    const baseWell = game.round >= CONFIG.gravity.fromRound ? 1.15 : 0.6;
    const chargeWell = game.castleAlive && phase.mode !== 'idle' ? 0.9 * (phase.elapsed / CONFIG.phaseBlob.warning) : 0;
    this.grid.setWell(game.castleAlive ? baseWell + reactorPhase(game.coreHealth) * 0.45 + chargeWell : 0.2);
    // Space continuously warps around the charging core and each traveling phase blob.
    if (game.castleAlive) {
      if (phase.mode !== 'idle' && !reducedMotion) {
        const p = phase.elapsed / CONFIG.phaseBlob.warning;
        this.grid.impulse(CONFIG.castle.x, CONFIG.castle.y, -48 * p, 190);
      }
      for (const blob of game.threats.blobs) {
        const wobble = reducedMotion ? -28 : -68 - 26 * Math.sin(this.presentationTime * 15 + blob.id);
        this.grid.impulse(blob.x, blob.y, wobble, 115);
      }
    }
    this.grid.update(reducedMotion ? dt * 0.5 : dt, this.presentationTime);
    const kickDecay = Math.exp(-dt * 18); this.kickX *= kickDecay; this.kickY *= kickDecay;
    this.zoom = Math.max(0, this.zoom - dt / 0.6);
    this.coreSquash = Math.max(0, this.coreSquash - dt / 0.22);
    this.chipDelay = Math.max(0, this.chipDelay - dt);
    if (this.chipDelay === 0) this.shownHealth = Math.max(game.coreHealth, this.shownHealth - dt * 6);
    if (game.coreHealth > this.shownHealth) this.shownHealth = game.coreHealth;
    // Ship ribbon trail sampled in presentation time; broken on wrap jumps.
    if (game.playable && !this.shipDestroyed) {
      const last = this.trail[this.trail.length - 1];
      if (last && Math.hypot(game.ship.x - last.x, game.ship.y - last.y) > 120) this.trail.length = 0;
      this.trail.push({ x: game.ship.x, y: game.ship.y });
      if (this.trail.length > CONFIG.feedback.trail) this.trail.shift();
      const speed = Math.hypot(game.ship.vx, game.ship.vy);
      if (speed > 120 && !reducedMotion) this.grid.impulse(game.ship.x, game.ship.y, speed * 0.02, 50);
    } else if (this.trail.length > 0) this.trail.shift();
    this.bloomBoost = Math.max(0, this.bloomBoost - dt * 2.5);
    this.phaseAccent = Math.max(0, this.phaseAccent - dt);
    for (let i = 0; i < this.dischargeAccents.length; i++) this.dischargeAccents[i] = Math.max(0, (this.dischargeAccents[i] ?? 0) - dt);
    if (this.banner) { this.banner.age += dt; if (this.banner.age >= this.banner.lifetime) this.banner = undefined; }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const float = this.floats[i]!; float.age += dt; float.y -= dt * 22;
      if (float.age >= float.lifetime) { this.floats[i] = this.floats[this.floats.length - 1]!; this.floats.pop(); }
    }
    this.hintAge += dt;
    this.triedRotate ||= input.isHeld('left') || input.isHeld('right');
    this.triedThrust ||= input.isHeld('thrust');
    if ((this.hintAge >= CONFIG.feedback.hintMinimum && this.triedRotate && this.triedThrust && this.triedFire)
      || this.hintAge >= CONFIG.feedback.hintMaximum) this.hintFading = true;
    this.hintOpacity = this.hintFading
      ? Math.max(0, this.hintOpacity - dt / CONFIG.feedback.hintFade)
      : Math.min(1, this.hintOpacity + dt / CONFIG.feedback.hintReveal);
    for (const action of ACTIONS) {
      const key = this.keys.get(action) ?? { level: 0, actual: false };
      key.actual ||= input.isHeld(action);
      const demo = !key.actual && this.demoActive(action, reducedMotion);
      key.level = key.pressed || input.isHeld(action) || demo ? 1 : Math.max(0, key.level - dt / CONFIG.feedback.keyRelease);
      key.pressed = false;
      this.keys.set(action, key);
    }

    if (game.playable && game.ship.thrusting) {
      this.thrustAge += dt;
      const { thrustAttack, thrustSettle, plumePeak, plumeRest } = CONFIG.feedback;
      this.plume = this.thrustAge < thrustAttack
        ? plumePeak * this.thrustAge / thrustAttack
        : plumeRest + (plumePeak - plumeRest) * Math.pow(1 - Math.min(1, (this.thrustAge - thrustAttack) / thrustSettle), 3);
      this.emission += dt * CONFIG.feedback.particleRate * (reducedMotion ? 0.3 : 1);
      while (this.emission >= 1) {
        this.emission--;
        if (this.particles.length >= CONFIG.limits.particles) continue;
        if (game.ship.stun > 0 && Math.random() < 0.5) continue;
        const direction = game.ship.angle + Math.PI + (Math.random() - 0.5) * 0.5;
        this.particles.push({
          x: game.ship.x - Math.cos(game.ship.angle) * 9,
          y: game.ship.y - Math.sin(game.ship.angle) * 9,
          vx: game.ship.vx + Math.cos(direction) * 65, vy: game.ship.vy + Math.sin(direction) * 65,
          age: 0, lifetime: CONFIG.feedback.particleLifetime, color: PALETTE.playerAccent, size: 1.5, angle: direction, spin: 0,
        });
      }
    } else {
      this.thrustAge = 0; this.emission = 0;
      this.plume = Math.max(0, this.plume - CONFIG.feedback.plumePeak * dt / CONFIG.feedback.thrustRelease);
    }
    if (game.playable && game.ship.braking && !reducedMotion && Math.random() < dt * 30 && this.particles.length < CONFIG.limits.particles) {
      const ship = game.ship; const side = Math.random() < 0.5 ? -1 : 1;
      const c = Math.cos(ship.angle); const sn = Math.sin(ship.angle);
      const direction = ship.angle + side * 0.5 + (Math.random() - 0.5) * 0.3;
      this.particles.push({ x: ship.x + c * 2 - sn * side * 7, y: ship.y + sn * 2 + c * side * 7,
        vx: ship.vx + Math.cos(direction) * 90, vy: ship.vy + Math.sin(direction) * 90,
        age: 0, lifetime: 0.14, color: PALETTE.text, size: 1.5, angle: direction, spin: 0 });
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      const travel = Math.max(0, dt + Math.min(0, p.age)); p.age += dt;
      if (p.age >= 0) { p.x += p.vx * travel * (reducedMotion ? CONFIG.feedback.reducedParticleTravel : 1); p.y += p.vy * travel * (reducedMotion ? CONFIG.feedback.reducedParticleTravel : 1); p.angle += reducedMotion ? 0 : p.spin * travel; }
      if (p.age >= p.lifetime) { this.particles[i] = this.particles[this.particles.length - 1]!; this.particles.pop(); }
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pulse = this.pulses[i];
      if (!pulse) continue;
      pulse.age += dt;
      if (pulse.age >= pulse.lifetime) { this.pulses[i] = this.pulses[this.pulses.length - 1]!; this.pulses.pop(); }
    }
  }

  draw(game: Game, input: Input, alpha: number, muted: boolean, reducedMotion: boolean): void {
    const c = this.ctx;
    c.globalAlpha = 1;
    c.fillStyle = PALETTE.background;
    c.fillRect(0, 0, CONFIG.arena.width, CONFIG.arena.compositionHeight);
    c.save();
    c.beginPath(); c.rect(0, CONFIG.arena.hud, CONFIG.arena.width, CONFIG.arena.height); c.clip();
    c.translate(0, CONFIG.arena.hud);
    this.space(game, reducedMotion);
    if (!reducedMotion) {
      let sx = 0; let sy = 0;
      for (const shake of this.shakes) {
        const strength = shake.strength * Math.pow(1 - shake.age / shake.duration, 3);
        sx += Math.cos(shake.phase + shake.age * 85) * strength;
        sy += Math.sin(shake.phase + shake.age * 97) * strength;
      }
      const scale = Math.min(1, CONFIG.feedback.shakeCap / (Math.hypot(sx, sy) || 1));
      c.translate(sx * scale + this.kickX, sy * scale + this.kickY);
      if (this.zoom > 0) {
        const z = 1 + 0.045 * Math.sin(Math.PI * (1 - this.zoom)) * this.zoom;
        c.translate(CONFIG.castle.x, CONFIG.castle.y); c.scale(z, z); c.translate(-CONFIG.castle.x, -CONFIG.castle.y);
      }
    }
    this.grid.draw(c, '#4A62A8', game.castleAlive && reactorPhase(game.coreHealth) === 2 ? 0.2 : 0.13);
    this.drawGravityField(game, reducedMotion);
    this.castle(game, alpha);
    this.effects(reducedMotion);
    this.threats(game, alpha, reducedMotion);
    this.drawPhaseBlobs(game, alpha, reducedMotion);
    this.drawShots(game, alpha);
    this.shipTrail();
    const ship = game.ship;
    const shipAlpha = game.playable ? alpha : 1;
    const x = ship.previous.x + wrappedDelta(ship.previous.x, ship.x, CONFIG.arena.width) * shipAlpha;
    const y = ship.previous.y + wrappedDelta(ship.previous.y, ship.y, CONFIG.arena.height) * shipAlpha;
    // Local heading reads the latest authoritative tick to avoid extra steering latency.
    // Nine clipped copies keep position interpolation, protection, and lock brackets continuous at edges.
    if (!this.shipDestroyed) for (const sx of WRAP_STEPS) {
      for (const sy of WRAP_STEPS) {
        const wx = x + sx * CONFIG.arena.width; const wy = y + sy * CONFIG.arena.height;
        if (wx < -44 || wx > CONFIG.arena.width + 44 || wy < -44 || wy > CONFIG.arena.height + 44) continue;
        this.drawShip(wx, wy, ship, game.playable, game.threats.phase.charge, reducedMotion);
        this.drawLockScanner(wx, wy, game, reducedMotion);
      }
    }
    this.rebuildWarnings(game);
    this.cannonTelegraph(game, reducedMotion);
    this.drawPhaseTelegraph(game, alpha, reducedMotion);
    this.floatTexts();
    c.restore();
    this.bloomPass();
    this.danger(game, reducedMotion);
    if (this.flash > 0) {
      c.save(); c.globalCompositeOperation = 'lighter';
      c.globalAlpha = this.flashStrength * Math.pow(this.flash / CONFIG.feedback.flash, 2) * (reducedMotion ? 0.4 : 1);
      c.fillStyle = this.flashColor; c.fillRect(0, CONFIG.arena.hud, CONFIG.arena.width, CONFIG.arena.height); c.restore();
    }
    this.frame();
    this.bannerText(reducedMotion);
    this.hud(game, input, muted, reducedMotion);
  }

  private drawShots(game: Game, alpha: number): void {
    const c = this.ctx;
    c.lineCap = 'round';
    for (const shot of game.shots) {
      const x = shot.previousX + (shot.x - shot.previousX) * alpha;
      const y = shot.previousY + (shot.y - shot.previousY) * alpha;
      if (shot.ricochet) {
        const lifeFade = Math.max(0.2, Math.min(1, shot.life / CONFIG.ricochet.lifetime));
        const trail = CONFIG.bullet.trail * 1.15 * lifeFade;
        const tx = x - Math.cos(shot.angle) * trail;
        const ty = y - Math.sin(shot.angle) * trail;
        c.strokeStyle = PALETTE.warning; c.globalAlpha = 0.4 * lifeFade; c.lineWidth = 3.2;
        c.beginPath(); c.moveTo(x, y); c.lineTo(tx, ty); c.stroke();
        c.strokeStyle = '#FFF4D6'; c.globalAlpha = 0.95 * lifeFade; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(x, y); c.lineTo((x + tx) * 0.5, (y + ty) * 0.5); c.stroke();
        c.globalAlpha = lifeFade; c.fillStyle = '#FFF7E0';
        c.beginPath(); c.arc(x, y, CONFIG.bullet.radius * 0.85, 0, TAU); c.fill();
        continue;
      }
      const slow = Math.hypot(shot.vx, shot.vy) < CONFIG.bullet.speed * 0.75;
      const trail = CONFIG.bullet.trail * (slow ? 0.8 : 1.8);
      const tx = x - Math.cos(shot.angle) * trail;
      const ty = y - Math.sin(shot.angle) * trail;
      const accent = slow ? PALETTE.warning : PALETTE.playerAccent;
      c.strokeStyle = accent; c.globalAlpha = 0.35; c.lineWidth = 4;
      c.beginPath(); c.moveTo(x, y); c.lineTo(tx, ty); c.stroke();
      c.globalAlpha = 0.9; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x, y); c.lineTo((x + tx) * 0.5, (y + ty) * 0.5); c.stroke();
      c.globalAlpha = 1; c.fillStyle = PALETTE.playerShot;
      c.beginPath(); c.arc(x, y, CONFIG.bullet.radius, 0, TAU); c.fill();
    }
    c.lineCap = 'butt';
  }

  private drawGravityField(game: Game, reducedMotion: boolean): void {
    if (!game.castleAlive || game.round < CONFIG.gravity.fromRound) return;
    const c = this.ctx;
    const phase = reactorPhase(game.coreHealth);
    const span = CONFIG.gravity.outerRadius - CONFIG.gravity.innerRadius;
    c.save(); c.translate(CONFIG.castle.x, CONFIG.castle.y);
    c.strokeStyle = PALETTE.shieldOuter; c.lineWidth = 1; c.setLineDash([4, 14]);
    for (let i = 0; i < 3; i++) {
      const flow = reducedMotion ? i / 3 : ((i / 3 + this.presentationTime * (0.14 + phase * 0.05)) % 1);
      const radius = CONFIG.gravity.outerRadius - flow * span;
      const edgeFade = Math.sin(flow * Math.PI);
      c.globalAlpha = (0.06 + phase * 0.025) * edgeFade;
      c.beginPath(); c.arc(0, 0, radius, 0, TAU); c.stroke();
    }
    c.setLineDash([]); c.restore();
  }

  /** Draw a closed warbly contour using harmonic perturbations around a circle. */
  private traceWarble(radius: number, seed: number, time: number, amp: number): void {
    const c = this.ctx;
    const steps = 20;
    c.beginPath();
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * TAU;
      const r = radius + amp * (Math.sin(theta * 3 + time * 8 + seed) * 0.65 + Math.cos(theta * 5 - time * 11 + seed * 1.7) * 0.35);
      const px = Math.cos(theta) * r; const py = Math.sin(theta) * r;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
  }

  /** Unmistakable telegraph: wavy phase beam piercing all 3 barriers + growing core blob. */
  private drawPhaseTelegraph(game: Game, alpha: number, reducedMotion: boolean): void {
    const phase = game.threats.phase;
    if (!game.castleAlive || phase.mode === 'idle') return;
    const c = this.ctx;
    const progress = Math.min(1, phase.elapsed / CONFIG.phaseBlob.warning);
    const locked = phase.mode === 'locked';
    const angle = locked ? phase.angle : phase.previousAngle + angleDelta(phase.previousAngle, phase.angle) * alpha;
    const t = reducedMotion ? 0 : this.presentationTime;
    const muzzle = CONFIG.castle.barrelLength;

    c.save(); c.translate(CONFIG.castle.x, CONFIG.castle.y);
    // Warbly violet distortion barrier wrapping the core while charging the phase blob.
    this.traceWarble(CONFIG.castle.coreRadius + 6, 4.2, t, reducedMotion ? 0.8 : 2.2);
    c.fillStyle = 'rgba(217, 107, 255, 0.14)'; c.globalAlpha = 0.7 + progress * 0.3; c.fill();
    this.stroke(locked ? PALETTE.warning : PALETTE.phase, locked ? CONFIG.feedback.emphasisStroke : CONFIG.feedback.silhouetteStroke);
    c.rotate(angle);
    // Wavy barrier-piercing sightline straight through the shields to the arena edge.
    const beamLen = 560;
    const waveAmp = reducedMotion ? 0 : (locked ? 3.5 : 5.5) * (0.6 + 0.4 * progress);
    const grad = c.createLinearGradient(muzzle, 0, beamLen, 0);
    grad.addColorStop(0, `rgba(217, 107, 255, ${locked ? 0.92 : 0.35 + progress * 0.45})`);
    grad.addColorStop(0.55, `rgba(255, 120, 79, ${locked ? 0.55 : 0.2 + progress * 0.25})`);
    grad.addColorStop(1, 'rgba(217, 107, 255, 0)');
    c.strokeStyle = grad;
    c.lineWidth = locked ? 2.5 + (reducedMotion ? 0 : Math.sin(t * 32) * 0.8) : 1.5;
    if (!locked) c.setLineDash([8, 6]);
    c.beginPath();
    for (let x = muzzle; x <= beamLen; x += 14) {
      const y = waveAmp * Math.sin(x * 0.055 - t * 18);
      if (x === muzzle) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke(); c.setLineDash([]);

    // Highlight every shield ring the phase beam will punch through.
    for (const ring of game.rings) {
      if (!ring.segments.some((s) => s.hp > 0)) continue;
      const pulseR = 6 + progress * 5 + (reducedMotion ? 0 : Math.sin(t * 22 + ring.radius) * 1.5);
      c.globalAlpha = locked ? 0.95 : 0.45 + progress * 0.4;
      c.beginPath(); c.arc(ring.radius, 0, pulseR, 0, TAU);
      this.stroke(PALETTE.phase, locked ? CONFIG.feedback.silhouetteStroke : CONFIG.feedback.secondaryStroke, false);
    }

    // Contracting phase arcs pulling energy into the launch point.
    const gather = 26 * (1 - progress) + CONFIG.phaseBlob.radius;
    c.globalAlpha = 0.4 + progress * 0.55;
    for (let i = 0; i < 3; i++) {
      const a = (reducedMotion ? 0 : t * 4.5) + i * TAU / 3;
      c.beginPath(); c.arc(muzzle, 0, gather, a, a + 0.85);
      this.stroke(locked ? PALETTE.warning : PALETTE.phase, CONFIG.feedback.silhouetteStroke, false);
    }

    // Growing warbly energy blob forming at the muzzle before launch.
    c.save(); c.translate(muzzle, 0);
    const blobR = 4 + progress * (CONFIG.phaseBlob.radius - 4);
    this.traceWarble(blobR, 1.3, t, reducedMotion ? 0.6 : 1.8 * progress);
    c.fillStyle = locked ? 'rgba(255, 197, 106, 0.7)' : 'rgba(217, 107, 255, 0.55)';
    c.globalAlpha = 0.85; c.fill();
    this.stroke(locked ? PALETTE.warning : PALETTE.phase, locked ? CONFIG.feedback.emphasisStroke : CONFIG.feedback.silhouetteStroke);
    c.restore();
    c.restore();
  }

  /** Render space-warping, barrier-piercing homing energy blobs. */
  private drawPhaseBlobs(game: Game, alpha: number, reducedMotion: boolean): void {
    if (!game.castleAlive || game.threats.blobs.length === 0) return;
    const c = this.ctx;
    const R = CONFIG.phaseBlob.radius;
    const t = reducedMotion ? 0 : this.presentationTime;
    for (const blob of game.threats.blobs) {
      const pose = blobAt(blob, alpha);
      const remaining = Math.max(0, CONFIG.phaseBlob.lifetime - blob.age);
      const fade = remaining < 0.8 ? Math.max(0.2, remaining / 0.8) : 1;
      const hpRatio = Math.max(0, Math.min(1, blob.hp / CONFIG.phaseBlob.hp));
      const damage = 1 - hpRatio;
      const speedRatio = Math.min(1.2, Math.hypot(blob.vx, blob.vy) / CONFIG.phaseBlob.speed);
      const scale = (remaining < 0.8 ? 0.65 + 0.35 * fade : 1) * (0.86 + 0.14 * hpRatio);
      c.save(); c.translate(pose.x, pose.y); c.scale(scale, scale);

      // Trailing space-warp wake rings scale with current velocity so knockback and drag are visible.
      const speed = Math.hypot(blob.vx, blob.vy);
      if (speed > 20) {
        const backX = -blob.vx / speed; const backY = -blob.vy / speed;
        for (let i = 1; i <= 2; i++) {
          const lag = i * (5 + 8 * speedRatio);
          c.globalAlpha = (0.28 / i) * fade * Math.min(1, speedRatio + 0.2);
          c.beginPath(); c.arc(backX * lag, backY * lag, R + 3 + i * 3, 0, TAU);
          this.stroke(PALETTE.phase, 1.5, false);
        }
      }

      // Outer distortion halo.
      c.globalAlpha = (0.22 + damage * 0.1) * fade;
      const halo = c.createRadialGradient(0, 0, R * 0.4, 0, 0, R + 14);
      halo.addColorStop(0, 'rgba(217, 107, 255, 0.75)');
      halo.addColorStop(0.55, 'rgba(255, 120, 79, 0.3)');
      halo.addColorStop(1, 'rgba(217, 107, 255, 0)');
      c.fillStyle = halo; c.beginPath(); c.arc(0, 0, R + 14, 0, TAU); c.fill();

      // Main warbly energy membrane (destabilizes more as shots chip it down).
      c.globalAlpha = fade;
      this.traceWarble(R, blob.id * 2.1, t * (1 + damage * 0.45), reducedMotion ? 1.0 : 2.6 + damage * 1.4);
      const fill = c.createRadialGradient(0, 0, 1, 0, 0, R + 2);
      fill.addColorStop(0, '#FFF2D2');
      fill.addColorStop(0.42, PALETTE.hostile);
      fill.addColorStop(0.85, PALETTE.phase);
      fill.addColorStop(1, 'rgba(217, 107, 255, 0.3)');
      c.fillStyle = fill; c.fill();
      this.stroke(damage > 0.5 ? PALETTE.warning : PALETTE.phase, CONFIG.feedback.silhouetteStroke);

      // Counter-phase inner wobble ring + forward-leaning bright nucleus showing hunt bearing.
      this.traceWarble(R * 0.56, blob.id * 3.7 + 4, -t * 1.2, reducedMotion ? 0.5 : 1.5);
      this.stroke(PALETTE.warning, CONFIG.feedback.secondaryStroke, false);
      c.fillStyle = '#FFF7E0';
      c.beginPath(); c.arc(Math.cos(pose.angle) * 2.5, Math.sin(pose.angle) * 2.5, 3.5, 0, TAU); c.fill();

      // Once damaged by gunfire, show a crisp remaining-integrity arc around the blob.
      if (blob.hp < CONFIG.phaseBlob.hp && blob.hp > 0) {
        c.globalAlpha = 0.85 * fade;
        c.beginPath(); c.arc(0, 0, R + 6, -Math.PI / 2, -Math.PI / 2 + TAU * hpRatio);
        this.stroke(hpRatio <= 0.35 ? PALETTE.warning : '#FFF2D2', 1.8, false);
      }
      c.restore();
    }
  }

  private drawLockScanner(x: number, y: number, game: Game, reducedMotion: boolean): void {
    const phase = game.threats.phase;
    if (!game.playable || !game.castleAlive || phase.mode !== 'idle' || phase.charge <= 0.35) return;
    const c = this.ctx;
    const t = (phase.charge - 0.35) / 0.65;
    const radius = CONFIG.feedback.lockBracketRadius + (1 - t) * 14;
    const color = t > 0.6 ? PALETTE.phase : PALETTE.warning;
    c.save(); c.translate(x, y);
    if (!reducedMotion) c.rotate(Math.PI / 4 + t * 0.6);
    else c.rotate(Math.PI / 4);
    c.globalAlpha = 0.3 + t * 0.65;
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const ca = Math.cos(a); const sa = Math.sin(a);
      c.moveTo(ca * (radius + 5) - sa * 4, sa * (radius + 5) + ca * 4);
      c.lineTo(ca * radius, sa * radius);
      c.lineTo(ca * (radius + 5) + sa * 4, sa * (radius + 5) - ca * 4);
    }
    this.stroke(color, t > 0.6 ? CONFIG.feedback.silhouetteStroke : CONFIG.feedback.secondaryStroke, false);
    c.restore();
  }

  // Static deep-space backdrop, rendered once: a cool nebula wash around the
  // fortress, three depths of stars and a vignette that frames the arena.
  private buildBackground(): HTMLCanvasElement {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = CONFIG.arena.width * scale; canvas.height = CONFIG.arena.height * scale;
    const b = canvas.getContext('2d')!;
    b.scale(scale, scale);
    const W = CONFIG.arena.width; const H = CONFIG.arena.height;
    b.fillStyle = PALETTE.background; b.fillRect(0, 0, W, H);
    const wash = b.createRadialGradient(CONFIG.castle.x, CONFIG.castle.y, 0, CONFIG.castle.x, CONFIG.castle.y, 520);
    wash.addColorStop(0, 'rgba(40, 52, 92, 0.42)'); wash.addColorStop(0.45, 'rgba(24, 30, 60, 0.22)'); wash.addColorStop(1, 'rgba(8, 11, 18, 0)');
    b.fillStyle = wash; b.fillRect(0, 0, W, H);
    const random = mulberry(1980);
    for (const [x, y, r, color] of [[170, 140, 260, 'rgba(70, 40, 110, 0.10)'], [820, 600, 300, 'rgba(20, 80, 110, 0.09)'], [860, 110, 180, 'rgba(110, 50, 60, 0.06)']] as const) {
      const cloud = b.createRadialGradient(x, y, 0, x, y, r);
      cloud.addColorStop(0, color); cloud.addColorStop(1, 'rgba(0, 0, 0, 0)');
      b.fillStyle = cloud; b.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < CONFIG.feedback.stars; i++) {
      const depth = random();
      const size = depth < 0.7 ? 0.6 : depth < 0.93 ? 1 : 1.5;
      b.globalAlpha = 0.18 + depth * 0.5;
      b.fillStyle = random() < 0.15 ? '#FFD9B8' : random() < 0.3 ? '#B8D8FF' : '#E6EEF8';
      b.fillRect(random() * W, random() * H, size, size);
    }
    b.globalAlpha = 1;
    const vignette = b.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)'); vignette.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
    b.fillStyle = vignette; b.fillRect(0, 0, W, H);
    return canvas;
  }

  private space(game: Game, reducedMotion: boolean): void {
    const c = this.ctx;
    this.background ??= this.buildBackground();
    c.drawImage(this.background, 0, 0, CONFIG.arena.width, CONFIG.arena.height);
    c.fillStyle = '#E6EEF8';
    for (const star of this.twinkles) {
      c.globalAlpha = reducedMotion ? 0.45 : 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(this.presentationTime * star.speed + star.phase));
      c.fillRect(star.x, star.y, star.size, star.size);
    }
    if (game.castleAlive) {
      const phase = reactorPhase(game.coreHealth);
      const beat = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.presentationTime * (2.2 + phase * 2.4));
      const glow = c.createRadialGradient(CONFIG.castle.x, CONFIG.castle.y, 0, CONFIG.castle.x, CONFIG.castle.y, 120 + phase * 30);
      glow.addColorStop(0, `rgba(255, 120, 79, ${0.16 + phase * 0.06 + beat * 0.05})`); glow.addColorStop(1, 'rgba(255, 120, 79, 0)');
      c.globalAlpha = 1; c.fillStyle = glow; c.fillRect(CONFIG.castle.x - 200, CONFIG.castle.y - 200, 400, 400);
    }
    c.globalAlpha = 1;
  }

  // Cheap bloom: a blurred, downscaled copy of the playable arena added back on top.
  private bloomPass(): void {
    const c = this.ctx; const canvas = c.canvas;
    const w = Math.max(1, Math.round(canvas.width / 4)); const h = Math.max(1, Math.round(canvas.height / 4));
    if (!this.bloom || this.bloom.width !== w || this.bloom.height !== h) {
      this.bloom = document.createElement('canvas'); this.bloom.width = w; this.bloom.height = h;
      this.bloomContext = this.bloom.getContext('2d');
      if (this.bloomContext && typeof this.bloomContext.filter !== 'string') this.bloomContext = null;
    }
    const b = this.bloomContext; if (!b) return;
    b.globalCompositeOperation = 'copy'; b.filter = 'blur(2.5px) brightness(1.4)';
    b.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, w, h);
    b.filter = 'none';
    const transform = c.getTransform(); const scale = transform.a;
    const top = Math.round(CONFIG.arena.hud * scale);
    const arenaHeight = Math.round(CONFIG.arena.height * scale);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, 0.5 + this.bloomBoost * 0.4);
    c.drawImage(this.bloom, 0, top / 4, w, arenaHeight / 4, 0, top, canvas.width, arenaHeight);
    c.restore();
  }

  private frame(): void {
    const c = this.ctx;
    c.save(); c.globalAlpha = 0.5;
    c.beginPath(); c.moveTo(0, CONFIG.arena.hud + 0.5); c.lineTo(CONFIG.arena.width, CONFIG.arena.hud + 0.5);
    c.moveTo(0, CONFIG.arena.hud + CONFIG.arena.height - 0.5); c.lineTo(CONFIG.arena.width, CONFIG.arena.hud + CONFIG.arena.height - 0.5);
    c.strokeStyle = '#22304A'; c.lineWidth = 1; c.stroke(); c.restore();
  }

  private floatTexts(): void {
    const c = this.ctx;
    c.save(); c.textAlign = 'center';
    for (const float of this.floats) {
      const t = float.age / float.lifetime;
      c.globalAlpha = t < 0.15 ? t / 0.15 : Math.pow(1 - (t - 0.15) / 0.85, 2);
      const size = 22 + 8 * Math.max(0, 1 - t * 4);
      c.font = `700 ${size}px ${FONT}`; c.lineWidth = 5; c.lineJoin = 'round'; c.strokeStyle = PALETTE.background;
      c.strokeText(float.text, float.x, float.y);
      this.text(float.text, float.x, float.y, float.color, size, 700);
    }
    c.restore();
  }

  private bannerText(reducedMotion: boolean): void {
    const banner = this.banner; if (!banner) return;
    const c = this.ctx;
    const fadeIn = Math.min(1, banner.age / 0.18); const fadeOut = Math.min(1, (banner.lifetime - banner.age) / 0.35);
    const alpha = Math.min(fadeIn, fadeOut);
    const y = CONFIG.arena.hud + 150;
    c.save(); c.textAlign = 'center';
    const spread = reducedMotion ? 0 : (1 - fadeIn) * 6;
    c.globalAlpha = alpha * 0.55;
    c.fillStyle = PALETTE.background; c.fillRect(0, y - 40, CONFIG.arena.width, 66);
    c.globalAlpha = alpha;
    c.beginPath(); c.moveTo(480 - 160 * fadeIn, y - 40); c.lineTo(480 + 160 * fadeIn, y - 40);
    c.moveTo(480 - 160 * fadeIn, y + 26); c.lineTo(480 + 160 * fadeIn, y + 26);
    c.strokeStyle = banner.color; c.lineWidth = 1; c.stroke();
    c.letterSpacing = `${6 + spread}px`;
    this.text(banner.title, 480, y, banner.color, 30, 700);
    c.letterSpacing = '3px';
    this.text(banner.subtitle, 480, y + 18, PALETTE.textMuted, 11, 400);
    c.letterSpacing = '0px';
    c.restore();
  }

  private stroke(color: string, width: number = CONFIG.feedback.silhouetteStroke, glow = true): void {
    const c = this.ctx;
    c.strokeStyle = color;
    if (glow) {
      const alpha = c.globalAlpha;
      c.globalAlpha = alpha * CONFIG.feedback.glowOpacity;
      c.lineWidth = CONFIG.feedback.glowWidth; c.stroke(); c.globalAlpha = alpha;
    }
    c.lineWidth = width; c.stroke();
  }

  private castle(game: Game, alpha: number): void {
    const c = this.ctx;
    const reconstructing = !game.castleAlive && game.lives > 0 && game.transition <= CONFIG.transitions.reconstruction;
    if (!game.castleAlive && !reconstructing) return;
    c.save(); c.translate(CONFIG.castle.x, CONFIG.castle.y);
    const visibility = reconstructing ? 1 - game.transition / CONFIG.transitions.reconstruction : 1;
    this.drawRingSegments(game, alpha, reconstructing, visibility);
    if (!reconstructing) this.ringEnergy(game, alpha);
    this.drawCore(game, alpha, reconstructing, visibility);
    c.restore();
  }

  private drawRingSegments(game: Game, alpha: number, reconstructing: boolean, visibility: number): void {
    const c = this.ctx;
    game.rings.forEach((ring, index) => {
      const angle = reconstructing ? (CONFIG.castle.offsets[index] ?? 0) : ringAngle(ring, alpha);
      const { inner, outer } = ringBounds(ring.radius);
      const color = RING_COLORS[index] ?? PALETTE.shieldOuter;
      for (let sector = 0; sector < CONFIG.castle.sectors; sector++) {
        const segment = ring.segments[sector];
        if (!segment || (!reconstructing && segment.hp === 0)) continue;
        const a = angle + sector * SECTOR_ANGLE; const b = a + SECTOR_ANGLE;
        c.beginPath(); c.arc(0, 0, outer, a, b); c.arc(0, 0, inner, b, a, true); c.closePath();
        c.fillStyle = color; c.globalAlpha = (segment.hp === 1 && !reconstructing ? 0.1 : 0.22) * visibility; c.fill();
        c.globalAlpha = visibility;
        c.beginPath(); c.arc(0, 0, outer, a, b);
        c.moveTo(Math.cos(a) * inner, Math.sin(a) * inner); c.arc(0, 0, inner, a, b);
        this.stroke(color, CONFIG.feedback.secondaryStroke);
        const previousAlive = reconstructing || (ring.segments[(sector + CONFIG.castle.sectors - 1) % CONFIG.castle.sectors]?.hp ?? 0) > 0;
        c.globalAlpha = visibility * (previousAlive ? 0.55 : 1);
        c.beginPath(); c.moveTo(Math.cos(a) * inner, Math.sin(a) * inner); c.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        this.stroke(color, CONFIG.feedback.secondaryStroke, false);
        if (!reconstructing && (ring.segments[(sector + 1) % CONFIG.castle.sectors]?.hp ?? 0) === 0) {
          c.globalAlpha = visibility; c.beginPath(); c.moveTo(Math.cos(b) * inner, Math.sin(b) * inner); c.lineTo(Math.cos(b) * outer, Math.sin(b) * outer);
          this.stroke(color, CONFIG.feedback.secondaryStroke, false);
        }
        if (!reconstructing && segment.hp === 1) {
          c.globalAlpha = 1; c.beginPath();
          for (let mark = 0; mark < 5; mark++) {
            const theta = a + SECTOR_ANGLE * (0.28 + mark * 0.11);
            const radius = ring.radius + (mark % 2 === 0 ? -2 : 2);
            if (mark === 0) c.moveTo(Math.cos(theta) * radius, Math.sin(theta) * radius);
            else c.lineTo(Math.cos(theta) * radius, Math.sin(theta) * radius);
          }
          this.stroke(PALETTE.text, CONFIG.feedback.secondaryStroke, false);
        }
      }
    });
  }

  private drawCore(game: Game, alpha: number, reconstructing: boolean, visibility: number): void {
    const c = this.ctx;
    c.globalAlpha = visibility;
    const phase = reconstructing ? 0 : reactorPhase(game.coreHealth);
    const beat = 0.5 + 0.5 * Math.sin(this.presentationTime * (3 + phase * 3.5));
    const squash = this.coreSquash > 0 ? 1 + 0.22 * Math.sin(this.coreSquash * Math.PI * 2.5) * this.coreSquash : 1;
    c.save(); c.scale(squash, 2 - squash);
    const heart = c.createRadialGradient(0, 0, 0, 0, 0, CONFIG.castle.coreRadius);
    heart.addColorStop(0, phase === 2 ? '#FFF1D6' : '#FFD9A8');
    heart.addColorStop(0.35 + beat * 0.15, phase === 0 ? 'rgba(255, 120, 79, 0.55)' : 'rgba(255, 90, 60, 0.7)');
    heart.addColorStop(1, 'rgba(17, 27, 41, 0.95)');
    if (phase > 0 && !reconstructing) {
      c.save(); c.rotate(this.presentationTime * (phase === 2 ? 2.6 : 1.2));
      c.globalAlpha = visibility * (0.35 + 0.35 * beat) * (phase === 2 ? 1 : 0.6);
      c.beginPath();
      const vents = phase === 2 ? 6 : 3;
      for (let i = 0; i < vents; i++) {
        const a = i * TAU / vents;
        c.moveTo(Math.cos(a) * (CONFIG.castle.coreRadius + 4), Math.sin(a) * (CONFIG.castle.coreRadius + 4));
        c.lineTo(Math.cos(a + 0.18) * (CONFIG.castle.coreRadius + 13), Math.sin(a + 0.18) * (CONFIG.castle.coreRadius + 13));
      }
      this.stroke(PALETTE.hostile, CONFIG.feedback.silhouetteStroke);
      c.restore(); c.globalAlpha = visibility;
    }
    if (this.phaseAccent > 0) {
      c.globalAlpha = visibility * Math.pow(this.phaseAccent / CONFIG.feedback.phase, 2);
      c.beginPath(); c.arc(0, 0, CONFIG.castle.coreRadius + 6, 0, TAU); this.stroke(PALETTE.hostile, CONFIG.feedback.emphasisStroke);
      c.globalAlpha = visibility;
    }
    c.beginPath();
    for (let i = 0; i <= 8; i++) {
      const a = i * TAU / 8 + Math.PI / 8;
      const x = Math.cos(a) * CONFIG.castle.coreRadius;
      const y = Math.sin(a) * CONFIG.castle.coreRadius;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.fillStyle = heart; c.fill(); this.stroke(PALETTE.hostile);
    c.beginPath(); c.arc(0, 0, CONFIG.castle.coreRadius, 0, TAU); this.stroke(PALETTE.hostile, CONFIG.feedback.secondaryStroke, false);
    c.beginPath(); c.arc(0, 0, 8, 0, TAU); this.stroke(PALETTE.warning, CONFIG.feedback.secondaryStroke, false);
    const health = reconstructing ? CONFIG.castle.coreHealth : game.coreHealth;
    for (let cell = 0; cell < CONFIG.castle.coreHealth; cell++) {
      const a = -Math.PI / 2 + cell * TAU / CONFIG.castle.coreHealth;
      c.globalAlpha = visibility * (cell < health ? 1 : 0.18);
      c.beginPath(); c.arc(0, 0, 13, a + 0.12, a + TAU / CONFIG.castle.coreHealth - 0.12);
      this.stroke(PALETTE.warning, CONFIG.feedback.silhouetteStroke, false);
    }
    if (!reconstructing && this.coreAccent > 0) {
      c.globalAlpha = Math.pow(this.coreAccent / CONFIG.feedback.coreHit, 3);
      c.beginPath(); c.arc(0, 0, CONFIG.castle.coreRadius, 0, TAU); this.stroke(PALETTE.player, CONFIG.feedback.silhouetteStroke, false);
    }
    // Subtle growing phase ring around the core while camp/spam charge builds.
    if (!reconstructing && (game.threats.phase.charge > 0.15 || game.threats.phase.mode !== 'idle')) {
      const level = game.threats.phase.mode !== 'idle' ? 1 : game.threats.phase.charge;
      c.globalAlpha = visibility * (0.25 + level * 0.65);
      c.beginPath(); c.arc(0, 0, CONFIG.castle.coreRadius + 4, -Math.PI / 2, -Math.PI / 2 + TAU * level);
      this.stroke(PALETTE.phase, CONFIG.feedback.silhouetteStroke, false);
    }
    c.restore();
    c.globalAlpha = visibility;
    const cannon = game.threats.cannon;
    const cannonAngle = cannon.mode === 'locked' ? cannon.angle : cannon.previousAngle + angleDelta(cannon.previousAngle, cannon.angle) * alpha;
    c.save(); c.rotate(cannonAngle);
    const recoil = CONFIG.feedback.cannonRecoil * Math.pow(this.cannonRecoil / CONFIG.feedback.cannonRelease, 3);
    const muzzle = CONFIG.castle.barrelLength + 2 - recoil;
    const charging = cannon.mode === 'charging' || cannon.mode === 'locked';
    const locked = cannon.mode === 'locked';
    const lockAt = CONFIG.cannon.charge - CONFIG.cannon.lockedDuration;
    // Shotgun pump-action fore-end: racks BACK during charging, SLAMS FORWARD on lock.
    let pumpX = 25;
    if (cannon.mode === 'charging') {
      const rack = Math.min(1, cannon.elapsed / Math.max(0.01, lockAt));
      pumpX = 25 - 8 * (1 - Math.pow(1 - rack, 2));
    } else if (cannon.mode === 'locked') {
      const slam = Math.min(1, (cannon.elapsed - lockAt) / 0.06);
      pumpX = 17 + 10.5 * (1 - Math.pow(1 - slam, 3));
    } else if (cannon.mode === 'recovery') {
      const ease = Math.min(1, cannon.remaining / CONFIG.cannon.recovery);
      pumpX = 25 + 2.5 * ease;
    }
    pumpX -= recoil;

    // Long sniper barrel tube + flared muzzle brake.
    c.beginPath();
    c.moveTo(15, -3.5); c.lineTo(muzzle - 3, -3.5); c.lineTo(muzzle, -5);
    c.lineTo(muzzle, 5); c.lineTo(muzzle - 3, 3.5); c.lineTo(15, 3.5); c.closePath();
    c.fillStyle = charging ? `rgba(255, 197, 106, ${0.22 + 0.58 * cannon.elapsed / CONFIG.cannon.charge})` : PALETTE.keyFill;
    c.fill();
    this.stroke(locked ? PALETTE.warning : PALETTE.hostile, CONFIG.feedback.silhouetteStroke);

    // Twin pump-action linkage rails connecting core breech to the sliding collar.
    c.beginPath();
    c.moveTo(15, -6.2); c.lineTo(pumpX + 3, -6.2);
    c.moveTo(15, 6.2); c.lineTo(pumpX + 3, 6.2);
    this.stroke(locked ? PALETTE.warning : PALETTE.textMuted, 1.4, false);

    // Exposed glowing breech energy while the pump is racked back.
    if (charging) {
      c.globalAlpha = visibility * (locked ? 0.95 : 0.4 + 0.5 * cannon.elapsed / CONFIG.cannon.charge);
      c.fillStyle = locked ? '#FFF2D2' : PALETTE.warning;
      c.fillRect(17 - recoil, -2, Math.max(2, muzzle - 20), 4);
      c.globalAlpha = visibility;
    }

    // Sliding shotgun pump fore-end with 3 mechanical grip ribs.
    c.beginPath();
    c.roundRect(pumpX - 4.5, -7.2, 9, 14.4, 2);
    c.fillStyle = locked ? '#3A1D18' : PALETTE.keyFill; c.fill();
    this.stroke(locked ? PALETTE.warning : PALETTE.hostile, CONFIG.feedback.secondaryStroke, locked);
    c.beginPath();
    for (const rx of [-2, 0, 2]) {
      c.moveTo(pumpX + rx, -5.2); c.lineTo(pumpX + rx, 5.2);
    }
    this.stroke(locked ? '#FFF2D2' : PALETTE.warning, 1.2, false);
    c.restore();
  }

  private threats(game: Game, alpha: number, reducedMotion: boolean): void {
    if (!game.castleAlive) return;
    const c = this.ctx;
    for (const orb of game.threats.orbs) {
      const x = orb.previous.x + (orb.x - orb.previous.x) * alpha;
      const y = orb.previous.y + (orb.y - orb.previous.y) * alpha;
      c.save(); c.translate(x, y); c.rotate(orb.angle);
      // High-velocity sniper plasma slug: blazing elongated wake + exact orbRadius head.
      const tailLen = reducedMotion ? 22 : 28 + 4 * Math.sin(this.presentationTime * 36 + orb.id);
      const wake = c.createLinearGradient(CONFIG.cannon.orbRadius, 0, -tailLen, 0);
      wake.addColorStop(0, 'rgba(255, 240, 200, 0.95)');
      wake.addColorStop(0.28, 'rgba(255, 120, 79, 0.85)');
      wake.addColorStop(1, 'rgba(255, 120, 79, 0)');
      c.fillStyle = wake;
      c.beginPath();
      c.moveTo(CONFIG.cannon.orbRadius + 2, 0);
      c.lineTo(-tailLen, -CONFIG.cannon.orbRadius * 0.75);
      c.lineTo(-tailLen * 0.72, 0);
      c.lineTo(-tailLen, CONFIG.cannon.orbRadius * 0.75);
      c.closePath();
      c.fill();
      c.fillStyle = PALETTE.hostile; c.globalAlpha = 0.25;
      c.beginPath(); c.ellipse(0, 0, CONFIG.cannon.orbRadius + 5, CONFIG.cannon.orbRadius + 2, 0, 0, TAU); c.fill();
      c.globalAlpha = 1; c.fillStyle = PALETTE.hostile;
      c.beginPath(); c.arc(0, 0, CONFIG.cannon.orbRadius, 0, TAU); c.fill();
      c.fillStyle = '#FFF5D6';
      c.beginPath(); c.ellipse(1.5, 0, 4.5, 2.5, 0, 0, TAU); c.fill();
      c.restore();
    }
    for (const spark of game.threats.sparks) {
      const pose = sparkAt(spark, alpha);
      const warningProgress = spark.warning ? Math.max(0, 1 - spark.remaining / CONFIG.spark.warning) : 0;
      let scale = 1;
      if (!reducedMotion) {
        if (spark.warning) scale -= CONFIG.feedback.sparkContraction * warningProgress;
        else if (spark.detachedAge < CONFIG.feedback.sparkRelease) scale -= CONFIG.feedback.sparkContraction * Math.pow(1 - spark.detachedAge / CONFIG.feedback.sparkRelease, 3);
      }
      for (const sx of WRAP_STEPS) for (const sy of WRAP_STEPS) {
        const x = pose.x + sx * CONFIG.arena.width; const y = pose.y + sy * CONFIG.arena.height;
        if (x < -30 || x > CONFIG.arena.width + 30 || y < -30 || y > CONFIG.arena.height + 30) continue;
        c.save(); c.translate(x, y); c.rotate(pose.angle);
        if (spark.mode === 'attached') {
          c.globalAlpha = 0.65; c.beginPath();
          c.moveTo(-CONFIG.spark.attachmentOffset, -3); c.lineTo(-CONFIG.spark.attachmentOffset, 3);
          c.moveTo(-CONFIG.spark.attachmentOffset, 0); c.lineTo(-6, 0);
          this.stroke(PALETTE.warning, CONFIG.feedback.secondaryStroke, false); c.globalAlpha = 1;
        } else {
          const turn = Math.atan2(spark.vy, spark.vx) - pose.angle;
          c.globalAlpha = 0.4; c.beginPath(); c.moveTo(-6, 0);
          const tailX = -6 - Math.cos(turn) * CONFIG.feedback.sparkTail;
          const tailY = -Math.sin(turn) * CONFIG.feedback.sparkTail;
          c.quadraticCurveTo(-10, reducedMotion ? 0 : spark.turnVelocity * 1.5, tailX, tailY);
          this.stroke(PALETTE.warning, CONFIG.feedback.secondaryStroke, false); c.globalAlpha = 1;
        }
        c.fillStyle = PALETTE.warning; c.globalAlpha = 0.2;
        c.beginPath(); c.arc(0, 0, CONFIG.spark.radius, 0, TAU); c.fill(); c.globalAlpha = 1;
        c.beginPath();
        for (let index = 0; index < SPARK_POINTS.length; index++) {
          const pt = SPARK_POINTS[index]!;
          const px = pt[0]; const py = pt[1];
          const radius = Math.hypot(px, py);
          const factor = radius > CONFIG.spark.radius ? Math.max(CONFIG.spark.radius, radius * scale) / radius : 1;
          if (index === 0) c.moveTo(px * factor, py * factor); else c.lineTo(px * factor, py * factor);
        }
        c.closePath(); this.stroke(PALETTE.warning, CONFIG.feedback.silhouetteStroke);
        if (spark.warning) {
          const offset = 13 - (reducedMotion ? 0 : warningProgress * 2);
          c.beginPath();
          for (const side of [-1, 1]) {
            c.moveTo(-4, side * offset); c.lineTo(0, side * (offset - 3)); c.lineTo(4, side * offset);
          }
          this.stroke(PALETTE.warning, CONFIG.feedback.silhouetteStroke, false);
        }
        c.restore();
      }
    }
  }

  private cannonTelegraph(game: Game, reducedMotion: boolean): void {
    const cannon = game.threats.cannon;
    if (!game.castleAlive || (cannon.mode !== 'charging' && cannon.mode !== 'locked')) return;
    const c = this.ctx;
    const progress = Math.min(1, cannon.elapsed / CONFIG.cannon.charge);
    const lockAt = CONFIG.cannon.charge - CONFIG.cannon.lockedDuration;
    const rackProgress = Math.min(1, cannon.elapsed / Math.max(0.01, lockAt));
    c.save(); c.translate(CONFIG.castle.x, CONFIG.castle.y); c.rotate(cannon.angle);
    const muzzle = CONFIG.castle.barrelLength + 2;
    const spacing = 14 - progress * 8;
    const locked = cannon.mode === 'locked';
    const prongs = cannon.pattern === 2 ? [0, -CONFIG.cannon.spreadAngle, CONFIG.cannon.spreadAngle] : [0];
    for (const prong of prongs) {
      c.save(); c.rotate(prong);
      if (!locked) {
        // Twin converging sniper rails closing toward centerline as the pump racks back.
        const railOffset = (1 - rackProgress) * 9 + 1.5;
        const railGrad = c.createLinearGradient(muzzle, 0, 760, 0);
        railGrad.addColorStop(0, `rgba(255, 197, 106, ${0.22 + rackProgress * 0.45})`);
        railGrad.addColorStop(1, 'rgba(255, 120, 79, 0)');
        c.strokeStyle = railGrad; c.lineWidth = 1.2; c.setLineDash([8, 6]);
        for (const side of [-1, 1]) {
          c.beginPath(); c.moveTo(muzzle + 4, side * railOffset); c.lineTo(760, side * (railOffset * 0.4)); c.stroke();
        }
        c.setLineDash([]);
      } else {
        // Locked sniper beam: blazing white-gold core + fiery orange outer halo.
        const pulse = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(this.presentationTime * 48);
        const halo = c.createLinearGradient(muzzle, 0, 900, 0);
        halo.addColorStop(0, `rgba(255, 120, 79, ${0.48 * pulse})`); halo.addColorStop(1, 'rgba(255, 120, 79, 0)');
        c.strokeStyle = halo; c.lineWidth = 7;
        c.beginPath(); c.moveTo(muzzle + 2, 0); c.lineTo(900, 0); c.stroke();
        const core = c.createLinearGradient(muzzle, 0, 900, 0);
        core.addColorStop(0, '#FFF7DE'); core.addColorStop(0.5, `rgba(255, 197, 106, ${0.85 * pulse})`); core.addColorStop(1, 'rgba(255, 120, 79, 0)');
        c.strokeStyle = core; c.lineWidth = 2.2;
        c.beginPath(); c.moveTo(muzzle + 2, 0); c.lineTo(900, 0); c.stroke();
        // Sniper lock diamond chevrons down the committed line.
        const march = reducedMotion ? 0 : (this.presentationTime * 220) % 64;
        c.globalAlpha = 0.85 * pulse;
        for (let d = muzzle + 32 + march; d < 420; d += 64) {
          c.beginPath(); c.moveTo(d - 5, -4); c.lineTo(d + 2, 0); c.lineTo(d - 5, 4);
          this.stroke('#FFF5D6', 1.6, false);
        }
        c.globalAlpha = 1;
      }
      c.restore();
    }
    if (cannon.pattern === 1) {
      c.beginPath(); c.moveTo(muzzle + 13, -3.5); c.lineTo(muzzle + 17, 0); c.lineTo(muzzle + 13, 3.5);
      this.stroke(PALETTE.hostile, CONFIG.feedback.secondaryStroke, false);
    }
    c.beginPath();
    for (const side of [-1, 1]) {
      c.moveTo(muzzle - 5, side * spacing); c.lineTo(muzzle + 3, side * spacing); c.lineTo(muzzle + 3, side * (spacing - 3.5));
    }
    this.stroke(locked ? '#FFF2D2' : PALETTE.warning, locked ? CONFIG.feedback.emphasisStroke : CONFIG.feedback.silhouetteStroke);
    c.globalAlpha = 0.25 + progress * 0.7; c.fillStyle = locked ? '#FFF5D6' : PALETTE.hostile;
    c.beginPath(); c.arc(muzzle, 0, 3.5 + progress * 3, 0, TAU); c.fill(); c.globalAlpha = 1;
    if (locked) {
      // Crisp 4-point sniper glint star at muzzle brake right before firing.
      const glint = reducedMotion ? 11 : 11 + 3 * Math.sin(this.presentationTime * 55);
      c.beginPath();
      c.moveTo(muzzle - glint * 0.6, 0); c.lineTo(muzzle + glint, 0);
      c.moveTo(muzzle, -glint); c.lineTo(muzzle, glint);
      this.stroke('#FFF7DE', 1.8, true);
    }
    c.restore();
  }

  // Energy bands travel along each ring in its spin direction; before a
  // reversal, simulation-driven chevrons flash showing the incoming direction.
  private ringEnergy(game: Game, alpha: number): void {
    const c = this.ctx;
    const reversing = game.castleAlive && game.playable && game.reverseWarned;
    c.save(); c.globalCompositeOperation = 'lighter';
    game.rings.forEach((ring, index) => {
      const color = RING_COLORS[index] ?? PALETTE.shieldOuter;
      const base = ringAngle(ring, alpha);
      const head = this.presentationTime * Math.sign(ring.speed || 1) * (1.1 + index * 0.25) + index * 2.1;
      for (let band = 0; band < 2; band++) {
        const start = head + band * Math.PI;
        for (let step = 0; step < 10; step++) {
          const theta = start - Math.sign(ring.speed || 1) * step * 0.05;
          const sector = Math.floor(((theta - base) % TAU + TAU) % TAU / SECTOR_ANGLE);
          if ((ring.segments[sector]?.hp ?? 0) === 0) continue;
          c.globalAlpha = 0.5 * (1 - step / 10);
          c.beginPath(); c.arc(0, 0, ring.radius, theta - 0.03, theta + 0.03);
          c.strokeStyle = color; c.lineWidth = CONFIG.feedback.emphasisStroke; c.stroke();
        }
      }
      if (reversing) {
        const blink = Math.sin(this.presentationTime * 30) > 0 ? 1 : 0.35;
        c.globalAlpha = blink * 0.9;
        const direction = -Math.sign(ring.speed || 1);
        for (let i = 0; i < 6; i++) {
          const theta = base + i * TAU / 6 + SECTOR_ANGLE / 2;
          const r = ring.radius + CONFIG.castle.thickness + 4;
          c.save(); c.rotate(theta); c.translate(r, 0); c.rotate(direction > 0 ? Math.PI / 2 : -Math.PI / 2);
          c.beginPath(); c.moveTo(-4, -3); c.lineTo(0, 2); c.lineTo(4, -3);
          c.strokeStyle = PALETTE.hostile; c.lineWidth = CONFIG.feedback.silhouetteStroke; c.stroke(); c.restore();
        }
      }
    });
    c.restore();
  }

  private shipTrail(): void {
    const trail = this.trail; if (trail.length < 2) return;
    const c = this.ctx;
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1]!; const b = trail[i]!;
      const t = i / trail.length;
      c.globalAlpha = 0.35 * t * t; c.lineWidth = 1 + 3 * t;
      c.strokeStyle = PALETTE.playerAccent;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    c.restore();
  }

  // Edge pulse while the cannon is locked on, a phase blob is locked, or rings warn of reversal.
  private danger(game: Game, reducedMotion: boolean): void {
    const cannon = game.threats.cannon;
    const locked = game.castleAlive && game.playable && cannon.mode === 'locked';
    const phaseLocked = game.castleAlive && game.playable && game.threats.phase.mode === 'locked';
    const reversing = game.castleAlive && game.playable && game.reverseWarned;
    const amount = locked ? 0.28 : phaseLocked ? 0.24 : reversing ? 0.16 : 0;
    if (amount === 0) return;
    const c = this.ctx;
    const pulse = reducedMotion ? 1 : 0.7 + 0.3 * Math.sin(this.presentationTime * 24);
    const W = CONFIG.arena.width; const H = CONFIG.arena.height; const top = CONFIG.arena.hud;
    const rgb = phaseLocked && !locked ? '217, 107, 255' : '255, 70, 50';
    const edge = c.createRadialGradient(W / 2, top + H / 2, H * 0.42, W / 2, top + H / 2, H * 0.8);
    edge.addColorStop(0, `rgba(${rgb}, 0)`); edge.addColorStop(1, `rgba(${rgb}, ${amount * pulse})`);
    c.save(); c.fillStyle = edge; c.fillRect(0, top, W, H); c.restore();
  }

  private rebuildWarnings(game: Game): void {
    if (!game.castleAlive) return;
    const c = this.ctx;
    c.save(); c.translate(CONFIG.castle.x, CONFIG.castle.y);
    game.rings.forEach((ring, index) => {
      const color = RING_COLORS[index] ?? PALETTE.shieldOuter;
      const { inner, outer } = ringBounds(ring.radius);
      if (ring.rebuild === 'solid') {
        const accent = this.rebuildAccents[index] ?? 0;
        if (accent <= 0) return;
        c.globalAlpha = 0.35 * Math.pow(accent / CONFIG.feedback.rebuildAccent, 3);
        ring.segments.forEach((segment, sector) => {
          if (segment.hp === 0) return;
          const start = ring.angle + sector * SECTOR_ANGLE;
          c.beginPath(); c.arc(0, 0, ring.radius, start, start + SECTOR_ANGLE); this.stroke(color, CONFIG.feedback.silhouetteStroke, false);
        });
        return;
      }
      const offset = 6 * (ring.rebuild === 'pending' ? 1 : ring.warning / CONFIG.castle.rebuildWarning);
      const charge = ring.rebuild === 'pending' ? Math.min(1, ring.pendingTime / CONFIG.castle.pendingLimit) : 0;
      c.globalAlpha = 0.85; c.setLineDash([5, 5]); c.lineDashOffset = -this.presentationTime * (6 + charge * 40);
      c.beginPath(); c.arc(0, 0, outer + offset, 0, TAU); c.moveTo(inner - offset, 0); c.arc(0, 0, inner - offset, 0, TAU);
      this.stroke(charge > 0.35 ? PALETTE.warning : color, CONFIG.feedback.secondaryStroke + charge * 1.5, charge > 0.35); c.setLineDash([]); c.lineDashOffset = 0;
      const discharge = this.dischargeAccents[index] ?? 0;
      if (discharge > 0) {
        c.globalAlpha = Math.pow(discharge / CONFIG.feedback.discharge, 2);
        c.beginPath(); c.arc(0, 0, ring.radius, 0, TAU); this.stroke(PALETTE.warning, 4);
      }
    });
    c.restore();
  }

  private drawShip(x: number, y: number, ship: Ship, playable: boolean, phaseCharge: number, reducedMotion: boolean): void {
    const c = this.ctx;
    c.save(); c.translate(x, y); c.rotate(ship.angle);
    const authority = thrustAuthority(ship.stun);
    const boostPlume = playable && ship.boostTimer > 0 ? CONFIG.feedback.boostPlume * (ship.boostTimer / CONFIG.boost.decay) : 0;
    const plume = Math.max(authority > 0 ? this.plume : 0, boostPlume);
    if (plume > 0) {
      const sputter = authority < 1 && boostPlume === 0 && !reducedMotion ? (Math.sin(this.presentationTime * 41) > 0 ? 1 : 0.35) : 1;
      const flicker = (reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(this.presentationTime * 67)) * sputter * (boostPlume > 0 ? 1 : 0.5 + 0.5 * authority);
      const length = plume * flicker;
      const flame = c.createLinearGradient(-7, 0, -9 - length, 0);
      flame.addColorStop(0, '#FFFFFF'); flame.addColorStop(0.35, authority < 1 && boostPlume === 0 ? PALETTE.warning : PALETTE.playerAccent); flame.addColorStop(1, 'rgba(102, 227, 255, 0)');
      c.globalAlpha = Math.min(1, plume / CONFIG.feedback.plumeRest);
      c.beginPath(); c.moveTo(-7, -4.5); c.quadraticCurveTo(-9 - length * 0.5, -3, -9 - length, 0); c.quadraticCurveTo(-9 - length * 0.5, 3, -7, 4.5); c.closePath();
      c.fillStyle = flame; c.fill(); c.globalAlpha = 1;
    }
    if (playable && ship.braking && authority > 0) {
      const flicker = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(this.presentationTime * 53);
      const length = CONFIG.feedback.brakePlume * flicker * (0.5 + 0.5 * authority);
      c.globalAlpha = 0.9;
      for (const side of [-1, 1]) {
        c.beginPath(); c.moveTo(2, side * 5); c.lineTo(2 + length, side * (5 + length * 0.55));
        this.stroke(PALETTE.text, CONFIG.feedback.secondaryStroke);
      }
      c.globalAlpha = 1;
    }
    // Keep the 85% triangle strictly within the visible hull.
    c.beginPath(); c.moveTo(16, 0); c.lineTo(-8, -8); c.lineTo(-8, 8); c.closePath();
    const hull = c.createLinearGradient(16, 0, -8, 0);
    hull.addColorStop(0, 'rgba(102, 227, 255, 0.28)'); hull.addColorStop(1, 'rgba(17, 27, 41, 0.9)');
    c.fillStyle = hull; c.fill();
    this.stroke(PALETTE.player);
    c.beginPath(); c.moveTo(-8, -6); c.lineTo(-4, 0); c.lineTo(-8, 6); this.stroke(PALETTE.playerAccent, CONFIG.feedback.secondaryStroke, false);
    c.save();
    if (!reducedMotion && this.plume > 0) c.scale(1 + CONFIG.feedback.engineStretch * Math.min(1, this.plume / 18), 1);
    c.beginPath(); c.moveTo(-3, -3); c.lineTo(3, 0); c.lineTo(-3, 3);
    this.stroke(PALETTE.playerAccent, CONFIG.feedback.secondaryStroke, false); c.restore();
    if (this.weapon > 0) {
      const recovery = Math.pow(this.weapon / CONFIG.feedback.weaponRecovery, 3);
      const offset = reducedMotion ? 0 : CONFIG.feedback.weaponOffset * recovery;
      c.globalAlpha = recovery; c.beginPath();
      c.moveTo(6 - offset, -2); c.lineTo(10 - offset, 0); c.lineTo(6 - offset, 2);
      this.stroke(PALETTE.playerAccent, CONFIG.feedback.secondaryStroke, false); c.globalAlpha = 1;
    }
    if (ship.protection > 0) {
      const length = 5 * Math.min(1, ship.protection / 0.3);
      c.beginPath();
      for (const sy of [-1, 1]) for (const sx of [-1, 1]) {
        const px = sx > 0 ? 22 : -14; const py = sy * 14;
        c.moveTo(px, py - sy * length); c.lineTo(px, py); c.lineTo(px - sx * length, py);
      }
      this.stroke(PALETTE.playerAccent, CONFIG.feedback.secondaryStroke, false);
    }
    if (ship.stun > 0) {
      const phase = reducedMotion ? 0 : (CONFIG.zap.duration - ship.stun) * TAU * 2;
      const hard = authority === 0;
      c.globalAlpha = reducedMotion ? 0.85 : (hard ? 0.85 : 0.55) + Math.sin(phase) * 0.15;
      c.beginPath();
      const jitter = reducedMotion ? 0 : Math.floor(this.presentationTime * 14);
      for (const side of [-1, 1]) {
        const j = (k: number): number => reducedMotion ? 0 : (((jitter * 31 + k * 17 + side * 7) % 5) - 2) * 0.8;
        c.moveTo(-12, side * (11 + j(1))); c.lineTo(-5, side * (13 + j(2)));
        c.lineTo(-2, side * (9 + j(3))); c.lineTo(5, side * (12 + j(4)));
        c.lineTo(8, side * (8 + j(5))); c.lineTo(18, side * (6 + j(6)));
      }
      this.stroke(PALETTE.warning, hard ? CONFIG.feedback.silhouetteStroke : CONFIG.feedback.secondaryStroke, false);
      c.globalAlpha = 0.7; c.beginPath();
      c.arc(0, 0, CONFIG.feedback.zapRadius, -Math.PI / 2, -Math.PI / 2 + TAU * ship.stun / CONFIG.zap.duration);
      this.stroke(PALETTE.warning, CONFIG.feedback.secondaryStroke, false);
    }
    c.restore();
    if (playable) {
      const tag = ship.stun > 0
        ? { text: authority === 0 ? 'SHORTED' : 'SPUTTERING', color: PALETTE.warning }
        : phaseCharge > 0.75
          ? { text: 'LOCK', color: PALETTE.phase }
          : undefined;
      if (tag) {
        c.save(); c.textAlign = 'center';
        this.text(tag.text, x, y + 36, tag.color, 11, 700);
        c.restore();
      }
    }
  }

  private effects(reducedMotion: boolean): void {
    const c = this.ctx;
    c.strokeStyle = PALETTE.playerAccent; c.lineWidth = CONFIG.feedback.secondaryStroke;
    for (const p of this.particles) {
      if (p.age < 0) continue;
      const fade = 1 - p.age / p.lifetime;
      c.globalAlpha = (reducedMotion ? CONFIG.feedback.reducedParticleOpacity : CONFIG.feedback.particleOpacity) * fade * fade * fade;
      c.strokeStyle = p.color;
      if (p.points || p.arcRadius) {
        c.save(); c.translate(p.x, p.y); c.rotate(p.angle); c.scale(fade, fade); c.beginPath();
        if (p.points) p.points.forEach(([x, y], index) => { if (index === 0) c.moveTo(x, y); else c.lineTo(x, y); });
        else if (p.arcRadius) c.arc(0, p.arcRadius, p.arcRadius, -Math.PI / 2 - p.size / p.arcRadius, -Math.PI / 2 + p.size / p.arcRadius);
        c.stroke(); c.restore(); continue;
      }
      const dx = Math.cos(p.angle) * p.size * fade; const dy = Math.sin(p.angle) * p.size * fade;
      c.beginPath(); c.moveTo(p.x - dx, p.y - dy); c.lineTo(p.x, p.y); c.lineTo(p.x + dx - dy * 0.35, p.y + dy + dx * 0.35); c.stroke();
    }
    for (const pulse of this.pulses) {
      if (pulse.wave && reducedMotion) continue;
      const t = pulse.age / pulse.lifetime;
      c.globalAlpha = Math.pow(1 - t, 3) * (pulse.wave ? 0.6 : 1); c.strokeStyle = pulse.color;
      c.beginPath(); c.arc(pulse.x, pulse.y, Math.max(0, pulse.start + t * (pulse.end - pulse.start)), 0, TAU); c.stroke();
    }
    c.globalAlpha = 1;
  }

  private text(value: string, x: number, y: number, color: string = PALETTE.text, size = 16, weight = 400): void {
    this.ctx.font = `${weight} ${size}px ${FONT}`;
    this.ctx.fillStyle = color; this.ctx.fillText(value, x, y);
  }

  private accentedText(value: string, x: number, y: number, amount: number, base: string = PALETTE.text, size = 16, weight = 400): void {
    this.text(value, x, y, base, size, weight);
    if (amount <= 0) return;
    this.ctx.save(); this.ctx.globalAlpha *= Math.min(1, amount);
    this.text(value, x, y, PALETTE.playerAccent, size, weight); this.ctx.restore();
  }

  private hud(game: Game, input: Input, muted: boolean, reducedMotion: boolean): void {
    const c = this.ctx;
    c.textAlign = 'left';
    this.text('CORE', 16, 31, PALETTE.textMuted);
    for (let cell = 0; cell < CONFIG.castle.coreHealth; cell++) {
      c.beginPath(); c.rect(72 + cell * 18, 18, 13, 14);
      if (cell < game.coreHealth) { c.fillStyle = PALETTE.hostile; c.fill(); }
      else if (cell < Math.ceil(this.shownHealth)) { c.save(); c.globalAlpha = Math.min(1, this.shownHealth - cell); c.fillStyle = PALETTE.player; c.fill(); c.restore(); }
      else this.stroke(PALETTE.textMuted, CONFIG.feedback.secondaryStroke, false);
    }
    this.accentedText(`${game.coreHealth}/${CONFIG.castle.coreHealth}`, 228, 31, Math.pow(this.coreAccent / CONFIG.feedback.coreHit, 3));
    const phase = reactorPhase(game.coreHealth);
    if (phase > 0 && game.castleAlive) {
      c.save(); c.globalAlpha = phase === 2 && !reducedMotion ? 0.65 + 0.35 * Math.sin(this.presentationTime * 8) : 1;
      this.text(phase === 2 ? 'CRITICAL' : 'STRAINED', 272, 31, PALETTE.hostile, 12, 700); c.restore();
    }
    c.textAlign = 'center'; this.accentedText(`ROUND ${String(game.round).padStart(2, '0')}`, 480, 31, Math.pow(this.roundAccent / CONFIG.feedback.roundAccent, 3));
    if (this.best > 0) this.text(`BEST ${String(Math.max(this.best, game.round)).padStart(2, '0')}`, 480, 44, PALETTE.textMuted, 10);
    c.textAlign = 'right'; this.text('LIVES', 844, 31, PALETTE.textMuted); c.textAlign = 'left';
    for (let i = 0; i < CONFIG.lives.maximum; i++) {
      const earned = i === this.earnedLife && this.lifeGain > 0;
      const lost = i === this.lostLife && this.lifeLoss > 0;
      c.save(); c.translate(944 - (CONFIG.lives.maximum - 1 - i) * 18 - 6, 26); c.rotate(-Math.PI / 2);
      if (earned && !reducedMotion) {
        const scale = 1 + CONFIG.feedback.lifeScale * Math.sin(Math.PI * this.lifeGain / CONFIG.feedback.lifeGain);
        c.scale(scale, scale);
      }
      c.beginPath(); c.moveTo(6, 0); c.lineTo(-6, -4.5); c.lineTo(-3, 0); c.lineTo(-6, 4.5); c.closePath();
      c.globalAlpha = i < game.lives ? 1 : 0.3 + (lost ? 0.7 * this.lifeLoss / CONFIG.feedback.lifeLoss : 0);
      this.stroke(earned ? PALETTE.playerAccent : lost ? PALETTE.hostile : i < game.lives ? PALETTE.player : PALETTE.textMuted, CONFIG.feedback.secondaryStroke, false); c.restore();
    }
    if (this.hintOpacity > 0) {
      c.save(); c.globalAlpha = this.hintOpacity;
      this.hintGroup(16, ['left', 'right'], 'Turn', input, reducedMotion, 0);
      this.hintGroup(154, ['thrust'], 'Thrust', input, reducedMotion, 1);
      this.hintGroup(276, ['brake'], 'Brake', input, reducedMotion, 2);
      this.hintGroup(390, ['boost'], 'Boost', input, reducedMotion, 3);
      this.hintGroup(504, ['fire'], 'Fire', input, reducedMotion, 4);
      this.text('Keep moving · dodge phase blobs', 622, 788, PALETTE.textMuted, 13);
      this.text('Hit charging core: ×2 damage', 622, 804, PALETTE.warning, 13);
      c.restore();
    } else {
      this.text(`${BINDINGS.hint.label} controls · ${BINDINGS.restart.label} restart`, 16, 799, PALETTE.textMuted);
      if (game.playable && game.ship.stun > 0) {
        c.textAlign = 'center';
        this.text(thrustAuthority(game.ship.stun) === 0 ? 'THRUSTERS SHORTED · SHOTS ½ SPEED' : 'THRUSTERS SPUTTERING · SHOTS ½ SPEED', 480, 799, PALETTE.warning, 12);
      } else if (game.castleAlive && game.threats.phase.mode !== 'idle') {
        c.textAlign = 'center';
        this.text('PHASE BLOB CHARGING · PIERCES SHIELDS', 480, 799, PALETTE.phase, 12, 700);
      } else {
        // Centered V-boost readiness gauge in the reserved footer band.
        c.textAlign = 'left';
        const ready = game.playable && game.ship.boostCooldown <= 0 && game.ship.stun <= 0;
        this.text(`${BINDINGS.boost.label} BOOST`, 410, 799, ready ? PALETTE.playerAccent : PALETTE.textMuted, 12);
        c.beginPath(); c.rect(470, 790, 80, 10);
        this.stroke(ready ? PALETTE.playerAccent : PALETTE.textMuted, 1, false);
        const charge = game.playable ? 1 - game.ship.boostCooldown / CONFIG.boost.cooldown : 0;
        c.fillStyle = ready ? PALETTE.playerAccent : PALETTE.textMuted;
        c.fillRect(471, 791, Math.round(78 * Math.max(0, Math.min(1, charge))), 8);
      }
      c.textAlign = 'right'; this.accentedText(`${BINDINGS.mute.label} sound ${muted ? 'off' : 'on'}`, 944, 799, Math.pow(this.muteAccent / CONFIG.feedback.statusAccent, 3), PALETTE.textMuted); c.textAlign = 'left';
    }
  }

  private demoActive(action: Action, reducedMotion: boolean): boolean {
    if (reducedMotion) return false;
    const interval = CONFIG.feedback.demoInterval;
    if (action === 'left') return this.hintAge < interval / 2;
    if (action === 'right') return this.hintAge >= interval / 2 && this.hintAge < interval;
    if (action === 'thrust') return this.hintAge >= interval && this.hintAge < interval * 2;
    if (action === 'brake') return this.hintAge >= interval * 2 && this.hintAge < interval * 3;
    if (action === 'boost') return this.hintAge >= interval * 3 && this.hintAge < interval * 4;
    if (action === 'fire') return this.hintAge >= interval * 4 && this.hintAge < interval * 5;
    return false;
  }

  private hintGroup(x: number, actions: Action[], label: string, input: Input, reducedMotion: boolean, group: number): void {
    const c = this.ctx;
    const demoTime = this.hintAge - group * CONFIG.feedback.demoInterval;
    const demo = actions.some((action) => !this.keys.get(action)?.actual && this.demoActive(action, reducedMotion));
    actions.forEach((action, index) => {
      const level = input.isHeld(action) ? 1 : Math.pow(this.keys.get(action)?.level ?? 0, 3);
      const y = 779 + (reducedMotion ? 0 : CONFIG.feedback.keyTravel * level);
      c.beginPath(); c.roundRect(x + index * 32, y, 26, 26, 4);
      c.fillStyle = PALETTE.keyFill; c.fill();
      this.stroke(PALETTE.textMuted, CONFIG.feedback.secondaryStroke, false);
      c.save(); c.globalAlpha *= level * 0.18; c.fillStyle = PALETTE.playerAccent; c.fill(); c.restore();
      c.save(); c.globalAlpha *= level; this.stroke(PALETTE.playerAccent, CONFIG.feedback.secondaryStroke, false); c.restore();
      c.textAlign = 'center'; this.accentedText(BINDINGS[action].label, x + index * 32 + 13, y + 19, level);
    });
    c.textAlign = 'left';
    const labelX = x + actions.length * 32 + 6;
    this.text(label, labelX, 797, PALETTE.text, 14);
    c.save(); c.translate(labelX + label.length * 8.4 + 18, 792);
    c.rotate(-Math.PI / 2 + (demo && group === 0 ? Math.sin(demoTime * 8) * 0.8 : 0));
    c.beginPath(); c.moveTo(8, 0); c.lineTo(-4, -4.5); c.lineTo(-2, 0); c.lineTo(-4, 4.5); c.closePath();
    this.stroke(PALETTE.playerAccent, CONFIG.feedback.secondaryStroke, false);
    if (demo && group === 1) {
      c.beginPath(); c.moveTo(-4, -2); c.lineTo(-10, 0); c.lineTo(-4, 2); this.stroke(PALETTE.playerAccent, CONFIG.feedback.secondaryStroke, false);
    }
    if (demo && group === 2) {
      c.beginPath(); c.moveTo(1, -4); c.lineTo(7, -8); c.moveTo(1, 4); c.lineTo(7, 8); this.stroke(PALETTE.text, CONFIG.feedback.secondaryStroke, false);
    }
    if (demo && group === 3) {
      c.beginPath(); c.moveTo(-4, -3); c.lineTo(-14, 0); c.lineTo(-4, 3); this.stroke(PALETTE.playerAccent, CONFIG.feedback.silhouetteStroke, false);
    }
    if (demo && group === 4) {
      const distance = 11 + (demoTime * 20) % 9;
      c.beginPath(); c.moveTo(distance, 0); c.lineTo(distance + 3, 0); this.stroke(PALETTE.playerShot, CONFIG.feedback.secondaryStroke, false);
    }
    c.restore();
  }
}
