import { Archive, AudioLines, Flag, Lock, ShieldCheck } from 'lucide-react';
import { useCallRecordingQuery } from '../../../features/adminLeads/api/adminLeadsQueries';
import type { CallRecord } from '../../../features/supervisor/model/supervisorTypes';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { useNow } from '../../../shared/lib/useNow';
import { AudioPlayer } from '../../../shared/ui/AudioPlayer/AudioPlayer';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { Dialog, DialogCancel } from '../../../shared/ui/Dialog/Dialog';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { callViewOf, type CallView } from '../../SupervisorRecordingsPage/model/callView';
import page from '../SupervisorOperatorProfilePage.module.css';
import styles from './ProfileDialogs.module.css';

export interface ListenDialogProps {
  call: CallRecord;
  operatorName: string;
  onClose: () => void;
  /** «Nizoli deb belgilash» — FE-11 `DisputeDialog` (1 yil saqlanadi). */
  onDispute: (view: CallView) => void;
}

/**
 * «Yozuvni tinglash» (holatlar 5): havola oyna ochilganda so'raladi (`POST /calls/{id}/recording-link`) — har ochilish
 * audit jurnaliga yoziladi (TEL-6/7); pleyer, natija, mahsulot, davomiylik, saqlanish muddati; yuklab olish — faqat
 * admin. Telefonda pastdan varaq, qisqa matnlar.
 */
export function ListenDialog({ call, operatorName, onClose, onDispute }: ListenDialogProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const recording = useCallRecordingQuery(call.id);
  const now = useNow();
  const view = callViewOf(call, now);
  const time = tashkentClock(view.at);
  const when = tashkentDate(view.at) === tashkentDate(now) ? t('opr.ls.today', { time }) : `${tashkentDay(view.at)}, ${time}`;
  const duration = view.seconds ? formatAudioTime(view.seconds) : null;
  const attempt = call.attemptNumber ? t('so.d.attemptN', { number: call.attemptNumber }) : null;
  const kept = view.keptUntil === null ? null : tashkentDay(view.keptUntil);
  const canDispute = view.state === 'READY' && !view.disputed;
  const auditedAt = recording.data && recording.dataUpdatedAt ? tashkentClock(recording.dataUpdatedAt) : null;

  const dispute = (
    <DialogCancel onClick={() => onDispute(view)} disabled={!canDispute}>
      <Flag aria-hidden />{t('nrec.p.dispute')}
    </DialogCancel>
  );
  const close = <DialogCancel onClick={onClose}>{t('opr.ls.close')}</DialogCancel>;

  return (
    <Dialog
      open
      title={t('opr.ls.title')}
      description={phone ? undefined : `${view.title} · ${time}`}
      icon={<AudioLines />}
      width={560}
      onClose={onClose}
      testId="profile-listen-dialog"
      footer={phone ? <>{close}{dispute}</> : <>{dispute}{close}</>}
    >
      <div className={styles.body}>
        {recording.isPending ? (
          <p className={styles.loading} role="status">{t('opr.ls.loading')}</p>
        ) : (
          <AudioPlayer
            src={recording.data ?? null}
            unavailable={recording.data ? undefined : view.state === 'EXPIRED' ? 'expired' : 'missing'}
            title={view.title}
            subtitle={[operatorName, when, phone ? null : attempt, duration].filter(Boolean).join(' · ')}
            keptUntil={kept ? t('opr.ls.kept', { date: kept }) : undefined}
            auditNote={t('opr.ls.audit')}
          />
        )}
        <dl className={phone ? `${page.pairs} ${styles.stacked}` : page.pairs}>
          <div><dt>{t('opr.ls.result')}</dt><dd>{view.result ? <StatusBadge family="lead" code={view.result} /> : '—'}</dd></div>
          {phone ? null : <div><dt>{t('opr.ls.product')}</dt><dd>{call.productName ?? <span className={page.muted}>—</span>}</dd></div>}
          <div><dt>{t('opr.ls.duration')}</dt><dd>{duration ?? '—'}</dd></div>
        </dl>
        <div className={styles.notes}>
          {auditedAt ? (
            <p className={page.note} data-testid="listen-audited">
              <ShieldCheck aria-hidden />
              <span>{phone ? t('opr.ls.auditedShort') : rich(t('opr.ls.audited'), { time: <strong>{auditedAt}</strong> })}</span>
            </p>
          ) : null}
          {kept && !phone ? <p className={page.note}><Archive aria-hidden /><span>{rich(t('opr.ls.kept'), { date: <strong>{kept}</strong> })}</span></p> : null}
          {phone ? null : <p className={page.note}><Lock aria-hidden /><span>{t('opr.ls.download')}</span></p>}
        </div>
      </div>
    </Dialog>
  );
}
