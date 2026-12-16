# SESSION_QUEUE.md — Sıradaki Görevler

İlk madde = bu oturumun tek görevi. Bitince sil, sıradakini yaz.

---

## ▶ Görev 1: Proje iskeleti + render döngüsü + FPS paneli

**Claude'a talimat (kopyala-yapıştır):**
> CLAUDE.md, PROJECT_STATE.md ve SESSION_QUEUE.md'yi oku. SESSION_QUEUE.md'deki Görev 1'i yap. TECHNICAL_DECISIONS.md'den yalnızca TD-03, TD-10, TD-12, TD-13'e bak. Bitince dur ve rapor ver.

**Kapsam:**
1. `package.json`: vite, typescript (strict), three + @types/three (sürüm sabit), preact, @preact/signals, vitest. Scriptler: `dev`, `build`, `preview`, `test`, `typecheck`.
2. `index.html`: mobil viewport, tam ekran canvas + `#ui` overlay, safe-area padding.
3. `src/core/GameLoop.ts`: sabit adım (100 ms) sim tick + rAF render; birikim üst sınırı 5 sn; sekme gizliyken render durur.
4. `src/core/EventBus.ts`: tipli olay yayıcı.
5. `src/render/Renderer.ts`: WebGLRenderer (WebGL2), resize, sRGB, ACES tone mapping; `src/render/QualitySettings.ts` (low/medium/high, TD-10).
6. Test sahnesi: zemin düzlemi, directional + hemisphere ışık, gölge, sis, dönen geçici küp (placeholder — sadece test için).
7. `src/debug/StatsPanel.ts`: FPS (ortalama + min), frame ms, draw call, üçgen sayısı; köşede küçük panel.
8. `tests/core/GameLoop.test.ts`: sabit adım sayısı ve birikim sınırı testi.
9. Yayın: GitHub Actions ile build → Pages (veya karar verilen alternatif) workflow taslağı; kullanıcıya hangi seçeneğin uygun olduğunu sor.

**Kabul kriterleri:**
- `npm run build`, `npm run typecheck`, `npm test` başarılı.
- Playwright headless ile sayfa açılıyor, konsolda hata yok, ekran görüntüsünde sahne + panel görünüyor.
- Kalite seviyesi değiştirince pixelRatio/gölge değişiyor.

**Dokunulmayacak:** sim/, procgen/, assets/, ui/ ekranları (sonraki görevler).

---

## Sonraki (özet)
- Görev 2: Prosedürel humanoid karakter (kodla iskelet + SkinnedMesh + zırh parçaları) (ROADMAP #2).
- Görev 2b: Kodda animasyon klipleri + AnimationController (ROADMAP #2b).
- Görev 3: Ortam temeli + kamera rig'i (ROADMAP #3).
