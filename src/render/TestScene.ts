/**
 * GEÇİCİ test sahnesi (Görev 1). Render hattını, gölgeyi ve kaliteyi doğrulamak için.
 * Görev 3'te (ortam temeli) kaldırılacak.
 */
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from 'three';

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
  camera.position.set(5, 4, 7);
  camera.lookAt(0, 0.5, 0);

  scene.add(new HemisphereLight(0x8a84b8, 0x2a2018, 0.6));

  const sun = new DirectionalLight(0xffe2c0, 2.2);
  sun.position.set(6, 10, 4);
  const sc = sun.shadow.camera;
  sc.left = -6;
  sc.right = 6;
  sc.top = 6;
  sc.bottom = -6;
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

  const cube = new Mesh(
    new BoxGeometry(1, 1, 1),
    new MeshStandardMaterial({ color: 0x9b2b2b, roughness: 0.5, metalness: 0.2 }),
  );
  cube.position.y = 1;
  cube.castShadow = true;
  scene.add(cube);

  return {
    scene,
    camera,
    sun,
    update(frameMs: number): void {
      const k = frameMs * 0.001;
      cube.rotation.y += 0.8 * k;
      cube.rotation.x += 0.4 * k;
    },
  };
}
