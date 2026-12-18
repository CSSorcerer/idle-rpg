# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görsel kalite — aşama 2 (sıradaki oturumun tek görevi)

Aşama 1 (dal `claude/visual-quality-1`, PR → `main`): ARPG kamerası, soğuk/sıcak ışık + mangal/meşale havuzları, post-fx
(lift/gamma/gain, grain, medium derecelendirme, low CSS vinyet), zemin AO/ıslaklık/karo, atmosfer parçacıkları + pus,
taş katmanları, karakter kenar ışığı. Ayrıntı: PROJECT_STATE "Görsel kalite aşama 1". Referans tarifleri: aşama 1 görev metni
(maden/mağara sahnesi + boss arenası) — yalnız kalite çıtası, tasarım kopyalanmaz.

**Görev: Boss modelinin yeniden yapımı (Kül Tacı) + boss arenası kompozisyonu.** `procgen/boss/` — iri, boynuzlu,
kendi dark fantasy tasarımımız: güçlü siluet (boynuz tacı, kambur sırt, kemik çıkıntıları/sırtlar, deri kıvrımları),
ince yüzey detayı (prosedürel detay normal haritası ≤512² ya da vertex rengiyle oyuk/kabarık katman), kor çatlakları
emissive (bloom), 15–30k tris, ≤3 draw call. `data/bosses.ts` oranları; mevcut 19 kemik + boss klipleri korunur.
Kadraj testi (`tests/world/visualQuality.test.ts`) boss başı HUD altında kalmalı; ölçek ×2.6 gerekirse artır
(kamera `ARENA_BOSS.camera`). Önce/sonra ekran görüntüsü (`?stage=40&anim=Idle&at=0.4&debug`, 412×915), ART_ASSETS'e
`geçici-kalite`. low/medium/high dc ölçümü.

## Görsel kalite — sonraki aşamalar (sırayla)
- **Aşama 3 — yetenek VFX'leri:** Yarma = sarı/altın yay biçimli kesik izi (şerit mesh, UV kayan, HDR → bloom), Gölge
  Darbesi = mor iz + darbe halkaları, Kan Emme = kırmızı akış; vuruş kıvılcımı + kısa ışık patlaması (havuzlu, low
  bütçesi `particleBudget`); beyaz-mavi büyü efekti için ortak shader. `vfx/SkillVfx` + `data/presentation`.
- **Aşama 4 — kahraman/düşman model detayı:** katmanlı malzemeler (metal kenar aşınması, deri/kumaş ayrımı, ince detay
  normal), kahraman zırh siluetini zenginleştir; düşman başına okunurluk (kenar ışığı ayarı). Tris bütçesi TD §4.
- **Aşama 5 — yeni dekor türleri + anlatı:** ahşap iskele/merdiven/kalaslar, iri yontulmuş kaya blokları (yosun/liken
  katmanlı), mezar taşları, yerde zırhlı savaşçı cesedi; kadraj kenarlarında (portre görünür zemin yarı genişliği
  ±2–3 m, savaş ayak izi testi). Yağmur sıçraması + ıslak zemin dalgacıkları (graveyard).

---

## ⏸ Kullanıcı kontrol listesi (sırayla)

1. **PR zincirini `main`e sırayla birleştir:** `#2 ← … ← #22 (claude/iap-20) ← #23 (claude/balance-21) ← Görev 22 PR (claude/polish-22)`. Her PR bir öncekinin dalını taban alır; en eskiden başlayarak birleştir (birleşince sonrakinin tabanı `main`e çevrilir), her adımda CI (build + android) yeşil olmalı.
2. **GitHub ayarları:** varsayılan dal `main` (Settings → Branches); depo herkese açık + Pages kaynağı "GitHub Actions" (Settings → Pages). `main`e push → `deploy-pages.yml` yayınlar.
3. **v0.1 kontrol noktası (telefon, tarayıcı):** 30+ dk kesintisiz oyun (Kül Köyü → Karanlık Orman geçişi), kayıt/yükleme (sekmeyi kapat-aç), çevrimdışı ödül (2+ dk sonra dönüş ekranı), FPS (`?debug`, low ≥30 FPS), ısınma/takılma (özellikle bölge geçişi). Görev 21–22 dengesi: ilk oturum hissi (zorluk, ölüm sıklığı, geri çekilme + "İlerle", geliştirme maliyeti), ipucu kartlarının anlaşılırlığı.
4. **Android cihaz testi:** CI `android` işinin `idle-rpg-debug-apk` artefaktını kur (adımlar PROJECT_STATE "Cihaz testi"): FPS/ısınma, geri tuşu, güvenli alan/çentik, arka plan → dönüş ödülü, 30 FPS seçeneği. Sonucu PROJECT_STATE'e yazdır.
5. **Toplu görsel/işitsel onay:** ART_ASSETS.md §8'deki tüm `geçici-kalite` kalemleri (karakterler, düşmanlar, kurt, boss'lar, animasyonlar, arenalar/dekor, hasar sayıları, VFX/nadirlik efektleri, post-fx, sesler/müzik, UI ekranları, Görev 22 ipucu kartı/seviye efekti). Onaylananlar `nihai`, reddedilenler yeni görev olarak buraya.
6. **Yayın için hesap/kimlikler** (PROJECT_STATE "Yayın için yapılacaklar"): Google Play Console geliştirici hesabı + uygulama kaydı; abonelik + başlangıç paketi ürünleri → kimlikleri `src/data/shop.ts` `STORE_PRODUCTS`a; AdMob hesabı + uygulama/ödüllü reklam birimi kimlikleri (`data/shop` + `android` manifest); UMP onay mesajı; gizlilik politikası URL'si (`STORE_RULES.privacyPolicyUrl`); sürüm imzalama anahtarı (keystore) + imzalı AAB; cihazda gerçek satın alma/reklam denemesi (lisans test hesabı).

---

## Sonraki (özet)
- Görsel kalite aşama 2–5 (yukarıda). Kullanıcı sonuçlarına göre: hata/denge düzeltmeleri, onaylanmayan görsellerin yeniden üretimi, mağaza kimliklerinin işlenmesi, yayın (v1.0).
- Kullanıcı: aşama 1 görsellerini telefonda gör (low'da ≥30 FPS?); `geçici-kalite` toplu onayına aşama 1 kalemlerini ekle.
