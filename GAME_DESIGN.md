# GAME_DESIGN.md — Oyun Tasarımı

Çalışma adı: **Ashen Crown** (değiştirilebilir). Karanlık fantastik, tek kahraman merkezli 3D idle RPG.
İlham alınan oyunlardan yalnızca genel mekanik türleri alınır; varlık, isim, kod ve özgün tasarım kopyalanmaz.

## 1. Çekirdek döngü
Kahraman bir aşamada otomatik savaşır → altın/XP/ekipman düşer → oyuncu ekipman giyer, geliştirir, yetenek açar → CP artar → aşama ilerler → her 10. aşama boss → yeni bölge. Oyun kapalıyken kaynak birikir; dönüşte ödül ekranı.

## 2. Karakter
- Statlar: HP, ATK, DEF, Crit Rate, Crit Dmg, Attack Speed (+ ileride Lifesteal, Dodge).
- **CP (Savaş Gücü)** = ağırlıklı stat toplamı: `ATK×1 + DEF×1.5 + HP×0.2 + (CritRate×CritDmg)×k` (değerler denge fazında ayarlanır).
- Seviye: XP eğrisi `xp(n) = 100 × n^1.6`. Seviye başına sabit stat artışı.
- Yetenek ağacı: 3 dal (Kılıç / Gölge / Kan). Seviyeyle puan. İlk sürümde 3 aktif + ~6 pasif.

## 3. Ekipman
Yuvalar: Silah, Kask, Göğüs, Eldiven, Bot, Kolye, Yüzük (ilk sürüm: ilk 5).

| Nadirlik | Renk | Ana stat çarpanı | Ek stat sayısı | Görsel |
|---|---|---|---|---|
| Common | gri | 1.0 | 0 | yok |
| Uncommon | yeşil | 1.3 | 1 | ince kenar parıltısı |
| Rare | mavi | 1.7 | 2 | parıltı + yerde ışık sütunu |
| Epic | mor | 2.3 | 3 | parçacık + ışık sütunu |
| Legendary | turuncu | 3.2 | 4 | animasyonlu aura + ses |
| Mythic | kırmızı/altın | 4.5 | 5 | özel shader (dissolve/rune) + kamera vurgusu |

- Geliştirme (+0…+20): altın; +10 sonrası başarısızlık şansı yok ama maliyet üstel.
- Fazla ekipman → "Erit" → altın + geliştirme taşı.

## 4. Savaş
- Otomatik saldırı (attack speed'e göre), otomatik yetenek (cooldown dolunca, öncelik sırası).
- Hasar: `dmg = ATK × skillMult × (1 - DEF/(DEF + 200 + 10×lvl))`, kritikte × CritDmg. ±%5 rastgelelik.
- Hasar sayıları: normal beyaz, kritik büyük sarı, yetenek renkli.
- Dalga: 3–6 düşman; dalga temizlenince sonraki. 5 dalga = 1 aşama. Her 10. aşama boss (zaman sınırı 30 sn; başarısızsa önceki aşamada farm'a dön).
- Ölüm: kahraman ölürse aşama tekrarlanır (ceza yok, idle dostu).

## 5. Idle / Çevrimdışı
- Çevrimdışı: son aşamanın öldürme hızına göre altın, XP, ekipman sandığı. Üst sınır 12 saat.
- Dönüş ekranı: süre, kazanılan altın/XP/eşya; "2× al" (reklam, opsiyonel).

## 6. Ekonomi (ilk sürüm sadeleştirilmiş)
- **Altın:** ana harcama (geliştirme, seviye).
- **Elmas:** premium; günlük görev/başarımlardan küçük miktarda kazanılır. Sandık, hız (2× savaş hızı), envanter genişletme.
- Günlük giriş ödülü (7 günlük döngü), 5 günlük görev.
- Aylık üyelik: günlük elmas + çevrimdışı sınırı 24 saat. Başlangıç paketi: tek seferlik.
- Reklam ödülü opsiyonel; oyun reklamsız ilerlenebilir olmalı.
- Satın almalar Faz 15'e kadar **mock**; gerçek ödeme yok.

## 7. Dünya (ilk sürüm)
| Bölge | Aşama | Tema | Boss |
|---|---|---|---|
| Ashen Village (Kül Köyü, başlangıç) | 1-1 … 1-10 | yanmış köy, sis, meşaleler | Rotting Warden (Çürük Muhafız) |
| Dark Forest (Karanlık Orman) | 2-1 … 2-10 | kıvrık ağaçlar, mavi sis, ateşböcekleri | Bough Witch (Dal Cadısı) |
| Forgotten Dungeon (Unutulmuş Zindan) | 3-1 … 3-10 | taş koridor, zincir, mum ışığı | Bone Lord (Kemik Lordu) |
| Boss Arena (Boss Arenası) | özel | ritüel arena, kırmızı ay | Ash Crown (Kül Tacı, çok fazlı) |

Oyun dili **İngilizce** (2026-12-19); oyun içi adlar yukarıdaki İngilizce adlardır.

Bölgeler `src/data/zones` içinde veri; yeni krallık = yeni veri dosyası + varlık paketi.

## 8. Açık sorular (denge fazında)
- Kahraman sınıfı tek mi (ilk sürüm: tek savaşçı), sonra yoldaşlar/takım?
- Prestij/yeniden doğuş sistemi zamanlaması.
