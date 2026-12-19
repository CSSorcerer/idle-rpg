/**
 * Eşya ve stat ikonları (inline SVG, prosedürel — dış dosya yok, TD-16).
 *
 * Her eşya taban tipinin (ITEM_BASES) kendine ait çok tonlu ikonu var. Malzeme degradeleri tek bir gizli
 * `<IconDefs/>` içinde tanımlanır (her ikonda tekrar edilmez, kimlik çakışması olmaz). Dış hat tekniği:
 * siluet şekilleri önce kalın koyu konturla, sonra dolguyla çizilir → birleşik, temiz dış çizgi.
 * Nadirlik rengi ikonun üstündeki küçük taş/perçinde görünür.
 */
import type { JSX } from 'preact';
import type { ItemBaseId, ItemStatId } from '../data/items';

const OL = '#0a080c';

type Grad = readonly [id: string, stops: readonly string[], dir?: 'v'];

/** Malzeme degradeleri (açık → orta → koyu, sol üstten ışık). */
const GRADS: readonly Grad[] = [
  ['steel', ['#f2f5f8', '#a9b2bd', '#48505a']],
  ['iron', ['#c2c9d1', '#6d7682', '#2c3138']],
  ['rustblade', ['#d6cdbf', '#91836f', '#463a30']],
  ['bronze', ['#f0cc84', '#a8742c', '#4f3210']],
  ['wood', ['#a06d3b', '#5e3b1f', '#2a180b']],
  ['leather', ['#b8824f', '#764a2a', '#382213']],
  ['darkleather', ['#7a5236', '#432a19', '#1c120a']],
  ['bone', ['#fbf4e2', '#d2c299', '#7a6a4d']],
  ['gold', ['#fff1b8', '#e3ad36', '#77520f']],
];

/** Uygulamada bir kez çizilir (App kökü). 0×0 ama `display:none` değil — degradeler çalışır. */
export function IconDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        {GRADS.map(([id, stops]) => (
          <linearGradient key={id} id={`ii-${id}`} x1="0" y1="0" x2="1" y2="1">
            {stops.map((c, i) => (
              <stop key={i} offset={i / (stops.length - 1)} stop-color={c} />
            ))}
          </linearGradient>
        ))}
        <pattern id="ii-rings" width="3.6" height="3.2" patternUnits="userSpaceOnUse">
          <circle cx="1.8" cy="1.6" r="1.25" fill="none" stroke="#14171c" stroke-width="0.55" opacity="0.75" />
          <circle cx="0" cy="0" r="1.25" fill="none" stroke="#14171c" stroke-width="0.55" opacity="0.75" />
          <circle cx="3.6" cy="0" r="1.25" fill="none" stroke="#14171c" stroke-width="0.55" opacity="0.75" />
          <circle cx="0" cy="3.2" r="1.25" fill="none" stroke="#14171c" stroke-width="0.55" opacity="0.75" />
          <circle cx="3.6" cy="3.2" r="1.25" fill="none" stroke="#14171c" stroke-width="0.55" opacity="0.75" />
        </pattern>
      </defs>
    </svg>
  );
}

const g = (id: string) => `url(#ii-${id})`;

interface Art {
  /** Tüm ikona uygulanan dönüşüm (eğik silahlar). */
  t?: string;
  /** Dış hatlı siluet şekilleri. */
  sil: () => JSX.Element;
  /** Siluetin üstündeki ayrıntılar; `c` = nadirlik rengi. */
  det: (c: string) => JSX.Element;
  /** İsteğe bağlı arka katman (kendi dış hattıyla önce çizilir; ör. çift parçanın arkadaki teki). */
  back?: { sil: () => JSX.Element; det: () => JSX.Element };
}

/** Nadirlik taşı: koyu yuva + renkli taş + parlama. */
function Gem({ x, y, r, c }: { x: number; y: number; r: number; c: string }) {
  return (
    <>
      <circle cx={x} cy={y} r={r + 0.7} fill="#1a1418" />
      <circle cx={x} cy={y} r={r} fill={c} />
      <circle cx={x - r * 0.35} cy={y - r * 0.35} r={r * 0.35} fill="#fff" opacity="0.7" />
    </>
  );
}

const CHAIN = 'M15 7 L20 5.5 C21 9 27 9 28 5.5 L33 7 L42.5 13.5 L39 23 L35 21 V43 H13 V21 L9 23 L5.5 13.5 Z';

const ART: Record<ItemBaseId, Art> = {
  rusted_sword: {
    t: 'rotate(45 24 24)',
    sil: () => (
      <>
        <path d="M24 2 L27.6 7.5 V31 H20.4 V7.5 Z" fill={g('rustblade')} />
        <rect x="21.8" y="33" width="4.4" height="10" fill={g('leather')} />
        <rect x="13" y="30" width="22" height="4.4" rx="2" fill={g('bronze')} />
        <circle cx="24" cy="44.6" r="3" fill={g('bronze')} />
      </>
    ),
    det: (c) => (
      <>
        <path d="M24 8 V29" stroke="#3b3029" stroke-width="1.1" opacity="0.7" />
        <path d="M21.3 8.4 V30" stroke="#fff" stroke-width="0.7" opacity="0.45" />
        <g fill="#8a4318" opacity="0.9">
          <circle cx="26.2" cy="13.5" r="1.1" />
          <circle cx="22.3" cy="19.5" r="1.5" />
          <circle cx="25.9" cy="24.5" r="1" />
          <circle cx="22.9" cy="27.4" r="0.8" />
        </g>
        <path d="M27.7 17 l-1.4 1.1 1.4 1.1z M20.3 23 l1.2 0.9 -1.2 0.9z" fill="#1a1410" />
        <path d="M21.8 35.5 l4.4 1.6 M21.8 38.2 l4.4 1.6 M21.8 40.9 l4.4 1.6" stroke="#2a180c" stroke-width="0.9" />
        <path d="M14.5 31.2 H33.5" stroke="#ffe6b0" stroke-width="0.6" opacity="0.55" />
        <Gem x={24} y={44.6} r={1.3} c={c} />
      </>
    ),
  },
  war_axe: {
    t: 'translate(24 25) rotate(24) scale(0.86) translate(-24 -24)',
    sil: () => (
      <>
        <rect x="24.6" y="6" width="4.4" height="40" rx="1.6" fill={g('wood')} />
        <path d="M25.6 7.2 L26.8 0.8 L28 7.2 Z" fill={g('iron')} />
        <path d="M30 10 L37.5 12.2 L30 14.4 Z" fill={g('iron')} />
        <path d="M24 8.5 C19 8 14 6 9 2.8 C4.6 9 3.6 20.5 8.5 27.5 C13 24.2 18.5 21 24 17 Z" fill={g('steel')} />
        <rect x="23.2" y="7" width="7.2" height="11" rx="1.2" fill={g('iron')} />
        <rect x="24.2" y="43.5" width="5.2" height="3.4" rx="1" fill={g('iron')} />
      </>
    ),
    det: (c) => (
      <>
        <path d="M9.6 4.6 C6 10 5.4 20 9.2 25.6" stroke="#fff" stroke-width="1" opacity="0.6" fill="none" />
        <path d="M21.5 9.6 C18 9.4 15 8.4 12.4 7.2 M21.5 15.6 C18 17.6 15 19.6 12 21.8" stroke="#3a414a" stroke-width="0.8" fill="none" />
        <path d="M25 22 H28.6 M25 25 H28.6 M25 28 H28.6" stroke="#2a180c" stroke-width="0.8" />
        <path d="M26.8 30 V42" stroke="#c48a52" stroke-width="0.6" opacity="0.5" />
        <circle cx="24.8" cy="9" r="0.7" fill="#e0e6ec" />
        <circle cx="24.8" cy="16" r="0.7" fill="#e0e6ec" />
        <Gem x={26.8} y={12.5} r={1.5} c={c} />
      </>
    ),
  },
  iron_helm: {
    sil: () => (
      <path
        d="M9 27 C9 13 15 5 24 5 C33 5 39 13 39 27 V39 C39 42 36.5 44 33.5 44 H14.5 C11.5 44 9 42 9 39 Z"
        fill={g('iron')}
      />
    ),
    det: (c) => (
      <>
        <path d="M12.5 22.5 H35.5 V27.5 H28.5 V44 H19.5 V27.5 H12.5 Z" fill="#0c0a0e" />
        <path d="M13 27.5 H19.5 V43.5" stroke="#9aa3ad" stroke-width="0.6" fill="none" opacity="0.6" />
        <path d="M9.8 20 C14 18.4 34 18.4 38.2 20" stroke="#262a30" stroke-width="1" fill="none" />
        <path d="M23.2 5.6 V18.5" stroke="#f0f4f8" stroke-width="1.5" opacity="0.6" />
        <path d="M24.8 5.6 V18.5" stroke="#262a30" stroke-width="0.8" />
        <path d="M14.2 15 C15.8 10.5 18.8 8 22 7.3" stroke="#fff" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.5" />
        <g fill="#dfe4ea">
          <circle cx="12.4" cy="31" r="0.95" />
          <circle cx="12.4" cy="37.5" r="0.95" />
          <circle cx="35.6" cy="31" r="0.95" />
          <circle cx="35.6" cy="37.5" r="0.95" />
        </g>
        <g fill="#0c0a0e">
          <circle cx="32" cy="32" r="0.6" />
          <circle cx="32" cy="34.5" r="0.6" />
          <circle cx="32" cy="37" r="0.6" />
        </g>
        <Gem x={24} y={20} r={1.4} c={c} />
      </>
    ),
  },
  bone_crown: {
    sil: () => (
      <>
        <path d="M6.5 34 Q3.5 28 2.8 21.5 Q8.5 27 12 33 Z" fill={g('bone')} />
        <path d="M41.5 34 Q44.5 28 45.2 21.5 Q39.5 27 36 33 Z" fill={g('bone')} />
        <path d="M12.5 33 Q10 22 10.6 12.5 Q15.5 22 19 33 Z" fill={g('bone')} />
        <path d="M35.5 33 Q38 22 37.4 12.5 Q32.5 22 29 33 Z" fill={g('bone')} />
        <path d="M20.3 33 Q22 18 24 4.5 Q26 18 27.7 33 Z" fill={g('bone')} />
        <path d="M6 32 H42 V41 C42 42.5 41 43.2 39.5 43.2 H8.5 C7 43.2 6 42.5 6 41 Z" fill={g('bone')} />
      </>
    ),
    det: (c) => (
      <>
        <path d="M11.5 32.4 V42.8 M17 32.4 V42.8 M31 32.4 V42.8 M36.5 32.4 V42.8" stroke="#6d5f45" stroke-width="0.9" />
        <path d="M6.4 34.6 H41.6" stroke="#fff" stroke-width="0.6" opacity="0.5" />
        <path d="M23.4 10 l-0.8 3 0.9 2.2 M12.2 19 l0.9 2.5 M35.6 19 l-0.9 2.5" stroke="#7c6d50" stroke-width="0.7" fill="none" />
        <path d="M22.4 31 Q23 20 24 9" stroke="#fff" stroke-width="0.6" opacity="0.5" fill="none" />
        <g fill="#2a2118">
          <circle cx="8.8" cy="37.6" r="0.9" />
          <circle cx="14.2" cy="37.6" r="0.9" />
          <circle cx="33.8" cy="37.6" r="0.9" />
          <circle cx="39.2" cy="37.6" r="0.9" />
        </g>
        <Gem x={24} y={37.6} r={2.7} c={c} />
      </>
    ),
  },
  chain_mail: {
    sil: () => <path d={CHAIN} fill={g('iron')} />,
    det: (c) => (
      <>
        <path d={CHAIN} fill="url(#ii-rings)" />
        <path d="M20 5.5 C21 10 27 10 28 5.5 C26.5 7.2 21.5 7.2 20 5.5 Z" fill="#0c0a0e" />
        <path d="M13 21 L15 8.2 M35 21 L33 8.2" stroke="#1c2026" stroke-width="0.9" opacity="0.7" />
        <path d="M6.6 15 L10 22 M41.4 15 L38 22" stroke="#e6ebf0" stroke-width="0.7" opacity="0.4" />
        <path d="M13.5 42.4 H34.5" stroke="#1c2026" stroke-width="1.2" />
        <rect x="13" y="30" width="22" height="4" fill={g('leather')} />
        <rect x="21.6" y="29.2" width="4.8" height="5.6" rx="0.8" fill="none" stroke={g('gold')} stroke-width="1.3" />
        <path d="M14.6 12 C17 10.5 19 10 21 10.6" stroke="#fff" stroke-width="1" opacity="0.35" fill="none" />
        <rect x="23" y="31" width="2" height="2" fill={c} />
      </>
    ),
  },
  plate_armor: {
    sil: () => (
      <>
        <path d="M14 36.5 C18 40 30 40 34 36.5 L33 44 C28 46 20 46 15 44 Z" fill={g('iron')} />
        <path d="M14 10 C19 8 29 8 34 10 L36.5 25 C36.5 34 31.5 39.5 24 41.5 C16.5 39.5 11.5 34 11.5 25 Z" fill={g('steel')} />
        <path d="M3.5 20 C3.5 12 8 8.5 15 9 L17 19 C12 18.5 7.5 19.5 3.5 23 Z" fill={g('steel')} />
        <path d="M44.5 20 C44.5 12 40 8.5 33 9 L31 19 C36 18.5 40.5 19.5 44.5 23 Z" fill={g('iron')} />
      </>
    ),
    det: (c) => (
      <>
        <path d="M18 9.2 C21 11.8 27 11.8 30 9.2" stroke="#1e2228" stroke-width="1.5" fill="none" />
        <path d="M23.4 12 V40" stroke="#fff" stroke-width="1.2" opacity="0.5" />
        <path d="M24.6 12 V40" stroke="#2a2f35" stroke-width="0.7" />
        <path d="M15 22.5 C19 25.5 22 25.5 24 24.5 M33 22.5 C29 25.5 26 25.5 24 24.5" stroke="#3a414a" stroke-width="0.9" fill="none" />
        <path d="M5 17 C8 14.5 12 13.5 16 14 M43 17 C40 14.5 36 13.5 32 14" stroke="#262a30" stroke-width="0.9" fill="none" />
        <path d="M15.5 40.8 C20 42.8 28 42.8 32.5 40.8" stroke="#1e2228" stroke-width="0.9" fill="none" />
        <g fill="#e6ebf0">
          <circle cx="14.8" cy="13.2" r="0.9" />
          <circle cx="33.2" cy="13.2" r="0.9" />
          <circle cx="13.8" cy="31" r="0.9" />
          <circle cx="34.2" cy="31" r="0.9" />
        </g>
        <Gem x={24} y={18} r={1.8} c={c} />
      </>
    ),
  },
  leather_gloves: {
    sil: () => (
      <>
        <rect x="7" y="21" width="5.6" height="14" rx="2.8" transform="rotate(-38 9.8 28)" fill={g('leather')} />
        <rect x="15.4" y="9" width="5" height="18" rx="2.5" fill={g('leather')} />
        <rect x="20.8" y="6.5" width="5" height="20" rx="2.5" fill={g('leather')} />
        <rect x="26.2" y="8" width="5" height="19" rx="2.5" fill={g('leather')} />
        <rect x="31.5" y="12.5" width="4.4" height="15" rx="2.2" fill={g('leather')} />
        <rect x="15" y="19" width="21" height="17" rx="4.5" fill={g('leather')} />
        <path d="M14 34 H37 L38.5 45 H12.5 Z" fill={g('darkleather')} />
      </>
    ),
    det: (c) => (
      <>
        <path d="M16.2 21.5 C22 23 29 23 35.2 21.5" stroke="#3a2414" stroke-width="0.8" fill="none" />
        <path d="M17 11.5 V18 M22.4 9 V17 M27.8 10.5 V17.5" stroke="#f3c99a" stroke-width="0.7" opacity="0.45" />
        <path d="M14.6 37 H37.3" stroke="#d9b38a" stroke-width="0.7" stroke-dasharray="1.2 1" />
        <path d="M13.3 43 H38" stroke="#d9b38a" stroke-width="0.7" stroke-dasharray="1.2 1" />
        <path d="M27 27.5 l3.6 3 M30.6 27.5 l-3.6 3" stroke="#3a2414" stroke-width="0.6" />
        <Gem x={25.5} y={40} r={1.5} c={c} />
      </>
    ),
  },
  iron_gauntlets: {
    sil: () => (
      <>
        <rect x="6.8" y="20.5" width="5.8" height="14.5" rx="1.6" transform="rotate(-38 9.8 28)" fill={g('iron')} />
        <rect x="15.4" y="9" width="5" height="18" rx="2" fill={g('steel')} />
        <rect x="20.8" y="6.5" width="5" height="20" rx="2" fill={g('steel')} />
        <rect x="26.2" y="8" width="5" height="19" rx="2" fill={g('steel')} />
        <rect x="31.5" y="12.5" width="4.4" height="15" rx="1.8" fill={g('steel')} />
        <rect x="15" y="20" width="21" height="15" rx="3" fill={g('iron')} />
        <path d="M17.2 18.6 l1.6 -4 1.6 4 Z M22.6 18.4 l1.6 -4.4 1.6 4.4 Z M28 18.6 l1.6 -4 1.6 4 Z" fill={g('steel')} />
        <rect x="14.5" y="17.8" width="22" height="5.6" rx="2" fill={g('steel')} />
        <path d="M13 33 H38 L41 45.5 H10 Z" fill={g('steel')} />
      </>
    ),
    det: (c) => (
      <>
        <path
          d="M15.4 13.5 H20.4 M15.4 17.5 H20.4 M20.8 11 H25.8 M20.8 15.5 H25.8 M26.2 12.5 H31.2 M26.2 16.8 H31.2 M31.5 16.5 H35.9 M31.5 20 H35.9"
          stroke="#2a2f35"
          stroke-width="0.8"
        />
        <path d="M16.4 12 V26 M21.8 9.6 V26 M27.2 11 V26" stroke="#fff" stroke-width="0.6" opacity="0.5" />
        <path d="M11.5 38.5 H39.5" stroke="#2a2f35" stroke-width="0.9" />
        <path d="M12.6 34.4 H38.4" stroke="#fff" stroke-width="0.6" opacity="0.5" />
        <g fill="#e6ebf0">
          <circle cx="13.6" cy="42" r="0.9" />
          <circle cx="37.4" cy="42" r="0.9" />
          <circle cx="16.6" cy="20.6" r="0.7" />
          <circle cx="34.4" cy="20.6" r="0.7" />
        </g>
        <Gem x={25.5} y={29} r={1.9} c={c} />
      </>
    ),
  },
  worn_boots: {
    sil: () => (
      <>
        <path
          d="M13 6 H29 C29.6 6 30 6.4 30 7 V26 C33 27.6 38 29 41 30.5 C43.5 31.8 45 34 45 37 V39.5 H12 V8 C12 6.8 12.4 6 13 6 Z"
          fill={g('leather')}
        />
        <path d="M10.5 4.5 C17 3 25 3 31.5 4.5 L30.6 11.8 C24 10.6 18 10.6 11.4 11.8 Z" fill={g('darkleather')} />
        <path d="M11 38.5 H45.6 V42 C45.6 43.2 44.8 44 43.6 44 H12 C11.4 44 11 43.6 11 43 Z" fill="#241811" />
      </>
    ),
    det: (c) => (
      <>
        <rect x="15.5" y="17" width="6.4" height="6.4" transform="rotate(-8 18.7 20.2)" fill="#9a6a3e" />
        <rect
          x="15.5"
          y="17"
          width="6.4"
          height="6.4"
          transform="rotate(-8 18.7 20.2)"
          fill="none"
          stroke="#e1bb8e"
          stroke-width="0.6"
          stroke-dasharray="1 0.8"
        />
        <ellipse cx="38.5" cy="33.6" rx="1.7" ry="1" fill="#120c08" />
        <path d="M30 26 C28.2 29 27.4 32 28 35.5 M14 31 C18 32 22 32 26 31" stroke="#3a2414" stroke-width="0.8" fill="none" />
        <path d="M18.5 38.8 V43.8" stroke="#0e0906" stroke-width="1" />
        <path d="M13.6 13.5 V36" stroke="#e0a874" stroke-width="0.7" opacity="0.45" />
        <path d="M12 24.5 L30 22.2" stroke="#3a2414" stroke-width="2.4" />
        <rect x="19.6" y="21.6" width="3.2" height="3.2" fill="none" stroke={g('gold')} stroke-width="0.9" />
        <Gem x={21} y={7.6} r={1.4} c={c} />
      </>
    ),
  },
  greaves: {
    back: {
      sil: () => (
        <g transform="translate(0 -1)">
          <path d="M9.5 14 C13 12.5 19 12.5 22.5 14 L21 36 C21 38.5 23 40.5 24 44 H8 C9 40.5 11 38.5 11 36 Z" fill={g('iron')} />
          <path d="M9 10.5 C9 6 12 3.5 16 3.5 C20 3.5 23 6 23 10.5 C23 13.5 20 15 16 15 C12 15 9 13.5 9 10.5 Z" fill={g('iron')} />
        </g>
      ),
      det: () => (
        <g transform="translate(0 -1)">
          <path d="M15.4 16.4 V39" stroke="#e6ebf0" stroke-width="1" opacity="0.35" />
          <path d="M10.5 21 H21.5 M11 30 H21" stroke="#3e2818" stroke-width="2.2" />
          <path d="M11.5 7.6 C12.6 5.6 14 4.8 15.6 4.6" stroke="#fff" stroke-width="1" stroke-linecap="round" fill="none" opacity="0.35" />
        </g>
      ),
    },
    sil: () => (
      <>
        <path d="M24.5 14 C28 12.5 34 12.5 37.5 14 L36 36 C36 38.5 38 40.5 39 44 H23 C24 40.5 26 38.5 26 36 Z" fill={g('steel')} />
        <path d="M24 10.5 C24 6 27 3.5 31 3.5 C35 3.5 38 6 38 10.5 C38 13.5 35 15 31 15 C27 15 24 13.5 24 10.5 Z" fill={g('steel')} />
      </>
    ),
    det: (c) => (
      <>
        <path d="M30.4 16.4 V40" stroke="#fff" stroke-width="1.2" opacity="0.5" />
        <path d="M31.6 16.4 V40" stroke="#2a2f35" stroke-width="0.7" />
        <path d="M24.6 22 H37.4 M25 31 H37" stroke="#5a3820" stroke-width="2.4" />
        <rect x="33.4" y="20.6" width="2.6" height="2.8" fill="none" stroke={g('gold')} stroke-width="0.8" />
        <rect x="33.2" y="29.6" width="2.6" height="2.8" fill="none" stroke={g('gold')} stroke-width="0.8" />
        <path d="M24 40 C28 38.6 34 38.6 38 40" stroke="#2a2f35" stroke-width="0.8" fill="none" />
        <path d="M26.4 7.6 C27.6 5.6 29 4.8 30.6 4.6" stroke="#fff" stroke-width="1.2" stroke-linecap="round" fill="none" opacity="0.6" />
        <Gem x={31} y={9.6} r={1.9} c={c} />
      </>
    ),
  },
};

/** Taban tipine özel eşya ikonu. `color` = nadirlik rengi (taş). */
export function ItemIcon({ base, color, size = 34 }: { base: ItemBaseId; color: string; size?: number }) {
  const a = ART[base];
  return (
    <svg class="item-icon" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" data-base={base}>
      <g transform={a.t}>
        {a.back ? (
          <>
            <g stroke={OL} stroke-width="3.2" stroke-linejoin="round">
              {a.back.sil()}
            </g>
            {a.back.sil()}
            {a.back.det()}
          </>
        ) : null}
        <g stroke={OL} stroke-width="3.2" stroke-linejoin="round">
          {a.sil()}
        </g>
        {a.sil()}
        {a.det(color)}
      </g>
    </svg>
  );
}

/** Stat ikonları (24×24, tek renk — renk CSS `.stat-ico.<stat>`). Yüzde varyantları düz statla aynı. */
const STAT_PATHS: Record<'hp' | 'atk' | 'def' | 'critRate' | 'critDmg' | 'atkSpeed', string> = {
  hp: 'M12 21s-7.5-4.6-9.5-9.3C1 8 3.3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.5 0 5.8 3.5 4.3 7.2C19.5 16.4 12 21 12 21z',
  atk: 'M19 3l-1.5 4.5L9 16l-1-1 8.5-8.5L21 5zM6.5 14.5l3 3-1.5 1.5-1-1-2.5 2.5-1-1L6 17l-1-1z',
  def: 'M12 2l8 3v6c0 5.3-3.4 9.4-8 11-4.6-1.6-8-5.7-8-11V5zm0 2.2L6 6.4V11c0 4.1 2.5 7.4 6 8.8z',
  critRate:
    'M11 2h2v3.1A7 7 0 0118.9 11H22v2h-3.1A7 7 0 0113 18.9V22h-2v-3.1A7 7 0 015.1 13H2v-2h3.1A7 7 0 0111 5.1zm1 5a5 5 0 100 10 5 5 0 000-10zm0 3a2 2 0 110 4 2 2 0 010-4z',
  critDmg: 'M12 1l2.4 6.3L21 5l-3 6 5 3-6.3 1.4L18 22l-6-3.6L6 22l1.3-6.6L1 14l5-3-3-6 6.6 2.3z',
  atkSpeed: 'M13 2L4 14h6l-1 8 9-12h-6z',
};

const STAT_ICON: Record<ItemStatId, keyof typeof STAT_PATHS> = {
  hp: 'hp',
  hpPct: 'hp',
  atk: 'atk',
  atkPct: 'atk',
  def: 'def',
  critRate: 'critRate',
  critDmg: 'critDmg',
  atkSpeed: 'atkSpeed',
};

export function StatIcon({ stat, size = 14 }: { stat: ItemStatId; size?: number }) {
  const k = STAT_ICON[stat];
  return (
    <svg class={`stat-ico ${k}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={STAT_PATHS[k]} fill="currentColor" fill-rule="evenodd" />
    </svg>
  );
}
