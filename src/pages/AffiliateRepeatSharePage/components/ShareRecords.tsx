import { Inbox } from 'lucide-react';
import { useRepeatShareRecordsQuery } from '../../../features/repeatPurchase/api/repeatPurchaseApi';
import { percentText } from '../../../features/repeatPurchase/lib/repeatText';
import type { RepeatSharePeriod, RepeatShareRecord } from '../../../features/repeatPurchase/model/repeatPurchaseTypes';
import { money } from '../../../features/sellerFinance/lib/financeFormat';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { CardMissing, CardSkeleton } from '../../AffiliateQualityPage/components/CardStates';
import { RatingError } from '../../AffiliateRatingPage/components/RatingStates';
import q from '../../AffiliateQualityPage/AffiliateQualityPage.module.css';
import styles from '../AffiliateRepeatSharePage.module.css';

const PAGE_SIZE = 20;

interface ShareRecordsProps {
  phone: boolean;
  range: RepeatSharePeriod;
  page: number;
  onPage: (page: number) => void;
}

function StateChip({ record }: { record: RepeatShareRecord }) {
  const { t } = useTranslation();
  return <span className={styles.state} data-state={record.state}>{t(`rp.state.${record.state}`)}</span>;
}

/**
 * «Ulush yozuvlari» (sotuvchi-takroriy-ulush «yozuvlar» holati): har yetkazilgan takroriy buyurtma — buyurtma raqami,
 * tovar, yetkazilgan vaqt, foiz, ulush va holat. Mijoz ismi va telefoni yo'q. Yo'l server tomonda hali yo'q bo'lsa
 * (404) — ochiq matn: jami summalar yuqoridagi kartada real.
 */
export function ShareRecords({ phone, range, page, onPage }: ShareRecordsProps) {
  const { t, language } = useTranslation();
  const query = useRepeatShareRecordsQuery({ ...range, page, limit: PAGE_SIZE });
  const result = query.data;
  const data = result?.available ? result.data : null;
  const sum = (value: number) => t('sfin.money', { amount: money(value) });

  let body;
  if (query.isPending) body = <CardSkeleton widths={[92, 70, 84]} />;
  else if (query.isError && !result) body = <RatingError onRetry={() => void query.refetch()} testId="repeat-records-error" text={t('rp.share.errorText')} />;
  else if (!data) body = <CardMissing text={t('rp.rec.missing')} testId="repeat-records-missing" />;
  else if (!data.items.length) {
    body = <p className={q.info} data-testid="repeat-records-empty"><Inbox aria-hidden />{t('rp.rec.empty')}</p>;
  } else {
    const pager = data.total > PAGE_SIZE
      ? <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={onPage} totalLabel={t('rp.rec.pager', { total: data.total })} compact={phone} />
      : null;
    body = phone ? (
      <>
        <ul className={styles.list} data-testid="repeat-records-list">
          {data.items.map((item) => (
            <li key={item.orderId} data-testid="repeat-record" data-state={item.state}>
              <span className={styles.listTop}>
                <span className={styles.orderNumber}>{item.orderNumber}</span>
                <StateChip record={item} />
              </span>
              <span className={styles.listSub}>{item.productName}{item.campaignId ? ` · ${t('rp.rec.campaign')}` : ''}</span>
              <span className={styles.listBottom}>
                <span>{tashkentDateTime(item.deliveredAt)} · {percentText(item.sharePercent, language)}</span>
                <span className={styles.amount} data-state={item.state}>{sum(item.amount)}</span>
              </span>
            </li>
          ))}
        </ul>
        {pager}
      </>
    ) : (
      <>
        <div className={q.tableWrap}>
          <table className={q.table} data-testid="repeat-records-table">
            <caption>{t('rp.rec.tableLabel')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('rp.rec.col.order')}</th>
                <th scope="col">{t('rp.rec.col.delivered')}</th>
                <th scope="col" data-num>{t('rp.rec.col.percent')}</th>
                <th scope="col" data-num>{t('rp.rec.col.amount')}</th>
                <th scope="col">{t('rp.rec.col.state')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.orderId} data-testid="repeat-record" data-state={item.state}>
                  <td>
                    <span className={styles.orderCell}>
                      <span className={styles.orderNumber}>{item.orderNumber}</span>
                      <span className={styles.orderSub} title={item.productName}>{item.productName}{item.campaignId ? ` · ${t('rp.rec.campaign')}` : ''}</span>
                    </span>
                  </td>
                  <td className={q.sub}>{tashkentDateTime(item.deliveredAt)}</td>
                  <td data-num>{percentText(item.sharePercent, language)}</td>
                  <td data-num><span className={styles.amount} data-state={item.state}>{sum(item.amount)}</span></td>
                  <td><StateChip record={item} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </>
    );
  }

  return (
    <section className={q.card} aria-labelledby="repeat-records-title" data-testid="repeat-records">
      <div className={q.cardHead}>
        <div className={q.cardTitle}>
          <h2 id="repeat-records-title">{data ? t('rp.rec.titleCount', { count: data.total }) : t('rp.rec.title')}</h2>
          <span>{t('rp.rec.sub')}</span>
        </div>
      </div>
      {body}
    </section>
  );
}
