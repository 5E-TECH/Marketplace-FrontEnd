import { CalendarX, ChevronRight, CircleCheck, CircleMinus, ScanLine, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { StockLot } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { LotReturnRequestDialog } from '../../../features/wholesalerCabinet/ui/LotReturnRequestDialog';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import styles from '../WholesalerProductPage.module.css';
import { CardSection } from './CardSections';

const LOT_TONE: Record<StockLot['status'], BadgeTone> = { COUNTING: 'info', ON_SALE: 'success', WITHDRAWN: 'danger', EMPTY: 'neutral' };
const LOT_ICON: Record<StockLot['status'], LucideIcon> = { COUNTING: ScanLine, ON_SALE: CircleCheck, WITHDRAWN: CalendarX, EMPTY: CircleMinus };
const day = (iso: string) => tashkentDay(`${iso}T12:00:00+05:00`);

/**
 * Muddat < 60 kun (holatlar 1.5, OMB-3): sotuvdan chiqarilgan partiya banneri va «Partiyalar» jadvali — faqat muddati
 * kuzatiladigan mahsulotda (taklif §8 `GET /wholesaler/stock/lots`). «Qaytarib olish so‘rovi» — qoldiq sahifasidagi
 * oyna (taklif §9 `POST /wholesaler/stock/lots/{id}/return-request`).
 */
export function ExpiryBanner({ lot }: { lot: StockLot }) {
  const { t } = useTranslation();
  const [requesting, setRequesting] = useState(false);
  return (
    <div className={cabinet.banner} data-tone="warning" role="status" data-testid="expiry-banner">
      <div className={cabinet.bannerBody}>
        <CalendarX aria-hidden />
        <div>
          <p className={cabinet.bannerTitle}>{t('wc.card.expiry.title', { number: lot.number, days: lot.daysLeft ?? 0 })}</p>
          <p className={cabinet.bannerText}>{t('wc.card.expiry.text', { count: lot.onHand })}</p>
          {lot.onHand > 0 ? (
            <button type="button" className={styles.bannerLink} onClick={() => setRequesting(true)}>{t('wc.stock.banner.returnRequest')}<ChevronRight aria-hidden /></button>
          ) : null}
        </div>
      </div>
      <LotReturnRequestDialog lot={requesting ? lot : null} onClose={() => setRequesting(false)} />
    </div>
  );
}

export function LotsTable({ lots }: { lots: readonly StockLot[] }) {
  const { t } = useTranslation();
  const today = tashkentDate();
  return (
    <CardSection title={t('wc.card.lots.title')} order="stock" testId="card-lots">
      <div className={cabinet.tableWrap}>
        <table className={cabinet.table}>
          <thead>
            <tr>
              <th scope="col">{t('wc.card.lots.lot')}</th>
              <th scope="col">{t('wc.card.lots.status')}</th>
              <th scope="col">{t('wc.card.lots.expiry')}</th>
              <th scope="col" data-end>{t('wc.card.lots.onHand')}</th>
            </tr>
          </thead>
          <tbody>
            {lots.map((lot) => (
              <tr key={lot.id}>
                <td data-tall>
                  <span className={cabinet.cellStack}>
                    <span className={cabinet.cellName}>{lot.number}</span>
                    {lot.cell ? <span className={cabinet.cellSub}>{lot.cell}</span> : null}
                  </span>
                </td>
                <td><Badge tone={LOT_TONE[lot.status]} icon={LOT_ICON[lot.status]}>{t(`wc.lot.${lot.status}` as TranslationKey)}</Badge></td>
                <td>
                  {lot.expiryDate ? (
                    <span className={cabinet.cellStack}>
                      <span className={cabinet.tabular}>{t('wc.card.lots.expiryValue', { date: day(lot.expiryDate), days: lot.daysLeft ?? 0 })}</span>
                      {lot.saleUntil ? (
                        <span className={cabinet.cellSub}>
                          {t(lot.saleUntil < today ? 'wc.card.lots.saleUntilPast' : 'wc.card.lots.saleUntil', { date: day(lot.saleUntil) })}
                        </span>
                      ) : null}
                    </span>
                  ) : <span className={cabinet.muted}>{t('wc.card.lots.notTracked')}</span>}
                </td>
                <td data-end>{lot.onHand}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CardSection>
  );
}
