/**
 * India-first locale helpers: INR formatting with lakh/crore grouping,
 * IST-aware greetings, and the gazetted holiday calendar.
 */

const inrFull = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const numIN = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

/** ₹1,23,456 */
export function formatINR(value: number): string {
  return inrFull.format(Math.round(value || 0));
}

/** Compact Indian notation: ₹4.2 L, ₹1.8 Cr, ₹92K */
export function formatINRCompact(value: number): string {
  const v = Math.abs(value || 0);
  const sign = value < 0 ? '-' : '';
  if (v >= 1_00_00_000) return `${sign}₹${numIN.format(v / 1_00_00_000)} Cr`;
  if (v >= 1_00_000) return `${sign}₹${numIN.format(v / 1_00_000)} L`;
  if (v >= 1_000) return `${sign}₹${numIN.format(v / 1_000)}K`;
  return `${sign}₹${numIN.format(v)}`;
}

export function formatNumberIN(value: number): string {
  return numIN.format(value || 0);
}

/** Time-of-day greeting in IST. */
export function greetingIST(date = new Date()): string {
  const h = Number(
    new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(date)
  );
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatDateIN(iso: string | Date, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-IN', opts).format(d);
}

export interface IndianHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  type: 'national' | 'gazetted' | 'restricted';
  emoji: string;
}

/** Central Government gazetted & restricted holidays (2026–2027, indicative). */
export const INDIAN_HOLIDAYS: IndianHoliday[] = [
  { date: '2026-01-26', name: 'Republic Day', type: 'national', emoji: '🇮🇳' },
  { date: '2026-03-04', name: 'Holi', type: 'gazetted', emoji: '🎨' },
  { date: '2026-03-21', name: 'Id-ul-Fitr', type: 'gazetted', emoji: '🌙' },
  { date: '2026-03-26', name: 'Ram Navami', type: 'gazetted', emoji: '🪔' },
  { date: '2026-04-03', name: 'Good Friday', type: 'gazetted', emoji: '✝️' },
  { date: '2026-05-01', name: 'Buddha Purnima', type: 'gazetted', emoji: '☸️' },
  { date: '2026-08-15', name: 'Independence Day', type: 'national', emoji: '🇮🇳' },
  { date: '2026-08-28', name: 'Raksha Bandhan', type: 'restricted', emoji: '🧵' },
  { date: '2026-09-04', name: 'Janmashtami', type: 'gazetted', emoji: '🦚' },
  { date: '2026-09-14', name: 'Ganesh Chaturthi', type: 'restricted', emoji: '🐘' },
  { date: '2026-10-02', name: 'Gandhi Jayanti', type: 'national', emoji: '🇮🇳' },
  { date: '2026-10-20', name: 'Dussehra', type: 'gazetted', emoji: '🏹' },
  { date: '2026-11-08', name: 'Diwali', type: 'gazetted', emoji: '🪔' },
  { date: '2026-11-24', name: 'Guru Nanak Jayanti', type: 'gazetted', emoji: '🙏' },
  { date: '2026-12-25', name: 'Christmas', type: 'gazetted', emoji: '🎄' },
  { date: '2027-01-14', name: 'Makar Sankranti / Pongal', type: 'restricted', emoji: '🪁' },
  { date: '2027-01-26', name: 'Republic Day', type: 'national', emoji: '🇮🇳' },
  { date: '2027-03-10', name: 'Id-ul-Fitr', type: 'gazetted', emoji: '🌙' },
  { date: '2027-03-22', name: 'Holi', type: 'gazetted', emoji: '🎨' },
  { date: '2027-08-15', name: 'Independence Day', type: 'national', emoji: '🇮🇳' },
];

export function upcomingHolidays(from = new Date(), count = 3): (IndianHoliday & { daysAway: number })[] {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  return INDIAN_HOLIDAYS.map((h) => {
    const [y, m, d] = h.date.split('-').map(Number);
    const t = new Date(y, m - 1, d).getTime();
    return { ...h, daysAway: Math.round((t - start) / 86_400_000) };
  })
    .filter((h) => h.daysAway >= 0)
    .slice(0, count);
}

/** Indian financial year label for a date, e.g. "FY 2026–27". */
export function financialYear(date = new Date()): string {
  const y = date.getFullYear();
  const start = date.getMonth() >= 3 ? y : y - 1;
  return `FY ${start}–${String(start + 1).slice(-2)}`;
}
