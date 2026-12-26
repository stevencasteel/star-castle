// What bursts, splashes, and roars: thick glazed porcelain shards with bright raw bisque edges,
// paint-crown ripples, chain escalation, and a magnificent roaring blast beam pouring light and stolen colour.
import * as THREE from 'three';
import { clamp } from '../../math/index.ts';
import { patchShader } from '../../view/materials/index.ts';
import type { BossAct, GameEvent, World } from '../model/index.ts';
import { TINTS, tintAt } from '../model/index.ts';
import { BOSS, charmOf } from '../sim/index.ts';
import { MINT, TIME, TINT_COLORS, awake } from './materials.ts';
import type { Frame, Part } from './part.ts';

/** Hard cap: at most 60 shards on the floor/air at once, oldest melting away first. */
const PIECES = 60;
const RINGS = 16;
const HERO_CLEAR = 108;
const LANE_HALVES: Record<BossAct, number> = {
  shot: 21,
  fan: 21,
  motes: 17,
  comet: 46,
  blast: BOSS.blastHalf,
};

/** Pick a pure, clean glaze pigment at (x, y) — never a muddy RGB blend across the gold/green border. */
function pureGlazeAt(x: number, y: number): THREE.Color {
  const raw = tintAt(x, y);
  const low = Math.floor(raw);
  const high = Math.min(TINTS.length - 1, low + 1);
  const pick = Math.random() < raw - low ? high : low;
  return new THREE.Color(TINT_COLORS[TINTS[pick]!]);
}

/** Thick curved porcelain shard geometry: jagged broken ceramic wedge with a glazed outer face and raw broken edges. */
function shardGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-1.1, -0.55);
  shape.lineTo(0.25, -0.95);
  shape.lineTo(1.25, -0.2);
  shape.lineTo(0.85, 0.78);
  shape.lineTo(-0.35, 0.92);
  shape.lineTo(-1.05, 0.3);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.78,
    bevelEnabled: true,
    bevelSize: 0.11,
    bevelThickness: 0.11,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);

  // Subtle ceramic curvature so it reads like a real broken piece of a ring or vessel.
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    pos.setY(i, y - (x * x + z * z) * 0.08);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Glazed outer face (clean bright instance colour) with fresh, bright, rough raw bisque along the broken side edges. */
function shardMaterial(): THREE.MeshPhysicalMaterial {
  return patchShader(awake('#ffffff'), {
    name: 'white-porcelain-shard',
    vertex: {
      after: {
        common: 'varying vec3 vShardNorm;',
        begin_vertex: 'vShardNorm = normalize(normal);',
      },
    },
    fragment: {
      after: {
        common: 'varying vec3 vShardNorm;',
        roughnessmap_fragment: `
  // Top/bottom faces carry the wet glazed colour; broken vertical side walls show fresh bright raw bisque.
  float rawEdge = 1.0 - smoothstep(0.28, 0.64, abs(vShardNorm.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.99, 0.97, 0.92), rawEdge * 0.92);
  roughnessFactor = mix(roughnessFactor, 0.86, rawEdge * 0.9);`,
        lights_fragment_end: `
  // Keep shadowed glazed faces luminous and clean so gold and green shards never turn muddy brown or olive.
  float glazeFace = smoothstep(0.28, 0.64, abs(vShardNorm.y));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * glazeFace * 0.34;`,
      },
    },
  });
}

const CROWN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Rolling liquid glaze wave for colour blooms (with grand hollow-wake tsunami mode) and crisp splash crowns for impacts. */
const CROWN_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform vec3 uColor;
uniform float uAge;
uniform float uSeed;
uniform float uIsBloom;
uniform float uGrand;

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float ang = atan(vUv.y, vUv.x);

  if (uIsBloom > 0.5) {
    // Organic rolling glaze wave front sweeping outward over the porcelain; grand hollow wakes roll taller, richer, and more luminous.
    float amp = mix(1.0, 1.35, uGrand);
    float swell =
      (0.045 * sin(ang * 7.0 + uSeed + uAge * 4.2) +
       0.028 * cos(ang * 13.0 - uSeed * 1.6 - uAge * 6.0) +
       0.018 * sin(ang * 21.0 + uSeed * 2.3)) * amp;
    float front = 0.85 + swell;

    // Thick gleaming liquid wave crest + crisp leading lip that reads vividly on white porcelain.
    float crestW = mix(0.14, 0.21, uGrand);
    float crest = smoothstep(front - crestW, front - 0.015, r) * (1.0 - smoothstep(front - 0.005, front + 0.052, r));
    float lip = smoothstep(front - 0.036, front + 0.006, r) * (1.0 - smoothstep(front + 0.006, front + 0.038, r));
    // Soft glowing wake behind the crest where grass and poppies pop open.
    float wake = smoothstep(front - mix(0.42, 0.58, uGrand), front - 0.08, r) * (1.0 - smoothstep(front - 0.04, front + 0.01, r)) * mix(0.42, 0.58, uGrand);
    float ripple1 = smoothstep(front - 0.24, front - 0.19, r) * (1.0 - smoothstep(front - 0.18, front - 0.13, r)) * mix(0.46, 0.62, uGrand);
    float ripple2 = smoothstep(front - 0.38, front - 0.34, r) * (1.0 - smoothstep(front - 0.33, front - 0.29, r)) * mix(0.26, 0.44, uGrand);
    float ripple3 = uGrand * smoothstep(front - 0.52, front - 0.48, r) * (1.0 - smoothstep(front - 0.47, front - 0.43, r)) * 0.32;
    // Sparkling spray beads leaping ahead of the rolling wave.
    float spray = smoothstep(0.85, 0.97, sin(ang * 31.0 + uSeed * 4.1) * 0.5 + 0.5)
      * smoothstep(front + 0.01, front + 0.045, r) * (1.0 - smoothstep(front + 0.045, front + 0.11, r)) * mix(0.85, 1.0, uGrand);

    float fade = smoothstep(0.0, 0.07, uAge) * (1.0 - uAge) * (1.0 - uAge * mix(0.3, 0.18, uGrand));
    float alpha = clamp((crest * 0.96 + wake + ripple1 + ripple2 + ripple3 + spray) * fade, 0.0, 0.96);
    if (alpha < 0.01) discard;

    // Luminous sunlit foam crest with warm golden-white & iridescent sheen when a whole hollow wakes.
    vec3 prism = mix(vec3(1.0, 0.98, 0.9), vec3(1.0, 0.93, 0.72), uGrand * (0.5 + 0.5 * sin(ang * 5.0 + uAge * 9.0)));
    vec3 col = mix(uColor * mix(1.08, 1.18, uGrand), prism, clamp(lip * 0.85 + crest * mix(0.32, 0.48, uGrand), 0.0, 0.9));
    col = mix(col, uColor * 0.6, smoothstep(front + 0.016, front + 0.048, r) * 0.48);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
    return;
  }

  float teeth = 0.055 * sin(ang * 11.0 + uSeed) + 0.032 * cos(ang * 19.0 - uSeed * 1.7);
  float front = 0.88 + teeth;
  float crown = smoothstep(front - 0.16, front - 0.02, r) * (1.0 - smoothstep(front - 0.01, front + 0.04, r));
  float ripple = smoothstep(0.56, 0.64, r) * (1.0 - smoothstep(0.65, 0.72, r)) * 0.48;
  float droplets = smoothstep(0.92, 0.99, sin(ang * 23.0 + uSeed * 3.0) * 0.5 + 0.5) * smoothstep(front - 0.06, front + 0.02, r) * (1.0 - smoothstep(front + 0.02, front + 0.07, r));

  float fade = (1.0 - uAge) * (1.0 - uAge * 0.45);
  float alpha = clamp((crown * 0.88 + ripple + droplets * 0.75) * fade, 0.0, 0.92);
  if (alpha < 0.01) discard;

  vec3 highlight = mix(uColor, vec3(1.0, 0.98, 0.94), smoothstep(front - 0.05, front, r) * 0.45);
  gl_FragColor = vec4(highlight, alpha);
  #include <colorspace_fragment>
}`;

const BEAM_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Magnificent roaring blast beam: deep warning-red torn outer jacket, stolen royal blue & violet pouring inside, white-hot core. */
const BEAM_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform float uTime;
uniform float uFade;
uniform float uCalm;

void main() {
  float across = abs(vUv.y - 0.5) * 2.0; // 0 center, 1 outer edge
  float along = vUv.x; // 0 at mouth, 1 far end
  float speed = mix(24.0, 7.0, uCalm);
  float flow = along * 15.0 - uTime * speed;

  // Torn, roaring plasma edge distortion so the beam never looks like a straight strip.
  float tear =
    0.12 * sin(along * 26.0 - uTime * speed * 1.3 + vUv.y * 9.0) +
    0.065 * cos(along * 47.0 - uTime * speed * 1.9 - vUv.y * 14.0);
  float tornAcross = across + tear * smoothstep(0.15, 0.85, across);

  float wave = 0.5 + 0.5 * sin(flow + sin(across * 9.0 + uTime * 8.0) * 1.5);
  float core = 1.0 - smoothstep(0.0, 0.23 + 0.05 * wave, tornAcross);
  float innerBand = (1.0 - smoothstep(0.18, 0.62, tornAcross)) * smoothstep(0.08, 0.24, tornAcross);
  float edge = 1.0 - smoothstep(0.62, 0.97, tornAcross);

  // Outside: deep warning crimson-red matching the blast warning (#ff1533), never orange or pastel pink.
  vec3 outerRed = mix(vec3(0.95, 0.025, 0.11), vec3(0.58, 0.008, 0.07), smoothstep(0.58, 0.94, tornAcross));

  // Inside: vivid stolen royal blue and electric violet ribbons surging outward from Still's mouth.
  float swirlA = 0.5 + 0.5 * sin(along * 19.0 - uTime * speed * 0.9 + vUv.y * 15.0);
  float swirlB = 0.5 + 0.5 * cos(along * 29.0 - uTime * speed * 1.35 - vUv.y * 11.0);
  vec3 stolenCore = mix(vec3(0.04, 0.36, 1.0), vec3(0.46, 0.07, 1.0), swirlA);
  stolenCore = mix(stolenCore, vec3(0.12, 0.62, 1.0), swirlB * 0.42);

  float muzzle = exp(-along * 6.5) * (1.0 - across * 0.55);
  vec3 col = mix(outerRed, stolenCore, clamp(innerBand * 1.25, 0.0, 1.0));
  col = mix(col, vec3(1.0, 0.98, 1.0), clamp(core + muzzle * 0.88, 0.0, 1.0));
  col *= 1.06 + (core * 0.85 + muzzle * 0.95 + wave * 0.22);

  float endFade = smoothstep(1.0, 0.84, along) * smoothstep(0.0, 0.025, along);
  float alpha = clamp((edge * 0.96 + muzzle * 0.45) * endFade * uFade, 0.0, 1.0);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

interface Piece {
  at: THREE.Vector3;
  speed: THREE.Vector3;
  rot: THREE.Vector3;
  turn: THREE.Vector3;
  scale: THREE.Vector3;
  color: THREE.Color;
  restTiltX: number;
  restTiltZ: number;
  left: number;
  maxLeft: number;
  hold: number;
  bounces: number;
  ringOnLand: boolean;
  heavy: boolean;
  ram: boolean;
  born: number;
}
interface Wave {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  age: number;
  lasts: number;
  size: number;
  isBloom: boolean;
  isGrand: boolean;
}

export class Effects implements Part {
  private readonly pieces: Piece[] = [];
  private readonly rubble: THREE.InstancedMesh;
  private readonly waves: Wave[] = [];
  private readonly beamGroup = new THREE.Group();
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly beamCore: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private readonly place = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scaleVec = new THREE.Vector3();
  private seq = 0;

  constructor(scene: THREE.Scene) {
    this.rubble = new THREE.InstancedMesh(shardGeometry(), shardMaterial(), PIECES);
    this.rubble.castShadow = true;
    this.rubble.frustumCulled = false;
    for (let i = 0; i < PIECES; i++) {
      this.rubble.setColorAt(i, new THREE.Color('#fff'));
      this.pieces.push({
        at: new THREE.Vector3(),
        speed: new THREE.Vector3(),
        rot: new THREE.Vector3(),
        turn: new THREE.Vector3(),
        scale: new THREE.Vector3(1, 1, 1),
        color: new THREE.Color('#fff'),
        restTiltX: 0.3,
        restTiltZ: 0.25,
        left: 0,
        maxLeft: 1,
        hold: 0,
        bounces: 0,
        ringOnLand: false,
        heavy: false,
        ram: false,
        born: 0,
      });
    }

    const waveGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < RINGS; i++) {
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uColor: { value: new THREE.Color('#fff') },
          uAge: { value: 1 },
          uSeed: { value: i * 2.17 },
          uIsBloom: { value: 0 },
          uGrand: { value: 0 },
        },
        vertexShader: CROWN_VERTEX,
        fragmentShader: CROWN_FRAGMENT,
      });
      const mesh = new THREE.Mesh(waveGeo, material);
      mesh.visible = false;
      scene.add(mesh);
      this.waves.push({ mesh, age: 1, lasts: 1, size: 1, isBloom: false, isGrand: false });
    }

    // Layered 3D roaring blast beam: wide horizontal torrent + volumetric cylindrical core.
    this.beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: TIME,
        uFade: { value: 0 },
        uCalm: { value: 0 },
      },
      vertexShader: BEAM_VERTEX,
      fragmentShader: BEAM_FRAGMENT,
    });
    const strip = new THREE.PlaneGeometry(1200, BOSS.blastHalf * 2.3)
      .rotateX(-Math.PI / 2)
      .translate(600, 0, 0);
    const ribbon = new THREE.Mesh(strip, this.beamMat);

    const cyl = new THREE.CylinderGeometry(BOSS.blastHalf * 0.42, BOSS.blastHalf * 0.62, 1180, 16, 1, true)
      .rotateZ(-Math.PI / 2)
      .translate(590, 6, 0);
    this.beamCore = new THREE.Mesh(cyl, this.beamMat);

    this.beamGroup.add(ribbon, this.beamCore);
    this.beamGroup.visible = false;
    scene.add(this.rubble, this.beamGroup);
  }

  update(frame: Frame): void {
    const { world } = frame;
    for (const event of frame.events) this.react(event, world.boss.way, world.top, frame.calm);
    this.moveRubble(frame.dt, world);
    this.moveWaves(frame.dt);
    this.showBeam(frame);
  }

  /** Pick an empty slot first; when full (60 pieces), evict the oldest piece so oldest always melts away first. */
  private allocPiece(): number {
    let best = 0;
    let oldest = Infinity;
    for (let i = 0; i < PIECES; i++) {
      const p = this.pieces[i]!;
      if (p.left <= 0) return i;
      if (p.born < oldest) {
        oldest = p.born;
        best = i;
      }
    }
    return best;
  }

  private react(
    { type, x, y, size = 0.5, angle, n, tint: own, charm }: GameEvent,
    ringWay: 1 | -1,
    top: { x: number; y: number },
    calm: boolean,
  ): void {
    const scale = calm ? 0.5 : 1;
    const tint = own === undefined ? pureGlazeAt(x, y) : new THREE.Color(TINT_COLORS[TINTS[own]!]);
    const awayHero = Math.atan2(y - top.y, x - top.x);

    // Ten big, heavy own-colour stoneware chunks for a broken arc (crack, beat, tip outward, bounce once & ring).
    if (type === 'arc-burst')
      this.burst(x, y, Math.max(4, Math.round(10 * scale)), 17.5, tint, angle, ringWay * 120, false, true);
    else if (type === 'arc-shed')
      this.burst(x, y, Math.max(2, Math.round(3 * scale)), 17, tint, angle, ringWay * 150, false, true);
    else if (type === 'comet-burst') this.burst(x, y, Math.round(10 * scale), 12, tint);
    else if (type === 'comet-hit')
      this.burst(x, y, Math.round(3 * scale), 6, new THREE.Color(TINT_COLORS.violet));
    else if (type === 'boss-counter')
      this.burst(x, y, Math.round(12 * scale), 13, new THREE.Color('#ffd23e'), undefined, 0, false, true);
    else if (type === 'ram') {
      const power = clamp(((n ?? 4) - 2) / 10, 0, 1);
      const backAngle = angle === undefined ? awayHero : angle + Math.PI;
      this.ramBurst(x, y, power, backAngle, tint, scale);
    } else if (type === 'arc-crack' || type === 'arc-hit')
      this.burst(x, y, Math.round(3 * scale), 6.2, tint, angle, ringWay * 70);
    else if (type === 'foe-burst')
      // Same weighty stoneware care for a thief that bursts: crack, beat, tip outward & low away from hero, bounce once & ring.
      this.burst(x, y, Math.max(4, Math.round(10 * scale)), 13, tint, awayHero, 0, true, true);
    else if (type === 'foe-rise') this.burst(x, y, Math.round(5 * scale), 7.5, new THREE.Color('#fff3e0'));
    else if (type === 'toss') this.burst(x, y, Math.round(7 * scale), 7, new THREE.Color('#ff7d9c'));
    else if (type === 'land')
      this.burst(x, y, Math.round((size === 1 ? 16 : 9) * scale), 8.5, new THREE.Color('#ff7d9c'));
    else if (type === 'sneeze') this.burst(x, y, Math.round(14 * scale), 6, new THREE.Color('#fff0b8'));
    else if (type === 'foe-block')
      // A few dull chips off the shield, and no light: it did nothing.
      this.burst(x, y, 2, 5, new THREE.Color('#7b3ff2'), angle, 0, true);
    else if (type === 'foe-hit' || type === 'mote-burst')
      this.burst(x, y, Math.round(3 * scale), 5.5, tint, awayHero, 0, true);
    else if (type === 'boss-hit') this.burst(x, y, Math.round(4 * scale), 7, tint);
    else if (type === 'boss-wound' || type === 'boss-freed')
      this.burst(x, y, Math.round(16 * scale), 16, tint, undefined, 0, false, true);
    else if (type === 'blade-gone') this.burst(x, y, Math.round(8 * scale), 6, new THREE.Color(MINT));
    else if (type === 'clash') this.burst(x, y, Math.round(4 * scale), 4.8, new THREE.Color('#ffd76a'));
    else if (type === 'shoot') this.burst(x, y, Math.round(2 * scale), 3.6, new THREE.Color(MINT), angle);
    else if (type === 'slingshot' || type === 'groove-in')
      this.burst(x, y, Math.round(4 * scale), 4.4, new THREE.Color(MINT), angle);

    // The road: what feeds the creature is violet, what helps you is the colour of its hollow.
    if (type === 'guard') this.burst(x, y, Math.round(14 * scale), 13, new THREE.Color('#9d2be8'));
    else if (type === 'help' || type === 'morsel-free')
      this.burst(x, y, Math.round(12 * scale), 9, new THREE.Color(TINT_COLORS[TINTS[n ?? 0]!]));
    else if (type === 'trip') this.burst(x, y, Math.round(14 * scale), 12, new THREE.Color('#ffd23e'));
    else if (type === 'help-rise')
      this.burst(x, y, Math.round(6 * scale), 7, new THREE.Color(TINT_COLORS[TINTS[n ?? 0]!]));

    // Wheels and moons and water: what lands heavily throws up its ground.
    if (type === 'whirl')
      for (let i = 0; i < 6 * scale; i++) {
        const at = (i / 6 / scale) * Math.PI * 2;
        const [rx, ry] = [x + Math.cos(at) * size, y + Math.sin(at) * size];
        this.burst(rx, ry, 3, 9, pureGlazeAt(rx, ry), at + (angle ?? 1) * 0.9);
      }
    else if (type === 'slam') this.burst(x, y, Math.round(14 * scale), 14, tint);
    else if (type === 'doll-land') this.burst(x, y, Math.round((5 + 4 * (n ?? 0)) * scale), 9, tint);
    else if (type === 'duel-land') this.burst(x, y, Math.round(16 * scale), 14, tint);
    else if (type === 'duel-hit')
      this.burst(x, y, Math.round((4 + 7 * size) * scale), 9, new THREE.Color('#ffd23e'), angle);
    else if (type === 'ring-out' || type === 'duel-out') {
      this.burst(x, y, Math.round(22 * scale), 16, tint, angle);
      this.burst(x, y, Math.round(8 * scale), 12, new THREE.Color('#ffd23e'));
    } else if (type === 'doll-crack') {
      this.burst(x, y, Math.round(12 * scale), 13, tint);
      this.burst(x, y, Math.round(7 * scale), 11, new THREE.Color('#ffd23e'));
    } else if (type === 'round') this.burst(x, y, Math.round(20 * scale), 14, tint);
    else if (type === 'chord') this.burst(x, y, Math.round(12 * scale), 11, tint);
    else if (type === 'note-down') this.burst(x, y, Math.round(5 * scale), 8, tint);
    else if (type === 'hum-falls' || type === 'hum-turns') this.burst(x, y, Math.round(12 * scale), 12, tint);
    else if (type === 'moon-off') this.burst(x, y, Math.round(5 * scale), 7, tint, angle);
    else if (type === 'gush') this.burst(x, y, Math.round((n ? 4 : 8) * scale), 7, tint);

    if (type.startsWith('charm') || type === 'seventh' || type === 'freeze')
      this.charmed(type, x, y, size, n, charm, scale);

    if (type === 'bloom') {
      if (size >= 340) {
        // Grand two-beat hollow-waking paint wave: primary rolling tsunami + echoing shimmer swell.
        this.wave(x, y, size * 1.28, 1.25, tint, true, true, 0);
        this.wave(x, y, size * 1.02, 1.05, tint, true, true, -0.22);
      } else {
        this.wave(x, y, size * 1.15, 0.82, tint, true);
      }
    } else if (type === 'whirl') {
      this.wave(x, y, size * 1.5, 0.5, new THREE.Color('#ffd23e'), true);
      this.wave(x, y, size * 1.25, 0.6, new THREE.Color(MINT), false, false, -0.05);
    } else if (type === 'gush') this.wave(x, y, n ? 130 : 210, 0.42, tint, !n);
    else if (type === 'tingle') this.wave(x, y, size, 0.26, new THREE.Color('#bff6ff'), true);
    else if (type === 'chime') this.wave(x, y, 58 + 9 * Math.min(8, n ?? 1), 0.26, tint, true);
    else if (type === 'doll-land')
      this.wave(x, y, size * 1.15, 0.3, new THREE.Color('#ffd9b0'), (n ?? 0) > 0);
    else if (type === 'round') this.wave(x, y, size, 0.8, tint, true, true);
    else if (type === 'chord') this.wave(x, y, size * 1.1, 0.5, new THREE.Color('#fff3c4'), true, true);
    else if (type === 'note-down') this.wave(x, y, size * 1.3, 0.26, tint, true);
    else if (type === 'hum-turns') this.wave(x, y, 300 + 90 * (n ?? 1), 0.7, tint, true, true);
    else if (type === 'moon-off') this.wave(x, y, 120, 0.3, new THREE.Color('#ffffff'));
    else if (type === 'drop') {
      // Crisp wet pop ring that grows livelier as trail count `n` climbs.
      const step = clamp((n ?? 1) - 1, 0, 8);
      this.wave(x, y, 42 + step * 9, 0.24 + step * 0.02, tint);
    } else if (type === 'drops-all') {
      // Happy sunlit mint + warm gold reward burst (clearly a reward, never warning danger).
      const count = clamp(n ?? 5, 1, 10);
      this.wave(x, y, 155 + count * 9, 0.56, new THREE.Color('#2ee8b0'), true);
      this.wave(x, y, 105 + count * 4, 0.42, new THREE.Color('#ffe670'), false, false, -0.09);
    } else if (type === 'boss-counter') this.wave(x, y, 420, 0.52, new THREE.Color('#ffd23e'));
    else if (type === 'ram') {
      const power = clamp(((n ?? 4) - 2) / 10, 0, 1);
      // High-contrast sunlit gold + vivid mint shockwaves that read vividly on bright white porcelain and scale with n.
      this.wave(x, y, 320 + power * 270, 0.36 + power * 0.14, new THREE.Color('#ffd23e'), true);
      this.wave(x, y, 220 + power * 180, 0.4 + power * 0.12, new THREE.Color(MINT), false, false, -0.045);
      if (power >= 0.4) {
        this.wave(
          x,
          y,
          165 + power * 150,
          0.32 + power * 0.08,
          new THREE.Color('#ffae22'),
          false,
          false,
          -0.09,
        );
      }
    } else if (type === 'guard') {
      this.wave(x, y, size + 150, 0.6, new THREE.Color('#9d2be8'), true);
      this.wave(x, y, size + 60, 0.5, new THREE.Color('#ffae00'), false, false, -0.12);
    } else if (type === 'help-rise' || type === 'help')
      this.wave(x, y, type === 'help' ? 210 : 130, 0.45, new THREE.Color(TINT_COLORS[TINTS[n ?? 0]!]), true);
    else if (type === 'morsel-free') this.wave(x, y, 150, 0.36, new THREE.Color(MINT));
    else if (type === 'peak') this.wave(x, y, 420, 0.7, new THREE.Color('#ff8a2a'), true);
    else if (type === 'trip') this.wave(x, y, 260, 0.45, new THREE.Color('#ffd23e'), true);
    else if (type === 'swallow') this.wave(x, y, 170, 0.4, new THREE.Color('#9d2be8'));
    else if (type === 'charged') this.wave(x, y, 120, 0.32, new THREE.Color('#00c98a'));
    else if (type === 'ring-grow') this.wave(x, y, size + 90, 0.48, new THREE.Color('#ffae00'));
    else if (type === 'rings-turn') this.wave(x, y, 460, 0.45, new THREE.Color('#6fd400'));
    else if (type === 'hurt') this.wave(x, y, 155, 0.42, new THREE.Color('#ff3d3d'));
    else if (type === 'throw' || type === 'slingshot') this.wave(x, y, 125, 0.36, new THREE.Color(MINT));
    else if (type === 'boss-open') {
      // Out of breath: one clear ring goes out from it. Now!
      this.wave(x, y, 300, 0.5, new THREE.Color('#00b884'));
      this.wave(x, y, 190, 0.42, new THREE.Color('#ffe08a'), false, false, -0.08);
    } else if (type === 'foe-rise') this.wave(x, y, 115, 0.42, tint);
    else if (type === 'foe-block') this.wave(x, y, 54, 0.2, new THREE.Color('#7b3ff2'));
    else if (type === 'foe-gulp') this.wave(x, y, 95, 0.34, new THREE.Color('#ffae22'));
    else if (type === 'cup') this.wave(x, y, 95, 0.3, new THREE.Color('#ff7d9c'));
    else if (type === 'toss' && size >= 0.6) this.wave(x, y, 150, 0.42, new THREE.Color('#ff7d9c'));
    else if (type === 'land') this.wave(x, y, size === 1 ? 215 : 165, 0.44, new THREE.Color('#ffc63e'));
    else if (type === 'sneeze')
      this.wave(x, y, x || y ? 370 : 820, x || y ? 0.42 : 0.8, new THREE.Color('#fff0b8'));
    else if (type === 'foe-warn') this.wave(x, y, 170, 0.5, new THREE.Color('#ff8a2a'));
  }

  /** What the charms do, each in its own colour. */
  private charmed(
    type: GameEvent['type'],
    x: number,
    y: number,
    size: number,
    n: number | undefined,
    charm: string | undefined,
    scale: number,
  ): void {
    const colour = new THREE.Color(charmOf(charm ?? '')?.colour ?? '#ffb51c');
    if (type === 'charm') {
      this.wave(x, y, 190, 0.5, colour, true);
      this.wave(x, y, 120, 0.42, new THREE.Color('#fff0b8'), false, false, -0.07);
      this.burst(x, y, Math.round(9 * scale), 7, colour);
    } else if (type === 'charm-rise') this.wave(x, y, 240, 0.6, new THREE.Color('#ffd23e'));
    else if (type === 'freeze') {
      this.wave(x, y, size * 2.6 + 40, 0.4, new THREE.Color('#8fd4ff'), true);
      this.burst(x, y, Math.round(6 * scale), 6, new THREE.Color('#d8f1ff'));
    } else if (type === 'seventh') {
      this.wave(x, y, n ? 130 : 230, 0.45, new THREE.Color('#ffb51c'), !n);
      if (!n) this.burst(x, y, Math.round(9 * scale), 9, new THREE.Color('#ffc936'));
    } else if (charm === 'drum') {
      this.wave(x, y, size, 0.5, new THREE.Color('#ff5a3c'), true, true);
      this.wave(x, y, size * 0.72, 0.42, new THREE.Color('#ffd98a'), false, false, -0.06);
      this.wave(x, y, size * 0.45, 0.36, new THREE.Color('#ff5a3c'), false, false, -0.12);
    } else if (charm === 'domino') {
      this.wave(x, y, size, 0.42, new THREE.Color('#3a2350'));
      this.wave(x, y, size * 0.8, 0.4, new THREE.Color('#fff3dc'), false, false, -0.05);
    } else if (charm === 'needle') this.wave(x, y, 100, 0.3, colour);
    else if (charm === 'cherries' || charm === 'carousel') this.wave(x, y, 74, 0.26, colour);
    else if (charm === 'ribbon' || charm === 'house') this.wave(x, y, 90, 0.34, colour);
    else if (charm === 'yoyo') this.wave(x, y, 86, 0.26, colour);
    else if (charm === 'ladle' || charm === 'brush') this.wave(x, y, 96, 0.3, colour);
    else if (charm === 'pebbles') this.wave(x, y, 48, 0.2, colour);
  }

  /** Explosive, short-lived backward cone of ceramic splinters for a charged ram — bigger with `n` (2..12). */
  private ramBurst(
    x: number,
    y: number,
    power: number,
    backAngle: number,
    tint: THREE.Color,
    scale: number,
  ): void {
    const count = Math.max(6, Math.round((9 + power * 13) * scale));
    const baseSize = 9.5 + power * 8.5;
    const goldFlash = new THREE.Color('#ffd23e');
    const goldBright = new THREE.Color('#ffae22');
    const mintSpark = new THREE.Color(MINT);

    for (let i = 0; i < count; i++) {
      const index = this.allocPiece();
      const piece = this.pieces[index]!;
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const spread = 1.2 + power * 0.35;
      const dir = backAngle + frac * spread + (Math.random() - 0.5) * 0.22;

      const tier = i % 3;
      const sizeMult =
        i < 3
          ? 1.28 + Math.random() * 0.24
          : i < Math.ceil(count * 0.6)
            ? 0.86 + Math.random() * 0.26
            : 0.48 + Math.random() * 0.22;
      const sz = baseSize * sizeMult;

      const speed = 380 + power * 290 + tier * 145 + Math.random() * 90;
      const spawnOut = 24 + tier * 26 + Math.random() * 14;
      piece.at.set(
        x + Math.cos(dir) * spawnOut + (Math.random() - 0.5) * 14,
        28 + tier * 8 + Math.random() * 18,
        y + Math.sin(dir) * spawnOut + (Math.random() - 0.5) * 14,
      );
      piece.speed.set(Math.cos(dir) * speed, 185 + power * 120 + Math.random() * 110, Math.sin(dir) * speed);
      piece.rot.set((Math.random() - 0.5) * 0.5, dir, (Math.random() - 0.5) * 0.5);
      const tumble = 4.6 + power * 2.4 + Math.random() * 3.2;
      piece.turn.set(Math.sin(dir) * tumble, (Math.random() - 0.5) * tumble * 0.8, -Math.cos(dir) * tumble);
      piece.restTiltX = (Math.random() < 0.5 ? -1 : 1) * (0.26 + Math.random() * 0.22);
      piece.restTiltZ = (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 0.18);
      // Sleek, sharp ceramic splinter silhouette flying back along the entry line.
      piece.scale.set(
        sz * (1.42 + Math.random() * 0.44),
        sz * (0.92 + Math.random() * 0.2),
        sz * (0.44 + Math.random() * 0.2),
      );
      const col = i % 4 === 0 ? goldFlash : i % 4 === 1 ? goldBright : i % 4 === 2 ? mintSpark : tint;
      piece.color.copy(col);
      piece.heavy = false;
      piece.ram = true;
      piece.hold = 0;
      piece.bounces = 0;
      piece.ringOnLand = false;
      // Short, punchy lifetime so the ram explodes dramatically and clears fast.
      piece.maxLeft = 0.5 + power * 0.22 + Math.random() * 0.14;
      piece.left = piece.maxLeft;
      piece.born = ++this.seq;
      this.rubble.setColorAt(index, col);
    }
    this.rubble.instanceColor!.needsUpdate = true;
  }

  private burst(
    x: number,
    y: number,
    count: number,
    size: number,
    color: THREE.Color,
    away?: number,
    tangentSpeed = 0,
    lowAway = false,
    weighty = false,
  ): void {
    const tangX = away === undefined ? 0 : -Math.sin(away) * tangentSpeed;
    const tangZ = away === undefined ? 0 : Math.cos(away) * tangentSpeed;
    for (let i = 0; i < count; i++) {
      const index = this.allocPiece();
      const piece = this.pieces[index]!;
      // Evenly distributed angular slots across a wider fan so settled chunks spread cleanly instead of piling into one blot.
      const frac = count > 1 ? i / (count - 1) - 0.5 : 0;
      const spread = lowAway ? 3.6 : 2.85;
      const angle =
        away === undefined
          ? (i / Math.max(1, count)) * 6.28 + (Math.random() - 0.5) * 0.32
          : away + frac * spread + (Math.random() - 0.5) * 0.28;

      // Distinct size hierarchy (2 hero slabs, 4-5 medium wedges, 3 crisp smaller chips) + staggered radial landing tiers.
      const tier = i % 3;
      const sizeMult = weighty
        ? i < 2
          ? 1.24 + Math.random() * 0.28
          : i < 6
            ? 0.74 + Math.random() * 0.28
            : 0.42 + Math.random() * 0.24
        : 0.45 + Math.random() * 0.42;
      const sz = size * sizeMult;

      const tierSpeed = tier === 0 ? 115 : tier === 1 ? 205 : 295;
      const speed = weighty ? tierSpeed + Math.random() * 60 : 100 + Math.random() * 210;

      const spawnOut = weighty ? (lowAway ? 22 + tier * 14 : 16 + tier * 14) : 6 + Math.random() * 12;
      piece.at.set(
        x + Math.cos(angle) * spawnOut + (Math.random() - 0.5) * 16,
        weighty ? (lowAway ? 12 + Math.random() * 12 : 18 + Math.random() * 16) : 12 + Math.random() * 16,
        y + Math.sin(angle) * spawnOut + (Math.random() - 0.5) * 16,
      );
      piece.speed.set(
        Math.cos(angle) * speed + tangX,
        weighty ? (lowAway ? 60 + Math.random() * 52 : 95 + Math.random() * 72) : 105 + Math.random() * 135,
        Math.sin(angle) * speed + tangZ,
      );
      // Initial outward tip orientation + slow weighty stoneware tumble.
      piece.rot.set((Math.random() - 0.5) * 0.7, angle, (Math.random() - 0.5) * 0.7);
      const tumble = weighty ? 1.5 + Math.random() * 1.9 : 3.5 + Math.random() * 4.5;
      piece.turn.set(
        Math.sin(angle) * tumble,
        (Math.random() - 0.5) * tumble * 0.7,
        -Math.cos(angle) * tumble,
      );
      // Rest tilted slightly on the floor so the thick bright raw-bisque fracture edge always remains clearly visible.
      const tiltSignX = Math.random() < 0.5 ? -1 : 1;
      const tiltSignZ = Math.random() < 0.5 ? -1 : 1;
      piece.restTiltX = tiltSignX * (0.28 + Math.random() * 0.2);
      piece.restTiltZ = tiltSignZ * (0.22 + Math.random() * 0.18);
      piece.scale.set(
        sz * (0.9 + Math.random() * 0.45),
        sz * (weighty ? 1.25 : 1.05),
        sz * (0.82 + Math.random() * 0.38),
      );
      piece.color.copy(color);
      piece.heavy = weighty || lowAway;
      piece.ram = false;
      // Crack-beat: heavy chunks hang & fracture apart for a brief beat before tipping and falling.
      piece.hold = weighty ? 0.055 + Math.random() * 0.04 : 0;
      piece.bounces = 0;
      piece.ringOnLand = weighty && i < 2;
      // All shards settle quickly and melt cleanly away within 2 seconds.
      piece.maxLeft = weighty ? 1.35 + Math.random() * 0.48 : 0.65 + Math.random() * 0.4;
      piece.left = piece.maxLeft;
      piece.born = ++this.seq;
      // Every shard carries its own glaze colour; raw bisque white appears only on the snapped vertical edges.
      this.rubble.setColorAt(index, color);
    }
    this.rubble.instanceColor!.needsUpdate = true;
  }

  private moveRubble(dt: number, { top, boss }: World): void {
    const { place, quat, euler, scaleVec } = this;
    const hasLanes = boss.lanes.length > 0;
    const laneHalf = hasLanes ? LANE_HALVES[boss.act] + 26 : 0;

    for (let i = 0; i < this.pieces.length; i++) {
      const piece = this.pieces[i]!;
      if (piece.left <= 0) {
        place.makeScale(0, 0, 0);
        this.rubble.setMatrixAt(i, place);
        continue;
      }
      piece.left -= dt;

      // Melt away immediately if lying inside any active warning lane so lanes stay 100% readable.
      if (hasLanes) {
        const bx = piece.at.x - boss.x;
        const bz = piece.at.z - boss.y;
        for (const lane of boss.lanes) {
          const cos = Math.cos(lane);
          const sin = Math.sin(lane);
          const along = bx * cos + bz * sin;
          if (along > 30 && along < 1180) {
            const across = Math.abs(-bx * sin + bz * cos);
            if (across < laneHalf) {
              piece.left = Math.min(piece.left, 0.14);
              piece.left -= dt * 4;
              break;
            }
          }
        }
      }

      const shrink = piece.left > 0 ? clamp(piece.left / 0.45, 0, 1) : 0;
      if (shrink > 0) {
        if (piece.hold > 0) {
          // Brief fracture beat: chunk cracks outward slightly and begins tipping before gravity takes it.
          piece.hold -= dt;
          piece.at.x += piece.speed.x * dt * 0.18;
          piece.at.z += piece.speed.z * dt * 0.18;
          piece.rot.addScaledVector(piece.turn, dt * 0.45);
        } else {
          const grav = piece.heavy ? 2900 : 1850;
          piece.speed.y -= grav * dt;
          piece.at.addScaledVector(piece.speed, dt);
          piece.rot.addScaledVector(piece.turn, dt);
        }

        // Keep settled/low chunks separated so big pieces never overlap into one flat jagged blot.
        if (piece.bounces > 0) {
          for (let j = i + 1; j < this.pieces.length; j++) {
            const other = this.pieces[j]!;
            if (other.left <= 0 || other.bounces === 0) continue;
            const dx = piece.at.x - other.at.x;
            const dz = piece.at.z - other.at.z;
            const minSep = (piece.scale.x + other.scale.x) * 1.15;
            const distSq = dx * dx + dz * dz;
            if (distSq > 0.01 && distSq < minSep * minSep) {
              const dist = Math.sqrt(distSq);
              const push = (minSep - dist) * 0.25;
              const nx = dx / dist;
              const nz = dz / dist;
              piece.at.x += nx * push;
              piece.at.z += nz * push;
              other.at.x -= nx * push;
              other.at.z -= nz * push;
            }
          }
        }

        // Always keep a clean clear halo around the hero so shards never hide the spinning top (let airborne ram splinters soar out first).
        if (!(piece.ram && piece.bounces === 0 && piece.at.y > 24)) {
          const hx = piece.at.x - top.x;
          const hz = piece.at.z - top.y;
          const hDist = Math.hypot(hx, hz);
          if (hDist < HERO_CLEAR) {
            piece.at.y = Math.min(piece.at.y, 8);
            piece.left -= dt * 3.2;
            if (hDist > 0.1) {
              const push = (HERO_CLEAR - hDist) * 0.42;
              piece.at.x += (hx / hDist) * push;
              piece.at.z += (hz / hDist) * push;
            }
          }
        }

        const floorY = piece.scale.y * 0.42;
        if (piece.at.y < floorY) {
          piece.at.y = floorY;
          if (piece.bounces === 0 && Math.abs(piece.speed.y) > 90) {
            // Single weighty stoneware bounce + subtle ceramic impact ring ripple.
            piece.bounces = 1;
            piece.speed.set(
              piece.speed.x * 0.62,
              Math.abs(piece.speed.y) * (piece.heavy ? 0.25 : 0.28),
              piece.speed.z * 0.62,
            );
            piece.turn.multiplyScalar(0.42);
            if (piece.ringOnLand) {
              piece.ringOnLand = false;
              this.wave(piece.at.x, piece.at.z, 46, 0.28, piece.color);
            }
          } else {
            // Settle at a slight tilted stoneware angle so the thick bright raw-bisque edge stays visible.
            piece.bounces = 2;
            piece.speed.set(piece.speed.x * 0.24, 0, piece.speed.z * 0.24);
            piece.turn.multiplyScalar(0.1);
            piece.rot.x += (piece.restTiltX - piece.rot.x) * 0.28;
            piece.rot.z += (piece.restTiltZ - piece.rot.z) * 0.28;
          }
        }
        euler.set(piece.rot.x, piece.rot.y, piece.rot.z);
        quat.setFromEuler(euler);
        scaleVec.copy(piece.scale).multiplyScalar(shrink);
        place.compose(piece.at, quat, scaleVec);
      } else {
        place.makeScale(0, 0, 0);
      }
      this.rubble.setMatrixAt(i, place);
    }
    this.rubble.instanceMatrix.needsUpdate = true;
  }

  private wave(
    x: number,
    y: number,
    size: number,
    lasts: number,
    color: THREE.Color,
    isBloom = false,
    isGrand = false,
    startAge = 0,
  ): void {
    const wave = this.waves.reduce((oldest, each) =>
      each.age / each.lasts > oldest.age / oldest.lasts ? each : oldest,
    );
    Object.assign(wave, { age: startAge, lasts, size, isBloom, isGrand });
    wave.mesh.position.set(x, isGrand ? 11 : isBloom ? 9 : 8, y);
    wave.mesh.material.uniforms.uColor!.value.copy(color);
    wave.mesh.material.uniforms.uIsBloom!.value = isBloom ? 1 : 0;
    wave.mesh.material.uniforms.uGrand!.value = isGrand ? 1 : 0;
  }

  private moveWaves(dt: number): void {
    for (const wave of this.waves) {
      wave.age += dt;
      if (wave.age < 0) {
        wave.mesh.visible = false;
        continue;
      }
      const t = wave.age / wave.lasts;
      wave.mesh.visible = t < 1;
      if (!wave.mesh.visible) continue;
      const ease = wave.isGrand ? 1 - (1 - t) ** 2.1 : wave.isBloom ? 1 - (1 - t) ** 2.3 : 1 - (1 - t) ** 3;
      const spread = wave.size * ease + 6;
      wave.mesh.scale.setScalar(spread);
      wave.mesh.material.uniforms.uAge!.value = t;
    }
  }

  /** The big one: roaring volumetric beam pouring light and stolen colour with torn edges. */
  private showBeam({ world: { boss }, time, calm }: Frame): void {
    this.beamGroup.visible = boss.mood === 'blasting';
    if (!this.beamGroup.visible) return;
    this.beamGroup.position.set(boss.x, 32, boss.y);
    this.beamGroup.rotation.y = -boss.gaze;
    const flicker = calm ? 0 : 0.08 * Math.sin(time * 58);
    this.beamGroup.scale.set(Math.min(1, 0.25 + boss.since * 6), 1, 1 + flicker);
    this.beamCore.rotation.x = time * 14;
    this.beamMat.uniforms.uFade!.value = clamp((BOSS.blastFor - boss.since) * 7, 0, 1);
    this.beamMat.uniforms.uCalm!.value = calm ? 1 : 0;
  }
}
