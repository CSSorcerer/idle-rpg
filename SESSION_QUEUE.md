# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 4: Sim — stat, hasar, kritik, otomatik saldırı, dalga (ROADMAP #4)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 4'ü yap. GAME_DESIGN.md'den yalnızca savaş/stat/dalga bölümlerine, TECHNICAL_DECISIONS.md'den TD-01..TD-06, TD-14, TD-15'e bak. Bitince dur ve rapor ver.

**Kapsam:** `src/sim/` (Three.js import yok, saf TS, deterministik, seed'li RNG): kahraman/düşman statları (HP, ATK, DEF, saldırı hızı, kritik şans/çarpan), hasar formülü, kritik, otomatik saldırı zamanlayıcıları (10 Hz sabit adım), dalga/aşama ilerleyişi (dalga temizlenince sıradaki; aşama ölçeklemesi). Düşman statları `src/data/` altında, mevcut `ENEMIES` id'leriyle (`grave_soldier`, `skeleton_warrior`, `dire_wolf`) eşleşsin. Sim olayları `core/events.ts`'e (`combat:attack`, `combat:hit`, `combat:death`, `wave:clear` vb.) eklensin; render'a bağlama Görev 5'te. Kapsamlı birim testleri (formüller, kritik dağılımı seed ile, dalga akışı, çevrimdışı hızlı ileri sarım ile adım adım sonucun eşitliği).

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 5: Savaş sunumu (düşman spawn/havuz, hedefleme, animasyon senkronu, hasar sayıları, ölüm) — `world/arenaDemo.ts`'in yerini alır.
