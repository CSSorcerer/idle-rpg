# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #21 ← #22 ← Görev 21 PR`) `main`e birleşmesi kullanıcıda bekliyor.
- Görev 19 ile **Android APK** de denenebilir: CI `android` işinin `idle-rpg-debug-apk` artefaktı (adımlar PROJECT_STATE "Cihaz testi"). Cihazda FPS/ısınma ölçümü, geri tuşu, güvenli alan, arka plan → dönüş ödülü kullanıcıda bekliyor.
- Görev 20 ile **gerçek IAP/reklam** kodu hazır ama yer tutucu kimliklerle: Play Console/AdMob kurulumu, UMP mesajı, gizlilik politikası URL'si, imzalı sürüm ve cihazda satın alma/reklam denemesi kullanıcıda (liste: PROJECT_STATE "Yayın için yapılacaklar").

- Görev 21 ile **denge** değişti (sim: bölge 2 ilk ~20 aktif dk, zindan 1. gün, gün 3'te yavaşlama; `npm run balance`). Telefonda ilk oturum hissi (zorluk, ölüm sıklığı, geliştirme maliyeti) kullanıcı testinde doğrulanmalı.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 22: Cila, onboarding/tutorial, hata düzeltme (ROADMAP #22)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 22'yi yap. GAME_DESIGN.md'den yalnızca §1 (çekirdek döngü) ve §4 (savaş) bölümlerine bak. Bitince dur ve rapor ver.

**Kapsam:** (1) **Onboarding:** ilk açılışta kısa, atlanabilir ipuçları (veri `src/data/ui.ts`; kayıtta "görüldü" bayrakları — isteğe bağlı alan, kayıt sürümü artmaz): otomatik savaş/ganimet, ilk eşya kuşanma, ilk geliştirme, ilk yetenek puanı, boss'a meydan okuma, çevrimdışı ödül. Tetikler sim olaylarından (`hero:levelup`, `loot:drop`, `stage:fail` boss…); UI yalnız okur. (2) **Görev 21 bilinenleri:** normal aşamada art arda N ölümde (veri) otomatik bir alt aşamaya çekilip farm (boss başarısızlığı gibi) + "Boss'a meydan oku"ya benzer "İlerle" düğmesi; isteğe bağlı otomatik boss/ilerleme denemesi (ayar, CP artışı veya süre kuralı — `tools/balance` oyuncusundaki kural). Denge simülasyonu (`npm run balance`) bu değişiklikten sonra yeniden çalıştırılsın, `tests/tools/balance.test.ts` aralıkları geçsin; değişen sonuçlar PROJECT_STATE "Denge (Görev 21)" tablosuna işlensin. (3) **Hata düzeltme / cila:** PROJECT_STATE "Bilinen sorunlar"dan küçük, kodla çözülebilir olanlar (ör. seviye atlama görsel/işitsel geri bildirimi, debug panelinin örttüğü alanlar) — her biri testli. Testler: onboarding durum makinesi (saf TS), geri çekilme kuralı sim testi (fastForward ≡ runTicks korunur), UI köprüsü. Kayıt biçimi geriye uyumlu.

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel/işitsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 22 sonrası: ROADMAP'te Milestone D'nin sonu; ardından proje sonu toplu onaylar (ART_ASSETS `geçici-kalite` kalemleri) ve v0.1/v1.0 kullanıcı testleri.
