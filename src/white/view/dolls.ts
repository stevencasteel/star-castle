// Nesting dolls. A round lacquered body in two halves with a gold seam, a hood, rosy cheeks and very large eyes. When the
// outer one cracks its halves go spinning off, and the next one is already in the air.
import * as THREE from 'three';
import { TAU, clamp } from '../../math/index.ts';
import type { Foe } from '../model/index.ts';
import { DOLL, dollOf } from '../sim/index.ts';
import { INK, awake } from './materials.ts';
import type { Frame, Part } from './part.ts';
import { tintColor } from './plants.ts';

interface Shown {
  group: THREE.Group;
  halves: [THREE.Group, THREE.Group];
  eyes: THREE.Mesh[];
  inside: number;
  life: number;
  jolt: number;
  /** Seconds since it came down. */
  landed: number;
}
interface Half {
  group: THREE.Group;
  vx: number;
  vy: number;
  vz: number;
  spin: THREE.Vector3;
  size: number;
  age: number;
}
const HOODS = ['#ffb21e', '#ff4d7e', '#2f9cff', '#7a35d8'];
const MARKS = 8;
const HOT = '#ff5a4a';

export class Dolls implements Part {
  private readonly scene: THREE.Scene;
  private readonly shown = new Map<number, Shown>();
  private readonly flying: Half[] = [];
  private readonly marks: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
  private parts: ReturnType<typeof partsOf> | undefined;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.marks = Array.from({ length: MARKS }, () => {
      const mark = new THREE.Mesh(flat, markStuff());
      mark.visible = mark.frustumCulled = false;
      mark.renderOrder = 3;
      scene.add(mark);
      return mark;
    });
  }

  update({ world, dt, time, focus }: Frame): void {
    const live = new Set<number>();
    let marks = 0;
    for (const foe of world.foes) {
      if (foe.kind !== 'doll') continue;
      live.add(foe.id);
      let shown = this.shown.get(foe.id);
      if (Math.hypot(foe.x - focus.x, foe.y - focus.y) > 1700) {
        if (shown) shown.group.visible = false;
        continue;
      }
      const { inside, to } = dollOf(foe);
      if (shown && shown.inside !== inside) {
        this.burst(shown);
        this.shown.delete(foe.id);
        shown = undefined;
      }
      if (!shown) {
        shown = this.build(tintColor(foe.home.x, foe.home.y), inside);
        shown.life = foe.life;
        this.shown.set(foe.id, shown);
        this.scene.add(shown.group);
      }
      this.pose(shown, foe, time, dt);
      if ((foe.mood !== 'warning' && foe.mood !== 'charging') || marks >= MARKS) continue;
      const mark = this.marks[marks++]!;
      mark.visible = true;
      mark.position.set(to.x, 9, to.y);
      mark.scale.setScalar(DOLL.hits[inside]!);
      const [crouch, air] = [DOLL.crouch[inside]!, DOLL.air[inside]!];
      const { uFill, uLock } = mark.material.uniforms;
      uFill!.value = clamp((foe.mood === 'warning' ? foe.since : crouch + foe.since) / (crouch + air), 0, 1);
      uLock!.value = foe.mood === 'charging' || foe.since > crouch * 0.65 ? 1 : 0;
    }
    for (; marks < MARKS; marks++) this.marks[marks]!.visible = false;
    for (const [id, shown] of this.shown) {
      if (live.has(id)) continue;
      this.burst(shown);
      this.shown.delete(id);
    }
    this.fly(dt);
  }

  private pose(shown: Shown, foe: Foe, time: number, dt: number): void {
    const { group, eyes, inside } = shown;
    const it = dollOf(foe);
    if (foe.life < shown.life) shown.jolt = 1;
    shown.life = foe.life;
    shown.jolt *= Math.exp(-7 * dt);
    const size = DOLL.r[inside]! / 40;
    const isDizzy = foe.mood === 'dizzy';
    let [high, press, lean] = [0, 0, 0];
    if (it.popped >= 0) {
      const share = it.popped / DOLL.pops;
      high = 520 * share * (1 - share);
      press = -0.18;
      lean = TAU * share;
    } else if (foe.mood === 'warning') {
      const share = clamp(foe.since / (DOLL.crouch[inside]! * 0.7), 0, 1);
      press = 0.34 * share + 0.03 * Math.sin(time * 60) * share;
    } else if (foe.mood === 'charging') {
      const share = clamp(foe.since / DOLL.air[inside]!, 0, 1);
      high = 4 * (190 + 40 * inside) * share * (1 - share);
      press = -0.24 * Math.cos(share * Math.PI) ** 2;
      shown.landed = 0;
    } else if (foe.mood === 'rising') {
      const rise = clamp(foe.since / 0.7, 0, 1);
      high = -120 * size * Math.exp(-6 * rise) * Math.cos(8 * rise);
    } else if (foe.mood === 'idle') {
      const beat = (foe.since % DOLL.hop) / DOLL.hop;
      const isOff = beat < 0.6;
      high = isOff ? 26 * 4 * (beat / 0.6) * (1 - beat / 0.6) : 0;
      press = isOff ? -0.05 : 0.14 * Math.sin(((beat - 0.6) / 0.4) * Math.PI);
    }
    shown.landed += dt;
    if (foe.mood !== 'charging' && shown.landed < 0.5)
      press += 0.42 * Math.exp(-7 * shown.landed) * Math.cos(20 * shown.landed);
    press += 0.16 * shown.jolt * Math.cos(shown.jolt * 9);
    const wide = 1 / Math.sqrt(1 - press);
    group.visible = true;
    group.position.set(foe.x, 5 + high, foe.y);
    group.rotation.set(0, -foe.angle, 0, 'YXZ');
    // Weighted at the bottom: it rocks, and never falls over.
    const rock = isDizzy ? 0.32 * Math.sin(time * 7) : 0.05 * Math.sin(time * 2.4 + foe.id);
    group.rotateZ(-lean + (isDizzy ? 0.24 * Math.cos(time * 7) : 0));
    group.rotateX(rock);
    group.scale.set(size * wide, size * (1 - press), size * wide);
    // The upper half opens a crack when the next one is about to come out.
    const floor = inside ? DOLL.life.slice(0, inside).reduce((a, b) => a + b, 0) : 0;
    const left = clamp((foe.life - floor) / DOLL.life[inside]!, 0, 1);
    const gape = inside ? (1 - left) * (3.5 + 1.5 * Math.sin(time * 23)) : 0;
    shown.halves[1].position.y = gape;
    shown.halves[1].rotation.z = 0.02 * gape * Math.sin(time * 17);
    eyes.forEach((eye, i) => {
      const roll = time * 12 + i;
      eye.children[0]!.position.set(
        6.5,
        isDizzy ? 3.5 * Math.sin(roll) : 0,
        isDizzy ? 3.5 * Math.cos(roll) : 0,
      );
      const blink = Math.sin(time * 1.3 + foe.id) > 0.975 ? 0.12 : 1;
      eye.scale.y = foe.mood === 'warning' ? 0.7 : foe.mood === 'charging' ? 1.2 : blink;
    });
  }

  /** Both halves go their own way. */
  private burst({ group, halves, inside }: Shown): void {
    const size = DOLL.r[inside]! / 40;
    group.updateMatrixWorld(true);
    this.scene.remove(group);
    if (!group.visible) return;
    halves.forEach((half, i) => {
      half.matrixWorld.decompose(half.position, half.quaternion, half.scale);
      this.scene.add(half);
      const way = group.rotation.y + (i ? 1 : -1) * 1.7;
      this.flying.push({
        group: half,
        vx: Math.cos(way) * (i ? 260 : 170),
        vz: -Math.sin(way) * (i ? 260 : 170),
        vy: i ? 620 : 300,
        spin: new THREE.Vector3(i ? 7 : -3, 2, i ? -6 : 4),
        size,
        age: 0,
      });
    });
  }

  private fly(dt: number): void {
    for (const half of this.flying) {
      const { group, spin } = half;
      half.age += dt;
      half.vy -= 1500 * dt;
      group.position.x += half.vx * dt;
      group.position.y += half.vy * dt;
      group.position.z += half.vz * dt;
      if (group.position.y < 12 && half.vy < 0) {
        group.position.y = 12;
        half.vy *= -0.45;
        half.vx *= 0.6;
        half.vz *= 0.6;
        spin.multiplyScalar(0.55);
      }
      group
        .rotateX(spin.x * dt)
        .rotateY(spin.y * dt)
        .rotateZ(spin.z * dt);
      group.scale.setScalar(half.size * clamp((1.7 - half.age) / 0.35, 0.001, 1));
    }
    for (let i = this.flying.length - 1; i >= 0; i--) {
      if (this.flying[i]!.age < 1.7) continue;
      this.scene.remove(this.flying[i]!.group);
      this.flying.splice(i, 1);
    }
  }

  private build(tint: THREE.Color, inside: number): Shown {
    const { below, above, seam, face, ball, iris, cheek, petal, heart, bow, cream, white, ink, gold, rosy } =
      (this.parts ??= partsOf());
    const own = awake(inside === 1 ? '#17b98d' : inside === 0 ? '#ff7a3c' : tint);
    const hood = awake(HOODS[inside]!);
    const [low, up] = [new THREE.Group(), new THREE.Group()];
    low.add(new THREE.Mesh(below, own), new THREE.Mesh(seam, gold));
    // A flower on its belly.
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(petal, i % 2 ? cream : hood);
      const at = (i / 6) * TAU;
      leaf.position.set(37 - 1.5 * Math.abs(Math.sin(at)), 24 + 8 * Math.sin(at), 8 * Math.cos(at));
      low.add(leaf);
    }
    const middle = new THREE.Mesh(heart, gold);
    middle.position.set(40, 24, 0);
    low.add(middle);
    up.add(new THREE.Mesh(above, hood), new THREE.Mesh(face, cream));
    const eyes = [-1, 1].map((side) => {
      const eye = new THREE.Mesh(ball, white);
      eye.position.set(26, 74, side * 10.5);
      eye.add(new THREE.Mesh(iris, ink));
      const blush = new THREE.Mesh(cheek, rosy);
      blush.position.set(27, 62, side * 16);
      up.add(eye, blush);
      return eye;
    });
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(bow, own);
      loop.position.set(29, 50, side * 7);
      loop.rotation.x = side * 0.35;
      up.add(loop);
    }
    const group = new THREE.Group();
    group.add(low, up);
    group.traverse((part) => (part.castShadow = true));
    return { group, halves: [low, up], eyes, inside, life: 0, jolt: 0, landed: 9 };
  }
}

/** Shared by all of them. Modelled for a body 40 wide. */
function partsOf() {
  const lathe = (points: number[][]): THREE.LatheGeometry =>
    new THREE.LatheGeometry(
      new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(22),
      40,
    );
  const cream = awake('#fff0d6');
  const rosy = awake('#ff6f74');
  const gold = awake('#ffc24a');
  gold.metalness = 0.35;
  return {
    below: lathe([
      [0.1, 0],
      [24, 1],
      [35, 10],
      [40, 26],
      [38, 43],
    ]),
    above: lathe([
      [38, 43],
      [31, 52],
      [30, 62],
      [31, 74],
      [25, 90],
      [10, 99],
      [0.1, 100],
    ]),
    seam: new THREE.TorusGeometry(38, 3, 10, 44).rotateX(Math.PI / 2).translate(0, 43, 0),
    face: new THREE.SphereGeometry(1, 28, 20).scale(13, 20, 22).translate(20.5, 71, 0),
    ball: new THREE.SphereGeometry(9.5, 20, 16),
    iris: new THREE.SphereGeometry(5.4, 16, 12),
    cheek: new THREE.SphereGeometry(4.4, 12, 10).scale(0.7, 0.8, 1),
    petal: new THREE.SphereGeometry(5.4, 12, 10).scale(0.5, 1, 1),
    heart: new THREE.SphereGeometry(4.4, 12, 10),
    bow: new THREE.SphereGeometry(1, 14, 10).scale(5, 5.5, 8.5),
    cream,
    white: awake('#fffaf0'),
    ink: awake(INK),
    gold,
    rosy,
  };
}

/** Where it will come down: fills up from the middle, and closes when it has made up its mind. */
function markStuff(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uFill: { value: 0 },
      uLock: { value: 0 },
      uHot: { value: new THREE.Color(HOT) },
    },
    vertexShader: `
varying vec2 vAt;
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
    fragmentShader: `
uniform float uFill, uLock;
uniform vec3 uHot;
varying vec2 vAt;
void main() {
  float r = length(vAt);
  float soft = fwidth(r) * 1.2;
  float turn = atan(vAt.y, vAt.x);
  float dash = mix(smoothstep(-.1, .1, sin(turn * 14.)), 1., uLock);
  float rim = (1. - smoothstep(.045, .045 + soft, abs(r - .94))) * dash;
  float fill = 1. - smoothstep(uFill * .9, uFill * .9 + soft, r);
  float a = max(rim * .95, fill * (.2 + .22 * uLock));
  if (a < .01) discard;
  gl_FragColor = vec4(uHot, a);
  #include <colorspace_fragment>
}`,
  });
}
