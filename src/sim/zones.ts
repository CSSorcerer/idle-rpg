/** Bölge çözümü (Görev 11): aşama → bölge. Saf TS, Three.js yok. */
import { ZONES, type ZoneDef, type ZoneId } from '../data/zones';

const LAST = ZONES[ZONES.length - 1]!;

/**
 * Aşamanın bölgesi. Aralık dışındaki aşamalar: < ilk → ilk bölge, > son → son bölge
 * (`ZONE_RULES.afterLast` = 'repeat-last': son bölge tekrarlanır, ölçekleme sürer).
 */
export function zoneForStage(stage: number): ZoneDef {
  for (const z of ZONES) if (stage <= z.lastStage) return z;
  return LAST;
}

export function zoneById(id: ZoneId): ZoneDef {
  const z = ZONES.find((x) => x.id === id);
  if (!z) throw new Error(`bilinmeyen bölge: ${id}`);
  return z;
}

/** Bölgenin ilk aşamasından itibaren 1 tabanlı sıra (UI "2-3" gösterimi için); son bölgeden sonra artmaya devam eder. */
export function stageInZone(stage: number): number {
  return stage - zoneForStage(stage).firstStage + 1;
}
