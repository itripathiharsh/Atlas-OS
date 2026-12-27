import React, { useId } from 'react';
import { CERT_H, CERT_W, fitText, initials, rosette, wave } from '../../lib/certificate';

export interface CertificateDetails {
  recipient: string;
  company: string;
  course: string;
  code: string;
  issuedAt: string;
  expiresAt?: string | null;
}

const INK = '#15110F';
const MUTED = '#75665A';
const GOLD = '#C2933F';
const SERIF = "'Instrument Serif', 'Iowan Old Style', Georgia, serif";
const SANS = "Geist, Inter, 'Segoe UI', system-ui, sans-serif";
const MID = CERT_W / 2;

// The engraving never changes, so it is drawn once.
const FRAME = 46;
const SEAL = 638;
const CREST = 114;

/** The paper's outline: straight sides with a scoop out of each corner. */
const scooped = (edge: number, radius: number) => {
  const k = FRAME + Math.sqrt(radius ** 2 - (edge - FRAME) ** 2);
  const [r, b] = [CERT_W - edge, CERT_H - edge];
  const arc = (x: number, y: number) => `A${radius} ${radius} 0 0 1 ${x} ${y}`;
  return `M${edge} ${k}${arc(k, edge)}H${CERT_W - k}${arc(r, k)}V${CERT_H - k}${arc(CERT_W - k, b)}H${k}${arc(edge, CERT_H - k)}Z`.replaceAll('0 0 1', '0 0 0');
};
const PAPER = scooped(FRAME, 42);
const LINE = scooped(FRAME + 11, 53);
const HAIRLINE = scooped(FRAME + 17, 59);

const TURNS = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
const BORDER = TURNS.map((s) => [
  wave(96, CERT_W - 96, FRAME / 2, 12, 33, s),
  wave(96, CERT_W - 96, CERT_H - FRAME / 2, 12, 33, s),
  wave(96, CERT_H - 96, FRAME / 2, 12, 21, s, true),
  wave(96, CERT_H - 96, CERT_W - FRAME / 2, 12, 21, s, true),
].join('')).join('');
const CORNERS = [[FRAME, FRAME], [CERT_W - FRAME, FRAME], [FRAME, CERT_H - FRAME], [CERT_W - FRAME, CERT_H - FRAME]]
  .map(([x, y]) => [...TURNS.map((t) => rosette(x, y, 30, 9, 0.3, t)), ...TURNS.map((t) => rosette(x, y, 11, 6, 0.3, t))].join('')).join('');
const WATERMARK = [0, 1, 2, 3, 4, 5].map((i) => rosette(MID, 410, 322, 24, 0.12, (i * Math.PI) / 3) + rosette(MID, 410, 232, 18, 0.14, (i * Math.PI) / 3)).join('');
const TEETH = rosette(MID, SEAL, 57, 34, 0.03);
const RAYS = Array.from({ length: 72 }, (_, i) => {
  const a = (i / 72) * Math.PI * 2;
  const at = (r: number) => `${(MID + r * Math.cos(a)).toFixed(1)} ${(SEAL + r * Math.sin(a)).toFixed(1)}`;
  return `M${at(17)}L${at(31)}`;
}).join('');
const STAR = `M${Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5 - Math.PI / 2;
  const r = i % 2 ? 6.6 : 16;
  return `${(MID + r * Math.cos(a)).toFixed(1)} ${(SEAL + r * Math.sin(a)).toFixed(1)}`;
}).join('L')}Z`;
/** Laurel leaves up both sides of the company crest. */
const LEAVES = [-1, 1].flatMap((side) => Array.from({ length: 8 }, (_, i) => {
  const a = ((72 - i * 17) * Math.PI) / 180;
  const [x, y] = [MID + side * 46 * Math.cos(a), CREST + 46 * Math.sin(a)];
  return { x, y, turn: side * (-(90 - (72 - i * 17)) + (i % 2 ? 24 : -24)) };
}));

const longDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/** The certificate itself. The customer's company gives it; the Atlas logo at the foot says what it runs on. */
export const CertificateArt = React.forwardRef<SVGSVGElement, CertificateDetails & { className?: string }>(
  ({ recipient, company, course, code, issuedAt, expiresAt, className }, ref) => {
    const id = useId().replace(/[^\w]/g, '');
    const u = (name: string) => `url(#${name}${id})`;
    const org = fitText(company, 31, 780, 1, 0.55);
    // Scripts such as Devanagari stand taller than Latin letters.
    const name = fitText(recipient, /[^\u0000-\u024F\u2000-\u206F]/.test(recipient) ? 62 : 82, 820, 1, 0.42);
    const title = fitText(course, 28, 780, 2, 0.53);
    const year = issuedAt.slice(0, 4);
    return (
      <svg ref={ref} className={className} viewBox={`0 0 ${CERT_W} ${CERT_H}`} xmlns="http://www.w3.org/2000/svg" role="img"
        aria-label={`Certificate: ${recipient} completed ${course}, issued by ${company} on ${longDate(issuedAt)}`} textAnchor="middle" fontFamily={SANS} fill={INK}>
        <defs>
          <linearGradient id={`foil${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#8F6120" /><stop offset=".22" stopColor="#D9AE5B" /><stop offset=".42" stopColor="#FBEBBB" /><stop offset=".58" stopColor="#C99A45" /><stop offset=".8" stopColor="#8A5B1B" /><stop offset="1" stopColor="#E0B868" />
          </linearGradient>
          <linearGradient id={`word${id}`} gradientUnits="userSpaceOnUse" x1={MID - 200} y1="230" x2={MID + 200} y2="330">
            <stop stopColor="#7A4E12" /><stop offset=".35" stopColor="#B07F2C" /><stop offset=".5" stopColor="#CFA14A" /><stop offset=".65" stopColor="#A87625" /><stop offset="1" stopColor="#6E4510" />
          </linearGradient>
          <linearGradient id={`ribbon${id}`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#8E3506" /><stop offset="1" stopColor="#D65A14" /></linearGradient>
          <radialGradient id={`paper${id}`} cx=".5" cy=".45" r=".72"><stop stopColor="#FFFEFA" /><stop offset=".6" stopColor="#FCF7EC" /><stop offset="1" stopColor="#F3E8D2" /></radialGradient>
          <radialGradient id={`disc${id}`} cx=".36" cy=".3" r=".8"><stop stopColor="#FFF4CF" /><stop offset=".45" stopColor="#DDB360" /><stop offset="1" stopColor="#8F6120" /></radialGradient>
          <linearGradient id={`tile${id}`} x1=".3" y1="0" x2=".7" y2="1"><stop stopColor="#26262C" /><stop offset="1" stopColor="#121214" /></linearGradient>
          <linearGradient id={`peak${id}`} x1="6" y1="6" x2="26" y2="27" gradientUnits="userSpaceOnUse"><stop stopColor="#FFB070" /><stop offset=".5" stopColor="#F26B1D" /><stop offset="1" stopColor="#E5487A" /></linearGradient>
          <path id={`ring${id}`} d={`M${MID - 38.6} ${SEAL}a38.6 38.6 0 0 1 77.2 0a38.6 38.6 0 0 1 -77.2 0`} />
        </defs>

        {/* Dark engraved frame around the paper */}
        <rect width={CERT_W} height={CERT_H} fill={INK} />
        <path d={BORDER} fill="none" stroke="#D3A44E" strokeWidth=".75" opacity=".8" />
        <path d={CORNERS} fill="none" stroke="#E3BC6C" strokeWidth=".8" />
        <rect x="5" y="5" width={CERT_W - 10} height={CERT_H - 10} fill="none" stroke={u('foil')} strokeWidth="1.6" />
        <path d={PAPER} fill={u('paper')} stroke={u('foil')} strokeWidth="3" />
        <path d={WATERMARK} fill="none" stroke={GOLD} strokeWidth=".6" opacity=".16" />
        <path d={LINE} fill="none" stroke={u('foil')} strokeWidth="1.8" />
        <path d={HAIRLINE} fill="none" stroke={GOLD} strokeWidth=".6" opacity=".8" />

        {/* The customer's company */}
        <g fill={GOLD}>
          {LEAVES.map((l, i) => <ellipse key={i} cx={l.x} cy={l.y} rx="3.1" ry="8" transform={`rotate(${l.turn} ${l.x} ${l.y})`} />)}
        </g>
        <circle cx={MID} cy={CREST} r="33" fill={INK} stroke={u('foil')} strokeWidth="2.4" /><circle cx={MID} cy={CREST} r="28" fill="none" stroke="#D3A44E" strokeWidth=".7" />
        <text x={MID} y={CREST + 10} fontFamily={SERIF} fontSize="29" fill="#F6E3AE">{initials(company)}</text>
        <text x={MID} y="197" fontSize={org.size} fontWeight="600" letterSpacing="-.2">{org.lines[0]}</text>

        <text x={MID} y="283" fontFamily={SERIF} fontSize="92" letterSpacing="-1.6" fill={u('word')}>Certificate</text>
        <text x={MID + 4} y="316" fontSize="16" fontWeight="500" letterSpacing="8" fill={INK}>OF COMPLETION</text>
        <path d={`M${MID - 262} 310.5H${MID - 128}M${MID + 128} 310.5H${MID + 262}`} stroke={GOLD} strokeWidth="1" />

        <text x={MID} y="357" fontSize="16" fill={MUTED}>Proudly presented to</text>
        <text x={MID} y="428" fontFamily={SERIF} fontStyle="italic" fontSize={name.size} letterSpacing="-.5">{name.lines[0]}</text>
        <g transform={`translate(${MID} 454)`} fill={GOLD}>
          <path d="M-230 0Q-110 -6 -14 0Q-110 2.6 -230 0ZM230 0Q110 -6 14 0Q110 2.6 230 0Z" /><path d="M0 -5.5L5.5 0L0 5.5L-5.5 0Z" />
        </g>
        <text x={MID} y="485" fontSize="16" fill={MUTED}>for successfully completing</text>
        {title.lines.map((line, i) => (
          <text key={line + i} x={MID} y={(title.lines.length > 1 ? 515 : 523) + i * 31} fontSize={title.lines.length > 1 ? Math.min(25, title.size) : title.size} fontWeight="600" letterSpacing="-.2">{line}</text>
        ))}

        {/* Date, medal, number */}
        <g fontSize="13" fill={MUTED}>
          <text x="270" y="644" fontSize="21" fontWeight="500" fill={INK}>{longDate(issuedAt)}</text>
          <path d="M150 661H390M798 661H1038" stroke={GOLD} strokeWidth=".9" opacity=".7" />
          <text x="270" y="684">{expiresAt ? `Date of issue. Valid until ${longDate(expiresAt)}` : 'Date of issue'}</text>
          <text x="918" y="644" fontSize="21" fontWeight="500" fill={INK}>{code}</text>
          <text x="918" y="684">Certificate number</text>
        </g>
        <path d={`M${MID - 30} ${SEAL + 30}L${MID - 52} ${SEAL + 80}L${MID - 34} ${SEAL + 74}L${MID - 24} ${SEAL + 90}L${MID - 2} ${SEAL + 40}ZM${MID + 30} ${SEAL + 30}L${MID + 52} ${SEAL + 80}L${MID + 34} ${SEAL + 74}L${MID + 24} ${SEAL + 90}L${MID + 2} ${SEAL + 40}Z`} fill={u('ribbon')} />
        <path d={TEETH} fill={u('foil')} stroke="#7A4E12" strokeWidth=".6" />
        <circle cx={MID} cy={SEAL} r="49" fill={INK} stroke="#7A4E12" strokeWidth=".6" />
        <text fontSize="9.6" fontWeight="600" fill="#F0D18A" textAnchor="start"><textPath href={`#ring${id}`} textLength="241" lengthAdjust="spacing">{`COMPLETED • ${year} • COMPLETED • ${year} • `}</textPath></text>
        <circle cx={MID} cy={SEAL} r="33" fill={u('disc')} stroke="#F6E3AE" strokeWidth=".8" />
        <path d={RAYS} stroke="#7A4E12" strokeWidth=".6" opacity=".45" />
        <path d={STAR} fill="#6E4510" transform="translate(0 1)" /><path d={STAR} fill={INK} />

        {/* The Atlas logo, as in the app */}
        <g transform={`translate(${MID - 88} 744)`}>
          <text x="0" y="17" textAnchor="start" fontSize="14" fill={MUTED}>Powered by</text>
          <rect x="84" y="-2" width="28" height="28" rx="8.5" fill={u('tile')} />
          <g transform="translate(90.2 4.2) scale(.4875)">
            <path d="M16 4.5 26.5 27h-5.1L16 14.6 10.6 27H5.5Z" fill={u('peak')} /><path d="M11.9 22.4h8.2" stroke="#121214" strokeWidth="2.2" strokeLinecap="round" />
          </g>
          <text x="120" y="20" textAnchor="start" fontSize="23" fontWeight="650" letterSpacing="-1.03">atlas</text>
        </g>
      </svg>
    );
  }
);
CertificateArt.displayName = 'CertificateArt';
