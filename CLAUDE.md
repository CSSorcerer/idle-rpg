# CLAUDE.md — Kısa Kurallar

Proje: Dark Fantasy 3D Idle RPG (Three.js + TypeScript + Vite, Android hedefli, çevrimdışı tek oyunculu).

## Oturum başlangıcı
1. Sadece `CLAUDE.md`, `PROJECT_STATE.md`, `SESSION_QUEUE.md` oku.
2. Diğer md dosyalarını yalnızca görev gerektiriyorsa, ilgili bölümüyle oku.
3. Önceki konuşmayı isteme, baştan başlama.

## Çalışma kuralları
- Oturum başına **tek görev** (SESSION_QUEUE.md'deki ilk madde). Bitince dur.
- Akış: analiz → dokunulacak dosyalar → kod → `npm run build` + `npm test` → düzelt → md güncelle → kısa rapor.
- Çıktıyı kısa tut. Büyük dosyaları ekrana basma; `sed -n`/`grep` ile parça oku.
- Çalışmayan/test edilmemiş özelliği "tamamlandı" yazma. PROJECT_STATE.md'de durumu dürüstçe işaretle.
- Modeller, animasyonlar, dokular ve efektler Three.js koduyla `src/procgen/` içinde üretilir (TD-16). Dış model dosyası yok.
- Yeni üreteci ekran görüntüsüyle kontrol et; kullanıcı onaylamadan "nihai" deme. (Onaylar proje sonunda toplu yapılacak — onay bekleyip durma, `geçici-kalite` bırak.)

## Mimari kuralları (detay: TECHNICAL_DECISIONS.md)
- `src/sim/` **Three.js import etmez**. Saf TS, deterministik, birim testli. Çevrimdışı hesap da buradaki formülleri kullanır.
- Render katmanı sim'i okur, sim'e yazmaz. İletişim `core/EventBus` üzerinden.
- Oyun içeriği (eşya, düşman, bölge, yetenek) `src/data/` altında veri olarak; kodda sabit sayı gömme.
- **Oyun dili İngilizce.** Oyuncuya görünen her metin İngilizce ve `src/data/` (çoğu `data/ui.ts`) içinde; UI koduna metin gömme. Yorumlar/belgeler Türkçe kalabilir.
- Update döngüsünde `new Vector3()` vb. tahsis yok; modül düzeyinde geçici nesneler kullan.
- Her yeni üreteç ART_ASSETS.md tablosuna eklenir.

## Oturum sonu (zorunlu)
- `PROJECT_STATE.md` güncelle (yapılan, test sonucu, bilinen sorunlar).
- `SESSION_QUEUE.md`: biten görevi sil, sıradakini kısa talimatla yaz.
- Commit + push (`claude/...` dalı).
