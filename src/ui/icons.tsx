/** Yuva ikonları (inline SVG, 24×24 görünüm kutusu). Prosedürel — dış dosya yok (TD-16). */
import type { SlotId } from '../data/items';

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

export type NavIconId = 'battle' | 'inventory' | 'skills' | 'settings';

const NAV: Record<NavIconId, string> = {
  battle: PATHS.weapon,
  inventory: 'M8 6V4h8v2h4v14H4V6zm2 0h4V5h-4zm-4 4v2h12v-2z',
  skills: 'M12 2l2.6 6.4L21 9l-5 4.4L17.5 20 12 16.6 6.5 20 8 13.4 3 9l6.4-.6z',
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
