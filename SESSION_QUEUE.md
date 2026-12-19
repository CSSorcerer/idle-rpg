# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ✅ Kod görevleri bitti (ROADMAP #1–#22)

Görev 22 (cila, onboarding, hata düzeltme) ile ROADMAP'teki tüm kod görevleri tamamlandı. Kalan işlerin hepsi
**kullanıcı** gerektirir (telefon/cihaz testi, toplu onaylar, hesaplar, GitHub ayarları). Yeni kod görevi, kullanıcı
aşağıdaki kontrol listesinden sonuç/karar bildirene kadar yoktur; bildirilen sorunlar yeni görev olarak buraya yazılır.

---

## ⏸ Kullanıcı kontrol listesi (sırayla)

1. ~~**PR zincirini `main`e sırayla birleştir**~~ ✅ (Oturum 24'te görüldü: `main` = PR #24 `claude/polish-22` birleşmesi). Oturum 24 hata taraması PR'ı (`claude/laughing-mayer-ehtv6s`) da `main`e birleştirilmeli (CI yeşil olmalı).
2. **GitHub ayarları:** varsayılan dal `main` (Settings → Branches); depo herkese açık + Pages kaynağı "GitHub Actions" (Settings → Pages). `main`e push → `deploy-pages.yml` yayınlar.
3. **v0.1 kontrol noktası (telefon, tarayıcı):** 30+ dk kesintisiz oyun (Kül Köyü → Karanlık Orman geçişi), kayıt/yükleme (sekmeyi kapat-aç), çevrimdışı ödül (2+ dk sonra dönüş ekranı), FPS (`?debug`, low ≥30 FPS), ısınma/takılma (özellikle bölge geçişi). Görev 21–22 dengesi: ilk oturum hissi (zorluk, ölüm sıklığı, geri çekilme + "İlerle", geliştirme maliyeti), ipucu kartlarının anlaşılırlığı.
4. **Android cihaz testi:** CI `android` işinin `idle-rpg-debug-apk` artefaktını kur (adımlar PROJECT_STATE "Cihaz testi"): FPS/ısınma, geri tuşu, güvenli alan/çentik, arka plan → dönüş ödülü, 30 FPS seçeneği. Sonucu PROJECT_STATE'e yazdır.
5. **Toplu görsel/işitsel onay:** ART_ASSETS.md §8'deki tüm `geçici-kalite` kalemleri (karakterler, düşmanlar, kurt, boss'lar, animasyonlar, arenalar/dekor, hasar sayıları, VFX/nadirlik efektleri, post-fx, sesler/müzik, UI ekranları, Görev 22 ipucu kartı/seviye efekti). Onaylananlar `nihai`, reddedilenler yeni görev olarak buraya.
6. **Yayın için hesap/kimlikler** (PROJECT_STATE "Yayın için yapılacaklar"): Google Play Console geliştirici hesabı + uygulama kaydı; abonelik + başlangıç paketi ürünleri → kimlikleri `src/data/shop.ts` `STORE_PRODUCTS`a; AdMob hesabı + uygulama/ödüllü reklam birimi kimlikleri (`data/shop` + `android` manifest); UMP onay mesajı; gizlilik politikası URL'si (`STORE_RULES.privacyPolicyUrl`); sürüm imzalama anahtarı (keystore) + imzalı AAB; cihazda gerçek satın alma/reklam denemesi (lisans test hesabı).

---

## Sonraki (özet)
- Oturum 24: kullanıcı isteğiyle uçtan uca görsel + kod hata taraması yapıldı (6 düzeltme, ayrıntı PROJECT_STATE "Hata taraması"). Küçük kalan görsel notlar PROJECT_STATE "Oturum 24 bilinen"de — kullanıcı önemli bulursa görev olarak buraya yazılır.
- Kullanıcı sonuçlarına göre: hata/denge düzeltmeleri, onaylanmayan görsellerin yeniden üretimi, mağaza kimliklerinin işlenmesi, yayın (v1.0).
