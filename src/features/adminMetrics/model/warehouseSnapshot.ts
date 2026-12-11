import { useMemo } from 'react';
import { useHandoverActsQuery, usePickListQuery, useWarehouseReturnsQuery } from '../../fulfillment/api/fulfillmentQueries';
import { useAwaitingShipments, useLotsQuery, useWarehouseStockView } from '../../inbound/api/inboundQueries';
import type { InboundShipment, StockLot, WarehouseStockRow } from '../../inbound/model/inboundTypes';
import type { HandoverAct, WarehouseReturn } from '../../fulfillment/model/fulfillmentTypes';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { attentionLots, defectRows, stockTotals, waveSummary, type StockTotals, type WaveSummary } from '../../../pages/WarehouseTodayPage/model/todayView';

/**
 * Ombor holati (admin-panel «Omborda 206 dona», admin-hisobot-ombor): qoldiq va to'lqin davrga bog'liq emas — hozirgi
 * holat. Manba — omborchi sahifalari ishlatadigan real endpointlar (BE-17/BE-19): `/admin/inventory/stock|shipments|lots`,
 * `/warehouse/pick-list|handover-acts|returns`. Buyurtmalar ro'yxati so'ralmaydi.
 */
export interface WarehouseSnapshot {
  rows: WarehouseStockRow[];
  totals: StockTotals;
  /** Variant bo'yicha kutilayotgan postavka (birinchisi): «P-0112 · sanalmoqda». */
  inbound: Map<string, { shipment: InboundShipment; quantity: number }>;
  inboundTotal: number;
  inboundShipments: number;
  wholesalers: string[];
  outOfStock: WarehouseStockRow[];
  wave: WaveSummary;
  tomorrow: number;
  act: { code: string; scanned: number; total: number } | null;
  /** Saralanmagan qaytganlar (`/warehouse/returns`) va ulardan bugun kelganlari. */
  returns: WarehouseReturn[];
  returnsToday: WarehouseReturn[];
  returnsWaiting: number;
  attention: StockLot[];
  defects: WarehouseStockRow[];
  updatedAt: number;
}

export function useWarehouseSnapshot(today: string) {
  const stock = useWarehouseStockView(today);
  const awaiting = useAwaitingShipments();
  const wave = usePickListQuery(today);
  const nextWave = usePickListQuery(addDays(today, 1));
  const acts = useHandoverActsQuery();
  const returns = useWarehouseReturnsQuery();
  const lots = useLotsQuery();

  const snapshot = useMemo<WarehouseSnapshot | null>(() => {
    if (!stock.data) return null;
    const rows = stock.data;
    const inbound = new Map<string, { shipment: InboundShipment; quantity: number }>();
    for (const shipment of awaiting.items) {
      for (const item of shipment.items) {
        if (!inbound.has(item.variantId)) inbound.set(item.variantId, { shipment, quantity: item.declared });
      }
    }
    const actsToday: HandoverAct[] = (acts.data ?? []).filter((act) => act.createdAt.slice(0, 10) === today).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latest = actsToday[0] ?? null;
    const tomorrow = addDays(today, 1);
    const returnList = returns.data ?? [];
    const waveView = waveSummary(wave.data, actsToday);
    return {
      rows,
      totals: stockTotals(rows),
      inbound,
      inboundTotal: awaiting.items.reduce((sum, shipment) => sum + shipment.declared, 0),
      inboundShipments: awaiting.items.length,
      wholesalers: [...new Set(rows.map((row) => row.wholesalerName).filter((name): name is string => Boolean(name)))],
      outOfStock: rows.filter((row) => row.available <= 0),
      wave: waveView,
      tomorrow: (nextWave.data?.items ?? []).filter((task) => task.status !== 'CANCELLED' && task.pickDate === tomorrow).length,
      // Akt: skanerlangan posilkalar / bugun qadoqlanganlar («T-0231 · 5 / 7 skanerlandi»).
      act: latest ? { code: latest.id, scanned: latest.parcelCount, total: Math.max(waveView.packed, latest.parcelCount) } : null,
      returns: returnList,
      returnsToday: returnList.filter((item) => tashkentDate(Date.parse(item.updatedAt)) === today),
      returnsWaiting: returnList.length,
      attention: attentionLots(lots.data ?? [], today),
      defects: defectRows(rows),
      updatedAt: Math.max(stock.dataUpdatedAt, wave.dataUpdatedAt, returns.dataUpdatedAt),
    };
  }, [stock.data, stock.dataUpdatedAt, awaiting.items, acts.data, returns.data, returns.dataUpdatedAt, wave.data, wave.dataUpdatedAt, nextWave.data, lots.data, today]);

  return { snapshot, isPending: stock.isPending, isError: stock.isError && !stock.data, error: stock.error, refetch: () => void stock.refetch() };
}
