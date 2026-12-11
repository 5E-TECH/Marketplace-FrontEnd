import { ChevronRight, ReceiptText, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCabinetSettlementQuery } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import type { CabinetSettlement, CabinetShipment } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { settlementPath, shipmentPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { incomingFor, periodLabel, ranOut } from '../../../features/wholesalerCabinet/lib/panelStats';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import type { ProductStockRow } from './ProductsCard';

/**
 * «Akt-sverka tayyor» (optovik-bosh holatlar 3): main ning birinchi bloki. Akt qabul qilingach yoki e'tiroz
 * bildirilgach yo'qoladi — shuning uchun oxirgi tayyor akt holati alohida so'raladi.
 */
export function ActBanner({ settlement }: { settlement: CabinetSettlement | undefined }) {
  const { t } = useTranslation();
  const act = useCabinetSettlementQuery(settlement?.id);
  if (!settlement || !act.data || act.data.acceptedAt || act.data.disputes.length) return null;
  const amount = settlement.totalAmount;
  return (
    <div className={cabinet.banner} data-tone="info" role="status">
      <div className={cabinet.bannerBody}>
        <ReceiptText aria-hidden />
        <div>
          <p className={cabinet.bannerTitle}>{t('wc.home.act.title', { number: settlement.number, period: periodLabel(settlement.periodStart, settlement.periodEnd) })}</p>
          <p className={cabinet.bannerText}>{amount > 0 ? t('wc.home.act.text', { amount: formatMoney(amount) }) : t('wc.home.act.textZero')}</p>
        </div>
      </div>
      <Link to={settlementPath(settlement.id)} className={cabinet.bannerAction}>
        {t('wc.home.act.open')}
        <ChevronRight aria-hidden />
      </Link>
    </div>
  );
}

/**
 * «… sotuvga qolmadi» (optovik-bosh): sotuvdagi mahsulotning «Tayyor» qoldig'i 0 — sotuvchilar yangi sahifa
 * ocha olmaydi. Kelayotgan postavka bo'lsa — uni ko'rish, bo'lmasa — postavka arizasi.
 */
export function OutOfStockBanners({ rows, shipments, canRequest }: { rows: readonly ProductStockRow[]; shipments: readonly CabinetShipment[]; canRequest: boolean }) {
  const { t } = useTranslation();
  const empty = rows.filter((row) => row.product?.status === 'ACTIVE' && ranOut(row.stock)).slice(0, 3);
  return (
    <>
      {empty.map((row) => {
        const incoming = incomingFor(row.id, shipments);
        return (
          <div key={row.id} className={cabinet.banner} data-tone="warning" role="status">
            <div className={cabinet.bannerBody}>
              <TriangleAlert aria-hidden />
              <div>
                <p className={cabinet.bannerTitle}>{t('wc.home.out.title', { name: row.name })}</p>
                <p className={cabinet.bannerText}>
                  {row.stock.onHand > 0 ? t('wc.home.out.reserved', { count: formatMoney(row.stock.onHand) }) : t('wc.home.out.empty')}{' '}
                  {incoming ? t('wc.home.out.incoming', { shipment: incoming.shipment.number, count: formatMoney(incoming.quantity) }) : t('wc.home.out.noIncoming')}
                </p>
              </div>
            </div>
            {incoming ? (
              <Link to={shipmentPath(incoming.shipment.id)} className={cabinet.bannerAction}>
                {t('wc.home.out.view', { shipment: incoming.shipment.number })}
                <ChevronRight aria-hidden />
              </Link>
            ) : canRequest ? (
              <Link to="/wholesaler/shipments/new" className={cabinet.bannerAction}>
                {t('wc.home.out.request')}
                <ChevronRight aria-hidden />
              </Link>
            ) : null}
          </div>
        );
      })}
    </>
  );
}
