import type { DeliveryMode } from '../../adminProducts/model/adminProductTypes';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import type {
  ComparisonKey,
  DeliveryTest,
  DeliveryTestArmKey,
  DeliveryTestDifference,
  DeliveryTestReport,
  DeliveryTestState,
} from '../model/deliveryTestTypes';

/**
 * A/B sinovi qoidalari (FE-79, NRX-11). Hisob (ulushlar, farq, p-qiymat, hukm) — serverda (BE-102); bu yerda faqat
 * ko'rsatish: sinov tanlash, sahifa bo'linishi oldindan ko'rinishi, forma tekshiruvi va son yozuvi.
 */

export const DASH = '—';
const MINUS = '\u2212';
export const DELIVERY_MODES: readonly DeliveryMode[] = ['SEPARATE', 'PARTIAL', 'FREE'];
export const COMPARISON_KEYS: readonly ComparisonKey[] = ['confirmRate', 'saleRate', 'platformResultPerLead'];

/** To'xtatsa bo'ladigan holatlar (tugagan yoki to'xtatilgan — 409 `DELIVERY_TEST_CLOSED`). */
export const canStop = (state: DeliveryTestState) => state === 'SCHEDULED' || state === 'RUNNING';
/** «Qo'llash» — natija yopilgan (tugagan yoki to'xtatilgan) sinovda. */
export const isClosed = (state: DeliveryTestState) => state === 'FINISHED' || state === 'STOPPED';

/**
 * Yaratishda faol sahifalar ID tartibida navbat bilan A, B, A, … ga yoziladi (backend `create`): A — yarmi yuqoriga,
 * B — pastga. Guruhlar farqi ko'pi bilan 1.
 */
export function splitPreview(activePages: number): { a: number; b: number } {
  const n = Math.max(0, Math.floor(activePages));
  return { a: Math.ceil(n / 2), b: Math.floor(n / 2) };
}

/** Hisobot uchun sukut sinov: ishlayotgani, keyin rejalashtirilgani, bo'lmasa eng yangisi (ro'yxat yangisi oldin). */
export function pickDefaultTest(tests: readonly DeliveryTest[]): DeliveryTest | null {
  return tests.find((test) => test.state === 'RUNNING') ?? tests.find((test) => test.state === 'SCHEDULED') ?? tests[0] ?? null;
}

/** Hisobot holati: lid yo'q, «yetarli emas» (hech bir ko'rsatkich ishonchli emas) yoki kamida bittasida farq ishonchli. */
export type ReportOutcome = 'noLeads' | 'insufficient' | 'significant';

export function reportOutcome(report: DeliveryTestReport): ReportOutcome {
  if (report.arms.every((arm) => arm.leads === 0)) return 'noLeads';
  return COMPARISON_KEYS.some((key) => report.comparison[key].verdict === 'SIGNIFICANT') ? 'significant' : 'insufficient';
}

/** Ishonchli farqda qaysi guruh yaxshiroq: A − B > 0 — A, < 0 — B; farq yo'q yoki ishonchsiz — null. */
export function leader(difference: DeliveryTestDifference): DeliveryTestArmKey | null {
  if (difference.verdict !== 'SIGNIFICANT' || difference.difference === null || difference.difference === 0) return null;
  return difference.difference > 0 ? 'A' : 'B';
}

/** Kasrni vergul bilan: 81.8 → «81,8» (server 0.1 aniqlikda beradi — o'zgartirmasdan). */
const decimal = (value: number, digits: number) => formatMoney(Number(value.toFixed(digits)));
const sign = (value: number) => (value > 0 ? '+' : value < 0 ? MINUS : '');

/** Ulush foizda (server qiymati, 0.1 aniqlik): «50%», «81,8%»; yo'q — «—». */
export const shareText = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? `${decimal(value, 1)}%` : DASH);

/** So'mdagi butun son: «7 200», manfiy — haqiqiy minus. */
export const moneyText = (value: number | null | undefined) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DASH;
  const rounded = Math.round(value);
  return `${rounded < 0 ? MINUS : ''}${formatMoney(Math.abs(rounded))}`;
};

/**
 * Farq qiymati: ulushda (0..1) — foiz punktida, ko'pi bilan bitta kasr («+10», «−6,1»), natijada — so'mda («+1 200»,
 * «−340»). Ishora doim yoziladi (A − B).
 */
export function differenceText(key: ComparisonKey, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return DASH;
  if (key === 'platformResultPerLead') return `${sign(value)}${formatMoney(Math.abs(Math.round(value)))}`;
  const points = Math.round(value * 1000) / 10;
  return `${sign(points)}${decimal(Math.abs(points), 1)}`;
}

/** 95% oraliq: «+3,8 … +16,2»; chegaralardan biri yo'q — «—». */
export function intervalText(key: ComparisonKey, low: number | null, high: number | null): string {
  if (low === null || high === null) return DASH;
  return `${differenceText(key, low)} … ${differenceText(key, high)}`;
}

/** p-qiymat: «0,0015», juda kichigi — «< 0,0001»; yo'q — «—». */
export function pValueText(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return DASH;
  if (value < 0.0001) return '< 0,0001';
  return value.toFixed(4).replace('.', ',');
}

export type FormProblem = 'product' | 'sameModes' | 'startMissing' | 'endMissing' | 'endBeforeStart';

/**
 * Boshlash oynasi tekshiruvi (backend bilan bir xil): mahsulot tanlangan, rejimlar har xil, tugash boshlanishdan (va
 * hozirdan) keyin. O'tgan boshlanish vaqti — server uni hozirga suradi, shuning uchun solishtirishda hozir olinadi.
 */
export function formProblems(input: { productId: string; modeA: DeliveryMode | null; modeB: DeliveryMode | null; startsAt: string | null; endsAt: string | null; now: number }): FormProblem[] {
  const problems: FormProblem[] = [];
  if (!input.productId) problems.push('product');
  if (input.modeA && input.modeB && input.modeA === input.modeB) problems.push('sameModes');
  if (!input.startsAt) problems.push('startMissing');
  if (!input.endsAt) problems.push('endMissing');
  if (input.startsAt && input.endsAt) {
    const start = Math.max(Date.parse(input.startsAt), input.now);
    if (!(Date.parse(input.endsAt) > start)) problems.push('endBeforeStart');
  }
  return problems;
}

/** Davr kunlarda (yuqoriga): 14.01 00:00 → 28.01 00:00 — 14 kun. */
export function periodDays(startsAt: string, endsAt: string): number {
  const ms = Date.parse(endsAt) - Date.parse(startsAt);
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 86_400_000) : 0;
}

/** Guruh rejimi: `A` — modeA, `B` — modeB. */
export const armMode = (test: Pick<DeliveryTest, 'modeA' | 'modeB'>, arm: DeliveryTestArmKey): DeliveryMode => (arm === 'A' ? test.modeA : test.modeB);
