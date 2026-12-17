/**
 * Blob gölge (Görev 15, TD-10): `low` kalitede gerçek gölge kapalıyken karakterlerin altında yumuşak koyu disk.
 * Tek InstancedMesh (tek draw call), örnek başına opaklık (spawn/solma ile birlikte). Kullanım her karede:
 * `begin()` → `add(x, z, r, a)` … → `end()`. update tahsissiz.
 */
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { BLOB_SHADOW } from '../data/presentation';

const VERT = /* glsl */ `
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vA;
  void main() {
    vUv = uv;
    vA = aAlpha;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  }`;

const FRAG = /* glsl */ `
  varying vec2 vUv;
  varying float vA;
  void main() {
    float r = length(vUv * 2.0 - 1.0);
    float a = 1.0 - smoothstep(0.2, 1.0, r);
    gl_FragColor = vec4(0.0, 0.0, 0.0, vA * a);
  }`;

const _m = new Matrix4();

export class BlobShadows {
  readonly mesh: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private readonly alpha: InstancedBufferAttribute;
  private n = 0;
  /** false → hiç çizilmez (medium/high: gerçek gölge var). */
  enabled = false;

  constructor(readonly capacity: number = BLOB_SHADOW.capacity) {
    const geo = new PlaneGeometry(2, 2);
    geo.rotateX(-Math.PI / 2);
    this.alpha = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.alpha.setUsage(DynamicDrawUsage);
    geo.setAttribute('aAlpha', this.alpha);
    const mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    });
    this.mesh = new InstancedMesh(geo, mat, capacity);
    this.mesh.name = 'blobShadows';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** Çizilen örnek sayısı. */
  get count(): number {
    return this.mesh.count;
  }

  begin(): void {
    this.n = 0;
  }

  /** Disk ekle: (x, z) merkez, r yarıçap (m), a opaklık çarpanı (0..1). Kapasite dolunca yok sayılır. */
  add(x: number, z: number, r: number, a: number): void {
    if (!this.enabled || this.n >= this.capacity || !(a > 0.001) || !(r > 0)) return;
    _m.makeScale(r, 1, r).setPosition(x, BLOB_SHADOW.y, z);
    this.mesh.setMatrixAt(this.n, _m);
    this.alpha.setX(this.n, Math.min(1, a) * BLOB_SHADOW.opacity);
    this.n++;
  }

  end(): void {
    const n = this.enabled ? this.n : 0;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.alpha.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
