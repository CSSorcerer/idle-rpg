import { describe, expect, it } from 'vitest';
import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { CAMERA_RIG_DEFAULT } from '../../src/data/arenas';
import { CameraRig } from '../../src/render/CameraRig';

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
});
