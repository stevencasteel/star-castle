import { CONFIG } from './config';
import type { GameEvent, Ring } from './game';
import type { Cannon } from './threats';

type Source = OscillatorNode | AudioBufferSourceNode;
interface Voice { source: Source; gain: GainNode; filter?: BiquadFilterNode; panner?: StereoPannerNode; priority: number; startsAt: number; endsAt: number; }
const A = CONFIG.audio;

// Freeze a parameter at its current value before scheduling a new ramp.
// cancelAndHoldAtTime is missing in some browsers (notably Firefox); without
// this fallback the first thrust or mute there throws out of the frame.
function hold(param: AudioParam, time: number): void {
  if (typeof param.cancelAndHoldAtTime === 'function') { param.cancelAndHoldAtTime(time); return; }
  const value = param.value;
  param.cancelScheduledValues(time);
  param.setValueAtTime(value, time);
}
/** Arena x to a gentle stereo position. */
function panFor(x: number): number {
  return Math.max(-1, Math.min(1, (x / CONFIG.arena.width) * 2 - 1)) * A.pan;
}

// One graph per page; cosmetic audio never writes simulation state.
export class Synth {
  muted = false;
  private context: AudioContext | undefined;
  private master: GainNode | undefined;
  private routine: GainNode | undefined;
  private compressor: DynamicsCompressorNode | undefined;
  private noiseBuffer: AudioBuffer | undefined;
  private engine: OscillatorNode | undefined;
  private engineGain: GainNode | undefined;
  private warning: OscillatorNode | undefined;
  private warningGain: GainNode | undefined;
  private warningActive = false;
  private charge: OscillatorNode | undefined;
  private chargeGain: GainNode | undefined;
  private chargeActive = false;
  private voices = new Set<Voice>();
  private thrusting = false;
  private brakeSource: AudioBufferSourceNode | undefined;
  private brakeFilter: BiquadFilterNode | undefined;
  private brakeGain: GainNode | undefined;
  private braking = false;

  async unlock(): Promise<void> {
    try {
      if (!this.context) {
        const context = new AudioContext(); this.context = context;
        this.master = context.createGain();
        this.master.gain.value = this.muted ? 0 : CONFIG.feedback.masterGain;
        this.compressor = context.createDynamicsCompressor();
        this.compressor.threshold.value = -16; this.compressor.knee.value = 20; this.compressor.ratio.value = 4;
        this.master.connect(this.compressor).connect(context.destination);
        this.routine = context.createGain(); this.routine.connect(this.master);
        this.noiseBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * A.noiseSeconds), context.sampleRate);
        const samples = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
        this.engine = context.createOscillator(); this.engine.type = 'triangle'; this.engine.frequency.value = 48;
        this.engineGain = context.createGain(); this.engineGain.gain.value = 0;
        this.engine.connect(this.engineGain).connect(this.routine); this.engine.start();
        this.warning = context.createOscillator(); this.warning.type = 'sine';
        this.warningGain = context.createGain(); this.warningGain.gain.value = 0;
        this.warning.connect(this.warningGain).connect(this.master); this.warning.start();
        this.charge = context.createOscillator(); this.charge.type = 'triangle';
        this.chargeGain = context.createGain(); this.chargeGain.gain.value = 0;
        this.charge.connect(this.chargeGain).connect(this.master); this.charge.start();
        // A looping band-passed hiss for the retro brake vents.
        this.brakeSource = context.createBufferSource(); this.brakeSource.buffer = this.noiseBuffer; this.brakeSource.loop = true;
        this.brakeFilter = context.createBiquadFilter(); this.brakeFilter.type = 'bandpass'; this.brakeFilter.frequency.value = 2400; this.brakeFilter.Q.value = 1.4;
        this.brakeGain = context.createGain(); this.brakeGain.gain.value = 0;
        this.brakeSource.connect(this.brakeFilter).connect(this.brakeGain).connect(this.routine); this.brakeSource.start();
      }
      if (this.context.state === 'suspended') await this.context.resume();
    } catch { this.teardownGraph(); }
  }

  consume(events: readonly GameEvent[]): void {
    // One dominant blast for a same-tick trade; both gameplay outcomes remain intact.
    const castleKill = events.some((event) => event.type === 'castle-kill');
    const died = events.some((event) => event.type === 'death');
    for (const event of events) {
      if (event.type === 'reset') this.silence();
      if (event.type === 'fire') this.tone(1080, 320, CONFIG.feedback.shotDuration, CONFIG.feedback.shotGain, 'triangle', 0, 0, panFor(event.x));
      if (event.type === 'boost') {
        this.tone(140, 520, A.boostDuration, A.boostGain, 'triangle', 1, 0, panFor(event.x));
        this.noise(1600, 4200, A.boostDuration * 0.8, A.boostGain * 0.6, 1, panFor(event.x));
      }
      if (event.type === 'phase-charge') {
        // Three rising warbly pulses mark the fixed 0.75 s barrier-piercing telegraph.
        this.tone(210, 290, A.phaseChargeDuration, A.phaseChargeGain, 'sine', 2, 0);
        this.tone(290, 410, A.phaseChargeDuration, A.phaseChargeGain * 1.1, 'sine', 2, 0.24);
        this.tone(410, 580, A.phaseChargeDuration * 1.4, A.phaseChargeGain * 1.25, 'triangle', 2, 0.48);
      }
      if (event.type === 'phase-fire' && !died && !castleKill) {
        const pan = panFor(event.x);
        this.tone(210, 58, A.phaseFireDuration, A.phaseFireGain, 'triangle', 2, 0, pan);
        this.tone(540, 145, A.phaseFireDuration * 0.85, A.phaseFireGain * 0.55, 'sine', 2, 0.02, pan);
        this.noise(1800, 260, A.phaseFireDuration * 0.75, A.phaseFireGain * 0.45, 2, pan);
        this.duck();
      }
      if (event.type === 'blob-pierce' && !died && !castleKill) {
        // Shimmering phase-warp thrum as the energy blob crosses each shield ring.
        const pan = panFor(event.x);
        this.tone(260 + event.ring * 60, 540 + event.ring * 80, A.blobPierceDuration, A.blobPierceGain, 'sine', 1, 0, pan);
        this.tone(135, 78, A.blobPierceDuration, A.blobPierceGain * 0.7, 'triangle', 1, 0, pan);
      }
      if (event.type === 'phase-absorb') {
        this.tone(560, 310, A.absorbDuration * 1.4, A.absorbGain * 1.5, 'sine', 0, 0, panFor(event.x));
      }
      if (event.type === 'core-hit' && !castleKill) {
        this.tone(260, 70, A.coreHitDuration, A.coreHitGain, 'triangle', 1);
        if (event.counter) {
          // A rising major triad: the counter-shot should feel like a reward.
          this.tone(523, 523, A.counterDuration, A.counterGain, 'square', 2, 0.02);
          this.tone(659, 659, A.counterDuration * 0.8, A.counterGain * 0.8, 'triangle', 2, 0.07);
          this.tone(1047, 1568, A.counterDuration * 0.6, A.counterGain * 0.6, 'sine', 2, 0.12);
          this.duck();
        }
      }
      if (event.type === 'phase') {
        const base = event.phase === 2 ? 55 : 82;
        this.tone(base * 2, base, A.phaseDuration, A.phaseGain, 'sawtooth', 2);
        this.tone(base * 8, base * 3, A.phaseDuration * 0.7, A.phaseGain * 0.5, 'square', 2, 0.05);
      }
      if (event.type === 'discharge') {
        this.noise(4200, 700, A.zapDuration * 1.6, A.dischargeGain, 1, panFor(event.x));
        this.tone(1400, 220, A.zapDuration * 1.4, A.dischargeGain * 0.8, 'sawtooth', 1, 0, panFor(event.x));
      }
      if (event.type === 'zap') {
        this.thrust(false);
        this.tone(920, 160, A.zapDuration, A.zapGain, 'sawtooth', 1, 0, panFor(event.x));
        this.noise(3200, 500, A.zapDuration, A.zapGain / 2, 1, panFor(event.x));
      }
      if (event.type === 'shield-hit') this.tone(720 + event.ring * 150, 400, A.hitDuration, A.hitGain, 'triangle', 0, 0, panFor(event.x));
      if (event.type === 'segment-break') {
        this.tone(420 + event.ring * 100, 85, A.breakDuration, A.breakGain, 'sawtooth', 0, 0, panFor(event.x));
        this.noise(2600, 600, A.breakDuration, A.breakNoiseGain, 0, panFor(event.x));
      }
      if (event.type === 'rebuilt') this.tone(310, 470, CONFIG.feedback.rebuildAccent, A.rebuiltGain, 'sine');
      if (event.type === 'spawn') this.tone(500, 720, A.spawnDuration, A.spawnGain, 'sine');
      if (event.type === 'life-gain') {
        const half = CONFIG.feedback.lifeTone / 2;
        this.tone(660, 660, half, A.lifeGain, 'sine', 2);
        this.tone(880, 880, half, A.lifeGain, 'sine', 2, half);
      }
      if (event.type === 'spark-warning') this.tone(990, 1150, A.sparkWarningDuration, A.sparkWarningGain, 'sine', 1, 0, panFor(event.x));
      if (event.type === 'spark-detach') this.tone(540, 860, A.sparkDetachDuration, A.sparkDetachGain, 'triangle', 0, 0, panFor(event.x));
      if (event.type === 'spark-kill') this.tone(620, 150, A.sparkKillDuration, A.sparkKillGain, 'triangle', 0, 0, panFor(event.x));
      if (event.type === 'blob-dissipate') {
        this.tone(360, 120, A.absorbDuration * 1.8, A.absorbGain * 1.4, 'sine', 0, 0, panFor(event.x));
      }
      if (event.type === 'blob-hit') {
        const pan = panFor(event.x);
        const damage = 1 - Math.max(0, Math.min(1, event.hp / CONFIG.phaseBlob.hp));
        const base = 240 + damage * 220;
        this.tone(base, base * 0.55, A.blobHitDuration, A.blobHitGain, 'triangle', 1, 0, pan);
        this.tone(base * 1.6, base * 0.9, A.blobHitDuration * 0.75, A.blobHitGain * 0.55, 'sine', 0, 0, pan);
      }
      if (event.type === 'blob-kill' && !died && !castleKill) {
        const pan = panFor(event.x);
        this.tone(420, 95, A.blobKillDuration, A.blobKillGain, 'triangle', 2, 0, pan);
        this.tone(860, 1320, A.blobKillDuration * 0.55, A.blobKillGain * 0.65, 'sine', 2, 0.015, pan);
        this.noise(3400, 380, A.blobKillDuration * 0.85, A.blobKillGain * 0.55, 2, pan);
        this.duck();
      }
      if (event.type === 'ricochet-hit') {
        this.tone(1750, 980, A.ricochetDuration, A.ricochetGain, 'sine', 0, 0, panFor(event.x));
      }
      if (event.type === 'cannon-charge') {
        // Shotgun pump-action rack BACK: crisp mechanical metallic slide.
        this.noise(4800, 1400, A.cannonRackDuration, A.cannonRackGain * 0.85, 1);
        this.tone(1350, 720, A.cannonRackDuration * 0.7, A.cannonRackGain * 0.65, 'square', 1);
      }
      if (event.type === 'cannon-lock') {
        // Pump-action SLAM FORWARD into battery: unmistakable sharp metallic ka-CHINK.
        this.noise(6400, 2200, A.cannonRackDuration * 0.9, A.cannonRackGain, 2);
        this.tone(760, 1480, A.cannonRackDuration * 0.95, A.cannonRackGain * 0.95, 'square', 2);
        this.tone(2200, 1900, A.cannonRackDuration * 1.1, A.cannonRackGain * 0.5, 'sine', 2, 0.012);
      }
      if (event.type === 'cannon-fire') {
        // High-velocity sniper rifle crack: supersonic whip + resonant snap + bass punch.
        const pan = panFor(event.x);
        this.noise(6800, 480, A.cannonDuration * 0.9, A.cannonGain * 0.75, 2, pan);
        this.tone(2800, 320, A.cannonDuration * 0.45, A.cannonChirpGain, 'sawtooth', 2, 0, pan);
        this.tone(220, 42, A.cannonDuration, A.cannonGain, 'triangle', 2, 0, pan);
        this.duck();
      }
      if (event.type === 'cannon-blocked') this.noise(1700, 350, A.blockedDuration, A.blockedGain, 0, panFor(event.x));
      if (event.type === 'orb-absorbed') this.noise(3400, 900, A.absorbDuration, A.absorbGain, 0, panFor(event.x));
      if (event.type === 'death' && !castleKill) {
        this.silence(); this.duck();
        this.tone(115, 30, A.deathDuration, A.deathGain, 'sawtooth', 3, 0, panFor(event.x));
        this.noise(1500, 100, A.deathDuration, A.deathNoiseGain, 3, panFor(event.x));
      }
      if (event.type === 'reverse-warning') {
        // Two rising sirens: the shields are about to turn around.
        this.tone(300, 700, 0.35, A.phaseGain * 0.7, 'square', 2);
        this.tone(300, 700, 0.35, A.phaseGain * 0.7, 'square', 2, 0.45);
      }
      if (event.type === 'reverse') this.tone(700, 140, 0.3, A.phaseGain, 'sawtooth', 2);
      if (event.type === 'segment-heal') this.tone(520, 880, 0.12, A.rebuiltGain, 'sine', 0);
      if (event.type === 'game-over') {
        this.tone(330, 330, 0.22, A.lifeGain, 'triangle', 3, 0.35);
        this.tone(262, 262, 0.22, A.lifeGain, 'triangle', 3, 0.6);
        this.tone(196, 98, 0.6, A.lifeGain, 'triangle', 3, 0.85);
      }
      if (event.type === 'castle-kill') {
        this.silence(); this.duck();
        this.tone(170, 32, A.castleDuration, A.castleBassGain, 'sawtooth', 3);
        this.tone(780, 90, A.castleDuration * 0.75, A.castleToneGain, 'triangle', 3);
        this.noise(3000, 80, A.castleDuration, A.castleNoiseGain, 3);
      }
    }
  }

  // Account for scheduled intervals, including retiring voices. A higher-priority
  // cue may replace a routine voice only AFTER its click-preventing fade ends.
  // Four reusable sustained sources plus at most twelve transient sources can sound.
  private startTime(priority: number, delay: number): number | undefined {
    const context = this.context;
    if (!context || !this.master || context.state !== 'running' || this.muted) return undefined;
    let start = context.currentTime + delay;
    const cap = CONFIG.limits.audioVoices - A.sustainedVoices - (priority === 0 ? A.reservedVoices : 0);
    let active = 0;
    let victim: Voice | undefined;
    for (const voice of this.voices) {
      if (voice.endsAt <= start) continue;
      active++;
      if (voice.priority < priority && (!victim || voice.priority < victim.priority || (voice.priority === victim.priority && voice.endsAt < victim.endsAt))) {
        victim = voice;
      }
    }
    if (active < cap) return start;
    if (priority === 0) return undefined;
    if (victim) {
      this.stopVoice(victim);
      start = Math.max(start, victim.endsAt);
    } else {
      // A transition may already have silenced the entire previous burst.
      start = Math.max(start, context.currentTime + A.ramp);
    }
    let remaining = 0;
    for (const voice of this.voices) if (voice.endsAt > start) remaining++;
    return remaining < cap ? start : undefined;
  }

  private connect(source: Source, start: number, duration: number, volume: number, priority: number, filter?: BiquadFilterNode, pan = 0): void {
    const context = this.context!;
    const gain = context.createGain();
    const end = Math.max(start + A.attack + 0.001, start + duration);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + A.attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    if (filter) source.connect(filter).connect(gain); else source.connect(gain);
    const bus = priority === 0 ? this.routine! : this.master!;
    let panner: StereoPannerNode | undefined;
    if (pan !== 0 && typeof context.createStereoPanner === 'function') {
      panner = context.createStereoPanner(); panner.pan.value = pan;
      gain.connect(panner).connect(bus);
    } else gain.connect(bus);
    const voice: Voice = { source, gain, filter, panner, priority, startsAt: start, endsAt: end + A.tail };
    this.voices.add(voice);
    source.onended = () => { source.disconnect(); gain.disconnect(); filter?.disconnect(); panner?.disconnect(); this.voices.delete(voice); };
    source.start(start); source.stop(voice.endsAt);
  }

  private tone(from: number, to: number, duration: number, volume: number, type: OscillatorType, priority = 0, delay = 0, pan = 0): void {
    const start = this.startTime(priority, delay); if (start === undefined) return;
    const source = this.context!.createOscillator(); source.type = type;
    const variation = 1 + (Math.random() * 2 - 1) * A.pitchVariation;
    source.frequency.setValueAtTime(from * variation, start);
    source.frequency.exponentialRampToValueAtTime(to * variation, start + duration);
    this.connect(source, start, duration, volume, priority, undefined, pan);
  }

  private noise(from: number, to: number, duration: number, volume: number, priority = 0, pan = 0): void {
    const start = this.startTime(priority, 0); if (start === undefined || !this.noiseBuffer) return;
    const source = this.context!.createBufferSource(); source.buffer = this.noiseBuffer;
    source.playbackRate.value = 1 + (Math.random() * 2 - 1) * A.pitchVariation;
    const filter = this.context!.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(from, start); filter.frequency.exponentialRampToValueAtTime(to, start + duration);
    this.connect(source, start, duration, volume, priority, filter, pan);
  }

  private duck(): void {
    if (!this.context || !this.routine) return;
    const now = this.context.currentTime; const gain = this.routine.gain;
    hold(gain, now); gain.linearRampToValueAtTime(A.duckGain, now + A.duckAttack);
    gain.setValueAtTime(A.duckGain, now + A.duckAttack + A.duckHold);
    gain.linearRampToValueAtTime(1, now + A.duckAttack + A.duckHold + A.duckRelease);
  }

  cannon(cannon: Cannon, castleAlive: boolean): void {
    const context = this.context;
    if (!context || !this.charge || !this.chargeGain) return;
    const active = castleAlive && !this.muted && (cannon.mode === 'charging' || cannon.mode === 'locked');
    if (this.chargeActive !== active) {
      this.chargeActive = active;
      hold(this.chargeGain.gain, context.currentTime);
      this.chargeGain.gain.linearRampToValueAtTime(active ? CONFIG.feedback.cannonToneGain : 0, context.currentTime + A.ramp);
    }
    if (active) this.charge.frequency.setTargetAtTime(CONFIG.feedback.cannonToneStart + CONFIG.feedback.cannonToneRange * cannon.elapsed / CONFIG.cannon.charge, context.currentTime, A.ramp);
  }

  rebuild(rings: readonly Ring[], castleAlive: boolean): void {
    const context = this.context;
    if (!context || !this.warning || !this.warningGain) return;
    const warnings = castleAlive ? rings.filter((ring) => ring.rebuild === 'warning') : [];
    const active = warnings.length > 0 && !this.muted;
    if (active !== this.warningActive) {
      this.warningActive = active; hold(this.warningGain.gain, context.currentTime);
      this.warningGain.gain.linearRampToValueAtTime(active ? A.rebuildGain : 0, context.currentTime + A.ramp);
    }
    if (active) {
      const progress = Math.max(...warnings.map((ring) => 1 - ring.warning / CONFIG.castle.rebuildWarning));
      this.warning.frequency.setTargetAtTime(170 + progress * 220, context.currentTime, A.ramp);
    }
  }

  thrust(active: boolean): void {
    active = active && !this.muted;
    if (this.thrusting === active) return;
    this.thrusting = active;
    if (!this.context || !this.engineGain) { this.thrusting = false; return; }
    const now = this.context.currentTime; hold(this.engineGain.gain, now);
    this.engineGain.gain.linearRampToValueAtTime(active ? CONFIG.feedback.thrustGain : 0,
      now + (active ? CONFIG.feedback.thrustAudioAttack : CONFIG.feedback.thrustAudioRelease));
  }

  brake(active: boolean): void {
    active = active && !this.muted;
    if (this.braking === active) return;
    this.braking = active;
    if (!this.context || !this.brakeGain) { this.braking = false; return; }
    const now = this.context.currentTime; hold(this.brakeGain.gain, now);
    this.brakeGain.gain.linearRampToValueAtTime(active ? A.brakeGain : 0, now + (active ? 0.03 : 0.09));
  }

  /** Engine pitch follows ship speed so motion is audible, not just thrust. */
  engineSpeed(speed: number): void {
    if (!this.context || !this.engine) return;
    this.engine.frequency.setTargetAtTime(44 + 30 * Math.min(1, speed / CONFIG.ship.speedCap), this.context.currentTime, 0.08);
  }

  toggle(): void {
    this.muted = !this.muted; this.silence();
    if (this.context && this.master) {
      const now = this.context.currentTime; hold(this.master.gain, now);
      this.master.gain.linearRampToValueAtTime(this.muted ? 0 : CONFIG.feedback.masterGain, now + A.ramp);
    }
  }

  private stopVoice(voice: Voice): void {
    const now = this.context!.currentTime;
    // A delayed note (e.g. the second life chime or lock pip) may not have
    // started yet: never schedule its stop before its start.
    const from = Math.max(now, voice.startsAt);
    voice.endsAt = Math.min(voice.endsAt, from + A.ramp);
    hold(voice.gain.gain, from); voice.gain.gain.linearRampToValueAtTime(0, voice.endsAt);
    try { voice.source.stop(voice.endsAt); } catch { /* already stopped */ }
  }

  silence(): void {
    this.thrusting = false; this.braking = false; this.warningActive = false; this.chargeActive = false;
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const node of [this.chargeGain, this.warningGain, this.engineGain, this.brakeGain]) {
      if (!node) continue;
      hold(node.gain, now); node.gain.linearRampToValueAtTime(0, now + A.ramp);
    }
    for (const voice of this.voices) this.stopVoice(voice);
    if (this.routine) { this.routine.gain.cancelScheduledValues(now); this.routine.gain.setValueAtTime(1, now); }
  }

  private teardownGraph(): void {
    this.silence();
    this.engine?.stop(); this.engine?.disconnect(); this.engineGain?.disconnect();
    this.warning?.stop(); this.warning?.disconnect(); this.warningGain?.disconnect();
    this.charge?.stop(); this.charge?.disconnect(); this.chargeGain?.disconnect();
    this.brakeSource?.stop(); this.brakeSource?.disconnect(); this.brakeFilter?.disconnect(); this.brakeGain?.disconnect();
    this.brakeSource = undefined; this.brakeFilter = undefined; this.brakeGain = undefined;
    this.routine?.disconnect(); this.master?.disconnect(); this.compressor?.disconnect();
    for (const voice of this.voices) { voice.source.disconnect(); voice.gain.disconnect(); voice.filter?.disconnect(); voice.panner?.disconnect(); }
    void this.context?.close().catch(() => undefined); this.voices.clear();
    this.context = undefined; this.master = undefined; this.routine = undefined; this.compressor = undefined; this.noiseBuffer = undefined;
    this.engine = undefined; this.engineGain = undefined; this.warning = undefined; this.warningGain = undefined;
    this.charge = undefined; this.chargeGain = undefined;
  }

  destroy(): void { this.teardownGraph(); }
}
