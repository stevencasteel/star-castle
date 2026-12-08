import { CONFIG, TAU } from './config';
import { angleDelta, clampSpeed, mix, wrap, wrappedDelta, WRAP_STEPS } from './math';
import type { Pose, Vec } from './math';
import { arenaExitTime, cannonRay, clearCastleRay, sweepCastle } from './geometry';
import type { Contact } from './geometry';
import type { GameEvent, Ring, Ship } from './game';

export interface Cannon {
  angle: number; previousAngle: number; mode: 'tracking' | 'charging' | 'locked' | 'recovery';
  elapsed: number; remaining: number; inhibit: number;
  /** 0 single orb, 1 two-shot burst, 2 three-way spread; fixed when a charge begins. */
  pattern: number; burstRemaining: number; burstTimer: number; burstAngle: number;
}
export interface Spark extends Pose {
  id: number; previous: Pose; vx: number; vy: number; turnVelocity: number;
  mode: 'attached' | 'pursuing'; ring: number; mountAngle: number;
  remaining: number; replacementWait: number; warning: boolean; detachedAge: number; killedAt: number;
}
export interface Orb extends Pose {
  id: number; previous: Pose; vx: number; vy: number; expiresAt: number; absorbed: Contact | undefined;
}
export interface Strike {
  id: number; x: number; y: number;
  warning: number; active: number;
  /** Sub-tick activation/expiry fractions for exact swept collision with the ship. */
  activatesAt: number; expiresAt: number;
}
export function sparkAt(spark: Spark, time: number): Pose {
  return { x: spark.previous.x + wrappedDelta(spark.previous.x, spark.x, CONFIG.arena.width) * time,
    y: spark.previous.y + wrappedDelta(spark.previous.y, spark.y, CONFIG.arena.height) * time,
    angle: spark.previous.angle + angleDelta(spark.previous.angle, spark.angle) * time };
}
export function orbAt(orb: Orb, time: number): Pose {
  return { x: mix(orb.previous.x, orb.x, time), y: mix(orb.previous.y, orb.y, time), angle: orb.angle };
}
function newCannon(): Cannon {
  return { angle: Math.PI / 2, previousAngle: Math.PI / 2, mode: 'tracking', elapsed: 0, remaining: 0, inhibit: CONFIG.cannon.spawnInhibit,
    pattern: 0, burstRemaining: 0, burstTimer: 0, burstAngle: 0 };
}
function approach(from: number, to: number, step: number): number { return from + Math.max(-step, Math.min(step, to - from)); }
function countdown(value: number, dt: number): number { return value - dt <= CONFIG.simulation.timerEpsilon ? 0 : value - dt; }

// This is part of the simulation, owned and stepped only by Game. Rendering and
// audio read its records. Its seeded random stream never services cosmetics.
export class Threats {
  cannon = newCannon();
  sparks: Spark[] = [];
  orbs: Orb[] = [];
  strikes: Strike[] = [];
  lockAnchor: Vec = { x: CONFIG.ship.spawnX, y: CONFIG.ship.spawnY };
  lockProgress = 0;
  lockCooldown = 0;
  lockGrace = 0;
  sparkSpeed: number = CONFIG.progression[0].sparkSpeed;
  private randomState: number = CONFIG.seed;
  private nextOrb = 0;
  private nextStrike = 0;

  reset(): void { this.randomState = CONFIG.seed; this.nextOrb = 0; this.nextStrike = 0; this.clear(); }
  clear(): void {
    this.sparks.length = 0; this.orbs.length = 0; this.strikes.length = 0;
    this.lockProgress = 0; this.lockCooldown = 0; this.lockGrace = 0;
    this.cannon = newCannon();
  }
  resetLock(ship: Vec): void {
    this.lockAnchor = { x: ship.x, y: ship.y };
    this.lockProgress = 0; this.lockCooldown = 0;
  }
  private random(): number {
    let value = this.randomState;
    value ^= value << 13; value ^= value >>> 17; value ^= value << 5;
    this.randomState = value >>> 0;
    return this.randomState / 0x100000000;
  }
  castle(rings: readonly Ring[], first: boolean, sparkSpeed: number, sparkCount = 3): void {
    this.clear();
    this.sparkSpeed = sparkSpeed;
    this.lockGrace = first ? CONFIG.lock.firstGrace : 0;
    const delays = first ? CONFIG.spark.firstDelays : CONFIG.spark.laterDelays;
    const count = Math.min(CONFIG.limits.sparks, sparkCount);
    // Extra sparks beyond the authored three launch later, staggered 2 s apart.
    this.sparks = Array.from({ length: count }, (_, id) => this.attach(id, rings, delays[id] ?? CONFIG.spark.laterDelays[2] + (id - 2) * 2));
  }
  private attach(id: number, rings: readonly Ring[], delay: number, avoid?: Ship): Spark {
    const ringIndex = id % rings.length;
    const ring = rings[ringIndex];
    const sectors = ring?.segments.flatMap((segment, index) => segment.hp > 0 ? [index] : []) ?? [];
    const choice = this.random();
    const sector = sectors[Math.floor(choice * sectors.length)] ?? Math.floor(choice * CONFIG.castle.sectors);
    const radius = (ring?.radius ?? CONFIG.castle.ringRadii[0]) + CONFIG.spark.attachmentOffset;
    const candidate = (at: number): Spark => {
      const mountAngle = (at + 0.5) * TAU / CONFIG.castle.sectors;
      const angle = (ring?.angle ?? 0) + mountAngle;
      const pose = { x: CONFIG.castle.x + Math.cos(angle) * radius, y: CONFIG.castle.y + Math.sin(angle) * radius, angle };
      return { ...pose, previous: { ...pose }, id,
        vx: -(pose.y - CONFIG.castle.y) * (ring?.speed ?? 0), vy: (pose.x - CONFIG.castle.x) * (ring?.speed ?? 0), turnVelocity: 0,
        mode: 'attached', ring: ringIndex, mountAngle, remaining: delay, replacementWait: 0, warning: false, detachedAge: Infinity, killedAt: Infinity };
    };
    let best = candidate(sector);
    if (!avoid || this.safeToDetach(best, avoid)) return best;
    const separation = (spark: Spark): number => Math.hypot(wrappedDelta(avoid.x, spark.x, CONFIG.arena.width), wrappedDelta(avoid.y, spark.y, CONFIG.arena.height));
    // A replacement is already collidable while attached. Prefer another live
    // mount, then an empty sector bearing, over spawning it into the ship's path.
    const order = [...sectors, ...Array.from({ length: CONFIG.castle.sectors }, (_, index) => (sector + index + 1) % CONFIG.castle.sectors)];
    for (const at of new Set(order)) {
      const alternative = candidate(at);
      if (this.safeToDetach(alternative, avoid)) return alternative;
      if (separation(alternative) > separation(best)) best = alternative;
    }
    return best;
  }
  death(rings: readonly Ring[]): void {
    this.orbs.length = 0; this.strikes.length = 0;
    this.lockProgress = 0; this.lockCooldown = 0; this.lockGrace = 0;
    this.cannon.mode = 'tracking'; this.cannon.elapsed = 0; this.cannon.remaining = 0;
    this.cannon.inhibit = CONFIG.cannon.spawnInhibit; this.cannon.burstRemaining = 0;
    this.cannon.previousAngle = this.cannon.angle;
    this.sparks = this.sparks.map((spark) => {
      const replacementWait = Number.isFinite(spark.killedAt) ? CONFIG.spark.replacementDelay : spark.replacementWait;
      const attached = this.attach(spark.id, rings, Math.max(replacementWait, CONFIG.spark.laterDelays[spark.id] ?? CONFIG.spark.laterDelays[2] + (spark.id - 2) * 2));
      attached.replacementWait = replacementWait;
      return attached;
    });
  }
  spawn(): void { this.cannon.inhibit = CONFIG.cannon.spawnInhibit; }
  /** A counter-shot aborts the charge without firing and forces full recovery. */
  shortCannon(): void {
    this.cannon.mode = 'recovery'; this.cannon.elapsed = 0; this.cannon.remaining = CONFIG.cannon.recovery;
    this.cannon.burstRemaining = 0;
  }

  advanceSparks(dt: number, rings: readonly Ring[], ship: Ship, playable: boolean): void {
    this.cannon.previousAngle = this.cannon.angle;
    for (const spark of this.sparks) {
      spark.previous = { x: spark.x, y: spark.y, angle: spark.angle }; spark.killedAt = Infinity;
      if (spark.mode === 'attached') {
        const ring = rings[spark.ring]; if (!ring) continue;
        spark.angle = wrap(ring.angle + spark.mountAngle, TAU);
        const radius = ring.radius + CONFIG.spark.attachmentOffset;
        spark.x = CONFIG.castle.x + Math.cos(spark.angle) * radius;
        spark.y = CONFIG.castle.y + Math.sin(spark.angle) * radius;
        spark.vx = -(spark.y - CONFIG.castle.y) * ring.speed; spark.vy = (spark.x - CONFIG.castle.x) * ring.speed;
      } else if (playable) {
        const dx = wrappedDelta(spark.x, ship.x, CONFIG.arena.width);
        const dy = wrappedDelta(spark.y, ship.y, CONFIG.arena.height);
        const distance = Math.hypot(dx, dy);
        let bearing = Math.atan2(dy, dx);
        // Smoothly arc around the ship's forward firing cone at mid-to-long range
        // so sparks flank a stationary shooter instead of flying into its muzzle.
        if (distance > CONFIG.spark.flankDistance) {
          const fromShip = Math.atan2(-dy, -dx);
          const coneBlend = Math.max(0, 1 - Math.abs(angleDelta(ship.angle, fromShip)) / CONFIG.spark.flankCone);
          if (coneBlend > 0) {
            const rangeBlend = Math.min(1, (distance - CONFIG.spark.flankDistance) / 60);
            const side = spark.id % 2 === 0 ? 1 : -1;
            bearing = wrap(bearing + side * CONFIG.spark.flankAngle * coneBlend * rangeBlend, TAU);
          }
        }
        const error = angleDelta(spark.angle, bearing);
        const desired = Math.sign(error) * Math.min(CONFIG.spark.turnSpeed, Math.sqrt(2 * CONFIG.spark.turnAcceleration * Math.abs(error)));
        spark.turnVelocity = approach(spark.turnVelocity, desired, CONFIG.spark.turnAcceleration * dt);
        spark.angle = wrap(spark.angle + spark.turnVelocity * dt, TAU);
        spark.vx += Math.cos(spark.angle) * CONFIG.spark.acceleration * dt;
        spark.vy += Math.sin(spark.angle) * CONFIG.spark.acceleration * dt;
        clampSpeed(spark, this.sparkSpeed);
        spark.x = wrap(spark.x + spark.vx * dt, CONFIG.arena.width);
        spark.y = wrap(spark.y + spark.vy * dt, CONFIG.arena.height);
        spark.detachedAge += dt;
      }
    }
  }
  private safeToDetach(spark: Spark, ship: Ship): boolean {
    const dx = wrappedDelta(ship.x, spark.x, CONFIG.arena.width);
    const dy = wrappedDelta(ship.y, spark.y, CONFIG.arena.height);
    if (Math.hypot(dx, dy) < CONFIG.spark.safetySeparation) return false;
    // Check all neighbouring images: a closest approach can cross a torus seam
    // during the prediction interval even when the current nearest image differs.
    const vx = spark.vx - ship.vx; const vy = spark.vy - ship.vy;
    for (const sx of WRAP_STEPS) for (const sy of WRAP_STEPS) {
      const x = dx + sx * CONFIG.arena.width; const y = dy + sy * CONFIG.arena.height;
      const t = Math.max(0, Math.min(CONFIG.spark.safetyHorizon, -(x * vx + y * vy) / (vx * vx + vy * vy || 1)));
      if (Math.hypot(x + vx * t, y + vy * t) < CONFIG.spark.safetyApproach) return false;
    }
    return true;
  }
  finishSparks(dt: number, rings: readonly Ring[], ship: Ship, playable: boolean, events: GameEvent[]): void {
    this.sparks = this.sparks.map((spark) => {
      if (Number.isFinite(spark.killedAt)) {
        const attached = this.attach(spark.id, rings, CONFIG.spark.replacementDelay, playable ? ship : undefined);
        attached.replacementWait = CONFIG.spark.replacementDelay;
        return attached;
      }
      if (spark.mode !== 'attached' || !playable) return spark;
      spark.remaining = countdown(spark.remaining, dt);
      spark.replacementWait = countdown(spark.replacementWait, dt);
      // Start at most one tick early so the visible warning is never shortened.
      if (!spark.warning && spark.remaining <= CONFIG.spark.warning + dt) {
        spark.warning = true; events.push({ type: 'spark-warning', x: spark.x, y: spark.y });
      }
      if (spark.remaining > 0) return spark;
      if (!this.safeToDetach(spark, ship)) {
        spark.remaining = CONFIG.spark.safetyDefer; spark.warning = false; return spark;
      }
      spark.mode = 'pursuing'; spark.warning = false; spark.detachedAge = 0; spark.turnVelocity = 0;
      // Keep the attachment's tangential velocity; accelerate from this modest
      // release speed along the visible outward heading, with no aim snap.
      events.push({ type: 'spark-detach', x: spark.x, y: spark.y });
      return spark;
    });
  }

  advanceStrikes(dt: number, ship: Ship, playable: boolean, events: GameEvent[]): void {
    for (const strike of this.strikes) {
      if (strike.warning > 0) {
        const next = strike.warning - dt;
        if (next <= CONFIG.simulation.timerEpsilon) {
          strike.activatesAt = Math.max(0, Math.min(1, strike.warning / dt));
          const overflow = Math.max(0, dt - strike.warning);
          strike.warning = 0;
          strike.active = Math.max(0, CONFIG.lock.activeDuration - overflow);
          strike.expiresAt = strike.active <= CONFIG.simulation.timerEpsilon ? 1 : Infinity;
          events.push({ type: 'lock-blast', x: strike.x, y: strike.y });
        } else {
          strike.warning = next; strike.activatesAt = Infinity; strike.expiresAt = Infinity;
        }
      } else {
        strike.activatesAt = 0;
        const next = strike.active - dt;
        if (next <= CONFIG.simulation.timerEpsilon) {
          strike.expiresAt = Math.max(0, Math.min(1, strike.active / dt));
          strike.active = 0;
        } else {
          strike.active = next; strike.expiresAt = Infinity;
        }
      }
    }
    if (!playable) return;
    this.lockGrace = countdown(this.lockGrace, dt);
    this.lockCooldown = countdown(this.lockCooldown, dt);
    if (ship.protection > 0 || this.lockGrace > 0) {
      this.lockAnchor = { x: ship.x, y: ship.y }; this.lockProgress = 0;
      return;
    }
    const dx = wrappedDelta(this.lockAnchor.x, ship.x, CONFIG.arena.width);
    const dy = wrappedDelta(this.lockAnchor.y, ship.y, CONFIG.arena.height);
    const dist = Math.hypot(dx, dy);
    const follow = 1 - Math.exp(-dt / CONFIG.lock.anchorTau);
    this.lockAnchor.x = wrap(this.lockAnchor.x + dx * follow, CONFIG.arena.width);
    this.lockAnchor.y = wrap(this.lockAnchor.y + dy * follow, CONFIG.arena.height);
    if (this.lockCooldown > 0) {
      this.lockProgress = Math.max(0, this.lockProgress - CONFIG.lock.drainRate * dt);
      return;
    }
    if (dist <= CONFIG.lock.radius) {
      this.lockProgress = Math.min(1, this.lockProgress + dt / CONFIG.lock.buildTime);
      if (this.lockProgress >= 1 - CONFIG.simulation.timerEpsilon) {
        this.lockProgress = 0; this.lockCooldown = CONFIG.lock.cooldown;
        this.strikes.push({
          id: this.nextStrike++, x: ship.x, y: ship.y,
          warning: CONFIG.lock.warning, active: 0,
          activatesAt: Infinity, expiresAt: Infinity,
        });
        events.push({ type: 'lock-drop', x: ship.x, y: ship.y });
      }
    } else {
      this.lockProgress = Math.max(0, this.lockProgress - CONFIG.lock.drainRate * dt);
    }
  }
  finishStrikes(): void {
    this.strikes = this.strikes.filter((strike) => strike.warning > 0 || strike.active > 0);
  }

  advanceOrbs(dt: number, rings: readonly Ring[]): void {
    for (const orb of this.orbs) {
      orb.previous = { x: orb.x, y: orb.y, angle: orb.angle };
      orb.x += orb.vx * dt; orb.y += orb.vy * dt;
      const exit = arenaExitTime(orb.previous, orb);
      orb.expiresAt = exit < 1 ? exit : Infinity;
      const end = orbAt(orb, exit);
      const hit = sweepCastle(rings, orb.previous, end, CONFIG.cannon.orbRadius, 0, exit, false);
      orb.absorbed = hit ? { ...hit, time: hit.time * exit } : undefined;
      if (orb.absorbed) orb.expiresAt = orb.absorbed.time;
    }
  }
  finishOrbs(events: GameEvent[]): void {
    this.orbs = this.orbs.filter((orb) => {
      if (orb.absorbed) events.push({ type: 'orb-absorbed', x: orb.absorbed.point.x, y: orb.absorbed.point.y });
      return !orb.absorbed && orb.x >= 0 && orb.x <= CONFIG.arena.width && orb.y >= 0 && orb.y <= CONFIG.arena.height;
    });
  }
  /** Launch one orb along an angle if its radius-aware path is clear. */
  private launch(angle: number, rings: readonly Ring[]): boolean {
    const ray = cannonRay(angle);
    if (!clearCastleRay(rings, ray.from, ray.to, CONFIG.cannon.orbRadius) || this.orbs.length >= CONFIG.limits.enemyShots) return false;
    const pose = { ...ray.from, angle };
    this.orbs.push({ ...pose, id: this.nextOrb++, previous: { ...pose },
      vx: Math.cos(angle) * CONFIG.cannon.orbSpeed, vy: Math.sin(angle) * CONFIG.cannon.orbSpeed, expiresAt: Infinity, absorbed: undefined });
    return true;
  }
  advanceCannon(dt: number, rings: readonly Ring[], ship: Ship, events: GameEvent[], pattern = 0, lead = false): void {
    const cannon = this.cannon;
    let targetX = ship.x; let targetY = ship.y;
    if (lead) {
      const dist = Math.hypot(ship.x - CONFIG.castle.x, ship.y - CONFIG.castle.y);
      const flight = Math.min(CONFIG.cannon.leadMaxTime, Math.max(0, dist - CONFIG.castle.barrelLength) / CONFIG.cannon.orbSpeed);
      targetX += ship.vx * flight * CONFIG.cannon.leadFactor;
      targetY += ship.vy * flight * CONFIG.cannon.leadFactor;
    }
    const target = Math.atan2(targetY - CONFIG.castle.y, targetX - CONFIG.castle.x);
    const track = (duration: number): void => {
      cannon.angle = wrap(cannon.angle + Math.max(-CONFIG.cannon.turnSpeed * duration, Math.min(CONFIG.cannon.turnSpeed * duration, angleDelta(cannon.angle, target))), TAU);
    };
    cannon.inhibit = countdown(cannon.inhibit, dt);
    let tracked = false;
    if (cannon.mode === 'recovery') {
      // Burst follow-ups fire down the same committed line, no re-aim.
      if (cannon.burstRemaining > 0) {
        cannon.burstTimer -= dt;
        if (cannon.burstTimer <= 0) {
          cannon.burstRemaining--; cannon.burstTimer = CONFIG.cannon.burstGap;
          const ray = cannonRay(cannon.burstAngle);
          if (this.launch(cannon.burstAngle, rings)) events.push({ type: 'cannon-fire', ...ray.from, angle: cannon.burstAngle });
          else events.push({ type: 'cannon-blocked', ...ray.from, angle: cannon.burstAngle });
        }
        return;
      }
      track(dt); cannon.remaining = countdown(cannon.remaining, dt);
      if (cannon.remaining > 0) return;
      cannon.mode = 'tracking'; tracked = true;
    }
    if (cannon.mode === 'charging' || cannon.mode === 'locked') {
      const lockAt = CONFIG.cannon.charge - CONFIG.cannon.lockedDuration;
      if (cannon.mode === 'charging') track(Math.min(dt, Math.max(0, lockAt - cannon.elapsed)));
      cannon.elapsed = Math.min(CONFIG.cannon.charge, cannon.elapsed + dt);
      if (CONFIG.cannon.charge - cannon.elapsed <= CONFIG.simulation.timerEpsilon) cannon.elapsed = CONFIG.cannon.charge;
      if (cannon.elapsed >= lockAt - CONFIG.simulation.timerEpsilon) cannon.mode = 'locked';
      if (cannon.elapsed < CONFIG.cannon.charge) return;
      const ray = cannonRay(cannon.angle);
      const angles = cannon.pattern === 2 ? [cannon.angle, cannon.angle - CONFIG.cannon.spreadAngle, cannon.angle + CONFIG.cannon.spreadAngle] : [cannon.angle];
      let fired = false;
      for (const angle of angles) fired = this.launch(angle, rings) || fired;
      if (fired) events.push({ type: 'cannon-fire', ...ray.from, angle: cannon.angle });
      else events.push({ type: 'cannon-blocked', ...ray.from, angle: cannon.angle });
      cannon.mode = 'recovery'; cannon.remaining = CONFIG.cannon.recovery; cannon.elapsed = 0;
      if (fired && cannon.pattern === 1) { cannon.burstRemaining = 1; cannon.burstTimer = CONFIG.cannon.burstGap; cannon.burstAngle = cannon.angle; }
      return;
    }
    if (!tracked) track(dt);
    if (cannon.inhibit > 0 || Math.abs(angleDelta(cannon.angle, target)) > CONFIG.cannon.aimTolerance) return;
    const ray = cannonRay(cannon.angle);
    if (!clearCastleRay(rings, ray.from, ray.to, CONFIG.cannon.orbRadius)) return;
    cannon.mode = 'charging'; cannon.elapsed = 0; cannon.pattern = pattern;
    events.push({ type: 'cannon-charge' });
  }
}
