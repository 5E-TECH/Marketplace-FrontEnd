import type {
  QualityThresholds,
  SellerFeeHold,
  SellerFeeHolds,
  SellerMeasure,
  SellerMeasureAction,
  SellerMeasuresPage,
  SellerQualityRow,
  SellerStage,
} from '../model/sellerQualityTypes';

/**
 * «Sifat va choralar» (FE-46) qoidalari: jazo zinasi, banner tanlovi, sahifa sifati holati, dalil o'qish va telefon
 * niqobi. Chegaralar kelmasa — backend kodidagi qiymatlar (`FRAUD_RULES`: 50 lid, 60 %, 25 %, 7 kun; TZ 7 — haq 30 kungacha).
 */
export const DEFAULT_THRESHOLDS: QualityThresholds = { minLeads: 50, validPercent: 60, confirmPercent: 25, windowDays: 7, feeHoldMaxDays: 30 };

/** Chora zinaning qaysi qadami: blok — 3, haq ushlash — 2, ogohlantirish / to'xtatish / kreativ — 1, qo'yib yuborish — 0. */
export function measureStep(action: SellerMeasureAction): SellerStage {
  switch (action) {
    case 'BLOCK_AFFILIATE':
      return 3;
    case 'HOLD_FEE':
      return 2;
    case 'RELEASE_FEE':
      return 0;
    default:
      return 1;
  }
}

/** Joriy qadam: server `stage` bersa — o'sha; bermasa — faol choralarning eng yuqorisi. */
export function currentStage(page: Pick<SellerMeasuresPage, 'items' | 'stage'>): SellerStage {
  if (page.stage !== undefined && [0, 1, 2, 3].includes(page.stage)) return page.stage;
  return page.items.filter((item) => item.status === 'ACTIVE').reduce<SellerStage>((top, item) => Math.max(top, measureStep(item.action)) as SellerStage, 0);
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

const newestFirst = (a: SellerMeasure, b: SellerMeasure) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || Number(b.id) - Number(a.id);

/**
 * Yuqoridagi banner (sotuvchi-sifat-choralar holatlari):
 * - `measure` — eng yuqori qadamdagi faol chora (teng bo'lsa — eng yangisi; to'xtatish ogohlantirishdan ustun);
 * - `released` — faol chora yo'q, eng yangisi «Haq qo‘yib yuborildi» («Tekshiruv tugadi»);
 * - `clear` — faol chora yo'q, tarix bor; `none` — hech qachon chora bo'lmagan («Choralar yo‘q»).
 */
export type BannerState =
  | { kind: 'measure'; measure: SellerMeasure }
  | { kind: 'released'; measure: SellerMeasure }
  | { kind: 'clear' }
  | { kind: 'none' };

export function bannerState(items: readonly SellerMeasure[]): BannerState {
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

/** Oxirgi ogohlantirish (2-qadamdan keyin keyingisi bloklash): haqni admin ushlagan — tizim avtomatik ushlaganda emas. */
export const isFinalWarning = (measure: SellerMeasure) => measure.action === 'HOLD_FEE' && measure.status === 'ACTIVE' && measure.by === 'ADMIN';

/** Shu sahifa bo'yicha oxirgi ogohlantirish (to'xtatish bannerida «11.01.2027 da ogohlantirish berilgan edi»). */
export function previousWarning(items: readonly SellerMeasure[], measure: SellerMeasure): SellerMeasure | null {
  return [...items].sort(newestFirst).find((item) => item.action === 'WARN' && item.id !== measure.id && item.streamId === measure.streamId
    && Date.parse(item.createdAt) <= Date.parse(measure.createdAt)) ?? null;
}

// ── Dalil ──

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export interface QualityEvidence {
  leads: number;
  valid: number | null;
  confirmed: number | null;
  validRate: number | null;
  confirmRate: number | null;
}

/** QUALITY dalili (backend `detectQuality`: leads, valid, confirmed, validRate, confirmRate). Lid soni bo'lmasa — `null`. */
export function qualityEvidence(evidence: Record<string, unknown> | null | undefined): QualityEvidence | null {
  const leads = num(evidence?.leads);
  if (leads === null || leads <= 0) return null;
  const valid = num(evidence?.valid);
  const confirmed = num(evidence?.confirmed);
  const validRate = num(evidence?.validRate) ?? (valid !== null ? Math.round((valid * 100) / leads) : null);
  const confirmRate = num(evidence?.confirmRate) ?? (valid && confirmed !== null ? Math.round((confirmed * 100) / valid) : null);
  return { leads, valid, confirmed, validRate, confirmRate };
}

// ── Sahifa sifati ──

export type RowState = 'stopped' | 'noLeads' | 'notRated' | 'ok' | 'below';

export interface RowQuality {
  state: RowState;
  validPercent: number | null;
  confirmPercent: number | null;
  validBelow: boolean;
  confirmBelow: boolean;
  /** Sotilish = yetkazilgan / (yetkazilgan + rad), %; yakunlangan buyurtma yo'q — `null`. */
  salesPercent: number | null;
  leadsToRate: number;
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);

/** Backend `detectQuality` bilan bir xil: kamida `minLeads` lid; yaroqli / lid va tasdiq / yaroqli chegaradan kam emas. */
export function rowQuality(row: SellerQualityRow, thresholds: QualityThresholds): RowQuality {
  const validPercent = percent(row.valid, row.leads);
  const confirmPercent = percent(row.confirmed, row.valid);
  const rated = row.leads >= thresholds.minLeads;
  const validBelow = rated && row.valid * 100 < thresholds.validPercent * row.leads;
  const confirmBelow = rated && (row.valid === 0 || row.confirmed * 100 < thresholds.confirmPercent * row.valid);
  const state: RowState = row.status === 'STOPPED' ? 'stopped'
    : row.leads === 0 ? 'noLeads'
      : !rated ? 'notRated'
        : validBelow || confirmBelow ? 'below' : 'ok';
  return {
    state,
    validPercent,
    confirmPercent,
    validBelow,
    confirmBelow,
    salesPercent: percent(row.delivered, row.delivered + row.refused),
    leadsToRate: Math.max(0, thresholds.minLeads - row.leads),
  };
}

// ── Ushlab turilgan haq ──

export type FeeCardState =
  | { kind: 'held'; holds: SellerFeeHold[] }
  | { kind: 'decided'; hold: SellerFeeHold }
  | { kind: 'none' };

/** Ushlab turilganlar bo'lsa — ular; bo'lmasa eng oxirgi qaror (qo'yib yuborildi / bekor qilindi); bo'lmasa — «0 so‘m». */
export function feeCardState(holds: Pick<SellerFeeHolds, 'items'>): FeeCardState {
  const held = holds.items.filter((item) => item.status === 'HELD').sort((a, b) => Date.parse(b.heldAt) - Date.parse(a.heldAt));
  if (held.length) return { kind: 'held', holds: held };
  const decided = holds.items
    .filter((item) => item.status !== 'HELD')
    .sort((a, b) => Date.parse(b.decidedAt ?? b.heldAt) - Date.parse(a.decidedAt ?? a.heldAt));
  return decided.length ? { kind: 'decided', hold: decided[0] } : { kind: 'none' };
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
