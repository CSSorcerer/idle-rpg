/** Bölge çözümü (Görev 11): aşama → bölge. Saf TS, Three.js yok. */
import { BOSS_RULES } from '../data/combat';
import { BOSS_ARENA_ZONE, ZONE_RULES, ZONES, type ZoneDef, type ZoneId } from '../data/zones';

const LAST = ZONES[ZONES.length - 1]!;
const ALL: readonly ZoneDef[] = [...ZONES, BOSS_ARENA_ZONE];

/**
 * Aşamanın bölgesi. Aralık dışındaki aşamalar: < ilk → ilk bölge, > son → son bölge
 * (`ZONE_RULES.afterLast` = 'repeat-last': son bölge tekrarlanır, ölçekleme sürer).
 */
export function zoneForStage(stage: number): ZoneDef {
  for (const z of ZONES) if (stage <= z.lastStage) return z;
  // Son bölgeden sonraki boss aşamaları: Boss Arenası (Görev 13).
  if (ZONE_RULES.bossArenaAfterLast && stage % BOSS_RULES.every === 0) return BOSS_ARENA_ZONE;
  return LAST;
}

export function zoneById(id: ZoneId): ZoneDef {
  const z = ALL.find((x) => x.id === id);
  if (!z) throw new Error(`bilinmeyen bölge: ${id}`);
  return z;
}

/** Bölgenin ilk aşamasından itibaren 1 tabanlı sıra (UI "2-3" gösterimi için); son bölgeden sonra artmaya devam eder. */
export function stageInZone(stage: number): number {
  const z = zoneForStage(stage);
  // Boss Arenası bölge zincirinin dışında: son bölgenin sırasını sürdürür (40 → 3-20).
  return stage - (z === BOSS_ARENA_ZONE ? LAST : z).firstStage + 1;
}
