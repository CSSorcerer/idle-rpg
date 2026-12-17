# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ⏸ v0.1 kontrol noktası (ROADMAP Milestone B sonu) — kullanıcı gerektirir

Görev 11 ile v0.1'in kod görevleri bitti. Kontrol noktası **kullanıcının telefonda test etmesini** gerektirir:
- Telefonda tarayıcıda 30+ dk kesintisiz oynanabilirlik (Kül Köyü → Karanlık Orman geçişi dahil), kayıt/yükleme, çevrimdışı ödül.
- FPS ölçümü (low ≥30 FPS hedefi, `?debug` stats paneli), ısınma/takılma (özellikle bölge geçişindeki ortam üretimi).
- Görsel onaylar **ertelendi** (kullanıcı kararı 2026-12-16): proje sonunda toplu yapılacak. ART_ASSETS'teki `geçici-kalite` kalemleri o zaman gözden geçirilecek.
- Ön koşul: Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) ve PR zincirinin (`#2 ← … ← #15 ← #16 ← Görev 15 PR`) `main`e birleşmesi kullanıcıda bekliyor.

Bu madde kod oturumu değildir; kullanıcı sonucu bildirene kadar sıradaki kod görevi aşağıdadır.

---

## ▶ Görev 16: Ses — Howler, müzik + sfx (ROADMAP #16)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 16'yı yap. TECHNICAL_DECISIONS.md'den yalnızca §1 Katmanlı mimari, §2 Klasör yapısı (`audio/`) ve §4 Bütçeler'e, GAME_DESIGN.md'den yalnızca §3 nadirlik tablosuna bak. Bitince dur ve rapor ver.

**Kapsam:** (1) `src/audio/` Howler sarmalayıcı (`howler` sürümü sabitlenmiş bağımlılık): müzik + sfx kanalları, ana/müzik/sfx ses düzeyi, sessiz; mobil otomatik oynatma kilidi (ilk dokunuşta `ctx.resume`), sekme gizliyken müzik duraklar. Sim'i okumaz; yalnız bus olaylarını dinler (`combat:hit` normal/kritik, `combat:death`, `skill:cast` yetenek başına, `boss:phase`/`combat:attack.heavy`, `loot:drop` rare+/legendary/mythic, `hero:levelup`, `zone:enter` → bölge müziği geçişi (crossfade), boss aşamasında boss müziği). Ses tanımları veri olarak `data/audio.ts`. (2) Varlık: dış ses dosyası yoksa **prosedürel sfx** (WebAudio ile kısa sentez: vuruş, kritik, ölüm, ganimet çanı) + müzik için basit prosedürel ambiyans döngüsü (bölge başına ton/akor) — bölge başına < 5 MB bütçesi; Howler'a `data:`/blob URL veya doğrudan WebAudio düğümü. (3) Aynı karede çok olay → sfx sınırlama (tür başına en çok N eşzamanlı, en az aralık). (4) Ayarlar'a ses düzeyi/sessiz + kayıt (kayıt şeması değişirse migration). Testler: olay → sfx eşlemesi (sahte arka uç), sınırlama/aralık, bölge → müzik seçimi + crossfade süresi, ayar kaydı/migration. Smoke: ilk tıklamadan sonra ses bağlamı `running`, konsol hatası yok. Ses onayı proje sonunda (`geçici-kalite`).

**Onaylar ertelendi (kullanıcı kararı 2026-12-16):** Görsel/işitsel onaylar projenin sonunda toplu yapılacak. Onay bekleme; ART_ASSETS'te `geçici-kalite` işaretle, ROADMAP'te "🟡 kod ✅, onay bekliyor" yaz ve sıradaki göreve geç.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 17: Ekonomi — elmas, günlük giriş, günlük görevler (ROADMAP #17).
