import { App } from 'antd';
import { useState } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { downloadCabinetShipmentAct } from '../api/cabinetApi';
import type { CabinetShipment } from '../model/cabinetTypes';

/** Postavka mahsuloti: birinchi qator, qolganlari «va yana 2 ta» (optovik-postavkalar holatlar 5) — ro'yxat, oynalar va karta uchun. */
export function useShipmentProduct() {
  const { t } = useTranslation();
  return (shipment: CabinetShipment) => {
    const [first, ...rest] = shipment.items;
    if (!first) return shipment.number;
    return rest.length ? t('wc.ship.moreProducts', { name: first.productName, count: rest.length }) : first.productName;
  };
}

/** Qabul akti bor — qabul qilingan yoki farq bilan qabul qilingan postavka. */
export const hasAct = (shipment: CabinetShipment) => shipment.status === 'RECEIVED' || shipment.status === 'DISCREPANCY';

/** Qabul akti PDF — qatorda va kartada bir xil (yuklanayotgan postavka belgilanadi). */
export function useShipmentActDownload() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const download = (shipment: CabinetShipment) => {
    setBusy(shipment.id);
    downloadCabinetShipmentAct(shipment.id, `${shipment.number}-akt.pdf`)
      .catch((error: unknown) => void message.error(`${t('wc.home.ship.actFailed')}: ${getApiErrorMessage(error)}`))
      .finally(() => setBusy(null));
  };
  return { busy, download };
}
