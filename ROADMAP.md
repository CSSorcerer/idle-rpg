# ROADMAP.md — Geliştirme Aşamaları

Her satır ≈ 1 oturum. Büyük çıkarsa oturum içinde bölünür, kalan kısım SESSION_QUEUE.md'ye yazılır.
Durum: ⬜ bekliyor · 🟨 devam · ✅ bitti (test edildi)

## Milestone A — Teknik temel
| # | Görev | Durum |
|---|---|---|
| 0 | Mimari, klasör yapısı, hafıza dosyaları | ✅ |
| 1 | Vite+TS+Three iskeleti, GameLoop, renderer, resize, FPS/draw-call paneli, kalite ayarı, test kurulumu, web'de yayın (Pages) | 🟡 kod ✅, Pages ayarı kullanıcıda |
| 2 | Prosedürel humanoid: kodla iskelet + birleşik SkinnedMesh + temel zırh parçaları, önbellek | ✅ |
| 2b | Kodda animasyon klipleri (Idle/Run/Attack/Hit/Death) + AnimationController (crossfade) | ✅ |
| 3 | Ortam temeli: arena zemin, ışık, gölge, sis, kamera rig'i (hafif takip + sarsıntı) | 🟡 kod ✅, görünüm onayı bekliyor |

## Milestone B — Oynanabilir çekirdek (v0.1 "First Playable")
| # | Görev | Durum |
|---|---|---|
| 3b | Prosedürel düşman üreteçleri (iskelet, kurt/canavar iskeleti) + seed varyasyonu | 🟡 kod ✅, onay bekliyor |
| 4 | Sim: stat, hasar formülü, kritik, otomatik saldırı, dalga/aşama (birim testli, render yok) | ✅ |
| 5 | Savaş sunumu: düşman spawn/havuz, hedefleme, animasyon senkronu, hasar sayıları, ölüm | 🟡 kod ✅, onay bekliyor |
| 6 | Ganimet + envanter + 5 ekipman yuvası + 6 nadirlik + CP hesabı (sim + test) | ✅ (sim + test; UI Görev 7) |
| 7 | UI kabuğu: HUD (HP, altın, aşama, CP), alt menü, envanter/ekipman ekranı | 🟡 kod ✅, onay bekliyor |
| 8 | Kayıt (IndexedDB, migration) + çevrimdışı ödül + dönüş ekranı | 🟡 kod ✅ (kayıt + çevrimdışı sim/test ✅), dönüş ekranı onay bekliyor |
| 9 | Seviye/XP + ekipman geliştirme + altın harcama | 🟡 kod ✅ (sim + kayıt v2 + çevrimdışı XP test ✅), UI onay bekliyor |
| 10 | Yetenekler: 3 aktif otomatik yetenek + VFX + basit yetenek ağacı | 🟡 kod ✅ (sim + kayıt v3 + çevrimdışı test ✅), VFX/UI onay bekliyor |
| 11 | Bölge sistemi: Kül Köyü + Karanlık Orman, aşama boss'u, bölge geçişi | 🟡 kod ✅ (sim + çevrimdışı + render/UI test ✅), orman arenası/geçiş kartı onay bekliyor |
| — | **v0.1 kontrol noktası:** telefonda 30+ dk oynanabilirlik, FPS ölçümü, kullanıcı onayı | ⬜ (sıradaki; kullanıcının telefonda test etmesi gerekir — onaylar ertelendi) |

## Milestone C — İçerik ve kalite (v0.2 Alpha)
| # | Görev | Durum |
|---|---|---|
| 12 | Zindan bölgesi + prosedürel ortam parçaları | 🟡 kod ✅ (sim + render test ✅), zindan arenası onay bekliyor |
| 13 | Boss arenası + prosedürel büyük boss (özel iskelet) + çok fazlı savaş | 🟡 kod ✅ (sim fazlar + render/UI test + smoke ✅), Kül Tacı / Boss Arenası onay bekliyor |
| 14 | Nadirlik VFX (aura, ışık sütunu, Mythic shader) | 🟡 kod ✅ (test + smoke ✅), görünüm onay bekliyor |
| 15 | Görsel geçiş: post-fx (high), ışık/ortam düzenlemesi, kamera sinematikleri | 🟡 kod ✅ (test + smoke ✅), görünüm onay bekliyor |
| 16 | Ses: ~~Howler~~ Web Audio (TD-17), prosedürel müzik + sfx | 🟡 kod ✅ (test + smoke ✅), işitsel onay bekliyor |
| 17 | Ekonomi: elmas, günlük giriş, günlük görevler | 🟡 kod ✅ (test + smoke ✅), Görevler paneli / ödül sesi onay bekliyor |

## Milestone D — Yayına hazırlık (v1.0)
| # | Görev | Durum |
|---|---|---|
| 18 | Mağaza (mock): üyelik, başlangıç paketi, reklam ödülü arayüzü | 🟡 kod ✅ (test + smoke ✅), Mağaza UI onay bekliyor |
| 19 | Capacitor Android paketi + cihaz performans testi | 🟡 kod ✅ (test + smoke ✅), APK CI'de derleniyor ✅, cihaz testi kullanıcıda bekliyor |
| 20 | Gerçek IAP/reklam eklentileri | 🟡 kod ✅ (test + smoke ✅), yer tutucu kimlikler / cihaz testi kullanıcıda bekliyor |
| 21 | Denge geçişi (ilk 3 gün oyun süresi simülasyonu) | 🟡 kod ✅ (denge sim aracı `npm run balance` + hedef testleri + smoke ✅), oyun hissi telefonda kullanıcı testinde doğrulanacak |
| 22 | Cila, onboarding/tutorial, hata düzeltme | 🟡 kod ✅ (onboarding + geri çekilme/otomatik ilerleme + kayıt yedeği + test/smoke ✅), ipucu kartı/efekt görünümü onay bekliyor |

## v0.1 kapsamı (ilk oynanabilir sürüm)
**Var:** 1 kahraman (savaşçı), 2 bölge × 10 aşama, 2 boss, ~6 düşman türü, 5 ekipman yuvası, 6 nadirlik, ekipman geliştirme, seviye, 3 yetenek, çevrimdışı ödül, kayıt, low/high kalite, FPS paneli.
**Yok:** zindan, arena, elmas ekonomisi, mağaza, ses (opsiyonel), post-fx, Android paketi.
Kabul kriteri: orta segment Android'de tarayıcıda ≥30 FPS (low), kayıt/yükleme sorunsuz, 30 dk kesintisiz ilerleme.
