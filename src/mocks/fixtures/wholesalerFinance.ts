import type { WholesalerAct, WholesalerMoney } from '../../features/wholesalers/model/wholesalerTypes';
import { mockAccepted, mockMoneyTotals, mockPayout, settlementsOfWholesaler, type MockSettlement } from './wholesalerPayments';

/**
 * Optovik kartasi (FE-25, admin-optovik-karta) — taklif raqamlari: mahsulot bo'yicha sotuv (Elchi'da yo'lda,
 * yetkazilgan, qaytgan), moliya hisobi (BE-33: to'lanadigan, ushlab turilgan, akt-sverka) va optovikka aktlar.
 * Dizayn namunasi: Namuna Savdo MChJ (7) — 27 dona yo'lda, 187 sotilgan, 5 qaytgan; 20 080 000 so'm to'lanadigan.
 */
export const MOCK_PRODUCT_SALES: Record<string, { inTransit: number; sold: number; returned: number }> = {
  '501': { inTransit: 12, sold: 141, returned: 2 },
  '502': { inTransit: 0, sold: 0, returned: 0 },
  '503': { inTransit: 3, sold: 0, returned: 1 },
  '504': { inTransit: 12, sold: 46, returned: 2 },
};

/** Qaytganlardan: omborda saralanmoqda va hali Elchi'da qaytib kelmoqda (5 = 3 + 2). */
export const MOCK_RETURNS_SPLIT: Record<string, { sorting: number; inElchi: number; returnCodes: string[] }> = {
  '7': { sorting: 3, inElchi: 2, returnCodes: ['BA-0041', 'BA-0042'] },
};

/** Keyingi dushanba 09:00 (Toshkent) — haftalik akt-sverka (moliya cron). */
function nextMonday(now = Date.now()): string {
  const tashkent = new Date(now + 5 * 3_600_000);
  const days = (8 - tashkent.getUTCDay()) % 7 || 7;
  const day = new Date(Date.UTC(tashkent.getUTCFullYear(), tashkent.getUTCMonth(), tashkent.getUTCDate() + days, 4, 0));
  return day.toISOString();
}

/**
 * Admin kartasi (taklif fe-25 §7): pul — optovik kabineti bilan bir manbadan (`wholesalerPayments`: pul harakatlari
 * va akt-sverkalar), oxirgi akt holati optovik javobi bilan (qabul, e'tiroz — BE-46).
 */
export function mockWholesalerMoney(id: string): WholesalerMoney | null {
  if (id !== '7') return null;
  const totals = mockMoneyTotals(id);
  const act = settlementsOfWholesaler(id)[0];
  const actStatus = (item: MockSettlement): NonNullable<WholesalerMoney['lastAct']>['status'] => {
    if (item.status === 'PAID') return 'PAID';
    if (item.disputes.some((dispute) => dispute.status === 'OPEN')) return 'DISPUTED';
    return mockAccepted(item) ? 'ACCEPTED' : 'READY';
  };
  return {
    payable: totals.payable, payableQty: totals.payableQty, held: totals.held, heldQty: totals.heldQty, paid: totals.paid, written: totals.written, writtenQty: totals.writtenQty,
    formula: totals.formula,
    nextActAt: nextMonday(),
    lastAct: act ? {
      id: act.id, code: act.number, periodFrom: act.periodStart, periodTo: act.periodEnd, status: actStatus(act), preparedAt: act.createdAt,
      counted: act.totalAmount, notCounted: act.pendingAmount ?? 0, transfer: mockPayout(act),
    } : null,
  };
}

export function mockWholesalerActs(id: string): WholesalerAct[] {
  if (id !== '7') return [];
  return [
    { id: 'BA-0042', kind: 'DEFECT', code: 'BA-0042', title: 'Elektr choynak · 1 dona · L-1031', at: '2027-01-14T05:30:00.000Z', sentAt: null },
    { id: 'BA-0041', kind: 'DEFECT', code: 'BA-0041', title: 'Oshxona tarozisi · 1 dona · L-1012', at: '2027-01-13T05:00:00.000Z', sentAt: null },
    { id: 'P-0098', kind: 'RECEIVING', code: 'P-0098', title: 'Bolalar termos shishasi · farq: 2 brak', at: '2026-12-29T05:00:00.000Z', sentAt: null },
    { id: 'AS-0001', kind: 'SETTLEMENT', code: 'AS-0001', title: '04.01–10.01.2027 · o‘tkaziladi 0 so‘m', at: '2027-01-11T04:00:00.000Z', sentAt: null },
  ];
}

const minutesAgoIso = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/**
 * Taklif §7 (optovik-mahsulot-karta «Sotuv»): davr statistikasi — 501 dizayndagi «Simsiz quloqchinlar» (08.01–14.01:
 * 102 · 63 · 27 · 70%, jarayonda 8 + 3, bekor 1, yozildi 62 × 140 000, L-0912 qaytarildi; pilotdan 141 dona).
 */
export const MOCK_SALES_STATS: Record<string, { orders: number; delivered: number; refused: number; warehouse: number; transit: number; cancelled: number; reversed: string[]; lifetime: number }> = {
  '501': { orders: 102, delivered: 63, refused: 27, warehouse: 8, transit: 3, cancelled: 1, reversed: ['L-0912'], lifetime: 141 },
  '503': { orders: 6, delivered: 0, refused: 1, warehouse: 2, transit: 3, cancelled: 0, reversed: [], lifetime: 0 },
  '504': { orders: 31, delivered: 20, refused: 9, warehouse: 1, transit: 1, cancelled: 0, reversed: [], lifetime: 46 },
};

/** Taklif §7 (karta «Qaytganlar»): hozirgi holat — eng yangisi tepada. */
export function mockProductReturns(productId: string): { items: { state: 'RESTOCKED' | 'SORTING' | 'AT_COURIER' | 'REFUNDED'; orders: string[]; at: string; quantity: number; amount: number | null }[]; defective: number } {
  if (productId === '501') {
    return {
      defective: 0,
      items: [
        { state: 'RESTOCKED', orders: ['L-1029'], at: minutesAgoIso(4 * 60 + 16), quantity: 1, amount: null },
        { state: 'SORTING', orders: ['L-1044', 'L-1056'], at: minutesAgoIso(17), quantity: 2, amount: null },
        { state: 'AT_COURIER', orders: ['L-1101', 'L-1078'], at: minutesAgoIso(26 * 60), quantity: 2, amount: null },
        { state: 'REFUNDED', orders: ['L-0912'], at: minutesAgoIso(2 * 60 + 55), quantity: 1, amount: 140_000 },
      ],
    };
  }
  if (productId === '503') return { defective: 1, items: [{ state: 'SORTING', orders: ['L-1036'], at: minutesAgoIso(50), quantity: 1, amount: null }] };
  if (productId === '504') return { defective: 2, items: [{ state: 'RESTOCKED', orders: ['L-1047'], at: minutesAgoIso(4 * 60 + 11), quantity: 1, amount: null }] };
  return { defective: 0, items: [] };
}
