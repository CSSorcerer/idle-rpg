import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor Android paketi (TD-11, Görev 19). Web derlemesi (`dist`, göreli `base: './'`) WebView'e kopyalanır:
 * `npm run android:sync` = build + `cap sync android`. Ağ yok; oyun tamamen yerel varlıklarla çalışır.
 */
const config: CapacitorConfig = {
  appId: 'com.darkidle.rpg',
  appName: 'Dark Idle RPG',
  webDir: 'dist',
  android: {
    // Koyu açılış: WebView yüklenene kadar arka plan (index.html ile aynı).
    backgroundColor: '#0b0b10',
  },
  plugins: {
    // Kenardan kenara + güvenli alan: `css` → `--safe-area-inset-*` değişkenleri de enjekte edilir (eski WebView'ler).
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover', style: 'DARK' },
  },
};

export default config;
