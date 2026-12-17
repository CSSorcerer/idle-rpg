/**
 * Yerel uygulama yaşam döngüsü (Görev 19). Yalnızca Capacitor kabuğunda: `pause/resume` ve donanım geri tuşu.
 * Tarayıcıda `visibilitychange` yolu (GameLoop + SaveManager) aynı işi yapar; yerelde de WebView görünürlüğü
 * değişir ama `pause` daha erken ve güvenilir geldiği için ikisi birlikte bağlanır (işlemler idempotent).
 */
import { isNative } from './native';

export interface LifecycleHooks {
  /** Uygulama arka plana gitti: render/sim dursun, hemen kaydet. */
  pause(): void;
  /** Ön plana döndü: geçen süre (sınırlı) işlensin, fazlası çevrimdışı ödül. */
  resume(): void;
  /** Donanım geri tuşu. */
  back(): void;
}

export interface NativeApp {
  exit(): void;
}

/** Yerelde App eklentisini bağlar; tarayıcıda null. */
export async function bindNativeLifecycle(h: LifecycleHooks): Promise<NativeApp | null> {
  if (!isNative()) return null;
  const { App } = await import('@capacitor/app');
  await App.addListener('pause', () => h.pause());
  await App.addListener('resume', () => h.resume());
  // Dinleyici varken WebView'in varsayılan geri davranışı (geçmiş/çıkış) devre dışı kalır.
  await App.addListener('backButton', () => h.back());
  return { exit: () => void App.exitApp() };
}
