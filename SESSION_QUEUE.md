# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #19 ← #20 ← Görev 19 PR`) `main`e birleşmesi kullanıcıda bekliyor.
- Görev 19 ile **Android APK** de denenebilir: CI `android` işinin `idle-rpg-debug-apk` artefaktı (adımlar PROJECT_STATE "Cihaz testi"). Cihazda FPS/ısınma ölçümü, geri tuşu, güvenli alan, arka plan → dönüş ödülü kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 20: Gerçek IAP / reklam eklentileri (ROADMAP #20)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 20'yi yap. TECHNICAL_DECISIONS.md'den yalnızca TD-11'e, GAME_DESIGN.md'den yalnızca §6 (ekonomi/mağaza) bölümüne bak. Bitince dur ve rapor ver.

**Kapsam:** (1) Görev 18 `PurchaseProvider`/`AdProvider` arayüzlerine yerel sağlayıcılar: sabit sürümlü Capacitor IAP eklentisi (Google Play Billing; ürünler `membership` abonelik, `starter` tek seferlik) ve ödüllü reklam eklentisi (AdMob **test kimlikleri**). Seçim noktası `platform/providers.ts` `createProviders` — tarayıcıda (Pages) mock kalır, yerelde gerçek; eklenti yüklenemez/başlatılamazsa mock'a değil "kullanılamaz" durumuna düş (UI düğmeyi devre dışı bırakır, test etiketi yalnız mock'ta). (2) Satın alma akışı: bekleyen/yarım kalan satın almaları açılışta geri yükle (`restore`), tüketim/onaylama (acknowledge) hak tesliminden sonra, tekrar teslim koruması (makbuz/sipariş kimliği kayıtta — kayıt sürümü artarsa migration + test). Üyelik durumu mağazadan okunabiliyorsa cihaz saati yerine o kullanılır (yoksa mevcut yerel süre). (3) Reklam: yükleme/gösterme/ödül olayı → `AdResult`; zaman aşımı ve "ödül yok" kapatma. (4) Gizlilik: reklam için onay (UMP) gereksinimini belgele; uygulama içi gizlilik bağlantısı yeri hazırla. Testler: sağlayıcı seçimi (web → mock, yerel + eklenti yok → kullanılamaz), tekrar teslim koruması, restore akışı (sahte eklenti ile), hata/iptal yolları UI durumunu bozmaz. Smoke: web'de mevcut mağaza akışı + "TEST MODU" aynen sürer. **Gerçek ürün kimlikleri, Play Console hesabı, AdMob uygulama kimliği ve imzalı sürüm kullanıcı gerektirir** — kodda yer tutucu/veri olarak bırak, PROJECT_STATE'e yapılacakları yaz. APK derlemesi CI `android` işinde (yerel ortamda Maven Central 429 alabilir — zorlamadan belgele).

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel/işitsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 21: Denge geçişi — ilk 3 gün oyun süresi simülasyonu (ROADMAP #21; tüm "ilk tahmin" değerleri).
