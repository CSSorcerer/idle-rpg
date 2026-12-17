# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #12 ← Görev 11 PR`) `main`e birleşmesi kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 12: Zindan bölgesi + prosedürel ortam parçaları (ROADMAP #12)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 12'yi yap. GAME_DESIGN.md'den yalnızca §7 Dünya'ya, ART_ASSETS.md'den yalnızca §5 Ortam ve §8 Varlık kaydı tablosuna, TECHNICAL_DECISIONS.md'den yalnızca TD-10 ve TD-16'ya bak. Bitince dur ve rapor ver.

**Kapsam:** `data/zones.ts`'e 3. bölge "Unutulmuş Zindan" (aşama 21–30, boss Kemik Lordu — şimdilik mevcut türden ölçek/renk varyantı; gerçek boss Görev 13). 20+ "son bölge tekrarı" kuralı otomatik kayar (test güncelle). Arena `dungeon` (`data/arenas.ts`): taş koridor hissi — prosedürel duvar/kemer parçaları, zincir, mum/meşale (emissive + tek nokta ışığı yok: ışık bütçesi için emissive + ortam paneli), sıcak turuncu sis; dekor `procgen/env/` altında yeni üreteçler, tür başına tek `InstancedMesh`, dokular ≤512². İsteğe bağlı: ortam parçacıkları (kül/toz, `vfx/particlePool` yeniden kullanımı, kalite bütçesine bağlı). Testler: zoneForStage 21–30/31+, roster/boss, arena dispose geçişi (orman → zindan), dekor savaş alanı dışında. Smoke: `?stage=21` → zindan arenası + HUD adı. Playwright ekran görüntüsü (412×915), ART_ASSETS'e `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 13: Boss arenası + prosedürel büyük boss (özel iskelet) + çok fazlı savaş (ROADMAP #13) — bölge boss'ları (Çürük Muhafız, Dal Cadısı, Kemik Lordu) gerçek modellere geçer.
