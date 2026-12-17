import type { BoneName } from '../humanoid/skeleton';

/** Euler açıları (derece, XYZ sırası) veya konum (metre). */
export type Vec3 = readonly [number, number, number];

/**
 * Anahtar poz. Kemik dönüşleri dinlenme pozuna göre (dinlenmede tüm kemikler birim dönüşlü,
 * yerel eksenler dünya eksenleriyle hizalı: Y yukarı, karakter +Z'ye bakar, solu +X).
 * Yön kılavuzu: thigh/arm −X = ileri, shin +X = diz bükülür, forearm −X = dirsek öne bükülür,
 * spine/chest +X = öne eğil, +Y = sola dön, arm_L +Z / arm_R −Z = kolu yana aç.
 * Bir anahtarda adı geçmeyen kemik dinlenme pozundadır (0,0,0).
 */
export interface PoseKey<B extends string = BoneName> {
  /** Saniye. */
  t: number;
  bones: Partial<Record<B, Vec3>>;
  /** Rig düğümü (zemindeki orijin): konum ofseti ve dönüşü. Verilmezse 0. */
  rigPos?: Vec3;
  rigRot?: Vec3;
}

/** Kemik adları sol/sağ için `_L`/`_R` sonekiyle aynalanır (tüm iskelet türlerinde). */
export interface ClipDef<B extends string = BoneName> {
  name: string;
  /** Saniye. */
  duration: number;
  loop: boolean;
  /** Tek seferlik klip bittiğinde son karede kal (ölüm). false ise taban klibe dönülür. */
  hold?: boolean;
  /**
   * true ise `keys` döngünün ilk yarısıdır; ikinci yarı sol/sağ aynalanarak t + duration/2'ye eklenir
   * (koşu gibi simetrik döngüler).
   */
  mirrorHalf?: boolean;
  /** Saldırı kliplerinde vuruş anı (sn) — sim `windupMs` ile hizalamak için (Görev 5). */
  impact?: number;
  keys: PoseKey<B>[];
}
