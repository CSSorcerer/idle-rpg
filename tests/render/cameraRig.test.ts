import { describe, expect, it } from 'vitest';
import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { CAMERA_RIG_DEFAULT } from '../../src/data/arenas';
import { CameraRig, cueEnvelope } from '../../src/render/CameraRig';
import { CAMERA_CUES, CAMERA_CUE_IDS } from '../../src/data/presentation';

const def = CAMERA_RIG_DEFAULT;

function setup() {
  const bus = new EventBus<GameEvents>();
  const cam = new PerspectiveCamera();
  const rig = new CameraRig(cam, def, bus);
  const target = new Object3D();
  rig.follow(target);
  return { bus, cam, rig, target };
}

describe('CameraRig', () => {
  it('snap: kamera hedef + ofsette, bakış ofsetine bakar', () => {
    const { cam, target, rig } = setup();
    target.position.set(2, 0, -3);
    rig.snap();
    expect(cam.position.x).toBeCloseTo(2 + def.offset[0], 6);
    expect(cam.position.y).toBeCloseTo(def.offset[1], 6);
    expect(cam.position.z).toBeCloseTo(-3 + def.offset[2], 6);
    const fwd = cam.getWorldDirection(new Vector3());
    const want = new Vector3(2 + def.lookOffset[0], def.lookOffset[1], -3 + def.lookOffset[2]).sub(cam.position).normalize();
    expect(fwd.dot(want)).toBeCloseTo(1, 5);
    expect(cam.fov).toBe(def.fov);
  });

  it('takip yumuşak: ilk adımda kısmen, zamanla hedefe yakınsar; kare hızından bağımsız', () => {
    const a = setup();
    const b = setup();
    a.target.position.set(4, 0, 0);
    b.target.position.set(4, 0, 0);
    a.rig.update(0.1);
    expect(a.rig.focus.x).toBeGreaterThan(0.5);
    expect(a.rig.focus.x).toBeLessThan(4);
    for (let i = 0; i < 9; i++) a.rig.update(0.1);
    for (let i = 0; i < 60; i++) b.rig.update(1 / 60);
    expect(a.rig.focus.x).toBeCloseTo(b.rig.focus.x, 4);
    for (let i = 0; i < 50; i++) a.rig.update(0.1);
    expect(a.rig.focus.x).toBeCloseTo(4, 3);
  });

  it('bus ile sarsıntı: kamerayı oynatır, trauma sönümlenir, sonra tam yerine döner', () => {
    const { bus, cam, rig } = setup();
    rig.update(0.016);
    const rest = cam.position.clone();
    const restQ = cam.quaternion.clone();
    bus.emit('camera:shake', { strength: 0.8 });
    expect(rig.trauma).toBeCloseTo(0.8, 6);
    let maxDev = 0;
    for (let i = 0; i < 20; i++) {
      rig.update(0.016);
      maxDev = Math.max(maxDev, cam.position.distanceTo(rest));
    }
    expect(maxDev).toBeGreaterThan(0.01);
    expect(maxDev).toBeLessThan(def.shakeMaxOffset * 2);
    for (let i = 0; i < 200; i++) rig.update(0.016);
    expect(rig.trauma).toBe(0);
    expect(cam.position.distanceTo(rest)).toBeLessThan(1e-9);
    expect(cam.quaternion.angleTo(restQ)).toBeLessThan(1e-6);
  });

  it('trauma 1 ile sınırlı; negatif/0 yok sayılır; dispose aboneliği kaldırır', () => {
    const { bus, rig } = setup();
    rig.shake(0.7);
    rig.shake(0.7);
    expect(rig.trauma).toBe(1);
    rig.shake(-1);
    rig.shake(0);
    expect(rig.trauma).toBe(1);
    for (let i = 0; i < 100; i++) rig.update(0.05);
    rig.dispose();
    bus.emit('camera:shake', { strength: 0.5 });
    expect(rig.trauma).toBe(0);
  });

  it('dispose camera:cue aboneliğini de kaldırır', () => {
    const { bus, rig } = setup();
    rig.dispose();
    bus.emit('camera:cue', { cue: 'bossIntro', x: 0, z: -3 });
    expect(rig.cueActive()).toBe(false);
  });
});

describe('CameraRig sinematik ipuçları (Görev 15)', () => {
  it('zarf: girişte 0, tutmada 1, sonda 0; sürekli; veri tutarlı', () => {
    for (const id of CAMERA_CUE_IDS) {
      const d = CAMERA_CUES[id];
      expect(d.attack + d.release).toBeLessThanOrEqual(d.duration);
      expect(d.zoom).toBeGreaterThanOrEqual(0);
      expect(d.zoom).toBeLessThan(0.5);
      expect(cueEnvelope(d, 0)).toBe(0);
      expect(cueEnvelope(d, d.duration)).toBe(0);
      expect(cueEnvelope(d, -0.1)).toBe(0);
      expect(cueEnvelope(d, d.attack + 1e-6)).toBeCloseTo(1, 4);
      let prev = 0;
      for (let t = 0; t <= d.duration; t += 0.001) {
        const e = cueEnvelope(d, t);
        expect(Math.abs(e - prev)).toBeLessThan(0.05);
        prev = e;
      }
    }
  });

  it('boss girişi: kamera boss\'a yaklaşır/kayar, FOV daralır, süre sonunda tam yerine döner', () => {
    const { bus, cam, rig } = setup();
    rig.update(0.016);
    const rest = cam.position.clone();
    const d = CAMERA_CUES.bossIntro;
    bus.emit('camera:cue', { cue: 'bossIntro', x: 1.5, z: -3 });
    expect(rig.cueActive('bossIntro')).toBe(true);
    let t = 0;
    while (t < d.attack + 0.05) {
      rig.update(0.016);
      t += 0.016;
    }
    expect(rig.cine.weight).toBeCloseTo(1, 3);
    expect(cam.position.distanceTo(rest)).toBeGreaterThan(0.5);
    expect(cam.position.x).toBeGreaterThan(rest.x); // boss'a (x+) doğru kayma
    expect(cam.position.z).toBeLessThan(rest.z); // öne (−Z) yaklaşma
    expect(cam.fov).toBeCloseTo(def.fov + d.fov, 4);
    while (t < d.duration + 0.1) {
      rig.update(0.016);
      t += 0.016;
    }
    expect(rig.cueActive()).toBe(false);
    expect(cam.position.distanceTo(rest)).toBeLessThan(1e-9);
    expect(cam.fov).toBe(def.fov);
  });

  it('kare hızından bağımsız: 60 FPS ve 10 FPS aynı anda aynı kamera', () => {
    const a = setup();
    const b = setup();
    for (const s of [a, b]) s.bus.emit('camera:cue', { cue: 'mythicFocus', x: -1, z: -2 });
    a.bus.emit('camera:cue', { cue: 'phasePunch' });
    b.bus.emit('camera:cue', { cue: 'phasePunch' });
    for (let k = 1; k <= 15; k++) {
      for (let i = 0; i < 6; i++) a.rig.update(1 / 60);
      b.rig.update(0.1);
      expect(a.cam.position.distanceTo(b.cam.position)).toBeLessThan(1e-6);
      expect(a.cam.fov).toBeCloseTo(b.cam.fov, 6);
      expect(a.rig.cine.weight).toBeCloseTo(b.rig.cine.weight, 6);
    }
  });

  it('yeniden tetikleme zarfı sıçratmaz; ipuçları toplanır, zoom sınırlı', () => {
    const { rig } = setup();
    const d = CAMERA_CUES.bossIntro;
    rig.cue('bossIntro');
    let t = 0;
    while (t < d.duration - d.release * 0.5) {
      rig.update(0.02);
      t += 0.02;
    }
    const before = rig.cine.weight;
    expect(before).toBeGreaterThan(0.1);
    expect(before).toBeLessThan(0.95);
    rig.cue('bossIntro');
    rig.update(0.001);
    expect(Math.abs(rig.cine.weight - before)).toBeLessThan(0.02);
    // Hepsi birden: toplam zoom ≤ 0.6.
    for (const id of CAMERA_CUE_IDS) rig.cue(id);
    for (let i = 0; i < 10; i++) rig.update(0.03);
    expect(rig.cine.zoom).toBeLessThanOrEqual(0.6);
    expect(rig.cine.zoom).toBeGreaterThan(CAMERA_CUES.bossIntro.zoom * 0.5);
  });
});
