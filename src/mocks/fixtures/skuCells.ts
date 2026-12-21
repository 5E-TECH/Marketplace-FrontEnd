import { addDays } from '../utils';

/**
 * «SKU va yacheykalar» (FE-39) mock bazasi: yacheykalar ma'lumotnomasi (taklif BE-59 §2), harakatlar jurnali
 * (BE-16 `StockMovementDto` + taklif maydonlari §6) va tuzatish so'rovlari (§8). Namuna — ombor-yacheykalar
 * (9 yacheyka: A-01-1…3, B-02-1…3, C-03-1…3; C-03-2 va C-03-3 yorliqsiz) va ombor-sku (Simsiz quloqchinlarning bugungi
 * harakatlari).
 */
export interface MockCell {
  code: string;
  zone: string;
  rack: number;
  level: number;
  createdAt: string;
  labelPrintedAt: string | null;
}

export interface MockMovement {
  id: string;
  variantId: string;
  type: string;
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  reason: string | null;
  actorId: string | null;
  actorName: string | null;
  orderId: string | null;
  fromCell: string | null;
  toCell: string | null;
  createdAt: string;
}

export interface MockAdjustRequest {
  id: string;
  variantId: string;
  kind: 'CORRECTION' | 'WRITE_OFF';
  quantity: number;
  batch: string | null;
  lotId: string | null;
  reason: string;
  status: 'PENDING';
  requestedBy: string;
  requestedByName: string;
  createdAt: string;
}

/** Toshkent vaqti (UTC+5) — `YYYY-MM-DD` va `HH:MM`. */
export const tashkentIso = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();

export function mockCells(today: string): MockCell[] {
  const first = addDays(today, -17);
  const second = addDays(today, -8);
  const cell = (code: string, created: string, label: string | null): MockCell => {
    const [zone, rack, level] = code.split('-');
    return { code, zone, rack: Number(rack), level: Number(level), createdAt: created, labelPrintedAt: label };
  };
  return [
    cell('A-01-1', tashkentIso(second, '15:00'), tashkentIso(second, '15:20')),
    cell('A-01-2', tashkentIso(second, '15:00'), tashkentIso(second, '15:20')),
    cell('A-01-3', tashkentIso(first, '16:00'), tashkentIso(first, '16:10')),
    cell('B-02-1', tashkentIso(first, '16:00'), tashkentIso(first, '16:10')),
    cell('B-02-2', tashkentIso(first, '16:00'), tashkentIso(first, '16:10')),
    cell('B-02-3', tashkentIso(second, '15:00'), tashkentIso(second, '15:20')),
    cell('C-03-1', tashkentIso(first, '16:00'), tashkentIso(first, '16:10')),
    cell('C-03-2', tashkentIso(today, '14:10'), null),
    cell('C-03-3', tashkentIso(today, '14:10'), null),
  ];
}

/** Simsiz quloqchinlar (50101): bugun 5 ta harakat — qaytgan 1 dona va to'rtta band (ombor-sku 2-bo'lim). */
export function mockMovements(today: string): MockMovement[] {
  const row = (id: string, clock: string, type: string, reservedAfter: number, extra: Partial<MockMovement>): MockMovement => ({
    id, variantId: '50101', type, quantity: 1, onHandAfter: 128, reservedAfter, referenceType: 'RESERVATION', referenceId: id,
    reason: null, actorId: null, actorName: null, orderId: null, fromCell: null, toCell: null, createdAt: tashkentIso(today, clock), ...extra,
  });
  return [
    row('9105', '14:24', 'RESERVE', 8, { orderId: 'L-1262', reason: 'ertangi to‘lqin' }),
    row('9104', '14:01', 'RESERVE', 7, { orderId: 'L-1245', reason: 'ertangi to‘lqin' }),
    row('9103', '13:55', 'RESERVE', 6, { orderId: 'L-1276', reason: 'bugungi to‘lqin' }),
    row('9102', '12:47', 'RESERVE', 5, { orderId: 'L-1250', reason: 'bugungi to‘lqin' }),
    row('9101', '10:21', 'RETURN', 4, {
      referenceType: 'RETURN_INSPECTION', referenceId: '31', orderId: 'L-1029', reason: 'saralash: sotuvga yaroqli', actorId: 'U-0005', actorName: 'Otabek N.',
    }),
    // P-0097 qabuli (8 kun oldin) — «Bugun» filtrida chiqmaydi, «30 kun»da chiqadi.
    row('9001', '11:05', 'INBOUND', 0, {
      referenceType: 'INBOUND_SHIPMENT', referenceId: '97', reason: 'Postavka P-0097', actorId: 'U-0005', actorName: 'Otabek N.', onHandAfter: 200,
      quantity: 200, createdAt: tashkentIso(addDays(today, -8), '11:05'),
    }),
  ];
}
