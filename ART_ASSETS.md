# ART_ASSETS.md — 3D Varlık ve Animasyon Planı

## 1. Gerçekçi durum
"Gerçekçi fantastik zırh" kalitesi ücretsiz CC0 paketlerle tam karşılanmaz (çoğu stilize/low-poly). Strateji üç katmanlı:
1. **Faz 2–11 (geliştirme):** CC0 rig'li, animasyonlu paketler → oyun mantığı ve pipeline'ı gerçek iskeletli modellerle kurulur. Bunlar **placeholder** sayılır.
2. **Görsel geçiş (Faz 12–15):** kahraman ve boss'lar için AI üretim + Mixamo rig + Blender düzenleme veya lisansı uygun ücretli paketler.
3. Tüm modeller aynı **humanoid iskelet adlandırmasına** (Mixamo uyumlu) bağlanır → animasyonlar modeller arasında paylaşılır, model değişince kod değişmez.

## 2. Kaynaklar
| Kaynak | Ne için | Lisans notu |
|---|---|---|
| KayKit (Kay Lousberg) – Adventurers, Skeletons | erken kahraman/iskelet düşmanlar, animasyonlu | CC0 |
| Quaternius – Ultimate Monsters, Modular Characters, Animated Characters | düşmanlar, animasyon seti | CC0 |
| Kenney / Quaternius doğa & zindan kitleri | ortam dekoru | CC0 |
| Poly Haven | PBR dokular, HDRI | CC0 |
| Mixamo | rig + animasyon (idle, run, attack, hit, death) | Oyun içinde kullanım serbest; ham dosyalar yeniden dağıtılamaz |
| Meshy / Tripo / Rodin (AI) | boss ve kahraman zırh konsepti → mesh | Hizmetin ticari lisans şartları üretim anında kontrol edilecek |
| Sketchfab (CC-BY / satın alınan) | özel parçalar | Her biri için atıf/lisans burada kaydedilir |

> Kural: lisansı belirsiz varlık depoya girmez.

## 3. Pipeline
1. Kaynak → `art-src/` (git dışı veya LFS; ham dosyalar).
2. Blender: ölçek (1 birim = 1 m), +Y yukarı, origin ayak altı; decimate (bütçe: TECHNICAL_DECISIONS §4); doku atlası, max 1024².
3. Mixamo: rig yoksa otomatik rig; animasyonları "in place" indir; Blender'da tek GLB'ye NLA clip olarak birleştir veya ayrı animasyon GLB'si.
4. `tools/optimize.sh` (gltf-transform): `dedup → prune → resample → meshopt → ktx2 (etc1s renk / uastc normal)`.
5. Çıktı → `public/assets/models/<kategori>/<ad>.glb`, bu tabloya kayıt.

## 4. Zorunlu animasyon clip adları
`Idle`, `Walk`, `Run`, `Attack1`, `Attack2`, `Skill1..3`, `Hit`, `Death`, (boss: `Roar`, `PhaseChange`).
Eksik clip olursa AnimationController en yakına düşer (ör. Attack2 → Attack1) ve konsola uyarı yazar.

## 5. Kod ile üretilecekler
- Parçacık/büyü efektleri (shader + instanced quad), nadirlik auraları, ışık sütunları, yer dekalleri, sis, ateşböcekleri.
- Basit ortam parçaları (zemin, kaya kümeleri) instanced; karakterler kodla üretilmez.

## 6. Varlık kaydı
| Dosya | Kaynak | Lisans | Durum |
|---|---|---|---|
| _(henüz yok)_ | | | |

Durum değerleri: `placeholder` · `geçici-kalite` · `nihai`.
