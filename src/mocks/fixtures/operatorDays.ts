import { addDays } from '../utils';
import { mockOperatorStats } from './staff';
import type { MockAccount } from './users';

/**
 * Operator kunlari — «Statistikam» (operator-statistikam), nazoratchi operator profili (FE-21) va nazoratchi «Operatorlar»
 * (FE-11) «Oxirgi 7 kun» qatori bir xil kunlardan hisoblanadi: bitta operator, bitta davr — bitta raqam.
 */
const MINUTE = 60_000;

type DaySeed = [attempts: number, confirmed: number, valid: number, median: number, received: number, refused: number] | null;

/** Kunlar: 0 — bugun, 1 — kecha …; null — dam olish. Bugungi qator `mockOperatorStats` («Bugun» KPI) bilan bir xil. */
const DAY_SEEDS: Record<string, DaySeed[]> = {
  'U-0003': [[38, 9, 22, 4, 0, 0], [73, 18, 40, 4, 0, 0], [69, 16, 38, 5, 0, 0], [76, 19, 41, 4, 3, 1], null, [64, 15, 36, 6, 6, 3], [71, 17, 39, 5, 9, 3]],
  'U-1062': [[31, 8, 17, 4, 0, 0], [62, 15, 33, 4, 0, 0], [58, 14, 31, 4, 0, 0], [60, 15, 32, 5, 2, 2], [55, 12, 28, 4, 3, 2], [50, 12, 26, 4, 3, 2], [46, 12, 24, 5, 3, 2]],
};
/** Davr jami medianasi (kunlik medianalardan emas — backend butun davr bo'yicha hisoblaydi). */
const PERIOD_MEDIAN: Record<string, number> = { 'U-0003': 5, 'U-1062': 4 };
/** Jamoa rad foizi (7 kun): oldi / olmadi. */
const TEAM_PERIOD = { last: { received: 172, refused: 72 }, previous: { received: 181, refused: 63 } };

const ZERO: DaySeed = [0, 0, 0, 0, 0, 0];

/** `total` ni `parts` kunga teng bo'lish: qoldiq birinchi kunlarga bittadan. */
const spread = (total: number, parts: number, index: number) => Math.floor(total / parts) + (index < total % parts ? 1 : 0);

/**
 * Kun: dizayn qatorlari bo'lsa — shular. Boshqalarga — «Bugun» (`mockOperatorStats(id, false)`) va «Oxirgi 7 kun»
 * (`mockOperatorStats(id, true)`) dan: bugun — «Bugun» qatori, qolgani 6 kunga bo'linadi, yakunlanganlar (oldi = sotildi,
 * olmadi = jo'natildi − sotildi) 3 kundan oldingi 4 kunga. Shunda 7 kun jami nazoratchi «Operatorlar» qatori bilan teng.
 */
function daySeed(account: MockAccount, offset: number): DaySeed {
  const day = offset % 7;
  const seeds = DAY_SEEDS[account.id];
  if (seeds) return seeds[day];
  if (account.staff?.lastLoginAt === null) return ZERO;
  const today = mockOperatorStats(account.id, false);
  const week = mockOperatorStats(account.id, true);
  if (!week) return ZERO;
  if (day === 0) return today ? [today.attempts, today.confirmed, today.valid, today.firstCallMedianMinutes, 0, 0] : ZERO;
  const rest = (key: 'attempts' | 'confirmed' | 'valid') => spread(week[key] - (today?.[key] ?? 0), 6, day - 1);
  const sold = week.sold ?? 0;
  const closed = (total: number) => (day >= 3 ? spread(total, 4, day - 3) : 0);
  return [rest('attempts'), rest('confirmed'), rest('valid'), week.firstCallMedianMinutes, closed(sold), closed((week.shipped ?? 0) - sold)];
}

export interface MockDay {
  date: string;
  workday: boolean;
  attempts: number;
  confirmed: number;
  valid: number;
  firstCallMedianMinutes: number | null;
  received: number;
  refused: number;
}

/** Operatorning davri (kunlar va jami) — «Statistikam», operator profili va nazoratchi «Operatorlar» shu yerdan. */
export function periodOf(account: MockAccount, from: string, to: string, today: string) {
  const days: MockDay[] = [];
  for (let date = to; date >= from; date = addDays(date, -1)) {
    const offset = Math.round((Date.parse(today) - Date.parse(date)) / (24 * 60 * MINUTE));
    if (offset < 0) continue;
    const seed = daySeed(account, offset);
    days.push(seed
      ? { date, workday: true, attempts: seed[0], confirmed: seed[1], valid: seed[2], firstCallMedianMinutes: seed[0] ? seed[3] : null, received: seed[4], refused: seed[5] }
      : { date, workday: false, attempts: 0, confirmed: 0, valid: 0, firstCallMedianMinutes: null, received: 0, refused: 0 });
  }
  const sum = (key: 'attempts' | 'confirmed' | 'valid' | 'received' | 'refused') => days.reduce((acc, day) => acc + day[key], 0);
  const medians = days.map((day) => day.firstCallMedianMinutes).filter((value) => value !== null).sort((a, b) => a - b);
  const median = PERIOD_MEDIAN[account.id] ?? (medians.length ? medians[Math.floor(medians.length / 2)] : null);
  const total = { attempts: sum('attempts'), confirmed: sum('confirmed'), valid: sum('valid'), firstCallMedianMinutes: median, received: sum('received'), refused: sum('refused'), open: 0 };
  total.open = Math.max(0, total.confirmed - total.received - total.refused);
  return { from, to, days, total, team: to === today ? TEAM_PERIOD.last : TEAM_PERIOD.previous };
}

/** Backend foizi (`offer-math.ts` `percent`): `Math.round(part * 100 / whole)`, maxraj 0 — null. */
export const mockPercent = (part: number, whole: number) => (whole > 0 ? Math.round((part * 100) / whole) : null);
