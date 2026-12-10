import { ChevronRight, Play, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { callResultOf } from '../../../features/supervisor/lib/callResult';
import type { CallRecord } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { groupMoneyDigits } from '../../../shared/lib/money';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import styles from '../SupervisorOperatorProfilePage.module.css';

export interface CallsSectionProps {
  calls: readonly CallRecord[] | null;
  total: number | null;
  loading: boolean;
  failed: boolean;
  phone: boolean;
  recordingsHref: string;
  onListen: (call: CallRecord) => void;
}

/**
 * «So‘nggi qo‘ng‘iroqlar» (bugun): vaqt, lid · mijoz, urinish va davomiylik, natija, ▶ — «Yozuvni tinglash» oynasi
 * (havola so'ralganda audit jurnaliga yoziladi, TEL-7). «Hammasi · N» — operator filtri bilan yozuvlar sahifasi.
 */
export function CallsSection({ calls, total, loading, failed, phone, recordingsHref, onListen }: CallsSectionProps) {
  const { t } = useTranslation();
  const count = total === null ? '—' : groupMoneyDigits(String(total));
  let body: ReactNode;
  if (loading) body = <div className={styles.callsBones} aria-hidden><span className={styles.bone} /><span className={styles.bone} /><span className={styles.bone} /></div>;
  else if (failed) body = <p className={styles.text} role="alert">{t('so.d.callsError')}</p>;
  else if (!calls?.length) body = <p className={styles.text}>{t('so.d.callsEmpty')}</p>;
  else {
    body = (
      <ul className={styles.calls}>
        {calls.map((call) => <CallRow key={call.id} call={call} phone={phone} onListen={onListen} />)}
      </ul>
    );
  }
  return (
    <section className={styles.card} aria-labelledby="opr-calls" aria-busy={loading || undefined} data-order="calls" data-testid="calls-section">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id="opr-calls">{t('so.d.calls')}</h2>
          <span className={styles.headSub}>{t('opr.calls.sub', { count })}</span>
        </div>
        {total ? (
          <div className={styles.headSide}>
            <Link to={recordingsHref} className={styles.allLink} data-testid="calls-all">{t('so.d.callsAll', { count })}<ChevronRight aria-hidden /></Link>
          </div>
        ) : null}
      </div>
      {body}
      <p className={styles.note}><ShieldCheck aria-hidden /><span>{t('opr.calls.note')}</span></p>
    </section>
  );
}

function CallRow({ call, phone, onListen }: { call: CallRecord; phone: boolean; onListen: (call: CallRecord) => void }) {
  const { t } = useTranslation();
  const time = tashkentClock(Date.parse(call.requestedAt));
  const id = leadNumber(call.leadId);
  const result = callResultOf(call.outcome ?? call.suggestedOutcome);
  const live = call.recording === 'LIVE';
  const meta = [
    call.attemptNumber ? t('so.d.attemptN', { number: call.attemptNumber }) : null,
    live ? t('so.d.live') : call.answeredAt ? null : t('so.d.noAnswer'),
    call.durationSeconds ? formatAudioTime(call.durationSeconds) : null,
  ].filter(Boolean).join(' · ');
  const badge = result ? <StatusBadge family="lead" code={result} /> : null;
  const label = t('so.d.listen', { id, time });
  return (
    <li data-testid="profile-call">
      <span className={styles.callTime}>{time}</span>
      <span className={styles.callMain}>
        <span className={styles.callTitle}>{call.customerName ? `${id} · ${call.customerName}` : id}</span>
        <span className={styles.callMeta}>{meta || '—'}</span>
        {phone && badge ? <span className={styles.callBadge}>{badge}</span> : null}
      </span>
      {phone ? null : badge}
      {call.recording === 'READY' ? (
        <button type="button" className={styles.listen} aria-haspopup="dialog" aria-label={label} title={label} onClick={() => onListen(call)}>
          <Play aria-hidden />
        </button>
      ) : <span className={styles.listenSpacer} aria-hidden />}
    </li>
  );
}
