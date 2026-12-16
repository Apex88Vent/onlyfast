import { useId } from 'react';
import {
  OFFROAD_TERRAINS, type OffroadTerrainFeedback, type OffroadTerrainId, type TerrainRating,
} from '@/lib/offroadTerrainFeedback';

export const TERRAIN_RATING_STYLES: Record<TerrainRating, { label: string; stroke: string; fill: string; text: string }> = {
  not_set: { label: 'Not Set', stroke: '#94A3B8', fill: '#E7ECF1', text: '#475569' },
  good: { label: 'Good', stroke: '#16A34A', fill: '#DCFCE7', text: '#166534' },
  needs_improvement: { label: 'Needs Improvement', stroke: '#CA8A04', fill: '#FEF3C7', text: '#854D0E' },
  poor: { label: 'Poor', stroke: '#DC2626', fill: '#FEE2E2', text: '#991B1B' },
};

// Each profile uses local coordinates from x=0 through x=144. Adjacent edges share a height.
const profiles: Record<OffroadTerrainId, { surface: string; detail: string }> = {
  sand_whoops: {
    surface: 'M0 62 C9 62 12 35 23 35 S37 66 49 66 S63 30 75 30 S91 66 103 66 S119 39 131 39 Q139 42 144 63',
    detail: 'M8 81 Q24 62 39 80 M52 88 Q76 64 93 86 M110 86 Q128 68 138 83 M16 98 H33 M64 98 H90 M116 99 H130',
  },
  hardpack: {
    surface: 'M0 63 C23 63 35 59 56 61 S88 63 105 62 S126 63 144 65',
    detail: 'M7 73 H48 M61 73 H94 M102 74 H137 M19 84 H63 M73 86 H114 M4 93 H30 M43 94 H86 M97 95 H139',
  },
  g_outs: {
    surface: 'M0 65 C17 65 27 42 42 42 C60 42 56 101 80 102 C101 103 104 46 123 46 Q135 46 144 58',
    detail: 'M6 78 Q28 55 39 57 Q48 59 52 75 M16 88 Q32 72 43 73 M111 81 Q121 58 137 65 M121 88 L132 80 M65 109 H88',
  },
  graded_road: {
    surface: 'M0 58 C24 58 43 53 66 55 S116 59 144 60',
    detail: 'M7 67 Q47 63 69 65 T138 70 M8 74 Q47 69 68 72 T139 77 M19 92 H45 M57 93 H84 M98 94 H126',
  },
  silt: {
    surface: 'M0 60 C16 61 31 50 50 53 S75 66 93 65 S124 57 144 66',
    detail: 'M5 81 Q29 71 51 78 T90 83 M65 95 Q95 102 124 87 M98 74 Q120 67 139 77 M20 64 h1 M34 69 h1 M47 62 h1 M51 70 h1 M67 82 h1 M124 78 h1 M132 89 h1 M28 89 h1 M42 97 h1',
  },
  rock_wash: {
    surface: 'M0 66 L9 57 L17 49 L27 62 L36 61 L45 72 L54 53 L65 48 L76 65 L84 60 L94 75 L108 57 L118 62 L128 48 L138 63 L144 64',
    detail: 'M7 82 L14 68 L25 69 L31 81 Z M40 98 L50 81 L63 83 L67 97 Z M58 67 L64 57 L73 68 Z M76 87 L83 72 L96 87 Z M99 98 L107 80 L120 84 L124 98 Z M125 70 L132 60 L139 72 Z',
  },
  technical: {
    surface: 'M0 64 L9 60 L21 65 L34 89 L45 89 L58 64 L67 63 L68 44 L91 44 L96 29 L114 29 L117 52 L128 53 L137 44 L144 50',
    detail: 'M6 77 L22 83 L32 97 H48 M30 107 H51 L62 86 M62 75 H79 L81 56 H98 M76 95 L96 71 L110 71 L122 85 L140 74 M100 52 L105 40 H110 M86 105 H124',
  },
};

export default function OffroadTerrainCourse({ feedback, activeId, onCycle }: {
  feedback: OffroadTerrainFeedback;
  activeId: OffroadTerrainId;
  onCycle: (id: OffroadTerrainId) => void;
}) {
  const gridId = useId();

  return <div role="region" aria-label="Scrollable terrain course" tabIndex={0}
    className="overflow-x-auto overscroll-x-contain rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] focus-visible:outline-[#00A8E8]">
    <div className="relative min-w-[896px]">
      <svg viewBox="0 0 1008 122" className="pointer-events-none absolute inset-x-0 top-0 w-full" aria-hidden="true">
        <defs>
          <pattern id={gridId} width="18" height="18" patternUnits="userSpaceOnUse">
            <path d="M18 0H0V18" fill="none" stroke="#CFDDE7" strokeWidth="0.65" />
          </pattern>
        </defs>
        <path d="M0 0H1008V122H0Z" fill={`url(#${gridId})`} />
        {OFFROAD_TERRAINS.map(({ id }, index) => {
          const { surface, detail } = profiles[id];
          const { fill, stroke } = TERRAIN_RATING_STYLES[feedback[id]?.rating ?? 'not_set'];
          return <g key={id} transform={`translate(${index * 144} 0)`} data-terrain={id}>
            <path data-terrain-ground d={`${surface} V118 H0 Z`} fill={fill} />
            <path d={detail} fill="none" stroke={stroke} strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" opacity="0.45" />
            <path data-terrain-outline d={surface} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" />
          </g>;
        })}
        <path d="M0 118H1008" fill="none" stroke="#CBD5E1" />
      </svg>
      <div className="relative grid grid-cols-7">
        {OFFROAD_TERRAINS.map(({ id, label }) => {
          const { label: rating, text, fill } = TERRAIN_RATING_STYLES[feedback[id]?.rating ?? 'not_set'];
          return <button type="button" key={id} aria-label={`${label}: ${rating}`} aria-current={id === activeId ? 'true' : undefined}
            onClick={() => onCycle(id)} className="group min-w-0 border-r border-[#D8E0E7]/80 last:border-r-0 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#00A8E8]">
            <span className="block aspect-[144/122]" aria-hidden="true" />
            <span className="block min-h-[3.75rem] space-y-1 border-b-[3px] border-transparent px-1.5 py-2 text-center text-xs leading-snug text-[#1A1B23] group-hover:bg-white group-aria-[current=true]:border-[#00A8E8] group-aria-[current=true]:bg-white">
              <span className="block font-bold">{label}</span>
              <span className="inline-block rounded px-1.5 py-0.5 font-semibold" style={{ backgroundColor: fill, color: text }}>{rating}</span>
            </span>
          </button>;
        })}
      </div>
    </div>
  </div>;
}
