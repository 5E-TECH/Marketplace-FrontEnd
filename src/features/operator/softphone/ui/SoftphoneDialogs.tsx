import { ChevronDown, Headphones, Mic, MicOff, Phone, Play, RefreshCw, Settings2, Square, UserRound, Volume2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useCurrentUserQuery } from '../../../auth/api/useCurrentUserQuery';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel } from '../../../../shared/ui/Dialog/Dialog';
import type { CallDevice } from '../../lib/callRules';
import { playOn, recordSample, testToneWav, useMicLevel } from '../audioTools';
import { useSoftphone, type SoftphoneModel } from '../softphoneContext';
import type { SoftphonePrefs } from '../softphonePrefs';
import styles from './SoftphoneDialogs.module.css';

const BARS = 24;
const TEST_SECONDS = 4;

/** Softfon oynalari — operator panelining hamma sahifasida (provayder ichida). */
export function SoftphoneDialogs() {
  const softphone = useSoftphone();
  const close = () => softphone.openDialog(null);
  return (
    <>
      {softphone.dialog === 'settings' ? <SettingsDialog softphone={softphone} onClose={close} /> : null}
      <MicGuideDialog softphone={softphone} open={softphone.dialog === 'micGuide'} onClose={close} />
      <MicAskDialog softphone={softphone} open={softphone.dialog === 'micAsk'} onClose={close} />
    </>
  );
}

/** Mikrofon darajasi: 24 bo'lak, yashil — gapirganda (24-kadr). */
function LevelMeter({ level }: { level: number }) {
  const lit = Math.round(level * BARS);
  return (
    <span className={styles.meter} aria-hidden data-testid="mic-level" data-level={lit}>
      {Array.from({ length: BARS }, (_, index) => <span key={index} data-on={index < lit || undefined} />)}
    </span>
  );
}

type TestState = 'idle' | 'recording' | 'playing' | 'failed';

/**
 * «Ovoz sozlamasi» (operator-softfon 24–27): qurilma (brauzer softfoni / stol telefoni), mikrofon va darajasi, «Mikrofonni
 * sinash» (yozib, qayta eshittiradi), karnay, ovoz balandligi, «Sinov ovozini eshitish». Suhbat paytida qurilma va sinash
 * yopiq; mikrofon topilmasa — ogohlantirish va «Saqlash» o'chiq.
 */
function SettingsDialog({ softphone, onClose }: { softphone: SoftphoneModel; onClose: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState<SoftphonePrefs>(softphone.prefs);
  const [test, setTest] = useState<TestState>('idle');
  const stopRef = useRef<AbortController | null>(null);
  const { mic } = softphone;
  const browser = draft.device === 'BROWSER';
  const missing = browser && mic.state === 'missing';
  const level = useMicLevel(draft.micId, browser && mic.state === 'granted' && test !== 'playing');
  useEffect(() => () => stopRef.current?.abort(), []);

  const update = (patch: Partial<SoftphonePrefs>) => setDraft((current) => ({ ...current, ...patch }));
  const runTest = async () => {
    if (test === 'recording' || test === 'playing') {
      stopRef.current?.abort();
      return;
    }
    const controller = new AbortController();
    stopRef.current = controller;
    setTest('recording');
    try {
      const sample = await recordSample(draft.micId, TEST_SECONDS, controller.signal);
      if (!sample) throw new Error('empty');
      setTest('playing');
      const playback = new AbortController();
      stopRef.current = playback;
      await playOn(sample, draft.speakerId, draft.volume / 100, playback.signal);
      setTest('idle');
    } catch {
      setTest('failed');
    }
  };
  const playTone = () => void playOn(testToneWav(), draft.speakerId, draft.volume / 100).catch(() => undefined);
  const save = () => {
    softphone.setPrefs(draft);
    onClose();
  };

  const deviceOption = (value: CallDevice, title: string, hint: string, icon: ReactNode, disabled: boolean) => (
    <label className={styles.option} data-checked={draft.device === value || undefined} data-disabled={disabled || undefined}>
      <input type="radio" name={`${id}-device`} value={value} checked={draft.device === value} disabled={disabled} onChange={() => update({ device: value })} />
      <span className={styles.radio} aria-hidden />
      {icon}
      <span className={styles.optionText}>
        <span>{title}</span>
        <span>{hint}</span>
      </span>
    </label>
  );

  return (
    <Dialog
      open
      title={t('osp.set.title')}
      description={t('osp.set.text')}
      icon={<Headphones />}
      width={520}
      onClose={onClose}
      testId="audio-settings-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('osp.set.cancel')}</DialogCancel>
          <button type="button" className={styles.save} disabled={missing} onClick={save}>{t('osp.set.save')}</button>
        </>
      )}
    >
      <div className={styles.body}>
        <div className={styles.group} role="radiogroup" aria-labelledby={`${id}-device-label`}>
          <span id={`${id}-device-label`} className={styles.label}>{t('osp.set.device')}</span>
          {deviceOption('BROWSER', t('osp.set.browser'), softphone.softphoneAvailable ? t('osp.set.browserHint') : t('osp.set.browserOff'), <Headphones className={styles.optionIcon} aria-hidden />, softphone.inCall || !softphone.softphoneAvailable)}
          {deviceOption('DESK', t('osp.set.desk'), softphone.extension ? t('osp.set.deskHint', { ext: softphone.extension }) : t('osp.set.deskHintNoExt'), <Phone className={styles.optionIcon} aria-hidden />, softphone.inCall)}
          {softphone.inCall ? <p className={styles.hint}>{t('osp.set.inCall')}</p> : null}
        </div>

        {browser ? (
          <div className={styles.micBlock}>
            <div>
              <label htmlFor={`${id}-mic`} className={styles.label}>{t('osp.set.mic')}</label>
              <div className={styles.select}>
                <select id={`${id}-mic`} disabled={missing || test !== 'idle'} value={missing ? '' : draft.micId ?? 'default'} onChange={(event) => update({ micId: event.target.value === 'default' ? null : event.target.value })}>
                  {missing ? <option value="">{t('osp.set.micNone')}</option> : null}
                  {!missing && !mic.inputs.some((input) => input.deviceId === 'default') ? <option value="default">{t('osp.set.micDefault')}</option> : null}
                  {mic.inputs.filter((input) => input.deviceId).map((input) => <option key={input.deviceId} value={input.deviceId}>{input.label || t('osp.set.micDefault')}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
            {missing ? (
              <div className={styles.alert} role="alert">
                <MicOff aria-hidden />
                <div>
                  <p>{t('osp.set.missingTitle')}</p>
                  <p>{t('osp.set.missingText')}</p>
                  <div className={styles.alertActions}>
                    <button type="button" className={styles.small} onClick={() => void mic.recheck()}><RefreshCw aria-hidden />{t('osp.set.recheck')}</button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className={styles.levelBlock}>
                  <LevelMeter level={level} />
                  {test === 'recording' ? (
                    <span className={styles.status} role="status"><span className={styles.recDot} aria-hidden /><strong>{t('osp.set.recording')}</strong> {t('osp.set.recordingHint')}</span>
                  ) : test === 'playing' ? (
                    <span className={styles.status} role="status"><Volume2 aria-hidden /><strong>{t('osp.set.playing')}</strong> {t('osp.set.playingHint')}</span>
                  ) : test === 'failed' ? (
                    <span className={styles.levelHint} role="alert">{t('osp.set.testFailed')}</span>
                  ) : (
                    <span className={styles.levelHint}>{t('osp.set.levelHint')}</span>
                  )}
                </div>
                <div>
                  <button type="button" className={styles.small} disabled={softphone.inCall || mic.state !== 'granted'} onClick={() => void runTest()}>
                    {test === 'recording' || test === 'playing' ? <><Square aria-hidden />{t('osp.set.stop')}</> : <><Mic aria-hidden />{t('osp.set.test')}</>}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : null}

        {browser ? (
          <div className={styles.pair}>
            <div>
              <label htmlFor={`${id}-speaker`} className={styles.label}>{t('osp.set.speaker')}</label>
              <div className={styles.select}>
                <select id={`${id}-speaker`} disabled={missing} value={draft.speakerId ?? 'default'} onChange={(event) => update({ speakerId: event.target.value === 'default' ? null : event.target.value })}>
                  {!mic.outputs.some((output) => output.deviceId === 'default') ? <option value="default">{t('osp.set.speakerDefault')}</option> : null}
                  {mic.outputs.filter((output) => output.deviceId).map((output) => <option key={output.deviceId} value={output.deviceId}>{output.label || t('osp.set.speakerDefault')}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
            <div>
              <label htmlFor={`${id}-volume`} className={styles.label}>{t('osp.set.volume')}</label>
              <div className={styles.volume}>
                <Volume2 aria-hidden />
                <input id={`${id}-volume`} type="range" min={0} max={100} value={draft.volume} onChange={(event) => update({ volume: Number(event.target.value) })} />
              </div>
            </div>
          </div>
        ) : null}
        {browser ? (
          <div>
            <button type="button" className={styles.link} onClick={playTone}><Play aria-hidden />{t('osp.set.tone')}</button>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * Mikrofon yo'riqnomasi (28-kadr): ruxsat rad etilgan — brauzer manzil qatoridagi belgi orqali yoqiladi. «Qayta
 * tekshirish» sahifani yangilamaydi (bron va karta joyida qoladi).
 */
function MicGuideDialog({ softphone, open, onClose }: { softphone: SoftphoneModel; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const supervisor = useCurrentUserQuery().data?.team?.supervisorName ?? null;
  const [still, setStill] = useState(false);
  const recheck = async () => {
    const state = await softphone.mic.recheck();
    if (state === 'granted' || state === 'prompt') {
      setStill(false);
      onClose();
    } else setStill(true);
  };
  return (
    <Dialog
      open={open}
      title={t('osp.guide.title')}
      description={t('osp.guide.text')}
      icon={<MicOff />}
      tone="danger"
      onClose={() => { setStill(false); onClose(); }}
      testId="mic-guide-dialog"
      footer={(
        <>
          <DialogCancel onClick={() => { setStill(false); onClose(); }}>{t('osp.guide.close')}</DialogCancel>
          <button type="button" className={styles.save} onClick={() => void recheck()}><RefreshCw aria-hidden />{t('osp.set.recheck')}</button>
        </>
      )}
    >
      <div className={styles.guide}>
        <div className={styles.browserMock} aria-hidden>
          <div className={styles.address}><span><Settings2 /></span><span>{window.location.host}</span></div>
          <div className={styles.popup}><span><Mic />{t('osp.guide.permission')}</span><span>{t('osp.guide.allow')}<ChevronDown /></span></div>
        </div>
        <ol className={styles.steps}>
          {(['osp.guide.step1', 'osp.guide.step2', 'osp.guide.step3'] as const).map((key, index) => <li key={key}><span>{index + 1}</span><span>{t(key)}</span></li>)}
        </ol>
        <div className={styles.tips}>
          <span><Headphones aria-hidden />{t('osp.guide.headset')}</span>
          <span>
            <UserRound aria-hidden />
            {supervisor ? <>{t('osp.guide.supervisor', { name: '' })}<strong>{supervisor}</strong></> : t('osp.guide.supervisorNone')}
          </span>
        </div>
        {still ? <p className={styles.still} role="alert">{t('osp.guide.still')}</p> : null}
      </div>
    </Dialog>
  );
}

/** Oldindan tushuntirish (umumiy-qurilma-ruxsatlari, asosiy): brauzer so'rovidan oldin — nima uchun va nima bosiladi. */
function MicAskDialog({ softphone, open, onClose }: { softphone: SoftphoneModel; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      title={t('osp.ask.title')}
      description={t('osp.ask.text')}
      icon={<Mic />}
      tone="neutral"
      width={440}
      onClose={onClose}
      testId="mic-ask-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('osp.ask.later')}</DialogCancel>
          <button type="button" className={styles.save} onClick={() => void softphone.allowMic()}>{t('osp.ask.continue')}</button>
        </>
      )}
    >
      <div className={styles.ask}>
        <ol>
          <li>{t('osp.ask.step1')}</li>
          <li>{t('osp.ask.step2')}</li>
        </ol>
        <p>{t('osp.ask.note')}</p>
      </div>
    </Dialog>
  );
}
