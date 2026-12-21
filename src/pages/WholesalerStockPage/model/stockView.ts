import { hasMovement, isIncoming, ranOut, stockByProduct } from '../../../features/wholesalerCabinet/lib/panelStats';
import type { CabinetShipment, StockRow, StockTotals } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import type {
  StockDefect, StockDefects, StockInProgress, StockLotView, StockMovement, StockMovementType,
} from '../../../features/wholesalerCabinet/model/stockTypes';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';

/** SKU bo'yicha qoldiq qatori (optovik-qoldiq «SKU bo‘yicha qoldiq»): panel raqamlari + taklif §9 qaytish va brak manbasi. */
export interface SkuRow {
  productId: string;
  name: string;
  barcode: string | null;
  onHand: number;
  reserved: number;
  available: number;
  inTransit: number;
  /** «P-0112» — omborga kelayotgan postavkalar. */
  incoming: string[];
  /** Qaytmoqda (omborda saralanmoqda + Elchi'da); taklif kelmasa — null («—»). */
  returning: number | null;
  defective: number;
  /** Brak manbasi: «P-0098» (qabulda) yoki «BA-0041» (qaytgan posilka akti). */
  defectRefs: string[];
  soldOut: boolean;
}

export type SkuChip = 'soldOut' | 'expiry' | 'defect';

/** Shtrix-kod: mahsulot DTO sida yo'q — postavka qatorlaridan (birinchi topilgani). */
export function barcodeOf(productId: string, shipments: readonly CabinetShipment[]): string | null {
  for (const shipment of shipments) {
    const line = shipment.items.find((item) => item.productId === productId && item.barcode);
    if (line?.barcode) return line.barcode;
  }
  return null;
}

/** Brak qatori uchun manba raqami. */
export const defectRef = (defect: StockDefect) =>
  defect.origin === 'RECEIVING' ? defect.shipmentNumber ?? defect.act?.number ?? '' : defect.act?.number ?? defect.orderNumber ?? '';

/** Panel qatorlari (variant bo'yicha) → mahsulot qatori; harakati bo'lmagan mahsulot (hali kelmagan) chiqmaydi. */
export function skuRows(
  stock: readonly StockRow[],
  shipments: readonly CabinetShipment[],
  inProgress: StockInProgress | null,
  defects: StockDefects | null,
): SkuRow[] {
  const totals = stockByProduct(stock);
  const names = new Map(stock.map((row) => [row.productId, row.productName]));
  return [...totals.entries()]
    .filter(([, value]) => hasMovement(value))
    .map(([productId, value]) => {
      const returning = inProgress?.returning.find((item) => item.productId === productId);
      return {
        productId,
        name: names.get(productId) ?? productId,
        barcode: barcodeOf(productId, shipments),
        onHand: value.onHand,
        reserved: value.reserved,
        available: value.available,
        inTransit: value.inTransit,
        incoming: shipments
          .filter((shipment) => isIncoming(shipment) && shipment.items.some((item) => item.productId === productId))
          .map((shipment) => shipment.number)
          .sort(),
        returning: inProgress ? (returning ? returning.sorting + returning.atCourier : 0) : null,
        defective: value.defective,
        defectRefs: [...new Set((defects?.items ?? []).filter((item) => item.productId === productId).map(defectRef).filter(Boolean))],
        soldOut: ranOut(value),
      };
    });
}

export interface SkuTotals {
  count: number;
  onHand: number;
  reserved: number;
  available: number;
  inTransit: number;
  returning: number | null;
  defective: number;
}

export function skuTotals(rows: readonly SkuRow[]): SkuTotals {
  return rows.reduce<SkuTotals>(
    (sum, row) => ({
      count: sum.count + 1,
      onHand: sum.onHand + row.onHand,
      reserved: sum.reserved + row.reserved,
      available: sum.available + row.available,
      inTransit: sum.inTransit + row.inTransit,
      returning: sum.returning === null || row.returning === null ? null : sum.returning + row.returning,
      defective: sum.defective + row.defective,
    }),
    { count: 0, onHand: 0, reserved: 0, available: 0, inTransit: 0, returning: 0, defective: 0 },
  );
}

/** Muddati 60 kundan kam qolib sotuvdan chiqarilgan partiyalar (OMB-3). */
export const withdrawnLots = (lots: readonly StockLotView[]) => lots.filter((lot) => lot.status === 'WITHDRAWN' && lot.onHand > 0);
/** Muddati yaqin (taklif `expiryWarning`; necha kun oldin — [TZ’da yo‘q]). */
export const warningLots = (lots: readonly StockLotView[]) => lots.filter((lot) => lot.status === 'ON_SALE' && lot.expiryWarning && lot.onHand > 0);
/** Muddati kuzatiladigan partiyalar (BAD, kosmetika, oziq-ovqat). */
export const trackedLots = (lots: readonly StockLotView[]) => lots.filter((lot) => lot.expiryDate !== null && lot.status !== 'EMPTY');

/** «Muddat < 60 kun» — e'tibor talab qiladigan partiyalar: sotuvdan chiqarilgan va muddati yaqinlashgan. */
export const expiryAlertLots = (lots: readonly StockLotView[]) => [...withdrawnLots(lots), ...warningLots(lots)];

export function chipCounts(rows: readonly SkuRow[], lots: readonly StockLotView[]): Record<SkuChip, number> {
  return {
    soldOut: rows.filter((row) => row.soldOut).length,
    expiry: expiryAlertLots(lots).length,
    defect: rows.filter((row) => row.defective > 0).length,
  };
}

export function filterSkuRows(rows: readonly SkuRow[], productId: string, chip: SkuChip | null): SkuRow[] {
  return rows.filter((row) => (!productId || row.productId === productId) && (chip !== 'soldOut' || row.soldOut) && (chip !== 'defect' || row.defective > 0));
}

/** Omborga kelmoqda: e'lon qilingan va yo'ldagi postavkalar — jami dona va raqamlar (o'sish tartibida). */
export function incomingSummary(shipments: readonly CabinetShipment[]): { quantity: number; numbers: string[] } {
  const waiting = shipments.filter(isIncoming);
  return { quantity: waiting.reduce((sum, item) => sum + item.declared, 0), numbers: waiting.map((item) => item.number).sort() };
}

export function returningSummary(inProgress: StockInProgress | null): { sorting: number; atCourier: number } | null {
  if (!inProgress) return null;
  return inProgress.returning.reduce((sum, item) => ({ sorting: sum.sorting + item.sorting, atCourier: sum.atCourier + item.atCourier }), { sorting: 0, atCourier: 0 });
}

/** Partiyalar jadvali qatori: qabul qilingan partiya yoki hozir sanalayotgan postavka (`COUNTING`). */
export interface LotRow {
  id: string;
  number: string;
  shipmentId: string;
  productId: string;
  productName: string;
  /** `YYYY-MM-DD` yoki ISO. */
  receivedAt: string;
  declared: number;
  /** Yaroqli qabul (kelgan − brak) yoki sanalgan. */
  accepted: number;
  defective: number;
  /** Sanalayotgan partiyada — null («—»). */
  onHand: number | null;
  counting: boolean;
  lot: StockLotView | null;
}

/** Partiya kuni (Toshkent): `YYYY-MM-DD` o'zi yoki ISO vaqtdan. */
export const lotDay = (receivedAt: string) => (/^\d{4}-\d{2}-\d{2}$/.test(receivedAt) ? receivedAt : tashkentDate(Date.parse(receivedAt)));

/** Sanalayotgan postavkalar tepada, keyin qabul qilinganlar — kun bo'yicha yangisi tepada, bir kunda katta raqam tepada. */
export function lotRows(lots: readonly StockLotView[], receiving: StockInProgress['receiving'], today: string): LotRow[] {
  const counting: LotRow[] = receiving
    .filter((item) => !lots.some((lot) => lot.shipmentId === item.shipmentId && lot.productId === item.productId))
    .map((item) => ({
      id: `counting-${item.shipmentId}-${item.productId}`, number: item.number, shipmentId: item.shipmentId, productId: item.productId, productName: item.productName,
      receivedAt: today, declared: item.declared, accepted: item.counted, defective: item.defective, onHand: null, counting: true, lot: null,
    }));
  const received: LotRow[] = [...lots]
    .sort((a, b) => lotDay(b.receivedAt).localeCompare(lotDay(a.receivedAt)) || b.number.localeCompare(a.number, undefined, { numeric: true }))
    .map((lot) => ({
      id: lot.id, number: lot.number, shipmentId: lot.shipmentId, productId: lot.productId, productName: lot.productName, receivedAt: lot.receivedAt,
      declared: lot.declared, accepted: Math.max(0, lot.received - lot.defective), defective: lot.defective,
      onHand: lot.status === 'COUNTING' ? null : lot.onHand, counting: lot.status === 'COUNTING', lot,
    }));
  return [...counting, ...received];
}

// ── Harakatlar jurnali ─────────────────────────────────────────────────────

export type MovementPeriod = 'today' | 'yesterday' | 'week' | 'month';
export const MOVEMENT_PERIODS: readonly MovementPeriod[] = ['today', 'yesterday', 'week', 'month'];

export function movementRange(period: MovementPeriod, today: string): { from: string; to: string } {
  if (period === 'yesterday') {
    const day = addDays(today, -1);
    return { from: day, to: day };
  }
  if (period === 'week') return { from: addDays(today, -6), to: today };
  if (period === 'month') return { from: addDays(today, -29), to: today };
  return { from: today, to: today };
}

export function filterMovements(items: readonly StockMovement[], type: StockMovementType | '', productId: string): StockMovement[] {
  return items.filter((item) => (!type || item.type === type) && (!productId || item.productId === productId));
}

/**
 * Jurnaldagi ko'rinish turi: backend turi yoki alohida «Optovikka topshirildi». Backend optovikka OT-akt bilan
 * topshirishni (ombordagi `RETURN_TO_SUPPLIER`) `WRITTEN_OFF` qilib, manba va hujjatni `HANDOVER` OT-… bilan beradi;
 * oddiy hisobdan chiqarish (ombor tuzatishi) manbasi `ADJUSTMENT`.
 */
export type MovementKind = StockMovementType | 'TO_WHOLESALER';

export function movementKind(item: Pick<StockMovement, 'type' | 'source' | 'act'>): MovementKind {
  if (item.type !== 'WRITTEN_OFF') return item.type;
  return item.source.kind === 'HANDOVER' || item.act?.kind === 'HANDOVER' ? 'TO_WHOLESALER' : item.type;
}

/** Badge rangi (optovik-qoldiq): kirim — yashil, band — ko'k, qaytdi — kulrang, brak — qizil, chiqim va optovikka topshirish — sariq. */
export const MOVEMENT_TONE: Record<MovementKind, 'success' | 'info' | 'neutral' | 'danger' | 'warning'> = {
  RECEIVED: 'success', RESERVED: 'info', RELEASED: 'neutral', SHIPPED: 'warning', RETURNED: 'neutral', DEFECT: 'danger', WRITTEN_OFF: 'danger',
  TO_WHOLESALER: 'warning',
};

/** «+20», «+1», «−12» (haqiqiy minus belgisi). */
export const signed = (value: number) => (value < 0 ? `−${Math.abs(value)}` : `+${value}`);

/** Miqdor yozuvi: «+1 band» (band, band bo'shadi), «+1 brak», qolganlari — «+20 dona». */
export const quantityKey = (type: StockMovementType) =>
  type === 'RESERVED' || type === 'RELEASED' ? 'wc.stock.moves.qtyReserved' as const : type === 'DEFECT' ? 'wc.stock.moves.qtyDefect' as const : 'wc.stock.moves.qtyUnit' as const;

/** Bitta qatorda hammasi bandda bo'lsa (yoki qolgani bitta partiyada) — «shundan 8 tasi bandda» shu partiyaga tegishli. */
export function lotReserved(lot: StockLotView, lots: readonly StockLotView[], reserved: number): number | null {
  if (reserved <= 0 || lot.onHand <= 0) return null;
  const holding = lots.filter((item) => item.productId === lot.productId && item.onHand > 0 && item.status !== 'COUNTING');
  return holding.length === 1 && holding[0].id === lot.id ? Math.min(reserved, lot.onHand) : null;
}

/** Faol filtrlar soni (telefon «Filtrlar» tugmasi). */
export const activeFilterCount = (type: string, productId: string, period: MovementPeriod) => [type, productId, period !== 'today' ? period : ''].filter(Boolean).length;

/** Panel nolmi (omborda hech narsa yo'q, kelayotgan ham yo'q) — bo'sh holat (holatlar 1.1). */
export const isEmptyStock = (totals: StockTotals | null, rows: readonly SkuRow[]) => rows.length === 0 && (!totals || (totals.onHand === 0 && totals.inTransit === 0));
