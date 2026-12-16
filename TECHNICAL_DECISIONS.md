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
  assets/            AssetManager (GLTF/Draco/Meshopt/KTX2 yükleme, önbellek, referans sayımı)
  entities/          CharacterView, AnimationController (AnimationMixer sarmalayıcı)
  vfx/               ParticlePool, DamageNumbers, RarityFX, skill efektleri
  world/             Zone yükleyici, ortam kurulumu (instanced dekor)
  ui/                Preact bileşenleri: hud/, screens/, widgets/
  save/              SaveManager, IndexedDB adapter, şema sürümleri + migration
  audio/             Howler sarmalayıcı (sfx/müzik kanalları)
  data/              items, enemies, zones, skills, economy tabloları (TS, tipli)
  debug/             FPS/draw-call paneli, hile menüsü (sadece dev)
public/assets/       models/ animations/ textures/ audio/  (optimize edilmiş çıktı)
tools/               varlık optimizasyon scriptleri (gltf-transform)
tests/               vitest birim testleri (özellikle sim/)
```

## 3. Kararlar

- **TD-01 Three.js + TS + Vite.** Strict TS. Three sürümü package.json'da sabitlenir.
- **TD-02 Sim/Render ayrımı.** `src/sim` Three'den bağımsız; Node'da test edilir. Çevrimdışı ödül, online savaşla aynı formülleri kullanır (tutarlılık).
- **TD-03 Sabit adımlı simülasyon.** Sim 10 Hz (100 ms) sabit adım; render rAF ile değişken. Arka planda sekme durursa biriken süre üst sınırlanır (max 5 sn), fazlası çevrimdışı hesaba gider.
- **TD-04 UI = DOM overlay (Preact + @preact/signals).** Gerekçe: metin kalitesi, erişilebilirlik, hızlı iterasyon, küçük boyut (~4 KB). 3D içinde UI yok. Hasar sayıları istisna (TD-09).
- **TD-05 Kayıt = IndexedDB (idb-keyval benzeri ince sarmalayıcı).** Tek `save` anahtarı, JSON, `version` alanı, sıralı migration fonksiyonları. Otomatik kayıt 30 sn + `visibilitychange`/`pagehide`.
- **TD-06 Çevrimdışı ödül = analitik hesap**, savaş simülasyonu değil: `ödül = öldürme_hızı(mevcut_güç, mevcut_aşama) × süre`, üst sınır 12 saat (üyelikle 24). Saat geri alma koruması: son kayıt zamanından küçük `now` → 0 ödül.
- **TD-07 Varlık formatı.** GLB; geometri Meshopt (veya Draco) sıkıştırmalı; doku KTX2 (Basis UASTC/ETC1S). Optimizasyon `tools/` altında `@gltf-transform/cli` ile.
- **TD-08 Karakter paylaşımı.** Aynı düşman türü için tek yükleme, `SkeletonUtils.clone` ile kopya; animasyon clip'leri paylaşılır. Ekran dışı/uzak karakterlerin mixer'ı düşük frekansta güncellenir.
- **TD-09 Hasar sayıları.** Havuzlanmış sprite'lar (tek doku atlası, InstancedMesh veya Points) — DOM değil (çok sayıda eleman reflow maliyeti).
- **TD-10 Kalite seviyeleri.** `low / medium / high`: pixelRatio (1.0 / 1.25 / min(dpr,2)), gölge (kapalı veya blob / 1024 tek directional / 2048), post-fx (yok / yok / bloom), parçacık bütçesi (%40 / %70 / %100). İlk açılışta GPU/FPS ölçümüyle otomatik seçim, ayarlardan değiştirilebilir.
- **TD-11 Android paketleme = Capacitor** (WebView, WebGL2). Faz sonunda. Reklam/satın alma Capacitor eklentileriyle; o zamana kadar mock servis arayüzleri.
- **TD-12 Test.** `vitest` (sim birim testleri), Playwright (headless duman testi + ekran görüntüsü). Gerçek cihaz testi kullanıcı tarafından yapılır; sonuç PROJECT_STATE.md'ye yazılır.
- **TD-13 Erişilebilir test yayını.** Kullanıcı telefondan geliştirdiği için her build'in bir URL'de oynanabilmesi gerekir: GitHub Pages (Actions). Not: özel depoda Pages ücretli plan ister; değilse Netlify/Cloudflare Pages. → Faz 1'de karar.
- **TD-14 RNG.** Seed'li PRNG (mulberry32); ganimet ve kritikler test edilebilir.
- **TD-15 Sayılar.** İlk sürümde `number` yeterli (2^53). Idle büyümesi aşarsa `break_infinity.js`'e geçiş için sim'de sayı işlemleri tek modülde toplanır.

## 4. Bütçeler (orta segment Android hedefi)

| Kalem | Bütçe |
|---|---|
| Draw call | < 120 (high), < 80 (low) |
| Sahnedeki üçgen | < 300k |
| Aynı anda skinned karakter | ≤ 10 (1 kahraman + 8 düşman + boss) |
| Kahraman | 8–15k tris, 1×1024² doku seti |
| Normal düşman | 2–6k tris, 512² |
| Boss | 20–35k tris, 2048² (low'da 1024²) |
| İlk yükleme (JS) | < 1.5 MB gzip |
| Bölge başına varlık | < 15 MB |
| Bellek (JS heap + GPU) | < 400 MB |
