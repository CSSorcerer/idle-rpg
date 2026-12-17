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

Durum değerleri: `test` · `geçici-kalite` · `nihai`.
| `procgen/textures/noise` | Periyodik (dikişsiz) değer gürültüsü, fBm, Voronoi — saf TS, seed'li | `test` |
| `procgen/textures/groundTexture` | Taş döşeme zemin: Voronoi taşlar + derz + yosun; renk (sRGB) + normal haritası, ≤512², dikişsiz, önbellekli `DataTexture` | `geçici-kalite` (onay bekliyor) |
| `procgen/env/props` | Gürültüyle ezilmiş kaya + kırık sekizgen sütun; halka üzerinde deterministik dağıtım, tür başına tek `InstancedMesh` | `geçici-kalite` (onay bekliyor) |
| `procgen/env/envMap` | PMREM ortam haritası: gradyan gökyüzü küresi + 3 parlak panel → `scene.environment` (metal yansıması) | `geçici-kalite` (onay bekliyor) |
