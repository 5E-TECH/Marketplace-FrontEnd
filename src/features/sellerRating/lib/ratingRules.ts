import { DEFAULT_THRESHOLDS, WARNING_DAYS, measureViews } from '../../sellerQuality/lib/sellerQualityLogic';
import type { QualityRules, SellerMeasure, SellerOverview } from '../../sellerQuality/model/sellerQualityTypes';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import {
  RATING_LEVELS,
  RATING_SANCTION_FILTERS,
  RATING_SORTS,
  type AdminRatingRow,
  type Maybe,
  type RatingDay,
  type RatingLevel,
  type RatingRules,
  type RatingSanction,
  type RatingSanctionFilter,
  type RatingSort,
  type SellerRating,
} from '../model/ratingTypes';

/**
 * Sifat reytingi qoidalari (FE-58): sahifa holati, ta'sir (BE-66 choralaridan), grafik kunlari va admin filtrlari.
 * Reyting serverda hisoblanadi (BE-83) — bu yerda faqat ko'rinish: qaysi holat, qaysi ko'rsatkich past, muddat.
 */

const DAY = 86_400_000;

/**
 * Kunlik hisob vaqti (Toshkent): backend jarayoni har kuni 00:40 da kechagi kunni hisoblaydi
 * (`affiliate-quality-rating.scheduler.ts`). API bu vaqtni bermaydi — ekranda shu doimiy.
 */
export const RATING_CALC_TIME = '00:40';

/** Server javobi kelmaguncha chegaralar — firibgarlik sozlamasi sukuti; sotilish chegarasi sukut bo'yicha yo'q. */
export const DEFAULT_RATING_RULES: RatingRules = {
  windowDays: DEFAULT_THRESHOLDS.windowDays,
  minLeads: DEFAULT_THRESHOLDS.minLeads,
  validPercent: DEFAULT_THRESHOLDS.validPercent,
  confirmPercent: DEFAULT_THRESHOLDS.confirmPercent,
  salePercent: null,
};

/** Ekrandagi chegaralar: `GET /affiliate/quality` qoidalari; kelmasa — BE-66 qoidalari va sukut. */
export function ratingRulesOf(rating: SellerRating | null | undefined, quality: QualityRules | null | undefined): RatingRules {
  if (rating) return rating.quality.rules;
  return { ...DEFAULT_RATING_RULES, ...(quality ?? {}), salePercent: DEFAULT_RATING_RULES.salePercent };
}

export type RatingMetric = 'valid' | 'confirm' | 'sale';
export const RATING_METRICS: readonly RatingMetric[] = ['valid', 'confirm', 'sale'];

const REASON_OF: Record<RatingMetric, RatingDay['lowReasons'][number]> = { valid: 'VALID', confirm: 'CONFIRM', sale: 'SALE' };

/** Ko'rsatkich qiymati. */
export function metricOf(day: Pick<RatingDay, 'validRate' | 'confirmRate' | 'saleRate'>, metric: RatingMetric): number | null {
  return metric === 'valid' ? day.validRate : metric === 'confirm' ? day.confirmRate : day.saleRate;
}

/** Chegara; sotilish chegarasi sozlanmagan (0) — `null`. */
export function thresholdOf(rules: RatingRules, metric: RatingMetric): number | null {
  return metric === 'valid' ? rules.validPercent : metric === 'confirm' ? rules.confirmPercent : rules.salePercent;
}

/** Shu ko'rsatkich chegaradan past — server `lowReasons` bo'yicha (hisob qoidasi serverda). */
export const isLow = (day: Pick<RatingDay, 'lowReasons'>, metric: RatingMetric) => day.lowReasons.includes(REASON_OF[metric]);

// ── Ta'sir (BE-66 choralari) ──

export interface EffectWarning {
  since: string;
  /** Ogohlantirish shu kungacha «amalda» (backend `ADMIN_SELLER_WARNING_DAYS` — 30 kun). */
  until: string;
  reason: string | null;
  measureId: string | null;
  streamCode: string | null;
}

export interface EffectHold {
  count: number;
  amount: number;
  since: string;
  /** Eng eski ushlash shu kungacha (haqni ushlab turish muddati — sozlama, sotuvchiga sukut 30 kun). */
  until: string;
  reason: string | null;
  measureId: string | null;
}

export interface EffectStopped {
  streamId: string;
  code: string;
  since: string | null;
  reason: string | null;
  measureId: string | null;
  by: 'ADMIN' | 'FRAUD' | null;
}

export interface EffectBlock {
  since: string;
  reason: string;
  measureId: string;
}

export interface RatingEffect {
  warning: EffectWarning | null;
  hold: EffectHold | null;
  stopped: EffectStopped[];
  block: EffectBlock | null;
}

export const NO_EFFECT: RatingEffect = { warning: null, hold: null, stopped: [], block: null };

const plusDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY).toISOString();
const byNewest = (a: SellerMeasure, b: SellerMeasure) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || Number(b.id) - Number(a.id);

/**
 * Hozirgi ta'sir: amaldagi ogohlantirish (30 kun ichida, keyingi qadam bilan almashmagan), ushlangan haq (server
 * `heldFees`), to'xtatilgan sahifalar (sabab — oxirgi «Sahifa to‘xtatildi» chorasi) va blok. Choralar ro'yxati kelmasa
 * (`measures: null`) — server jazosi va sahifalar holatidan, sababsiz.
 */
export function effectOf(overview: SellerOverview | null, measures: readonly SellerMeasure[] | null, now: number, holdDays: number): RatingEffect {
  if (!overview && !measures) return NO_EFFECT;
  const views = measures ? measureViews(measures, overview, now).sort(byNewest) : [];
  const active = views.filter((item) => item.status === 'ACTIVE');

  const warn = active.find((item) => item.action === 'WARN');
  const warning: EffectWarning | null = warn
    ? { since: warn.createdAt, until: plusDays(warn.createdAt, WARNING_DAYS), reason: warn.reason, measureId: warn.id, streamCode: warn.streamCode }
    : overview?.sanction?.kind === 'WARNING' && !measures
      ? { since: overview.sanction.since, until: plusDays(overview.sanction.since, WARNING_DAYS), reason: null, measureId: null, streamCode: null }
      : null;

  let hold: EffectHold | null = null;
  const held = overview?.heldFees;
  if (held && held.count > 0) {
    const oldest = [...held.items].sort((a, b) => Date.parse(a.since) - Date.parse(b.since))[0];
    const since = oldest?.since ?? overview.sanction?.since ?? new Date(now).toISOString();
    const measure = oldest ? views.find((item) => item.action === 'HOLD_FEE' && item.leadId === oldest.leadId) : undefined;
    hold = { count: held.count, amount: held.amount, since, until: plusDays(since, holdDays), reason: oldest?.reason ?? null, measureId: measure?.id ?? null };
  } else if (!overview) {
    const holds = active.filter((item) => item.action === 'HOLD_FEE');
    const oldest = holds.at(-1);
    if (oldest) hold = { count: holds.length, amount: 0, since: oldest.createdAt, until: plusDays(oldest.createdAt, holdDays), reason: oldest.reason, measureId: oldest.id };
  }

  const stopped: EffectStopped[] = (overview?.streams ?? [])
    .filter((stream) => stream.status === 'STOPPED')
    .map((stream) => {
      const stop = views.find((item) => item.action === 'STOP_STREAM' && item.streamId === stream.streamId && item.status === 'ACTIVE');
      return { streamId: stream.streamId, code: stream.code, since: stop?.createdAt ?? null, reason: stop?.reason ?? null, measureId: stop?.id ?? null, by: stream.stoppedBy };
    });

  const blocked = active.find((item) => item.action === 'BLOCK_AFFILIATE');
  const block = blocked ? { since: blocked.createdAt, reason: blocked.reason, measureId: blocked.id } : null;
  return { warning, hold, stopped, block };
}

/**
 * Joriy jazo — BE-66 choralaridan; ular kelmasa (`effect: null`) — `GET /affiliate/quality` dagi `sanction`
 * (admin «Sotuvchilar» bilan bir xil: HOLD yoki WARNING).
 */
export function currentSanction(effect: RatingEffect | null, fallback: RatingSanction | null): RatingSanction | null {
  if (!effect) return fallback;
  if (effect.block) return 'BLOCKED';
  if (effect.hold) return 'HOLD';
  if (effect.warning) return 'WARNING';
  return null;
}

// ── Sahifa holati (sotuvchi-reyting: hisoblanmagan; me'yorda; past — ogohlantirish; past — haq ushlanadi) ──

export type HeroState = 'loading' | 'error' | 'missing' | 'notComputed' | 'notRated' | 'ok' | 'low' | 'lowWarning' | 'lowHold' | 'blocked';

export function heroState(rating: Maybe<SellerRating> | undefined, failed: boolean, sanction: RatingSanction | null): HeroState {
  if (!rating) return failed ? 'error' : 'loading';
  if (!rating.available || !rating.data.ratingSupported) return 'missing';
  const day = rating.data.quality.rating;
  if (!day) return 'notComputed';
  if (sanction === 'BLOCKED') return 'blocked';
  if (day.quality === 'NOT_RATED') return 'notRated';
  if (day.quality === 'OK') return 'ok';
  return sanction === 'HOLD' ? 'lowHold' : sanction === 'WARNING' ? 'lowWarning' : 'low';
}

/** Grafik katagi: kalendar kuni va o'sha kun yozuvi (lid ham, yakunlangan buyurtma ham bo'lmagan kun — yozuvsiz). */
export interface HistorySlot {
  day: string;
  rating: RatingDay | null;
}

/**
 * Grafik: eng yangi yozuv kuni bilan tugaydigan oxirgi `count` kalendar kuni, eskisidan yangisiga. Server tarixida
 * bo'shliq bo'lishi mumkin — o'sha kun bo'sh katak (soxta qiymat chizilmaydi).
 */
export function historySlots(days: readonly RatingDay[], count: number): HistorySlot[] {
  if (!days.length) return [];
  const byDay = new Map(days.map((item) => [item.day, item]));
  const last = [...byDay.keys()].sort().at(-1) ?? days[0].day;
  return Array.from({ length: count }, (_, index) => {
    const day = addDays(last, index - count + 1);
    return { day, rating: byDay.get(day) ?? null };
  });
}

/** Keyingi hisob: Toshkent bo'yicha `calcTime` (bugungisi o'tmagan bo'lsa — bugun, aks holda ertaga). */
export function nextCalcAt(now: number, calcTime = RATING_CALC_TIME): string {
  const today = tashkentDate(now);
  const at = (day: string) => Date.parse(`${day}T${calcTime}:00+05:00`);
  const time = at(today) > now ? at(today) : at(addDays(today, 1));
  return new Date(time).toISOString();
}

// ── Admin ro'yxati ──

const pick = <T extends string>(values: readonly T[], value: string | null): T | undefined => ((values as readonly string[]).includes(value ?? '') ? value as T : undefined);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface RatingParams {
  day: string | undefined;
  quality: RatingLevel | undefined;
  sanction: RatingSanctionFilter | undefined;
  sort: RatingSort;
}

/** URL dagi filtrlar (`kun`, `holat`, `tasir`, `saralash`); noto'g'ri qiymat — e'tiborsiz. */
export function ratingParams(params: URLSearchParams): RatingParams {
  const day = params.get('kun');
  return {
    day: day && DAY_RE.test(day) ? day : undefined,
    quality: pick(RATING_LEVELS, params.get('holat')),
    sanction: pick(RATING_SANCTION_FILTERS, params.get('tasir')),
    sort: pick(RATING_SORTS, params.get('saralash')) ?? 'quality',
  };
}

/** Kun tanlovi: oxirgi hisoblangan kundan orqaga `count` kun (yangisi birinchi). */
export function dayOptions(latest: string | null, count = 30): string[] {
  if (!latest) return [];
  return Array.from({ length: count }, (_, index) => addDays(latest, -index));
}

/** Oldingi kunga nisbatan o'zgarish, punkt (ikkalasi ham bor bo'lsa). */
export function trendOf(row: Pick<AdminRatingRow, 'previous'>, current: number | null, metric: RatingMetric): number | null {
  const before = row.previous ? metricOf(row.previous, metric) : null;
  return before === null || current === null ? null : current - before;
}
