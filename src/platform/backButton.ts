/**
 * Android geri tuşu yığını (Görev 19). Saf: UI durumunun anlık görüntüsü → yapılacak tek eylem.
 * Öncelik en üstteki katmandan aşağı: çıkış onayı → mağaza onayı → dönüş ekranı → eşya detayı → açık sayfa → çıkış onayı aç.
 */
export interface BackSnapshot {
  exitConfirm: boolean;
  shopConfirm: boolean;
  /** Dönüş (çevrimdışı ödül) ekranı açık. */
  offline: boolean;
  /** Mağaza işlemi sürüyor (reklam/satın alma) — modal kapatılamaz. */
  busy: boolean;
  /** Seçili eşya (detay paneli). */
  selected: boolean;
  /** Savaş dışı sekme açık. */
  sheet: boolean;
}

export type BackAction = 'closeExit' | 'closeShopConfirm' | 'closeOffline' | 'closeSelected' | 'closeSheet' | 'openExit' | 'none';

export function backAction(s: BackSnapshot): BackAction {
  if (s.exitConfirm) return 'closeExit';
  if (s.shopConfirm) return s.busy ? 'none' : 'closeShopConfirm';
  if (s.offline) return s.busy ? 'none' : 'closeOffline';
  if (s.selected) return 'closeSelected';
  if (s.sheet) return 'closeSheet';
  return 'openExit';
}
