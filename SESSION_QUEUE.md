# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görsel kalite — kullanıcı geri bildirimi (sıradaki oturumun tek görevi)

Aşama 1–5 dalları yığılı: `claude/visual-quality-1` (#26) ← `-2` (#27) ← `-3` (#28) ← `-4` (#29) ← `-5` (#30).
Kullanıcı aşama 1–5 görsellerini telefonda dener (low ≥30 FPS? `?stage=5/15/25/40`, `?debug`); geri bildirime göre
düzeltmeler (ışık/renk, dekor yerleşimi, ceset, yağmur sıçraması/dalgacık yoğunluğu, performans). Geri bildirim yoksa
bekle; kendi başına yeni görsel aşama açma. Yeni dalı en üstteki yığın dalının üstüne aç.

---

## ⏸ Kullanıcı kontrol listesi (sırayla)

0. **Görsel kalite PR yığınını sırayla birleştir:** #26 (`claude/visual-quality-1` → `main`) → #27 → #28 → #29 → #30 (`claude/visual-quality-5`); her birleşmeden sonra sonrakinin tabanı `main`e çevrilir, CI yeşil olmalı. (Aşağıdaki 1. madde zincirinden sonra.)
1. **PR zincirini `main`e sırayla birleştir:** `#2 ← … ← #22 (claude/iap-20) ← #23 (claude/balance-21) ← Görev 22 PR (claude/polish-22)`. Her PR bir öncekinin dalını taban alır; en eskiden başlayarak birleştir (birleşince sonrakinin tabanı `main`e çevrilir), her adımda CI (build + android) yeşil olmalı.
2. **GitHub ayarları:** varsayılan dal `main` (Settings → Branches); depo herkese açık + Pages kaynağı "GitHub Actions" (Settings → Pages). `main`e push → `deploy-pages.yml` yayınlar.
3. **v0.1 kontrol noktası (telefon, tarayıcı):** 30+ dk kesintisiz oyun (Kül Köyü → Karanlık Orman geçişi), kayıt/yükleme (sekmeyi kapat-aç), çevrimdışı ödül (2+ dk sonra dönüş ekranı), FPS (`?debug`, low ≥30 FPS), ısınma/takılma (özellikle bölge geçişi). Görev 21–22 dengesi: ilk oturum hissi (zorluk, ölüm sıklığı, geri çekilme + "İlerle", geliştirme maliyeti), ipucu kartlarının anlaşılırlığı.
4. **Android cihaz testi:** CI `android` işinin `idle-rpg-debug-apk` artefaktını kur (adımlar PROJECT_STATE "Cihaz testi"): FPS/ısınma, geri tuşu, güvenli alan/çentik, arka plan → dönüş ödülü, 30 FPS seçeneği. Sonucu PROJECT_STATE'e yazdır.
5. **Toplu görsel/işitsel onay:** ART_ASSETS.md §8'deki tüm `geçici-kalite` kalemleri (karakterler, düşmanlar, kurt, boss'lar, animasyonlar, arenalar/dekor, hasar sayıları, VFX/nadirlik efektleri, post-fx, sesler/müzik, UI ekranları, Görev 22 ipucu kartı/seviye efekti). Onaylananlar `nihai`, reddedilenler yeni görev olarak buraya.
6. **Yayın için hesap/kimlikler** (PROJECT_STATE "Yayın için yapılacaklar"): Google Play Console geliştirici hesabı + uygulama kaydı; abonelik + başlangıç paketi ürünleri → kimlikleri `src/data/shop.ts` `STORE_PRODUCTS`a; AdMob hesabı + uygulama/ödüllü reklam birimi kimlikleri (`data/shop` + `android` manifest); UMP onay mesajı; gizlilik politikası URL'si (`STORE_RULES.privacyPolicyUrl`); sürüm imzalama anahtarı (keystore) + imzalı AAB; cihazda gerçek satın alma/reklam denemesi (lisans test hesabı).

---

## Sonraki (özet)
- Görsel kalite: kullanıcı geri bildirimi (yukarıda). Kullanıcı sonuçlarına göre: hata/denge düzeltmeleri, onaylanmayan görsellerin yeniden üretimi, mağaza kimliklerinin işlenmesi, yayın (v1.0).
- Kullanıcı: aşama 1–5 görsellerini telefonda gör (low'da ≥30 FPS? özellikle `?stage=40` boss arenası + yetenek anları); `geçici-kalite` toplu onayına aşama 1–5 kalemlerini ekle (aşama 4: pelerin/kenar aşınması/çizik/düşman kenar ışığı; aşama 5: mezar taşı, yontma blok, iskele, kalas, ceset, yağmur sıçraması/dalgacık).
