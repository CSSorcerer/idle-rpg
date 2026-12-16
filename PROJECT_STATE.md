# PROJECT_STATE.md — Proje Durumu

_Son güncelleme: 2026-12-16 · Oturum 1 (Görev 1 + Görev 2)_

## Mevcut durum
- Çalışan iskelet: Vite 8 + TS 7 (strict) + three 0.187 (sabit) + preact 11 / @preact/signals 2 (henüz kullanılmıyor) + vitest 5.
- `core/GameLoop` (10 Hz sabit adım, 5 sn birikim sınırı, taşma `loop:overflow` olayıyla bildirilir, sekme gizliyken rAF durur), `core/EventBus` (tipli), `core/events.ts` (olay haritası).
- `render/Renderer` (WebGL2 zorunlu, sRGB, ACES, resize, kalite uygulama), `render/QualitySettings` (TD-10 ön ayarları).
- `render/TestScene.ts` GEÇİCİ: zemin + ışıklar + gölge + sis + döner tablada 3 karakter (kahraman + 2 düşman varyasyonu). `?spin=<rad>` sabit açı. Görev 3'te kaldırılacak.
- `core/rng.ts`: mulberry32 + `hashSeed` (TD-14).
- `procgen/humanoid/`: `skeleton.ts` (19 kemik, birim dönüşlü dinlenme pozu, oranlar veriden), `parts.ts` (gövde + zırh + silah parçaları), `HumanoidGenerator.ts` (vertex color + skin ağırlıkları, eklemlerde 2 kemik karışımı, malzeme başına birleştirme → tek SkinnedMesh / ≤3 grup, önbellek, `createHumanoid` = SkeletonUtils.clone). `procgen/materials.ts`: paylaşılan body/metal malzemeleri + renk başına rün malzemesi. `procgen/geom.ts`: lathe/limb/place/mirror yardımcıları, `detail` segment çarpanı.
- `data/characters.ts`: `HERO_KNIGHT`, `ENEMY_GRAVE_SOLDIER`.
- `debug/StatsPanel` (FPS ort/min, ms, draw call, üçgen, kalite, tick + low/medium/high düğmeleri). Kalite geçici olarak `?q=low|medium|high` ile de seçilir; otomatik seçim yok.
- `?debug` (veya dev modunda) `window.__game` açılır — duman testi bunu kullanır.
- Ana dal: `main`. Çalışma dalları: `claude/...` → PR ile `main`e.

## Tamamlanan
- [x] Teknik mimari (TECHNICAL_DECISIONS.md)
- [x] Klasör yapısı
- [x] Oyun tasarımı taslağı (GAME_DESIGN.md)
- [x] Yol haritası + v0.1 kapsamı (ROADMAP.md)
- [x] Varlık/animasyon temin planı (ART_ASSETS.md)
- [x] Mobil performans riskleri (aşağıda)
- [x] Karar değişikliği: tüm modeller/animasyonlar Three.js koduyla üretilecek (TD-16)
- [x] Görev 1: proje iskeleti, oyun döngüsü, renderer, kalite ön ayarları, stats paneli, birim + duman testi, CI workflow
- [~] Görev 2: prosedürel humanoid üreteci çalışıyor ve test edildi; görsel kalite **kullanıcı onayı bekliyor** (ART_ASSETS: `geçici-kalite`)

## Mobil performans riskleri
| Risk | Etki | Önlem |
|---|---|---|
| Gerçek zamanlı gölgeler | Yüksek GPU maliyeti | Tek directional ışık, sadece kahraman+boss gölge atar, low'da blob gölge, gölge kamerası arenaya sıkı oturur, statik sahnede `autoUpdate=false` |
| Yüksek pixel ratio | Fill-rate darboğazı, ısınma | pixelRatio üst sınırı (TD-10), dinamik çözünürlük (FPS düşerse kademeli azalt) |
| Çok sayıda skinned mesh | CPU (mixer) + GPU (skinning) | ≤10 karakter, düşman havuzu, uzaktakilerin mixer'ı düşük frekansta |
| Draw call | CPU darboğazı | Dekor için InstancedMesh, doku atlası, malzeme paylaşımı, birleşik statik geometri |
| Parçacık/hasar sayısı | Draw call + GC | Havuz, tek atlas, instanced; DOM kullanılmaz |
| Post-processing | Ek render pass | Sadece high'da bloom; low/medium'da yok |
| Doku belleği | WebView çökmesi | Prosedürel dokular ≤512², bölge geçişinde dispose |
| Prosedürel üretim süresi | Açılışta/bölge geçişinde takılma | Yükleme ekranında üret, önbellekle, gerekirse parça parça (frame başına bütçe) |
| Prosedürel model kalitesi | Görsel hedefin altında kalma | Güçlü siluet, ışık/malzeme/efekt ağırlıklı sanat yönü, her model için ekran görüntüsü onayı |
| GC duraksamaları | Takılma | Döngüde tahsis yok, nesne havuzları |
| Termal kısma | Uzun oturumda FPS düşüşü | 30 FPS kilit seçeneği, idle'da arka planda render durdurma |
| Shader derleme takılması | İlk efektte donma | Yükleme ekranında `renderer.compile()` ile ön derleme |
| Android WebView farkları | Uyumsuzluk | WebGL2 zorunlu, WebGL1 yok; Capacitor ile erken cihaz testi |

## Bilinen sorunlar / Kararı bekleyenler
- **Yayın (TD-13): karar verildi → depo herkese açık + GitHub Pages.** `deploy-pages.yml` `main` push'unda çalışır. Depo görünürlüğü değişimi ve Pages etkinleştirme: aşağıdaki "Test sonuçları"na bak; ilk yayın PR #2 `main`e birleşince olur. Pages ortamı varsayılan dal kuralı nedeniyle varsayılan dalın `main` olması gerekebilir.
- `.github/workflows/ci.yml` (typecheck + test + build) — PR #2'de GitHub'da yeşil.
- three.js tek parça ~500 KB+ (build uyarısı). Şimdilik kabul; ileride kod bölme.
- Gölge (directional) zemine çok koyu düşüyor — test sahnesine özgü, ışık ayarı Görev 3'te.
- Metal malzeme ortam haritası (env map) olmadan koyu/mat görünüyor; metalness 0.3'e düşürüldü. Görev 3'te PMREM ortam haritası eklenince yeniden ayarlanmalı.
- Karakter parçaları bağımsız kapalı gövdeler (iç içe geçme var); ekstrem pozlarda (diz/dirsek > ~100°) kıvrımda hafif kopma görülebilir. Animasyonlarla (Görev 2b) kontrol edilecek.
- Silah sağ ele sabit dinlenme tutuşuyla gömülü; değiştirilebilir silah için ileride ayrı mesh + el kemiğine bağlama gerekebilir.
- Uzun sürede `ExtrudeGeometry` (balta) üretimi; şimdilik sorun yok.
- Kalite değişiminde gölgeler için malzeme yeniden derlemesi olabilir (kısa takılma); ölçülmedi.
- `main` dalı oluşturuldu. GitHub varsayılan dalı hâlâ `claude/architecture-plan`; kullanıcı Settings → Branches üzerinden `main` yapmalı.

## Test sonuçları
- `npm run typecheck` ✔ · `npm run build` ✔ (chunk boyutu uyarısı) · `npm test` ✔ 8/8 (GameLoop adım sayısı, birikim sınırı/taşma, EventBus).
- Playwright duman testi (`tools/smoke.cjs`, headless Chromium + SwiftShader, 412×915): konsol hatası yok, sahne + panel görünüyor; kalite low→pr 1 / gölge kapalı, medium→pr 1.25 / gölge açık, high→pr 2 / gölge açık. FPS değeri yazılım GPU'su olduğundan anlamsız.
- Görev 2: `npm test` ✔ 16/16 (19 kemik, ≤3 grup, ağırlık toplamı 1, ayak zeminde/boy aralığı, üçgen bütçesi, determinizm, önbellek/klon paylaşımı, CPU skinning ile kemik dönüşü testi). Kahraman 7.5k tris / 4.5 ms (Node), düşman ~4.1k tris. Playwright: ön/yan/arka/yakın + poz verilmiş (kemik döndürülmüş) ekran görüntüleri, konsol hatası yok; deformasyon görsel olarak doğru.
- Gerçek cihaz testi: yapılmadı.
