import { matchesScanCode } from '../../../features/inbound/lib/scanRules';
import type { InboundShipment, StockLot, WarehouseStockRow } from '../../../features/inbound/model/inboundTypes';
import type { HandoverAct, PickList, PickTask, WarehouseReturn } from '../../../features/fulfillment/model/fulfillmentTypes';
import { leadNumber } from '../../../shared/lib/leadNumber';

/** To'lqin chizig'ining bo'lagi: qadoqlandi, yig'ilmoqda, navbatda. */
export type WaveSegment = 'packed' | 'picking' | 'queued';

export interface WaveSummary {
  total: number;
  packed: number;
  picking: number;
  /** Yig'ilayotgan birinchi buyurtma («L-1276»). */
  pickingOrder: string | null;
  queued: number;
  /** Oldingi kundan qolgan — to'lqin kechikmoqda. */
  overdue: number;
  segments: WaveSegment[];
}

const live = (task: PickTask) => task.status !== 'CANCELLED';

/**
 * Bugungi to'lqin (ombor-bugun, OMB-4): `pick-list` dagi bugungi va kechikkan vazifalar. Qadoqlangan va Elchi'ga
 * topshirilgan — «Qadoqlandi»; yig'ilgan yoki yig'ish boshlangan — «Yig'ilmoqda»; boshlanmagan — «Navbatda».
 * Topshirilgan posilka `pick-list` dan chiqadi — bugungi aktlardagi (ro'yxatda yo'q) posilkalar «Qadoqlandi»ga qo'shiladi.
 */
export function waveSummary(list: PickList | undefined, actsToday: readonly Pick<HandoverAct, 'items'>[] = []): WaveSummary {
  const tasks = (list?.items ?? []).filter(live);
  const listed = new Set(tasks.map((task) => task.orderId));
  const handed = new Set(actsToday.flatMap((act) => act.items.map((item) => item.orderId)).filter((orderId) => !listed.has(orderId))).size;
  const packed = tasks.filter((task) => task.status === 'PACKED' || task.status === 'HANDED_OVER');
  const picking = tasks.filter((task) => task.status === 'PICKED' || (task.status === 'TO_PICK' && task.pickedQty > 0));
  const queued = tasks.filter((task) => task.status === 'TO_PICK' && task.pickedQty === 0);
  return {
    total: tasks.length + handed,
    packed: packed.length + handed,
    picking: picking.length,
    pickingOrder: picking[0]?.orderNumber ?? null,
    queued: queued.length,
    overdue: tasks.filter((task) => task.overdue && task.status !== 'PACKED' && task.status !== 'HANDED_OVER').length,
    segments: [...Array.from({ length: packed.length + handed }, () => 'packed' as const), ...picking.map(() => 'picking' as const), ...queued.map(() => 'queued' as const)],
  };
}

/** Kutilayotgan postavka holati: hozir qabulda, kechikdi (kelish sanasi o'tdi), bugun, ertaga yoki sana. */
export type ArrivalKind = 'receiving' | 'late' | 'today' | 'tomorrow' | 'later';

export function arrivalKind(shipment: Pick<InboundShipment, 'expectedAt'>, today: string, tomorrow: string, receiving: boolean): ArrivalKind {
  if (receiving) return 'receiving';
  if (shipment.expectedAt < today) return 'late';
  if (shipment.expectedAt === today) return 'today';
  return shipment.expectedAt === tomorrow ? 'tomorrow' : 'later';
}

/** Kelish sanasidan necha kun o'tdi. */
export const lateDays = (expectedAt: string, today: string) => Math.max(1, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${expectedAt}T00:00:00Z`)) / 86_400_000));

/** Optovikka qaytariladigan brak: qoldiqdagi `defect` (qabul va saralash brakı) — SKU bo'yicha. */
export const defectRows = (rows: readonly WarehouseStockRow[]) => rows.filter((row) => row.defect > 0).sort((a, b) => b.defect - a.defect);

/**
 * Diqqat talab qiladigan partiyalar (ombor-muddat): muddati o'tgan yoki 60 kundan kam qolgani sabab sotuvdan
 * chiqarilgan — eng yaqini tepada.
 */
export function attentionLots(lots: readonly StockLot[], today: string): StockLot[] {
  return lots.filter((lot) => lot.quantity > 0 && (lot.blocked || lot.expiryDate < today)).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

export interface StockTotals {
  onHand: number;
  skus: number;
  cells: number;
  reserved: number;
  reservedToday: number;
  reservedTomorrow: number;
  available: number;
  defect: number;
}

export function stockTotals(rows: readonly WarehouseStockRow[]): StockTotals {
  const sum = (pick: (row: WarehouseStockRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
  return {
    onHand: sum((row) => row.onHand),
    skus: rows.filter((row) => row.onHand > 0).length,
    cells: new Set(rows.filter((row) => row.onHand > 0).map((row) => row.cell).filter(Boolean)).size,
    reserved: sum((row) => row.reserved),
    reservedToday: sum((row) => row.reservedToday),
    reservedTomorrow: sum((row) => row.reservedTomorrow),
    available: sum((row) => row.available),
    defect: sum((row) => row.defect),
  };
}

export interface ScanSources {
  awaiting: readonly InboundShipment[];
  tasks: readonly PickTask[];
  returns: readonly WarehouseReturn[];
  stock: readonly WarehouseStockRow[];
}

/**
 * Umumiy skan (ombor-bugun): kod turiga qarab sahifa. Kutilayotgan postavka tovari — «Postavka qabuli» (bitta mos
 * kelsa shu postavka); bugungi posilka QR kodi yoki trek — «Elchi’ga topshirish»; qaytgan posilka — «Qaytganlar»;
 * SKU, shtrix-kod yoki yacheyka — «Qoldiq» (shu kod bilan qidiruv). Mos kelmasa — `null`.
 */
export function routeScan(raw: string, sources: ScanSources): string | null {
  const code = raw.trim();
  if (!code) return null;
  const upper = code.toUpperCase();
  const inbound = sources.awaiting.filter((shipment) => shipment.items.some((line) => matchesScanCode(line, code)));
  if (inbound.length === 1) return `/warehouse?shipment=${encodeURIComponent(inbound[0].id)}`;
  if (inbound.length > 1) return '/warehouse';
  if (sources.tasks.some((task) => task.parcel.qrCodeToken === code || task.parcel.shipmentId === code || task.orderNumber.toUpperCase() === upper)) return '/warehouse/handover';
  if (sources.returns.some((item) => item.shipmentId === code || leadNumber(item.orderId).toUpperCase() === upper)) return '/warehouse/returns';
  const stock = sources.stock.find((row) => row.barcode === code || row.sku?.toUpperCase() === upper || row.cell?.toUpperCase() === upper);
  if (stock) return `/warehouse/stock?q=${encodeURIComponent(code)}`;
  return null;
}
