import { CONFIG, TAU, roundParameters } from './config';
import type { InputSnapshot } from './input';
import { angleDelta, clampSpeed, mix, wrap, WRAP_STEPS } from './math';
import type { Pose, Vec } from './math';
import { arenaExitTime, hullOverlapsAnnulus, hullSeparationDistance, sectorAlive, splitWrappedPath, sweepCastle, sweepCircles, sweepHullCircle } from './geometry';
import type { Contact } from './geometry';
import { Threats, sparkAt, orbAt, blobAt } from './threats';
import type { PhaseBlob, Spark } from './threats';
import { safestSpawn } from './spawn';

export interface Ship extends Pose {
  previous: Pose; vx: number; vy: number; protection: number;
  thrusting: boolean; braking: boolean; stun: number; zapCooldown: number;
  boostCooldown: number; boostTimer: number;
}
export interface Shot {
  id: number; x: number; y: number; previousX: number; previousY: number;
  vx: number; vy: number; angle: number; ricochet: boolean; life: number;
  ignore?: { ring: number; sector: number };
}
export interface Segment { hp: number; destroyedAt: number; lastHit: number; }
export interface Ring {
  radius: number; angle: number; previousAngle: number; speed: number; baseSpeed: number;
  segments: Segment[]; rebuild: 'solid' | 'warning' | 'pending'; warning: number; pendingTime: number;
}
interface Impact { x: number; y: number; nx: number; ny: number; vx: number; vy: number; }
export type GameEvent =
  | { type: 'fire'; x: number; y: number; angle: number }
  | { type: 'boost'; x: number; y: number; angle: number }
  | { type: 'phase-charge'; angle: number }
  | { type: 'phase-fire'; x: number; y: number; angle: number }
  | { type: 'phase-absorb' | 'blob-dissipate' | 'blob-kill' | 'ricochet-hit'; x: number; y: number }
  | { type: 'blob-hit'; x: number; y: number; hp: number }
  | { type: 'blob-pierce'; ring: number; x: number; y: number }
  | { type: 'reset' | 'spawn' | 'clear-input' }
  | ({ type: 'shield-hit' | 'segment-break'; ring: number; sector: number; tangentialX: number; tangentialY: number; siphoned: boolean } & Impact)
  | { type: 'rebuild-start' | 'rebuild-pending' | 'rebuilt'; ring: number }
  | { type: 'core-hit'; x: number; y: number; damage: number; counter: boolean }
  | { type: 'phase'; phase: number }
  | { type: 'zap'; x: number; y: number }
  | { type: 'discharge'; ring: number; x: number; y: number }
  | { type: 'game-over'; round: number }
  | { type: 'reverse-warning' | 'reverse' }
  | { type: 'segment-heal'; ring: number; sector: number }
  | { type: 'life-gain'; index: number }
  | { type: 'round-start'; round: number }
  | { type: 'cannon-charge' | 'cannon-lock' }
  | { type: 'cannon-fire' | 'cannon-blocked'; x: number; y: number; angle: number }
  | { type: 'orb-absorbed' | 'spark-warning' | 'spark-detach' | 'spark-kill'; x: number; y: number }
  | { type: 'death'; x: number; y: number; angle: number; lifeIndex: number }
  | { type: 'castle-kill'; arcs: { radius: number; angle: number; speed: number; ring: number }[] };
interface ShotHit extends Contact { spark?: Spark; blob?: PhaseBlob; }
interface ShotCandidate { shot: Shot; hit: ShotHit; }

/** Thrust/brake authority while zapped: none during the hard short, partial while sputtering. */
export function thrustAuthority(stun: number): number {
  if (stun <= 0) return 1;
  return stun > CONFIG.zap.duration - CONFIG.zap.hardLockout ? 0 : CONFIG.zap.sputter;
}
/** Reactor phase from remaining core health: 0 intact, 1 strained, 2 critical. */
export function reactorPhase(health: number): number {
  const [strained = 5, critical = 2] = CONFIG.castle.phaseThresholds;
  return health <= critical ? 2 : health <= strained ? 1 : 0;
}

export class Game {
  ship: Ship;
  rings: Ring[] = [];
  shots: Shot[] = [];
  events: GameEvent[] = [];
  readonly threats = new Threats();
  coreHealth: number = CONFIG.castle.coreHealth;
  lives: number = CONFIG.lives.initial;
  round = 1;
  clears = 0;
  time = 0;
  state: 'playing' | 'respawning' | 'castle-destroyed' = 'playing';
  transition = 0;
  private cooldown = 0;
  private bufferedFire = -1;
  private nextShot = 0;
  private coreHit = false;
  /** Time until the next critical-phase ring reversal; warning fires first. */
  reverseTimer: number = CONFIG.castle.reverseInterval;
  reverseWarned = false;

  get playable(): boolean { return this.state === 'playing'; }
  get castleAlive(): boolean { return this.state !== 'castle-destroyed'; }

  constructor() { this.ship = this.createShip(); this.reset(); }

  private createShip(transform: Pose = { x: CONFIG.ship.spawnX, y: CONFIG.ship.spawnY, angle: CONFIG.ship.spawnAngle }): Ship {
    return {
      ...transform, previous: { ...transform }, vx: 0, vy: 0,
      protection: CONFIG.ship.protection, thrusting: false, braking: false, stun: 0, zapCooldown: 0,
      boostCooldown: 0, boostTimer: 0,
    };
  }
  private createCastle(): void {
    const parameters = roundParameters(this.round);
    this.rings = CONFIG.castle.ringRadii.map((radius, index) => {
      const angle = CONFIG.castle.offsets[index] ?? 0;
      const speed = parameters.ringSpeeds[index] ?? 0;
      return { radius, angle, previousAngle: angle, speed, baseSpeed: speed,
        segments: Array.from({ length: CONFIG.castle.sectors }, () => ({ hp: CONFIG.castle.segmentHealth, destroyedAt: Infinity, lastHit: 0 })),
        rebuild: 'solid', warning: 0, pendingTime: 0 };
    });
    this.coreHealth = CONFIG.castle.coreHealth;
    this.reverseTimer = CONFIG.castle.reverseInterval; this.reverseWarned = false;
    this.threats.castle(this.rings, this.round === 1, parameters.sparkSpeed, parameters.sparks);
  }
  reset(): void {
    this.lives = CONFIG.lives.initial; this.round = 1; this.clears = 0; this.time = 0;
    this.threats.reset(); this.ship = this.createShip(); this.createCastle();
    this.threats.resetPhase(this.ship);
    this.shots.length = 0; this.events.length = 0; this.events.push({ type: 'reset' });
    this.cooldown = 0; this.bufferedFire = -1; this.nextShot = 0;
    this.state = 'playing'; this.transition = 0; this.coreHit = false;
  }
  private spawn(): void {
    this.threats.spawn();
    this.ship = this.createShip(safestSpawn(this.rings, this.threats));
    this.threats.resetPhase(this.ship);
    this.state = 'playing'; this.cooldown = 0;
    this.clearFireBuffer(); this.events.push({ type: 'spawn' }, { type: 'clear-input' });
  }

  update(dt: number, input: InputSnapshot): void {
    this.time += dt; this.coreHit = false;
    if (!this.playable) {
      this.clearFireBuffer(); this.ship.thrusting = false;
      this.transition = this.transition - dt <= CONFIG.simulation.timerEpsilon ? 0 : this.transition - dt;
      if (this.transition === 0) {
        if (this.lives === 0) { this.reset(); return; }
        if (this.state === 'castle-destroyed') { this.round++; this.createCastle(); this.events.push({ type: 'round-start', round: this.round }); }
        this.spawn();
        // Released taps from an unplayable tick cannot become spawn actions.
        input = { ...input, firePressed: false, boostPressed: false };
      }
    }
    if (!this.castleAlive) return;
    for (const ring of this.rings) {
      ring.previousAngle = ring.angle; ring.angle = wrap(ring.angle + ring.speed * dt, TAU);
      for (const segment of ring.segments) segment.destroyedAt = segment.hp > 0 ? Infinity : -Infinity;
    }
    this.threats.advanceSparks(dt, this.rings, this.ship, this.playable);
    this.threats.advanceBlobs(dt, this.rings, this.ship, this.playable, this.events);
    // Existing bullets resolve chronologically. Destruction timestamps then let
    // the ship sweep see which arcs, sparks, and blobs still existed at contact.
    this.advanceShots(dt);
    this.threats.advanceOrbs(dt, this.rings);
    this.threats.advancePhaseLauncher(dt, this.ship, this.playable, this.events);
    let died = false;
    if (this.playable) {
      died = this.moveShip(dt, input);
      if (!died) this.fire(dt, input);
    }
    this.finishOutcomes(died);
    if (this.castleAlive) {
      this.updateRebuilds(dt);
      if (!died) this.threats.finishSparks(dt, this.rings, this.ship, this.playable, this.events);
      this.threats.finishOrbs(this.events);
      this.threats.finishBlobs(this.events);
      if (this.playable) {
        this.threats.advanceCannon(dt, this.rings, this.ship, this.events,
          Math.min(reactorPhase(this.coreHealth), this.round - 1),
          this.round >= CONFIG.cannon.leadFromRound);
      }
      this.updateReversal(dt);
      this.updateHealing();
    }
  }

  private moveShip(dt: number, input: InputSnapshot): boolean {
    const ship = this.ship;
    ship.previous = { x: ship.x, y: ship.y, angle: ship.angle };
    const targetAngle = ship.angle + (Number(input.right) - Number(input.left)) * CONFIG.ship.turnSpeed * dt;
    ship.stun = ship.stun - dt <= CONFIG.simulation.timerEpsilon ? 0 : ship.stun - dt;
    ship.zapCooldown = Math.max(0, ship.zapCooldown - dt);
    ship.boostCooldown = Math.max(0, ship.boostCooldown - dt);
    ship.boostTimer = Math.max(0, ship.boostTimer - dt);
    const authority = thrustAuthority(ship.stun);
    if (input.boostPressed && ship.boostCooldown <= 0 && ship.stun <= 0) {
      ship.boostCooldown = CONFIG.boost.cooldown;
      ship.boostTimer = CONFIG.boost.decay;
      ship.vx += Math.cos(targetAngle) * CONFIG.boost.impulse;
      ship.vy += Math.sin(targetAngle) * CONFIG.boost.impulse;
      this.events.push({ type: 'boost', x: ship.x, y: ship.y, angle: targetAngle });
    }
    // Reactor gravity well (Round 2+): gentle orbital pull outside the rings,
    // strictly zero inside innerRadius so inner-face zaps never pull core-ward.
    if (this.round >= CONFIG.gravity.fromRound && ship.protection <= 0) {
      const gx = CONFIG.castle.x - ship.x; const gy = CONFIG.castle.y - ship.y;
      const gr = Math.hypot(gx, gy);
      if (gr > CONFIG.gravity.innerRadius && gr < CONFIG.gravity.outerRadius) {
        const innerFade = Math.min(1, (gr - CONFIG.gravity.innerRadius) / CONFIG.gravity.fadeBand);
        const outerFade = Math.min(1, (CONFIG.gravity.outerRadius - gr) / CONFIG.gravity.fadeBand);
        const pull = (CONFIG.gravity.phaseStrength[reactorPhase(this.coreHealth)] ?? CONFIG.gravity.phaseStrength[0]) * innerFade * outerFade;
        ship.vx += (gx / gr) * pull * dt;
        ship.vy += (gy / gr) * pull * dt;
      }
    }
    ship.thrusting = input.thrust && authority > 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(targetAngle) * CONFIG.ship.acceleration * authority * dt;
      ship.vy += Math.sin(targetAngle) * CONFIG.ship.acceleration * authority * dt;
    }
    // Retro brake bleeds velocity along its own direction, independent of the
    // nose, so the ship can hold position on a firing lane without turning.
    const moving = Math.hypot(ship.vx, ship.vy);
    ship.braking = input.brake && authority > 0 && moving > 0;
    if (ship.braking) {
      const scale = Math.max(0, moving - CONFIG.ship.brake * authority * dt) / moving;
      ship.vx *= scale; ship.vy *= scale;
    }
    const boostFactor = ship.boostTimer > 0 ? ship.boostTimer / CONFIG.boost.decay : 0;
    clampSpeed(ship, CONFIG.ship.speedCap + (CONFIG.boost.speedCap - CONFIG.ship.speedCap) * boostFactor);
    let cursor = 0;
    let heading = targetAngle;
    let transportX = 0; let transportY = 0;
    for (let iteration = 0; iteration < CONFIG.collision.maxSlideContacts && cursor < 1; iteration++) {
      const from = { x: ship.x, y: ship.y, angle: ship.angle };
      const remaining = dt * (1 - cursor);
      const to = { x: ship.x + (ship.vx + transportX) * remaining, y: ship.y + (ship.vy + transportY) * remaining, angle: heading };
      let collision: Contact | undefined;
      let pose = to;
      for (const piece of splitWrappedPath(from, to)) {
        const start = mix(cursor, 1, piece.start); const end = mix(cursor, 1, piece.end);
        const hit = sweepCastle(this.rings, piece.from, piece.to, 'hull', start, end);
        const hazard = this.hazardContact(piece.from, piece.to, start, end, ship.protection / dt);
        if (hazard !== undefined && (!hit || hazard < mix(start, end, hit.time))) {
          const fraction = (hazard - start) / (end - start);
          ship.x = wrap(mix(piece.from.x, piece.to.x, fraction), CONFIG.arena.width);
          ship.y = wrap(mix(piece.from.y, piece.to.y, fraction), CONFIG.arena.height);
          ship.angle = wrap(piece.from.angle + angleDelta(piece.from.angle, piece.to.angle) * fraction, TAU);
          ship.protection = 0; ship.thrusting = false; return true;
        }
        if (!hit) continue;
        const time = mix(piece.start, piece.end, hit.time);
        pose = { x: mix(piece.from.x, piece.to.x, hit.time), y: mix(piece.from.y, piece.to.y, hit.time), angle: piece.from.angle + angleDelta(piece.from.angle, piece.to.angle) * hit.time };
        collision = { ...hit, time: mix(cursor, 1, time) }; break;
      }
      ship.x = wrap(pose.x, CONFIG.arena.width); ship.y = wrap(pose.y, CONFIG.arena.height); ship.angle = wrap(pose.angle, TAU);
      if (!collision) { cursor = 1; break; }
      cursor = collision.time;
      // Protection is checked at time of contact, not after the entire tick.
      const ring = this.rings[collision.ring];
      if (!ring && ship.protection <= dt * cursor) {
        ship.protection = 0; ship.thrusting = false; return true;
      }
      const { normal, point } = collision;
      if (ring) this.zapShip(collision, dt * (1 - cursor));
      ship.x += normal.x * CONFIG.collision.separation; ship.y += normal.y * CONFIG.collision.separation;
      const inward = ship.vx * normal.x + ship.vy * normal.y;
      if (inward < 0) { ship.vx -= inward * normal.x; ship.vy -= inward * normal.y; }
      // Stop only the blocked rotation for this tick. Moving radial ends can
      // carry a protected hull out of their path; this transport is not momentum.
      heading = ship.angle;
      const surfaceX = ring ? -(point.y - CONFIG.castle.y) * ring.speed : 0;
      const surfaceY = ring ? (point.x - CONFIG.castle.x) * ring.speed : 0;
      const outward = Math.max(0, (surfaceX - ship.vx) * normal.x + (surfaceY - ship.vy) * normal.y);
      transportX = normal.x * outward; transportY = normal.y * outward;
    }
    // The last projection uses protection at the end of this tick. Live arcs
    // remain solid while zapped, including a closing wedge after a rebound.
    ship.protection = Math.max(0, ship.protection - dt);
    if (this.separateHull()) { ship.protection = 0; ship.thrusting = false; return true; }
    return false;
  }

  private zapShip(contact: Contact, remainingTime: number): void {
    const ship = this.ship;
    const { normal, point } = contact;
    const inward = ship.vx * normal.x + ship.vy * normal.y;
    // A normal pointing toward the core means the ship struck an inner face.
    // That rebound is soft and capped so a graze never fires a helpless ship
    // into the lethal core.
    const rx = point.x - CONFIG.castle.x; const ry = point.y - CONFIG.castle.y;
    const coreFacing = (normal.x * rx + normal.y * ry) / (Math.hypot(rx, ry) || 1) < -0.5;
    const rebound = coreFacing ? CONFIG.zap.coreFacingBounce : Math.max(CONFIG.zap.bounceSpeed, -inward * CONFIG.zap.restitution);
    ship.vx += normal.x * (rebound - inward);
    ship.vy += normal.y * (rebound - inward);
    ship.boostTimer = 0;
    clampSpeed(ship, CONFIG.ship.speedCap);
    // Contact always blocks and bounces, but only the first contact stuns. The
    // ship is then immune until it has had a window of full control, so it can
    // never be pinballed between two rings in a permanent stun-lock.
    this.stunShip(point, remainingTime);
  }
  private stunShip(point: Vec, remainingTime: number): void {
    const ship = this.ship;
    if (ship.zapCooldown > CONFIG.simulation.timerEpsilon) return;
    ship.stun = CONFIG.zap.duration - remainingTime;
    ship.zapCooldown = CONFIG.zap.duration + CONFIG.zap.immunity - remainingTime;
    ship.thrusting = false; ship.braking = false;
    this.events.push({ type: 'zap', x: point.x, y: point.y });
  }

  private separateHull(): boolean {
    for (let i = 0; i < CONFIG.collision.maxSlideContacts; i++) {
      const ship = this.ship;
      const contact = sweepCastle(this.rings, ship, ship, 'hull', 1, 1);
      if (!contact) return false;
      if (this.rings[contact.ring]) this.zapShip(contact, 0);
      else if (ship.protection <= 0) return true;
      // Resolve edge-only overlaps with a separating plane, then check adjacent
      // sectors again. Do not rely on an arbitrary number of epsilon nudges.
      const amount = contact.distance <= 0 ? hullSeparationDistance(ship, this.rings, contact) : CONFIG.collision.separation;
      ship.x += contact.normal.x * amount; ship.y += contact.normal.y * amount;
      const inward = ship.vx * contact.normal.x + ship.vy * contact.normal.y;
      if (inward < 0) { ship.vx -= inward * contact.normal.x; ship.vy -= inward * contact.normal.y; }
    }
    return false;
  }

  private hazardContact(from: Pose, to: Pose, start: number, end: number, protectionEnd: number): number | undefined {
    let first: number | undefined;
    const check = (at: (t: number) => Vec, radius: number, aliveFrom: number, aliveUntil: number): void => {
      const low = Math.max(start, protectionEnd, aliveFrom); const high = Math.min(end, aliveUntil, first ?? end);
      if (high < low || aliveUntil <= low || low > end || end <= start) return;
      const sampleHull = (time: number): Pose => {
        const t = (time - start) / (end - start);
        return { x: mix(from.x, to.x, t), y: mix(from.y, to.y, t), angle: from.angle + angleDelta(from.angle, to.angle) * t };
      };
      const a = at(low); const b = at(high);
      // The ship wraps even though cannon orbs/blobs do not: opposite-edge copies
      // of its hull can contact a hazard still inside the opposite arena boundary.
      for (const sx of WRAP_STEPS) for (const sy of WRAP_STEPS) {
        const dx = sx * CONFIG.arena.width; const dy = sy * CONFIG.arena.height;
        const hit = sweepHullCircle(sampleHull(low), sampleHull(high), { x: a.x + dx, y: a.y + dy }, { x: b.x + dx, y: b.y + dy }, radius);
        if (hit !== undefined) {
          const time = mix(low, high, hit);
          if (time < aliveUntil && (first === undefined || time < first)) first = time;
        }
      }
    };
    for (const spark of this.threats.sparks) check((t) => sparkAt(spark, t), CONFIG.spark.radius, 0, spark.killedAt);
    for (const orb of this.threats.orbs) check((t) => orbAt(orb, t), CONFIG.cannon.orbRadius, 0, orb.expiresAt);
    for (const blob of this.threats.blobs) check((t) => blobAt(blob, t), CONFIG.phaseBlob.radius, 0, Math.min(blob.expiresAt, blob.killedAt));
    return first;
  }

  private projectileContact(from: Pose, to: Pose, timeStart: number, timeEnd: number, ignore?: { ring: number; sector: number }): ShotHit | undefined {
    let best: ShotHit | undefined = sweepCastle(this.rings, from, to, CONFIG.bullet.radius, timeStart, timeEnd, true, ignore);
    for (const spark of this.threats.sparks) {
      if (spark.killedAt <= timeStart || (ignore && ignore.ring === -1 && ignore.sector === spark.id)) continue;
      const aliveFraction = timeEnd > timeStart ? Math.min(1, (spark.killedAt - timeStart) / (timeEnd - timeStart)) : 1;
      const until = Math.min(aliveFraction, best?.time ?? 1);
      const a = sparkAt(spark, timeStart); const b = sparkAt(spark, mix(timeStart, timeEnd, until));
      const bulletEnd = { x: mix(from.x, to.x, until), y: mix(from.y, to.y, until) };
      for (const sx of WRAP_STEPS) for (const sy of WRAP_STEPS) {
        const dx = sx * CONFIG.arena.width; const dy = sy * CONFIG.arena.height;
        const hit = sweepCircles(from, bulletEnd, { x: a.x + dx, y: a.y + dy }, { x: b.x + dx, y: b.y + dy }, CONFIG.bullet.radius + CONFIG.spark.radius);
        if (hit === undefined) continue;
        const time = hit * until;
        if (mix(timeStart, timeEnd, time) >= spark.killedAt || (best && time >= best.time - CONFIG.collision.timeEpsilon)) continue;
        const x = mix(from.x, to.x, time); const y = mix(from.y, to.y, time);
        const centerX = mix(a.x, b.x, hit) + dx; const centerY = mix(a.y, b.y, hit) + dy;
        const distance = Math.hypot(x - centerX, y - centerY) || 1;
        const normal = { x: (x - centerX) / distance, y: (y - centerY) / distance };
        best = { time, normal, point: { x: centerX + normal.x * CONFIG.spark.radius, y: centerY + normal.y * CONFIG.spark.radius }, distance: 0, ring: -1, sector: spark.id, spark };
      }
    }
    for (const blob of this.threats.blobs) {
      const aliveUntil = Math.min(blob.expiresAt, blob.killedAt);
      if (aliveUntil <= timeStart || (ignore && ignore.ring === -2 && ignore.sector === blob.id)) continue;
      const aliveFraction = timeEnd > timeStart ? Math.min(1, (aliveUntil - timeStart) / (timeEnd - timeStart)) : 1;
      const until = Math.min(aliveFraction, best?.time ?? 1);
      const a = blobAt(blob, timeStart); const b = blobAt(blob, mix(timeStart, timeEnd, until));
      const bulletEnd = { x: mix(from.x, to.x, until), y: mix(from.y, to.y, until) };
      const hit = sweepCircles(from, bulletEnd, a, b, CONFIG.bullet.radius + CONFIG.phaseBlob.radius);
      if (hit === undefined) continue;
      const time = hit * until;
      if (mix(timeStart, timeEnd, time) >= aliveUntil || (best && time >= best.time - CONFIG.collision.timeEpsilon)) continue;
      const x = mix(from.x, to.x, time); const y = mix(from.y, to.y, time);
      const centerX = mix(a.x, b.x, hit); const centerY = mix(a.y, b.y, hit);
      const distance = Math.hypot(x - centerX, y - centerY) || 1;
      const normal = { x: (x - centerX) / distance, y: (y - centerY) / distance };
      best = { time, normal, point: { x: centerX + normal.x * CONFIG.phaseBlob.radius, y: centerY + normal.y * CONFIG.phaseBlob.radius }, distance: 0, ring: -2, sector: blob.id, blob };
    }
    return best;
  }
  private shotContact(shot: Shot, dt: number, start = 0): ShotHit | undefined {
    const lifeEnd = shot.ricochet ? Math.min(1, Math.max(0, shot.life / dt)) : 1;
    const end = Math.min(arenaExitTime({ x: shot.previousX, y: shot.previousY }, shot), lifeEnd);
    if (start > end) return undefined;
    const from = { x: mix(shot.previousX, shot.x, start), y: mix(shot.previousY, shot.y, start), angle: shot.angle };
    const to = { x: mix(shot.previousX, shot.x, end), y: mix(shot.previousY, shot.y, end), angle: shot.angle };
    const hit = this.projectileContact(from, to, start, end, shot.ignore);
    return hit ? { ...hit, time: mix(start, end, hit.time) } : undefined;
  }
  private advanceShots(dt: number): void {
    const queue: ShotCandidate[] = [];
    for (const shot of this.shots) {
      shot.previousX = shot.x; shot.previousY = shot.y;
      shot.x += shot.vx * dt; shot.y += shot.vy * dt;
      const hit = this.shotContact(shot, dt); if (hit) queue.push({ shot, hit });
    }
    const consumed = new Set<number>();
    const spawned: Shot[] = [];
    while (queue.length > 0) {
      queue.sort((a, b) => a.hit.time - b.hit.time || a.shot.id - b.shot.id);
      const next = queue.shift(); if (!next) break;
      const ring = this.rings[next.hit.ring];
      if ((ring && !sectorAlive(ring, next.hit.sector, next.hit.time))
        || (next.hit.spark && next.hit.spark.killedAt <= next.hit.time)
        || (next.hit.blob && next.hit.blob.killedAt <= next.hit.time)) {
        // An earlier bullet opened this sector or killed this target. Continue
        // this bullet's remaining path instead of consuming it at stale geometry.
        const hit = this.shotContact(next.shot, dt, Math.min(1, next.hit.time + CONFIG.collision.timeEpsilon));
        if (hit) queue.push({ shot: next.shot, hit });
        continue;
      }
      this.impact(next.hit, next.shot.vx, next.shot.vy, next.shot.ricochet, spawned); consumed.add(next.shot.id);
    }
    for (const shot of this.shots) if (shot.ricochet) shot.life -= dt;
    this.shots = this.shots.filter((shot) => !consumed.has(shot.id)
      && (!shot.ricochet || shot.life > CONFIG.simulation.timerEpsilon)
      && shot.x >= 0 && shot.x <= CONFIG.arena.width && shot.y >= 0 && shot.y <= CONFIG.arena.height);
    for (const shot of spawned) this.shots.push(shot);
  }
  private fire(dt: number, input: InputSnapshot): void {
    const ship = this.ship;
    const remainder = this.cooldown > 0 ? Math.min(0, this.cooldown - dt) : 0;
    this.cooldown = Math.max(0, this.cooldown - dt); this.bufferedFire -= dt;
    if (input.firePressed) this.bufferedFire = CONFIG.bullet.buffer;
    if (this.cooldown > 0 || (!input.fire && this.bufferedFire < 0) || this.shots.length >= CONFIG.limits.playerShots) return;
    const nose = CONFIG.ship.length * 2 / 3;
    const muzzle: Pose = { x: ship.x + Math.cos(ship.angle) * nose, y: ship.y + Math.sin(ship.angle) * nose, angle: ship.angle };
    const shotSpeed = CONFIG.bullet.speed * (ship.stun > 0 ? CONFIG.zap.shotSpeedMultiplier : 1);
    const vx = Math.cos(ship.angle) * shotSpeed; const vy = Math.sin(ship.angle) * shotSpeed;
    // Sweep every wrapped piece of the center-to-muzzle path (including corners)
    // so the shot spawns from the visible wrapped nose and never skips a shield.
    let hit: ShotHit | undefined;
    let x = wrap(muzzle.x, CONFIG.arena.width); let y = wrap(muzzle.y, CONFIG.arena.height);
    const pieces = splitWrappedPath(ship, muzzle);
    for (const piece of pieces) {
      const candidate = this.projectileContact(piece.from, piece.to, 1, 1);
      if (candidate) {
        hit = candidate;
        x = mix(piece.from.x, piece.to.x, candidate.time);
        y = mix(piece.from.y, piece.to.y, candidate.time);
        break;
      }
      x = piece.to.x; y = piece.to.y;
    }
    this.events.push({ type: 'fire', x, y, angle: ship.angle });
    if (hit) this.impact({ ...hit, time: 1 }, vx, vy, false, this.shots);
    else this.shots.push({ id: this.nextShot++, x, y, previousX: x, previousY: y, vx, vy, angle: ship.angle, ricochet: false, life: Infinity });
    this.cooldown = CONFIG.bullet.interval + remainder; this.bufferedFire = -1;
  }
  private spawnRicochets(hit: ShotHit, vx: number, vy: number, out: Shot[]): void {
    const count = CONFIG.ricochet.count;
    if (count <= 0) return;
    const nx = hit.normal.x; const ny = hit.normal.y;
    const sx = hit.point.x + nx * CONFIG.ricochet.offset;
    const sy = hit.point.y + ny * CONFIG.ricochet.offset;
    if (sx < 0 || sx > CONFIG.arena.width || sy < 0 || sy > CONFIG.arena.height) return;
    const speed = Math.hypot(vx, vy) || 1;
    const dx = vx / speed; const dy = vy / speed;
    const dot = dx * nx + dy * ny;
    const normalAngle = Math.atan2(ny, nx);
    // Specular reflection off the surface normal, falling back to outward normal if hit from behind.
    const baseAngle = dot < 0 ? Math.atan2(dy - 2 * dot * ny, dx - 2 * dot * nx) : normalAngle;
    const maxRel = Math.PI / 2 - 0.15;
    const ignore = { ring: hit.ring, sector: hit.sector };
    for (let i = 0; i < count; i++) {
      if (this.shots.length + out.length >= CONFIG.limits.playerShots) break;
      const fan = count > 1 ? ((i / (count - 1)) * 2 - 1) * CONFIG.ricochet.spread : 0;
      const rel = Math.max(-maxRel, Math.min(maxRel, angleDelta(normalAngle, baseAngle + fan)));
      const angle = wrap(normalAngle + rel, TAU);
      out.push({
        id: this.nextShot++, x: sx, y: sy, previousX: sx, previousY: sy,
        vx: Math.cos(angle) * CONFIG.ricochet.speed, vy: Math.sin(angle) * CONFIG.ricochet.speed,
        angle, ricochet: true, life: CONFIG.ricochet.lifetime, ignore,
      });
    }
  }
  private impact(hit: ShotHit, vx: number, vy: number, isRicochet: boolean, spawned: Shot[]): void {
    if (hit.blob) {
      if (Number.isFinite(hit.blob.killedAt)) return;
      const len = Math.hypot(vx, vy) || 1;
      const scale = isRicochet ? 0.5 : 1;
      hit.blob.vx += (vx / len) * CONFIG.phaseBlob.hitImpulse * scale;
      hit.blob.vy += (vy / len) * CONFIG.phaseBlob.hitImpulse * scale;
      hit.blob.targetSpeed = Math.max(CONFIG.phaseBlob.minSpeed, hit.blob.targetSpeed - CONFIG.phaseBlob.hitSlow * scale);
      hit.blob.hp--;
      if (hit.blob.hp <= 0) {
        hit.blob.killedAt = hit.time;
        this.events.push({ type: 'blob-kill', x: hit.point.x, y: hit.point.y });
      } else {
        this.events.push({ type: 'blob-hit', x: hit.point.x, y: hit.point.y, hp: hit.blob.hp });
      }
      if (isRicochet) this.events.push({ type: 'ricochet-hit', x: hit.point.x, y: hit.point.y });
      else this.spawnRicochets(hit, vx, vy, spawned);
      return;
    }
    if (hit.spark) {
      if (Number.isFinite(hit.spark.killedAt)) return;
      hit.spark.killedAt = hit.time;
      this.events.push({ type: 'spark-kill', x: hit.point.x, y: hit.point.y });
      if (isRicochet) this.events.push({ type: 'ricochet-hit', x: hit.point.x, y: hit.point.y });
      else this.spawnRicochets(hit, vx, vy, spawned);
      return;
    }
    const ring = this.rings[hit.ring];
    if (!ring) {
      if (this.coreHealth <= 0) return;
      // While the core is charging an anti-camp phase blob, its violet distortion
      // shell absorbs gunfire so stationary spam cannot melt the boss mid-charge.
      if (this.threats.phase.mode !== 'idle') {
        this.events.push({ type: 'phase-absorb', x: hit.point.x, y: hit.point.y });
        if (!isRicochet) this.spawnRicochets(hit, vx, vy, spawned);
        return;
      }
      // Counter-shot: hitting the core while the cannon is charging or locked
      // means firing straight down a loaded barrel. Reward it with double
      // damage and short the cannon into recovery.
      const cannon = this.threats.cannon;
      const counter = !isRicochet && (cannon.mode === 'charging' || cannon.mode === 'locked');
      const damage = counter ? CONFIG.castle.counterDamage : 1;
      const before = reactorPhase(this.coreHealth);
      this.coreHealth = Math.max(0, this.coreHealth - damage);
      if (counter) this.threats.shortCannon();
      this.events.push({ type: 'core-hit', x: hit.point.x, y: hit.point.y, damage, counter });
      if (isRicochet) this.events.push({ type: 'ricochet-hit', x: hit.point.x, y: hit.point.y });
      if (this.coreHealth === 0) { this.coreHit = true; return; }
      if (!isRicochet) {
        this.spawnRicochets(hit, vx, vy, spawned);
        if (this.playable) this.threats.feedPhaseSpam(this.ship, this.events, false);
      }
      const phase = reactorPhase(this.coreHealth);
      if (phase !== before) {
        const multiplier = CONFIG.castle.phaseRingSpeed[phase] ?? 1;
        for (const r of this.rings) r.speed = r.baseSpeed * multiplier;
        this.events.push({ type: 'phase', phase });
      }
      return;
    }
    const segment = ring.segments[hit.sector]; if (!segment || segment.hp === 0) return;
    segment.hp--; segment.lastHit = this.time;
    if (segment.hp === 0) segment.destroyedAt = hit.time;
    const siphoned = !isRicochet && this.playable && this.threats.feedPhaseSpam(this.ship, this.events);
    this.events.push({ type: segment.hp === 0 ? 'segment-break' : 'shield-hit', ring: hit.ring, sector: hit.sector,
      x: hit.point.x, y: hit.point.y, nx: hit.normal.x, ny: hit.normal.y, vx, vy, siphoned,
      tangentialX: -(hit.point.y - CONFIG.castle.y) * ring.speed, tangentialY: (hit.point.x - CONFIG.castle.x) * ring.speed });
    if (isRicochet) this.events.push({ type: 'ricochet-hit', x: hit.point.x, y: hit.point.y });
    else this.spawnRicochets(hit, vx, vy, spawned);
  }
  private finishOutcomes(died: boolean): void {
    // A bullet can reach the core during a death beat. Only a living ship at
    // this tick's start, with no lethal contact this tick, survived the clear.
    const survived = this.playable && !died && this.lives > 0;
    if (died) {
      this.threats.death(this.rings);
      if (this.reverseWarned) { this.reverseWarned = false; this.reverseTimer = CONFIG.castle.reverseInterval; }
      this.lives--; this.events.push({ type: 'death', x: this.ship.x, y: this.ship.y, angle: this.ship.angle, lifeIndex: this.lives });
      this.state = 'respawning'; this.transition = this.lives === 0 ? CONFIG.transitions.gameOver : CONFIG.transitions.death;
      if (this.lives === 0) this.events.push({ type: 'game-over', round: this.round });
    }
    if (this.coreHit) {
      this.clears++;
      const arcs: { radius: number; angle: number; speed: number; ring: number }[] = [];
      this.rings.forEach((ring, index) => ring.segments.forEach((segment, sector) => {
        if (segment.hp > 0) arcs.push({ radius: ring.radius, angle: ring.angle + (sector + 0.5) * TAU / CONFIG.castle.sectors, speed: ring.speed, ring: index });
        segment.hp = 0; segment.destroyedAt = -Infinity;
      }));
      this.events.push({ type: 'castle-kill', arcs });
      if (survived && this.clears % CONFIG.lives.clearInterval === 0 && this.lives < CONFIG.lives.maximum) {
        this.events.push({ type: 'life-gain', index: this.lives }); this.lives++;
      }
      this.shots.length = 0;
      this.threats.clear();
      this.state = 'castle-destroyed';
      // An old shot may clear the castle after a final death. Keep the existing
      // death deadline instead of extending it on that later impact.
      this.transition = this.lives === 0 ? this.transition : CONFIG.transitions.castle;
    }
    if (died || this.coreHit) {
      this.ship.thrusting = false; this.ship.braking = false;
      this.ship.stun = 0; this.ship.zapCooldown = 0;
      this.ship.boostTimer = 0; this.ship.boostCooldown = 0;
      this.clearFireBuffer(); this.events.push({ type: 'clear-input' });
    }
  }
  private updateRebuilds(dt: number): void {
    this.rings.forEach((ring, index) => {
      if (ring.segments.some((segment) => segment.hp > 0)) { ring.pendingTime = 0; return; }
      const occupied = this.playable && hullOverlapsAnnulus(this.ship, ring.radius);
      if (occupied) {
        if (ring.rebuild !== 'pending') { this.events.push({ type: 'rebuild-pending', ring: index }); ring.pendingTime = 0; }
        ring.rebuild = 'pending'; ring.warning = CONFIG.castle.rebuildWarning;
        // Camping inside a destroyed ring cannot hold it open forever: the
        // re-forming field builds charge, then discharges and shoves the ship out.
        ring.pendingTime += dt;
        if (ring.pendingTime >= CONFIG.castle.pendingLimit) {
          ring.pendingTime = 0;
          this.discharge(index);
        }
        return;
      }
      ring.pendingTime = 0;
      if (ring.rebuild !== 'warning') {
        ring.rebuild = 'warning'; ring.warning = CONFIG.castle.rebuildWarning;
        this.events.push({ type: 'rebuild-start', ring: index }); return;
      }
      ring.warning = Math.max(0, ring.warning - dt);
      if (ring.warning > 0) return;
      // Ring regeneration does not heal the boss.
      for (const segment of ring.segments) { segment.hp = CONFIG.castle.segmentHealth; segment.destroyedAt = Infinity; }
      ring.rebuild = 'solid';
      this.events.push({ type: 'rebuilt', ring: index });
    });
  }

  private updateReversal(dt: number): void {
    if (!this.playable || this.round < CONFIG.castle.reverseFromRound || reactorPhase(this.coreHealth) < 2) return;
    this.reverseTimer -= dt;
    if (!this.reverseWarned && this.reverseTimer <= CONFIG.castle.reverseWarning) {
      this.reverseWarned = true; this.events.push({ type: 'reverse-warning' });
    }
    if (this.reverseTimer > 0) return;
    for (const ring of this.rings) { ring.speed = -ring.speed; ring.baseSpeed = -ring.baseSpeed; }
    this.reverseTimer = CONFIG.castle.reverseInterval; this.reverseWarned = false;
    this.events.push({ type: 'reverse' });
  }
  private updateHealing(): void {
    if (this.round < CONFIG.castle.healFromRound) return;
    this.rings.forEach((ring, index) => ring.segments.forEach((segment, sector) => {
      if (segment.hp !== 1 || this.time - segment.lastHit < CONFIG.castle.healDelay) return;
      segment.hp = CONFIG.castle.segmentHealth;
      this.events.push({ type: 'segment-heal', ring: index, sector });
    }));
  }
  private discharge(ring: number): void {
    const ship = this.ship;
    const dx = ship.x - CONFIG.castle.x; const dy = ship.y - CONFIG.castle.y;
    const distance = Math.hypot(dx, dy) || 1;
    const nx = dx / distance; const ny = dy / distance;
    const outward = ship.vx * nx + ship.vy * ny;
    if (outward < CONFIG.castle.pendingPush) { ship.vx += nx * (CONFIG.castle.pendingPush - outward); ship.vy += ny * (CONFIG.castle.pendingPush - outward); }
    ship.boostTimer = 0;
    clampSpeed(ship, CONFIG.ship.speedCap);
    this.events.push({ type: 'discharge', ring, x: ship.x, y: ship.y });
    this.stunShip({ x: ship.x, y: ship.y }, 0);
  }

  drainEvents(): GameEvent[] { return this.events.splice(0); }
  clearFireBuffer(): void { this.bufferedFire = -1; }
}
