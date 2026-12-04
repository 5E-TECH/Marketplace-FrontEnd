import { App } from 'antd';
import { ChevronRight, Download } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadStockAct } from '../../../features/wholesalerCabinet/api/stockApi';
import type { StockDefects } from '../../../features/wholesalerCabinet/model/stockTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { defectRef } from '../model/stockView';
import styles from '../WholesalerStockPage.module.css';
import { SectionHead } from './StockParts';

/**
 * «Brak — sizga qaytariladi» (taklif §9 `GET /wholesaler/stock/defects`): qabulda va qaytgan posilkadan topilgan brak,
 * o'ngda topshirish akti (OT-…) — vakil imzolagach brak qoldiqdan chiqadi; olib ketish tartibi — [TZ’da yo‘q — 31-qaror].
 */
export function DefectsSection({ defects }: { defects: StockDefects }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const today = tashkentDate();
  const total = defects.items.reduce((sum, item) => sum + item.quantity, 0);
  const act = defects.returnAct;
  const when = (at: string) => (tashkentDate(Date.parse(at)) === today ? tashkentDateTime(at) : tashkentDay(at));

  const openAct = () => {
    if (!act) return;
    setBusy(true);
    downloadStockAct(act.id, `${act.number}.pdf`)
      .catch((error: unknown) => void message.error(`${t('wc.stock.defects.actFailed')}: ${getApiErrorMessage(error)}`))
      .finally(() => setBusy(false));
  };

  return (
    <section className={cabinet.card} aria-labelledby="stock-defects" data-testid="stock-defects">
      <SectionHead id="stock-defects" title={t('wc.stock.defects.title')} sub={t('wc.stock.defects.sub', { count: total })} />
      <div className={styles.defects}>
        <ul className={styles.defectList}>
          {defects.items.map((item) => (
            <li key={item.id}>
              <span className={styles.defectTop}>
                <span>{item.productName}</span>
                <span>{t('wc.stock.defects.qty', { count: item.quantity })}</span>
              </span>
              <span className={styles.defectSub}>
                {item.origin === 'RECEIVING'
                  ? [t('wc.stock.defects.receiving', { number: defectRef(item) }), item.comment ? `«${item.comment}»` : null].filter(Boolean).join(' · ')
                  : t('wc.stock.defects.return', { act: defectRef(item), order: item.orderNumber ?? t('wc.stock.dash'), date: when(item.at) })}
              </span>
            </li>
          ))}
        </ul>
        <div className={styles.defectSide}>
          <div className={styles.actBox}>
            {act ? (
              <>
                <p><strong>{t('wc.stock.defects.actTitle', { number: act.number, when: tashkentDate(Date.parse(act.readyAt)) === today ? t('wc.stock.defects.today', { time: tashkentClock(Date.parse(act.readyAt)) }) : tashkentDateTime(act.readyAt) })}</strong></p>
                <p>{t('wc.stock.defects.actText', { count: act.quantity })} <span>{t('wc.stock.defects.actTbd')}</span>.</p>
              </>
            ) : <p>{t('wc.stock.defects.noAct')}</p>}
          </div>
          <div className={styles.links}>
            {act ? (
              <button type="button" className={styles.textLink} onClick={openAct} disabled={busy} aria-busy={busy || undefined}>
                {t('wc.stock.defects.actPdf')}<Download aria-hidden />
              </button>
            ) : null}
            <Link className={styles.textLink} to="/wholesaler/returns">{t('wc.stock.defects.returns')}<ChevronRight aria-hidden /></Link>
          </div>
        </div>
      </div>
    </section>
  );
}
