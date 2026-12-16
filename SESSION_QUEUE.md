# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 3b: Prosedürel düşman üreteçleri (ROADMAP #3b)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 3b'yi yap. TECHNICAL_DECISIONS.md'den yalnızca TD-16'ya, ART_ASSETS.md'den §3, §4 ve §8'e bak. Bitince dur ve rapor ver.

**Kapsam:** Mevcut humanoid üreteci üzerine düşman çeşitleri: iskelet savaşçı (kemik gövde, ince uzuvlar) ve dört ayaklı kurt/canavar (yeni iskelet + Idle/Run/Attack/Hit/Death klipleri). Seed varyasyonu (oran/renk/ekipman). Tanımlar `src/data/` altında. Arenada (`world/arenaDemo.ts`) yeni düşmanları göster, ekran görüntüsüyle kontrol, ART_ASSETS §8'e ekle.

**Önce:** Görev 3 arena/kamera görünümü kullanıcı onayı bekliyor (PR'daki ekran görüntüleri). Onay gelirse ART_ASSETS'te `geçici-kalite` → `nihai`, ROADMAP #3 ✅.

**Not:** Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 4: Sim (stat, hasar, kritik, otomatik saldırı, dalga) — ROADMAP sırasına göre.
