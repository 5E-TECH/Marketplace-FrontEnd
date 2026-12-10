import { useQuery } from '@tanstack/react-query';
import { CircleCheck, CloudOff, ListOrdered, RefreshCw, RotateCw, TriangleAlert, WifiOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getAdminLead } from '../../../features/adminLeads/api/adminLeadsApi';
import { adminLeadKeys } from '../../../features/adminLeads/api/adminLeadsQueries';
import type { RedChange } from '../../../features/supervisor/lib/redList';
import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import styles from '../SupervisorRedListPage.module.css';

/** «Har daqiqada yangilanadi · 14:37» yoki (60 s yangilanmasa) «Yangilanmayapti · oxirgi: 14:36». */
export function StatusLine({ time, stale }: { time: string; stale: boolean }) {
  const { t } = useTranslation();
  return stale ? (
    <span className={styles.liveLine} data-stale role="status"><WifiOff aria-hidden />{t('rl.stale')} <strong>{time}</strong></span>
  ) : (
    <span className={styles.liveLine} role="status"><RefreshCw aria-hidden />{t('rl.live')} · <strong>{time}</strong></span>
  );
}

export function StaleNote({ time, onRefresh }: { time: string; onRefresh: () => void }) {
  const { t } = useTranslation();
  return (
    <div className={styles.staleNote} role="note">
      <TriangleAlert aria-hidden />
      <div>
        <p>{t('rl.staleTitle')}</p>
        <p>{t('rl.staleText', { time })}</p>
        <button type="button" className={styles.linkButton} onClick={onRefresh}>{t('rl.refreshNow')}</button>
      </div>
    </div>
  );
}

/**
 * «14:38 · L-1255 ro‘yxatdan chiqdi — Umida S. navbatdan oldi. …»: kim olgani — lid kartasidan (bronda va operatorda)
 * yoki operatorning hozirgi suhbatidan.
 */
export function ChangeRow({ change, operators }: { change: RedChange; operators: readonly QueueOperator[] }) {
  const { t } = useTranslation();
  const first = change.removed[0]?.leadId ?? null;
  const cardQuery = useQuery({
    queryKey: first ? adminLeadKeys.card(first) : ['admin-leads', 'card', 'none'],
    queryFn: ({ signal }) => getAdminLead(String(first), signal),
    enabled: Boolean(first),
    staleTime: 30_000,
    retry: false,
  });
  const card = cardQuery.data;
  const byCard = card && card.status === 'BOOKED' && card.operator?.name ? shortOptionalName(card.operator.name) : null;
  const byActivity = first ? operators.find((item) => item.activity?.leadId === first)?.name ?? null : null;
  const taker = change.removed.length === 1 ? byCard ?? byActivity : null;
  const parts: string[] = [];
  if (change.removed.length) {
    const ids = change.removed.map((item) => leadNumber(item.leadId)).join(', ');
    parts.push(taker ? t('rl.ch.outBy', { ids, name: taker }) : t('rl.ch.out', { ids }));
  }
  if (change.added.length) parts.push(t('rl.ch.in', { ids: change.added.map((item) => leadNumber(item.leadId)).join(', ') }));
  if (change.minutes > 0) parts.push(t('rl.ch.minutes', { minutes: change.minutes }));
  return (
    <p className={styles.change} role="status" data-testid="red-change">
      <RefreshCw aria-hidden />
      <span><strong>{tashkentClock(change.at)}</strong> · {parts.join(' ')}</span>
    </p>
  );
}

export function RedEmpty({ phone }: { phone: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={styles.empty} data-phone={phone || undefined}>
      <span className={styles.emptyIcon} aria-hidden><CircleCheck /></span>
      <p className={styles.emptyTitle}>{t('rl.empty.title')}</p>
      <p className={styles.emptyText}>{t(phone ? 'rl.empty.textShort' : 'rl.empty.text')}</p>
      <Link to="/supervisor" className={styles.secondary} data-empty><ListOrdered aria-hidden />{t('rl.empty.queue')}</Link>
    </div>
  );
}

export function RedFilteredEmpty({ onReset }: { onReset: () => void }) {
  const { t } = useTranslation();
  return (
    <div className={styles.empty}>
      <p className={styles.emptyTitle}>{t('rl.empty.filtered')}</p>
      <p className={styles.emptyText}>{t('rl.empty.filteredText')}</p>
      <button type="button" className={styles.secondary} data-empty onClick={onReset}>{t('rl.empty.reset')}</button>
    </div>
  );
}

export function RedLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className={styles.loadError} role="alert">
      <span className={styles.loadErrorIcon} aria-hidden><CloudOff /></span>
      <div className={styles.loadErrorBody}>
        <p>{t('rl.error.title')}</p>
        <p>{t('rl.error.text')}</p>
        <button type="button" className={styles.secondary} onClick={onRetry}><RotateCw aria-hidden />{t('rl.error.retry')}</button>
      </div>
    </div>
  );
}
