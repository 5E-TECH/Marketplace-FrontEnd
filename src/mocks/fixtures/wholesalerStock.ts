import { addDays } from '../../shared/lib/tashkentTime';

/**
 * Optovik qoldig'i (FE-23, optovik-qoldiq) — taklif §9 namunasi: Namuna Savdo MChJ (7) bugungi 9 harakat, brak va
 * topshirish akti, jarayondagi qabul (P-0112). Raqamlar ombor (`inbound.ts`: 128/8, 49/4, 28/2, 1/1) va qaytganlar
 * (`mockProductReturns`) bilan bir xil. «Muddat < 60 kun» holatlari — Namuna Farm (511 Vitamin kompleksi) namunasi.
 */

/** Toshkent kuni va soati → ISO («2027-01-14», «10:30»). */
export const tashkentIso = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();

type Kind = 'RECEIVED' | 'RESERVED' | 'RELEASED' | 'SHIPPED' | 'RETURNED' | 'DEFECT' | 'WRITTEN_OFF';

interface MovementSeed {
  day: number;
  clock: string;
  type: Kind;
  productId: string;
  quantity: number;
  onHand: number;
  reserved: number;
  lot: string | null;
  source: ['SHIPMENT' | 'ORDER' | 'RETURN' | 'HANDOVER' | 'ADJUSTMENT', string, string];
  act?: ['RECEIVING' | 'DEFECT' | 'HANDOVER', string, string];
}

const NAMES: Record<string, string> = {
  '501': 'Simsiz quloqchinlar',
  '502': 'Oshxona tarozisi',
  '503': 'Elektr choynak',
  '504': 'Bolalar termos shishasi',
  '511': 'Vitamin kompleksi',
};

/** Harakatlar (yangisi tepada): bugun 9 ta (dizayn), kecha — Elchi'ga topshirish (T-0230) va brak, oldin — qabullar. */
const MOVEMENTS: MovementSeed[] = [
  { day: 0, clock: '14:24', type: 'RESERVED', productId: '501', quantity: 1, onHand: 128, reserved: 8, lot: 'P-0097', source: ['ORDER', 'L-1262', 'L-1262'] },
  { day: 0, clock: '14:04', type: 'RESERVED', productId: '504', quantity: 1, onHand: 1, reserved: 1, lot: 'P-0098', source: ['ORDER', 'L-1232', 'L-1232'] },
  { day: 0, clock: '14:01', type: 'RESERVED', productId: '501', quantity: 1, onHand: 128, reserved: 7, lot: 'P-0097', source: ['ORDER', 'L-1245', 'L-1245'] },
  { day: 0, clock: '13:55', type: 'RESERVED', productId: '501', quantity: 1, onHand: 128, reserved: 6, lot: 'P-0097', source: ['ORDER', 'L-1276', 'L-1276'] },
  { day: 0, clock: '12:47', type: 'RESERVED', productId: '501', quantity: 1, onHand: 128, reserved: 5, lot: 'P-0097', source: ['ORDER', 'L-1250', 'L-1250'] },
  { day: 0, clock: '10:30', type: 'DEFECT', productId: '503', quantity: 1, onHand: 28, reserved: 2, lot: 'P-0089', source: ['RETURN', 'L-1031', 'L-1031'], act: ['DEFECT', 'BA-0042', 'BA-0042'] },
  { day: 0, clock: '10:26', type: 'RETURNED', productId: '504', quantity: 1, onHand: 1, reserved: 0, lot: 'P-0098', source: ['RETURN', 'L-1047', 'L-1047'] },
  { day: 0, clock: '10:21', type: 'RETURNED', productId: '501', quantity: 1, onHand: 128, reserved: 4, lot: 'P-0097', source: ['RETURN', 'L-1029', 'L-1029'] },
  { day: 0, clock: '09:40', type: 'RECEIVED', productId: '503', quantity: 20, onHand: 28, reserved: 2, lot: 'P-0110', source: ['SHIPMENT', '110', 'P-0110'], act: ['RECEIVING', '110', 'P-0110'] },
  { day: -1, clock: '15:10', type: 'SHIPPED', productId: '501', quantity: -7, onHand: 127, reserved: 4, lot: 'P-0097', source: ['HANDOVER', 'T-0230', 'T-0230'], act: ['HANDOVER', 'T-0230', 'T-0230'] },
  { day: -1, clock: '15:10', type: 'SHIPPED', productId: '504', quantity: -3, onHand: 0, reserved: 0, lot: 'P-0098', source: ['HANDOVER', 'T-0230', 'T-0230'], act: ['HANDOVER', 'T-0230', 'T-0230'] },
  { day: -1, clock: '15:10', type: 'SHIPPED', productId: '503', quantity: -2, onHand: 8, reserved: 1, lot: 'P-0089', source: ['HANDOVER', 'T-0230', 'T-0230'], act: ['HANDOVER', 'T-0230', 'T-0230'] },
  { day: -1, clock: '11:05', type: 'DEFECT', productId: '502', quantity: 1, onHand: 49, reserved: 4, lot: 'P-0104', source: ['RETURN', 'L-1012', 'L-1012'], act: ['DEFECT', 'BA-0041', 'BA-0041'] },
  { day: -1, clock: '09:12', type: 'RELEASED', productId: '502', quantity: -1, onHand: 49, reserved: 4, lot: 'P-0104', source: ['ORDER', 'L-1190', 'L-1190'] },
  { day: -7, clock: '10:15', type: 'RECEIVED', productId: '502', quantity: 50, onHand: 50, reserved: 0, lot: 'P-0104', source: ['SHIPMENT', '104', 'P-0104'], act: ['RECEIVING', '104', 'P-0104'] },
  { day: -8, clock: '11:40', type: 'RECEIVED', productId: '501', quantity: 200, onHand: 200, reserved: 0, lot: 'P-0097', source: ['SHIPMENT', '97', 'P-0097'], act: ['RECEIVING', '97', 'P-0097'] },
  { day: -16, clock: '12:20', type: 'DEFECT', productId: '504', quantity: 2, onHand: 61, reserved: 0, lot: 'P-0098', source: ['SHIPMENT', '98', 'P-0098'], act: ['RECEIVING', '98', 'P-0098'] },
  { day: -16, clock: '12:20', type: 'RECEIVED', productId: '504', quantity: 61, onHand: 61, reserved: 0, lot: 'P-0098', source: ['SHIPMENT', '98', 'P-0098'], act: ['RECEIVING', '98', 'P-0098'] },
  { day: -16, clock: '11:05', type: 'RECEIVED', productId: '503', quantity: 13, onHand: 13, reserved: 0, lot: 'P-0089', source: ['SHIPMENT', '89', 'P-0089'], act: ['RECEIVING', '89', 'P-0089'] },
  { day: -16, clock: '11:00', type: 'RECEIVED', productId: '501', quantity: 84, onHand: 84, reserved: 0, lot: 'P-0088', source: ['SHIPMENT', '88', 'P-0088'], act: ['RECEIVING', '88', 'P-0088'] },
];

export function mockStockMovements(today: string) {
  return MOVEMENTS.map((seed, index) => ({
    id: `MV-${String(MOVEMENTS.length - index).padStart(4, '0')}`,
    at: tashkentIso(addDays(today, seed.day), seed.clock),
    type: seed.type,
    productId: seed.productId,
    productName: NAMES[seed.productId] ?? seed.productId,
    quantity: seed.quantity,
    onHand: seed.onHand,
    reserved: seed.reserved,
    lotNumber: seed.lot,
    source: { kind: seed.source[0], id: seed.source[1], number: seed.source[2] },
    act: seed.act ? { kind: seed.act[0], id: seed.act[1], number: seed.act[2] } : null,
  }));
}

/** Elchi'ga topshirish: kechagi yakunlangan akt va bugungi ochiq akt (chiqim yakunlanganda yoziladi). */
export function mockStockHandover(today: string) {
  return { last: { number: 'T-0230', at: tashkentIso(addDays(today, -1), '15:10'), quantity: 12, parcels: 12 }, openNumber: 'T-0231' };
}

/** Hali qaytarilmagan brak: qabulda (P-0098) va qaytgan posilkadan (BA-0041, BA-0042); OT-0001 — topshirish akti. */
export function mockStockDefects(today: string, receivedAt: (shipmentId: string) => string | null) {
  return {
    items: [
      {
        id: 'DF-0098', productId: '504', productName: NAMES['504'], quantity: 2, origin: 'RECEIVING' as const, shipmentId: '98', shipmentNumber: 'P-0098',
        orderNumber: null, act: null, at: receivedAt('98') ?? tashkentIso(addDays(today, -16), '12:20'), comment: '2 ta shishaning qopqog‘i singan',
      },
      {
        id: 'DF-0041', productId: '502', productName: NAMES['502'], quantity: 1, origin: 'RETURN' as const, shipmentId: null, shipmentNumber: null,
        orderNumber: 'L-1012', act: { id: 'BA-0041', number: 'BA-0041' }, at: tashkentIso(addDays(today, -1), '11:05'), comment: null,
      },
      {
        id: 'DF-0042', productId: '503', productName: NAMES['503'], quantity: 1, origin: 'RETURN' as const, shipmentId: null, shipmentNumber: null,
        orderNumber: 'L-1031', act: { id: 'BA-0042', number: 'BA-0042' }, at: tashkentIso(today, '10:30'), comment: null,
      },
    ],
    returnAct: { id: 'OT-0001', number: 'OT-0001', readyAt: tashkentIso(today, '14:30'), quantity: 4 },
  };
}

/**
 * Taklif fe-41 §4: brak rasmlari (omborchi saralashda oladi) — ochiq havola. Namuna: choynak (BA-0042) — 2 ta rasm,
 * termos qabulda — 1 ta, tarozi — rasm yo'q.
 */
const photo = (label: string, tone: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="${tone}"/><text x="160" y="128" font-family="sans-serif" font-size="20" text-anchor="middle" fill="#3a4256">${label}</text></svg>`)}`;
export const MOCK_DEFECT_PHOTOS: Record<string, string[]> = {
  'DF-0042': [photo('Korpusda yoriq', '#e8edfd'), photo('Qopqoq yopilmaydi', '#f4f6fa')],
  'DF-0098': [photo('Qopqoq singan', '#f4f6fa')],
};

/** Hozir sanalayotgan postavka (dizayn: P-0112 — 100 e'lon, 98 sanaldi, 2 brak) va bandni ushlagan buyurtmalar. */
export const MOCK_COUNTING = [{ shipmentId: '112', number: 'P-0112', productId: '501', productName: NAMES['501'], declared: 100, counted: 98, defective: 2 }];

export const MOCK_RESERVED_ORDERS = [
  { productId: '501', orders: ['L-1262', 'L-1245', 'L-1276', 'L-1250', 'L-1218', 'L-1204', 'L-1197', 'L-1183'] },
  { productId: '502', orders: ['L-1241', 'L-1236', 'L-1222', 'L-1209'] },
  { productId: '503', orders: ['L-1258', 'L-1213'] },
  { productId: '504', orders: ['L-1232'] },
];

// ── «Muddat < 60 kun» (holatlar 1.3 / 1.4) — Namuna Farm namunasi ─────────────

/** `stock-expiry`: P-0120-2 muddatiga 50 kun (sotuvdan chiqarilgan), P-0120-1 — 259 kun (sotuvda). */
export function mockExpiryLots(today: string, warning: boolean) {
  const lot = (suffix: string, days: number, onHand: number, receivedDays: number) => {
    const expiryDate = addDays(today, days);
    const saleUntil = addDays(expiryDate, -60);
    return {
      id: `120-${suffix}`, number: `P-0120-${suffix}`, shipmentId: '120', productId: '511', productName: NAMES['511'],
      receivedAt: tashkentIso(addDays(today, -receivedDays), '10:00'), declared: onHand, received: onHand, defective: 0, onHand,
      status: days < 60 ? ('WITHDRAWN' as const) : ('ON_SALE' as const), expiryDate, daysLeft: days, saleUntil, cell: 'D-01-2',
      expiryWarning: days >= 60 && saleUntil <= addDays(today, 14),
    };
  };
  return warning ? [lot('1', 70, 140, 40)] : [lot('2', 50, 60, 40), lot('1', 259, 140, 40)];
}

/** Farm paneli: omborda 200 (60 tasi sotuvdan chiqarilgan), sotuvda bor 140. */
export function mockExpiryDashboard(warning: boolean) {
  const onHand = warning ? 140 : 200;
  const totals = { onHand, reserved: 0, available: 140, inTransit: 0, outForDelivery: 0, sold: 0, returned: 0, defective: 0 };
  return { stock: [{ productId: '511', productName: NAMES['511'], variantId: '51101', sku: 'SKU-511', ...totals }], stockTotals: totals, money: { held: 0, payable: 0, paid: 0 } };
}
