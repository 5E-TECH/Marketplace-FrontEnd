import type { CabinetShipment, CabinetShipmentStatus } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { addDays } from '../../../shared/lib/tashkentTime';

/** Holat tablari (optovik-postavkalar): son 0 bo'lsa ham ko'rinadi (komponentlar-E §5). */
export const SHIPMENT_TABS = ['ALL', 'DECLARED', 'IN_TRANSIT', 'RECEIVED', 'DISCREPANCY', 'CANCELLED'] as const;
export type ShipmentTab = (typeof SHIPMENT_TABS)[number];

/** «Kelish:» tayyor oraliqlari; telefon varag'ida — «dan / gacha» sanalari (custom). */
export const ARRIVAL_PRESETS = ['today', 'week', 'month'] as const;
export type ArrivalPreset = (typeof ARRIVAL_PRESETS)[number];

export interface ShipmentFilters {
  query: string;
  productId: string;
  /** Kelish sanasi oralig'i, `YYYY-MM-DD`; bo'sh — chegarasiz. */
  from: string;
  to: string;
}

export const EMPTY_FILTERS: ShipmentFilters = { query: '', productId: '', from: '', to: '' };

export const isAwaiting = (status: CabinetShipmentStatus) => status === 'DECLARED' || status === 'IN_TRANSIT';
export const isReceived = (status: CabinetShipmentStatus) => status === 'RECEIVED' || status === 'DISCREPANCY';

export function presetRange(preset: ArrivalPreset, today: string): { from: string; to: string } {
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'week') return { from: today, to: addDays(today, 7) };
  return { from: addDays(today, -30), to: today };
}

/** Joriy oraliq qaysi tayyor tanlovga mos — `''` (hammasi), preset yoki `custom`. */
export function presetOf(filters: Pick<ShipmentFilters, 'from' | 'to'>, today: string): ArrivalPreset | 'custom' | '' {
  if (!filters.from && !filters.to) return '';
  return ARRIVAL_PRESETS.find((preset) => {
    const range = presetRange(preset, today);
    return range.from === filters.from && range.to === filters.to;
  }) ?? 'custom';
}

/** Qidiruv: postavka raqami, mahsulot nomi yoki shtrix-kod; mahsulot va kelish oralig'i. */
export function matchesFilters(shipment: CabinetShipment, filters: ShipmentFilters): boolean {
  const query = filters.query.trim().toLocaleLowerCase();
  if (query && !shipment.number.toLocaleLowerCase().includes(query)
    && !shipment.items.some((item) => item.productName.toLocaleLowerCase().includes(query) || (item.barcode ?? '').includes(query))) return false;
  if (filters.productId && !shipment.items.some((item) => item.productId === filters.productId)) return false;
  if (filters.from && shipment.expectedAt < filters.from) return false;
  if (filters.to && shipment.expectedAt > filters.to) return false;
  return true;
}

export const activeFilterCount = (filters: ShipmentFilters) => [filters.productId, filters.from || filters.to].filter(Boolean).length;

export function tabCounts(items: readonly CabinetShipment[]): Record<ShipmentTab, number> {
  const counts = Object.fromEntries(SHIPMENT_TABS.map((tab) => [tab, 0])) as Record<ShipmentTab, number>;
  for (const item of items) {
    counts.ALL += 1;
    counts[item.status] += 1;
  }
  return counts;
}

/** Oxirgi ariza tepada: yaratilgan vaqt, teng bo'lsa raqam. */
export function sortShipments(items: readonly CabinetShipment[]): CabinetShipment[] {
  return [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.number.localeCompare(a.number));
}

/** Mahsulot filtri: postavkalarda uchragan mahsulotlar, nomi bo'yicha. */
export function productOptions(items: readonly CabinetShipment[]): { value: string; label: string }[] {
  const names = new Map<string, string>();
  for (const item of items) for (const row of item.items) if (!names.has(row.productId)) names.set(row.productId, row.productName);
  return [...names].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
}

/** Kartochkalar: kelmoqda (e'lon + yo'lda), omborga kirdi (yaroqli, pilot boshidan), qabulda brak. */
export function shipmentKpis(items: readonly CabinetShipment[]) {
  const byNumber = (a: CabinetShipment, b: CabinetShipment) => a.number.localeCompare(b.number);
  const incoming = items.filter((item) => isAwaiting(item.status)).sort(byNumber);
  const received = items.filter((item) => isReceived(item.status));
  const defective = received.filter((item) => item.defect > 0).sort(byNumber);
  return {
    incoming: { quantity: incoming.reduce((sum, item) => sum + item.declared, 0), numbers: incoming.map((item) => item.number) },
    received: { quantity: received.reduce((sum, item) => sum + item.accepted, 0), count: received.length },
    defect: { quantity: defective.reduce((sum, item) => sum + item.defect, 0), numbers: defective.map((item) => item.number) },
  };
}

export type ShipmentAction = 'open' | 'edit' | 'sent' | 'cancel' | 'act';

/** ⋯ menyusi (holatlar 2): e'lon qilingan — ochish, tahrir, «Jo'natdim», bekor; qabul qilingan — ochish va akt PDF. */
export function shipmentActions(shipment: CabinetShipment, canChange: boolean): ShipmentAction[] {
  if (shipment.status === 'DECLARED' && canChange) return ['open', 'edit', 'sent', 'cancel'];
  if (isReceived(shipment.status)) return ['open', 'act'];
  return ['open'];
}

/** «Kiritdi»: optovik o'zi (kabinet), ombor yoki admin (nomidan). */
export function authorKind(shipment: CabinetShipment): 'byYou' | 'byWarehouse' | 'byAdmin' {
  if (shipment.declaredBy.role === 'WHOLESALER') return 'byYou';
  return shipment.declaredBy.role === 'WAREHOUSE' ? 'byWarehouse' : 'byAdmin';
}
