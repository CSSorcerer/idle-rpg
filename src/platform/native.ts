/**
 * Platform soyutlaması (Görev 19, TD-11). Oyun kodu Capacitor'ı doğrudan değil bu modül üzerinden görür;
 * tarayıcıda (Pages / dev) `isNative()` false döner ve yerel eklentiler hiç yüklenmez.
 */
import { Capacitor } from '@capacitor/core';

export type PlatformId = 'web' | 'android' | 'ios';

/** Capacitor yerel kabuğunda mı (Android APK)? */
export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

export function platformId(): PlatformId {
  const p = Capacitor.getPlatform();
  return p === 'android' || p === 'ios' ? p : 'web';
}
