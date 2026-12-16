# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 3: Ortam temeli + kamera rig'i (ROADMAP #3)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 3'ü yap. TECHNICAL_DECISIONS.md'den yalnızca TD-10 ve TD-16'ya, ART_ASSETS.md'den §5'e bak. Bitince dur ve rapor ver.

**Kapsam:** `render/TestScene.ts`'i kaldırıp `src/world/` altında arena sahnesi: prosedürel zemin dokusu (≤512²), tek directional ışık + hemisfer, sıkı gölge kamerası, sis, PMREM ortam haritası (metal malzemeyi yeniden ayarla, bkz. bilinen sorunlar). `render/CameraRig`: hafif takip + sarsıntı (EventBus ile tetiklenir). Kahraman + düşmanlar AnimationController ile arenada dursun. Ekran görüntüsüyle kontrol.

**Not:** Görev 2b animasyonlarının görsel onayı ve Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 3b / 4: ROADMAP sırasına göre.
