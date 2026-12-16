# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 7: UI kabuğu — HUD (HP, altın, aşama, CP), alt menü, envanter/ekipman ekranı (ROADMAP #7)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 7'yi yap. TECHNICAL_DECISIONS.md'den yalnızca TD-04 (ve UI ile ilgili bütçe satırları), GAME_DESIGN.md'den yalnızca §3 Ekipman'a bak. Bitince dur ve rapor ver.

**Kapsam:** Preact + @preact/signals ile (TD-04) DOM UI katmanı, canvas'ın üstünde; UI sim'e doğrudan yazmaz — okuma bus olaylarından (`hero:heal`, `combat:hit` (kahraman HP), `inventory:changed`, `hero:equip`, `loot:drop`, `stage:start`, `wave:start`) beslenen sinyallerle; komutlar (kuşan/çıkar/sat/parçala, otomatik kuşanma aç/kapa, boss'a meydan oku = `combat.challengeBoss()`) tek bir komut arayüzü üzerinden `combat.inventory` / `combat`'a. HUD: kahraman HP barı, altın, aşama-dalga (boss + süre), CP. Alt menü (Savaş / Envanter / (boş) Yetenek / Ayarlar). Envanter ekranı: 5 yuva + çanta ızgarası (nadirlik renkleri `RARITY_DEFS.color`), eşya detayı (ana/alt statlar, CP farkı `inventory.powerDelta`), kuşan/sat/parçala. Basit düşme bildirimi (nadirlik renkli kısa toast, rare+). Portre 412×915'te taşma yok; dokunma hedefleri ≥44 px. Testler: sinyal/olay köprüsü birim testi (jsdom gerekmiyorsa saf mantık), `tools/smoke.cjs`'e HUD görünürlüğü + envanter açma kontrolü. Playwright ekran görüntüsüyle kontrol et; ART_ASSETS gerekirse `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 8: Kayıt (IndexedDB, migration) + çevrimdışı ödül + dönüş ekranı (ganimet RNG durumu + `Loot.nextItemUid` + envanter serileştirme dahil).
