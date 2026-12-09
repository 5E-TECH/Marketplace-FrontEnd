import { Headphones } from 'lucide-react';
import { useCallRecordingQuery } from '../../features/adminLeads/api/adminLeadsQueries';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { tashkentClock, tashkentDay } from '../../shared/lib/tashkentTime';
import { AudioPlayer } from '../../shared/ui/AudioPlayer/AudioPlayer';
import { formatAudioTime } from '../../shared/ui/AudioPlayer/audioTime';
import { Dialog, DialogCancel } from '../../shared/ui/Dialog/Dialog';
import styles from './CallControls.module.css';

/** Yozuv backendda 90 kun saqlanadi (TZ 8 «Qo'ng'iroq yozuvi»). */
const KEEP_DAYS = 90;

/** Oynada ochiladigan yozuv: qaysi lid, urinish va qo'ng'iroq. */
export interface RecordingTarget {
  callId: string;
  leadId: string;
  customerName: string;
  operatorName: string;
  startedAt: string;
  durationSeconds: number | null;
  /** Oyna sarlavhasi ostidagi qator: «1-urinish · 14:09 · «Keyinroq qiling»». */
  description: string;
}

/**
 * ▶ (operator-lid-kartasi 17, operator-natija): 32 × 32 aylana, havola rangidagi chiziq — «Qo'ng'iroq yozuvi» oynasini
 * ochadi. Suhbat paytida yopiq: yozuv ijro etilmaydi.
 */
export function RecordingButton({ label, disabled = false, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className={styles.recButton} aria-haspopup="dialog" aria-label={label} title={disabled ? t('osp.rec.busy') : t('osp.rec.open')} disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden><polygon points="6 3 20 12 6 21 6 3" /></svg>
    </button>
  );
}

const when = (value: string, t: ReturnType<typeof useTranslation>['t']) => {
  const at = Date.parse(value);
  return tashkentDay(at) === tashkentDay() ? t('osp.rec.today', { time: tashkentClock(at) }) : `${tashkentDay(at)}, ${tashkentClock(at)}`;
};

/**
 * «Qo'ng'iroq yozuvi» (operator-lid-kartasi 17): havola oyna ochilganda so'raladi (`POST /calls/{id}/recording-link`) —
 * har ochilish audit jurnaliga yoziladi. Operator faqat o'z qo'ng'irog'ini tinglaydi (TEL-7, boshqasi 403).
 */
export function RecordingDialog({ target, onClose }: { target: RecordingTarget; onClose: () => void }) {
  const { t } = useTranslation();
  const recording = useCallRecordingQuery(target.callId);
  const duration = target.durationSeconds ? formatAudioTime(target.durationSeconds) : null;
  const kept = tashkentDay(Date.parse(target.startedAt) + KEEP_DAYS * 86_400_000);
  return (
    <Dialog
      open
      title={t('osp.rec.dialogTitle')}
      description={target.description}
      icon={<Headphones />}
      tone="neutral"
      onClose={onClose}
      testId="recording-dialog"
      footer={<DialogCancel onClick={onClose}>{t('osp.guide.close')}</DialogCancel>}
    >
      <div className={styles.recBody}>
        {recording.data ? (
          <AudioPlayer
            src={recording.data}
            title={t('osp.rec.player', { lead: leadNumber(target.leadId), name: target.customerName })}
            subtitle={[target.operatorName, when(target.startedAt, t), duration].filter(Boolean).join(' · ')}
            keptUntil={t('osp.rec.kept', { date: kept })}
            auditNote={t('osp.rec.audit')}
          />
        ) : recording.isError ? (
          <p className={styles.recProblem} role="alert">{t('osp.rec.failed')}</p>
        ) : (
          <p className={styles.recordingText} aria-busy="true">{t('osp.rec.loading')}</p>
        )}
        <p className={styles.recordingText}>{t('osp.rec.note')}</p>
      </div>
    </Dialog>
  );
}
