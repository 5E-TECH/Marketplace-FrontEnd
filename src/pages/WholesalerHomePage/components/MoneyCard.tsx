import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { CabinetMoney, CabinetSettlement } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { accountTail, dayLabel, nextSettlementDay } from '../../../features/wholesalerCabinet/lib/panelStats';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerHomePage.module.css';

interface MoneyCardProps {
  /** `null` — yuklanmoqda. */
  money: CabinetMoney | null;
  /** Sotuv bo'lganmi — keyingi akt sanasi shunga qarab («birinchi sotuvdan keyin»). */
  hasSales: boolean;
  bankAccount: string | null | undefined;
  /** Oxirgi akt-sverkalar (qaytarish muddati va oxirgi to'lov sanasi uchun). */
  settlements: readonly CabinetSettlement[];
}

/**
 * «Pul» (optovik-bosh): to'lanadigan (Elchi o'tkazgan) + ushlab turilgan (Elchi puli hali kelmagan), to'langan,
 * keyingi akt-sverka (har dushanba 09:00), o'tkazma hisobi. To'liq ro'yxat — «To'lovlar va aktlar» (FE-24).
 */
export function MoneyCard({ money, hasSales, bankAccount, settlements }: MoneyCardProps) {
  const { t } = useTranslation();
  const loading = money === null;
  const tail = accountTail(bankAccount);
  const lastPaid = settlements.filter((item) => item.paidAt).map((item) => item.paidAt as string).sort().at(-1);
  const returnDays = settlements.find((item) => item.returnWindowDays > 0)?.returnWindowDays;
  const payable = money?.payable ?? 0;
  const held = money?.held ?? 0;

  return (
    <section className={`${cabinet.card} ${styles.money}`} aria-labelledby="wc-home-money" aria-busy={loading || undefined}>
      <div className={cabinet.cardHead} data-align="baseline">
        <div className={cabinet.cardTitle}>
          <h2 id="wc-home-money">{t('wc.home.money.title')}</h2>
        </div>
        <span className={cabinet.cardSub}>
          {loading ? <span className={styles.spinnerLabel}><span className={styles.spinner} aria-hidden />{t('wc.panel.loading')}</span> : t('wc.home.money.sub')}
        </span>
      </div>

      <div className={styles.amount}>
        <span className={styles.statLabel}>{t('wc.home.money.payable')}</span>
        {loading ? (
          <span className={styles.bone} data-size="money" aria-hidden />
        ) : (
          <>
            <span className={styles.amountValue}>
              <strong>{formatMoney(payable)}</strong>
              <span className={styles.unit}>{t('wc.panel.currency')}</span>
            </span>
            <span className={styles.statSub}>{payable > 0 || held > 0 ? t('wc.home.money.payableSub') : t('wc.home.money.payableEmpty')}</span>
          </>
        )}
      </div>

      {loading ? null : (
        <>
          <div className={styles.bar} aria-hidden>
            {payable > 0 ? <span data-part="payable" style={{ flexGrow: payable }} /> : null}
            {held > 0 ? <span data-part="held" style={{ flexGrow: held }} /> : null}
            {payable === 0 && held === 0 ? <span /> : null}
          </div>
          <p className={styles.held}>
            <i aria-hidden />
            <span>
              <strong>{t('wc.home.money.held', { amount: formatMoney(held) })}</strong>
              {held > 0 ? t('wc.home.money.heldText') : null}
            </span>
          </p>
          <dl className={styles.facts}>
            <div>
              <dt>{t('wc.home.money.paid')}</dt>
              <dd>
                {[
                  t('wc.panel.sum', { amount: formatMoney(money.paid) }),
                  money.paid === 0 ? t('wc.home.money.paidNone') : lastPaid ? t('wc.home.money.paidLast', { date: dayLabel(tashkentDate(Date.parse(lastPaid))) }) : null,
                ].filter(Boolean).join(' · ')}
              </dd>
            </div>
            <div>
              <dt>{t('wc.home.money.nextAct')}</dt>
              <dd>{hasSales ? t('wc.home.money.nextActValue', { date: dayLabel(nextSettlementDay()) }) : t('wc.home.money.nextActFirst')}</dd>
            </div>
            <div>
              <dt>{t('wc.home.money.transfer')}</dt>
              <dd>
                {tail ? `${t('wc.home.money.transferValue', { last4: tail })} ` : null}
                <span className={cabinet.tbd}>{t('wc.home.money.transferDayTbd')}</span>
              </dd>
            </div>
          </dl>
        </>
      )}
      <p className={cabinet.note}>
        {t('wc.home.money.note')}{' '}
        {returnDays ? t('wc.home.money.returnDays', { days: returnDays }) : <span className={cabinet.tbd}>{t('wc.home.money.returnTbd')}.</span>}
      </p>
      <div>
        <Link to="/wholesaler/payments" className={cabinet.link}>
          {t('wc.home.money.link')}
          <ChevronRight aria-hidden />
        </Link>
      </div>
    </section>
  );
}
