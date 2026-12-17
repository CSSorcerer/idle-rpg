# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #13 ← Görev 12 PR`) `main`e birleşmesi kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 13: Boss arenası + prosedürel büyük boss + çok fazlı savaş (ROADMAP #13)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 13'ü yap. GAME_DESIGN.md'den yalnızca §4 Savaş ve §7 Dünya'ya, ART_ASSETS.md'den yalnızca §3 Karakter üretimi, §5 Ortam ve §8 Varlık kaydı tablosuna, TECHNICAL_DECISIONS.md'den yalnızca TD-10 ve TD-16'ya bak. Bitince dur ve rapor ver.

**Kapsam:** Bölge boss'ları (Çürük Muhafız, Dal Cadısı, Kemik Lordu) şu an mevcut türlerin ölçek/renk varyantı (`ZoneDef.boss.view`). Prosedürel büyük boss iskeleti/üreteci (`procgen/` altında; humanoid üretecini genişlet ya da özel iskelet), en az bir gerçek boss modeli + klipleri (Idle/Attack/Hit/Death + faz geçişi). Sim: çok fazlı boss (HP eşiklerinde faz: stat/saldırı deseni değişimi, `boss:phase` olayı; deterministik, birim testli, çevrimdışı hesap etkilenmez ya da formüle girer). "Boss Arenası" (GAME_DESIGN §7: ritüel arena, kırmızı ay) — şimdilik ayrı arena tanımı + aşama/bölge bağlantısı kararını PROJECT_STATE'e yaz (ör. her bölge boss aşamasında boss arenası mı, yoksa ayrı içerik mi). Testler: faz geçişleri, fastForward ≡ runTicks, boss görünümü. Smoke: boss aşaması (`?stage=10` veya `?stage=30`). Playwright ekran görüntüsü (412×915), ART_ASSETS'e `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 14: Nadirlik VFX (aura, ışık sütunu, Mythic shader) (ROADMAP #14).
