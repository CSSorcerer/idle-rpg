# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 2b: Kodda animasyon klipleri + AnimationController (ROADMAP #2b)

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 2b'yi yap. TECHNICAL_DECISIONS.md'den yalnızca TD-08 ve TD-16'ya, ART_ASSETS.md'den §4'e bak. Bitince dur ve rapor ver.

**Kapsam:** `src/procgen/anim/` içinde humanoid klipleri (`Idle`, `Run`, `Attack1`, `Hit`, `Death`) `QuaternionKeyframeTrack` ile, anahtar pozlar veri olarak; kemik adları `procgen/humanoid/skeleton.ts` BONE_NAMES. `src/entities/AnimationController.ts`: AnimationMixer sarmalayıcı, crossfade, tek seferlik klip bitince geri dönüş. Klipler tüm humanoidlerde paylaşılır. Test sahnesinde karakterler farklı klip oynatsın; ekran görüntüsü/GIF yerine birkaç kare. Birim test: klip süreleri, track adlarının iskelette var olması.

**Ön koşul (kullanıcı):** Görev 2 karakter görünümü onayı (PROJECT_STATE). Pages ayarları (depo açık + Pages kaynağı Actions + varsayılan dal `main`) kullanıcıda bekliyor.

---

## Sonraki (özet)
- Görev 3: Ortam temeli + kamera rig'i (ROADMAP #3).
