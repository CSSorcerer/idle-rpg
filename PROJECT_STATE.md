# PROJECT_STATE.md — Proje Durumu

_Son güncelleme: 2026-12-16 · Oturum 0 (planlama)_

## Mevcut durum
- Kod yok. Sadece mimari, klasör yapısı (boş `.gitkeep`) ve hafıza dosyaları.
- Ana dal: `main`. Çalışma dalları: `claude/...` → PR ile `main`e.

## Tamamlanan
- [x] Teknik mimari (TECHNICAL_DECISIONS.md)
- [x] Klasör yapısı
- [x] Oyun tasarımı taslağı (GAME_DESIGN.md)
- [x] Yol haritası + v0.1 kapsamı (ROADMAP.md)
- [x] Varlık/animasyon temin planı (ART_ASSETS.md)
- [x] Mobil performans riskleri (aşağıda)
- [x] Karar değişikliği: tüm modeller/animasyonlar Three.js koduyla üretilecek (TD-16)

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
- Test yayını için GitHub Pages mı (özel depoda ücretli plan gerekir) Netlify/Cloudflare mı? → Faz 1'de karar.
- `main` dalı oluşturuldu. GitHub varsayılan dalı hâlâ `claude/architecture-plan`; kullanıcı Settings → Branches üzerinden `main` yapmalı.

## Test sonuçları
- Henüz kod yok.
