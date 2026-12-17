# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 8: Kayıt (IndexedDB, migration) + çevrimdışı ödül + dönüş ekranı (ROADMAP #8)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 8'i yap. TECHNICAL_DECISIONS.md'den yalnızca TD-03, TD-05, TD-06'ya, GAME_DESIGN.md'den yalnızca §5 Idle / Çevrimdışı'ya bak. Bitince dur ve rapor ver.

**Kapsam:** `src/save/` (TD-05): IndexedDB ince sarmalayıcı (tek `save` anahtarı, JSON, `version` alanı, sıralı migration fonksiyonları; IndexedDB yoksa localStorage/bellek yedeği). Serileştirilecek: aşama, farm durumu, kahraman seviyesi, envanter (çanta + yuvalar + altın + taş + autoEquip), `Loot.nextItemUid` + ganimet RNG durumu (mulberry32 durumunu dışarı aç: `getState/setState`), savaş seed'i, son kayıt zamanı. Otomatik kayıt 30 sn + `visibilitychange`/`pagehide`. Yüklemede `Combat`'ı kayıttan kur (dalga başından başlar). Çevrimdışı ödül (TD-06, `src/sim/`): analitik hesap `expectedDps` + aşama düşman HP'sinden öldürme hızı × süre → altın + eşya sayısı (eşyalar ganimet RNG'siyle üretilir, otomatik kuşanma/çanta kuralı aynı), üst sınır 12 saat, saat geri alma → 0; `GameLoop` `loop:overflow` (sekme arka planda) da aynı hesaba gider. Dönüş ekranı (UI, Görev 7 kabuğu üzerine Preact modal): geçen süre, altın, eşya sayısı + en iyi nadirlik, "Topla" düğmesi. Testler: serileştir → geri yükle döngüsü birebir (envanter + RNG akışı aynı devam eder), migration zinciri (v0 → güncel), bozuk kayıtta güvenli başlangıç, çevrimdışı ödül monoton/üst sınır/saat geri alma, fastForward ile kaba karşılaştırma (±%30). `tools/smoke.cjs`'e: sayfa yenilenince altın/CP korunuyor kontrolü. Playwright ekran görüntüsüyle dönüş ekranını kontrol et (412×915), `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri/UI'yi ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 9: Seviye/XP + ekipman geliştirme (+0…+20, altın + taş) + altın harcama (UI: eşya detayına "Geliştir").
