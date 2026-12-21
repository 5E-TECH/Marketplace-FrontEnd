import { App } from 'antd';
import { CalendarRange, CircleAlert, Download } from 'lucide-react';
import { useState } from 'react';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { useIncomeStatementMutation, useMyPaidWithdrawalsQuery } from '../../features/financeTax/api/taxQueries';
import { isYearKey, monthOf, periodTotals, statementPeriods } from '../../features/financeTax/lib/taxRegistry';
import type { StatementPeriod } from '../../features/financeTax/model/taxTypes';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../shared/api/apiError';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import e from './profileE.module.css';
import styles from './sellerProfile.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

const sum = (value: number, t: Translate) => t('affiliateHome.sum', { amount: formatMoney(value) });

function periodLabel(period: StatementPeriod, t: Translate): string {
  const month: string = period;
  if (isYearKey(period)) return t('stmt.yearOption', { year: period });
  const [year, index] = month.split('-').map(Number);
  return `${t(`calendar.month.${index - 1}` as TranslationKey)} ${year}`;
}

/**
 * «Ushlangan soliq» qatori (sotuvchi-jshshir «Soliq — 1%» kartasi): o'z to'langan so'rovlaridagi soliq yig'indisi
 * (`GET /affiliate/withdrawals?status=PAID`). Hali to'lov yo'q — «0 so'm» va dizayndagi izoh.
 */
export function WithheldTaxRow() {
  const { t } = useTranslation();
  const paid = useMyPaidWithdrawalsQuery();
  const totals = paid.data ? periodTotals(paid.data, null) : null;
  let value = '—';
  let sub = t('stmt.withheldLoading');
  if (totals) {
    value = sum(totals.tax, t);
    sub = totals.payouts ? t('stmt.withheldSub', { count: totals.payouts, gross: sum(totals.gross, t) }) : t('stmt.withheldNone');
  } else if (paid.isError) {
    sub = t('stmt.withheldError');
  }
  return (
    <dl className={e.rows}>
      <div className={e.row}>
        <dt className={e.rowLabel}>{t('stmt.withheld')}</dt>
        <dd className={e.rowValue}>
          <span className={e.rowMain}>
            <span className={e.val} data-testid="withheld-tax">{value}</span>
            <span className={e.sub} data-testid="withheld-tax-sub">{sub}</span>
          </span>
        </dd>
      </div>
    </dl>
  );
}

/**
 * «Daromad va soliq ma’lumotnomasi»: davr (oy yoki yil) tanlanadi, summalar o'z to'langan so'rovlaridan (yechilgan,
 * ushlangan 1%, kartaga tushgan). PDF — server fayli (`GET /affiliate/tax/income-statement?period`); fayl hali
 * tayyorlanmasa (404) — ochiq xabar, summalar ekranda qoladi.
 */
export function IncomeStatementCard() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const now = useMinuteNow();
  const current = monthOf(now);
  const { months, years } = statementPeriods(current);
  const [picked, setPicked] = useState<StatementPeriod>(current);
  const period = [...months, ...years].includes(picked) ? picked : current;
  const [missing, setMissing] = useState<StatementPeriod | null>(null);
  const paid = useMyPaidWithdrawalsQuery();
  const statement = useIncomeStatementMutation();
  const totals = paid.data ? periodTotals(paid.data, period) : null;
  const value = (amount: number | undefined) => (totals && amount !== undefined ? sum(amount, t) : '—');

  const download = () => {
    setMissing(null);
    statement.mutate({ period, fallbackName: `daromad-malumotnomasi_${period}.pdf` }, {
      onSuccess: (result) => {
        if (result.saved) notification.success({ title: t('stmt.toast'), description: result.fileName, placement: 'top', duration: 5 });
        else setMissing(period);
      },
      onError: (error) => notification.error({
        title: t('stmt.error'),
        description: httpStatus(error) === null ? t('tax.toast.network') : getApiErrorMessage(error),
        placement: 'top',
        duration: 6,
      }),
    });
  };

  return (
    <section className={e.card} data-gap="14" aria-labelledby="income-statement" data-testid="income-statement">
      <div className={e.sectionHead}>
        <div>
          <h2 id="income-statement" className={e.h2}>{t('stmt.title')}</h2>
          <p className={e.lead}>{t('stmt.lead')}</p>
        </div>
      </div>
      <div className={styles.stmtBar}>
        <PillSelect
          label={t('stmt.period')}
          value={period}
          icon={CalendarRange}
          onChange={(next) => {
            setMissing(null);
            setPicked(next);
          }}
          options={[...months, ...years].map((item) => ({ value: item, label: periodLabel(item, t) }))}
          className={styles.stmtPill}
        />
        <button type="button" className={e.btn} onClick={download} disabled={statement.isPending} aria-busy={statement.isPending || undefined} data-testid="income-statement-pdf">
          <Download aria-hidden />
          {statement.isPending ? t('stmt.loading') : t('stmt.download')}
        </button>
      </div>
      <div className={styles.taxBox} data-testid="income-statement-totals" data-period={period}>
        <dl className={styles.taxRows}>
          <div><dt>{t('stmt.payouts')}</dt><dd data-testid="stmt-payouts">{totals ? t('stmt.payoutsValue', { count: totals.payouts }) : '—'}</dd></div>
          <div><dt>{t('stmt.gross')}</dt><dd data-testid="stmt-gross">{value(totals?.gross)}</dd></div>
          <div><dt>{t('stmt.tax')}</dt><dd data-testid="stmt-tax">{value(totals?.tax)}</dd></div>
          <div><dt>{t('stmt.net')}</dt><dd className={styles.taxNet} data-testid="stmt-net">{value(totals?.net)}</dd></div>
        </dl>
      </div>
      {totals && !totals.payouts ? <p className={e.note} data-testid="stmt-empty">{t('stmt.empty')}</p> : null}
      {paid.isError && !paid.data ? <p className={e.note}>{t('stmt.withheldError')}</p> : null}
      {missing === period ? (
        <div className={styles.stmtNotice} role="status" data-testid="income-statement-missing">
          <CircleAlert aria-hidden />
          <p><strong>{t('stmt.missing')}</strong> {t('stmt.missingText')}</p>
        </div>
      ) : null}
    </section>
  );
}
