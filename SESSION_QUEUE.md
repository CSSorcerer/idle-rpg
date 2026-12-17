# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #17 ← #18 ← Görev 17 PR`) `main`e birleşmesi kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 18: Mağaza (mock) — üyelik, başlangıç paketi, reklam ödülü arayüzü (ROADMAP #18)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 18'i yap. GAME_DESIGN.md'den yalnızca §6 Ekonomi'ye, TECHNICAL_DECISIONS.md'den yalnızca TD-05 (kayıt/migration) ve TD-06 (çevrimdışı) maddelerine bak. Bitince dur ve rapor ver.

**Kapsam:** (1) Sim (`src/sim/shop.ts`, Three yok, saat dışarıdan): ürün kataloğu veri olarak (`data/shop.ts`): **elmasla** alınanlar (sandık → `Loot.roll` ile N eşya, nadirlik tabanı yükseltilmiş; envanter genişletme +10 yuva (üst sınırlı); 2× savaş hızı süreli güçlendirme — GameLoop/sim adım çarpanı, süre kayıtta), **mock gerçek para** ürünleri (aylık üyelik 30 gün: her gün alınabilen elmas + çevrimdışı sınırı 24 sa (`OFFLINE_RULES.capMs` yerine üyelik durumuna göre sınır); başlangıç paketi tek seferlik: elmas + altın + epic eşya). Satın alma arayüzü soyut `PurchaseProvider` (mock: her zaman başarılı, gecikmeli; gerçek IAP Görev 20). Harcama yalnız `Economy.spendDiamonds` üzerinden (Görev 17). **Reklam ödülü** (opsiyonel, mock `AdProvider`): günlük sınırlı (ör. 3) "izle → çevrimdışı ödülü 2× / 20 elmas"; gün sınırı Görev 17 `dayOf` ile, saat geri alma koruması aynı mantık. (2) Kayıt **v6** (`shop {membershipUntil, starterBought, inventoryBonus, speedUntil, adsDate, adsUsed, memberClaimDay}`) + v5→v6 migration. (3) UI: yeni "Mağaza" sekmesi (alt menü 6 sekmeye sığmalı — gerekirse Ayarlar'ı HUD dişli düğmesine taşı) veya Görevler paneli içinde ikinci sekme; ürün kartları (fiyat elmas / "₺ — mock"), onay penceresi, satın alınca toast + `reward` sesi; üyelik durumu/kalan gün; HUD'da 2× hız göstergesi. Testler: yetersiz elmasta red + bakiye değişmez, sandık deterministik (seed), envanter genişletme sınırı, başlangıç paketi tek sefer, üyelik günlük elmas tek sefer/gün + süre dolumu + çevrimdışı 24 sa sınırı, 2× hız süresi ve sim sonucu (fastForward eşdeğeri), reklam günlük sınırı + gün dönümü + saat geri alma, kayıt v6 gidiş-dönüş + migration. Smoke: mağaza açılır, elmasla ürün alınır (elmas azalır), mock üyelik alınır, taşma yok, konsol hatası yok.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel/işitsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 19: Capacitor Android paketi + cihaz performans testi (ROADMAP #19; APK derlemesi/cihaz kullanıcı gerektirebilir).
