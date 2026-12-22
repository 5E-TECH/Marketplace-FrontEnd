import { addDays } from '../utils';

/**
 * «SKU va yacheykalar» (FE-39) mock bazasi: yacheykalar ma'lumotnomasi (BE-59 `inventory.warehouse_cell`), SKU ning
 * asosiydan boshqa yacheykalardagi donasi (BE-59 `inventory.stock_cell`), harakatlar jurnali (BE-16 `stock_movement`)
 * va tuzatish so'rovlari (taklif §8). Namuna — ombor-yacheykalar (9 yacheyka: A-01-1…3, B-02-1…3, C-03-1…3) va ombor-sku
 * (Simsiz quloqchinlarning bugungi harakatlari).
 */
export interface MockCell {
  id: string;
  /** Katta harfda (BE-59: ombor ichida `upper(code)` noyob). */
  code: string;
  zone: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Taklif §5 (`POST /warehouse/cells/labels`) — ichki holat; BE-59 `GET /warehouse/cells` javobida yo'q. */
  labelPrintedAt: string | null;
}

/** BE-59 `stock_cell`: SKU ning asosiy (`stock.cell`) yacheykasidan boshqa yacheykadagi donasi. */
export interface MockPlacement {
  variantId: string;
  cellId: string;
  quantity: number;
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
  let id = 0;
  const cell = (code: string, created: string, label: string | null): MockCell => {
    id += 1;
    return { id: String(id), code, zone: code.split('-')[0], isActive: true, createdAt: created, updatedAt: created, labelPrintedAt: label };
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

/**
 * Simsiz quloqchinlar (50101): bugun 5 ta harakat — qaytgan 1 dona va to'rtta band (ombor-sku 2-bo'lim). Maydonlar —
 * BE-16 `stock_movement` (lid raqami va xodim ismi backendda yo'q: bron — `referenceId`, xodim — `actorId`).
 */
export function mockMovements(today: string): MockMovement[] {
  const row = (id: string, clock: string, type: string, reservedAfter: number, extra: Partial<MockMovement>): MockMovement => ({
    id, variantId: '50101', type, quantity: 1, onHandAfter: 128, reservedAfter, referenceType: 'RESERVATION', referenceId: id,
    reason: null, actorId: null, createdAt: tashkentIso(today, clock), ...extra,
  });
  return [
    row('9105', '14:24', 'RESERVE', 8, { referenceId: '1262' }),
    row('9104', '14:01', 'RESERVE', 7, { referenceId: '1245' }),
    row('9103', '13:55', 'RESERVE', 6, { referenceId: '1276' }),
    row('9102', '12:47', 'RESERVE', 5, { referenceId: '1250' }),
    row('9101', '10:21', 'RETURN', 4, { referenceType: 'RETURN_INSPECTION', referenceId: '31', reason: 'saralash: sotuvga yaroqli', actorId: 'U-0005' }),
    // P-0097 qabuli (8 kun oldin) — «Bugun» filtrida chiqmaydi, «30 kun»da chiqadi.
    row('9001', '11:05', 'INBOUND', 0, {
      referenceType: 'INBOUND_SHIPMENT', referenceId: '97', reason: 'Postavka P-0097', actorId: 'U-0005', onHandAfter: 200,
      quantity: 200, createdAt: tashkentIso(addDays(today, -8), '11:05'),
    }),
  ];
}
