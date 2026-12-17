# ART_ASSETS.md — Prosedürel 3D Varlık ve Animasyon Planı

## 1. Karar (TD-16)
Bütün modeller, animasyonlar, dokular ve efektler **Three.js koduyla** üretilir. Dış model dosyası (GLB, Mixamo, AI) kullanılmaz.
Kazanç: lisans sorunu yok, indirme boyutu çok küçük, sınırsız varyasyon (renk, zırh, boyut), tamamen kod kontrolünde.
Risk: kalite tavanı el yapımı modellerden düşüktür. Bunu stilize-karanlık sanat yönü, iyi ışık, malzeme ve efektlerle kapatırız.
Ayrıca `CharacterView` arayüzü kaynaktan bağımsız tutulur; ileride gerekirse bir GLB yine takılabilir.

## 2. Sanat yönü
- Stilize ama ağır: abartılı omuzluklar, büyük silahlar, keskin siluet. Gerçekçilik değil, okunabilirlik.
- Palet: kül grisi, kan kırmızısı, soğuk mavi sis, altın ve rün parıltısı.
- Malzeme: `MeshStandardMaterial`; metal/pürüzlülük değerleriyle zırh hissi, emissive rünler.
- Karakterler kameradan ~8–12 m uzakta görünür: detay siluette olmalı, küçük yüzey detayında değil.

## 3. Karakter üretimi (`src/procgen/`)
1. **İskelet:** Kodla `Bone` hiyerarşisi oluşturulur (standart humanoid: hips, spine, chest, neck, head, shoulder/arm/forearm/hand L-R, thigh/shin/foot L-R). Canavarlar için ayrı iskelet şablonları (dört ayaklı, uçan, dev).
2. **Gövde:** Her kemiğe parça geometri (Capsule, Lathe, Extrude, kırpılmış Sphere). Parçalar `mergeGeometries` ile **tek `SkinnedMesh`**'te birleşir; her vertex kendi kemiğine %100 ağırlıkla bağlanır (eklemlerde yumuşak geçiş için 2 kemik karışımı). Hedef: karakter başına 1–3 draw call.
3. **Zırh/ekipman:** Modüler parçalar (kask, omuzluk, göğüslük, eldiven, bot, silah) üreteç fonksiyonlarıyla yapılır; nadirlik ve seviyeye göre şekil, renk ve süs değişir. Giyilen ekipman modelde görünür.
4. **Varyasyon:** Seed'li RNG ile oran, renk ve parça seçimi → aynı tür düşmanlar hafif farklı görünür.
5. **Önbellek:** Aynı tanım için geometri ve malzeme bir kez üretilir, kopyalar paylaşır (`SkeletonUtils.clone`).

## 4. Animasyon
- Klipler kodda `AnimationClip` + `QuaternionKeyframeTrack`/`VectorKeyframeTrack` olarak tanımlanır (anahtar pozlar veri olarak). Oynatma **AnimationMixer** ile, crossfade dahil.
- Zorunlu klipler: `Idle`, `Walk`, `Run`, `Attack1`, `Attack2`, `Skill1..3`, `Hit`, `Death`; boss için `Roar`, `PhaseChange`.
- Canlılık katmanı: nefes alma, ağırlık kayması, vuruşta geri tepme gibi küçük prosedürel eklemeler mixer'ın üstüne uygulanır.
- Pozlar insan iskeleti için bir kez yazılır; tüm humanoid karakterler aynı klipleri paylaşır.

## 5. Ortam
- Zemin, kaya, ağaç, mezar taşı, sütun, meşale gibi parçalar üreteçle yapılır ve `InstancedMesh` ile çoğaltılır.
- Dokular: canvas veya shader ile prosedürel gürültü (taş, toprak, kabuk, metal). Boyut ≤ 512², bölge yüklenirken bir kez üretilir.
- Atmosfer: sis, ışık hüzmeleri, ateşböcekleri, kül parçacıkları, gökyüzü shader'ı.

## 6. Efektler
Parçacıklar (instanced quad + shader), büyü halkaları, kılıç izi (trail), nadirlik auraları, ışık sütunu, Mythic için dissolve/rün shader'ı.

## 7. Kalite kontrol
- Her yeni üretilen model için Playwright ekran görüntüsü alınır; kullanıcı onayıyla `geçici-kalite` → `nihai` olur.
- Bütçeler: TECHNICAL_DECISIONS §4.

## 8. Varlık kaydı
| Üreteç | Ne üretir | Durum |
|---|---|---|
| `procgen/humanoid/HumanoidGenerator` | Humanoid: 19 kemikli iskelet + tek SkinnedMesh (body/metal/rune grupları, ≤3 draw call), seed varyasyonu, önbellek + `SkeletonUtils.clone` | `test` |
| `procgen/humanoid/parts` → kahraman (`hero_knight`) | Büyük kask (parlayan vizör), dikenli katmanlı omuzluk, göğüslük + rün taşı, kemer, uyluk plakaları, eldiven, çizme, büyük kılıç (rün oluğu). ~7.5k tris | `nihai` (kullanıcı onayı 2026-12-16) |
| `procgen/humanoid/parts` → düşman (`grave_soldier`) | Kafatası başlı (parlayan gözler), kukuleta + yaka, küçük omuzluk, eldiven, balta. variance 0.06. ~4.1k tris | `nihai` (kullanıcı onayı 2026-12-16) |
| `procgen/anim/clipBuilder` + `humanoidPoses` | Paylaşılan humanoid klipleri: `Idle` 2.4 sn, `Run` 0.72 sn (yarım döngü + aynalama), `Attack1` 0.9 sn, `Hit` 0.5 sn, `Death` 1.7 sn (son karede kalır). Kemik dönüşleri `QuaternionKeyframeTrack`, `rig` düğümü konum/dönüş (oranlardan bağımsız zıplama/yere düşme) | `nihai` (kullanıcı onayı 2026-12-16) |

| `procgen/skinned` | İskelet türünden bağımsız parça → skin ağırlığı + vertex color → malzeme yuvası başına birleştirme → tek SkinnedMesh + `rig` düğümü (humanoid + dört ayaklı paylaşır) | `test` |
| `procgen/humanoid/parts` → düşman (`skeleton_warrior`, `body: 'bone'`) | İskelet savaşçı: leğen halkası, S eğrili omurlar, önü açık kaburga kafesi, köprücük, ince çift önkol/kaval kemikleri + eklem topuzları, parmaklı el, kafatası (yeşil parlayan göz), yırtık peştamal. Seed `loadout`: paslı kısa kılıç/balta, boynuzlu kask yok/var, kalkan %50, omuzluk %50, peştamal rengi. variance 0.07. ~3.5–4.6k tris | `geçici-kalite` (onay bekliyor) |
| `procgen/humanoid/parts` → silah `sword`, `shield` | Paslı kısa kılıç (rün çizgisi) · sol önkolda yuvarlak tahta kalkan (metal kenar + göbek, çatlak) | `geçici-kalite` (onay bekliyor) |
| `procgen/quadruped/QuadrupedGenerator` + `parts` → `dire_wolf` | Dört ayaklı iskelet (21 kemik: gövde 3, boyun/baş/çene, kuyruk 3, bacak 4×3) + tek SkinnedMesh (body + rune, 2 draw call). Mezarlık kurdu: derin göğüs, koyu sırt şeridi + yele tutamları, sırtta 3–6 kemik diken (seed), uzun burun + köpek dişleri, açılan çene (ağız içi + dişler), parlayan amber gözler, geriye yatık kulaklar, 3 parçalı kuyruk, pençeler. Seed: oran ±%6, 3 kürk rengi. ~2.75k tris, <10 ms | `geçici-kalite` (onay bekliyor) |
| `procgen/anim/quadrupedPoses` | Paylaşılan dört ayaklı klipleri (adlar humanoid ile aynı): `Idle` 2 sn (nefes, hırlama, kuyruk), `Run` 0.56 sn (dörtnala, havada evre), `Attack1` 0.9 sn (çömel → atılıp ısırma ~0.5 sn), `Hit` 0.5 sn, `Death` 1.6 sn (sağ yanına devrilir, son karede kalır) | `geçici-kalite` (onay bekliyor) |

Durum değerleri: `test` · `geçici-kalite` · `nihai`.
| `procgen/textures/noise` | Periyodik (dikişsiz) değer gürültüsü, fBm, Voronoi — saf TS, seed'li | `test` |
| `procgen/textures/groundTexture` | Taş döşeme zemin: Voronoi taşlar + derz + yosun; renk (sRGB) + normal haritası, ≤512², dikişsiz, önbellekli `DataTexture` | `geçici-kalite` (onay bekliyor) |
| `procgen/env/props` | Gürültüyle ezilmiş kaya + kırık sekizgen sütun; halka üzerinde deterministik dağıtım, tür başına tek `InstancedMesh` | `geçici-kalite` (onay bekliyor) |
| `procgen/textures/glyphAtlas` + `vfx/DamageNumbers` | Hasar sayıları: çizgi tanımlı karakterler (0–9 . K M B T) → uzaklık alanıyla dolgu + dış hat kanalları, 128×192 tek `DataTexture` atlası; tek `InstancedBufferGeometry` (karakter başına quad, billboard shader, tek draw call, DOM yok), havuz 24 sayı. Normal beyaz, kritik büyük sarı, kahramana gelen kırmızı; pop + yükselme + solma | `geçici-kalite` (onay bekliyor) |
| `world/CombatView` (sunum efektleri) | Düşman yerden yükselme (0.45 sn), ölüm sonrası / despawn solup zemine batma (görünüme özel klon malzeme, 0.5 sn), boss ölçeği ×1.35, kahraman hedefe dönme | `geçici-kalite` (onay bekliyor) |
| `procgen/env/envMap` | PMREM ortam haritası: gradyan gökyüzü küresi + 3 parlak panel → `scene.environment` (metal yansıması) | `geçici-kalite` (onay bekliyor) |
| `ui/App` + `ui/icons` + `ui/ui.css` (UI kabuğu) | DOM/Preact: HUD (altın, aşama/boss süresi, CP, HP barı), alt menü ikonları, 5 yuva + çanta ızgarası (nadirlik renkli kenar), eşya detay kartı, düşme bildirimi; yuva ikonları inline SVG (silah/kask/göğüs/eldiven/çizme), koyu fantezi paleti | `geçici-kalite` (onay bekliyor) |
| `ui/App` `OfflineModal` (dönüş ekranı, Görev 8) | DOM/Preact modal: "Geri döndün" başlığı, yokluk süresi, savaşılan aşama, altın / eşya (kuşanılan · satılan) / en iyi nadirlik satırları, "Topla" düğmesi; altın kenarlı koyu kart, karartılmış arka plan, yumuşak belirme | `geçici-kalite` (onay bekliyor) |
| `ui/App` HUD XP barı + `UpgradeRow` (Görev 9) | DOM/Preact: HP barının altında `Sv N` etiketi + 5 px mavi degrade XP barı; eşya hücresinde sol üst `+N` rozeti; eşya detayında geliştirme satırı (+p → +p+1, sonraki ana stat, altın/taş maliyetli "Geliştir" düğmesi, yetersizde pasif + kırmızı maliyet, azamide altın yazı); dönüş ekranında ✦ XP satırı | `geçici-kalite` (onay bekliyor) |
