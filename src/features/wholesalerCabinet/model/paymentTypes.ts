import type { components } from '../../../generated/api-types';
import type { CabinetSettlementAct } from './cabinetTypes';

type Schemas = components['schemas'];

/**
 * Optovik to'lovlari va akt-sverka (FE-24, TZ 6.8 MOL-7, 6.9 OPT-3, DZ-08). Akt, qabul va e'tiroz — BE-33/BE-46
 * (`/wholesaler/settlements/*`); pul harakatlari jurnali backendda yo'q — taklif (docs/api-taklif/fe-24-optovik-tolovlar.md).
 */

/** Pul harakati holati: ushlab turilgan (Elchi puli kelmagan), to'lanadigan, teskari yozilgan, to'langan. */
export const MONEY_STATES = ['HELD', 'PAYABLE', 'REVERSED', 'PAID'] as const;
export type MoneyState = (typeof MONEY_STATES)[number];
export type MoneyTab = 'ALL' | MoneyState;
export const MONEY_TABS = ['ALL', ...MONEY_STATES] as const satisfies readonly MoneyTab[];

/** Taklif §1: yozuv bog'langan buyurtma. */
export interface MoneyMovementOrder {
  orderId: string;
  orderNumber: string;
  deliveredAt: string;
  amount: number;
}

/** Taklif §1: teskari yozuv — asl sotuv va qaytarish. */
export interface MoneyReversal {
  orderNumber: string;
  deliveredAt: string;
  /** Asl yozuv qaysi holatda edi (odatda «To'lanadigan»). */
  stateBefore: MoneyState;
  elchiPaidAt: string | null;
  reversedAt: string;
  /** Asl summa aktga kirganmi — kirgan bo'lsa keyingi aktda ushlanadi. */
  inSettlement: boolean;
}

/**
 * Taklif §1: pul harakati — kun × mahsulot × holat bo'yicha jamlangan qator (yangisi tepada). `amount` — ishorali
 * (teskari yozuv manfiy); `entries` — qatordagi yozuvlar (har biri bitta buyurtma).
 */
export interface MoneyMovement {
  id: string;
  /** Yetkazilgan (teskari — qaytarilgan) kun, `YYYY-MM-DD`. */
  day: string;
  productId: string;
  productName: string;
  state: MoneyState;
  quantity: number;
  unitPrice: number;
  amount: number;
  entries: number;
  elchiPaidAt: string | null;
  /** Elchi sverkasi natijasi (FE-19): `MATCHED` — «Mos». */
  reconciliation: 'MATCHED' | 'MISMATCH' | null;
  /** Yozuv kirgan akt (`AS-…`) — hali kirmagan bo'lsa `null`. */
  settlementNumber: string | null;
  /** Birinchi buyurtmalar (oynada 2 tasi), qolgani — «yana N ta». */
  orders: MoneyMovementOrder[];
  reversal: MoneyReversal | null;
}

export interface MoneyMovementPage {
  items: MoneyMovement[];
  total: number;
  page: number;
  limit: number;
  /** Filtrdagi yozuvlar soni va ishorali summasi («4 ta qator · 9 yozuv · jami +540 000 so'm»). */
  entries: number;
  amount: number;
  /** Tablar soni (yozuvlar) — holatdan boshqa filtrlar bilan. */
  counts: Record<MoneyTab, number>;
}

export interface MoneyMovementParams {
  state: MoneyTab;
  search: string;
  from: string;
  to: string;
  productId: string;
  page: number;
  limit: number;
}

/**
 * Taklif §2: panel puli qo'shimchalari (admin kartasi fe-25 §7 bilan bir xil): dona («168 dona», «19 dona») va formula
 * («141 × 140 000 + 46 × 60 000»). Kelmasa — donasiz matn, formula mahsulot narxidan (mos bo'lsa).
 */
export interface MoneyExtras {
  payableQty?: number | null;
  heldQty?: number | null;
  formula?: { quantity: number; basePrice: number }[] | null;
}

export type SettlementItem = Schemas['WholesalerSettlementItemDto'];
export type SettlementDispute = Schemas['SettlementDisputeDto'];
export type SettlementDisputePage = Schemas['SettlementDisputePageDto'];

/** Akt kartasi: akt qatorlari bilan (`GET /wholesaler/settlements/:id`). */
export type CabinetSettlementFull = CabinetSettlementAct['settlement'];

/**
 * Akt ko'rinishi (optovik-tolovlar holatlar 3): BE-33 holati + optovik javobi (BE-46). `REACCEPT` yo'q — backend
 * eski qabulni ko'rsatmaydi (summa o'zgarsa `acceptedAt` null bo'ladi), shuning uchun «Bank faylida» deb ko'rinadi.
 */
export type ActView = 'READY' | 'ACCEPTED' | 'DISPUTED' | 'ANSWERED' | 'EXPORTED' | 'PAID' | 'NETTED' | 'VOID';
