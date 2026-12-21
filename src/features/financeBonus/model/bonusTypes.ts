/**
 * Operator bonuslari oylik hisoboti (FE-44; backend BE-51, b0e9ab7): `GET /admin/finance/operator-bonuses?month=YYYY-MM`
 * — `OperatorBonusReportDto` (libs/common/src/dto/operator-bonus.dto.ts). Sof summalar (`salesBonus`, `upsellBonus`)
 * operatorning `GET /operator/stats` (shu oy davri) dagi maydonlar bilan bir xil nom va qiymat (qabul mezoni 3) —
 * contractAssertions tekshiradi. Bonus qatorlari ro'yxati va vedomost PDF hali backendda yo'q — taklif:
 * docs/api-taklif/fe-44-moliya-bonus-cheklar.md §2–§3.
 */

/** Toshkent oyi: `2026-12`. */
export type MonthKey = string;

/** Bonus turi (`lead.operator_bonus.kind`): sotuv (14-qoida, tasdiqlagan operatorga) yoki upsell (qo'shilgan tovar). */
export type OperatorBonusKind = 'SALE' | 'UPSELL';

/** Bekor qilish sababi: yetkazilgandan keyin qaytarildi yoki firibgarlik qarori (REVOKE_BONUS). */
export type OperatorBonusCancelReason = 'RETURNED' | 'FRAUD';

/** Hisobotning bitta operatori (`OperatorBonusReportRowDto`); jami qatorida `operatorId` va `operatorName` — null. */
export interface OperatorBonusRow {
  operatorId: string | null;
  /** Identity javob bermasa — `#ID`. */
  operatorName: string | null;
  /** Shu oyda birinchi marta yetkazilgan va shu operator tasdiqlagan buyurtmalar — yozilgan sotuv bonuslari soni. */
  sales: number;
  /** Shu oyda yozilgan sotuv bonuslari, so'm. */
  salesBonusEarned: number;
  /** Shu oyda yozilgan upsell bonuslari soni va summasi. */
  upsells: number;
  upsellBonusEarned: number;
  /** Shu oyda bekor qilinganlar (ikkala tur) — soni va summasi (`cancelledReturned + cancelledFraud`). */
  cancelledCount: number;
  cancelled: number;
  cancelledReturned: number;
  cancelledFraud: number;
  /** Sof summalar: yozilgan − bekor (manfiy bo'lishi mumkin) — `/operator/stats` bilan bir xil. */
  salesBonus: number;
  upsellBonus: number;
  /** Ish haqiga: `salesBonus + upsellBonus` (manfiy — keyingi to'lovdan ushlanadi). */
  total: number;
}

export interface OperatorBonusReport {
  month: MonthKey;
  /** Oyning birinchi va oxirgi kuni (Toshkent). */
  from: string;
  to: string;
  /** Oy tugaganmi: `false` — raqamlar hali o'zgaradi. */
  closed: boolean;
  generatedAt: string;
  /** Hozirgi sozlama (ma'lumot uchun), so'm. */
  saleBonusSetting: number;
  upsellBonusSetting: number;
  items: OperatorBonusRow[];
  totals: OperatorBonusRow;
}

/** Hisobot holati: server endpointi yo'q (404) bo'lsa — `available: false` (soxta qator yo'q). */
export type ReportResult = { available: true; report: OperatorBonusReport } | { available: false; status: number };

/** Taklif §2: operatorning shu oyda yozilgan yoki bekor qilingan bitta bonusi. */
export interface OperatorBonusLine {
  id: string;
  kind: OperatorBonusKind;
  leadId: string;
  orderId: string | null;
  /** «L-1155» */
  orderNumber: string | null;
  productId: string | null;
  productName: string | null;
  amount: number;
  earnedAt: string;
  cancelledAt: string | null;
  cancelReason: OperatorBonusCancelReason | null;
  /** Shu oyda yozilgan / bekor qilingan — hisobotdagi qatorga qanday ta'sir qilgani. */
  earnedInPeriod: boolean;
  cancelledInPeriod: boolean;
}

export type LinesResult = { available: true; items: OperatorBonusLine[] } | { available: false; status: number };
