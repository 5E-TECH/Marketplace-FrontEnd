import type {
  QualityRules,
  QualityThresholds,
  SellerHeldFee,
  SellerHeldFees,
  SellerMeasure,
  SellerMeasureAction,
  SellerMeasureStatus,
  SellerOverview,
  SellerStage,
  SellerStreamQuality,
} from '../model/sellerQualityTypes';

/**
 * «Sifat va choralar» (FE-46) qoidalari: chora holati (tarixdan), jazo zinasi, banner tanlovi, sahifa sifati holati
 * va telefon niqobi. Server chora holatini bermaydi — holat backend ta'riflari bilan tarixdan hisoblanadi
 * (`AdminSellerService.sanctions`, `FraudService.activeHolds`). Qoidalar kelmasa — backend sukuti (`DEFAULT_FRAUD_RULES`:
 * 50 lid, 60 %, 25 %, 7 kun); haqni ushlash muddati sotuvchiga berilmaydi — sozlama sukuti 30 kun.
 */
export const DEFAULT_THRESHOLDS: QualityThresholds = { minLeads: 50, validPercent: 60, confirmPercent: 25, windowDays: 7, feeHoldMaxDays: 30 };

/** Ogohlantirish shuncha kun «amalda» (backend `ADMIN_SELLER_WARNING_DAYS` — sotuvchi jazosi WARNING). */
export const WARNING_DAYS = 30;
const DAY = 86_400_000;

export const thresholdsOf = (rules: QualityRules | null | undefined, feeHoldMaxDays = DEFAULT_THRESHOLDS.feeHoldMaxDays): QualityThresholds =>
  ({ ...DEFAULT_THRESHOLDS, ...(rules ?? {}), feeHoldMaxDays });

/** Ekrandagi chora: server qatori va tarixdan hisoblangan holat. */
export interface MeasureView extends SellerMeasure {
  status: SellerMeasureStatus;
}

/** Chora zinaning qaysi qadami: blok — 3, haq ushlash — 2, ogohlantirish / to'xtatish — 1, qaytarish va qo'yib yuborish — 0. */
export function measureStep(action: SellerMeasureAction): SellerStage {
  switch (action) {
    case 'BLOCK_AFFILIATE':
      return 3;
    case 'HOLD_FEE':
      return 2;
    case 'RELEASE_FEE':
    case 'RESUME_STREAM':
      return 0;
    default:
      return 1;
  }
}

/** Tartib: `id` o'sib boradi (backend `ORDER BY id`), teng bo'lsa — vaqt. */
const orderOf = (measure: SellerMeasure) => Number(measure.id);
const isAfter = (later: SellerMeasure, earlier: SellerMeasure) => {
  const a = orderOf(later);
  const b = orderOf(earlier);
  if (Number.isFinite(a) && Number.isFinite(b) && a !== b) return a > b;
  return Date.parse(later.createdAt) > Date.parse(earlier.createdAt);
};

/** Haq ushlash amalda — backend `activeHolds`: keyin shu lidda ushlash yoki qo'yib yuborish ham, blok ham yo'q. */
function holdActive(hold: SellerMeasure, after: readonly SellerMeasure[]): boolean {
  return !after.some((item) => item.action === 'BLOCK_AFFILIATE' || ((item.action === 'HOLD_FEE' || item.action === 'RELEASE_FEE') && item.leadId === hold.leadId));
}

/** Sahifa to'xtatilgan holda — keyin shu sahifa qayta ochilmagan (`RESUME_STREAM`) va server sahifani ACTIVE demaydi. */
function stopActive(stop: SellerMeasure, after: readonly SellerMeasure[], overview: SellerOverview | null): boolean {
  const resumed = after.some((item) => item.action === 'RESUME_STREAM' && item.streamId === stop.streamId);
  const stream = overview?.streams.find((item) => item.streamId === stop.streamId);
  return !resumed && stream?.status !== 'ACTIVE';
}

const laterOf = (measure: SellerMeasure, items: readonly SellerMeasure[]) => items.filter((item) => item !== measure && isAfter(item, measure));

/**
 * Chora holati (server bermaydi):
 * - ogohlantirish — keyin zinaning keyingi qadami amalda bo'lsa (to'xtatilgan sahifa, ushlangan haq, blok)
 *   «Bajarildi»; aks holda 30 kun ichida «Amalda» (server jazosi WARNING bilan bir xil), keyin «Tugadi»;
 * - sahifa to'xtatildi — shu sahifa qayta ochilgan (`RESUME_STREAM` yoki sahifa ACTIVE) bo'lsa «Tugadi»;
 * - haq ushlandi — backend `activeHolds`: keyin shu lidda ushlash yoki qo'yib yuborish, yoki blok bo'lsa «Tugadi»;
 * - qayta ochildi, qo'yib yuborildi — «Tugadi»; blok — «Amalda».
 */
export function measureStatus(measure: SellerMeasure, items: readonly SellerMeasure[], overview: SellerOverview | null, now: number): SellerMeasureStatus {
  const after = laterOf(measure, items);
  switch (measure.action) {
    case 'WARN': {
      const escalated = after.some((item) => item.action === 'BLOCK_AFFILIATE'
        || (item.action === 'STOP_STREAM' && stopActive(item, laterOf(item, items), overview))
        || (item.action === 'HOLD_FEE' && holdActive(item, laterOf(item, items))));
      if (escalated) return 'DONE';
      return now - Date.parse(measure.createdAt) <= WARNING_DAYS * DAY ? 'ACTIVE' : 'ENDED';
    }
    case 'STOP_STREAM':
      return stopActive(measure, after, overview) ? 'ACTIVE' : 'ENDED';
    case 'HOLD_FEE':
      return holdActive(measure, after) ? 'ACTIVE' : 'ENDED';
    case 'BLOCK_AFFILIATE':
      return 'ACTIVE';
    default:
      return 'ENDED';
  }
}

export function measureViews(items: readonly SellerMeasure[], overview: SellerOverview | null, now: number): MeasureView[] {
  return items.map((measure) => ({ ...measure, status: measureStatus(measure, items, overview, now) }));
}

/**
 * Joriy qadam: blok — 3; faol ushlash (server jazosi HOLD) — 2; ogohlantirish (jazo WARNING), faol 1-qadam chorasi
 * yoki firibgarlik to'xtatgan sahifa — 1; aks holda 0.
 */
export function currentStage(views: readonly MeasureView[], overview: SellerOverview | null): SellerStage {
  const active = views.filter((item) => item.status === 'ACTIVE');
  if (active.some((item) => item.action === 'BLOCK_AFFILIATE')) return 3;
  if (overview?.sanction?.kind === 'HOLD' || active.some((item) => item.action === 'HOLD_FEE')) return 2;
  if (overview?.sanction?.kind === 'WARNING' || active.some((item) => measureStep(item.action) === 1)
    || overview?.streams.some((stream) => stream.stoppedBy === 'FRAUD')) return 1;
  return 0;
}

/**
 * Zinada belgilangan qadamlar (holatlar dizayni): bloklangan — uchalasi; haq ushlangan — 2-qadam, 1-qadam faqat
 * avval ogohlantirish (yoki 1-qadamdagi chora) bo'lgan bo'lsa; 1-qadam — o'zi; chora yo'q — hech biri.
 */
export function ladderDone(stage: SellerStage, items: readonly SellerMeasure[]): [boolean, boolean, boolean] {
  if (stage === 3) return [true, true, true];
  const firstStep = items.some((item) => measureStep(item.action) === 1);
  return [stage === 1 || (stage === 2 && firstStep), stage === 2, false];
}

const newestFirst = (a: SellerMeasure, b: SellerMeasure) => (isAfter(b, a) ? 1 : isAfter(a, b) ? -1 : 0);

/**
 * Yuqoridagi banner (sotuvchi-sifat-choralar holatlari):
 * - `measure` — eng yuqori qadamdagi faol chora (teng bo'lsa — eng yangisi; to'xtatish ogohlantirishdan ustun);
 * - `released` — faol chora yo'q, eng yangisi «Haq qo‘yib yuborildi» («Tekshiruv tugadi»);
 * - `clear` — faol chora yo'q, tarix bor; `none` — hech qachon chora bo'lmagan («Choralar yo‘q»).
 */
export type BannerState =
  | { kind: 'measure'; measure: MeasureView }
  | { kind: 'released'; measure: MeasureView }
  | { kind: 'clear' }
  | { kind: 'none' };

export function bannerState(items: readonly MeasureView[]): BannerState {
  const sorted = [...items].sort(newestFirst);
  const active = sorted.filter((item) => item.status === 'ACTIVE');
  if (active.length) {
    const rank = (item: SellerMeasure) => measureStep(item.action) * 10 + (item.action === 'STOP_STREAM' ? 1 : 0);
    const top = active.reduce((best, item) => (rank(item) > rank(best) ? item : best), active[0]);
    return { kind: 'measure', measure: top };
  }
  if (!sorted.length) return { kind: 'none' };
  return sorted[0].action === 'RELEASE_FEE' ? { kind: 'released', measure: sorted[0] } : { kind: 'clear' };
}

/**
 * Oxirgi ogohlantirish (2-qadamdan keyin keyingisi bloklash): haq zina bo'yicha ushlangan — undan oldin ogohlantirish
 * yoki to'xtatish bo'lgan. O'z buyurtmasi tufayli birinchi chora sifatida ushlanganda — oddiy «haq ushlab turilgan».
 */
export function isFinalWarning(measure: MeasureView, items: readonly SellerMeasure[]): boolean {
  return measure.action === 'HOLD_FEE' && measure.status === 'ACTIVE' && items.some((item) => measureStep(item.action) === 1 && isAfter(measure, item));
}

/** Shu sahifa bo'yicha oxirgi ogohlantirish (to'xtatish bannerida «11.01.2027 da ogohlantirish berilgan edi»). */
export function previousWarning(items: readonly SellerMeasure[], measure: SellerMeasure): SellerMeasure | null {
  return [...items].sort(newestFirst).find((item) => item.action === 'WARN' && item.id !== measure.id && item.streamId === measure.streamId
    && isAfter(measure, item)) ?? null;
}

// ── Sahifa sifati ──

export type RowState = 'stopped' | 'noLeads' | 'notRated' | 'ok' | 'below';

export interface RowQuality {
  state: RowState;
  validPercent: number | null;
  confirmPercent: number | null;
  validBelow: boolean;
  confirmBelow: boolean;
  leadsToRate: number;
}

/**
 * Server bahosi (`quality`) va foizlari; qaysi ko'rsatkich chegaradan pastligi — backend `sellerQuality` ta'rifi
 * bilan (yaroqli / lid va tasdiq / yaroqli chegaradan kam).
 */
export function rowQuality(row: SellerStreamQuality, rules: QualityRules): RowQuality {
  const rated = row.quality !== 'NOT_RATED';
  const validBelow = rated && row.validLeads * 100 < rules.validPercent * row.leads;
  const confirmBelow = rated && (row.validLeads === 0 || row.confirmed * 100 < rules.confirmPercent * row.validLeads);
  const state: RowState = row.status === 'STOPPED' ? 'stopped'
    : row.leads === 0 ? 'noLeads'
      : !rated ? 'notRated'
        : row.quality === 'LOW' ? 'below' : 'ok';
  return {
    state,
    validPercent: row.validRate,
    confirmPercent: row.confirmRate,
    validBelow,
    confirmBelow,
    leadsToRate: Math.max(0, rules.minLeads - row.leads),
  };
}

/** Sotilish = yetkazilgan / (yetkazilgan + rad), % (BE-28); yakunlangan buyurtma yo'q — `null`. */
export const salesPercent = (delivered: number, refused: number) => (delivered + refused > 0 ? Math.round((delivered / (delivered + refused)) * 100) : null);

/**
 * O'lchov boshi qarordan keyinmi: server `from` = max(oxirgi `windowDays`, oxirgi yopilgan sifat hodisasi). Davr
 * boshidan keyin bo'lsa — qarordan keyingi yangi trafik («11.01, 16:05 dan»). Bir daqiqa — soat farqi.
 */
export function sinceDecision(from: string, windowDays: number, now: number): boolean {
  return Date.parse(from) > now - windowDays * DAY + 60_000;
}

// ── Ushlab turilgan haq ──

export type FeeCardState =
  | { kind: 'held'; holds: SellerHeldFee[]; count: number; amount: number }
  | { kind: 'decided'; measure: MeasureView; via: 'RELEASE' | 'BLOCK' }
  | { kind: 'none' };

/**
 * Faol ushlashlar bo'lsa — ular (server `heldFees`); bo'lmasa oxirgi qaror tarixdan: qo'yib yuborildi yoki bloklashda
 * bekor qilindi (oldin ushlash bo'lgan bo'lsa); bo'lmasa — «0 so‘m».
 */
export function feeCardState(held: SellerHeldFees, items: readonly MeasureView[]): FeeCardState {
  if (held.count > 0) return { kind: 'held', holds: held.items, count: held.count, amount: held.amount };
  const sorted = [...items].sort(newestFirst);
  const decision = sorted.find((item) => item.action === 'RELEASE_FEE'
    || (item.action === 'BLOCK_AFFILIATE' && sorted.some((hold) => hold.action === 'HOLD_FEE' && isAfter(item, hold))));
  if (!decision) return { kind: 'none' };
  return { kind: 'decided', measure: decision, via: decision.action === 'RELEASE_FEE' ? 'RELEASE' : 'BLOCK' };
}

// ── Telefon niqobi (mezon 3) ──

/**
 * Matndagi telefon raqami → «****4567» (backend `maskPhone` kabi). Sana, summa va «28 / 51» kabi sonlarga tegmaydi:
 * faqat 9 raqamli O'zbekiston raqami (+998 bilan yoki usiz, bo'shliq/chiziq bilan).
 */
const PHONE = /(?<![\d*])(?:\+?998[\s-]?)?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?!\d)/g;

export function maskPhones(text: string): string {
  return text.replace(PHONE, (match) => `****${match.replace(/\D/g, '').slice(-4)}`);
}
