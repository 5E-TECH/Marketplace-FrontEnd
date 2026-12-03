import type { PickList } from '../../fulfillment/model/fulfillmentTypes';
import type { InboundShipment, WarehouseStockRow } from '../model/inboundTypes';

/** Band turgan vazifa holatlari: qadoqlangani ham Elchi'ga topshirilguncha band. */
const RESERVED = new Set(['TO_PICK', 'PICKED', 'PACKED']);

/** To'lqindagi dona — SKU bo'yicha (katta harf). `onlyDate` — faqat shu yig'ish kuni (ertangi ro'yxatda bugungisi ham bor). */
export function waveBySku(list: PickList | undefined, onlyDate?: string): Map<string, number> {
  const map = new Map<string, number>();
  for (const task of list?.items ?? []) {
    if (!RESERVED.has(task.status) || (onlyDate && task.pickDate !== onlyDate)) continue;
    for (const line of task.lines) {
      if (!line.sku) continue;
      const key = line.sku.toUpperCase();
      map.set(key, (map.get(key) ?? 0) + line.quantity);
    }
  }
  return map;
}

/** Qabul braki — variant bo'yicha (backend optovik kabinetidagi «brak» ham qabul `defective_qty` dan hisoblanadi). */
export function receivedDefects(shipments: readonly InboundShipment[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const shipment of shipments) for (const item of shipment.items) if (item.defect > 0) map.set(item.variantId, (map.get(item.variantId) ?? 0) + item.defect);
  return map;
}

export interface StockGapSources {
  today: PickList | undefined;
  tomorrow: PickList | undefined;
  tomorrowDate: string;
  received: readonly InboundShipment[];
}

/**
 * Backend bermagan maydonlarni (`absent`) real ro'yxatlardan to'ldiradi: bugungi band — bugungi `pick-list` (kechikkanlar
 * bilan), ertangi — ertangi ro'yxatning faqat ertangi kuni; brak — qabul qilingan postavkalardagi brak. Backend bergan
 * maydon o'zgarmaydi.
 */
export function fillStockGaps(rows: readonly WarehouseStockRow[], sources: StockGapSources): WarehouseStockRow[] {
  if (!rows.some((row) => row.absent?.length)) return [...rows];
  const today = waveBySku(sources.today);
  const tomorrow = waveBySku(sources.tomorrow, sources.tomorrowDate);
  const defects = receivedDefects(sources.received);
  return rows.map((row) => {
    if (!row.absent?.length) return row;
    const key = row.sku?.toUpperCase() ?? '';
    return {
      ...row,
      ...(row.absent.includes('wave') ? { reservedToday: today.get(key) ?? 0, reservedTomorrow: tomorrow.get(key) ?? 0 } : {}),
      ...(row.absent.includes('defect') ? { defect: defects.get(row.variantId) ?? 0 } : {}),
    };
  });
}
