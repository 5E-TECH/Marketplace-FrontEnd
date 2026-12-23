import { num, signed } from '../../../features/adminMetrics/lib/format';
import { LoadingLine, MoreLink, SectionCard } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import type { AccountsOverview } from '../../../features/financeAccounts/model/accountTypes';
import { balanceCards, openWithdrawalsSummary } from '../../../features/financePanel/lib/panelView';
import type { Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../FinancePanelPage.module.css';

interface BalancesBlockProps {
  overview: AccountsOverview | null;
  overviewError: unknown;
  onRetryOverview: () => void;
  open: readonly Withdrawal[] | null;
  openError: unknown;
  onRetryOpen: () => void;
  now: number;
}

/**
 * «Qoldiqlar» (moliya-panel; admin-panel «Sotuvchilardagi pul» bloki naqshida): hisob turlari bo'yicha ushlab turilgan va
 * mavjud — real `GET /admin/finance/accounts` (BE-62, kesh qoldiqlari); «To‘lovga kutilayotgan» — real ochiq pul yechish
 * so'rovlari (BE-32), 24 soatdan oshgani — FE-20 qoidasi bilan.
 */
export function BalancesBlock({ overview, overviewError, onRetryOverview, open, openError, onRetryOpen, now }: BalancesBlockProps) {
  const { t } = useTranslation();
  const money = (value: number) => t('fpn.sum', { amount: signed(value) });
  const cards = overview ? balanceCards(overview.types) : [];
  const pending = open ? openWithdrawalsSummary(open, now) : null;

  let openCard;
  if (pending) {
    openCard = (
      <div className={styles.balanceCard} data-testid="fpn-balance-open">
        <span className={shared.kpiLabel}>{t('fpn.balances.open')}</span>
        <span className={styles.balanceValue}>{money(pending.amount)}</span>
        <span className={shared.kpiSub}>{pending.count ? t('fpn.balances.openSub', { count: pending.count }) : t('fpn.balances.openNone')}</span>
        <dl className={styles.moneyList}>
          <div>
            <dt>{t('fpn.balances.openNet')}</dt>
            <dd data-testid="fpn-balance-open-net">{money(pending.net)}</dd>
          </div>
          <div>
            <dt>{t('fpn.balances.overdue')}</dt>
            <dd data-tone={pending.overdue ? 'danger' : undefined} data-testid="fpn-balance-open-overdue">{t('fpn.balances.overdueValue', { count: pending.overdue })}</dd>
          </div>
        </dl>
      </div>
    );
  } else if (openError) {
    openCard = (
      <div className={styles.balanceCard} data-testid="fpn-balance-open">
        <LoadError error={openError} onRetry={onRetryOpen} variant="row" title={t('fpn.error.withdrawals')} note={t('fpn.error.note')} />
      </div>
    );
  } else {
    openCard = <div className={styles.balanceCard}><LoadingLine /></div>;
  }

  return (
    <SectionCard
      id="fpn-balances-title"
      title={t('fpn.balances.title')}
      sub={overview ? t('fpn.balances.sub', { time: tashkentClock(Date.parse(overview.generatedAt)) }) : undefined}
      action={<MoreLink to="/finance/accounts">{t('fpn.balances.link')}</MoreLink>}
      className={styles.balancesSlot}
      testId="fpn-balances"
    >
      {overview ? (
        <div className={styles.balanceGrid}>
          {cards.map((card) => {
            const name = t(`fpn.balances.type.${card.type}` as TranslationKey);
            return (
              <div key={card.type} className={styles.balanceCard} data-testid={`fpn-balance-${card.type}`}>
                <span className={shared.kpiLabel}>{name}</span>
                <span className={styles.balanceValue}>{money(card.balance)}</span>
                <span className={shared.kpiSub}>{t('fpn.balances.accounts', { count: card.accountCount })}</span>
                <div className={styles.moneyBar} role="img" aria-label={t('fpn.balances.bar', { name, hold: num(card.hold), available: num(card.available) })}>
                  <span data-tone="held" style={{ flexGrow: Math.max(0, card.hold) }} />
                  <span data-tone="available" style={{ flexGrow: Math.max(0, card.available) }} />
                </div>
                <dl className={styles.moneyList}>
                  <div>
                    <dt><span className={styles.legend} data-tone="held" aria-hidden />{t('fpn.balances.hold')}</dt>
                    <dd data-testid={`fpn-balance-${card.type}-hold`}>{money(card.hold)}</dd>
                  </div>
                  <div>
                    <dt><span className={styles.legend} data-tone="available" aria-hidden />{t('fpn.balances.available')}</dt>
                    <dd data-testid={`fpn-balance-${card.type}-available`}>{money(card.available)}</dd>
                  </div>
                </dl>
              </div>
            );
          })}
          {openCard}
        </div>
      ) : overviewError ? (
        <>
          <LoadError error={overviewError} onRetry={onRetryOverview} variant="row" title={t('fpn.error.balances')} note={t('fpn.error.note')} />
          <div className={styles.balanceGrid}>{openCard}</div>
        </>
      ) : <LoadingLine />}
      <p className={shared.foot}>{t('fpn.balances.foot')}</p>
    </SectionCard>
  );
}
