import { TriangleAlert } from 'lucide-react';
import { num, signed } from '../../../features/adminMetrics/lib/format';
import { LoadingLine, MoreLink, SectionCard } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import type { ElchiAccount } from '../../../features/financeAccounts/model/accountTypes';
import { transfersSummary } from '../../../features/financePanel/lib/panelView';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../FinancePanelPage.module.css';

interface ElchiBlockProps {
  account: ElchiAccount | null;
  error: unknown;
  onRetry: () => void;
}

const ddmm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/**
 * «Elchi bilan hisob» (moliya-panel; ma'lumot va ma'nolar — moliya-elchi-hisobi №220): Elchi'dan kutilayotgan pul
 * yoshi bo'yicha, kechikkan, bugun yakunlangan, davrdagi va oxirgi o'tkazma, ELCHI hisobi. Hammasi real
 * `GET /admin/finance/elchi-account?from&to` (BE-62) dan — panel har 30 soniyada yangilanadi.
 */
export function ElchiBlock({ account, error, onRetry }: ElchiBlockProps) {
  const { t } = useTranslation();
  const money = (value: number) => t('fpn.sum', { amount: num(value) });

  if (!account) {
    return (
      <SectionCard id="fpn-elchi-title" title={t('fpn.elchi.title')} className={styles.elchiSlot} testId="fpn-elchi">
        {error ? <LoadError error={error} onRetry={onRetry} variant="row" title={t('fpn.error.elchi')} note={t('fpn.error.note')} /> : <LoadingLine />}
      </SectionCard>
    );
  }

  const { awaiting, balance } = account;
  const period = transfersSummary(account.transfers.days);
  const last = period.last;
  const late = awaiting.late;
  return (
    <SectionCard
      id="fpn-elchi-title"
      title={t('fpn.elchi.title')}
      sub={t('fpn.elchi.sub', { time: tashkentClock(Date.parse(account.generatedAt)) })}
      className={styles.elchiSlot}
      testId="fpn-elchi"
    >
      {late.count > 0 ? (
        <div className={shared.alert} role="alert" data-testid="fpn-elchi-late-alert">
          <TriangleAlert aria-hidden />
          <div>
            <p className={shared.bannerText}><strong>{t('fpn.elchi.lateAlert', { count: late.count, amount: num(late.amount) })}</strong> {t('fpn.elchi.lateAlertText')}</p>
          </div>
        </div>
      ) : null}
      <div className={styles.elchiHead}>
        <span className={shared.kpiLabel}>{t('fpn.elchi.awaiting')}</span>
        <span className={styles.bigValue} data-testid="fpn-elchi-awaiting">{money(awaiting.amount)}</span>
        <span className={shared.kpiSub} data-testid="fpn-elchi-awaiting-count">
          {awaiting.count ? t('fpn.elchi.awaitingSub', { count: awaiting.count }) : t('fpn.elchi.awaitingNone')}
        </span>
      </div>
      <dl className={shared.dl}>
        {awaiting.buckets.map((bucket) => (
          <div key={bucket.bucket} className={shared.dlRow} data-testid={`fpn-elchi-bucket-${bucket.bucket}`}>
            <dt>
              {t(`fpn.elchi.bucket.${bucket.bucket}` as TranslationKey)}
              <span className={styles.dtHint}>{t('fpn.elchi.bucketSub', { count: bucket.count })}</span>
            </dt>
            <dd data-tone={bucket.late && bucket.count ? 'danger' : undefined}>{money(bucket.amount)}</dd>
          </div>
        ))}
        <div className={shared.dlRow} data-testid="fpn-elchi-late">
          <dt>{t('fpn.elchi.late')}</dt>
          <dd data-tone={late.count ? 'danger' : undefined}>{late.count ? t('fpn.elchi.lateValue', { count: late.count, amount: num(late.amount) }) : t('fpn.elchi.none')}</dd>
        </div>
        <div className={shared.dlRow} data-testid="fpn-elchi-not-due">
          <dt>{t('fpn.elchi.notYetDue')}</dt>
          <dd>{awaiting.notYetDue.count ? t('fpn.elchi.lateValue', { count: awaiting.notYetDue.count, amount: num(awaiting.notYetDue.amount) }) : t('fpn.elchi.none')}</dd>
        </div>
        <div className={shared.dlRow} data-testid="fpn-elchi-period">
          <dt>{t('fpn.elchi.period')}</dt>
          <dd><strong>{t('fpn.elchi.periodValue', { count: period.count, amount: num(period.amount) })}</strong></dd>
        </div>
        <div className={shared.dlRow} data-testid="fpn-elchi-last">
          <dt>{t('fpn.elchi.last')}</dt>
          <dd>{last?.transferAt ? t('fpn.elchi.lastValue', { date: ddmm(last.day), time: tashkentClock(Date.parse(last.transferAt)), amount: num(last.elchiTotal) }) : t('fpn.elchi.lastNone')}</dd>
        </div>
        <div className={shared.dlRow} data-testid="fpn-elchi-balance">
          <dt>
            {t('fpn.elchi.balance')}
            <span className={styles.dtHint}>{t('fpn.elchi.balanceHint')}</span>
          </dt>
          <dd><strong>{t('fpn.sum', { amount: signed(balance.balance) })}</strong></dd>
        </div>
      </dl>
      <div className={styles.links}>
        <MoreLink to="/finance">{t('fpn.elchi.sverka')}</MoreLink>
        <MoreLink to="/finance/elchi-account">{t('fpn.elchi.account')}</MoreLink>
      </div>
    </SectionCard>
  );
}
