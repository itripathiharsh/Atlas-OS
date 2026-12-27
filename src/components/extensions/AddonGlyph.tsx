import React, { useId } from 'react';

/**
 * Logos for the eight built-in add-ons, drawn as SVG so they stay sharp at any size.
 * Each one is drawn on a 328 x 332 tile: copper and amber shapes on dark glass.
 */
export type BuiltInAddonId =
  | 'atlas_echo'
  | 'employee_onboarding'
  | 'document_intelligence'
  | 'performance_okrs'
  | 'payroll_expense_intel'
  | 'integration_hub'
  | 'people_intelligence'
  | 'atlas_learn';

/** Paints shared by every drawing, scoped per instance so gradient ids never clash. */
interface Paint {
  amber: string;
  copper: string;
  bronze: string;
  smoke: string;
  rim: string;
  fade: string;
  beam: string;
}

const INK = '#130E10';

const Person: React.FC<{ x: number; y: number; r: number; w: number; h: number; fill: string; edge: string }> = ({ x, y, r, w, h, fill, edge }) => (
  <g fill={fill} stroke={edge} strokeWidth={1.5}>
    <circle cx={x} cy={y} r={r} />
    <path d={`M${x - w / 2} ${y + r + 5 + h} C${x - w / 2} ${y + r + 5 + h * 0.3} ${x - w * 0.28} ${y + r + 5} ${x} ${y + r + 5} S${x + w / 2} ${y + r + 5 + h * 0.3} ${x + w / 2} ${y + r + 5 + h} Q${x + w / 2} ${y + r + 10 + h} ${x + w / 2 - 6} ${y + r + 10 + h} H${x - w / 2 + 6} Q${x - w / 2} ${y + r + 10 + h} ${x - w / 2} ${y + r + 5 + h}Z`} />
  </g>
);

const Coins: React.FC<{ x: number; y: number; rx: number; count: number; p: Paint }> = ({ x, y, rx, count, p }) => (
  <g>
    {Array.from({ length: count }, (_, i) => count - 1 - i).map((i) => {
      const top = y + i * 31;
      return (
        <g key={i}>
          <path d={`M${x - rx} ${top} v20 a${rx} 11 0 0 0 ${rx * 2} 0 v-20Z`} fill={p.bronze} />
          <path d={`M${x - rx} ${top + 24} a${rx} 11 0 0 0 ${rx * 2} 0`} fill="none" stroke={INK} strokeWidth={6} />
          <ellipse cx={x} cy={top} rx={rx} ry={11} fill={p.copper} stroke={p.rim} strokeWidth={1.5} />
        </g>
      );
    })}
  </g>
);

const Slab: React.FC<{ y: number; fill: string; side: string; rim: string }> = ({ y, fill, side, rim }) => (
  <g transform={`translate(0 ${y})`}>
    <path d="M69 128 V137 Q69 142 75 146 L159 199 Q169 205 179 199 L263 146 Q269 142 269 137 V128Z" fill={side} />
    <path d="M75 125 L159 73 Q169 67 179 73 L263 125 Q273 132 263 139 L179 191 Q169 197 159 191 L75 139 Q65 132 75 125Z" fill={fill} stroke={rim} strokeWidth={2} />
  </g>
);

const DRAWINGS: Record<BuiltInAddonId, (p: Paint) => React.ReactNode> = {
  // The Atlas peak with a spark
  atlas_echo: (p) => (
    <>
      <path d="M193 92 L236 164 L206 190 L168 116Z" fill={p.fade} />
      <path d="M51 246 L139 95 Q149 78 167 78 Q186 78 198 98 Q184 98 174 114 L99 250 Q93 261 81 261 H59 Q43 261 51 246Z" fill={p.amber} stroke={p.rim} strokeWidth={2} />
      <path d="M228 146 C232 180 240 187 273 192 C240 197 232 204 228 239 C224 204 216 197 183 192 C216 187 224 180 228 146Z" fill="#FFA63A" />
      <path d="M228 146 C232 180 240 187 273 192 H183 C216 187 224 180 228 146Z" fill="#FFC36B" opacity={0.55} />
    </>
  ),
  // An ID badge on its clip
  employee_onboarding: (p) => (
    <>
      <rect x={54} y={112} width={150} height={169} rx={16} fill={p.smoke} stroke="#6B5550" strokeWidth={2} />
      <path d="M129 87 H254 Q274 87 270 107 L240 255 Q236 272 218 272 H93 Q73 272 77 252 L108 104 Q112 87 129 87Z" fill="#2B2226" stroke={p.amber} strokeWidth={5} />
      <path d="M167 57 H193 Q204 57 202 68 L196 101 Q194 111 184 111 H164 Q153 111 155 100 L159 65 Q160 57 167 57Z" fill={p.amber} stroke={p.rim} strokeWidth={2} />
      <path d="M176 72 h8 q4 0 3 5 l-3 17 q-1 4 -5 4 h-6 q-4 0 -3 -5 l2 -17 q1 -4 4 -4Z" fill={INK} />
      <Person x={178} y={157} r={21} w={78} h={34} fill="#FF9D35" edge="none" />
    </>
  ),
  // A document under a scan line
  document_intelligence: (p) => (
    <>
      <path d="M107 65 H201 L252 115 V255 Q252 271 236 271 H108 Q92 271 92 255 V80 Q92 65 107 65Z" fill={p.smoke} stroke="#7A625B" strokeWidth={2} />
      <path d="M201 65 L252 115 H212 Q201 115 201 104Z" fill={p.amber} />
      <g stroke="#C08A66" strokeWidth={9} strokeLinecap="round">
        <path d="M122 121 H181 M122 150 H218 M122 179 H183" />
      </g>
      <g fill="none" stroke="#FF9D35" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M67 189 V176 Q67 166 77 166 H86 M67 239 V253 Q67 263 77 263 H86 M247 166 H256 Q266 166 266 176 V189 M247 263 H256 Q266 263 266 253 V239" />
      </g>
      <ellipse cx={172} cy={210} rx={118} ry={17} fill={p.beam} />
      <rect x={104} y={206} width={136} height={7} rx={3.5} fill="#FFC46E" />
    </>
  ),
  // An arrow in the bullseye
  performance_okrs: (p) => (
    <>
      <circle cx={158} cy={174} r={85} fill="none" stroke={p.copper} strokeWidth={24} />
      <circle cx={158} cy={174} r={97} fill="none" stroke={p.rim} strokeWidth={2} />
      <circle cx={158} cy={174} r={44} fill="none" stroke={p.amber} strokeWidth={20} />
      <path d="M158 174 L240 94" stroke={INK} strokeWidth={20} strokeLinecap="round" />
      <circle cx={158} cy={174} r={14} fill="#FF9D35" />
      <path d="M158 174 L238 96" stroke="#FFA63A" strokeWidth={10} strokeLinecap="round" />
      <path d="M227 106 L228 84 Q228 80 231 77 L250 59 Q254 56 255 61 L258 77 L274 80 Q279 81 275 85 L256 104 Q253 107 249 107Z" fill={p.amber} stroke={p.rim} strokeWidth={1.5} strokeLinejoin="round" />
    </>
  ),
  // A rupee payslip with coins
  payroll_expense_intel: (p) => (
    <>
      <path d="M232 81 H258 Q283 81 283 108 V122 H254 V108 Q254 88 232 81Z" fill={p.bronze} />
      <path d="M152 81 H236 Q254 84 254 108 V251 L243 243 L231 251 L219 243 L207 251 L195 243 L183 251 L133 243 V101 Q133 81 152 81Z" fill={p.copper} stroke={p.rim} strokeWidth={2} />
      <g fill="none" stroke={INK} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round">
        <path d="M162 122 H224 M162 146 H224 M176 122 C214 122 214 170 178 170 H170 L204 200" />
      </g>
      <Coins x={95} y={168} rx={43} count={3} p={p} />
      <Coins x={152} y={228} rx={40} count={2} p={p} />
    </>
  ),
  // Stacked layers joined by a link
  integration_hub: (p) => (
    <>
      <Slab y={82} fill={p.smoke} side="#8A5A3C" rim="#8A6A5E" />
      <Slab y={42} fill={p.copper} side="#FF9A3C" rim="#FFB463" />
      <Slab y={0} fill="#33292D" side="#A8683C" rim="#9A7466" />
      <g fill="none" stroke="#FF9D35" strokeWidth={9} strokeLinecap="round" transform="translate(172 128) rotate(-30)">
        <path d="M-6 -12 H-26 a12 12 0 0 0 0 24 H-10 M6 12 H26 a12 12 0 0 0 0 -24 H10 M-13 0 H13" />
      </g>
    </>
  ),
  // A team in front of a rising chart
  people_intelligence: (p) => (
    <>
      <g fill={p.bronze} stroke={p.rim} strokeWidth={1.5}>
        <rect x={106} y={122} width={36} height={90} rx={4} />
        <rect x={156} y={89} width={37} height={123} rx={4} />
        <rect x={207} y={65} width={37} height={150} rx={4} />
      </g>
      <Person x={95} y={184} r={21} w={83} h={40} fill={p.copper} edge={p.rim} />
      <Person x={230} y={184} r={21} w={83} h={40} fill={p.copper} edge={p.rim} />
      <circle cx={162} cy={162} r={31} fill={INK} />
      <Person x={162} y={162} r={26} w={108} h={57} fill={p.copper} edge="#FFB463" />
    </>
  ),
  // A graduation cap
  atlas_learn: (p) => (
    <>
      <path d="M91 158 H236 V221 Q236 228 229 231 L171 252 Q163 254 155 252 L98 231 Q91 228 91 221Z" fill={p.bronze} stroke="#7A5644" strokeWidth={2} />
      <path d="M91 163 L163 200 L236 163 V178 L171 210 Q163 214 155 210 L91 178Z" fill={INK} opacity={0.55} />
      <path d="M51 133 L155 81 Q163 77 171 81 L276 133 Q284 137 276 142 L171 193 Q163 197 155 193 L51 142 Q43 137 51 133Z" fill={p.copper} stroke={p.rim} strokeWidth={2.5} />
      <path d="M262 149 V197" stroke="#E8893A" strokeWidth={6} strokeLinecap="round" />
      <circle cx={262} cy={202} r={7.5} fill="#FFA63A" />
      <path d="M256 210 H268 L274 232 Q275 237 270 237 H254 Q249 237 250 232Z" fill={p.amber} />
    </>
  ),
};

export const hasAddonGlyph = (id: string): id is BuiltInAddonId => Object.prototype.hasOwnProperty.call(DRAWINGS, id);

interface AddonGlyphProps {
  id: BuiltInAddonId;
  size?: number;
  /** Draw only the symbol, without the glass tile. For small sizes such as navigation rows. */
  bare?: boolean;
}

export const AddonGlyph: React.FC<AddonGlyphProps> = ({ id, size = 52, bare = false }) => {
  const uid = useId().replace(/\W/g, '');
  const ref = (name: string) => `url(#${uid}-${name})`;
  const paint: Paint = {
    amber: ref('amber'), copper: ref('copper'), bronze: ref('bronze'), smoke: ref('smoke'), rim: ref('rim'), fade: ref('fade'), beam: ref('beam'),
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox={bare ? '36 40 256 256' : '0 0 328 332'}
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={`${uid}-amber`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D98A55" /><stop offset="0.55" stopColor="#F0913F" /><stop offset="1" stopColor="#FFA23A" />
        </linearGradient>
        <linearGradient id={`${uid}-copper`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F0A060" /><stop offset="0.5" stopColor="#B27451" /><stop offset="1" stopColor="#7E5443" />
        </linearGradient>
        <linearGradient id={`${uid}-bronze`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#C07A4C" /><stop offset="1" stopColor="#5B3D33" />
        </linearGradient>
        <linearGradient id={`${uid}-smoke`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#433539" /><stop offset="1" stopColor="#211A1E" />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFC78E" /><stop offset="1" stopColor="#FFA04A" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id={`${uid}-fade`} gradientUnits="userSpaceOnUse" x1="180" y1="95" x2="222" y2="180">
          <stop offset="0" stopColor="#B0683B" /><stop offset="1" stopColor="#5B3D3A" stopOpacity="0.1" />
        </linearGradient>
        <radialGradient id={`${uid}-beam`}>
          <stop offset="0" stopColor="#FF9A2E" stopOpacity="0.75" /><stop offset="1" stopColor="#FF9A2E" stopOpacity="0" />
        </radialGradient>
        {!bare && (
          <>
            <linearGradient id={`${uid}-glass`} x1="0" y1="0" x2="0.6" y2="1">
              <stop offset="0" stopColor="#241B1E" /><stop offset="0.4" stopColor="#0D0B0E" /><stop offset="1" stopColor="#17100F" />
            </linearGradient>
            <linearGradient id={`${uid}-edge`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#A9765A" /><stop offset="0.5" stopColor="#4D4044" /><stop offset="1" stopColor="#F08A34" />
            </linearGradient>
            <radialGradient id={`${uid}-glow`} gradientUnits="userSpaceOnUse" cx="282" cy="332" r="150">
              <stop offset="0" stopColor="#FF8A2B" stopOpacity="0.42" /><stop offset="1" stopColor="#FF8A2B" stopOpacity="0" />
            </radialGradient>
          </>
        )}
      </defs>
      {!bare && (
        <>
          <rect x={2} y={2} width={324} height={328} rx={74} fill={ref('glass')} />
          <path d="M150 330 C222 318 296 270 326 200 V256 A74 74 0 0 1 252 330Z" fill={ref('glow')} />
          <path d="M190 321 C246 302 296 262 322 208" stroke="#FFA04A" strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
          <rect x={2} y={2} width={324} height={328} rx={74} stroke={ref('edge')} strokeWidth={4} />
        </>
      )}
      {DRAWINGS[id](paint)}
    </svg>
  );
};
