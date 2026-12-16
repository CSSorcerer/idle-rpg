import { describe, expect, it, vi } from 'vitest';
import { GameLoop } from '../../src/core/GameLoop';
import { EventBus } from '../../src/core/EventBus';

function make(onOverflow = vi.fn()) {
  const onTick = vi.fn();
  const loop = new GameLoop({ onTick, onOverflow, now: () => 0 });
  return { loop, onTick, onOverflow };
}

describe('GameLoop sabit adım', () => {
  it('varsayılanlar 100 ms adım ve 5 sn sınır', () => {
    const { loop } = make();
    expect(loop.stepMs).toBe(100);
    expect(loop.maxAccumulatedMs).toBe(5000);
  });

  it('geçen süreye göre doğru sayıda adım çalıştırır', () => {
    const { loop, onTick } = make();
    expect(loop.advance(250)).toBe(2);
    expect(loop.accumulatedMs).toBeCloseTo(50);
    expect(loop.advance(50)).toBe(1);
    expect(loop.accumulatedMs).toBeCloseTo(0);
    expect(onTick).toHaveBeenCalledTimes(3);
    expect(onTick).toHaveBeenCalledWith(100);
    expect(loop.tickCount).toBe(3);
  });

  it('küçük kareler birikir (16.67 ms × 60 ≈ 10 adım)', () => {
    const { loop } = make();
    let steps = 0;
    for (let i = 0; i < 60; i++) steps += loop.advance(1000 / 60);
    expect(steps).toBe(10);
  });

  it('negatif/sıfır/NaN süre adım üretmez', () => {
    const { loop, onTick } = make();
    expect(loop.advance(0)).toBe(0);
    expect(loop.advance(-500)).toBe(0);
    expect(loop.advance(Number.NaN)).toBe(0);
    expect(onTick).not.toHaveBeenCalled();
  });
});

describe('GameLoop birikim sınırı', () => {
  it('5 sn üstü kesilir, en fazla 50 adım çalışır, fazlası bildirilir', () => {
    const { loop, onOverflow } = make();
    const steps = loop.advance(60_000);
    expect(steps).toBe(50);
    expect(onOverflow).toHaveBeenCalledTimes(1);
    expect(onOverflow).toHaveBeenCalledWith(55_000);
    expect(loop.accumulatedMs).toBe(0);
  });

  it('tam sınırda taşma bildirilmez', () => {
    const { loop, onOverflow } = make();
    expect(loop.advance(5000)).toBe(50);
    expect(onOverflow).not.toHaveBeenCalled();
  });

  it('artık birikim ile toplam sınırı aşınca yalnız fark düşer', () => {
    const { loop, onOverflow } = make();
    loop.advance(50); // 0 adım, birikim 50
    expect(loop.advance(5000)).toBe(50);
    expect(onOverflow).toHaveBeenCalledWith(50);
  });
});

describe('EventBus', () => {
  it('tipli yayın, off ve once', () => {
    const bus = new EventBus<{ a: number; b: string }>();
    const fa = vi.fn();
    const fb = vi.fn();
    const off = bus.on('a', fa);
    bus.once('b', fb);
    bus.emit('a', 1);
    bus.emit('b', 'x');
    bus.emit('b', 'y');
    off();
    bus.emit('a', 2);
    expect(fa).toHaveBeenCalledTimes(1);
    expect(fa).toHaveBeenCalledWith(1);
    expect(fb).toHaveBeenCalledTimes(1);
    expect(fb).toHaveBeenCalledWith('x');
  });
});
