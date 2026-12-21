import type { OrderStatus } from '../../orders/model/orderTypes';

/**
 * Muammoli buyurtmalar (FE-74, TZ 6.5 BUY-7; backend BE-96 `GET /supervisor/problem-orders`): nazoratchi ro'yxati —
 * bir holatda 3 kundan ortiq, manzil noto'g'ri, mijoz qayta so'ragan. Ro'yxat backendda har so'rovda hisoblanadi;
 * maydonlar — `ProblemOrderDto`, `ProblemOrdersPageDto`, `ProblemOrderHistoryDto` (contractAssertions tekshiradi).
 */
export const PROBLEM_REASONS = ['STALE_STATUS', 'ADDRESS_INVALID', 'CUSTOMER_REASKED'] as const;
export type ProblemReason = (typeof PROBLEM_REASONS)[number];

/** Sabab qayerdan aniqlandi: holat jurnali, Elchi (tuman topilmadi), operator belgisi, yangi ariza. */
export type ProblemSource = 'STATUS_HISTORY' | 'ELCHI' | 'OPERATOR' | 'LEAD';

/**
 * Backend qoidalari (`PROBLEM_ORDER_RULES`): «3 kundan ortiq» — shu holatda to'liq kunlar > 3 (4 × 24 soatdan keyin);
 * «Hal qilindi» izohi — 3–1000 belgi (bo'shliqlarsiz); sahifada ko'pi bilan 100 qator.
 */
export const PROBLEM_RULES = { staleDays: 3, noteMin: 3, noteMax: 1000, maxLimit: 100 } as const;

export interface ProblemSignal {
  source: ProblemSource;
  at: string;
  /** Operator izohi yoki Elchi xatosi («DISTRICT_NOT_FOUND: Tuman topilmadi: …»). */
  note: string | null;
  /** Qayta so'rov — yangi ariza (lid) ID si. */
  leadId: string | null;
  /** Belgini qo'ygan xodim (ism ro'yxatda yo'q — tarixda `actorName`). */
  actorId: string | null;
}

export interface ProblemCustomer {
  name: string;
  /** Doim niqoblangan: «****4567». */
  phoneMasked: string | null;
  regionSoato: string | null;
  districtSoato: string | null;
  /** Faqat «Manzil noto‘g‘ri» qatorida; boshqalarda null. */
  addressLine: string | null;
}

/** Qator — buyurtma × sabab (bir buyurtma bir nechta sabab bilan bir nechta qatorda). */
export interface ProblemOrder {
  orderId: string;
  orderNumber: string;
  reason: ProblemReason;
  status: OrderStatus;
  /** Shu holatga o'tgan vaqt. */
  statusSince: string;
  daysInStatus: number;
  /** Muammo boshlangan vaqt (eng eski tepada). */
  problemSince: string;
  signal: ProblemSignal;
  /** Oxirgi «Hal qilindi» dan keyingi signallar soni. */
  signalCount: number;
  customer: ProblemCustomer;
  leadId: string | null;
  source: 'LANDING' | 'SITE' | 'API';
  confirmedById: string | null;
  createdAt: string;
}

export interface ProblemCounts {
  STALE_STATUS: number;
  ADDRESS_INVALID: number;
  CUSTOMER_REASKED: number;
  /** Muammoli buyurtmalar (bir nechta sababli buyurtma bir marta). */
  orders: number;
}

export interface ProblemOrdersPage {
  items: ProblemOrder[];
  /** Tanlangan tabdagi qatorlar. */
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: ProblemCounts;
  /** Ro'yxat hisoblangan vaqt. */
  asOf: string;
}

export interface ProblemOrdersQuery {
  reason?: ProblemReason;
  page?: number;
  limit?: number;
}

export interface ProblemResolution {
  id: string;
  orderId: string;
  reason: ProblemReason;
  note: string;
  /** Hal qilingandagi holat. */
  orderStatus: OrderStatus;
  resolvedBy: string;
  resolvedByName: string;
  resolvedRole: string | null;
  resolvedAt: string;
}

export interface ProblemSignalRow extends ProblemSignal {
  reason: ProblemReason;
  actorName: string | null;
}

export interface ProblemOrderHistory {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  /** Yangisi tepada. */
  resolutions: ProblemResolution[];
  signals: ProblemSignalRow[];
}

export interface ResolveProblemInput {
  orderId: string;
  reason: ProblemReason;
  note: string;
}
