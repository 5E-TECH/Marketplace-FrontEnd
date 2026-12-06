import { ChevronDown, CircleCheck, CloudOff, GitCompareArrows, RefreshCw, TriangleAlert } from 'lucide-react';
import type { ElchiCheckRun } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import styles from '../FinanceReconciliationPage.module.css';

interface CheckCardProps {
  /** `undefined` — yuklanmoqda, `null` — hali tekshiruv bo'lmagan (404). */
  run: ElchiCheckRun | null | undefined;
  /** Oxirgi tugagan tekshiruv (farqlar ro'yxatidagi `run`) — sonlar va «farqlar oldingi tekshiruvdan». */
  completed: ElchiCheckRun | null;
  failedToLoad: boolean;
  canRun: boolean;
  starting: boolean;
  phone: boolean;
  onRun: () => void;
  onView: (() => void) | null;
}

/**
 * «Elchi bilan tekshiruv» qatori (moliya-sverka №2): har kuni 10:00 da avtomatik va «Hozir tekshirish». Holatlar:
 * farq ochiq / farq yo'q / ishlamoqda / bajarilmadi / hali bo'lmagan; chala tekshiruv — ostida ogohlantirish.
 */
export function CheckCard({ run, completed, failedToLoad, canRun, starting, phone, onRun, onView }: CheckCardProps) {
  const { t } = useTranslation();
  const running = Boolean(run && !run.finishedAt);
  const source = completed ?? (run && run.finishedAt && !run.error ? run : null);

  const counts = (value: ElchiCheckRun) => t('frc.check.counts', {
    checked: value.checked, matched: value.matched, diff: value.diffCount, resolved: value.resolvedCount, failed: value.failed,
  });
  const trigger = (value: ElchiCheckRun) => (value.trigger === 'MANUAL' ? t('frc.check.manual') : t('frc.check.auto'));
  const previous = completed && run && completed.id !== run.id ? t('frc.check.previous', { time: tashkentDateTime(completed.startedAt) }) : null;

  let tone: 'warning' | 'action' | 'success' | 'neutral' | 'danger' = 'warning';
  let icon = <GitCompareArrows aria-hidden />;
  let title: string;
  let meta: string | null;
  if (run === undefined) {
    tone = 'neutral';
    title = failedToLoad ? t('frc.check.loadError') : t('frc.check.loading');
    meta = null;
  } else if (run === null) {
    tone = 'neutral';
    title = t('frc.check.none');
    meta = t('frc.check.noneMeta');
  } else if (running) {
    tone = 'action';
    icon = <RefreshCw aria-hidden />;
    title = t('frc.check.running');
    meta = [t('frc.check.startedAt', { time: tashkentDateTime(run.startedAt) }), trigger(run), previous].filter(Boolean).join(' · ');
  } else if (run.error) {
    tone = 'danger';
    icon = <CloudOff aria-hidden />;
    title = t('frc.check.failed');
    meta = [tashkentDateTime(run.startedAt), t('frc.check.failReason'), previous].filter(Boolean).join(' · ');
  } else {
    const value = source ?? run;
    const unread = value.failed;
    if (value.diffCount > 0) {
      title = unread > 0 ? t('frc.check.openUnread', { count: value.diffCount, unread }) : t('frc.check.open', { count: value.diffCount });
    } else {
      tone = 'success';
      icon = <CircleCheck aria-hidden />;
      title = unread > 0 ? t('frc.check.cleanUnread', { unread }) : t('frc.check.clean');
    }
    meta = [tashkentDateTime(value.startedAt), trigger(value), counts(value)].join(' · ');
  }

  const view = onView && run !== undefined && run !== null ? (
    <button type="button" className={styles.link} onClick={onView}>{t('frc.check.view')}<ChevronDown aria-hidden /></button>
  ) : null;
  const runButton = canRun && run !== undefined ? (
    <button type="button" className={`${styles.button}${phone ? ` ${styles.wide}` : ''}`} onClick={onRun} disabled={running || starting} aria-busy={starting || undefined}>
      {running ? null : <RefreshCw aria-hidden className={starting ? styles.spin : undefined} />}
      {running ? t('frc.check.runningButton') : t('frc.check.run')}
    </button>
  ) : null;

  const text = (
    <div className={styles.checkText} role={run && run.error && !running ? 'alert' : undefined}>
      <h2 id="frc-check-h">{title}</h2>
      {meta ? <p title={run?.error ?? undefined}>{meta}</p> : null}
    </div>
  );
  const iconBox = <span className={styles.checkIcon} data-tone={tone === 'warning' ? undefined : tone} aria-hidden>{icon}</span>;

  return (
    <>
      <section className={styles.check} aria-labelledby="frc-check-h" aria-busy={run === undefined || undefined}>
        {phone ? <div className={styles.checkHead}>{iconBox}{text}</div> : <>{iconBox}{text}</>}
        {view || runButton ? (
          <div className={styles.checkActions}>{phone ? <>{runButton}{view}</> : <>{view}{runButton}</>}</div>
        ) : null}
      </section>
      {source?.truncated && !running ? (
        <div className={styles.note} role="note">
          <TriangleAlert aria-hidden />
          <div>
            <p>{t('frc.check.truncatedTitle')}</p>
            <p>{t('frc.check.truncatedText')}</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
