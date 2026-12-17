# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 11: Bölge sistemi — Kül Köyü + Karanlık Orman, aşama boss'u, bölge geçişi (ROADMAP #11)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 11'i yap. GAME_DESIGN.md'den yalnızca §4 Savaş (boss maddesi) ve §7 Dünya'ya, ART_ASSETS.md'den yalnızca §5 Ortam ve §8 Varlık kaydı tablosuna, TECHNICAL_DECISIONS.md'den yalnızca TD-02, TD-10 ve TD-16'ya bak. Bitince dur ve rapor ver.

**Kapsam:** Veri `data/zones.ts`: 2 bölge (Kül Köyü aşama 1–10, Karanlık Orman 11–20; GAME_DESIGN §7'ye göre), her biri `roster` (düşman listesi — `STAGE_ROSTER` buraya taşınır), `boss` (aşama 10/20 boss türü + çarpanlar; gerçek boss modeli Görev 13 — şimdilik mevcut türlerden ölçekli/renk varyantlı), `arena` (ArenaDef kimliği), aşama ölçekleme bölge çarpanı. Sim (`src/sim/`, Three yok): `composeWave`/`enemyStats` aşamanın bölgesinden roster + boss; `zoneForStage(stage)`; bölge değişince `zone:enter {zone, stage}` olayı; 20'den sonrası için davranış (son bölge tekrar + ölçekleme, ya da sonsuz döngü — kararı PROJECT_STATE'e yaz); çevrimdışı `stageRate`/`farmStageFor` bölge roster'ıyla (±%30 testi geçmeli). Render: `data/arenas.ts`'e Karanlık Orman arenası (prosedürel: koyu yeşil/mor sis, ağaç gövdeleri/kök instanced dekor `procgen/env/`, farklı zemin paleti — ≤512² doku), `world/Arena` bölge geçişinde ortamı değiştirir (eski dokular/geometriler dispose, kısa solma/kararma geçişi), kamera/ışık bölge ayarları veri. Kül Köyü mevcut mezarlık arenası (gerekirse renk/dekor ayarı). Kayıt: bölge aşamadan türetiliyorsa sürüm değişmez; ek alan gerekirse `SAVE_VERSION` 4 + migration + test. UI: HUD'da bölge adı (aşama başlığının üstünde/küçük), bölge geçişinde kısa başlık kartı ("Karanlık Orman"), ayarlarda/dönüş ekranında bölge adı; metinler `data/ui.ts`. Testler: zoneForStage sınırları, roster bölgeye göre, boss aşamaları, bölge olayı tek sefer, fastForward ≡ runTicks bölge geçişi dahil, çevrimdışı bölgeli ±%30, arena geçişinde dispose (render testi). `tools/smoke.cjs`: `?stage=11` (veya debug ile aşama atlatma) → Karanlık Orman arenası yüklenir, HUD bölge adı doğru, konsol hatası yok. Playwright ekran görüntüsü (412×915) iki arena + geçiş kartı, ART_ASSETS'e yeni üreteçler `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri/UI'yi ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- v0.1 kontrol noktası: telefonda 30+ dk oynanabilirlik, FPS ölçümü, kullanıcı onayı (ROADMAP Milestone B sonu) — onaylar ertelendiği için ölçüm/rapor kısmı yapılabilir.
- Görev 12: Zindan bölgesi + prosedürel ortam parçaları (ROADMAP #12).
