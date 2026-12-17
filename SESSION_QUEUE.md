# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 9: Seviye/XP + ekipman geliştirme + altın harcama (ROADMAP #9)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 9'u yap. GAME_DESIGN.md'den yalnızca §2 Karakter, §3 Ekipman (geliştirme maddesi) ve §5 Idle / Çevrimdışı'ya, TECHNICAL_DECISIONS.md'den yalnızca TD-05 ve TD-15'e bak. Bitince dur ve rapor ver.

**Kapsam:** XP (sim, `src/sim/`): düşman öldürme XP'si (aşamayla bileşik büyüme, boss çarpanı, veri `data/combat.ts` veya yeni `data/progression.ts`), eğri `xp(n) = 100 × n^1.6`, seviye atlayınca `Combat.setHeroLevel` + `hero:levelup {level}` olayı (HP oranı korunur). Ekipman geliştirme (+0…+20): `Item.plus` (alan yoksa 0), ana stat çarpanı veri olarak (ör. +%8/seviye), maliyet altın (üstel) + taş (+10 sonrası), başarısızlık yok; `Inventory.upgrade(uid)` (çanta veya yuva; kuşanılmışsa `onGearChange`), CP/satış değeri `plus`'ı hesaba katar. Kayıt: `SAVE_VERSION` 2 + migration v1→v2 (kahraman XP alanı, eşyalarda `plus` varsayılan 0) + test. Çevrimdışı: XP de `estimateOffline`/`applyOffline`'a eklenir (öldürme × XP), dönüş ekranında XP satırı. UI: HUD'da seviye + XP barı (ince), eşya detayına "Geliştir" düğmesi (maliyet, sonraki ana stat, yetersizse pasif), `UiCommands.upgrade`. Testler: XP eğrisi + seviye atlama (çoklu seviye tek seferde), geliştirme maliyeti monoton/üst sınır +20/altın-taş yetersizliği, CP artışı, kayıt v1→v2, çevrimdışı XP monoton, fastForward ≡ runTicks XP dahil. `tools/smoke.cjs`: geliştirme düğmesi → altın azalır + CP artar. Playwright ekran görüntüsü (412×915) HUD XP barı + eşya detayı, `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri/UI'yi ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 10: Yetenekler — 3 aktif otomatik yetenek + VFX + basit yetenek ağacı (ROADMAP #10).
