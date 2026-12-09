import { CloudOff, Headphones, Megaphone, MicOff, RefreshCw, WifiOff } from 'lucide-react';
import { isCallLive, noticeProgress } from '../../features/operator/lib/callRules';
import { clock } from '../../features/operator/lib/leadFormat';
import type { LeadAttemptCall, LeadCall } from '../../features/operator/model/operatorTypes';
import type { LeadCallModel } from '../../features/operator/model/useLeadCall';
import type { SoftphoneModel } from '../../features/operator/softphone/softphoneContext';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import styles from './CallControls.module.css';
import { RecordingButton } from './RecordingDialog';

type T = ReturnType<typeof useTranslation>['t'];

/** Lid kartasidagi ogohlantirish (operator-softfon 11): skript ustida, sariq. */
export function NoticeSkippedBanner() {
  const { t } = useTranslation();
  return (
    <div className={styles.notice} role="note" data-testid="notice-skipped">
      <Megaphone aria-hidden />
      <div>
        <p>{t('osp.noticeSkippedTitle')}</p>
        <p>{t('osp.noticeSkippedText')}</p>
      </div>
    </div>
  );
}

/**
 * Urinish yozuvi (lid kartasi, TC4): tayyor — ▶, «Qo'ng'iroq yozuvi» oynasini ochadi (havola shu paytda so'raladi —
 * tinglash audit jurnaliga yoziladi); tayyorlanmoqda yoki yo'q — kichik matn. Faqat o'z urinishi uchun ko'rsatiladi (TEL-7).
 */
export function AttemptRecording({ recording, label, disabled, onOpen }: { recording: LeadAttemptCall['recording']; label: string; disabled: boolean; onOpen: () => void }) {
  const { t } = useTranslation();
  if (recording === 'LIVE' || recording === 'PENDING') return <span className={styles.recordingText}>{t('osp.rec.pending')}</span>;
  if (recording === 'MISSING') return <span className={styles.recordingText}>{t('osp.rec.missing')}</span>;
  if (recording !== 'READY') return null;
  return <RecordingButton label={label} disabled={disabled} onClick={onOpen} />;
}

/** ▶ (operator-bosh «L-1230 yozuvini tinglash»): 36 × 36, fonsiz, havola rangida — «Qo'ng'iroq yozuvi» oynasini ochadi. */
export function PlayButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.play} aria-haspopup="dialog" aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
    </button>
  );
}

interface CallSectionProps {
  model: LeadCallModel;
  softphone: SoftphoneModel;
  now: number;
}

/**
 * «Natija» panelidagi «Qo'ng'iroq» bo'limi (operator-softfon): qurilma va «Ovoz sozlamasi», mijozga ko'rinadigan raqam,
 * yozuv va ogohlantirish holati. Raqam terilmaydi va ko'rinmaydi.
 */
export function CallSection({ model, softphone, now }: CallSectionProps) {
  const { t } = useTranslation();
  const { call } = model;
  const mic = softphone.mic.inputs.find((input) => input.deviceId === (softphone.prefs.micId ?? 'default')) ?? softphone.mic.inputs[0];
  const device = softphone.device === 'DESK' ? t('osp.sec.desk') : mic?.label ? t('osp.sec.browserWith', { mic: mic.label }) : t('osp.sec.browser');
  const progress = noticeProgress(call, now);
  return (
    <div className={styles.section} data-testid="call-section">
      <h2 className={styles.sectionTitle}>{t('osp.sec.title')}</h2>
      <dl className={styles.facts}>
        <dt>{t('osp.sec.device')}</dt>
        <dd>
          <span className={styles.deviceLine}>
            <span>{device}</span>
            <button type="button" className={styles.link} aria-haspopup="dialog" onClick={() => softphone.openDialog('settings')}>
              <Headphones aria-hidden />
              {t('osp.sec.settings')}
            </button>
          </span>
        </dd>
        <dt>{t('osp.sec.customer')}</dt>
        <dd>{t('osp.sec.customerValue')}</dd>
        <dt>{t('osp.sec.recording')}</dt>
        <dd>{recordingText(call, t)}</dd>
        {/* Javobdan keyin — faqat taklif maydoni `notice` kelsa (backendda bo'lmasa qator yo'q). */}
        {!call || !call.answeredAt || call.notice ? (
          <>
            <dt>{t('osp.sec.notice')}</dt>
            <dd>
              {progress !== null ? (
                <span className={styles.noticeLine}>
                  <span>{t('osp.sec.noticePlaying')}</span>
                  <span className={styles.track} role="progressbar" aria-label={t('osp.noticeProgress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                    <span style={{ width: `${Math.round(progress * 100)}%` }} />
                  </span>
                </span>
              ) : call?.notice?.state === 'SKIPPED' ? (
                <span className={styles.warningText}>{t('osp.sec.noticeSkipped')}</span>
              ) : call?.notice?.state === 'PLAYED' ? (
                t('osp.sec.noticePlayed')
              ) : (
                t('osp.sec.noticeIdle')
              )}
            </dd>
          </>
        ) : null}
      </dl>
      <p className={styles.sectionNote}>{t('osp.sec.note')}</p>
    </div>
  );
}

function recordingText(call: LeadCall | null, t: T) {
  if (!call) return t('osp.sec.recIdle');
  const dot = <span className={styles.recDot} aria-hidden />;
  switch (call.recording) {
    case 'LIVE':
      return <>{dot}{t('osp.sec.recLive', { time: clock(call.answeredAt ?? call.requestedAt) })}</>;
    case 'PENDING':
      return t('osp.sec.recPending');
    case 'READY':
      return t('osp.sec.recReady');
    case 'MISSING':
      return t('osp.sec.recMissing');
    default:
      return isCallLive(call) ? t('osp.sec.recIdle') : t('osp.sec.recNone');
  }
}


/**
 * «Telefoniya bilan aloqa uzildi — qayta ulanmoqda» (operator-softfon 16): sahifa tepasida. Suhbat bo'layotgan bo'lsa —
 * qayerda to'xtagani; natija va buyurtma formasi sahifada qoladi.
 */
export function LinkLostBanner({ stoppedAt }: { stoppedAt: string | null }) {
  const { t } = useTranslation();
  return (
    <div className={`${styles.notice} ${styles.pageBanner}`} role="status" data-testid="link-lost">
      <WifiOff aria-hidden />
      <div>
        <p>{t('osp.lostTitle')}</p>
        <p>{stoppedAt ? t('osp.lostTalk', { time: stoppedAt }) : t('osp.lostIdle')}</p>
      </div>
    </div>
  );
}

export type MicGate = 'denied' | 'unsupported' | 'missing' | 'requesting';

/**
 * Bo'sh ish joyida mikrofon holati (umumiy-qurilma-ruxsatlari 1–3): rad etilgan — qizil, qadamlar va «Qayta tekshirish»;
 * brauzer so'ramoqda — ko'k; topilmadi — sariq.
 */
export function MicStateCard({ gate, onRecheck }: { gate: MicGate; onRecheck: () => void }) {
  const { t } = useTranslation();
  const recheck = <div className={styles.cardActions}><button type="button" className={styles.smallButton} onClick={onRecheck}><RefreshCw aria-hidden />{t('osp.set.recheck')}</button></div>;
  return (
    <div className={styles.micCardWrap}>
      {gate === 'requesting' ? (
        <div className={styles.micCard} data-tone="info" role="status" data-testid="mic-card">
          <span className={styles.spinner} aria-hidden />
          <div>
            <p>{t('osp.idle.askingTitle')}</p>
            <p>{t('osp.idle.askingText')}</p>
          </div>
        </div>
      ) : gate === 'missing' ? (
        <div className={styles.micCard} data-tone="warning" role="alert" data-testid="mic-card">
          <Headphones aria-hidden />
          <div>
            <p>{t('osp.idle.missingTitle')}</p>
            <p>{t('osp.idle.missingText')}</p>
            {recheck}
          </div>
        </div>
      ) : (
        <div className={styles.micCard} data-tone="danger" role="alert" data-testid="mic-card">
          <MicOff aria-hidden />
          <div>
            <p>{gate === 'unsupported' ? t('osp.idle.unsupportedTitle') : t('osp.idle.deniedTitle')}</p>
            {gate === 'unsupported' ? <p>{t('osp.idle.unsupportedText')}</p> : (
              <>
                <p>{t('osp.idle.deniedText')}</p>
                <ol>
                  <li>{t('osp.idle.deniedStep1')}</li>
                  <li>{t('osp.idle.deniedStep2')}</li>
                  <li>{t('osp.idle.deniedStep3')}</li>
                </ol>
                {recheck}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Softfon telefoniya serveriga ulanmadi (operator-bosh 13): «Keyingi lid» yopiq, tizim o'zi qayta urinadi,
 * «Qayta ulanish» — darhol. Xato raqami — softfon sozlamasi so'rovining `x-request-id` si (bo'lmasa «—»).
 */
export function LinkFailedCard({ at, code, onReconnect }: { at: number; code: string | null; onReconnect: () => void }) {
  const { t } = useTranslation();
  return (
    <div className={styles.micCardWrap}>
      <div className={styles.micCard} data-tone="danger" role="alert" data-testid="link-failed">
        <CloudOff aria-hidden />
        <div>
          <p>{t('osp.idle.linkTitle')}</p>
          <p>{t('osp.idle.linkText')}</p>
          <ul>
            <li>{t('osp.idle.linkStep1')}</li>
            <li>{t('osp.idle.linkStep2')}</li>
            <li>{t('osp.idle.linkStep3')}</li>
          </ul>
          <p className={styles.cardMeta}>{t('osp.idle.linkMeta', { time: at ? tashkentClock(at) : '—', code: code ?? '—' })}</p>
          <div className={styles.cardActions}>
            <button type="button" className={styles.cardPrimary} onClick={onReconnect}><RefreshCw aria-hidden />{t('osp.reconnect')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
