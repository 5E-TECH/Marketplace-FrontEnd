import { CalendarX, ChevronRight, Clock4, Package, ScanLine } from 'lucide-react';
import { Link } from 'react-router-dom';
import { shipmentPath } from '../../../features/wholesalerCabinet/lib/cabinetPaths';
import { incomingFor } from '../../../features/wholesalerCabinet/lib/panelStats';
import type { CabinetShipment } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import type { StockInProgress, StockLotView } from '../../../features/wholesalerCabinet/model/stockTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { warningLots, withdrawnLots, type SkuRow } from '../model/stockView';
import styles from '../WholesalerStockPage.module.css';

const day = (iso: string) => tashkentDay(`${iso}T12:00:00+05:00`);

interface StockBannersProps {
  rows: readonly SkuRow[];
  shipments: readonly CabinetShipment[];
  inProgress: StockInProgress | null;
  lots: readonly StockLotView[];
  onReturnRequest: (lot: StockLotView) => void;
}

/**
 * Bannerlar (optovik-qoldiq): sotuvda bor 0 (sariq), sanalayotgan postavka (ko'k), muddati sabab sotuvdan
 * chiqarilgan partiya va muddati yaqin partiya (holatlar 1.3 / 1.4) — «Qaytarib olish so‘rovi».
 */
export function StockBanners({ rows, shipments, inProgress, lots, onReturnRequest }: StockBannersProps) {
  const { t } = useTranslation();
  const soldOut = rows.filter((row) => row.soldOut);
  const counting = inProgress?.receiving ?? [];
  const withdrawn = withdrawnLots(lots);
  const warning = warningLots(lots);
  if (!soldOut.length && !counting.length && !withdrawn.length && !warning.length) return null;

  return (
    <div className={styles.banners}>
      {soldOut.map((row) => {
        const incoming = incomingFor(row.productId, shipments);
        const orders = inProgress?.reservedOrders.find((item) => item.productId === row.productId)?.orders ?? [];
        const stock = row.onHand <= 0 ? t('wc.stock.banner.soldOut.none')
          : orders.length ? t('wc.stock.banner.soldOut.reserved', { count: row.onHand, orders: orders.join(', ') })
            : t('wc.stock.banner.soldOut.reservedNoOrders', { count: row.onHand });
        const next = incoming
          ? t('wc.stock.banner.soldOut.incoming', { number: incoming.shipment.number, count: incoming.quantity })
          : t('wc.stock.banner.soldOut.noIncoming');
        return (
          <div key={`sold-${row.productId}`} className={styles.banner} data-tone="warning" role="status" data-testid="stock-soldout-banner">
            <Package aria-hidden />
            <div className={styles.bannerBody}>
              <p className={styles.bannerTitle}>{t('wc.stock.banner.soldOut.title', { name: row.name })}</p>
              <p className={styles.bannerText}>{`${stock} ${next}`}</p>
              {incoming ? (
                <Link className={styles.bannerLink} to={shipmentPath(incoming.shipment.id)}>
                  {t('wc.stock.banner.soldOut.open', { number: incoming.shipment.number })}<ChevronRight aria-hidden />
                </Link>
              ) : null}
            </div>
          </div>
        );
      })}
      {counting.map((item) => {
        const before = rows.find((row) => row.productId === item.productId)?.available ?? 0;
        return (
          <div key={`count-${item.shipmentId}-${item.productId}`} className={styles.banner} data-tone="info" role="status" data-testid="stock-counting-banner">
            <ScanLine aria-hidden />
            <div className={styles.bannerBody}>
              <p className={styles.bannerTitle}>{t('wc.stock.banner.counting.title', { number: item.number, name: item.productName })}</p>
              <p className={styles.bannerText}>
                {t('wc.stock.banner.counting.text', { declared: item.declared, counted: item.counted, defective: item.defective, before, after: before + item.counted })}
                {item.counted !== item.declared ? ` ${t('wc.stock.banner.counting.diff')}` : null}
              </p>
              <Link className={styles.bannerLink} to={shipmentPath(item.shipmentId)}>{t('wc.stock.banner.counting.open')}<ChevronRight aria-hidden /></Link>
            </div>
          </div>
        );
      })}
      {withdrawn.map((lot) => (
        <div key={`out-${lot.id}`} className={styles.banner} data-tone="warning" role="status" data-testid="stock-withdrawn-banner">
          <CalendarX aria-hidden />
          <div className={styles.bannerBody}>
            <p className={styles.bannerTitle}>{t('wc.stock.banner.withdrawn.title', { number: lot.number, days: lot.daysLeft ?? 0 })}</p>
            <p className={styles.bannerText}>{t('wc.stock.banner.withdrawn.text', { count: lot.onHand })}</p>
            <button type="button" className={styles.bannerLink} onClick={() => onReturnRequest(lot)}>{t('wc.stock.banner.returnRequest')}<ChevronRight aria-hidden /></button>
          </div>
        </div>
      ))}
      {warning.map((lot) => (
        <div key={`warn-${lot.id}`} className={styles.banner} data-tone="warning" role="status" data-testid="stock-warning-banner">
          <Clock4 aria-hidden />
          <div className={styles.bannerBody}>
            <p className={styles.bannerTitle}>{t('wc.stock.banner.warning.title', { number: lot.number })}</p>
            <p className={styles.bannerText}>
              {t('wc.stock.banner.warning.text', { date: lot.saleUntil ? day(lot.saleUntil) : t('wc.stock.dash') })} <span>{t('wc.stock.tbd')}</span>.
            </p>
            <button type="button" className={styles.bannerLink} onClick={() => onReturnRequest(lot)}>{t('wc.stock.banner.returnRequest')}<ChevronRight aria-hidden /></button>
          </div>
        </div>
      ))}
    </div>
  );
}
