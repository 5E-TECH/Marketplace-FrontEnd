import { addDays, tashkentDate } from '../utils';
import type { MockInbound } from './inbound';

/**
 * Operator rad etgan lidlar (BE-99 rad sabablari — `lead.lead` «Rad etildi» holatidagi asosiy lidlar, lid mahsuloti
 * bo'yicha): Namuna Savdo (7) mahsulotlari, kelgan kun — bugundan siljish (mock soati bilan). 501 — ko'p, 504 — oz,
 * 502, 503 va 505 da yo'q.
 */
export type MockOperatorReason = 'TOO_EXPENSIVE' | 'NOT_NEEDED' | 'BOUGHT_ELSEWHERE' | 'OTHER';

const SEEDS: ReadonlyArray<readonly [productId: string, reason: MockOperatorReason, day: number]> = [
  ['501', 'TOO_EXPENSIVE', -1], ['501', 'TOO_EXPENSIVE', -2], ['501', 'TOO_EXPENSIVE', -3], ['501', 'TOO_EXPENSIVE', -5],
  ['501', 'TOO_EXPENSIVE', -8], ['501', 'TOO_EXPENSIVE', -12],
  ['501', 'NOT_NEEDED', -2], ['501', 'NOT_NEEDED', -4], ['501', 'NOT_NEEDED', -9], ['501', 'NOT_NEEDED', -13],
  ['501', 'BOUGHT_ELSEWHERE', -3], ['501', 'BOUGHT_ELSEWHERE', -10],
  ['501', 'OTHER', -6],
  ['504', 'TOO_EXPENSIVE', -4], ['504', 'TOO_EXPENSIVE', -11], ['504', 'NOT_NEEDED', -7],
  // 40 kun oldin — 4 haftalik davrga kirmaydi, 12 haftalikka kiradi.
  ['501', 'TOO_EXPENSIVE', -40], ['501', 'OTHER', -40],
];

export interface MockOperatorReject {
  productId: string;
  reason: MockOperatorReason;
  /** Lid kelgan Toshkent kuni. */
  day: string;
}

export function mockOperatorRejects(now: number): MockOperatorReject[] {
  const today = tashkentDate(now);
  return SEEDS.map(([productId, reason, day]) => ({ productId, reason, day: addDays(today, day) }));
}

/**
 * Sotilmagan partiya (e2e va unit testlari uchun): Namuna Savdo (7) mahsulotining qabul qilingan postavkasi va SKU
 * qoldig'i. Mock buyurtmalarida 501–504 yaqinda sotilgan — 90 kun sotilmagan partiya faqat sotuvi yo'q mahsulotda
 * (505 «Aqlli soat»). Real tekshiruvdagi «qabul vaqtini orqaga surish» o'rnida.
 */
export function addMockReceivedLot(
  inbound: MockInbound,
  input: { shipmentId: string; receivedAt: string; quantity: number; productId?: string; name?: string; batch?: string | null; expiryDate?: string | null },
): void {
  const productId = input.productId ?? '505';
  const name = input.name ?? 'Aqlli soat';
  const sku = inbound.skus.find((item) => item.productId === productId && item.wholesalerId === '7');
  if (sku) sku.onHand += input.quantity;
  else {
    inbound.skus.push({
      productId, variantId: `${productId}01`, name, barcode: `47800123457${productId.slice(-2)}`, cell: 'C-04-2', wholesalerId: '7', status: 'ACTIVE',
      expiryTracked: Boolean(input.expiryDate), onHand: input.quantity, reserved: 0, defect: 0, reservedTomorrow: 0,
    });
  }
  inbound.shipments.push({
    id: input.shipmentId, number: `P-${input.shipmentId.padStart(4, '0')}`, wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ', status: 'RECEIVED',
    expectedAt: input.receivedAt.slice(0, 10), note: null, declaredBy: 'U-0002', declaredByName: 'Namuna Savdo MChJ', declaredByRole: 'WHOLESALER',
    receivedBy: 'U-0005', receivedByName: 'Otabek Nurmatov', receivedAt: input.receivedAt, receiveComment: null, createdAt: input.receivedAt,
    items: [{
      id: `${input.shipmentId}1`, productId, productName: name, variantId: `${productId}01`, sku: `SKU-${productId}`, barcode: null,
      declaredQty: input.quantity, receivedQty: input.quantity, defectiveQty: 0, batch: input.batch ?? null, expiryDate: input.expiryDate ?? null,
      cell: 'C-04-2', expiryTracked: Boolean(input.expiryDate),
    }],
  });
}
