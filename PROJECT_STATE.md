# PROJECT_STATE.md — Proje Durumu

_Son güncelleme: 2026-12-16 · Oturum 5 (Görev 4)_

## Mevcut durum
- Çalışan iskelet: Vite 8 + TS 7 (strict) + three 0.187 (sabit) + preact 11 / @preact/signals 2 (henüz kullanılmıyor) + vitest 5.
- `core/GameLoop` (10 Hz sabit adım, 5 sn birikim sınırı, taşma `loop:overflow` olayıyla bildirilir, sekme gizliyken rAF durur), `core/EventBus` (tipli), `core/events.ts` (olay haritası).
- `render/Renderer` (WebGL2 zorunlu, sRGB, ACES, resize, kalite uygulama), `render/QualitySettings` (TD-10 ön ayarları).
- `world/Arena.ts`: arena ortamı (veri: `data/arenas.ts` `ARENA_GRAVEYARD`). Prosedürel taş zemin (renk + normal, 512², 3.5 m'de bir tekrar, vertex color ile kenar koyulaşması + leke), hemisfer + tek directional ışık, sis, instanced kaya (22) + kırık sütun (7), PMREM ortam haritası (`scene.environmentIntensity` 0.55). `setFocus(v)`: güneş + gölge kamerası (±5 m) odağı izler, texel'e hizalı (titreme yok).
- `render/CameraRig.ts`: hedefi üstel yumuşatmayla takip (kare hızından bağımsız), trauma tabanlı sarsıntı (öteleme + roll, trauma² genlik, sönümlü). `camera:shake {strength}` olayıyla tetiklenir (`core/events.ts`). Ayarlar `data/arenas.ts` `CAMERA_RIG_DEFAULT`. `?spin=<rad>` kamerayı kahraman etrafında döndürür. update() tahsissiz.
- `world/arenaDemo.ts` GEÇİCİ: kahraman + 4 düşman (`ARENA_GRAVEYARD.demoRoster`: iskelet savaşçı, kurt, mezar askeri, iskelet savaşçı) arenada; kahraman 2.4 sn'de bir Attack1, vuruş anında sıradaki düşman Hit (+ hafif sarsıntı), her 4. vuruş Death (+ güçlü sarsıntı), 3.2 sn sonra revive; 1.2 sn sonra sıradaki canlı düşman Attack1 ile karşı saldırır, kahraman Hit. Görev 4/5'te sim + savaş sunumu bunun yerini alacak. `render/TestScene.ts` kaldırıldı.
- `core/rng.ts`: mulberry32 + `hashSeed` (TD-14).
- `procgen/humanoid/`: `skeleton.ts` (19 kemik, birim dönüşlü dinlenme pozu, oranlar veriden), `parts.ts` (gövde + zırh + silah parçaları), `HumanoidGenerator.ts` (vertex color + skin ağırlıkları, eklemlerde 2 kemik karışımı, malzeme başına birleştirme → tek SkinnedMesh / ≤3 grup, önbellek, `createHumanoid` = SkeletonUtils.clone). `procgen/materials.ts`: paylaşılan body/metal malzemeleri + renk başına rün malzemesi. `procgen/geom.ts`: lathe/limb/place/mirror yardımcıları, `detail` segment çarpanı.
- `procgen/anim/`: `types.ts` (PoseKey/ClipDef), `humanoidPoses.ts` (anahtar pozlar veri olarak, derece; yön kılavuzu types.ts'de), `clipBuilder.ts` (ClipDef → AnimationClip; `mirrorHalf` ile sol/sağ aynalama, döngü kapanışı, kuaterniyon işaret sürekliliği; `getHumanoidClips()` modül düzeyinde önbellek → tüm humanoidler aynı klip nesnelerini paylaşır).
- Humanoid hiyerarşisi: `mesh → rig (Object3D, zeminde orijin) → hips`. Klipler `rig.position/quaternion` ile oranlardan bağımsız zıplama ve ölümde ayak tabanı etrafında devrilme yapar.
- `entities/AnimationController.ts`: AnimationMixer sarmalayıcı. `play(name, fade)` crossfade; tek seferlik klip bitince taban döngüye (`setBase('Idle'|'Run')`) döner; `Death` (hold) son karede kalır ve kilitler, `revive()` açar; `pose(name, t)` ekran görüntüsü için dondurma. update() tahsissiz.
- `?anim=<Klip>&at=<sn>` tüm karakterleri o karede dondurur. `?debug` ile `window.__game` = { renderer, loop, setQuality, arena, rig, demo, bus }.
- `data/characters.ts`: `HERO_KNIGHT`, `ENEMY_GRAVE_SOLDIER`, `ENEMY_SKELETON_WARRIOR`. `data/creatures.ts`: `ENEMY_DIRE_WOLF`. `data/enemies.ts`: `ENEMIES` kaydı (id → `{kind: 'humanoid'|'quadruped', def}`), `EnemyId`.
- `procgen/skinned.ts`: iskelet türünden bağımsız parça birleştirme (`Part<B>`, `assembleSkinned`, `RIG_NAME`); humanoid ve dört ayaklı üreteçler kullanır.
- Humanoid: `body: 'bone'` (iskelet gövdesi) ve `loadout` (seed ile silah/kask/kalkan/omuzluk/kumaş rengi seçimi, `resolveLoadout`); yeni silah `sword`, `armor.shield`.
- `procgen/quadruped/`: `skeleton.ts` (21 kemik, `_L/_R`), `parts.ts` (kurt), `QuadrupedGenerator.ts` (önbellek + klon). `procgen/anim/quadrupedPoses.ts` + `getQuadrupedClips()` (Idle/Run/Attack1/Hit/Death; adlar humanoid ile aynı). Anim tipleri (`ClipDef<B>`/`PoseKey<B>`) ve `buildClipSet` artık kemik türünden bağımsız; `ClipSet` (eski adı `HumanoidClipSet`).
- `procgen/characters.ts`: `createCharacter(def, seed)` → `{object, clips}`; `AnimationController(object, clips)`.
- `src/sim/` (Görev 4, Three.js yok, render'a henüz bağlı değil): `num.ts` (TD-15 sayı işlemleri tek yerde), `stats.ts` (`heroStats(level)`, `enemyStats(id, stage, boss)` bileşik aşama büyümesi, `attackIntervalMs`), `damage.ts` (`defenseFactor`, `rollDamage` — kritik + ±%5, sabit RNG tüketimi; `expectedDps` Görev 8 çevrimdışı hesabı için), `events.ts` (`CombatEvents`: stage:start/clear/fail, wave:start/clear, combat:spawn/attack/hit/death/despawn, hero:heal; `core/events.ts` GameEvents bunları extend eder), `Combat.ts` (10 Hz sabit adım; tamsayı ms zamanlayıcılar; saldırı = `combat:attack` → windupMs sonra `combat:hit`; kahraman öndeki düşmanı hedefler; 5 dalga = 1 aşama, dalga 3–6 düşman `composeWave(seed, aşama, dalga)` savaş geçmişinden bağımsız; dalga temizlenince %30 iyileşme, aşama başında tam; her 10. aşama tek boss, 30 sn süre — başarısızsa önceki aşamaya düşüp farm, `challengeBoss()`; kahraman ölürse aşama tekrar; `fastForward(n)` olaysız tick'leri toplu atlar, `runTicks(n)` ile birebir aynı sonuç). Veri: `data/combat.ts` (HERO_BASE, HERO_PER_LEVEL, ENEMY_UNITS ← `EnemyId`, STAGE_SCALING, WAVE_RULES, BOSS_RULES, STAGE_ROSTER, STAGE_BOSS).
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
- [x] Görev 2: prosedürel humanoid üreteci; görünüm kullanıcı tarafından onaylandı (2026-12-16, ART_ASSETS: `nihai`)
- [x] Görev 2b: animasyon klipleri (Idle/Run/Attack1/Hit/Death) + AnimationController — kod + test tamam; görünüm kullanıcı tarafından onaylandı (2026-12-16, ART_ASSETS: `nihai`)
- [~] Görev 3: arena ortamı + kamera rig'i — kod + test tamam; **görünüm kullanıcı onayı bekliyor** (ART_ASSETS: `geçici-kalite`)
- [~] Görev 3b: düşman üreteçleri (iskelet savaşçı + dört ayaklı kurt, seed varyasyonu, kurt klipleri) — kod + test tamam; **görünüm onayı proje sonunda** (ART_ASSETS: `geçici-kalite`)

- [x] Görev 4: sim — stat, hasar, kritik, otomatik saldırı, dalga/aşama, boss süresi, hızlı ileri sarım (birim testli; render bağlantısı Görev 5)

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
- Gölge koyuluğu: PMREM ortam ışığı + hemisfer ile gölgeler artık simsiyah değil (Görev 3). Metal malzeme metalness 0.75 / roughness 0.36'ya alındı (env map yansıması görünür).
- Low kalitede gölge yok; TD-10'daki blob gölge henüz yapılmadı (karakterler zeminde biraz "yüzüyor" gibi).
- PMREM üretimi açılışta senkron (~birkaç ms, ölçülmedi); yükleme ekranı yok. Zemin dokusu üretimi 512²'de JS'te (Node'da ~100 ms civarı, cihazda ölçülmedi).
- Dekor (kaya/sütun) gölge atmıyor/almıyor (gölge kamerası ±5 m, dekor 7.5 m+ dışarıda) — bilinçli.
- Portre kadrajda ekranın üst ~%20'si boş sis/gökyüzü; gökyüzü shader'ı (ART_ASSETS §5) yok. HUD yerleşimi gelince kamera ofseti (`CAMERA_RIG_DEFAULT`) yeniden ayarlanabilir.
- `arenaDemo.ts`'deki zamanlama sabitleri geçici (sim yok); Görev 4/5'te veriye/sim'e taşınacak.
- Karakter parçaları bağımsız kapalı gövdeler (iç içe geçme var). Görev 2b karelerinde (diz ~100° Run/Death) belirgin kopma görülmedi; yakın plan kontrol edilmedi.
- Animasyonlar ilk geçiş: doğrusal slerp, ara anahtar az → hareket biraz mekanik olabilir. Attack1 kurulmasında kılıç başın arkasında kalıyor; Hit'te kılıç yukarı kalkıyor. Ölümde yatar pozda zırh zemine birkaç cm girebilir (oranlara göre değişir).
- Mixer her karede tam frekansta güncelleniyor; TD-08'deki uzak karakter için düşük frekans henüz yok (Görev 4+ karakter sayısı artınca).
- Zorunlu kliplerden `Walk`, `Attack2`, `Skill1..3`, boss `Roar/PhaseChange` ve prosedürel canlılık katmanı (ART_ASSETS §4) henüz yok (humanoid ve dört ayaklı).
- Kurt: low-poly/flat görünümlü (gövde elipsoitleri arasında kademeler), kürk dokusu yok; portre oyun kamerasından küçük ve koyu görünüyor (kahramanın arkasında kalabiliyor). Dörtnala klibi 4 anahtar, ayak kayması olabilir (kök hareketi yok, yerinde koşu). Ölüm sonunda yan yatma pozu sabit ofsetle (oranlar değişince birkaç cm gömülme/yüzme olabilir; test −8 cm sınırı).
- İskelet savaşçı humanoid kliplerini paylaşıyor (ince gövdeye özel poz yok); kalkan sol önkola gömülü, Attack1'de kolla birlikte sallanıyor. Leğen halkası ile uyluk başları arası boşluk var.
- `createHumanoid`/`getHumanoidTemplate` önbellek anahtarı loadout'lu tanımlarda seed'e göre ayrışır → çok sayıda farklı seed bellek tüketir (Görev 5 havuzunda seed sayısı sınırlanmalı).
- Silah sağ ele sabit dinlenme tutuşuyla gömülü; değiştirilebilir silah için ileride ayrı mesh + el kemiğine bağlama gerekebilir.
- Uzun sürede `ExtrudeGeometry` (balta) üretimi; şimdilik sorun yok.
- Kalite değişiminde gölgeler için malzeme yeniden derlemesi olabilir (kısa takılma); ölçülmedi.
- Sim denge değerleri ilk tahmin: seviye 1 kahraman (ekipmansız) aşama ~7–8'de duvara toslar (10 saatlik sim: ~620–810 ölüm). Seviye/ekipman Görev 6/9'da; denge ROADMAP #21.
- Sim şimdilik `main.ts`'e bağlı değil (arenaDemo hâlâ kendi zamanlamasıyla oynuyor); Görev 5'te `Combat` GameLoop onTick'e + bus'a bağlanacak (`emit: bus.emit.bind(bus)`).
- Boss = `grave_soldier` × boss çarpanları (gerçek boss Görev 13). Bölge düşman listesi `STAGE_ROSTER` tek liste (bölgeler Görev 11).
- Olay yükleri her olayda yeni nesne (saniyede birkaç olay; sorun değil, havuz gerekmedi). Hedef ölmüşse bekleyen kahraman vuruşu öndeki canlı düşmana kayar.
- `main` dalı oluşturuldu. GitHub varsayılan dalı hâlâ `claude/architecture-plan`; kullanıcı Settings → Branches üzerinden `main` yapmalı.

## Test sonuçları
- `npm run typecheck` ✔ · `npm run build` ✔ (chunk boyutu uyarısı) · `npm test` ✔ 8/8 (GameLoop adım sayısı, birikim sınırı/taşma, EventBus).
- Playwright duman testi (`tools/smoke.cjs`, headless Chromium + SwiftShader, 412×915): konsol hatası yok, sahne + panel görünüyor; kalite low→pr 1 / gölge kapalı, medium→pr 1.25 / gölge açık, high→pr 2 / gölge açık. FPS değeri yazılım GPU'su olduğundan anlamsız.
- Görev 2: `npm test` ✔ 16/16 (19 kemik, ≤3 grup, ağırlık toplamı 1, ayak zeminde/boy aralığı, üçgen bütçesi, determinizm, önbellek/klon paylaşımı, CPU skinning ile kemik dönüşü testi). Kahraman 7.5k tris / 4.5 ms (Node), düşman ~4.1k tris. Playwright: ön/yan/arka/yakın + poz verilmiş (kemik döndürülmüş) ekran görüntüleri, konsol hatası yok; deformasyon görsel olarak doğru.
- Görev 2b: `npm test` ✔ 25/25 (+9: zorunlu klipler/süreler, track adlarının iskelette ve klonda bulunması, birim kuaterniyon, döngü kapanışı, aynalama, önbellek/determinizm, controller: tek seferlik → taban dönüşü, setBase, Death kilidi + revive, klip paylaşımı). `npm run build` ✔. `tools/smoke.cjs` ✔ SMOKE OK. Playwright: her klipten donmuş kareler (`?anim=&at=`) + canlı demoda 10 sn klip geçişleri gözlendi (Idle/Attack1/Run/Hit/Death), konsol hatası yok.
- Görev 3: `npm test` ✔ 39/39 (+14: periyodik gürültü/Voronoi sarmalama, zemin dokusu boyut/determinizm/renk aralığı/normal birim uzunluğu, CameraRig snap/yumuşak takip kare hızından bağımsız/bus sarsıntısı sönümlenip tam yerine dönme/trauma sınırı/dispose, Arena tek directional + sis + zemin gölge alır + doku ≤512 + gölge kamerası texel hizalı odak takibi + dekor instanced ve savaş alanı dışında + düzen gölge kamerası içinde + ortam sahnesi). `npm run build` ✔. `tools/smoke.cjs` ✔ SMOKE OK (low 15 dc / medium-high 27 dc, ~44k tris). Playwright: high/low/`spin=2.4` + Attack1 kareleri, canlı demoda `camera:shake` 0.9 → 120 ms sonra kamera 0.10 m sapmış, trauma 0.58; konsol hatası yok.
- Görev 3b: `npm test` ✔ 52/52 (+12: iskelet savaşçı üçgen bütçesi/≤3 grup, loadout seed'le değişir + deterministik + loadout yoksa rng tüketmez; kurt 21 kemik/≤2 grup/ağırlık toplamı/pençeler yerde/boy-uzunluk/1.5–5k tris, determinizm + seed farkı, önbellek/klon; dört ayaklı klipleri: zorunlu adlar + Death hold, track adları iskelette, döngü kapanışı, CPU skinning ile Idle pençeler yerde / Death yan yatmış ve zemine gömülmüyor / Attack1 ileri atılma, controller tek seferlik→Idle + Death kilidi; ENEMIES kaydı + demoRoster). İskelet savaşçı 3.5–4.6k tris, kurt ~2.75k tris; üretim 4–9 ms (Node). `npm run build` ✔. `tools/smoke.cjs` ✔ SMOKE OK (low 17 dc / medium-high 31 dc, ~50k tris). Playwright: kurt ön/yan/¾/yakın, iskelet ön/yan, her iki türün Run/Attack1/Hit/Death kareleri, kurt Death önden (zeminin üstünde), canlı demoda 10 sn klip akışı (karşı saldırılar + Death) gözlendi; konsol hatası yok.
- Görev 4: `npm test` ✔ 73/73 (+21 sim: src/sim Three/procgen import etmez; ENEMY_UNITS ↔ ENEMIES id eşleşmesi + windup<aralık; kahraman seviye artışı; aşama bileşik ölçekleme + boss çarpanı + monotonluk; saldırı aralığı; DEF formülü; ±%5 varyans sınırları + min 1; kritik çarpanı; kritik dağılımı seed ile tekrar + 20k örnekte oran ±1.5%; expectedDps ↔ örneklem ortalaması; dalga bileşimi 3–6 / roster / deterministik / boss tek; olay sırası + windup gecikmesi; 10 sn'de saldırı sayısı; 5 dalga = aşama + tam HP; ölümde aşama tekrarı + despawn; boss süre aşımı → farm → challengeBoss → ilerleme; 10 dk'da ≥3 aşama + duvar; seed determinizmi; fastForward ≡ runTicks (durum + olay listesi, 1…36000 tick), parça parça ≡ tek sefer, adım çağrısı <%60). 10 saatlik fastForward ~70–110 ms (Node). `npm run build` ✔. `tools/smoke.cjs` ✔ SMOKE OK (görsel değişiklik yok).
- Gerçek cihaz testi: yapılmadı.
