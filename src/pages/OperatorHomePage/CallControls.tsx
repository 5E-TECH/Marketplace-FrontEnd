import { Headphones, MicOff, Phone, PhoneCall, PhoneMissed, PhoneOff, RefreshCw, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { callClock, callSeconds, noticeProgress } from '../../features/operator/lib/callRules';
import { clock as clockOf } from '../../features/operator/lib/leadFormat';
import { closesAsNoContact, isNoAnswer, nextRetryAt } from '../../features/operator/lib/leadRules';
import type { LeadCard, LeadOutcome } from '../../features/operator/model/operatorTypes';
import type { LeadCallModel } from '../../features/operator/model/useLeadCall';
import { callAction } from '../../features/operator/softphone/callAction';
import type { SoftphoneModel } from '../../features/operator/softphone/softphoneContext';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import styles from './CallControls.module.css';

type Tone = 'warning' | 'danger' | 'neutral';

interface CallControlsProps {
  model: LeadCallModel;
  softphone: SoftphoneModel;
  now: number;
  /** F3 — sahifa tezkor tugmasi shu orqali chaqiradi (qo'ng'iroq, tugatish yoki qayta ulanish). */
  onF3: () => void;
  /**
   * FE-50 (operator-masofaviy.planshet, 31-kadr): planshetdan masofadan ishlash — qo'ng'iroq provayder orqali operator
   * telefoniga keladi: ulanishda «Bekor qilish», yozuv «telefoningizda», ovoz sozlamasi yo'q.
   */
  remote?: boolean;
}

/**
 * Pastki paneldagi softfon guruhi (operator-softfon): raqam terilmaydi — «Qo'ng'iroq qilish» (F3) tizim orqali,
 * bosqich serverdan. Brauzer softfonida «Ovozsiz», stol telefonida — yo'q (ovoz telefonning o'zida).
 */
export function CallControls({ model, softphone, now, onF3, remote = false }: CallControlsProps) {
  const { t } = useTranslation();
  const { call, phase } = model;
  const browser = softphone.device === 'BROWSER';
  const action = callAction(model, softphone);
  const seconds = callSeconds(call, phase, now);
  const clock = seconds === null ? null : callClock(seconds);
  // Softfon ovozi shu brauzerda: «Ovozsiz» faqat shunda (mobil ko'prik va stol telefonida ovoz telefonda).
  const canMute = browser && (!call || call.channel === 'OFFICE');
  const noticePlaying = noticeProgress(call, now);

  const key = <kbd className={styles.kbd}>F3</kbd>;
  const deviceButton = (bad: boolean) => (remote ? null : (
    <button
      type="button"
      className={styles.device}
      aria-haspopup="dialog"
      aria-label={t(bad ? 'osp.settingsBad' : 'osp.settingsOk')}
      title={t(bad ? 'osp.settingsBad' : 'osp.settingsOk')}
      data-testid="audio-settings"
      onClick={() => softphone.openDialog(bad && browser && softphone.mic.state !== 'missing' ? 'micGuide' : 'settings')}
    >
      <Headphones aria-hidden />
      <span className={styles.deviceDot} data-tone={bad ? 'danger' : undefined} aria-hidden />
    </button>
  ));
  const hangup = (
    <button type="button" className={`${styles.button} ${styles.hangup}`} aria-keyshortcuts="F3" data-testid="call-hangup" disabled={model.hangingUp} onClick={onF3}>
      <PhoneOff aria-hidden />{t('osp.hangup')}{key}
    </button>
  );
  const mute = (disabled: boolean) => (canMute ? (
    <button
      type="button"
      className={styles.button + ' ' + styles.mute}
      aria-pressed={noticePlaying !== null || softphone.muted}
      data-notice={noticePlaying !== null || undefined}
      disabled={disabled || noticePlaying !== null}
      title={noticePlaying !== null ? t('osp.muteNoticeTitle') : softphone.muted ? t('osp.muteOnTitle') : undefined}
      data-testid="call-mute"
      onClick={() => softphone.setMuted(!softphone.muted)}
    >
      <MicOff aria-hidden /><span>{t('osp.mute')}</span>
    </button>
  ) : null);
  const startButton = (label: TranslationKey, title: TranslationKey, variant: 'primary' | 'outline', icon: ReactNode = <Phone aria-hidden />) => (
    <button
      type="button"
      className={`${styles.button} ${styles[variant]}`}
      aria-keyshortcuts="F3"
      title={t(title)}
      data-testid="call-start"
      disabled={action !== 'start' && action !== 'reconnect'}
      onClick={onF3}
    >
      {icon}{t(label)}{key}
    </button>
  );

  let controls: ReactNode;
  let status: ReactNode;
  let device: ReactNode = null;

  const line = (text: ReactNode, tone?: Tone) => (
    <span className={styles.sub}>{tone ? <span className={styles.dot} data-tone={tone === 'neutral' ? undefined : tone} aria-hidden /> : null}{text}</span>
  );
  const head = (label: string, timer?: { value: string; aria: string }) => (
    <span className={styles.statusTop}>
      <span className={styles.label}>{label}</span>
      {timer ? <span className={styles.timer} role="timer" aria-label={timer.aria}>{timer.value}</span> : null}
    </span>
  );
  const flag = (icon: ReactNode, label: string, tone: 'strong' | 'danger') => (
    <span className={styles.statusTop} data-tone={tone}>{icon}<span className={styles.label} data-tone={tone}>{label}</span></span>
  );

  const live = phase === 'connecting' || phase === 'ringing' || phase === 'talk' || phase === 'deskRinging';
  const lostAt = softphone.linkChangedAt;

  if (browser && softphone.link === 'reconnecting') {
    // 16-kadr: softfon aloqasi uzildi — tizim o'zi qayta ulanmoqda.
    const lost = callClock(Math.max(0, Math.floor((now - lostAt) / 1000)));
    controls = <>{live ? hangup : startButton('osp.call', 'osp.callTitle', 'primary')}{mute(true)}</>;
    status = <>{head(t('osp.lost'), { value: lost, aria: t('osp.lostTimer', { time: lost }) })}{line(t('osp.lostSub'), 'warning')}</>;
  } else if (browser && softphone.link === 'failed' && !live) {
    // 17-kadr: aloqa tiklanmadi — F3 avval telefoniyaga qayta ulaydi.
    const talked = call?.answeredAt ? callClock(callSeconds(call, 'ended', now) ?? 0) : null;
    controls = startButton('osp.reconnect', 'osp.reconnectTitle', 'outline', <RefreshCw aria-hidden />);
    status = <>{flag(<WifiOff aria-hidden />, t('osp.failedLink'), 'danger')}{line(talked ? t('osp.failedLinkSubAt', { time: talked }) : t('osp.failedLinkSub'), 'danger')}</>;
  } else if (browser && softphone.micBlocked && !live) {
    // 15-kadr: mikrofonga ruxsat yo'q yoki mikrofon topilmadi — qo'ng'iroq yopiq, sozlama qizil.
    const missing = softphone.mic.state === 'missing';
    controls = (
      <button type="button" className={`${styles.button} ${styles.primary}`} aria-keyshortcuts="F3" disabled title={t(missing ? 'osp.micMissing' : 'osp.micDenied')} data-testid="call-start">
        <Phone aria-hidden />{t('osp.call')}
      </button>
    );
    status = <>{flag(<MicOff aria-hidden />, t(missing ? 'osp.micMissing' : 'osp.micDenied'), 'danger')}{line(t(missing ? 'osp.micMissingSub' : 'osp.micDeniedSub'), 'danger')}</>;
    device = deviceButton(true);
  } else {
    switch (phase) {
      case 'connecting':
        if (remote) {
          // Provayder avval operatorning telefoniga qiladi — mijozgacha yetmagan qo'ng'iroq bekor qilinadi.
          const waited = call?.requestedAt ? callClock(Math.max(0, Math.floor((now - Date.parse(call.requestedAt)) / 1000))) : '00:00';
          controls = (
            <button type="button" className={`${styles.button} ${styles.outline}`} data-testid="call-hangup" disabled={model.hangingUp || model.starting} onClick={onF3}>
              {t('orw.footer.cancel')}
            </button>
          );
          status = (
            <>
              <span className={styles.statusTop}>
                <span className={styles.spinner} aria-hidden />
                <span className={styles.label}>{t('orw.footer.connecting')}</span>
                <span className={styles.timer} role="timer" aria-label={t('orw.footer.connectingTimer', { time: waited })}>{waited}</span>
              </span>
              <span className={styles.sub}>{t('orw.footer.toPhone')}</span>
            </>
          );
          break;
        }
        controls = <>{hangup}{mute(true)}</>;
        status = <>{head(t('osp.connecting'))}{line(t('osp.connectingSub'), 'warning')}</>;
        break;
      case 'ringing':
        controls = <>{hangup}{mute(false)}</>;
        status = <>{head(t('osp.ringing'), clock ? { value: clock, aria: t('osp.ringingTimer', { time: clock }) } : undefined)}{line(t('osp.ringingSub'), 'warning')}</>;
        break;
      case 'deskRinging':
        controls = hangup;
        status = <>{flag(<PhoneCall aria-hidden />, t('osp.deskRinging'), 'strong')}{line(t('osp.deskRingingSub'), 'warning')}</>;
        break;
      case 'talk': {
        controls = <>{hangup}{mute(false)}</>;
        const supervisor = call?.supervisor ?? null;
        let sub: ReactNode;
        if (noticePlaying !== null) {
          sub = (
            <>
              {line(t('osp.recordingNotice'), 'danger')}
              <span className={styles.progress} role="progressbar" aria-label={t('osp.noticeProgress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(noticePlaying * 100)}>
                <span style={{ width: `${Math.round(noticePlaying * 100)}%` }} />
              </span>
            </>
          );
        } else if (canMute && softphone.muted) sub = line(t('osp.micOff'), 'warning');
        else if (supervisor) sub = line(<span className={styles.supervisor}>{t(`osp.supervisor.${supervisor.mode}` as TranslationKey, { name: supervisor.name })}</span>, 'danger');
        else if (!canMute && call?.channel === 'OFFICE') sub = line(t('osp.recordingDesk'), 'danger');
        else if (call?.notice?.state === 'SKIPPED') sub = line(t('osp.recordingNoNotice'), 'danger');
        else sub = line(t(remote ? 'orw.recordingOnPhone' : 'osp.recording'), 'danger');
        const aria = supervisor ? `${t('osp.talkTimer', { time: clock ?? '00:00' })}. ${t(`osp.supervisor.${supervisor.mode}` as TranslationKey, { name: supervisor.name })}` : t('osp.talkTimer', { time: clock ?? '00:00' });
        status = <>{head(t('osp.talk'), { value: clock ?? '00:00', aria })}{sub}</>;
        break;
      }
      case 'ended':
        controls = startButton('osp.call', 'osp.callTitle', 'outline');
        status = <>{head(t('osp.ended'), { value: clock ?? '00:00', aria: t('osp.endedTimer', { time: clock ?? '00:00' }) })}{line(t('osp.endedSub'), 'neutral')}</>;
        break;
      case 'detected': {
        const outcome = model.detected ?? 'NO_ANSWER';
        controls = startButton('osp.call', 'osp.callTitle', 'outline');
        status = <>{head(t(`osp.detected.${outcome}` as TranslationKey), { value: clock ?? '00:00', aria: t('osp.noTalk') })}{line(t(`osp.detectedSub.${outcome}` as TranslationKey), 'neutral')}</>;
        device = deviceButton(false);
        break;
      }
      case 'deskMissed':
        controls = startButton('osp.retryDesk', 'osp.retryDeskTitle', 'outline');
        status = <>{flag(<PhoneOff aria-hidden />, t('osp.deskMissed'), 'danger')}{line(t('osp.deskMissedSub'), 'danger')}</>;
        break;
      case 'failed':
        controls = startButton('osp.recall', 'osp.recallTitle', 'primary');
        status = <>{flag(<PhoneMissed aria-hidden />, t('osp.failed'), 'danger')}{line(t('osp.failedSub'), 'danger')}</>;
        break;
      case 'cancelled':
        controls = startButton('osp.call', 'osp.callTitle', 'outline');
        status = <>{flag(<PhoneOff aria-hidden />, t('osp.cancelled'), 'strong')}{line(t('osp.cancelledSub'), 'neutral')}</>;
        device = deviceButton(false);
        break;
      case 'idle':
      default:
        controls = startButton('osp.call', 'osp.callTitle', 'primary');
        status = <>{head(t('osp.idle'))}<span className={styles.sub}>{t('osp.idleSub')}</span></>;
        device = deviceButton(false);
        break;
    }
  }

  return (
    <div className={styles.group} role="group" aria-label={t('osp.group')} data-testid="softphone" data-phase={phase}>
      {controls}
      <span className={styles.sep} aria-hidden />
      <div className={styles.status}>{status}</div>
      {device}
    </div>
  );
}

/**
 * «Tizim aniqladi: Javob bermadi» (8–10-kadrlar) — summa o'rnida: lid «Qayta qo'ng'iroq» bo'ladi va keyingi urinish
 * vaqti (1–3-qoidalar, FE-08 hisobi bilan bir xil); oxirgi urinishda — «Aloqa bo'lmadi».
 */
export function SystemResult({ card, outcome, now }: { card: LeadCard; outcome: LeadOutcome; now: number }) {
  const { t } = useTranslation();
  const failed = card.attempts.filter((attempt) => isNoAnswer(attempt.outcome)).length + 1;
  const closes = closesAsNoContact(failed, Date.parse(card.createdAt), now);
  const next = nextRetryAt(failed, now);
  const raw = failed <= 3 ? now + [15, 60, 180][failed - 1] * 60_000 : next;
  const after = raw !== next ? t('opw.afterShifted', { time: clockOf(raw) }) : t(`opw.after.${Math.min(failed, 4)}` as TranslationKey);
  return (
    <div className={styles.system} role="status" data-testid="system-result">
      <PhoneMissed aria-hidden />
      <div>
        <p>{t('osp.systemTitle', { outcome: t(`osp.system.${outcome}` as TranslationKey) })}</p>
        <p>{closes ? t('osp.systemClose') : t('osp.systemRetry', { after, time: clockOf(next) })}</p>
      </div>
    </div>
  );
}
