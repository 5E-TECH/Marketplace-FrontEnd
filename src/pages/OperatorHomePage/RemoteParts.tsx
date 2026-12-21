import { AudioLines, Check, CircleCheck, Inbox, Lock, PhoneCall, PhoneIncoming, PhoneMissed, PhoneOff, Power, Smartphone, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ROLE_LABEL_KEYS } from '../../features/auth/lib/roleLabels';
import { isUserRole } from '../../features/auth/model/authTypes';
import { DEFAULT_MAX_BOOKINGS, useOperatorLeadsQuery, useOperatorStateQuery } from '../../features/operator/api/operatorQueries';
import { callClock, callSeconds, isCallLive } from '../../features/operator/lib/callRules';
import { clock } from '../../features/operator/lib/leadFormat';
import { closesAsNoContact, isNoAnswer, nextRetryAt } from '../../features/operator/lib/leadRules';
import type { RemoteWork } from '../../features/operator/lib/remoteWork';
import type { LeadCard } from '../../features/operator/model/operatorTypes';
import type { LeadCallModel } from '../../features/operator/model/useLeadCall';
import { OperatorStateSwitch } from '../../features/operator/ui/OperatorStatusBar';
import { useCallbackReminders } from '../../features/operator/ui/useCallbackReminders';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { shortPersonName } from '../../shared/lib/personName';
import { formatUzPhone } from '../../shared/lib/phone';
import { tashkentClock, tashkentDate, tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useNow } from '../../shared/lib/useNow';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import type { DialogChoice, ResultChoice } from './resultChoices';
import styles from './RemoteWork.module.css';

/**
 * Masofadan ishlash (FE-50, DZ-11 operator-masofaviy): telefon va planshetdagi ish joyi qismlari — holat qatori,
 * ruxsat berildi / o'chirildi / yopildi kartalari, qo'ng'iroq bosqichi, telefondagi pastki panel va qo'ng'iroq
 * tugagach o'zi ochiladigan natija varag'i. Kompyuterdagi ish joyi bu fayldan foydalanmaydi.
 */

export type RemoteDevice = 'PHONE' | 'TABLET';

/** «Nodira K.» va «bugun 14:38» / «10.01.2027, 10:12». */
const whenText = (iso: string, now: number, t: (key: TranslationKey, params?: Record<string, string | number>) => string) =>
  tashkentDate(Date.parse(iso)) === tashkentDate(now) ? t('orw.todayAt', { time: tashkentClock(Date.parse(iso)) }) : t('orw.onDate', { date: tashkentDateTime(iso) });

/** Telefon: sarlavha ostidagi holat qatori (operator-masofaviy.mobil): «● Onlayn ⌄ · Bronlarim: 1/5 · 14:37». */
export function RemoteStatusRow({ readOnly = false }: { readOnly?: boolean }) {
  const { t } = useTranslation();
  const leads = useOperatorLeadsQuery();
  const state = useOperatorStateQuery().data;
  const now = useNow();
  // Telefonda yuqori qatorda bron soati yo'q — rejalashtirilgan qo'ng'iroq eslatmasi shu yerda (26-kadr).
  useCallbackReminders(leads.data, now);
  const booked = leads.data?.filter((lead) => lead.status === 'BOOKED').length ?? state?.activeBookings ?? 0;
  const max = state?.maxBookings ?? DEFAULT_MAX_BOOKINGS;
  return (
    <div className={styles.statusRow} role="group" aria-label={t('orw.statusLabel')} data-testid="remote-status">
      <OperatorStateSwitch compact readOnly={readOnly} />
      <span className={styles.statusText}>{t('operator.bookings')} <strong data-testid="remote-bookings">{booked}/{max}</strong></span>
      <time className={styles.statusTime} dateTime={new Date(now).toISOString()}><strong>{tashkentClock(now)}</strong></time>
    </div>
  );
}

/** 32-kadr: ruxsat va navbat hali kelmagan — navbat va rejalashtirilgan qo'ng'iroqlar o'rnida skelet. */
export function RemoteLoading() {
  const { t } = useTranslation();
  const row = (
    <div className={styles.skelRow}>
      <span className={styles.skel} data-shape="time" />
      <div><span className={styles.skel} data-shape="short" /><span className={styles.skel} data-shape="mid" /></div>
    </div>
  );
  return (
    <div className={styles.loading} data-testid="remote-loading">
      <section className={styles.skelCard} aria-label={t('orw.loadingQueue')} aria-busy="true">
        <span className={styles.skel} data-shape="button" />
        <span className={styles.skel} data-shape="mid" />
        <span className={styles.skel} data-shape="wide" />
        <span className={styles.skelDivider} />
        <span className={styles.skel} data-shape="short" />
        <span className={styles.skel} data-shape="block" />
      </section>
      <section className={styles.skelCard} aria-label={t('orw.loadingCallbacks')} aria-busy="true">
        <span className={styles.skel} data-shape="title" />
        {row}{row}{row}
        <p className={styles.loadingLine} role="status"><span className={styles.spinnerSmall} aria-hidden />{t('orw.loading')}</p>
      </section>
    </div>
  );
}

/** Chap tomonga tekislangan ma'lumot kartasi (28-kadr «Navbat bo'sh»). */
export function RemoteInfoCard({ icon, title, text, testId }: { icon: ReactNode; title: string; text: string; testId?: string }) {
  return (
    <section className={styles.card} aria-label={title} data-testid={testId}>
      <div className={styles.cardHead}>
        <span className={styles.cardIcon} aria-hidden>{icon}</span>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
    </section>
  );
}

/** 2-kadr: ruxsat berildi, operator «Oflayn» — nima o'zgarishi va «Onlayn bo'lish». */
export function RemoteGrantedCard({ remote, device, max, now }: { remote: RemoteWork; device: RemoteDevice; max: number; now: number }) {
  const { t } = useTranslation();
  const by = remote.grantedBy ? shortPersonName(remote.grantedBy.name) : '';
  return (
    <section className={styles.card} aria-labelledby="remote-granted-title" data-testid="remote-granted">
      <div className={styles.cardHead}>
        <span className={styles.cardIcon} data-tone="success" aria-hidden><Smartphone /></span>
        <h2 id="remote-granted-title">{t(device === 'PHONE' ? 'orw.granted.titlePhone' : 'orw.granted.titleTablet')}</h2>
        <p>{remote.grantedAt && by ? t('orw.granted.by', { name: by, when: whenText(remote.grantedAt, now, t) }) : t('orw.granted.byUnknown')}</p>
      </div>
      <ul className={styles.infoList}>
        <li>
          <PhoneCall aria-hidden />
          <span>
            {remote.callPhone ? <>{t('orw.granted.callBefore')} <strong>{formatUzPhone(remote.callPhone)}</strong>. {t('orw.granted.callAfter')}</> : t('orw.granted.callNoPhone')}
          </span>
        </li>
        <li><Lock aria-hidden /><span>{t('orw.granted.hidden')}</span></li>
        <li><AudioLines aria-hidden /><span>{t('orw.granted.record')}</span></li>
        <li><Inbox aria-hidden /><span>{t('orw.granted.booking', { max })}</span></li>
      </ul>
    </section>
  );
}

/** 4-kadr: «Suhbatdan keyin» — yangi lid berilmaydi, natija kiritilgach ish joyi yopiladi. */
export function RemoteEndingNote({ remote, device }: { remote: RemoteWork; device: RemoteDevice }) {
  const { t } = useTranslation();
  const at = remote.pending?.at ?? remote.revokedAt;
  return (
    <div className={styles.note} data-tone="warning" role="note" data-testid="remote-ending">
      <TriangleAlert aria-hidden />
      <div>
        <p>{at ? t('orw.ending.title', { time: clock(at) }) : t('orw.ending.titleNoTime')}</p>
        <p>{t(device === 'PHONE' ? 'orw.ending.textPhone' : 'orw.ending.textTablet')}</p>
      </div>
    </div>
  );
}

/** Ish joyi yopilishidan oldin shu qurilmada nima bo'lgani: buyurtma yoki natija saqlandi, suhbat uzildi. */
export interface RemoteLastLead {
  id: string;
  name: string;
  kind: 'order' | 'result' | 'dropped';
  at: number;
}

/** 5, 6, 30-kadrlar: ruxsat o'chirildi — telefondagi (planshetdagi) ish joyi yopildi; kompyuterdagisi ochiq. */
export function RemoteClosedCard({ remote, device, last, bookings, max, callbacks }: {
  remote: RemoteWork;
  device: RemoteDevice;
  last: RemoteLastLead | null;
  bookings: number;
  max: number;
  callbacks: number;
}) {
  const { t } = useTranslation();
  const by = remote.revokedBy;
  const role = by && isUserRole(by.role) ? t(ROLE_LABEL_KEYS[by.role]).toLocaleLowerCase() : '';
  const lead = last ? `${leadNumber(last.id)} · ${last.name}` : '';
  let text = t('orw.closed.generic');
  if (last?.kind === 'order') text = t('orw.closed.saved', { lead, time: clock(last.at) });
  else if (last?.kind === 'result') text = t('orw.closed.result', { lead, time: clock(last.at) });
  else if (last?.kind === 'dropped') text = t('orw.closed.dropped', { lead: leadNumber(last.id), time: clock(remote.revokedAt ?? last.at) });
  return (
    <section className={styles.card} aria-labelledby="remote-closed-title" data-testid="remote-closed">
      <div className={styles.cardHead}>
        <span className={styles.cardIcon} aria-hidden><Lock /></span>
        <h2 id="remote-closed-title">{t(device === 'PHONE' ? 'orw.closed.titlePhone' : 'orw.closed.titleTablet')}</h2>
        <p>{text}</p>
      </div>
      <dl className={styles.facts}>
        <div><dt>{t('orw.closed.remote')}</dt><dd>{remote.revokedAt ? t('orw.closed.off', { time: clock(remote.revokedAt) }) : t('orw.closed.offNoTime')}</dd></div>
        {by ? <div><dt>{t('orw.closed.who')}</dt><dd>{role ? `${shortPersonName(by.name)} (${role})` : shortPersonName(by.name)}</dd></div> : null}
        <div><dt>{t('orw.closed.bookings')}</dt><dd>{bookings}/{max}</dd></div>
        <div><dt>{t('orw.closed.callbacks')}</dt><dd>{callbacks ? t('orw.closed.callbacksValue', { count: callbacks }) : t('orw.closed.callbacksNone')}</dd></div>
      </dl>
      <p className={styles.cardNote}>{t('orw.closed.note')}</p>
    </section>
  );
}

/** 36-kadr: telefoniya yoki mobil raqam yo'q — lid olib bo'lmaydi. */
export function RemoteNoCallCard() {
  const { t } = useTranslation();
  return (
    <div className={styles.note} data-tone="danger" role="alert" data-testid="remote-no-call">
      <PhoneOff aria-hidden />
      <div>
        <p>{t('orw.noCall.title')}</p>
        <p>{t('orw.noCall.text')}</p>
      </div>
    </div>
  );
}

/**
 * Qo'ng'iroq bosqichi (8, 9, 11, 12-kadrlar; planshet 31): provayder avval operator telefoniga, keyin mijozga qiladi.
 * Mijozgacha yetmagan qo'ng'iroq urinish hisoblanmaydi.
 */
export function RemoteStageCard({ model, card, callPhone }: { model: LeadCallModel; card: LeadCard; callPhone: string | null }) {
  const { t } = useTranslation();
  const phone = callPhone ? formatUzPhone(callPhone) : null;
  const { call, phase } = model;
  if (phase === 'connecting' || phase === 'deskRinging') {
    return (
      <div className={styles.stage} role="status" data-testid="remote-stage" data-stage="operator">
        <span className={styles.stageIcon} aria-hidden><PhoneIncoming /></span>
        <div>
          <p>{t('orw.stage.ringingMe')}</p>
          <p>{phone ? t('orw.stage.ringingMeText', { phone }) : t('orw.stage.ringingMeTextNoPhone')}</p>
        </div>
        <span className={styles.spinner} aria-hidden />
      </div>
    );
  }
  if (phase === 'ringing') {
    return (
      <div className={styles.stage} role="status" data-testid="remote-stage" data-stage="customer">
        <span className={styles.stageIcon} aria-hidden><PhoneCall /></span>
        <div>
          <p>{t('orw.stage.ringingCustomer')}</p>
          <p>{t('orw.stage.ringingCustomerText', { name: card.customerName })}</p>
        </div>
        <span className={styles.spinner} aria-hidden />
      </div>
    );
  }
  if (phase === 'failed' || phase === 'deskMissed') {
    const missed = call?.endReason === 'OPERATOR_NO_ANSWER';
    return (
      <div className={styles.note} data-tone={missed ? 'warning' : 'danger'} role="alert" data-testid="remote-stage" data-stage={missed ? 'missed' : 'failed'}>
        <PhoneMissed aria-hidden />
        <div>
          <p>{t(missed ? 'orw.stage.meMissed' : 'orw.stage.failed')}</p>
          <p>
            {missed
              ? (phone ? t('orw.stage.meMissedText', { phone }) : t('orw.stage.meMissedTextNoPhone'))
              : card.bookedUntil ? t('orw.stage.failedText', { time: clock(card.bookedUntil) }) : t('orw.stage.failedTextNoTime')}
          </p>
        </div>
      </div>
    );
  }
  return null;
}

interface PhoneFooterAction {
  label: string;
  enabled: boolean;
  saving: boolean;
  reason: string | null;
  onClick: () => void;
}

/**
 * Telefondagi pastki panel (operator-masofaviy.mobil, 7–13, 18-kadrlar): yuqorida qo'ng'iroq holati va «Jami»,
 * pastda — bosqichga qarab «Qo'ng'iroq qilish», «Bekor qilish», «Tugatish» yoki «Tugatish» belgisi va asosiy amal.
 */
export function RemotePhoneFooter({ model, now, callable, total, action, done, onCall }: {
  model: LeadCallModel;
  now: number;
  /** Qo'ng'iroq ulanmagan (telefoniya yoki mobil raqam yo'q) — faqat summa va asosiy amal. */
  callable: boolean;
  total: number | null;
  action: PhoneFooterAction;
  done: ReactNode;
  onCall: () => void;
}) {
  const { t } = useTranslation();
  const { call, phase } = model;
  const live = isCallLive(call) || model.starting;
  const seconds = callSeconds(call, phase, now);
  const ringingFor = call?.requestedAt ? callClock(Math.max(0, Math.floor((now - Date.parse(call.requestedAt)) / 1000))) : '00:00';
  const timer = (label: string, value: string, aria: string, spinner = false) => (
    <span className={styles.footTop}>
      {spinner ? <span className={styles.spinnerSmall} aria-hidden /> : null}
      <span className={styles.footLabel}>{label}</span>
      <span className={styles.footTimer} role="timer" aria-label={aria}>{value}</span>
    </span>
  );
  const sub = (text: string, dot?: 'danger') => (
    <span className={styles.footSub}>{dot ? <span className={styles.dot} data-tone={dot} aria-hidden /> : null}{text}</span>
  );
  const totalBlock = total !== null ? (
    <div className={styles.footTotal}>
      <span>{t('opw.sumTotal')}</span>
      <strong data-testid="remote-total">{formatMoney(total)} {t('money.currency')}</strong>
    </div>
  ) : null;
  const primary = (
    <div className={styles.footPrimary}>
      <button
        type="button"
        className={styles.primary}
        data-testid="footer-action"
        disabled={!action.enabled || action.saving}
        aria-busy={action.saving || undefined}
        aria-describedby={action.reason ? 'remote-footer-reason' : undefined}
        onClick={action.onClick}
      >
        {action.saving ? <span className={styles.spinnerSmall} data-on="primary" aria-hidden /> : <Check aria-hidden />}
        {action.saving ? t('opw.saving') : action.label}
      </button>
      {action.reason ? <p className={styles.footReason} id="remote-footer-reason" data-testid="footer-reason">{action.reason}</p> : null}
    </div>
  );
  const callButton = (label: TranslationKey) => (
    <button type="button" className={styles.primary} data-testid="call-start" onClick={onCall}>
      <PhoneCall aria-hidden />{t(label)}
    </button>
  );

  let status: ReactNode;
  let actions: ReactNode;
  if (done) {
    status = done;
    actions = live ? (
      <button type="button" className={styles.danger} data-testid="call-hangup" disabled={model.hangingUp} onClick={onCall}><PhoneOff aria-hidden />{t('osp.hangup')}</button>
    ) : null;
  } else if (!callable) {
    status = totalBlock ? <><div className={styles.footStatus} />{totalBlock}</> : null;
    actions = primary;
  } else if (phase === 'connecting' || phase === 'deskRinging') {
    status = <div className={styles.footStatus}>{timer(t('orw.footer.connecting'), ringingFor, t('orw.footer.connectingTimer', { time: ringingFor }), true)}{sub(t('orw.footer.toPhone'))}</div>;
    actions = <button type="button" className={styles.secondary} data-testid="call-hangup" disabled={model.hangingUp || model.starting} onClick={onCall}>{t('orw.footer.cancel')}</button>;
  } else if (phase === 'ringing') {
    status = <div className={styles.footStatus}>{timer(t('osp.ringing'), ringingFor, t('osp.ringingTimer', { time: ringingFor }))}{sub(t('osp.recording'), 'danger')}</div>;
    actions = <button type="button" className={styles.danger} data-testid="call-hangup" disabled={model.hangingUp} onClick={onCall}><PhoneOff aria-hidden />{t('osp.hangup')}</button>;
  } else if (phase === 'talk') {
    const value = seconds === null ? '00:00' : callClock(seconds);
    status = <><div className={styles.footStatus}>{timer(t('osp.talk'), value, t('osp.talkTimer', { time: value }))}{sub(t('osp.recording'), 'danger')}</div>{totalBlock}</>;
    actions = (
      <>
        <button type="button" className={styles.iconDanger} aria-label={t('orw.footer.hangupLabel')} title={t('osp.hangup')} data-testid="call-hangup" disabled={model.hangingUp} onClick={onCall}>
          <PhoneOff aria-hidden />
        </button>
        {primary}
      </>
    );
  } else if (phase === 'ended' || phase === 'detected' || phase === 'cancelled') {
    const value = seconds === null ? '00:00' : callClock(seconds);
    const head = phase === 'detected' && model.detected
      ? timer(t(`osp.detected.${model.detected}` as TranslationKey), value, t('osp.noTalk'))
      : phase === 'cancelled' ? <span className={styles.footTop}><span className={styles.footLabel}>{t('osp.cancelled')}</span></span>
        : timer(t('orw.footer.ended'), value, t('osp.endedTimer', { time: value }));
    const line = phase === 'detected' && model.detected ? sub(t(`osp.detectedSub.${model.detected}` as TranslationKey)) : phase === 'cancelled' ? sub(t('osp.cancelledSub')) : sub(t('orw.footer.saved'));
    status = <><div className={styles.footStatus}>{head}{line}</div>{totalBlock}</>;
    actions = (
      <>
        <button type="button" className={styles.iconSecondary} aria-label={t('osp.recall')} title={t('osp.recall')} data-testid="call-start" onClick={onCall}>
          <PhoneCall aria-hidden />
        </button>
        {primary}
      </>
    );
  } else if (phase === 'failed') {
    // 11, 12-kadrlar: sabab yuqoridagi eslatmada — pastda faqat qayta qo'ng'iroq tugmasi.
    status = null;
    actions = callButton(call?.endReason === 'OPERATOR_NO_ANSWER' ? 'osp.recall' : 'orw.footer.retry');
  } else {
    status = <p className={styles.footHint}>{t('orw.footer.hint')}</p>;
    actions = callButton('osp.call');
  }

  return (
    <footer className={styles.footer} aria-label={t('osp.panel')} data-testid="remote-footer" data-phase={phase}>
      {status ? <div className={styles.footRow}>{status}</div> : null}
      {actions ? <div className={styles.footActions}>{actions}</div> : null}
    </footer>
  );
}

/** Telefon: «Onlayn bo'lish» (2-kadr) — pastki panelda. */
export function RemoteOnlineFooter({ disabled, onOnline }: { disabled: boolean; onOnline: () => void }) {
  const { t } = useTranslation();
  return (
    <footer className={styles.footer} data-testid="remote-footer">
      <div className={styles.footActions}>
        <button type="button" className={styles.primary} disabled={disabled} onClick={onOnline}><Power aria-hidden />{t('opw.goOnline')}</button>
      </div>
    </footer>
  );
}

const SHEET_CHOICES: ReadonlyArray<Exclude<ResultChoice, 'NO_ANSWER'>> = ['CONFIRMED', 'CALL_LATER', 'THINKING', 'REJECTED', 'INVALID', 'DUPLICATE'];

/**
 * Qo'ng'iroq tugadi — natija varag'i o'zi ochiladi (13-kadr, TC3; ega qarori 2026-11-23). Suhbat bo'lgan bo'lsa —
 * natija tanlanadi («Davom etish»: buyurtma formasi yoki natija oynasi); mijoz javob bermagan bo'lsa (10-kadr) —
 * tizim natijasi tanlangan, operator tasdiqlaydi. Qo'lda «Javob bermadi» kiritilmaydi.
 */
export function CallResultSheet({ open, card, model, now, saving, error, initial, onClose, onPick, onConfirmDetected }: {
  open: boolean;
  /** Suhbat paytida «Buyurtma tasdiqlandi» tanlangan bo'lsa — varaqda ham tanlangan. */
  initial: 'CONFIRMED' | null;
  card: LeadCard;
  model: LeadCallModel;
  now: number;
  saving: boolean;
  /** Saqlash xatosi (17-kadr naqshi): varaq yopilmaydi, tanlov qoladi. */
  error: string | null;
  onClose: () => void;
  onPick: (choice: 'CONFIRMED' | DialogChoice) => void;
  onConfirmDetected: () => void;
}) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<'CONFIRMED' | DialogChoice | null>(initial);
  const detected = model.detected;
  const seconds = callSeconds(model.call, model.phase, now) ?? 0;
  const time = callClock(seconds);
  const lead = `${card.customerName} · ${leadNumber(card.id)} · ${time}`;
  const failed = card.attempts.filter((attempt) => isNoAnswer(attempt.outcome)).length + 1;
  const next = nextRetryAt(failed, now);
  const closes = detected ? closesAsNoContact(failed, Date.parse(card.createdAt), now) : false;
  const after = t(`opw.after.${Math.min(failed, 4)}` as TranslationKey);
  // Tizim natijasi: aniqlangan bo'lsa ro'yxat boshida tanlangan (10-kadr), aks holda oxirida yopiq (13-kadr).
  const system = (
    <SheetOption
      checked={Boolean(detected)}
      disabled
      title={detected ? t(`osp.system.${detected}` as TranslationKey) : t('opw.noAnswerTile')}
      sub={detected ? t('orw.sheet.detectedTag', { attempt: failed }) : t('osp.tileLocked')}
      onSelect={() => undefined}
    />
  );

  return (
    <Dialog
      open={open}
      title={t('orw.sheet.title')}
      description={detected ? `${lead} · ${t(`orw.sheet.detected.${detected}` as TranslationKey)}` : `${lead} · ${t('orw.footer.saved')}`}
      icon={<CircleCheck />}
      locked={saving}
      onClose={onClose}
      testId="call-result-sheet"
      footer={detected ? (
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('orw.sheet.backShort')}</DialogCancel>
          <DialogPrimary onClick={onConfirmDetected} saving={saving} savingLabel={t('opw.saving')} shortcut={false} icon={<Check />}>{t('orw.sheet.confirm')}</DialogPrimary>
        </>
      ) : (
        <>
          <DialogCancel onClick={onClose}>{t('orw.sheet.back')}</DialogCancel>
          <DialogPrimary onClick={() => choice && onPick(choice)} disabled={!choice} shortcut={false}>{t('orw.sheet.continue')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.sheet}>
        {error ? <p className={styles.sheetError} role="alert">{error}</p> : null}
        <span id="call-result-label" className={styles.sheetLabel}>{t('orw.sheet.label')}</span>
        <div className={styles.sheetList} role="radiogroup" aria-labelledby="call-result-label">
          {detected ? system : null}
          {SHEET_CHOICES.map((item) => (
            <SheetOption
              key={item}
              checked={!detected && choice === item}
              disabled={Boolean(detected) || saving}
              title={t(`opw.outcome.${item}` as TranslationKey)}
              sub={t(`orw.sheet.sub.${item}` as TranslationKey)}
              onSelect={() => setChoice(item)}
            />
          ))}
          {detected ? null : system}
        </div>
        {detected ? (
          <div className={styles.sheetBox}>
            <p className={styles.sheetNext} data-testid="sheet-next">
              {closes ? t('osp.systemClose') : t('orw.sheet.next', { time: clock(next), after, attempt: failed + 1 })}
            </p>
            <p className={styles.sheetNote}>{t('orw.sheet.rule')}</p>
          </div>
        ) : (
          <p className={styles.sheetNote}>{card.bookedUntil ? t('orw.sheet.note', { time: clock(card.bookedUntil) }) : t('orw.sheet.noteNoTime')}</p>
        )}
      </div>
    </Dialog>
  );
}

function SheetOption({ checked, disabled, title, sub, onSelect }: {
  checked: boolean;
  disabled: boolean;
  title: string;
  sub: string;
  onSelect: () => void;
}) {
  return (
    <button type="button" role="radio" aria-checked={checked} className={styles.sheetOption} disabled={disabled} onClick={onSelect}>
      <span className={styles.radio} aria-hidden />
      <span className={styles.sheetOptionText}>
        <span>{title}</span>
        <span>{sub}</span>
      </span>
    </button>
  );
}
