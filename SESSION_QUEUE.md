# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #18 ← #19 ← Görev 18 PR`) `main`e birleşmesi kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 19: Capacitor Android paketi + cihaz performans testi (ROADMAP #19)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 19'u yap. TECHNICAL_DECISIONS.md'den yalnızca TD-11 (Android paketleme = Capacitor), TD-10 (kalite) ve §4 Bütçeler'e bak. Bitince dur ve rapor ver.

**Kapsam:** (1) Capacitor (sabit sürüm) ekle: `capacitor.config.ts` (appId, appName, `webDir: dist`), `npx cap add android` ile `android/` projesi (gerekirse yalnız yapılandırma dosyaları; büyük ikili/gradle önbelleği commit edilmez, `.gitignore`), `npm run android:sync` (build + `cap sync`) betiği. Vite `base` göreli (`./`) — Pages ve WebView ikisinde de çalışmalı (Pages yolu bozulmasın). (2) Uygulama yaşam döngüsü: Capacitor `App` `pause/resume` → kayıt + çevrimdışı ödül (mevcut `visibilitychange` yolu yeterliyse belgele), Android geri tuşu → açık sayfa/pencereyi kapat, en üstteyse çıkış onayı; ekran yönü portre kilidi, durum çubuğu/güvenli alan (`env(safe-area-inset-*)`) HUD/alt menü için. (3) Platform soyutlaması: `platform/` altında `isNative()`; mağaza sağlayıcıları (Görev 18 `PurchaseProvider`/`AdProvider`) hâlâ mock — yalnız seçim noktası hazırlanır (Görev 20). (4) Performans: otomatik kalite seçimi (TD-10; ilk açılışta kısa FPS ölçümü → low/medium/high, kullanıcı seçimi kayıtta öncelikli), 30 FPS kilit seçeneği (Ayarlar), arka planda render durdurma doğrulaması. (5) CI: Android derlemesi mümkünse ayrı iş (JDK + Gradle `assembleDebug`), değilse belgele. Testler: otomatik kalite karar fonksiyonu (FPS örnekleri → seviye, histerezis), geri tuşu yığını (UI durumuna göre ne kapanır), güvenli alan CSS'in smoke'ta taşma üretmediği. Smoke: mevcut kontroller + `?q` olmadan otomatik kalite seçilir, konsol hatası yok. **APK'nın cihazda denenmesi ve FPS/ısınma ölçümü kullanıcı gerektirir** — APK derlenebiliyorsa yolunu ve adımları PROJECT_STATE'e yaz, ölçüm sonucunu "kullanıcıda bekliyor" olarak işaretle.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel/işitsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 20: Gerçek IAP/reklam eklentileri (ROADMAP #20; Görev 18 `PurchaseProvider`/`AdProvider` arayüzüne takılır; mağaza hesapları/anahtarlar kullanıcı gerektirir).
