/**
 * PMREM ortam haritası: gradyan gökyüzü küresi + birkaç parlak panelden oluşan küçük sahne bir kez
 * `PMREMGenerator.fromScene` ile işlenir. Metal malzemelerin yansıma/parlaklık kaynağı.
 */
import {
  BackSide,
  DoubleSide,
  BufferAttribute,
  Color,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { ArenaDef } from '../../data/arenas';

const DEG = Math.PI / 180;

/** Ortam sahnesini kurar (WebGL gerektirmez; test edilebilir). */
export function buildEnvScene(env: ArenaDef['env']): Scene {
  const scene = new Scene();
  const sky = new SphereGeometry(10, 24, 12);
  const pos = sky.attributes.position as BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const top = new Color(env.skyTop);
  const hor = new Color(env.skyHorizon);
  const gnd = new Color(env.groundColor);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 10;
    if (h >= 0) c.copy(hor).lerp(top, Math.pow(h, 0.6));
    else c.copy(hor).lerp(gnd, Math.min(1, -h * 4));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  sky.setAttribute('color', new BufferAttribute(colors, 3));
  scene.add(new Mesh(sky, new MeshBasicMaterial({ vertexColors: true, side: BackSide })));

  for (const p of env.panels) {
    const m = new MeshBasicMaterial({ color: new Color(p.color).multiplyScalar(p.intensity), side: DoubleSide });
    const mesh = new Mesh(new PlaneGeometry(p.size, p.size), m);
    const el = p.elevation * DEG;
    const az = p.azimuth * DEG;
    mesh.position.set(Math.cos(el) * Math.sin(az) * 8, Math.sin(el) * 8, Math.cos(el) * Math.cos(az) * 8);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  }
  return scene;
}

function disposeScene(scene: Scene): void {
  scene.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    }
  });
}

/** Bölge yüklenirken bir kez çağrılır. Dönen doku `scene.environment` olarak kullanılır. */
export function createEnvMap(renderer: WebGLRenderer, env: ArenaDef['env']): Texture {
  const pmrem = new PMREMGenerator(renderer);
  const scene = buildEnvScene(env);
  const rt = pmrem.fromScene(scene, 0.035);
  disposeScene(scene);
  pmrem.dispose();
  return rt.texture;
}
