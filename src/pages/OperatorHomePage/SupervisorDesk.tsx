import { App } from 'antd';
import { ChevronRight, ClockAlert, Headphones, Keyboard, ListOrdered } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { OperatorQueueSummary } from '../../features/operator/model/operatorTypes';
import type { SoftphoneModel } from '../../features/operator/softphone/softphoneContext';
import { useRedListQuery } from '../../features/supervisor/api/supervisorQueries';
import type { RedList } from '../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import styles from './SupervisorDesk.module.css';

/**
 * Navbat — «Keyingi lid» ustunidagi son bilan bir manba (`queue-summary`: yangi + vaqti kelgan qayta qo'ng'iroqlar; kelmagan
 * bo'lsa qizil ro'yxat `queueSize`) va operatorlar — o'zidan tashqari.
 */
function useDeskOverview(queue: OperatorQueueSummary | undefined, selfId: string | null) {
  const red = useRedListQuery().data;
  const others = (queue?.operators ?? []).filter((item) => String(item.operatorId) !== selfId);
  return {
    red,
    queueSize: queue ? queue.newLeads + queue.dueCallbacks : typeof red?.queueSize === 'number' ? red.queueSize : null,
    online: others.filter((item) => item.state === 'ONLINE').length,
    onBreak: others.filter((item) => item.state === 'BREAK').length,
    redTotal: red ? red.newWaiting + red.callbackOverdue : null,
  };
}

/**
 * «Nazorat» qatori (nazoratchi-ish-joyi): navbat, 10 daqiqadan ortiq kutayotgan yangi lidlar, onlayn operatorlar va
 * nazorat sahifalariga havolalar. Faol lid ochiq bo'lsa ko'rinmaydi — ish joyi lid bilan band.
 */
export function SupervisorStrip({ queue, selfId }: { queue: OperatorQueueSummary | undefined; selfId: string | null }) {
  const { t } = useTranslation();
  const { red, queueSize, online, onBreak, redTotal } = useDeskOverview(queue, selfId);
  return (
    <section className={styles.strip} aria-labelledby="supervisor-strip-title" data-testid="supervisor-strip">
      <h2 id="supervisor-strip-title" className={styles.stripTitle}><ListOrdered aria-hidden />{t('nzw.strip.title')}</h2>
      <span className={styles.stripItem}>{t('nzw.strip.queue')} <strong>{queueSize === null ? '—' : t('nzw.strip.queueValue', { count: queueSize })}</strong></span>
      {red ? (
        <>
          <span className={styles.divider} aria-hidden />
          {red.newWaiting ? (
            <span className={styles.stripAlert} data-testid="supervisor-strip-waiting"><ClockAlert aria-hidden />{t('nzw.strip.waiting', { count: red.newWaiting })}</span>
          ) : (
            <span className={styles.stripItem}>{t('nzw.strip.noWaiting')}</span>
          )}
        </>
      ) : null}
      {queue ? (
        <>
          <span className={styles.divider} aria-hidden />
          <span className={styles.stripItem}>
            {t('nzw.strip.operators')} <strong>{t('nzw.strip.online', { count: online })}</strong> · {t('nzw.strip.break', { count: onBreak })}
          </span>
        </>
      ) : null}
      <span className={styles.stripLinks}>
        <Link to="/supervisor" className={styles.stripLink}>{t('nzw.strip.openQueue')}<ChevronRight aria-hidden /></Link>
        <Link to="/supervisor/red-list" className={styles.stripLink}>{t('nzw.strip.openRedList', { count: redTotal ?? '—' })}<ChevronRight aria-hidden /></Link>
      </span>
    </section>
  );
}

/** Telefondagi «Nazorat» kartasi (nazoratchi-ish-joyi.mobil): qatorlar va ikki havola. */
export function SupervisorPhoneStrip({ queue, selfId }: { queue: OperatorQueueSummary | undefined; selfId: string | null }) {
  const { t } = useTranslation();
  const { red, queueSize, online, onBreak, redTotal } = useDeskOverview(queue, selfId);
  return (
    <section className={styles.phoneStrip} aria-labelledby="supervisor-phone-strip-title" data-testid="supervisor-strip">
      <h2 id="supervisor-phone-strip-title" className={styles.stripTitle}><ListOrdered aria-hidden />{t('nzw.strip.title')}</h2>
      <dl className={styles.phoneRows}>
        <div><dt>{t('nzw.strip.queue')}</dt><dd>{queueSize === null ? '—' : t('nzw.strip.queueValue', { count: queueSize })}</dd></div>
        <div>
          <dt>{t('nzw.phoneWaiting')}</dt>
          <dd data-tone={red?.newWaiting ? 'danger' : undefined}>{red?.newWaiting ? <ClockAlert aria-hidden /> : null}{red ? t('nzw.phoneWaitingValue', { count: red.newWaiting }) : '—'}</dd>
        </div>
        <div><dt>{t('nzw.strip.operators')}</dt><dd>{queue ? `${t('nzw.strip.online', { count: online })} · ${t('nzw.strip.break', { count: onBreak })}` : '—'}</dd></div>
      </dl>
      <Link to="/supervisor" className={styles.phoneLink}>{t('nzw.strip.openQueue')}<ChevronRight aria-hidden /></Link>
      <Link to="/supervisor/red-list" className={styles.phoneLink}>{t('nzw.strip.openRedList', { count: redTotal ?? '—' })}<ChevronRight aria-hidden /></Link>
    </section>
  );
}

/**
 * Qurilma qatori (nazoratchi-ish-joyi «Faol lid yo'q»): mikrofon (brauzer softfonida), telefoniya va «Ovoz sozlamasi».
 * Telefoniya biriktirilmagan (backend `callEnabled: false`) — buni ochiq aytadi: natija qo'lda tanlanadi.
 */
export function DevicePill({ softphone }: { softphone: SoftphoneModel | null }) {
  const { t } = useTranslation();
  const enabled = Boolean(softphone?.enabled);
  const browser = enabled && softphone?.device === 'BROWSER';
  const micOk = softphone?.mic.state === 'granted';
  return (
    <div className={styles.devices} role="group" aria-label={t('nzw.device.label')} data-testid="supervisor-devices">
      {browser ? (
        <span className={styles.device}><span className={styles.dot} data-tone={micOk ? 'success' : 'danger'} aria-hidden />{t('nzw.device.mic')} <strong>{t(micOk ? 'nzw.device.micOk' : 'nzw.device.micNo')}</strong></span>
      ) : null}
      <span className={styles.device}>
        <span className={styles.dot} data-tone={enabled ? 'success' : undefined} aria-hidden />
        {t('nzw.device.telephony')} <strong>{t(enabled ? 'nzw.device.telephonyOn' : 'nzw.device.telephonyOff')}</strong>
      </span>
      {enabled && softphone ? (
        <button type="button" className={styles.deviceButton} aria-haspopup="dialog" onClick={() => softphone.openDialog('settings')}>
          <Headphones aria-hidden />{t('osp.set.title')}
        </button>
      ) : null}
    </div>
  );
}

/** «Ish qoidalari — qisqa» (nazoratchi-ish-joyi): to'rt qoida va «Tezkor tugmalar va qoidalar». */
export function WorkRules({ minutes, max, telephony, onHelp }: { minutes: number; max: number; telephony: boolean; onHelp: () => void }) {
  const { t } = useTranslation();
  const item = (content: ReactNode) => <li><span className={styles.bullet} aria-hidden /><span>{content}</span></li>;
  return (
    <section className={styles.rules} aria-labelledby="supervisor-rules-title">
      <h3 id="supervisor-rules-title">{t('nzw.rules.title')}</h3>
      <ul>
        {item(t('nzw.rules.order'))}
        {item(<>{t('nzw.rules.bookingBefore')} <strong>{t('nzw.rules.bookingMinutes', { minutes })}</strong>{t('nzw.rules.bookingMiddle')} <strong>{t('nzw.rules.bookingMax', { max })}</strong> {t('nzw.rules.bookingAfter')}</>)}
        {item(t(telephony ? 'nzw.rules.resultAuto' : 'nzw.rules.resultManual'))}
        {item(t('nzw.rules.break'))}
      </ul>
      <button type="button" className={styles.rulesLink} onClick={onHelp}><Keyboard aria-hidden />{t('opw.help')}</button>
    </section>
  );
}

/**
 * Qizil ro'yxatga yangi lid tushdi (nazoratchi-ish-joyi.holatlar 4): «Qizil ro'yxat: 3 ta yangi lid» va «Navbatni ochish».
 * Birinchi yuklashda emas — faqat keyin qo'shilganlari; faol lid ochiq bo'lsa toast chiqmaydi (suhbat bo'linmasin).
 */
export function useRedLeadToast(red: RedList | undefined, quiet: boolean) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!red) return;
    const waiting = red.items.filter((item) => item.reason === 'NEW_WAITING').map((item) => String(item.leadId));
    const previous = seen.current;
    seen.current = new Set([...(previous ?? []), ...waiting]);
    if (!previous || quiet) return;
    const fresh = waiting.filter((id) => !previous.has(id));
    if (!fresh.length) return;
    const key = `supervisor-red-${fresh.join('-')}`;
    notification.warning({
      key,
      title: t('nzw.redToast', { count: fresh.length }),
      description: t('nzw.redToastText', { leads: fresh.map(leadNumber).join(', ') }),
      placement: 'bottomRight',
      duration: 8,
      actions: <button type="button" className={styles.toastAction} onClick={() => { notification.destroy(key); void navigate('/supervisor'); }}>{t('nzw.redToastOpen')}</button>,
    });
  }, [navigate, notification, quiet, red, t]);
}
