# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 5: Savaş sunumu — düşman spawn/havuz, hedefleme, animasyon senkronu, hasar sayıları, ölüm (ROADMAP #5)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 5'i yap. TECHNICAL_DECISIONS.md'den yalnızca TD-02, TD-03, TD-08, TD-09'a; ART_ASSETS.md'den yalnızca tabloya ve hasar sayıları/efekt bölümüne bak. Bitince dur ve rapor ver.

**Kapsam:** `world/arenaDemo.ts`'in yerine sim'e bağlı savaş sunumu. `sim/Combat` (`emit: bus.emit.bind(bus)`) `GameLoop` onTick'te adım atar; render yalnızca bus olaylarını dinler, sim'e yazmaz. Düşman görünümü havuzu (`ENEMIES` + `createCharacter`, en çok 6 yuva; seed sayısı sınırlı), yuva → arena konumu (veri `data/arenas.ts`), spawn girişi (ör. yerden yükselme/belirme), `combat:attack` → Attack1 (windupMs vuruş karesiyle hizalı), `combat:hit` → Hit + hafif sarsıntı (kritikte güçlü), `combat:death` → Death, `combat:despawn` → solup kaybolma, kahraman ölümü/yeniden doğma. Hasar sayıları: havuzlanmış sprite (TD-09, tek doku atlası, DOM yok), normal beyaz / kritik büyük sarı. Kahraman hedefe dönük durur. `combat:despawn`/`stage:fail` sonrası temiz yeniden başlama. Testler: olay → görünüm durumu eşlemesi (havuz yeniden kullanımı, sızıntı yok), sayı havuzu sınırı. Playwright ile canlı savaş ekran görüntüleri (`?debug`), ART_ASSETS'e hasar sayısı üreteci `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 6: Ganimet + envanter + 5 ekipman yuvası + 6 nadirlik + CP hesabı (sim + test).
