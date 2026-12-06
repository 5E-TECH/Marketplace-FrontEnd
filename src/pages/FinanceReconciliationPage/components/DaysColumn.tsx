import { CalendarDays, ChevronRight, CircleCheck, CircleMinus, CircleX, Clock, Coins } from 'lucide-react';
import { dayChip, money, shortDay, signed, weekday } from '../../../features/financeReconciliation/lib/reconView';
import type { DayEntry, LateSummary } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import styles from '../FinanceReconciliationPage.module.css';
import { tKey } from './reconFormat';
import { Chip } from './reconParts';

interface DaysColumnProps {
  entries: readonly DayEntry[];
  selected: string | null;
  /** `null` — taklif §4 yo'q (404): quti chiqmaydi. */
  late: LateSummary | null | undefined;
  canShowOlder: boolean;
  loading: boolean;
  onSelect: (day: string) => void;
  onOlder: () => void;
  onAccount: () => void;
}

/**
 * Kunlar — Elchi o'tkazmasi (desktop: chapda ustun; planshet: tepada kartalar; telefon: suriladigan kartalar).
 * Har kunda: sana va hafta kuni, holat belgisi (farq summasi), posilka soni va o'tkazma summasi.
 */
export function DaysColumn({ entries, selected, late, canShowOlder, loading, onSelect, onOlder, onAccount }: DaysColumnProps) {
  const { t } = useTranslation();
  const today = tashkentDate();
  const older = (
    <button type="button" className={styles.link} onClick={onOlder}>{t('frc.days.older')}<ChevronRight aria-hidden /></button>
  );
  const lateTone = late && late.count > 0 ? 'danger' : undefined;

  return (
    <section className={styles.days} aria-labelledby="frc-days-h">
      <div className={styles.daysInner}>
        <div className={styles.daysHead}>
          <div>
            <h2 id="frc-days-h">{t('frc.days.title')} <span>{t('frc.days.titleSuffix')}</span></h2>
            <p className={styles.phoneDaysSub}>{t('frc.days.phoneTitle')}</p>
          </div>
          {canShowOlder ? <span className={styles.olderHead}>{older}</span> : null}
        </div>
        <p className={styles.daysSub}>{t('frc.days.sub')}</p>
        {loading ? (
          <div className={styles.skeletonBlock} aria-label={t('frc.days.loading')} role="status">
            <span className={styles.skeleton} style={{ width: '70%' }} />
            <span className={styles.skeleton} style={{ width: '90%' }} />
            <span className={styles.skeleton} style={{ width: '60%' }} />
          </div>
        ) : (
          <ul className={styles.dayList} aria-label={t('frc.days.aria')}>
            {entries.map((entry) => (
              <li key={entry.day}>
                <DayButton entry={entry} today={today} current={entry.day === selected} onSelect={onSelect} />
              </li>
            ))}
            {canShowOlder ? (
              <li className={styles.olderCard}>
                <button type="button" onClick={onOlder}><CalendarDays aria-hidden />{t('frc.days.older')}</button>
              </li>
            ) : null}
          </ul>
        )}
        {canShowOlder ? <p className={styles.olderRow}>{older}</p> : null}
        {late ? (
          <>
            <div className={styles.late} data-tone={lateTone}>
              <span className={styles.lateTitle}><Clock aria-hidden />{t('frc.late.title', { count: late.count })}</span>
              <span className={styles.lateText}>{late.count > 0 ? t('frc.late.textAmount', { amount: money(late.amount) }) : t('frc.late.text')}</span>
              <button type="button" className={styles.link} onClick={onAccount}>{t('frc.late.link')}<ChevronRight aria-hidden /></button>
            </div>
            <div className={styles.lateRow} data-tone={lateTone}>
              <div className={styles.lateRowText}>
                <Clock aria-hidden />
                <p>
                  <strong>{t('frc.late.title', { count: late.count })}</strong>{' '}
                  <span>— {late.count > 0 ? t('frc.late.textAmount', { amount: money(late.amount) }) : t('frc.late.text')}</span>
                </p>
              </div>
              <button type="button" className={styles.link} onClick={onAccount}>{t('frc.late.link')}<ChevronRight aria-hidden /></button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

function DayButton({ entry, today, current, onSelect }: { entry: DayEntry; today: string; current: boolean; onSelect: (day: string) => void }) {
  const { t } = useTranslation();
  const kind = dayChip(entry);
  const week = t(tKey(`frc.weekday.${weekday(entry.day)}`));

  let chip;
  let amount: string | null = null;
  let sub: string;
  if (entry.kind === 'awaiting') {
    chip = <Chip tone="warning" icon={<Clock aria-hidden />}>{t('frc.state.AWAITING')}</Chip>;
    amount = entry.data.missed ? t('frc.days.missed') : null;
    sub = entry.data.missed ? t('frc.days.missedSub') : t('frc.days.notYet');
  } else {
    const day = entry.data;
    sub = t('frc.days.summary', { count: day.orders, amount: money(day.elchiTotal) });
    switch (kind) {
      case 'late':
        chip = <Chip tone="danger" icon={<Clock aria-hidden />}>{t('frc.state.LATE')}</Chip>;
        amount = money(-(day.lateAmount ?? 0));
        break;
      case 'diff':
        chip = <Chip tone="danger" icon={<CircleX aria-hidden />}>{t('frc.state.DIFF')}</Chip>;
        amount = signed(day.openDiff);
        break;
      case 'partial':
        chip = <Chip tone="warning" icon={<Coins aria-hidden />}>{t('frc.state.PARTIAL')}</Chip>;
        sub = t('frc.days.partialSummary', { count: day.orders, amount: money(day.elchiTotal), left: money(day.partialRemaining ?? 0) });
        break;
      case 'pending':
        chip = <Chip tone="warning" icon={<Clock aria-hidden />}>{t('frc.state.PENDING')}</Chip>;
        break;
      case 'resolved':
        chip = <Chip tone="neutral" icon={<CircleMinus aria-hidden />}>{t('frc.state.RESOLVED')}</Chip>;
        break;
      default:
        chip = <Chip tone="success" icon={<CircleCheck aria-hidden />}>{t('frc.state.MATCHED')}</Chip>;
    }
  }

  return (
    <button type="button" className={styles.day} aria-current={current ? 'true' : undefined} onClick={() => onSelect(entry.day)}>
      <span className={styles.dayTop}>
        <span className={styles.dayDate}>{shortDay(entry.day)}</span>
        <span className={styles.dayWeek}>{entry.day === today ? `${week}, ${t('frc.days.today')}` : week}</span>
      </span>
      <span className={styles.dayState}>
        {chip}
        {amount ? <span className={styles.dayAmount}>{amount}</span> : null}
      </span>
      <span className={styles.daySub}>{sub}</span>
    </button>
  );
}
