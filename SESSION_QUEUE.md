# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #14 ← #15 ← Görev 14 PR`) `main`e birleşmesi kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 15: Görsel geçiş — post-fx (high), ışık/ortam düzenlemesi, kamera sinematikleri (ROADMAP #15)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 15'i yap. ART_ASSETS.md'den yalnızca §5 Ortam, §6 Efektler ve §8 Varlık kaydı tablosuna, TECHNICAL_DECISIONS.md'den yalnızca TD-10 ve §4 Bütçeler'e bak. Bitince dur ve rapor ver.

**Kapsam:** (1) Post-fx yalnızca `high`'da (TD-10): bloom (`UnrealBloomPass` veya hafif özel eşikli bloom, yarım çözünürlük) + hafif vinyet/renk derecelendirme; `low/medium`'da composer yok (doğrudan render). Kalite değişiminde composer kur/söz (sızıntı yok). Nadirlik sütunları/rünler/aura bloom'dan faydalanmalı (Görev 14 toplamsal malzemeler `toneMapped: false`). (2) Işık/ortam: arena başına ışık/sis/ortam şiddeti ince ayarı (`data/arenas.ts`), low için blob gölge (TD-10; karakter altında tek instanced yumuşak disk). (3) Kamera sinematikleri: boss girişi (kısa yaklaşma/odak, `combat:spawn boss`), faz geçişinde kısa zoom-punch, mythic düşüşünde kısa odak (`loot:drop` mythic) — `CameraRig`e veri tabanlı (`data/presentation.ts`) kısa ofset eğrileri; sim'e yazma yok. Testler: kalite → composer var/yok + dispose, sinematik eğri zamanlaması/kare hızından bağımsızlık, blob gölge örnek sayısı. Smoke: high'da bloom açık (composer), low'da kapalı; boss girişinde kamera ofseti değişir. Playwright ekran görüntüsü (412×915), ART_ASSETS'e `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 16: Ses — Howler, müzik + sfx (ROADMAP #16).
