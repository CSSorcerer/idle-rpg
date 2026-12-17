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
| `procgen/anim/humanoidPoses` → `Skill1..3` (Görev 10) | Kahraman yetenek klipleri (humanoid paylaşımlı): `Skill1` Yarma 1.0 sn (sağ arkaya kurulma → gövde dönüşlü yatay geniş savuruş, impact 0.4), `Skill2` Gölge Darbesi 0.95 sn (çömelip atılma, 4 hızlı dürtme 0.3/0.4/0.5/0.6 sn, gövde sağ-sol), `Skill3` Kan Emme 1.15 sn (sol el öne uzanır, kılıç başın üstünden yere iner, impact 0.5); vuruş karesi sim windup'ına `playSynced` ile hizalı | `geçici-kalite` (onay bekliyor) |
| `vfx/particlePool` + `vfx/SkillVfx` (Görev 10) | Yetenek efektleri: tek `Points` (512 parçacık havuzu, tek draw call, toplamsal yumuşak nokta shader'ı, ekran yüksekliğine göre boyut). Yarma: kahramanın önünde 150° turuncu yay (96 parçacık, vuruş anında sırayla belirip dışa savrulur); Gölge: kahramandan hedefe mor duman izi + her vuruşta mor kıvılcım; Kan: kahramanın etrafında içe çekilen kan halkası, vuruşta kırmızı sıçrama + hedeften kahramana akan damlalar; yarma vuruşunda turuncu kıvılcım | `geçici-kalite` (onay bekliyor) |
| `vfx/DamageNumbers` → yetenek sayıları (Görev 10) | Yetenek vuruşu sayıları yeteneğin renginde (yarma turuncu, gölge mor, kan kırmızı), ×1.12 boyut, kritikte büyük | `geçici-kalite` (onay bekliyor) |
| `ui/App` `SkillsScreen` + `SkillBar` + `ui/icons` `SkillIcon` (Görev 10) | DOM/Preact: Yetenek sekmesi — 3 sütun dal (Kılıç/Gölge/Kan, dal renginde başlık), aktif düğüm (renkli halkalı ikon küresi, ad, değerli açıklama, bekleme, Öğren/Öğrenildi/Sv N düğmesi), 2 pasif düğüm (elmas pip, stat/puan, r/5 + toplam, + düğmesi), Puan + Sıfırla; alt menüde puan rozeti; HUD'da 30 px yuvarlak bekleme ikonları (conic-gradient maske, hazırken parlama); 3 inline SVG yetenek ikonu (yay kılıç, hançer + hız çizgileri, kan damlası) | `geçici-kalite` (onay bekliyor) |
| `procgen/env/trees` → `treeGeometry` + `rootGeometry` (Görev 11) | Karanlık Orman dekoru: kıvrık konik gövde (kökte genişleme, kabuk pürüzü, 2–3 yukarı kıvrılan dal; ~6 m) ve yerden çıkıp giren basık kök kavisi (ucu incelen yarım torus). Düz gölgeli; `props.ts` ile tür başına tek `InstancedMesh` (18 ağaç / 18 kök / 10 kaya) | `geçici-kalite` (onay bekliyor) |
| `data/arenas` `ARENA_DARK_FOREST` + `world/Arena.load` (Görev 11) | Karanlık Orman ortamı: mavimsi-mor sis (9–30 m), soğuk ay ışığı (−30° azimut), yosunlu toprak zemin paleti (aynı `groundTexture` üreteci, 512², farklı palet/derz), mor/yeşil vurgulu PMREM; bölge geçişinde eski zemin/dekor/doku GPU kopyası/PMREM dispose edilip yenisi kurulur | `geçici-kalite` (onay bekliyor) |
| `world/ZoneTransition` + `#fade` + `ui/App` `ZoneCardView` (Görev 11) | Bölge geçişi: siyaha kararma 350 ms → (ortam değişimi siyah ekranda) → 120 ms bekleme → 500 ms açılma; ortada bölge başlık kartı (altın çizgiler arasında büyük ad, aşama aralığı, "Boss: …" satırı, 2.6 sn belir-kaybol). HUD'da aşama başlığının üstünde küçük büyük harfli bölge adı | `geçici-kalite` (onay bekliyor) |
| `world/CombatView` boss varyantı (Görev 11) | Bölge boss'u = mevcut tür × ölçek × malzeme renk çarpanı (`ZoneDef.boss.view`): Çürük Muhafız (mezar askeri ×1.35, soluk kemik tonu), Dal Cadısı (iskelet savaşçı ×1.45, yeşil). Gerçek boss modelleri Görev 13 | `geçici-kalite` (onay bekliyor) |
| `procgen/env/dungeon` → `wallGeometry` + `archGeometry` + `chainGeometry` + `candleGeometry` + `flameGeometry` (Görev 12) | Unutulmuş Zindan dekoru: taş duvar parçası (3×5.2×0.8 m, aşınmış üst kenar, iç yüz pürüzü, metre tabanlı UV + `groundTexture` taş örgüsü 256²), duvara yaslanan kemer (kare ayak + kaide/başlık + kare kesitli yarım halka + kilit taşı), asılı zincir (18 dik sıralı oval halka + uç ağırlık, metalik), 3–4 mumlu küme (damlamalı gövde + erimiş taban) + damla biçimli alev (ayrı InstancedMesh, emissive turuncu, sisten etkilenmez, nokta ışığı yok). Tür başına tek InstancedMesh | `geçici-kalite` (onay bekliyor) |
| `data/arenas` `ARENA_DUNGEON` (Görev 12) | Zindan ortamı: sıcak turuncu-kahve sis (7–25 m), sıcak meşale tonlu tek directional, koyu kaldırım taşı zemin (512²), turuncu yan panelli PMREM; arkada kapı açıklıklı duvar (z −8.6) + kapının ardında sisle kaybolan dar koridor + yanlarda geniş ekranlar için duvar sırası; arka duvarda kör kemerler + kapı kemeri, duvar önünde zincirler ve mum kümeleri, az moloz. Ekran görüntüsü 412×915 ile kontrol edildi | `geçici-kalite` (onay bekliyor) |
| `world/CombatView` boss varyantı → Kemik Lordu (Görev 12) | İskelet savaşçı ×1.6 ölçek, soluk kemik-altın renk çarpanı (gerçek model Görev 13) | `geçici-kalite` (onay bekliyor) |
| `procgen/boss/BossGenerator` + `boss/parts` → `ash_crown` (Görev 13) | Kül Tacı: humanoid 19 kemikli iskelet iri oranlarla (~2.3 m, sahnede ×1.3 ≈ 3 m) + tek SkinnedMesh (body/metal/rune, 3 draw call). Kömürleşmiş gövde + kafatası yüz (parlayan göz), başı saran sivri demir taç (9 diken, önde uzun) + alında kor taş, dikenli dev omuzluklar (×1.9), göğüslük önünde demir çerçeveli kor çekirdek + yayılan çatlaklar, kollarda zikzak kor çatlaklar, omuzlardan sarkan alt kenarı yırtık kül pelerin + yaka rulosu, sağ elde dişli sırtlı dev satır (kor ağız + rün oyukları). ~7k tris, Node’da ~55 ms (ilk üretim, önbellekli) | `geçici-kalite` (onay bekliyor) |
| `procgen/anim/bossPoses` (Görev 13) | Boss klipleri: `Idle` 3 sn (kambur, ağır nefes), `Attack1` 1.2 sn (tek elle tepeden çapraz satır, impact 0.6), `Attack2` 1.5 sn (iki elle başın üstünden yere çakma — sim ağır vuruşu, impact 0.95), `Hit` 0.55 sn, `PhaseChange` 1.4 sn (çömel → kollar açık, baş geride kükreme), `Death` 1.8 sn (geri sendeleme → dizüstü çökme → öne yığılma, son karede kalır); `Run` humanoid ile paylaşılır | `geçici-kalite` (onay bekliyor) |
| `procgen/env/ritual` → `monolithGeometry` + `monolithRuneGeometry` + `ritualCircleGeometry` + `moonGeometry` (Görev 13) | Boss Arenası dekoru: yukarı incelen kırık tepeli dikili taş + ön yüzde 4 kor rün (ayrı emissive InstancedMesh, sis yok), zeminde ritüel çember (2 halka + 18 rün çentiği + 5 köşeli yıldız, emissive çıkartma, polygonOffset), ufukta kırmızı ay diski (vertex color gürültü "kraterler", kenarda koyulaşma) + toplamsal hale (RGBA vertex color, sis yok) | `geçici-kalite` (onay bekliyor) |
| `data/arenas` `ARENA_BOSS` (Görev 13) | Boss Arenası ortamı: kırmızı-mor sis (9–30 m), sıcak kırmızımsı ön-yan directional, koyu bazalt zemin (kırmızı derz, 512²), arkada 200° yay üzerinde 9 dikili taş, dipte kırmızı alevli mumlar, ufukta dev kırmızı ay; kamera FOV 50 + bakış 1.5 m (dev boss + ay kadrajda). Ekran görüntüsü 412×915 ile kontrol edildi | `geçici-kalite` (onay bekliyor) |
| `world/CombatView` + `ui/App` `BossBar` boss sunumu (Görev 13) | Boss yuvasından 0.55 m geride; ağır vuruş → `Attack2` + güçlü sarsıntı; `boss:phase` → `PhaseChange` (bölge boss varyantlarında Hit) + rün parlaklığı ×(1 + 0.7·faz) + kor patlaması/toplanma + sarsıntı; boss cesedi 2 sn kalır. HUD: boss süresinin altında ince kor degrade HP barı + faz eşiği çizgileri + "Faz n/m" | `geçici-kalite` (onay bekliyor) |
| `vfx/rarityFx` + `vfx/RarityVfx` (Görev 14) | Nadirlik efektleri: ganimet ışık sütunu (tek `InstancedMesh`: açık silindir + zemin parıltı diski, toplamsal shader — yüze bakan parlak çekirdek, yukarı sönme, dönen çizgiler; rare 2.2 m ince, epic 3.6 m + kıvılcım, legendary 6.5 m, mythic 9 m + yoğun kıvılcım + kamera sarsıntısı; 0.3 sn yükselip ömrünün %60'ından sonra söner, havuz 8), kahraman aurası legendary+ (ayak altında dönen rün halkası: 2 halka + 18 çentik + ters dönen yay, nabız; yükselen zerreler), Mythic rün shader'ı (kahramanın rün malzemesi klon + `onBeforeCompile`: kırmızı ↔ altın gövde boyunca akan emissive + parıltı). Parçacıklar kalite bütçeli (%40/%70/%100). Ekran görüntüsü 412×915 ile kontrol edildi | `geçici-kalite` (onay bekliyor) |

