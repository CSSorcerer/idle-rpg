# TECHNICAL_DECISIONS.md — Teknik Mimari ve Kararlar

Format: her karar `TD-xx` numarası, gerekçe ve durum taşır. Değişirse eskisini silme, "değiştirildi → TD-yy" yaz.

## 1. Katmanlı mimari

```
┌──────────────────────────────────────────────────────────┐
│ UI (Preact, DOM overlay)  — HUD, menüler, envanter       │
├──────────────────────────────────────────────────────────┤
│ Render (Three.js) — sahne, karakter görünümleri, VFX,    │
│ kamera, ışık, kalite seviyeleri                          │
├──────────────────────────────────────────────────────────┤
│ Core — GameLoop, EventBus, Time, RNG, servis kaydı       │
├──────────────────────────────────────────────────────────┤
│ Sim (saf TS) — stat, savaş, ganimet, ilerleme,           │
│ çevrimdışı ödül, ekonomi                                 │
├──────────────────────────────────────────────────────────┤
│ Save (IndexedDB) · Data (içerik tabloları) · Audio       │
└──────────────────────────────────────────────────────────┘
```

Veri akışı: `Sim.tick(dt)` → olaylar (`hit`, `crit`, `death`, `loot`, `levelUp`) → EventBus → Render (animasyon/VFX/hasar sayısı) + UI (sayaçlar) + Audio.

## 2. Klasör yapısı

```
src/
  main.ts            giriş noktası
  core/              GameLoop (sabit adımlı sim + değişken render), EventBus, RNG (seed'li), Time
  sim/               Three.js'siz oyun mantığı: stats, combat, loot, progression, offline, economy
  render/            Renderer, SceneManager, CameraRig, Lighting, QualitySettings, PostFX
  procgen/           Prosedürel üreteçler: iskelet, karakter, zırh, silah, ortam, doku, animasyon klipleri
  assets/            AssetManager (üretilen geometri/malzeme önbelleği, referans sayımı, dispose)
  entities/          CharacterView, AnimationController (AnimationMixer sarmalayıcı)
  vfx/               ParticlePool, DamageNumbers, RarityFX, skill efektleri
  world/             Zone yükleyici, ortam kurulumu (instanced dekor)
  ui/                Preact bileşenleri: hud/, screens/, widgets/
  save/              SaveManager, IndexedDB adapter, şema sürümleri + migration
  audio/             Web Audio: prosedürel ses sentezi, olay → ses yönetmeni, müzik/sfx kanalları (TD-17)
  data/              items, enemies, zones, skills, economy tabloları (TS, tipli)
  debug/             FPS/draw-call paneli, hile menüsü (sadece dev)
public/assets/       (boş: modeller ve sesler kodla üretilir — TD-16, TD-17)
tools/               yardımcı scriptler
tests/               vitest birim testleri (özellikle sim/)
```

## 3. Kararlar

- **TD-01 Three.js + TS + Vite.** Strict TS. Three sürümü package.json'da sabitlenir.
- **TD-02 Sim/Render ayrımı.** `src/sim` Three'den bağımsız; Node'da test edilir. Çevrimdışı ödül, online savaşla aynı formülleri kullanır (tutarlılık).
- **TD-03 Sabit adımlı simülasyon.** Sim 10 Hz (100 ms) sabit adım; render rAF ile değişken. Arka planda sekme durursa biriken süre üst sınırlanır (max 5 sn), fazlası çevrimdışı hesaba gider.
- **TD-04 UI = DOM overlay (Preact + @preact/signals).** Gerekçe: metin kalitesi, erişilebilirlik, hızlı iterasyon, küçük boyut (~4 KB). 3D içinde UI yok. Hasar sayıları istisna (TD-09).
- **TD-05 Kayıt = IndexedDB (idb-keyval benzeri ince sarmalayıcı).** Tek `save` anahtarı, JSON, `version` alanı, sıralı migration fonksiyonları. Otomatik kayıt 30 sn + `visibilitychange`/`pagehide`.
- **TD-06 Çevrimdışı ödül = analitik hesap**, savaş simülasyonu değil: `ödül = öldürme_hızı(mevcut_güç, mevcut_aşama) × süre`, üst sınır 12 saat (üyelikle 24). Saat geri alma koruması: son kayıt zamanından küçük `now` → 0 ödül.
- **TD-07 Varlık formatı.** ~~GLB + Meshopt + KTX2~~ → değiştirildi → TD-16.
- **TD-08 Karakter paylaşımı.** Aynı düşman türü için tek üretim, `SkeletonUtils.clone` ile kopya; animasyon clip'leri paylaşılır. Ekran dışı/uzak karakterlerin mixer'ı düşük frekansta güncellenir.
- **TD-09 Hasar sayıları.** Havuzlanmış sprite'lar (tek doku atlası, InstancedMesh veya Points) — DOM değil (çok sayıda eleman reflow maliyeti).
- **TD-10 Kalite seviyeleri.** `low / medium / high`: pixelRatio (1.0 / 1.25 / min(dpr,2)), gölge (kapalı veya blob / 1024 tek directional / 2048), post-fx (yok + CSS vinyet / derecelendirme geçişi / bloom + derecelendirme — Görsel kalite aşama 1'de medium'a tek tam ekran derecelendirme geçişi eklendi), ateş nokta ışığı (0 / 2 / 4, gölgesiz; zemin ışık havuzu çıkartmaları tüm seviyelerde), pus katmanı (0 / 1 / 2), parçacık bütçesi (%40 / %70 / %100; atmosfer parçacıkları dahil). İlk açılışta GPU/FPS ölçümüyle otomatik seçim, ayarlardan değiştirilebilir.
- **TD-11 Android paketleme = Capacitor** (WebView, WebGL2). Faz sonunda. Reklam/satın alma Capacitor eklentileriyle; o zamana kadar mock servis arayüzleri.
- **TD-12 Test.** `vitest` (sim birim testleri), Playwright (headless duman testi + ekran görüntüsü). Gerçek cihaz testi kullanıcı tarafından yapılır; sonuç PROJECT_STATE.md'ye yazılır.
- **TD-13 Erişilebilir test yayını.** Kullanıcı telefondan geliştirdiği için her build'in bir URL'de oynanabilmesi gerekir: GitHub Pages (Actions). Not: özel depoda Pages ücretli plan ister; değilse Netlify/Cloudflare Pages. → **Karar (2026-12-16): depo herkese açık + GitHub Pages**, `main` push'unda `.github/workflows/deploy-pages.yml` ile yayın.
- **TD-14 RNG.** Seed'li PRNG (mulberry32); ganimet ve kritikler test edilebilir.
- **TD-15 Sayılar.** İlk sürümde `number` yeterli (2^53). Idle büyümesi aşarsa `break_infinity.js`'e geçiş için sim'de sayı işlemleri tek modülde toplanır.
- **TD-16 Prosedürel varlıklar.** Modeller, iskeletler, animasyon klipleri, dokular ve efektler Three.js koduyla `src/procgen/` içinde üretilir (detay: ART_ASSETS.md). Karakter = kodla kurulmuş `Bone` hiyerarşisi + birleşik `SkinnedMesh`; animasyon = kodda tanımlı `AnimationClip`, `AnimationMixer` ile oynatılır. Üretim deterministik (seed) ve önbellekli. `CharacterView` kaynaktan bağımsız; gerekirse ileride GLB takılabilir.
- **TD-17 Ses = doğrudan Web Audio + prosedürel sentez (Howler yok).** Sesler de modeller gibi kodla üretilir (TD-16): `audio/synth.ts` saf TS ile sfx (katmanlı dalga/gürültü + zarf + filtre) ve bölge ambiyans döngülerini (pad + bordun + rüzgâr + nabız; kuyruğu başa çapraz geçişle dikişsiz) Float32 örneklere sentezler; tarayıcıda ilk kullanımda (müzik: boşta önsentez) AudioBuffer'a kopyalanıp önbelleklenir. Build'de dosya üretilmez (indirme boyutu 0, bölge başına bellek ≈ 3.9 MB < 5 MB). **Howler kullanılmadı**, çünkü değeri dosya yükleme/codec seçimi/HTML5 Audio akışı/sprite — hiçbiri gerekmiyor (dosya yok, buffer'lar zaten bellekte); ihtiyaç duyulan kısım (kilit açma = ilk dokunuşta `AudioContext` + `resume`, kanal kazançları, döngü + çapraz geçiş `linearRampToValueAtTime`, gizliyken `suspend`) ~200 satır; ~10 KB gzip bağımlılık + soyutlama katmanı kazanılmaz. Android WebView (Capacitor, TD-11) Web Audio'yu destekler. Mimari: `AudioDirector` yalnız bus olaylarını dinler (sim'i okumaz) → `AudioBackend` arayüzü (test: sahte arka uç; tarayıcı: `WebAudioBackend`). Ses tanımları veri (`data/audio.ts`), ayarlar kayıtta (v4 `settings.audio`). Gerekirse ileride dosya tabanlı müzik aynı arayüzün arkasına takılabilir.

## 4. Bütçeler (orta segment Android hedefi)

| Kalem | Bütçe |
|---|---|
| Draw call | < 120 (high), < 80 (low) |
| Sahnedeki üçgen | < 300k |
| Aynı anda skinned karakter | ≤ 10 (1 kahraman + 8 düşman + boss) |
| Kahraman | 5–12k tris, 1–3 draw call |
| Normal düşman | 1.5–5k tris, 1–2 draw call |
| Boss | 15–30k tris |
| Prosedürel doku | ≤ 512², bölge başına bir kez üretilir |
| Karakter üretim süresi | < 50 ms (yükleme ekranında) |
| İlk yükleme (JS) | < 1.5 MB gzip |
| Bölge başına varlık (ses dahil) | < 5 MB |
| Bellek (JS heap + GPU) | < 400 MB |
