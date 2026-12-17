# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #16 ← #17 ← Görev 16 PR`) `main`e birleşmesi kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 17: Ekonomi — elmas, günlük giriş, günlük görevler (ROADMAP #17)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 17'yi yap. GAME_DESIGN.md'den yalnızca §6 Ekonomi'ye, TECHNICAL_DECISIONS.md'den yalnızca TD-05 (kayıt/migration) ve TD-06 (çevrimdışı) maddelerine bak. Bitince dur ve rapor ver.

**Kapsam:** (1) Sim (`src/sim/economy.ts`, Three yok): **elmas** para birimi (envanterde; kazanma/harcama tek modülde, negatif olamaz). **Günlük giriş** 7 günlük döngü (ödül tablosu `data/economy.ts`: altın/taş/elmas; gün sınırı yerel gece yarısı yerine sabit UTC ofseti veri olarak; kaçırılan gün → döngü sıfırlanır mı devam mı, veri bayrağıyla; saat geri alma koruması TD-06 gibi). **5 günlük görev** (ör. N düşman öldür, boss yen, eşya geliştir, yetenek kullan, çevrimdışı ödül topla — sayaçlar bus/sim olaylarından), her gün sıfırlanır, tamamlanınca ödül al (elmas + altın); ilerleme deterministik ve test edilebilir (saat dışarıdan verilir). (2) Kayıt **v5** (`economy {diamonds, login {day, lastClaim}, quests {date, progress, claimed}}`) + v4→v5 migration; çevrimdışı ödül sırasında görev sayaçları (öldürme) da ilerlesin. (3) UI: HUD'da elmas sayacı; yeni "Görevler" paneli (alt menüye sekme veya Savaş ekranında düğme): günlük giriş takvimi (7 kutu, bugünkü "Al" düğmesi) + 5 görev satırı (ilerleme barı, "Al"); ödül alınınca toast + (varsa) `lootRare` benzeri ses (Görev 16 `AudioDirector`'a yeni olay → sfx eşlemesi veriyle). Elmasın harcama yerleri (mağaza) Görev 18'de; şimdilik yalnız kazanım + bakiye. Testler: giriş döngüsü (ardışık gün, aynı gün ikinci alma reddi, gün atlama, saat geri alma), görev sayaçları olaylardan + gün dönümü sıfırlama + ödül tek sefer, elmas negatif olamaz, kayıt v5 gidiş-dönüş + migration, çevrimdışı öldürme → görev ilerlemesi. Smoke: panel açılır, giriş ödülü alınır (elmas artar), görev satırları görünür, taşma yok, konsol hatası yok.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel/işitsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 18: Mağaza (mock) — üyelik, başlangıç paketi, reklam ödülü arayüzü (ROADMAP #18).
