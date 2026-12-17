# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 10: Yetenekler — 3 aktif otomatik yetenek + VFX + basit yetenek ağacı (ROADMAP #10)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 10'u yap. GAME_DESIGN.md'den yalnızca §2 Karakter (yetenek ağacı maddesi) ve §4 Savaş'a, ART_ASSETS.md'den yalnızca §4 Animasyon ve §6 Efektler'e, TECHNICAL_DECISIONS.md'den yalnızca TD-02, TD-08 ve TD-09'a bak. Bitince dur ve rapor ver.

**Kapsam:** Veri `data/skills.ts`: 3 aktif yetenek (ör. Kılıç: yarma — öndeki + yanındakine `skillMult` hasar; Gölge: hızlı çoklu vuruş; Kan: hasar + can çalma), her biri bekleme süresi (ms), `skillMult`, hedefleme, açılma seviyesi; ~6 pasif (3 dal × 2, ör. +%ATK, +kritik, +can çalma) — değerler veri. Sim (`src/sim/`, Three yok): `Combat` otomatik yetenek kullanımı (bekleme dolunca öncelik sırası, normal saldırı zamanlayıcısıyla çakışmaz, `windupMs` ile vuruş), `rollDamage` `skillMult` ile; olaylar `skill:cast {skill, attacker, targets, windupMs}` ve `combat:hit`'e `skill?` alanı; `fastForward` sonraki olay hesabına yetenek zamanlayıcıları dahil (≡ runTicks testli). Yetenek puanı: seviye başına 1 (`hero:levelup`'tan), `SkillTree` (sim) puan harca/sıfırla, pasifler `heroStats`'a eklenir (CP dahil). Kayıt: `SAVE_VERSION` 3 + migration v2→v3 (öğrenilmiş yetenekler/puanlar) + test. Çevrimdışı: `stageRate` yetenek DPS'ini beklenen değerle hesaba katar (fastForward ±%30 testi geçmeli). Render: `procgen/anim/humanoidPoses.ts`'e `Skill1..3` klipleri, `CombatView` `skill:cast`'te klip + VFX; `src/vfx/` havuzlu basit yetenek efektleri (yarma yayı / gölge izleri / kan parçacıkları — tek InstancedMesh veya Points, döngüde tahsis yok), hasar sayıları yetenek renginde (GAME_DESIGN §4). UI: Yetenek sekmesi (3 dal, pasif düğümleri, puan, öğren düğmesi, aktif yetenek bekleme göstergesi HUD'da küçük ikonlar), `UiCommands.learnSkill/resetSkills`. Testler: yetenek bekleme/öncelik, skillMult hasarı, can çalma, pasif → stat/CP, puan sınırı, kayıt v2→v3, fastForward ≡ runTicks yetenekli, çevrimdışı ±%30. `tools/smoke.cjs`: yetenek sekmesinde öğren → puan azalır + CP artar; savaşta `skill:cast` gerçekleşir. Playwright ekran görüntüsü (412×915) yetenek sekmesi + savaşta yetenek VFX karesi, ART_ASSETS'e yeni üreteçler `geçici-kalite`.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; yeni üreteçleri/UI'yi ekran görüntüsüyle kontrol et, ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 11: Bölge sistemi — Kül Köyü + Karanlık Orman, aşama boss'u, bölge geçişi (ROADMAP #11).
