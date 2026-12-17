# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 6: Ganimet + envanter + 5 ekipman yuvası + 6 nadirlik + CP hesabı (sim + test) (ROADMAP #6)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 6'yı yap. GAME_DESIGN.md'den yalnızca §3 Ekipman ve §4 Savaş'a; TECHNICAL_DECISIONS.md'den yalnızca TD-02, TD-14, TD-15'e bak. Bitince dur ve rapor ver.

**Kapsam:** `src/sim/` içinde (Three.js yok) ganimet ve ekipman. Veri `src/data/` altında: 5 yuva (Silah, Kask, Göğüs, Eldiven, Bot — GAME_DESIGN §3), 6 nadirlik (ağırlık, stat çarpanı, alt stat sayısı, renk), eşya taban tipleri ve ana/alt stat havuzları. `sim/loot.ts`: düşman ölümü/dalga/aşama temizliğinde seed'li düşme (`hashSeed` + mulberry32, TD-14), nadirlik ağırlıkları, aşamaya göre eşya seviyesi; boss daha iyi düşürür. `sim/inventory.ts`: sınırlı kapasite, kuşan/çıkar, otomatik kuşan seçeneği (CP daha yüksekse), sat/parçala (altın — altın sayacı sim'de). `sim/power.ts`: CP (savaş gücü) formülü; `heroStats` ekipman statlarını içersin (`Combat.setHeroLevel` yerine kahraman stat kaynağı: seviye + ekipman). Olaylar: `loot:drop`, `inventory:changed`, `hero:equip` (`sim/events.ts` → GameEvents). Combat ile bağlantı: ölümde ganimet olayı; `fastForward` ≡ `runTicks` eşdeğerliği korunmalı (ganimet RNG'si savaş RNG'sinden ayrı). Testler: nadirlik dağılımı (≥10k örnek, ±tolerans), determinizm, envanter kapasitesi/kuşanma, CP monotonluğu, ekipmanın hasar/HP'ye etkisi, çevrimdışı eşdeğerlik. Render tarafında yalnızca en fazla basit bir düşme göstergesi (opsiyonel); UI Görev 7.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 7: UI kabuğu: HUD (HP, altın, aşama, CP), alt menü, envanter/ekipman ekranı (Preact, TD-04).
