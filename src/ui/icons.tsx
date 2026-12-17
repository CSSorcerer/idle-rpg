/** Yuva ikonları (inline SVG, 24×24 görünüm kutusu). Prosedürel — dış dosya yok (TD-16). */
import type { SlotId } from '../data/items';
import type { ActiveSkillId } from '../data/skills';

const PATHS: Record<SlotId, string> = {
  weapon: 'M19 3l-1.5 4.5L9 16l-1-1 8.5-8.5L21 5zM6.5 14.5l3 3-1.5 1.5-1-1-2.5 2.5-1-1L6 17l-1-1z',
  helmet: 'M12 3C7 3 4 7 4 12v5h3v-4h3v6h4v-6h3v4h3v-5c0-5-3-9-8-9zM10 9h4v2h-4z',
  chest: 'M8 3l-4 3v6l2 1v8h12v-8l2-1V6l-4-3-2 3h-4zM10 9h4v6h-4z',
  gloves: 'M7 21v-7L5 10l1.5-1L9 12V4h2v7h1V3h2v8h1V4h2v9l1-3h2l-1.5 6-2.5 5z',
  boots: 'M7 3h6v10l6 3c1 .5 2 1.5 2 3v2H4v-3l3-1z',
};

export function SlotIcon({ slot, size = 26 }: { slot: SlotId; size?: number }) {
  return (
    <svg class="slot-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[slot]} fill="currentColor" />
    </svg>
  );
}

export type NavIconId = 'battle' | 'inventory' | 'skills' | 'quests' | 'shop' | 'settings';

const NAV: Record<NavIconId, string> = {
  battle: PATHS.weapon,
  inventory: 'M8 6V4h8v2h4v14H4V6zm2 0h4V5h-4zm-4 4v2h12v-2z',
  skills: 'M12 2l2.6 6.4L21 9l-5 4.4L17.5 20 12 16.6 6.5 20 8 13.4 3 9l6.4-.6z',
  // Görevler (Görev 17): parşömen + onay işareti.
  quests: 'M6 3h10l3 3v15H6zm2 2v14h9V7h-2V5zm1.5 7.5l1.2-1.2 1.8 1.8 3.8-3.8 1.2 1.2-5 5z',
  // Mağaza (Görev 18): kese + elmas.
  shop: 'M9 3h6l-1 3h1.5c2.5 2 4.5 5.5 4.5 9a6 6 0 01-6 6h-4a6 6 0 01-6-6c0-3.5 2-7 4.5-9H10zm3 7l-3 3.5 3 3.5 3-3.5z',
  settings:
    'M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM10.5 2h3l.5 2.6 2 .9 2.2-1.5 2.1 2.1-1.5 2.2.9 2 2.6.5v3l-2.6.5-.9 2 1.5 2.2-2.1 2.1-2.2-1.5-2 .9-.5 2.6h-3l-.5-2.6-2-.9-2.2 1.5-2.1-2.1 1.5-2.2-.9-2L2 13.5v-3l2.6-.5.9-2L4 5.8l2.1-2.1 2.2 1.5 2-.9z',
};

export function NavIcon({ id }: { id: NavIconId }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path d={NAV[id]} fill="currentColor" fill-rule="evenodd" />
    </svg>
  );
}

/** Aktif yetenek ikonları (Görev 10): yarma yayı, gölge hançeri, kan damlası. */
const SKILL_PATHS: Record<ActiveSkillId, string> = {
  cleave: 'M20 4l-2 5-8.5 8.5-1.5-1.5L16.5 7.5zM6 15l3 3-1.4 1.4-1-1L4.2 20.8l-1-1L5.6 17.4l-1-1zM3 9a10 10 0 0114-5l-1 1.6A8 8 0 004.6 10z',
  shadowStrike: 'M17 3l4 4-9 9-3-1-1-3zM8.6 15.4l1 1-4.9 4.9-1.4-1.4zM2 6h6v1.6H2zm1 3.5h5v1.6H3zM15 18h6v1.6h-6z',
  bloodDrain: 'M12 2s-6 7-6 11.5A6 6 0 0012 20a6 6 0 006-6.5C18 9 12 2 12 2zm-2.5 11a2 2 0 002 2v1.6a3.6 3.6 0 01-3.6-3.6z',
};

export function SkillIcon({ id, size = 26 }: { id: ActiveSkillId; size?: number }) {
  return (
    <svg class="skill-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SKILL_PATHS[id]} fill="currentColor" fill-rule="evenodd" />
    </svg>
  );
}
