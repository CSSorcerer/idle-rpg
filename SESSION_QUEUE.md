# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #13 ← #14 ← Görev 13 PR`) `main`e birleşmesi kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 14: Nadirlik VFX — aura, ışık sütunu, Mythic shader (ROADMAP #14)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 14'ü yap. GAME_DESIGN.md'den yalnızca §3 Ekipman'a, ART_ASSETS.md'den yalnızca §6 Efektler ve §8 Varlık kaydı tablosuna, TECHNICAL_DECISIONS.md'den yalnızca TD-09 ve TD-10'a bak. Bitince dur ve rapor ver.

**Kapsam:** Eşya nadirliğinin görünür efektleri (6 nadirlik, `data/items` `RARITY_DEFS` rengi): (1) ganimet düşmesi — öldürülen düşmanın yerinde nadirlik renginde ışık sütunu (epic+ belirgin, legendary/mythic yüksek + parıltı), havuzlu/tek draw call, kısa ömür; (2) kahraman aurası — kuşanılmış en yüksek nadirliğe göre ayak altında halka/parçacık aurası (legendary+), (3) Mythic shader — kuşanılmış mythic silah/zırhta rün malzemesinde zamanla akan renk/parıltı (ShaderMaterial veya `onBeforeCompile`, tek malzeme). Kalite seviyesine göre parçacık bütçesi (TD-10: %40/%70/%100). Sim'e yazma yok (`loot:drop`, `hero:equip` olaylarını dinle). Ayarlar veri olarak `data/presentation.ts`. Testler: havuz kapasitesi/geri dönüşüm, nadirlik → efekt eşlemesi, kalite bütçesi, olay → efekt. Smoke: düşme sütunu + aura görünür (debug ile eşya ver). Playwright ekran görüntüsü (412×915), ART_ASSETS'e `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 15: Görsel geçiş — post-fx (high), ışık/ortam düzenlemesi, kamera sinematikleri (ROADMAP #15).
