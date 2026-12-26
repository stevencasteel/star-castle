// What the hollows do to the creature. From each that is still theirs a thin straw of stolen colour runs through the air to
// the bowl and in to the creature, and mouthfuls slide down it. Win the hollow and its straw runs dry from that end. In the
// fight a small spring stands at the rim instead, in the same colour, with a string of beads to show where it throws you.
import * as THREE from 'three';
import { patchShader } from '../../view/materials/index.ts';
import type { World } from '../model/index.ts';
import { HOLLOWS, TINTS, heightAt } from '../model/index.ts';
import { ROAD, isFeeding, roadOf } from '../sim/index.ts';
import { INK, MINT, TINT_COLORS, awake, glow } from './materials.ts';
import type { Frame, Part } from './part.ts';

const BEADS = 9;
const MOST = 12;
/** Seconds in which a straw runs dry, and in which a surge runs down it. */
const DRY = 1.8;
const SURGE = 2.6;

interface Straw {
  mesh: THREE.Mesh;
  uDry: { value: number };
  uSurge: { value: number };
  isDry: boolean;
}

/** Out of the hollow, over everything, round to its own place at the rim, and over the floor to the creature. */
function wayOf(which: number): THREE.CatmullRomCurve3 {
  const from = HOLLOWS[which]!;
  const at = ROAD.at[which % ROAD.at.length]!;
  const spot = (angle: number, r: number, high: number): THREE.Vector3 => {
    const [x, y] = [Math.cos(angle) * r, Math.sin(angle) * r];
    return new THREE.Vector3(x, heightAt(x, y) + high, y);
  };
  const side = which === 0 ? -1 : 1;
  const floor = heightAt(from.x, from.y);
  const between = new THREE.Vector3(from.x * 0.6 + side * 420, 250, from.y * 0.55 + 520);
  return new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(from.x, floor + 10, from.y),
      new THREE.Vector3(from.x + side * 60, floor + 170, from.y - 170),
      between,
      spot(Math.PI / 2 - side * 0.95, 1380, 300),
      ...(which % 3 === 1 ? [spot(-0.35, 1380, 320)] : []),
      spot(at, 1080, 210),
      spot(at, ROAD.r + 70, 70),
      spot(at, ROAD.r - 40, 12),
      spot(at, 460, 9),
      spot(at, 90, 24),
    ],
    false,
    'centripetal',
  );
}

export class Feeds implements Part {
  private readonly straws: Straw[] = [];
  private readonly time = { value: 0 };
  private readonly balls: THREE.InstancedMesh;
  private readonly rings: THREE.InstancedMesh;
  private readonly caps: THREE.InstancedMesh;
  private readonly coils: THREE.InstancedMesh;
  private readonly beads: THREE.InstancedMesh;
  private readonly place = new THREE.Object3D();

  constructor(scene: THREE.Scene, world: World) {
    HOLLOWS.forEach((_, which) => {
      const [uDry, uSurge] = [{ value: isFeeding(world, which) ? 0 : 1 }, { value: -1 }];
      const material = patchShader(awake(TINT_COLORS[TINTS[which % TINTS.length]!]), {
        name: 'straw',
        uniforms: { uDry, uSurge, uTime: this.time },
        vertex: {
          after: {
            common: 'uniform float uSurge; uniform float uTime; varying float vAlong;',
            // Mouthfuls run down it all the time; when you run past, a big one runs ahead of you.
            begin_vertex: `
  vAlong = uv.x;
  float lump = pow(.5 + .5 * sin(uv.x * 150. - uTime * 6.), 8.);
  float surge = exp(-pow((uv.x - uSurge) * 40., 2.));
  transformed += objectNormal * (lump * 4. + surge * 24.);`,
          },
        },
        fragment: {
          after: {
            common: 'uniform float uDry; uniform float uTime; uniform float uSurge; varying float vAlong;',
            clipping_planes_fragment: 'if (vAlong < uDry) discard;',
            emissivemap_fragment: `
  float light = pow(.5 + .5 * sin(vAlong * 150. - uTime * 6.), 8.);
  light += 1.6 * exp(-pow((vAlong - uSurge) * 40., 2.));
  totalEmissiveRadiance += diffuseColor.rgb * (.22 + .5 * light);`,
          },
        },
      });
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(wayOf(which), 420, 4.2, 6), material);
      mesh.frustumCulled = false;
      this.straws.push({ mesh, uDry, uSurge, isDry: uDry.value >= 1 });
      scene.add(mesh);
    });

    const many = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.frustumCulled = false;
      for (let i = 0; i < count; i++) mesh.setColorAt(i, new THREE.Color('#ffffff'));
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    };
    this.balls = many(new THREE.IcosahedronGeometry(1, 3), awake('#ffffff'), MOST);
    this.rings = many(
      new THREE.TorusGeometry(1, 0.055, 5, 36).rotateX(Math.PI / 2),
      glow('#ffffff', 1.15),
      MOST + 3,
    );
    const outline = [
      [0, -8],
      [44, -8],
      [57, -5],
      [61, 2],
      [56, 10],
      [44, 15],
      [28, 12],
      [14, 8],
      [0, 9],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    this.caps = many(
      new THREE.LatheGeometry(new THREE.SplineCurve(outline).getPoints(18), 30),
      awake('#ffffff'),
      3,
    );
    const coil = new THREE.CatmullRomCurve3(
      Array.from({ length: 22 }, (_, i) => {
        const angle = (i / 21) * Math.PI * 5;
        return new THREE.Vector3(Math.cos(angle) * 27, (i / 21) * 34, Math.sin(angle) * 27);
      }),
    );
    this.coils = many(new THREE.TubeGeometry(coil, 44, 6, 6), awake(INK), 3);
    this.beads = many(new THREE.IcosahedronGeometry(1, 1), glow('#ffffff', 1.3), BEADS * 3);
    this.caps.castShadow = this.balls.castShadow = true;
  }

  update({ world, events, dt, time, calm }: Frame): void {
    this.time.value = calm ? time * 0.3 : time;
    const road = roadOf(world);
    this.straws.forEach((straw, which) => {
      const feeds = isFeeding(world, which);
      const { uDry, uSurge } = straw;
      uDry.value = feeds ? 0 : Math.min(1, uDry.value + dt / DRY);
      if (uSurge.value >= 0) uSurge.value = uSurge.value > 1.1 ? -1 : uSurge.value + dt / SURGE;
      if (events.some(({ type, n }) => type === 'feed' && n === which)) uSurge.value = 0;
      straw.mesh.visible = uDry.value < 1;
    });

    const { place } = this;
    const colour = new THREE.Color();
    let [balls, rings, helps, beads] = [0, 0, 0, 0];
    const put = (mesh: THREE.InstancedMesh, i: number, tint: string): void => {
      place.updateMatrix();
      mesh.setMatrixAt(i, place.matrix);
      mesh.setColorAt(i, colour.set(tint));
    };
    const tintOf = (which: number): string => TINT_COLORS[TINTS[which % TINTS.length]!];
    place.rotation.set(0, 0, 0);
    for (const { which, x, y, away } of road.morsels.slice(0, MOST)) {
      // Round, wobbling with greed, and with a light ring round it: this one can be had.
      const wobble = calm ? 0 : 0.1 * Math.sin(away * 0.09);
      const floor = heightAt(x, y);
      place.position.set(x, floor + 24, y);
      place.scale.set(27 * (1 + wobble), 27 * (1 - wobble), 27 * (1 + wobble));
      put(this.balls, balls++, tintOf(which));
      const wide = 46 + (calm ? 0 : 5 * Math.sin(time * 9));
      place.position.y = floor + 5;
      place.scale.set(wide, 40, wide);
      put(this.rings, rings++, MINT);
    }
    for (const { which, x, y, age, isSpent } of road.helps) {
      const t = isSpent ? 1 - age / 0.45 : age / ROAD.rises;
      if (t <= 0) continue;
      const up = Math.min(1, t);
      const rise = isSpent ? up : 1 - Math.exp(-7 * up) * Math.cos(11 * up);
      const breath = calm ? 1 : 1 + 0.08 * Math.sin(time * 4 + which);
      const floor = heightAt(x, y);
      const size = 0.72;
      place.rotation.y = calm ? 0 : time * 0.8;
      place.position.set(x, floor, y);
      place.scale.set(size, size * rise * breath + 0.01, size);
      put(this.coils, helps, '#ffffff');
      place.position.y = floor + 34 * size * rise * breath + 5;
      place.scale.setScalar(size * Math.max(0.01, rise));
      put(this.caps, helps++, tintOf(which));
      if (isSpent) continue;
      const out = calm ? 0.4 : (time * 0.8 + which / 3) % 1;
      place.position.y = floor + 6;
      place.scale.set(44 + 44 * out, 60 * (1 - out) + 1, 44 + 44 * out);
      put(this.rings, rings++, tintOf(which));
      // The arc it throws you along, with a light running down it.
      for (let i = 0; i < BEADS; i++) {
        const along = 0.08 + (i / BEADS) * 0.8;
        const run = calm ? 0.5 : (((time * 1.2 - i / BEADS) % 1) + 1) % 1;
        place.position.set(x * (1 - along), floor + 40 + 640 * along * (1 - along), y * (1 - along));
        place.scale.setScalar(up * (6 + 8 * (1 - run) ** 4));
        put(this.beads, beads++, tintOf(which));
      }
    }
    for (const [mesh, count] of [
      [this.balls, balls],
      [this.rings, rings],
      [this.caps, helps],
      [this.coils, helps],
      [this.beads, beads],
    ] as const) {
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
