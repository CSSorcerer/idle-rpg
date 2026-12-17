/**
 * Denge simülasyonu oyuncu profilleri (Görev 21). Araç verisi — oyun verisi değil (oyun sabitleri `src/data/`).
 * Saatler oyuncunun yerel günü (UTC+3, `ECONOMY_RULES.dayOffsetMs`) içinde; oturumlar arası süre çevrimdışıdır.
 */
export interface BalanceProfile {
  id: string;
  name: string;
  /** Günlük oturumlar: [başlangıç saati (0–24), süre (dk)]. Her gün aynı. */
  sessions: readonly (readonly [number, number])[];
  /** Elmasla mağaza (sandık 80 elmas dolunca alınır). */
  shop: boolean;
  /** Günde kaç reklam (elmas ödülü) izlenir. */
  adsPerDay: number;
  /** Aylık üyelik (çevrimdışı 24 sa + günlük elmas) ve başlangıç paketi (gerçek para, mock). */
  member: boolean;
  starter: boolean;
}

/** Aktif: günde 4 × 30 dk = 2 sa aktif; geceleri ~9.5 sa çevrimdışı. Reklamsız, ücretsiz. */
export const PROFILE_ACTIVE: BalanceProfile = {
  id: 'active',
  name: 'Aktif (2 sa/gün, ücretsiz)',
  sessions: [
    [8, 30],
    [12.5, 30],
    [17.5, 30],
    [22, 30],
  ],
  shop: true,
  adsPerDay: 0,
  member: false,
  starter: false,
};

/** Çevrimdışı ağırlıklı: sabah + akşam 10'ar dk; aradaki ~12 sa çevrimdışı ödülle. */
export const PROFILE_IDLE: BalanceProfile = {
  id: 'idle',
  name: 'Çevrimdışı ağırlıklı (2 × 10 dk/gün)',
  sessions: [
    [8, 10],
    [20, 10],
  ],
  shop: true,
  adsPerDay: 0,
  member: false,
  starter: false,
};

/** Üyelikli: aktif profil + üyelik + başlangıç paketi + günde 3 reklam. */
export const PROFILE_MEMBER: BalanceProfile = {
  id: 'member',
  name: 'Üyelikli (aktif + üyelik + paket + reklam)',
  sessions: PROFILE_ACTIVE.sessions,
  shop: true,
  adsPerDay: 3,
  member: true,
  starter: true,
};

export const BALANCE_PROFILES: readonly BalanceProfile[] = [PROFILE_ACTIVE, PROFILE_IDLE, PROFILE_MEMBER];

/** Simülasyon kuralları (oyuncunun basit karar kuralları). */
export const BALANCE_SIM = {
  /** Toplam süre (saat). */
  hours: 72,
  /** Aktif oyunda karar aralığı (dk): kuşan/geliştir/yetenek/görev/boss denemesi. */
  checkMin: 2,
  /** Boss'a yeniden meydan okuma: CP bu oranda arttıysa ya da şu kadar aktif dk geçtiyse. */
  bossRetryCpGain: 1.03,
  bossRetryMin: 10,
  /** Duvar: en yüksek aşama bu kadar aktif dk artmazsa. */
  wallMin: 15,
  /** Pasif öğrenme sırası (aktifler açıldıkça önce öğrenilir). */
  passiveOrder: ['bladeMastery', 'vitality', 'swiftness', 'executioner', 'precision', 'thirst'] as const,
} as const;
