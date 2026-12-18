import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { money, type EventKind, type RecentEvent, type RowState } from '../../../features/financeWithdrawals/lib/withdrawalView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import type { WithdrawalEnv } from '../model/useWithdrawalEnv';
import { dayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import { StateChip } from './WithdrawalBits';
import styles from '../FinanceWithdrawalsPage.module.css';

const SHORT = 4;
const LONG = 20;

/** Amaldan keyingi holat — qator oxiridagi belgi. */
const AFTER: Record<EventKind, RowState> = {
  approved: 'approved',
  firstApproval: 'second',
  paid: 'paid',
  rejected: 'rejected',
  failed: 'failed',
  sent: 'paying',
};

/**
 * «So‘nggi amallar» (moliya-yechish): kim, qachon, qaysi so'rov. Backend bu amallarni audit jurnaliga hali yozmaydi
 * (taklif §5) — qatorlar so'rov maydonlaridan (tasdiqlar, `paidAt`, `failedAt`, taklif `rejectedAt`). Sukut — 4 ta,
 * «Hammasi» — 20 tagacha.
 */
export function RecentActions({ events, env, loading, error, onRetry }: {
  events: readonly RecentEvent[];
  env: WithdrawalEnv;
  loading: boolean;
  /** So'rov xato bergan — «Yuklanmoqda…» o'rniga xato qatori va «Qayta urinish». */
  error?: unknown;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const shown = events.slice(0, all ? LONG : SHORT);

  const text = (event: RecentEvent) => {
    const who = event.by ? env.staff(event.by, event.byName, event.byRole) : null;
    switch (event.kind) {
      case 'approved':
        return t('mwd.recent.approved', { who: who ?? t('mwd.flow.other') });
      case 'firstApproval':
        return t('mwd.recent.firstApproval', { who: who ?? t('mwd.flow.other') });
      case 'paid':
        return who ? t('mwd.recent.paid', { who }) : t('mwd.recent.paidCard');
      case 'rejected':
        return t('mwd.recent.rejected', { who: who ?? t('mwd.flow.other') });
      case 'failed':
        return t('mwd.recent.failed');
      default:
        return t('mwd.recent.sent');
    }
  };

  return (
    <section className={styles.card} aria-labelledby="mwd-recent" data-testid="withdrawal-recent">
      <div className={styles.recentHead}>
        <div>
          <h2 id="mwd-recent">{t('mwd.recent.title')}</h2>
          <span>{t('mwd.recent.note')}</span>
        </div>
        {events.length > SHORT ? (
          <button type="button" className={styles.linkButton} aria-expanded={all} onClick={() => setAll((value) => !value)}>
            {all ? t('mwd.recent.less') : t('mwd.recent.all')}
            <ChevronRight aria-hidden />
          </button>
        ) : null}
      </div>
      {shown.length ? (
        <ol className={styles.events}>
          {shown.map((event) => (
            <li key={event.key}>
              <span className={styles.eventTime}>{dayClock(event.at)}</span>
              <span className={styles.eventText}>
                <strong>{t('mwd.recent.head', { name: env.shortName(event.item), amount: money(event.item.amount) })}</strong>
                <span>{text(event)}</span>
              </span>
              <StateChip state={AFTER[event.kind]} t={t} />
            </li>
          ))}
        </ol>
      ) : error && onRetry ? (
        <LoadError variant="row" error={error} onRetry={onRetry} />
      ) : (
        <p className={styles.eventEmpty}>{loading ? t('mwd.loading') : t('mwd.recent.empty')}</p>
      )}
    </section>
  );
}
