# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 2: Prosedürel humanoid karakter (ROADMAP #2)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 2'yi yap. TECHNICAL_DECISIONS.md'den yalnızca TD-08 ve TD-16'ya, ART_ASSETS.md'den ilgili karakter bölümüne, ROADMAP.md'den #2'ye bak. Bitince dur ve rapor ver.

**Kapsam (özet, detay ROADMAP #2):** `src/procgen/` içinde kodla `Bone` hiyerarşisi + birleşik `SkinnedMesh` + zırh parçaları; deterministik (seed), önbellekli. Test sahnesinde göster, ekran görüntüsü al (`tools/smoke.cjs` uyarlanabilir), ART_ASSETS.md tablosuna ekle. Nihai deme; kullanıcı onayı bekle.

**Ön koşul (kullanıcı):** Test yayını seçimi (Pages+ücretli plan / Netlify / Cloudflare / depoyu açık yapmak) — PROJECT_STATE "Kararı bekleyenler".

---

## Sonraki (özet)
- Görev 2b: Kodda animasyon klipleri + AnimationController (ROADMAP #2b).
- Görev 3: Ortam temeli + kamera rig'i (ROADMAP #3).
