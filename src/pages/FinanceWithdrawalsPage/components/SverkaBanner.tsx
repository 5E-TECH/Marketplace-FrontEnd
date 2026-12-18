import { ArrowLeftRight, ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useDayProblemsQuery, useReconciliationDaysQuery } from '../../../features/financeReconciliation/api/reconciliationQueries';
import { shortDay } from '../../../features/financeReconciliation/lib/reconView';
import { money } from '../../../features/financeWithdrawals/lib/withdrawalView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import styles from '../FinanceWithdrawalsPage.module.css';

/** Sverka oynasi — FE-19 bilan bir xil: oxirgi 31 kun. */
const WINDOW_DAYS = 31;

/**
 * Sverka banneri (moliya-yechish): Elchi o'tkazmasida ochiq farq bo'lsa — pul yechishdan oldin ko'rinadi. Ma'lumot
 * FE-19 so'rovlaridan (kunlar va farqli posilka); farq bitta bo'lsa — buyurtma va Elchi haqi bilan, ko'p bo'lsa —
 * kunlar va jami. «Sverkani ochish» — sverka sahifasi ochiq rollarga (moliya va superadmin, `/finance` marshruti kabi).
 */
export function SverkaBanner({ now, canOpen }: { now: number; canOpen: boolean }) {
  const { t } = useTranslation();
  const today = tashkentDate(now);
  const range = useMemo(() => ({ from: addDays(today, -(WINDOW_DAYS - 1)), to: today }), [today]);
  const days = useReconciliationDaysQuery(range).data ?? [];
  const open = days.filter((day) => day.state === 'DIFF' && day.diffCount > 0).sort((a, b) => b.day.localeCompare(a.day));
  const count = open.reduce((total, day) => total + day.diffCount, 0);
  const single = open.length === 1 && count === 1 ? open[0] : null;
  const problems = useDayProblemsQuery(single?.day ?? '', 'DIFF', Boolean(single)).data?.items ?? [];
  if (!count) return null;

  let text: string;
  const item = single ? problems[0] : null;
  if (single && item) {
    const order = item.orderNumber ?? leadNumber(item.orderId);
    const diff = money(item.diff ?? single.openDiff);
    text = item.elchiFee !== null && item.systemElchiFee != null
      ? t('mwd.sverka.one', { day: shortDay(single.day), diff, order, elchi: money(item.elchiFee), system: money(item.systemElchiFee) })
      : t('mwd.sverka.oneShort', { day: shortDay(single.day), diff, order });
  } else {
    text = t('mwd.sverka.many', { days: open.map((day) => shortDay(day.day)).join(', '), diff: money(open.reduce((total, day) => total + day.openDiff, 0)) });
  }

  return (
    <div className={styles.sverka} role="status" data-testid="withdrawal-sverka">
      <ArrowLeftRight aria-hidden />
      <p><strong>{t('mwd.sverka.title', { count })}</strong> {text}</p>
      {canOpen ? (
        <Link className={styles.smallButton} to={`/finance?kun=${encodeURIComponent(open[0].day)}`}>
          <ArrowRight aria-hidden />
          {t('mwd.sverka.open')}
        </Link>
      ) : null}
    </div>
  );
}
