/**
 * GEÇİCİ test sahnesi (Görev 1). Render hattını, gölgeyi ve kaliteyi doğrulamak için.
 * Görev 3'te (ortam temeli) kaldırılacak.
 */
import {
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  type Object3D,
} from 'three';
import { ENEMY_GRAVE_SOLDIER, HERO_KNIGHT } from '../data/characters';
import { createHumanoid } from '../procgen/humanoid/HumanoidGenerator';
import { AnimationController } from '../entities/AnimationController';

export interface TestScene {
  scene: Scene;
  camera: PerspectiveCamera;
  sun: DirectionalLight;
  anims: AnimationController[];
  update: (frameMs: number) => void;
}

export function createTestScene(): TestScene {
  const scene = new Scene();
  const bg = new Color(0x15131c);
  scene.background = bg;
  scene.fog = new Fog(bg, 12, 40);

  const camera = new PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 1.6, 6.2);
  camera.lookAt(0, 1.0, 0);

  scene.add(new HemisphereLight(0x8a84b8, 0x2a2018, 0.6));

  const sun = new DirectionalLight(0xffe2c0, 2.2);
  sun.position.set(6, 10, 4);
  const sc = sun.shadow.camera;
  sc.left = -4;
  sc.right = 4;
  sc.top = 4;
  sc.bottom = -4;
  sc.near = 1;
  sc.far = 30;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const ground = new Mesh(
    new PlaneGeometry(80, 80),
    new MeshStandardMaterial({ color: 0x3a3430, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Görev 2: prosedürel humanoidler (kahraman + 2 düşman varyasyonu). Döner tabla.
  const chars: Object3D[] = [];
  const hero = createHumanoid(HERO_KNIGHT);
  chars.push(hero);
  for (const [i, seed] of [1, 2].entries()) {
    const e = createHumanoid(ENEMY_GRAVE_SOLDIER, seed);
    e.position.set(i === 0 ? -1.6 : 1.6, 0, -0.6);
    chars.push(e);
  }
  const turntable = new Group();
  for (const c of chars) turntable.add(c);
  scene.add(turntable);
  const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const spin = params.get('spin');
  const fixedYaw = spin === null ? null : Number(spin);
  let yaw = 0;

  // Görev 2b: her karakter farklı klip. ?anim=<Klip>&at=<sn> → hepsi o klipte, o anda donar.
  const anims = chars.map((c) => new AnimationController(c));
  const [heroAc, runAc, hitAc] = anims as [AnimationController, AnimationController, AnimationController];
  runAc.setBase('Run', 0);
  const forced = params.get('anim');
  const frozen = forced !== null && heroAc.has(forced);
  if (frozen) {
    const at = Number(params.get('at') ?? 0);
    for (const a of anims) a.pose(forced, Number.isFinite(at) ? at : 0);
  }
  let demoT = 0;
  let hitCount = 0;
  let deadTicks = 0;

  return {
    scene,
    camera,
    sun,
    anims,
    update(frameMs: number): void {
      const dt = Math.min(frameMs, 100) * 0.001;
      if (fixedYaw !== null && Number.isFinite(fixedYaw)) yaw = fixedYaw;
      else yaw += 0.35 * dt;
      for (const c of chars) c.rotation.y = yaw;
      if (frozen) return;
      // Demo: kahraman 2.4 sn'de bir saldırır; sağdaki düşman 1.6 sn'de bir darbe alır, 4. darbede ölür.
      const prev = demoT;
      demoT += dt;
      if (Math.floor(demoT / 2.4) !== Math.floor(prev / 2.4)) heroAc.play('Attack1');
      if (Math.floor(demoT / 1.6) !== Math.floor(prev / 1.6)) {
        if (hitAc.isLocked) {
          if (++deadTicks >= 2) {
            deadTicks = 0;
            hitAc.revive();
          }
        }
        else hitAc.play(++hitCount % 4 === 0 ? 'Death' : 'Hit');
      }
      for (const a of anims) a.update(dt);
    },
  };
}
