# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #20 ← #21 ← Görev 20 PR`) `main`e birleşmesi kullanıcıda bekliyor.
- Görev 19 ile **Android APK** de denenebilir: CI `android` işinin `idle-rpg-debug-apk` artefaktı (adımlar PROJECT_STATE "Cihaz testi"). Cihazda FPS/ısınma ölçümü, geri tuşu, güvenli alan, arka plan → dönüş ödülü kullanıcıda bekliyor.
- Görev 20 ile **gerçek IAP/reklam** kodu hazır ama yer tutucu kimliklerle: Play Console/AdMob kurulumu, UMP mesajı, gizlilik politikası URL'si, imzalı sürüm ve cihazda satın alma/reklam denemesi kullanıcıda (liste: PROJECT_STATE "Yayın için yapılacaklar").

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 21: Denge geçişi — ilk 3 gün (ROADMAP #21)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 21'i yap. GAME_DESIGN.md'den yalnızca ilerleme/ekonomi bölümlerine bak. Bitince dur ve rapor ver.

**Kapsam:** (1) `tools/` altında başsız denge simülasyonu (sim katmanı, Three.js yok): oyuncu profilleri (aktif 2 sa/gün + çevrimdışı 8 sa; çevrimdışı ağırlıklı; mağazasız/üyelikli) ile ilk 72 saat oyun süresi; otomatik kuşanma, geliştirme ve yetenek puanı harcama basit kurallarla. (2) Çıktı: saat başına aşama/bölge, seviye, CP, altın/elmas/taş akışı, boss duvarları (aynı aşamada > 15 dk), ilk zindan/boss zamanı — tablo (md/CSV). (3) `src/data/` altındaki "ilk tahmin" değerlerini hedeflere göre ayarla (ör. bölge 2 ~ilk 1 sa, zindan ~1. gün sonu, gün 3'te ilerleme yavaşlar ama durmaz; çevrimdışı ödül aktif oyunun ~%40–60'ı; elmas akışı mağaza fiyatlarıyla dengeli). Değişen her sabiti gerekçesiyle PROJECT_STATE'e yaz. Testler: simülasyon deterministik (seed), kaba hedef aralık testleri, mevcut testler güncel değerlerle geçer. Kayıt biçimi değişmez (yalnız veri).

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel/işitsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 22 ve sonrası: ROADMAP sırasıyla.
