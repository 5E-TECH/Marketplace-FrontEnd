import { App } from 'antd';
import { isAxiosError } from 'axios';
import { Power } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useSupervisorTeamQuery } from '../../../features/staff/api/staffQueries';
import { userCode } from '../../../features/staff/model/staffRules';
import ui from '../../../features/staff/ui/staffUi.module.css';
import { useQueueLeadsQuery, useSetOperatorStateMutation } from '../../../features/supervisor/api/supervisorQueries';
import { splitQueue } from '../../../features/supervisor/lib/queueView';
import type { WorkState } from '../../../features/supervisor/model/supervisorTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { useNow } from '../../../shared/lib/useNow';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { markOwnStateChange } from '../model/liveStates';
import type { NowRow } from '../model/nowRows';
import { stateLine } from '../model/operatorText';
import styles from './StateDialog.module.css';

type Target = Exclude<WorkState, 'ONLINE'>;

const STATES: readonly WorkState[] = ['ONLINE', 'BREAK', 'OFFLINE'];
const IN_CALL = new Set(['CONNECTING', 'RINGING', 'IN_CALL', 'WRAP_UP']);
const REASON_MAX = 500;

/** Server javobidagi xato kodi (`OPERATOR_IN_CALL` umumiy kodlar ro'yxatida yo'q). */
function errorCodeOf(error: unknown): string | null {
  if (!isAxiosError(error)) return null;
  const data: unknown = error.response?.data;
  return typeof data === 'object' && data !== null && 'errorCode' in data && typeof data.errorCode === 'string' ? data.errorCode : null;
}

/**
 * «… holatini o‘zgartirish» [savol 62] (nazoratchi-operatorlar.holatlar 11, 23): nazoratchi operatorni tanaffus yoki
 * oflayn qiladi, sabab majburiy (audit `operator.state.update`); onlayn qilish — faqat operatorning o'zi. Taklif
 * `POST /supervisor/operators/{id}/state`; suhbatdagi operatorga — 409 `OPERATOR_IN_CALL`.
 */
export function StateDialog({ row, onClose }: { row: NowRow; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useNow();
  const team = useSupervisorTeamQuery();
  const leads = useQueueLeadsQuery();
  const mutation = useSetOperatorStateMutation();
  const current = row.operator.state;
  const [target, setTarget] = useState<Target | null>(current === 'BREAK' ? 'OFFLINE' : null);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const baseId = useId();
  const reasonId = `${baseId}-reason`;
  const member = team.data?.members.find((item) => item.user.id === row.id) ?? null;
  const code = member?.user.code ?? userCode(row.id);
  const items = leads.data?.items;
  const today = tashkentDate(now);
  const scheduled = useMemo(() => (items ? splitQueue(items, today).scheduled.filter((lead) => lead.operatorId === row.id) : null), [items, today, row.id]);
  const scheduledCount = scheduled?.length ?? row.operator.scheduledCalls;
  const first = scheduled?.[0];
  const firstText = first ? [first.callbackAt ? tashkentClock(Date.parse(first.callbackAt)) : null, leadNumber(first.id), first.customerName].filter(Boolean).join(' ') : null;
  const inCall = IN_CALL.has(row.operator.activity?.kind ?? '');
  const reasonMissing = !reason.trim();
  const invalidReason = touched && reasonMissing;
  const invalidTarget = touched && !target;

  const submit = () => {
    setTouched(true);
    if (!target || reasonMissing || mutation.isPending) return;
    mutation.mutate({ operatorId: row.id, state: target, reason: reason.trim() }, {
      onSuccess: () => {
        markOwnStateChange(row.id);
        notification.success({ title: t(`so.sd.toast.${target}`, { name: row.name }), description: t('so.sd.toastText'), placement: phone ? 'top' : 'bottomRight', duration: 5 });
        onClose();
      },
      onError: (error) => {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        const description = errorCodeOf(error) === 'OPERATOR_IN_CALL' ? t('so.sd.inCall') : status === 404 || status === 405 ? t('so.sd.notReady') : getApiErrorMessage(error);
        notification.error({ title: t('so.sd.failed'), description, placement: phone ? 'top' : 'bottomRight' });
      },
    });
  };

  return (
    <Dialog
      open
      title={t('so.sd.title', { name: row.name })}
      icon={<Power />}
      tone="neutral"
      width={480}
      locked={mutation.isPending}
      onClose={onClose}
      testId="operator-state-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('so.sd.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={mutation.isPending} savingLabel={t('so.sd.saving')} shortcut={false}>
            {target ? t(`so.sd.confirm.${target}`) : t('so.sd.confirm.OFFLINE')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.box}>
        <dl className={styles.facts}>
          <div><dt>{t('so.sd.operator')}</dt><dd>{`${row.name} · ${code}`}</dd></div>
          <div><dt>{t('so.sd.now')}</dt><dd>{stateLine(t, row.operator, now)}</dd></div>
          <div><dt>{t('so.sd.bookings')}</dt><dd>{`${row.operator.activeBookings}/${row.operator.maxBookings}`}</dd></div>
          <div>
            <dt>{t('so.sd.scheduled')}</dt>
            <dd>{scheduledCount ? (firstText ? t('so.sd.scheduledValue', { count: scheduledCount, first: firstText }) : t('so.d.count', { count: scheduledCount })) : t('so.scheduledNone')}</dd>
          </div>
        </dl>
      </div>

      {inCall ? <p className={styles.note} role="status">{t('so.sd.inCallNote')}</p> : null}

      <fieldset className={styles.fieldset} aria-describedby={invalidTarget ? `${baseId}-pick` : undefined}>
        <legend>{t('so.sd.legend')} <span className={ui.required} aria-hidden>*</span></legend>
        <div className={styles.options}>
          {STATES.map((state) => {
            const disabled = state === 'ONLINE' || state === current;
            const selected = target === state;
            const id = `${baseId}-${state}`;
            const tag = state === current ? t('so.sd.tag.current') : state === 'ONLINE' ? t('so.sd.tag.operator') : null;
            return (
              <label key={state} htmlFor={id} className={styles.option} data-selected={selected || undefined} data-disabled={disabled || undefined} data-dim={state === 'ONLINE' || undefined}>
                <span className={styles.radio}>
                  <input type="radio" id={id} name={`${baseId}-state`} checked={selected} disabled={disabled} onChange={() => setTarget(state as Target)} />
                  <span aria-hidden />
                </span>
                <span className={styles.optionText}>
                  <span className={styles.stateLabel}><span className={styles.dot} data-state={state} aria-hidden />{t(`staff.ops.state.${state}`)}</span>
                  <span className={styles.optionSub}>{state === current ? t('so.sd.current') : t(`so.sd.opt.${state}`)}</span>
                </span>
                {tag ? <span className={styles.tag}>{tag}</span> : null}
              </label>
            );
          })}
        </div>
        {invalidTarget ? <p id={`${baseId}-pick`} className={ui.error}>{t('so.sd.pick')}</p> : null}
      </fieldset>

      {target ? (
        <div className={styles.box}>
          <p className={styles.boxTitle}>{t('so.sd.after')}</p>
          <dl className={styles.facts} data-wide>
            {first ? (
              <div><dt>{t('so.sd.afterScheduled')}</dt><dd>{t('so.sd.afterScheduledValue', { lead: [first.callbackAt ? tashkentClock(Date.parse(first.callbackAt)) : null, leadNumber(first.id)].filter(Boolean).join(' ') })}</dd></div>
            ) : null}
            {row.operator.activeBookings ? (
              <div><dt>{t('so.sd.afterBookings')}</dt><dd>{t('so.sd.afterBookingsValue', { count: row.operator.activeBookings })}</dd></div>
            ) : null}
            <div><dt>{t('so.sd.afterOperator')}</dt><dd>{t('so.sd.afterOperatorValue')}</dd></div>
          </dl>
        </div>
      ) : null}

      <div>
        <div className={ui.labelRow}><label htmlFor={reasonId}>{t('so.sd.reason')} <span className={ui.required} aria-hidden>*</span></label></div>
        <textarea
          id={reasonId}
          className={ui.textarea}
          value={reason}
          maxLength={REASON_MAX}
          required
          aria-invalid={invalidReason || undefined}
          aria-describedby={`${reasonId}-hint`}
          onChange={(event) => setReason(event.target.value)}
        />
        <p id={`${reasonId}-hint`} className={invalidReason ? ui.error : ui.hint}>{invalidReason ? t('so.sd.reasonRequired') : t('so.sd.reasonHint')}</p>
      </div>
    </Dialog>
  );
}
