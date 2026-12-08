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
export interface PhaseBlob extends Pose {
  id: number; previous: Pose; vx: number; vy: number;
  targetSpeed: number; hp: number; killedAt: number; expiresAt: number; age: number;
}
export interface PhaseLauncher {
  mode: 'idle' | 'charging' | 'locked';
  angle: number; previousAngle: number; elapsed: number;
  charge: number; cooldown: number; grace: number; anchor: Vec;
}
export function sparkAt(spark: Spark, time: number): Pose {
  return { x: spark.previous.x + wrappedDelta(spark.previous.x, spark.x, CONFIG.arena.width) * time,
    y: spark.previous.y + wrappedDelta(spark.previous.y, spark.y, CONFIG.arena.height) * time,
    angle: spark.previous.angle + angleDelta(spark.previous.angle, spark.angle) * time };
}
export function orbAt(orb: Orb, time: number): Pose {
  return { x: mix(orb.previous.x, orb.x, time), y: mix(orb.previous.y, orb.y, time), angle: orb.angle };
}
export function blobAt(blob: PhaseBlob, time: number): Pose {
  return { x: mix(blob.previous.x, blob.x, time), y: mix(blob.previous.y, blob.y, time), angle: blob.angle };
}
function newCannon(): Cannon {
  return { angle: Math.PI / 2, previousAngle: Math.PI / 2, mode: 'tracking', elapsed: 0, remaining: 0, inhibit: CONFIG.cannon.spawnInhibit,
    pattern: 0, burstRemaining: 0, burstTimer: 0, burstAngle: 0 };
}
function newPhase(): PhaseLauncher {
  return { mode: 'idle', angle: Math.PI / 2, previousAngle: Math.PI / 2, elapsed: 0,
    charge: 0, cooldown: 0, grace: 0, anchor: { x: CONFIG.ship.spawnX, y: CONFIG.ship.spawnY } };
}
function approach(from: number, to: number, step: number): number { return from + Math.max(-step, Math.min(step, to - from)); }
function countdown(value: number, dt: number): number { return value - dt <= CONFIG.simulation.timerEpsilon ? 0 : value - dt; }

// This is part of the simulation, owned and stepped only by Game. Rendering and
// audio read its records. Its seeded random stream never services cosmetics.
export class Threats {
  cannon = newCannon();
  phase = newPhase();
  sparks: Spark[] = [];
  orbs: Orb[] = [];
  blobs: PhaseBlob[] = [];
  sparkSpeed: number = CONFIG.progression[0].sparkSpeed;
  private randomState: number = CONFIG.seed;
  private nextOrb = 0;
  private nextBlob = 0;

  reset(): void { this.randomState = CONFIG.seed; this.nextOrb = 0; this.nextBlob = 0; this.clear(); }
  clear(): void {
    this.sparks.length = 0; this.orbs.length = 0; this.blobs.length = 0;
    this.cannon = newCannon(); this.phase = newPhase();
  }
  resetPhase(ship: Vec): void {
    this.phase.mode = 'idle'; this.phase.elapsed = 0;
    this.phase.charge = 0; this.phase.cooldown = 0;
    this.phase.anchor = { x: ship.x, y: ship.y };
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
    this.phase.grace = first ? CONFIG.phaseBlob.firstGrace : 0;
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
    this.orbs.length = 0; this.blobs.length = 0;
    this.phase.mode = 'idle'; this.phase.elapsed = 0; this.phase.charge = 0; this.phase.cooldown = 0; this.phase.grace = 0;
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
  /** A counter-shot aborts the cannon charge without firing and forces full recovery. */
  shortCannon(): void {
    this.cannon.mode = 'recovery'; this.cannon.elapsed = 0; this.cannon.remaining = CONFIG.cannon.recovery;
    this.cannon.burstRemaining = 0;
  }

  private beginPhaseCharge(ship: Ship, events: GameEvent[]): void {
    const angle = wrap(Math.atan2(ship.y - CONFIG.castle.y, ship.x - CONFIG.castle.x), TAU);
    this.phase.mode = 'charging'; this.phase.elapsed = 0; this.phase.charge = 0;
    this.phase.angle = angle; this.phase.previousAngle = angle;
    events.push({ type: 'phase-charge', angle });
  }
  private isCamping(ship: Ship): boolean {
    const dist = Math.hypot(wrappedDelta(this.phase.anchor.x, ship.x, CONFIG.arena.width), wrappedDelta(this.phase.anchor.y, ship.y, CONFIG.arena.height));
    if (dist <= CONFIG.phaseBlob.campRadius) return true;
    // Also treat staying inside the cannon's line of sight with low lateral/orbital
    // speed (e.g. bobbing straight in-and-out along a lane) as camping.
    const rx = ship.x - CONFIG.castle.x; const ry = ship.y - CONFIG.castle.y;
    const r = Math.hypot(rx, ry) || 1;
    const shipBearing = Math.atan2(ry, rx);
    const inSight = Math.abs(angleDelta(this.cannon.angle, shipBearing)) <= CONFIG.phaseBlob.aimCone;
    const tangentialSpeed = Math.abs(rx * ship.vy - ry * ship.vx) / r;
    return inSight && tangentialSpeed < CONFIG.phaseBlob.evadeSpeed;
  }
  /** Rapid hits from a stationary or lane-camped spot siphon energy into the core's phase blob. */
  feedPhaseSpam(ship: Ship, events: GameEvent[], allowMoving = true): boolean {
    const phase = this.phase;
    if (phase.mode !== 'idle' || phase.cooldown > 0) return false;
    const camping = this.isCamping(ship);
    if (!camping && (!allowMoving || ship.protection > 0 || phase.grace > 0)) return false;
    phase.charge = Math.min(1, phase.charge + (camping ? CONFIG.phaseBlob.spamCampBoost : CONFIG.phaseBlob.spamHitBoost));
    if (phase.charge >= 1 - CONFIG.simulation.timerEpsilon) this.beginPhaseCharge(ship, events);
    return camping;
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

  advanceBlobs(dt: number, rings: readonly Ring[], ship: Ship, playable: boolean, events: GameEvent[]): void {
    for (const blob of this.blobs) {
      blob.previous = { x: blob.x, y: blob.y, angle: blob.angle };
      blob.killedAt = Infinity;
      // Gradually lose target speed over time while steering physically with
      // acceleration so player gunfire can knock it back and slow it down.
      blob.targetSpeed = Math.max(CONFIG.phaseBlob.minSpeed, blob.targetSpeed * Math.exp(-CONFIG.phaseBlob.drag * dt));
      if (playable) {
        const toShip = Math.atan2(ship.y - blob.y, ship.x - blob.x);
        const maxTurn = CONFIG.phaseBlob.homingTurnRate * dt;
        blob.angle = wrap(blob.angle + Math.max(-maxTurn, Math.min(maxTurn, angleDelta(blob.angle, toShip))), TAU);
        const desiredVx = Math.cos(blob.angle) * blob.targetSpeed;
        const desiredVy = Math.sin(blob.angle) * blob.targetSpeed;
        const dvx = desiredVx - blob.vx; const dvy = desiredVy - blob.vy;
        const dLen = Math.hypot(dvx, dvy);
        const maxDv = CONFIG.phaseBlob.homingAccel * dt;
        if (dLen > maxDv && dLen > 1e-9) { blob.vx += (dvx / dLen) * maxDv; blob.vy += (dvy / dLen) * maxDv; }
        else { blob.vx = desiredVx; blob.vy = desiredVy; }
      }
      blob.x += blob.vx * dt; blob.y += blob.vy * dt; blob.age += dt;
      const exit = arenaExitTime(blob.previous, blob);
      const lifeEnd = blob.age >= CONFIG.phaseBlob.lifetime ? Math.max(0, 1 - (blob.age - CONFIG.phaseBlob.lifetime) / dt) : Infinity;
      blob.expiresAt = Math.min(exit < 1 ? exit : Infinity, lifeEnd);
      const prevR = Math.hypot(blob.previous.x - CONFIG.castle.x, blob.previous.y - CONFIG.castle.y);
      const currR = Math.hypot(blob.x - CONFIG.castle.x, blob.y - CONFIG.castle.y);
      for (let r = 0; r < rings.length; r++) {
        const ring = rings[r];
        if (!ring) continue;
        const crossed = (prevR < ring.radius && currR >= ring.radius) || (prevR > ring.radius && currR <= ring.radius);
        if (!crossed || !ring.segments.some((segment) => segment.hp > 0)) continue;
        const hitAngle = Math.atan2(blob.y - CONFIG.castle.y, blob.x - CONFIG.castle.x);
        events.push({
          type: 'blob-pierce', ring: r,
          x: CONFIG.castle.x + Math.cos(hitAngle) * ring.radius,
          y: CONFIG.castle.y + Math.sin(hitAngle) * ring.radius,
        });
      }
    }
  }
  advancePhaseLauncher(dt: number, ship: Ship, playable: boolean, events: GameEvent[]): void {
    const phase = this.phase;
    phase.previousAngle = phase.angle;
    if (!playable) return;
    if (phase.mode === 'charging' || phase.mode === 'locked') {
      const lockAt = CONFIG.phaseBlob.warning - CONFIG.phaseBlob.lockedDuration;
      if (phase.mode === 'charging') {
        const target = Math.atan2(ship.y - CONFIG.castle.y, ship.x - CONFIG.castle.x);
        const trackDt = Math.min(dt, Math.max(0, lockAt - phase.elapsed));
        const maxTurn = CONFIG.phaseBlob.turnSpeed * trackDt;
        phase.angle = wrap(phase.angle + Math.max(-maxTurn, Math.min(maxTurn, angleDelta(phase.angle, target))), TAU);
      }
      phase.elapsed = Math.min(CONFIG.phaseBlob.warning, phase.elapsed + dt);
      if (CONFIG.phaseBlob.warning - phase.elapsed <= CONFIG.simulation.timerEpsilon) phase.elapsed = CONFIG.phaseBlob.warning;
      if (phase.elapsed >= lockAt - CONFIG.simulation.timerEpsilon) phase.mode = 'locked';
      if (phase.elapsed < CONFIG.phaseBlob.warning) return;
      const dx = Math.cos(phase.angle); const dy = Math.sin(phase.angle);
      const pose: Pose = {
        x: CONFIG.castle.x + dx * CONFIG.castle.barrelLength,
        y: CONFIG.castle.y + dy * CONFIG.castle.barrelLength,
        angle: phase.angle,
      };
      if (this.blobs.length < CONFIG.limits.phaseBlobs) {
        this.blobs.push({
          ...pose, id: this.nextBlob++, previous: { ...pose },
          vx: dx * CONFIG.phaseBlob.speed, vy: dy * CONFIG.phaseBlob.speed,
          targetSpeed: CONFIG.phaseBlob.speed, hp: CONFIG.phaseBlob.hp,
          killedAt: Infinity, expiresAt: Infinity, age: 0,
        });
      }
      events.push({ type: 'phase-fire', x: pose.x, y: pose.y, angle: phase.angle });
      phase.mode = 'idle'; phase.elapsed = 0; phase.charge = 0;
      phase.cooldown = CONFIG.phaseBlob.cooldown;
      return;
    }
    phase.grace = countdown(phase.grace, dt);
    phase.cooldown = countdown(phase.cooldown, dt);
    const dx = wrappedDelta(phase.anchor.x, ship.x, CONFIG.arena.width);
    const dy = wrappedDelta(phase.anchor.y, ship.y, CONFIG.arena.height);
    const dist = Math.hypot(dx, dy);
    const follow = 1 - Math.exp(-dt / CONFIG.phaseBlob.anchorTau);
    const maxLag = CONFIG.phaseBlob.campRadius * 2;
    const step = dist > maxLag ? (dist - maxLag) / dist : follow;
    phase.anchor.x = wrap(phase.anchor.x + dx * step, CONFIG.arena.width);
    phase.anchor.y = wrap(phase.anchor.y + dy * step, CONFIG.arena.height);
    if (phase.cooldown > 0 || !this.isCamping(ship)) {
      phase.charge = Math.max(0, phase.charge - CONFIG.phaseBlob.drainRate * dt);
      return;
    }
    // Passive idle buildup waits for spawn protection and Round 1 onboarding grace,
    // while active stationary fire-spam still charges via feedPhaseSpam().
    if (ship.protection > 0 || phase.grace > 0) return;
    phase.charge = Math.min(1, phase.charge + dt / CONFIG.phaseBlob.campBuildTime);
    if (phase.charge >= 1 - CONFIG.simulation.timerEpsilon) this.beginPhaseCharge(ship, events);
  }
  finishBlobs(events: GameEvent[]): void {
    this.blobs = this.blobs.filter((blob) => {
      if (Number.isFinite(blob.killedAt)) return false;
      const inBounds = blob.x >= 0 && blob.x <= CONFIG.arena.width && blob.y >= 0 && blob.y <= CONFIG.arena.height;
      const expired = blob.age >= CONFIG.phaseBlob.lifetime;
      if (expired && inBounds) events.push({ type: 'blob-dissipate', x: blob.x, y: blob.y });
      return inBounds && !expired;
    });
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
      const wasCharging = cannon.mode === 'charging';
      if (wasCharging) track(Math.min(dt, Math.max(0, lockAt - cannon.elapsed)));
      cannon.elapsed = Math.min(CONFIG.cannon.charge, cannon.elapsed + dt);
      if (CONFIG.cannon.charge - cannon.elapsed <= CONFIG.simulation.timerEpsilon) cannon.elapsed = CONFIG.cannon.charge;
      if (cannon.elapsed >= lockAt - CONFIG.simulation.timerEpsilon) {
        cannon.mode = 'locked';
        if (wasCharging) events.push({ type: 'cannon-lock' });
      }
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
