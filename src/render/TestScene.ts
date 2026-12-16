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

export interface TestScene {
  scene: Scene;
  camera: PerspectiveCamera;
  sun: DirectionalLight;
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
  const spin = new URLSearchParams(typeof location !== 'undefined' ? location.search : '').get('spin');
  const fixedYaw = spin === null ? null : Number(spin);
  let yaw = 0;

  return {
    scene,
    camera,
    sun,
    update(frameMs: number): void {
      if (fixedYaw !== null && Number.isFinite(fixedYaw)) yaw = fixedYaw;
      else yaw += 0.35 * frameMs * 0.001;
      for (const c of chars) c.rotation.y = yaw;
    },
  };
}
