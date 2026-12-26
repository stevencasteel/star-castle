// Puts the picture together. Each part owns its own file or folder; this only calls them in turn.
import * as THREE from 'three';
import type { GameEvent, World } from '../model/index.ts';
import { CameraRig } from './camera.ts';
import { Carried, Gifts } from './charms/index.ts';
import { DuelView } from './duel.ts';
import { Drift } from './drift.ts';
import { Drops } from './drops.ts';
import { Coins } from './coins.ts';
import { Effects } from './effects.ts';
import { Feeds } from './feeds.ts';
import { Fountain } from './fountain.ts';
import { Ground, PaintTexture } from './ground.ts';
import { Hero } from './hero.ts';
import type { AdaptiveQuality } from './lens/index.ts';
import { FinalLens } from './lens/index.ts';
import { Light } from './light.ts';
import { TIME } from './materials.ts';
import type { Scenery } from './scenery.ts';
import { WHITE_SCENERY } from './scenery.ts';
import type { Frame, Part } from './part.ts';
import { Springs } from './springs.ts';
import { Shots } from './shots.ts';
import { Streams } from './streams.ts';
import { Thrift } from './thrift.ts';
import { Warnings } from './warnings.ts';

/** Making shaders may take this long at most, in milliseconds. Then the rest is made as it is needed. */
const PATIENCE = 6000;
const kept = new WeakSet<object>();
/** One material for each shader we have written ourselves. As long as it lives, the next land finds the shader ready. */
const written = new Map<string, THREE.Material>();
function isKeeper(material: THREE.ShaderMaterial): boolean {
  const code = material.vertexShader + material.fragmentShader;
  if (!written.has(code)) written.set(code, material);
  return written.get(code) === material;
}

/** One for each canvas, for as long as the page lives: it remembers its shaders from land to land. */
const renderers = new WeakMap<HTMLCanvasElement, THREE.WebGLRenderer>();
function rendererFor(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const old = renderers.get(canvas);
  if (old) return old;
  // Smooth edges come from the film in lens.ts, the canvas needs none of its own.
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  // Asking the driver about every shader makes it wait for each. Only while we build the game is that worth it.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.shadowMap.enabled = true;
  renderers.set(canvas, renderer);
  return renderer;
}

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  private readonly parts: Part[];
  private readonly lens: FinalLens;
  private readonly thrift: Thrift;
  /** Everything that ever stood in the scene, also what has left it since. */
  private readonly ever = new Set<THREE.Object3D>();
  private time = 0;
  /** 0 to 1 while you meet the creature for the first time. */
  greets?: number | undefined;

  constructor(
    canvas: HTMLCanvasElement,
    world: World,
    scenery: Scenery = WHITE_SCENERY,
    quality?: AdaptiveQuality,
  ) {
    this.renderer = rendererFor(canvas);
    this.lens = new FinalLens(this.renderer, quality);
    const { scene } = this;
    scene.addEventListener('childadded', ({ child }) => this.ever.add(child));
    const paint = new PaintTexture(world);
    this.parts = [
      new Light(scene, this.renderer, scenery.look),
      paint,
      new Ground(scene, paint, scenery.look),
      new Drift(scene, paint, scenery.look.floats),
      new Drops(scene),
      new Springs(scene),
      new Feeds(scene, world),
      new Gifts(scene),
      ...scenery.parts(scene, paint, world),
      new DuelView(scene),
      new Hero(scene),
      new Carried(scene),
      new Shots(scene),
      new Warnings(scene),
      new Streams(scene),
      new Effects(scene),
      new Coins(scene),
      new Fountain(scene),
    ];
    this.thrift = new Thrift(scene);
    this.resize();
  }

  /** Moves the picture on. Drawing it is separate, so that tests can skip it. */
  update(world: World, events: readonly GameEvent[], dt: number, calm: boolean): void {
    this.time += dt;
    TIME.value = this.time;
    this.rig.update(world, events, dt, this.time, calm);
    const { sees: focus, lens } = this.rig;
    const frame: Frame = { world, events, dt, time: this.time, focus, lens, calm };
    if (this.greets !== undefined) frame.greets = this.greets;
    for (const part of this.parts) part.update(frame);
  }

  /** One more part, drawn after all the others. */
  add(part: Part): void {
    this.parts.push(part);
  }

  /** Gives back everything it has put on the graphics card. */
  dispose(): void {
    this.thrift.dispose();
    for (const part of this.parts) part.dispose?.();
    const release = (it: THREE.Object3D): void => {
      if (!(it instanceof THREE.Mesh || it instanceof THREE.Points || it instanceof THREE.Line)) return;
      it.geometry.dispose();
      for (const material of [it.material].flat()) {
        const { uniforms = {} } = material as THREE.ShaderMaterial;
        for (const value of [
          ...Object.values(material),
          ...Object.values(uniforms).map(({ value }) => value),
        ])
          if (value instanceof THREE.Texture) value.dispose();
        if (!(material instanceof THREE.ShaderMaterial && isKeeper(material))) material.dispose();
      }
      if (it instanceof THREE.InstancedMesh) it.dispose();
    };
    for (const it of this.ever) it.traverse(release);
    this.ever.clear();
    this.lens.dispose();
  }

  /** Has the card make every shader of this land now, also for what is still hidden or not yet there, so that nothing
   * stutters the first time a thief, a shot or an attack shows itself. */
  async warm(): Promise<void> {
    const { renderer, scene, lens, rig } = this;
    const stage = new THREE.Group();
    for (const part of this.parts) for (const it of part.rehearse?.() ?? []) stage.add(it);
    scene.add(stage);
    lens.aim();
    const made = renderer.compileAsync(scene, rig.lens).catch(() => {});
    renderer.setRenderTarget(null);
    await Promise.race([made, new Promise((done) => setTimeout(done, PATIENCE))]);
    this.showAll();
    scene.remove(stage);
    // Keep them for the next land: most are the same everywhere.
    for (const program of renderer.info.programs ?? []) {
      if (kept.has(program)) continue;
      kept.add(program);
      program.usedTimes++;
    }
  }

  /** Draws once with everything on the stage, also what is hidden, put away or out of view: shapes, pictures and shadows are
   * on the card from then on. Nobody sees it. */
  private showAll(): void {
    const before: (() => void)[] = [];
    this.scene.traverse((it) => {
      const { visible, frustumCulled } = it;
      it.visible = true;
      it.frustumCulled = false;
      const count = it instanceof THREE.InstancedMesh ? it.count : 0;
      if (it instanceof THREE.InstancedMesh) it.count = Math.max(1, count);
      before.push(() => {
        Object.assign(it, { visible, frustumCulled });
        if (it instanceof THREE.InstancedMesh) it.count = count;
      });
    });
    this.lens.draw(this.scene, this.rig.lens);
    for (const undo of before) undo();
  }

  draw(): void {
    this.thrift.before(this.rig.lens);
    this.lens.draw(this.scene, this.rig.lens);
    this.thrift.after();
  }

  resize(): void {
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.lens.resize();
    this.rig.resize(innerWidth / Math.max(1, innerHeight));
  }
}
