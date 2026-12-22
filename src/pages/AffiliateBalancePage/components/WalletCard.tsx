import { useTranslation } from '../../../shared/i18n/useTranslation';
import { money } from '../../../features/sellerFinance/lib/financeFormat';
import type { SellerBalance } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import styles from '../AffiliateBalancePage.module.css';

export interface IncomeTotals {
  /** FE-06 «Daromad» — `statsIncome(totals)`: ushlab turilgan + mavjud haq (ledger haq qatorlari). */
  income: number;
  delivered: number;
}

/**
 * Hamyon (sotuvchi-balans): «Mavjud», «Ushlab turilgan», «Jami yozilgan haq», chiziq va tenglik.
 * «Jami» — «Statistika» (FE-06) bilan bir manba va bir ta'rif: `/affiliate/stats` ning hamma vaqt (INCOME_FROM dan, backend
 * birinchi sahifa kunidan sanaydi) jami daromadi. Tenglik: jami = mavjud + ushlab turilgan + kartaga yechilgan (to'langan so'rovlar).
 */
export function WalletCard({ balance, totals, paid, paidLabel }: {
  balance: Pick<SellerBalance, 'available' | 'hold' | 'reserved'> | undefined;
  totals: IncomeTotals | undefined;
  paid: number | undefined;
  /** Tenglikdagi «kartaga yechilgan» o'rniga (YaTT operator — «hisobga o‘tkazilgan», FE-57). */
  paidLabel?: string;
}) {
  const { t } = useTranslation();
  const som = (value: number) => t('sfin.money', { amount: money(value) });
  const skeleton = (size: 'main' | 'side') => <span className={styles.skeleton} data-size={size} aria-label={t('sfin.loading')} />;

  const availableSub = !balance
    ? null
    : balance.available < 0
      ? t('sfin.availableSubNegative')
      : balance.reserved > 0
        ? t('sfin.availableSubReserved', { amount: money(balance.reserved) })
        : balance.available === 0
          ? t('sfin.availableSubZero')
          : t('sfin.availableSub');

  return (
    <section className={`${styles.card} ${styles.wallet}`} aria-label={t('sfin.wallet')} data-testid="wallet">
      <div className={styles.kpis}>
        <div className={styles.kpi} data-kpi="available">
          <span className={styles.kpiLabel}><span className={styles.swatch} data-part="available" aria-hidden />{t('sfin.available')}</span>
          {balance ? (
            <span className={styles.kpiMain} data-negative={balance.available < 0 || undefined} data-testid="wallet-available">{som(balance.available)}</span>
          ) : skeleton('main')}
          {availableSub ? <span className={styles.kpiSub}>{availableSub}</span> : null}
        </div>
        <div className={styles.kpi} data-kpi="hold">
          <span className={styles.kpiLabel}><span className={styles.swatch} data-part="hold" aria-hidden />{t('sfin.hold')}</span>
          {balance ? <span className={styles.kpiValue} data-testid="wallet-hold">{som(balance.hold)}</span> : skeleton('side')}
          <span className={styles.kpiSub}>{t('sfin.holdSub')}</span>
        </div>
        <div className={styles.kpi} data-kpi="total">
          <span className={styles.kpiLabel}>{t('sfin.total')}</span>
          {totals ? <span className={styles.kpiValue} data-testid="wallet-total">{som(totals.income)}</span> : skeleton('side')}
          {totals ? <span className={styles.kpiSub}>{totals.delivered ? t('sfin.totalSub', { count: totals.delivered }) : t('sfin.totalSubNone')}</span> : null}
        </div>
      </div>

      {balance ? (
        <div className={styles.bar} role="img" aria-label={t('sfin.bar', { available: som(balance.available), hold: som(balance.hold) })}>
          {balance.available > 0 ? <span data-part="available" style={{ flexGrow: balance.available }} /> : null}
          {balance.hold > 0 ? <span data-part="hold" style={{ flexGrow: balance.hold }} /> : null}
          {balance.available <= 0 && balance.hold <= 0 ? <span data-part="empty" /> : null}
        </div>
      ) : <div className={styles.bar} aria-hidden><span data-part="empty" /></div>}

      <div className={styles.walletNotes}>
        {balance && totals && paid !== undefined ? (
          <p className={styles.equation} data-testid="wallet-equation">
            {t('sfin.eq.total')} <strong>{money(totals.income)}</strong> = {t('sfin.eq.available')} {money(balance.available)} + {t('sfin.eq.hold')} {money(balance.hold)} + {paidLabel ?? t('sfin.eq.paid')} {money(paid)}
          </p>
        ) : null}
        <p className={styles.equation}>{t('sfin.rule')}</p>
      </div>
    </section>
  );
}
