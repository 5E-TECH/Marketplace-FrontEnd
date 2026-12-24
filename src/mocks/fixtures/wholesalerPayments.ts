import type { MoneyMovement, MoneyMovementOrder, MoneyState } from '../../features/wholesalerCabinet/model/paymentTypes';
import { addDays } from '../utils';

/**
 * Optovik to'lovlari (FE-24, optovik-tolovlar): pul harakatlari (taklif §1) va akt-sverkalar (BE-33/BE-46) — Namuna
 * Savdo MChJ (7) uchun dizayn namunasi, 14.01.2027 14:37 holatiga: 33 qator · 189 yozuv; ushlab turilgan 19 dona =
 * 2 420 000, to'lanadigan 169 yozuv (168 dona, L-0912 teskari yozildi) = 20 080 000, to'langan 0. Panel (`dashboard.money`),
 * admin kartasi (FE-25 `stats.money`) va moliya ro'yxati shu yozuvlardan hisoblanadi — bir manba (OPT-3, TC3).
 */

interface MockProductPrice { id: string; name: string; price: number }
const EARBUDS: MockProductPrice = { id: '501', name: 'Simsiz quloqchinlar', price: 140_000 };
const THERMOS: MockProductPrice = { id: '504', name: 'Bolalar termos shishasi', price: 60_000 };

/** Ichki qator: hamma buyurtmalar bilan (javobda — birinchi 5 tasi). */
export interface MockMoneyRow extends Omit<MoneyMovement, 'orders'> {
  wholesalerId: string;
  orders: MoneyMovementOrder[];
}

/** Toshkent vaqti → ISO (UTC): `at('2027-01-12', '11:30')`. */
const at = (day: string, time: string) => new Date(`${day}T${time}:00+05:00`).toISOString();

let orderSeq = 1300;
function ordersFor(day: string, product: MockProductPrice, quantity: number, named: { number: string; time: string }[] = []): MoneyMovementOrder[] {
  // Nomli buyurtmalar (dizayndagi L-1071, L-1064) — birinchi, qolgani yangisi tepada.
  const first = named.map((item) => ({ orderId: item.number.slice(2).replace(/^0+/, ''), orderNumber: item.number, deliveredAt: at(day, item.time), amount: product.price }));
  const rows: MoneyMovementOrder[] = [];
  for (let index = first.length; index < quantity; index += 1) {
    orderSeq -= 1;
    const minutes = 9 * 60 + 10 + ((index * 47) % 540);
    const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    rows.push({ orderId: String(orderSeq), orderNumber: `L-${orderSeq}`, deliveredAt: at(day, time), amount: product.price });
  }
  return [...first, ...rows.sort((a, b) => b.deliveredAt.localeCompare(a.deliveredAt))];
}

function sale(day: string, product: MockProductPrice, state: MoneyState, quantity: number, named?: { number: string; time: string }[]): MockMoneyRow {
  const paid = state === 'PAYABLE' || state === 'PAID';
  return {
    id: `${day}-${product.id}-${state}`, wholesalerId: '7', day, productId: product.id, productName: product.name, state, quantity, unitPrice: product.price,
    amount: quantity * product.price, entries: quantity, elchiPaidAt: paid ? at(addDays(day, 1), '16:05') : null, reconciliation: paid ? 'MATCHED' : null,
    settlementNumber: null, orders: ordersFor(day, product, quantity, named), reversal: null,
  };
}

/** Pilot boshidan 11 kun (30.12.2026–09.01.2027): quloqchin va termos, Elchi o'tkazgan. */
const EARLY_EARBUDS = [9, 10, 8, 9, 10, 9, 8, 10, 9, 9, 9];
const EARLY_THERMOS = [4, 3, 3, 2, 4, 3, 3, 4, 3, 2, 3];

function seedRows(): MockMoneyRow[] {
  orderSeq = 1300;
  const reversed: MockMoneyRow = {
    ...sale('2027-01-14', EARBUDS, 'REVERSED', -1),
    id: '2027-01-14-501-REVERSED', amount: -EARBUDS.price, entries: 1, elchiPaidAt: null, reconciliation: null,
    orders: [{ orderId: '912', orderNumber: 'L-0912', deliveredAt: at('2027-01-10', '14:30'), amount: -EARBUDS.price }],
    reversal: { orderNumber: 'L-0912', deliveredAt: at('2027-01-10', '14:30'), stateBefore: 'PAYABLE', elchiPaidAt: at('2027-01-11', '16:05'), reversedAt: at('2027-01-14', '11:42'), inSettlement: false },
  };
  const rows: MockMoneyRow[] = [
    reversed,
    sale('2027-01-14', EARBUDS, 'HELD', 10),
    sale('2027-01-14', THERMOS, 'HELD', 1),
    sale('2027-01-13', EARBUDS, 'HELD', 6),
    sale('2027-01-13', THERMOS, 'HELD', 2),
    sale('2027-01-12', EARBUDS, 'PAYABLE', 9, [{ number: 'L-1071', time: '11:30' }, { number: 'L-1064', time: '10:05' }]),
    sale('2027-01-12', THERMOS, 'PAYABLE', 3),
    sale('2027-01-11', EARBUDS, 'PAYABLE', 8),
    sale('2027-01-11', THERMOS, 'PAYABLE', 3),
    sale('2027-01-10', EARBUDS, 'PAYABLE', 9, [{ number: 'L-0912', time: '14:30' }]),
    sale('2027-01-10', THERMOS, 'PAYABLE', 3),
  ];
  EARLY_EARBUDS.forEach((quantity, index) => {
    const day = addDays('2027-01-09', -index);
    rows.push(sale(day, EARBUDS, 'PAYABLE', quantity), sale(day, THERMOS, 'PAYABLE', EARLY_THERMOS[index]));
  });
  return rows;
}

// ── Akt-sverkalar (BE-33) va javoblar (BE-46) ───────────────────────────────

export interface MockDispute {
  id: string;
  settlementId: string;
  settlementNumber: string;
  wholesalerId: string;
  comment: string;
  createdBy: string;
  createdAt: string;
  status: 'OPEN' | 'ANSWERED';
  answer: string | null;
  answeredBy: string | null;
  answeredAt: string | null;
}

export interface MockSettlement {
  id: string;
  number: string;
  wholesalerId: string;
  periodStart: string;
  periodEnd: string;
  returnWindowDays: number;
  status: 'READY' | 'EXPORTED' | 'PAID' | 'NETTED' | 'VOID';
  totalAmount: number;
  exportedTotal: number | null;
  debtDeducted: number;
  /** BE-118: muzlatishda yopilmagan qarz — keyingi aktdan ushlanadi (READY da 0). */
  carriedDebt: number;
  exportedAt: string | null;
  createdAt: string;
  paidAt: string | null;
  paidBy: string | null;
  items: { orderId: string; productId: string | null; quantity: number | null; amount: number; deliveredAt: string }[];
  /** Taklif §3: «Hisobga kirmadi». */
  pendingAmount: number | null;
  pendingQty: number | null;
  acceptedAt: string | null;
  acceptedBy: string | null;
  /** Qabul paytidagi summa — o'tkaziladigan o'zgarsa qabul amalda emas (backend `ACCEPTED_VALID`). */
  acceptedTotal: number | null;
  disputes: MockDispute[];
}

/** AS-0001 (04.01–10.01.2027): qaytarish muddati o'tgan sotuv yo'q — 0 so'm; 146 dona (17 480 000) hisobga kirmagan. */
function seedSettlements(): MockSettlement[] {
  return [{
    id: '1', number: 'AS-0001', wholesalerId: '7', periodStart: '2027-01-04', periodEnd: '2027-01-10', returnWindowDays: 10, status: 'READY',
    totalAmount: 0, exportedTotal: null, debtDeducted: 0, carriedDebt: 0, exportedAt: null, createdAt: at('2027-01-11', '09:00'), paidAt: null, paidBy: null, items: [],
    pendingAmount: 17_480_000, pendingQty: 146, acceptedAt: null, acceptedBy: null, acceptedTotal: null, disputes: [],
  }];
}

// ── Moliya: hisob-kitob sozlamalari va aktga kirmagan yozuvlar (FE-51, BE-33) ──

/** `GET/PUT admin/finance/settlements/settings`: qaytarish muddati (EQ-10) va to'lovchi rekvizitlari (EQ-05). */
export interface MockSettlementSettings {
  returnWindowDays: number | null;
  payerName: string | null;
  payerTin: string | null;
  payerAccount: string | null;
  payerMfo: string | null;
  payerBankName: string | null;
  paymentPurposeCode: string | null;
}

/** Elchi puli kelgan, hali aktga kirmagan `WHOLESALER_BASE` yozuvi — `run` qaytarish muddati o'tganlarini aktga oladi. */
export interface MockDueEntry {
  wholesalerId: string;
  orderId: string;
  productId: string | null;
  quantity: number | null;
  amount: number;
  deliveredAt: string;
}

const seedSettlementSettings = (): MockSettlementSettings => ({
  returnWindowDays: 10, payerName: 'Elchi Market MChJ', payerTin: '309876543', payerAccount: '20208000900100000001', payerMfo: '00450',
  payerBankName: 'Ipoteka bank', paymentPurposeCode: '00668',
});

export const paymentsStore = {
  rows: seedRows(),
  settlements: seedSettlements(),
  nextDisputeId: 1,
  settings: seedSettlementSettings(),
  /** Aktga kirmagan yozuvlar (e2e to'ldiradi). */
  due: [] as MockDueEntry[],
  /** Optovikning to'langandan keyin qaytgan tovar qarzi — bank faylida keyingi aktdan ushlanadi. */
  debts: {} as Record<string, number>,
};

export function resetMockPayments(): void {
  paymentsStore.rows = seedRows();
  paymentsStore.settlements = seedSettlements();
  paymentsStore.nextDisputeId = 1;
  paymentsStore.settings = seedSettlementSettings();
  paymentsStore.due = [];
  paymentsStore.debts = {};
}

/** Backend akt raqami: `AS-` + ID 6 xonagacha nol bilan. */
export const mockSettlementNumber = (id: string) => `AS-${id.padStart(6, '0')}`;

/** e2e va skrinshot: qo'shimcha akt (masalan, qatorli READY, EXPORTED, PAID). Yangisi tepada. */
export function addMockSettlement(patch: Partial<MockSettlement> & Pick<MockSettlement, 'id' | 'number' | 'periodStart' | 'periodEnd'>): MockSettlement {
  const settlement: MockSettlement = {
    wholesalerId: '7', returnWindowDays: 10, status: 'READY', totalAmount: 0, exportedTotal: null, debtDeducted: 0, carriedDebt: 0, exportedAt: null,
    createdAt: at(addDays(patch.periodEnd, 1), '09:00'), paidAt: null, paidBy: null, items: [], pendingAmount: null, pendingQty: null,
    acceptedAt: null, acceptedBy: null, acceptedTotal: null, disputes: [], ...patch,
  };
  paymentsStore.settlements.unshift(settlement);
  return settlement;
}

/**
 * Backend `PAYOUT` (`payoutAmount`): muzlatilgan summa yoki ushlanmalardan keyingi qoldiq. Mockda saqlash xizmati (BE-118)
 * va erta to'lov (BE-120) yo'q — ayiriladigani faqat qarz.
 */
export const mockPayout = (item: MockSettlement) => item.exportedTotal ?? Math.max(0, item.totalAmount - item.debtDeducted);
/** Qabul amalda: summa qabuldan keyin o'zgarmagan. */
export const mockAccepted = (item: MockSettlement) => item.acceptedAt !== null && item.acceptedTotal === mockPayout(item);

export const settlementsOfWholesaler = (wholesalerId: string) =>
  paymentsStore.settlements.filter((item) => item.wholesalerId === wholesalerId).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd) || Number(b.id) - Number(a.id));

/** `WholesalerSettlementDto` (`items` siz — ro'yxat). Saqlash xizmati va erta to'lov mockda yo'q — 0 va bo'sh qatorlar. */
export function settlementDto(item: MockSettlement, withItems = false) {
  return {
    id: item.id, number: item.number, wholesalerId: item.wholesalerId, periodStart: item.periodStart, periodEnd: item.periodEnd,
    returnWindowDays: item.returnWindowDays, status: item.status, totalAmount: item.totalAmount, storageAmount: 0, storage: [],
    earlyPaymentAmount: 0, earlyPayments: [], payoutAmount: mockPayout(item), exportedTotal: item.exportedTotal,
    debtDeducted: item.debtDeducted, carriedDebt: item.carriedDebt, exportedAt: item.exportedAt, createdAt: item.createdAt, paidAt: item.paidAt, paidBy: item.paidBy,
    pendingAmount: item.pendingAmount, pendingQty: item.pendingQty, itemsCount: item.items.length, ...(withItems ? { items: item.items } : {}),
  };
}

/** `WholesalerActDto`: optovikka — kim to'lagan va kim javob bergan yashirin (backend `forWholesaler`). */
export function actDto(item: MockSettlement, forWholesaler: boolean) {
  const accepted = mockAccepted(item);
  return {
    settlement: { ...settlementDto(item, true), paidBy: forWholesaler ? null : item.paidBy },
    acceptedAt: accepted ? item.acceptedAt : null,
    acceptedBy: accepted ? item.acceptedBy : null,
    acceptedAmount: accepted ? item.acceptedTotal : null,
    disputes: item.disputes.map((dispute) => ({ ...dispute, answeredBy: forWholesaler ? null : dispute.answeredBy })),
  };
}

// ── Panel puli (OPT-3) ──────────────────────────────────────────────────────

export const moneyRowsOf = (wholesalerId: string) => paymentsStore.rows.filter((row) => row.wholesalerId === wholesalerId);

/**
 * Moliya hisobi (BE-30 `WholesalerBalanceService` o'rniga): ushlab turilgan, to'lanadigan (teskari yozuv ayrilgan),
 * to'langan va ularning donasi; formula — mahsulot narxi bo'yicha sotilgan dona.
 */
export function mockMoneyTotals(wholesalerId: string) {
  const rows = moneyRowsOf(wholesalerId);
  const sum = (states: MoneyState[], field: 'amount' | 'quantity') => rows.filter((row) => states.includes(row.state)).reduce((total, row) => total + row[field], 0);
  const reversedPayable = rows.filter((row) => row.state === 'REVERSED' && row.reversal?.stateBefore === 'PAYABLE');
  const reversedAmount = reversedPayable.reduce((total, row) => total + row.amount, 0);
  const reversedQty = reversedPayable.reduce((total, row) => total + row.quantity, 0);
  const byPrice = new Map<number, number>();
  rows.forEach((row) => byPrice.set(row.unitPrice, (byPrice.get(row.unitPrice) ?? 0) + row.quantity));
  const formula = [...byPrice.entries()].filter(([, quantity]) => quantity > 0).map(([basePrice, quantity]) => ({ quantity, basePrice })).sort((a, b) => b.quantity * b.basePrice - a.quantity * a.basePrice);
  const held = sum(['HELD'], 'amount');
  const payable = sum(['PAYABLE'], 'amount') + reversedAmount;
  const paid = sum(['PAID'], 'amount');
  const heldQty = sum(['HELD'], 'quantity');
  const payableQty = sum(['PAYABLE'], 'quantity') + reversedQty;
  const paidQty = sum(['PAID'], 'quantity');
  return { held, heldQty, payable, payableQty, paid, paidQty, written: held + payable + paid, writtenQty: heldQty + payableQty + paidQty, formula };
}
