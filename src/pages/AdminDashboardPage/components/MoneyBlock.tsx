import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { useAffiliateBalancesQuery } from '../../../features/adminMetrics/api/metricsQueries';
import { num } from '../../../features/adminMetrics/lib/format';
import { ddmmyyyy } from '../../../features/adminMetrics/lib/period';
import { isMissing } from '../../../features/adminMetrics/model/metricsTypes';
import { LoadingLine, PendingNote, SectionCard } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import styles from '../AdminDashboardPage.module.css';

/**
 * «Sotuvchilarda 10 030 000 so‘m» — ushlab turilgan va mavjud haq. Jami — taklif `GET /admin/finance/affiliate-balances`
 * (fe-22 §6): sotuvchilar balansini brauzerda yig'ib bo'lmaydi; 404 — blok «API kutilmoqda» bilan qoladi.
 */
export function MoneyBlock() {
  const { t } = useTranslation();
  const query = useAffiliateBalancesQuery();
  const data = query.data;
  if (!data || isMissing(data)) {
    return (
      <SectionCard id="money-title" title={t('dsh.money.titlePlain')} className={styles.money} testId="money-block">
        {query.isPending ? <LoadingLine /> : <PendingNote testId="money-missing">{t('dsh.money.missing')}</PendingNote>}
      </SectionCard>
    );
  }
  const total = data.held + data.available;
  const time = data.generatedAt ? tashkentClock(Date.parse(data.generatedAt)) : tashkentClock(query.dataUpdatedAt);
  return (
    <SectionCard
      id="money-title"
      title={t('dsh.money.title', { amount: num(total) })}
      sub={t('dsh.money.sub', { time })}
      className={styles.money}
      testId="money-block"
    >
      <div className={styles.moneyBar} role="img" aria-label={t('dsh.money.bar', { held: num(data.held), available: num(data.available) })}>
        <span data-tone="held" style={{ flexGrow: data.held }} />
        <span data-tone="available" style={{ flexGrow: data.available }} />
      </div>
      <dl className={styles.moneyList}>
        <div>
          <dt><span className={styles.legend} data-tone="held" aria-hidden />{t('dsh.money.held', { count: data.heldOrders })}</dt>
          <dd>{t('dsh.unit.sum', { amount: num(data.held) })}</dd>
        </div>
        <div>
          <dt><span className={styles.legend} data-tone="available" aria-hidden />{t('dsh.money.available')}</dt>
          <dd>{t('dsh.unit.sum', { amount: num(data.available) })}</dd>
        </div>
        <div>
          <dt>{t('dsh.money.requested', { count: data.requestedCount })}</dt>
          <dd>{t('dsh.unit.sum', { amount: num(data.requested) })}</dd>
        </div>
        {data.transferDay ? (
          <div>
            <dt>{t('dsh.money.transfer', { date: ddmmyyyy(data.transferDay).slice(0, 5) })}</dt>
            <dd className={data.transferReceivedAt ? undefined : shared.muted}>
              {data.transferReceivedAt ? t('dsh.money.transferReceived', { time: tashkentClock(Date.parse(data.transferReceivedAt)) }) : t('dsh.money.transferWaiting')}
            </dd>
          </div>
        ) : null}
      </dl>
      <p className={shared.foot}>{t('dsh.money.foot')}</p>
    </SectionCard>
  );
}
