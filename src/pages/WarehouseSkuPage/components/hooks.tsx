import { Ban, CircleCheck, Pencil, Printer, ScanBarcode } from 'lucide-react';
import { useCallback } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { isMissingRoute } from '../../../features/skuCells/api/skuCellsApi';
import { parseCell } from '../../../features/skuCells/lib/cellAddress';
import { isCellOccupied } from '../../../features/skuCells/lib/skuView';
import type { WarehouseCell } from '../../../features/skuCells/model/skuCellsTypes';

export type CellAction = 'print' | 'openSku' | 'edit' | 'deactivate' | 'activate';

/** «B zona · 2-javon · 1-qavat»; shaklga tushmagan manzil — `null`. */
export function useCellDescription() {
  const { t } = useTranslation();
  return useCallback((code: string | null | undefined) => {
    const parts = code ? parseCell(code) : null;
    return parts ? t('skc.cell.desc', { zone: parts.zone, rack: parts.rack, level: parts.level }) : null;
  }, [t]);
}

/** Taklif endpointi yo'q (404 «Cannot …», 405) — «Server hali bermaydi», aks holda server xabari. */
export function useActionError() {
  const { t } = useTranslation();
  return useCallback((error: unknown) => (isMissingRoute(error) ? t('skc.serverMissing') : getApiErrorMessage(error)), [t]);
}

/** «06.01.2027» — ISO vaqt yoki `YYYY-MM-DD` (Toshkent sanasi); bo'lmasa «—». */
export const dayOf = (value: string | null | undefined) => (value ? tashkentDay(value) : '—');

/** «Kelish»: bugun / kechikmoqda / sana. */
export function useArrival() {
  const { t } = useTranslation();
  return (expectedAt: string, today: string) => {
    if (expectedAt === today) return t('skc.when.today');
    if (expectedAt < today) return t('skc.when.late', { date: dayOf(expectedAt) });
    return t('skc.when.on', { date: dayOf(expectedAt) });
  };
}

/**
 * Yacheyka amallari: tovar bor yacheyka tahrirlanmaydi va nofaol qilinmaydi (sababi menyuda). BE-59 da yacheyka
 * o'chirilmaydi — «O'chirish» o'rnida «Nofaol qilish» (`isActive: false`), nofaol yacheykada — «Faollashtirish».
 */
export function useCellActions() {
  const { t } = useTranslation();
  return (cell: WarehouseCell, fromStock: boolean) => {
    const occupied = isCellOccupied(cell);
    const toggle = cell.isActive
      ? { key: 'deactivate' as const, icon: <Ban aria-hidden />, label: t('skc.cell.deactivate'), hint: occupied ? t('skc.cell.deactivateBlocked') : t('skc.cell.deactivateHint'), disabled: occupied, danger: !occupied }
      : { key: 'activate' as const, icon: <CircleCheck aria-hidden />, label: t('skc.cell.activate'), hint: null, disabled: false, danger: false };
    return [
      { key: 'print' as const, icon: <Printer aria-hidden />, label: t(cell.labelPrintedAt ? 'skc.cell.reprint' : 'skc.cell.print'), hint: null, disabled: false, danger: false },
      ...(occupied ? [{ key: 'openSku' as const, icon: <ScanBarcode aria-hidden />, label: t('skc.cell.openSku'), hint: null, disabled: false, danger: false }] : []),
      ...(fromStock || !cell.id ? [] : [
        { key: 'edit' as const, icon: <Pencil aria-hidden />, label: t('skc.cell.edit'), hint: occupied ? t('skc.cell.editBlocked') : null, disabled: occupied, danger: false },
        toggle,
      ]),
    ];
  };
}
