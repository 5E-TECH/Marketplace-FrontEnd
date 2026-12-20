import { App } from 'antd';
import { Check, ChevronDown, Coffee, Power } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getApiErrorMessage, isSessionEnded } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import type { OperatorState } from '../api/operatorApi';
import { DEFAULT_MAX_BOOKINGS, useOperatorLeadsQuery, useOperatorStateMutation, useOperatorStateQuery } from '../api/operatorQueries';
import { useNow } from '../../../shared/lib/useNow';
import { DialogCancel, DialogPrimary, Dialog } from '../../../shared/ui/Dialog/Dialog';
import { useCallbackReminders } from './useCallbackReminders';
import { useOptionalSoftphone } from '../softphone/softphoneContext';
import { softphoneStatus } from '../softphone/softphoneStatus';
import { isRemoteOpen } from '../lib/remoteWork';
import { useRemoteMode } from '../model/useRemoteMode';
import styles from './OperatorStatusBar.module.css';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { leadNumber } from '../../../shared/lib/leadNumber';

const STATES: ReadonlyArray<{ value: OperatorState; label: 'operator.online' | 'operator.break' | 'operator.offline' }> = [
  { value: 'ONLINE', label: 'operator.online' },
  { value: 'BREAK', label: 'operator.break' },
  { value: 'OFFLINE', label: 'operator.offline' },
];

/**
 * Yuqori qator, `h1` dan keyin: «Holat: Onlayn | Tanaffus | Oflayn» (operator-karkas). Planshetda (`compact`,
 * karkas-E 5.4) — o'ngda «● Onlayn ⌄» tugmasi va «Holat» menyusi. Bron bor bo'lsa tanaffus va oflayn oldidan oyna:
 * bronlar navbatga qaytadi (3-bo'lim); bron yo'q bo'lsa — oynasiz, toast. `supervisor` — nazoratchi ish joyida (FE-32,
 * nazoratchi-ish-joyi.holatlar 3–4): «Oflayn» — kuzatish rejimi; onlayn va oflayn bo'lganda toast.
 */
export function OperatorStateSwitch({ compact = false, readOnly = false, supervisor = false }: { compact?: boolean; readOnly?: boolean; supervisor?: boolean }) {
  const { t } = useTranslation();
  // FE-50: telefon va planshetda ruxsatsiz (yoki ish joyi yopilgan) — holat o'zgarmaydi, faqat ko'rsatiladi.
  const gate = useRemoteMode().gate;
  const locked = readOnly || (gate !== 'desktop' && !isRemoteOpen(gate));
  const { message, notification } = App.useApp();
  const current = useOperatorStateQuery().data?.state ?? 'OFFLINE';
  const mine = useOperatorLeadsQuery().data ?? [];
  const bookings = mine.filter((lead) => lead.status === 'BOOKED');
  const callbacks = mine.filter((lead) => lead.status === 'CALLBACK' && lead.callbackAt).sort((a, b) => (a.callbackAt ?? '').localeCompare(b.callbackAt ?? ''));
  const mutation = useOperatorStateMutation();
  const [confirming, setConfirming] = useState<OperatorState | null>(null);
  const shown = mutation.isPending ? mutation.variables : current;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Menyu tashqarisiga bosilsa yoki Esc — yopiladi; ochilganda tanlangan band fokusda.
  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const apply = (state: OperatorState) => {
    const returned = bookings.map((lead) => `${leadNumber(lead.id)} · ${lead.customerName}`).join(', ');
    mutation.mutate(state, {
      onSuccess: () => {
        setConfirming(null);
        if (state === 'BREAK' && !bookings.length) {
          notification.info({ title: t('opw.breakStarted', { time: tashkentClock() }), description: t('opw.breakStartedText'), placement: 'bottomRight', duration: 6 });
        } else if (supervisor && state === 'ONLINE') {
          notification.success({ title: t('nzw.onlineToast', { time: tashkentClock() }), description: t('nzw.onlineToastText'), placement: 'bottomRight', duration: 6 });
        } else if (supervisor && state === 'OFFLINE') {
          notification.info({ title: t('nzw.offlineToast', { time: tashkentClock() }), description: returned ? t('nzw.offlineToastReturned', { leads: returned }) : t('nzw.offlineToastText'), placement: 'bottomRight', duration: 6 });
        }
      },
      onError: (error) => {
        if (!isSessionEnded(error)) void message.error(`${t('operator.stateFailed')}: ${getApiErrorMessage(error)}`);
      },
    });
  };

  const select = (state: OperatorState) => {
    if (state === current || mutation.isPending) return;
    if (state !== 'ONLINE' && bookings.length) {
      setConfirming(state);
      return;
    }
    apply(state);
  };

  const shownLabel = t(STATES.find((item) => item.value === shown)?.label ?? 'operator.offline');

  // Planshet sarlavhasida (29, 30-kadrlar) ruxsatsiz holat tugmasi yo'q; telefon holat qatori `readOnly` bilan chaqiradi.
  if (locked && compact && !readOnly) return null;
  if (locked) {
    return (
      <div className={styles.state}>
        <span className={styles.stateButton} data-state={current} data-readonly="" data-testid="operator-state-readonly">
          <span className={styles.dot} aria-hidden />
          {t(STATES.find((item) => item.value === current)?.label ?? 'operator.offline')}
        </span>
      </div>
    );
  }

  return (
    <div className={styles.state}>
      {compact ? (
        <div className={styles.stateMenuWrap} ref={menuRef}>
          <button
            type="button"
            className={styles.stateButton}
            data-state={shown}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={t('operator.stateChange', { state: shownLabel })}
            onClick={() => setMenuOpen((value) => !value)}
          >
            <span className={styles.dot} aria-hidden />
            {shownLabel}
            <ChevronDown aria-hidden />
          </button>
          {menuOpen ? (
            <ul role="menu" aria-label={t('operator.stateLabel')} className={styles.stateMenu}>
              {STATES.map(({ value, label }) => (
                <li key={value} role="none">
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={shown === value}
                    className={styles.stateItem}
                    data-state={value}
                    onClick={() => {
                      setMenuOpen(false);
                      select(value);
                    }}
                  >
                    <span className={styles.dot} aria-hidden />
                    {t(label)}
                    {shown === value ? <Check aria-hidden /> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <>
          <span id="operator-state-label" className={styles.stateLabel}>{t('operator.stateLabel')}</span>
          <div role="radiogroup" aria-labelledby="operator-state-label" className={styles.segments}>
            {STATES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={shown === value}
                className={styles.segment}
                data-state={value}
                onClick={() => select(value)}
              >
                <span className={styles.dot} aria-hidden />
                {t(label)}
              </button>
            ))}
          </div>
        </>
      )}
      <Dialog
        open={confirming !== null}
        title={confirming === 'OFFLINE' ? t('opw.offlineConfirmTitle') : t('opw.breakConfirmTitle')}
        description={confirming === 'OFFLINE' ? t(supervisor ? 'nzw.offlineConfirmText' : 'opw.offlineConfirmText') : t('opw.breakConfirmText')}
        icon={confirming === 'OFFLINE' ? <Power /> : <Coffee />}
        tone="warning"
        locked={mutation.isPending}
        onClose={() => setConfirming(null)}
        footer={(
          <>
            <DialogCancel onClick={() => setConfirming(null)} disabled={mutation.isPending}>{t('opw.cancel')}</DialogCancel>
            <DialogPrimary onClick={() => confirming && apply(confirming)} saving={mutation.isPending} savingLabel={t('opw.saving')} icon={confirming === 'OFFLINE' ? <Power /> : <Coffee />} shortcut={false}>
              {confirming === 'OFFLINE' ? t('opw.offlineGo') : t('opw.breakGo')}
            </DialogPrimary>
          </>
        )}
      >
        <div className={styles.confirmBlock}>
          <strong>{t('opw.breakReturns', { count: bookings.length })}</strong>
          <ul className={styles.confirmList}>
            {bookings.map((lead) => (
              <li key={lead.id}>
                <span><b>{lead.customerName} · {leadNumber(lead.id)}</b><small>{lead.productName}</small></span>
                <StatusBadge family="lead" code={lead.status} titlePrefix={t('opw.statusTitle')} />
              </li>
            ))}
          </ul>
          <p className={styles.confirmNote}>{t(supervisor ? (bookings.length === 1 ? 'nzw.returnsTextOne' : 'nzw.returnsText') : 'opw.breakReturnsText')}</p>
        </div>
        {callbacks.length ? (
          <div className={styles.confirmBlock}>
            <strong>{t('opw.breakCallbacksStay')}</strong>
            <ul className={styles.confirmCallbacks}>
              {callbacks.map((lead) => (
                <li key={lead.id}><span><b>{tashkentClock(Date.parse(lead.callbackAt ?? ''))}</b> · {lead.customerName}</span><span>{lead.productName}</span></li>
              ))}
            </ul>
            <p className={styles.confirmNote}>{t('opw.breakCallbacksRule')}</p>
          </div>
        ) : null}
        {supervisor && confirming === 'OFFLINE' ? <p className={styles.confirmNote}>{t('nzw.offlineNote')}</p> : null}
      </Dialog>
    </div>
  );
}

/** Yuqori qator o'ng tomoni: «Bronlarim: 1/5» va «14:37 Toshkent». Eslatmalar ham shu yerda — har sahifada. */
/** `row` — planshetdagi alohida qator (14/20, oraliq 20, o'raladi). */
export function OperatorBookingsClock({ row = false }: { row?: boolean }) {
  const { t } = useTranslation();
  const leads = useOperatorLeadsQuery();
  const state = useOperatorStateQuery().data;
  const booked = leads.data?.filter((lead) => lead.status === 'BOOKED').length ?? state?.activeBookings ?? 0;
  const max = state?.maxBookings ?? DEFAULT_MAX_BOOKINGS;
  const now = useNow();
  useCallbackReminders(leads.data, now);

  const softphone = softphoneStatus(useOptionalSoftphone());
  // FE-50 (operator-masofaviy.planshet): ruxsat bilan planshetda qo'ng'iroq provayder orqali telefonga keladi.
  const gate = useRemoteMode().gate;
  const remote = isRemoteOpen(gate);
  // Planshetda ruxsatsiz yoki ish joyi yopilgan (operator-masofaviy 29, 30): pastki qator ko'rsatilmaydi.
  if (row && gate !== 'desktop' && !remote) return null;

  return (
    <div className={styles.meta} data-row={row || undefined}>
      {remote ? (
        <span className={styles.softphone} data-testid="remote-call-status" data-status="connected">
          <span className={styles.softphoneDot} aria-hidden />
          {t('orw.callVia')} <strong>{t('orw.callViaPhone')}</strong>
        </span>
      ) : softphone ? (
        <span className={styles.softphone} data-testid="softphone-status" data-status={softphone}>
          <span className={styles.softphoneDot} aria-hidden />
          {t('osp.top.label')} <strong>{t(`osp.top.${softphone}`)}</strong>
        </span>
      ) : null}
      <span>{t('operator.bookings')} <strong data-testid="operator-bookings">{booked}/{max}</strong></span>
      <time dateTime={new Date(now).toISOString()}><strong>{tashkentClock(now)}</strong> {t('operator.clock')}</time>
    </div>
  );
}
