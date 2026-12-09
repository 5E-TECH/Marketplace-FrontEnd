import { App } from 'antd';
import { isAxiosError } from 'axios';
import { CircleX, HandCoins, Info, Plus, Send, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useBonusRevokeMutation } from '../../../features/operatorProfile/api/operatorProfileQueries';
import { fullDay } from '../../../features/operatorProfile/lib/profileView';
import type { OpenIncident } from '../../../features/operatorProfile/model/operatorProfileTypes';
import ui from '../../../features/staff/ui/staffUi.module.css';
import { getApiErrorCode, getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import page from '../SupervisorOperatorProfilePage.module.css';
import styles from './ProfileDialogs.module.css';

const REASON_MAX = 1000;
const ORDER = /^(?:L-)?\d+$/i;

export interface BonusRequestDialogProps {
  operatorId: string;
  name: string;
  code: string;
  incident: OpenIncident;
  onClose: () => void;
}

/**
 * «Bonusni qaytarishni so‘rash» [savol] (holatlar 2): bonusni faqat admin qaytaradi (REVOKE_BONUS, BE-35) — nazoratchi
 * ochiq soxta tasdiq hodisasiga buyurtmalar va sabab bilan so'rov qo'shadi. Taklif
 * `POST /supervisor/operators/{id}/bonus-revoke-requests`; 404/405 — serverda hali yo'q; 409 — hodisa yopilgan.
 */
export function BonusRequestDialog({ operatorId, name, code, incident, onClose }: BonusRequestDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useBonusRevokeMutation();
  const [orders, setOrders] = useState<string[]>(() => incident.orderIds.map((id) => leadNumber(id)));
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftInvalid, setDraftInvalid] = useState(false);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const baseId = useId();
  const reasonId = `${baseId}-reason`;
  const orderId = `${baseId}-order`;
  const orderInput = useRef<HTMLInputElement>(null);
  const opened = Date.parse(incident.openedAt);
  const date = fullDay(tashkentDate(opened));
  const time = tashkentClock(opened);
  const invalidReason = touched && !reason.trim();
  const placement = phone ? 'top' : 'bottomRight';

  // «Buyurtma qo'shish» bosilgach — maydonga fokus.
  useEffect(() => {
    if (adding) orderInput.current?.focus();
  }, [adding]);

  const addOrder = () => {
    const value = draft.trim().toUpperCase();
    if (!ORDER.test(value)) {
      setDraftInvalid(true);
      return;
    }
    const id = leadNumber(value.replace(/^L-/, ''));
    setOrders((current) => (current.includes(id) ? current : [...current, id]));
    setDraft('');
    setDraftInvalid(false);
    setAdding(false);
  };
  const onDraftKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addOrder();
    }
  };

  const submit = () => {
    setTouched(true);
    if (!reason.trim() || mutation.isPending) return;
    mutation.mutate({ operatorId, incidentId: incident.id, orderIds: orders, reason: reason.trim() }, {
      onSuccess: () => {
        notification.success({ title: t('opr.br.done'), description: t('opr.br.doneText'), placement, duration: 5 });
        onClose();
      },
      onError: (error) => {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        let description = getApiErrorMessage(error);
        if (status === 404 || status === 405) description = t('opr.br.notReady');
        else if (getApiErrorCode(error) === 'FRAUD_INCIDENT_CLOSED') description = t('opr.br.closed');
        notification.error({ title: t('opr.br.failed'), description, placement });
      },
    });
  };

  return (
    <Dialog
      open
      title={t('opr.br.title')}
      description={phone ? undefined : t('opr.br.desc', { name })}
      icon={<HandCoins />}
      tone="warning"
      width={520}
      locked={mutation.isPending}
      onClose={onClose}
      testId="bonus-request-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={mutation.isPending}>{t('opr.br.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={mutation.isPending} savingLabel={t('opr.br.saving')} icon={phone ? undefined : <Send aria-hidden />} shortcut={false}>
            {t('opr.br.submit')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.body}>
        <dl className={phone ? `${page.pairs} ${styles.stacked}` : page.pairs}>
          <div><dt>{t('opr.br.operator')}</dt><dd>{phone ? name : `${name} · ${code}`}</dd></div>
          <div><dt>{t('opr.br.incident')}</dt><dd>{t('opr.br.incidentValue', { date: phone ? date.slice(0, 5) : date, time })}</dd></div>
          {phone ? null : <div><dt>{t('opr.br.account')}</dt><dd><span className={page.muted}>{t('opr.tz.sum')}</span></dd></div>}
        </dl>

        {phone ? null : (
          <div>
            <p className={styles.ordersLabel} id={`${baseId}-orders`}>{t('opr.br.orders')}</p>
            <div className={styles.chips} role="list" aria-labelledby={`${baseId}-orders`}>
              {orders.map((id) => (
                <span key={id} className={styles.chip} role="listitem" data-testid="bonus-order">
                  {id}
                  <button type="button" aria-label={t('opr.br.orderRemove', { id })} title={t('opr.br.orderRemove', { id })} onClick={() => setOrders((current) => current.filter((item) => item !== id))}>
                    <X aria-hidden />
                  </button>
                </span>
              ))}
              {adding ? null : (
                <button type="button" className={page.textButton} data-plain onClick={() => setAdding(true)}><Plus aria-hidden />{t('opr.br.addOrder')}</button>
              )}
            </div>
            {adding ? (
              <>
                <div className={styles.addRow}>
                  <label htmlFor={orderId} className={ui.visuallyHidden}>{t('opr.br.orderLabel')}</label>
                  <input
                    ref={orderInput}
                    id={orderId}
                    value={draft}
                    placeholder="L-1234"
                    inputMode="text"
                    aria-invalid={draftInvalid || undefined}
                    aria-describedby={draftInvalid ? `${orderId}-error` : undefined}
                    onChange={(event) => { setDraft(event.target.value); setDraftInvalid(false); }}
                    onKeyDown={onDraftKey}
                  />
                  <button type="button" onClick={addOrder}>{t('opr.br.orderAdd')}</button>
                </div>
                {draftInvalid ? <p id={`${orderId}-error`} className={`${ui.error} ${styles.fieldError}`}><CircleX aria-hidden />{t('opr.br.orderInvalid')}</p> : null}
              </>
            ) : null}
          </div>
        )}

        <div>
          <div className={ui.labelRow}><label htmlFor={reasonId}>{t('opr.br.reason')} <span className={ui.required} aria-hidden>*</span></label></div>
          <textarea
            id={reasonId}
            className={ui.textarea}
            value={reason}
            maxLength={REASON_MAX}
            required
            placeholder={phone ? undefined : t('opr.br.placeholder')}
            aria-invalid={invalidReason || undefined}
            aria-describedby={invalidReason ? `${reasonId}-error` : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
          {invalidReason ? <p id={`${reasonId}-error`} className={`${ui.error} ${styles.fieldError}`}><CircleX aria-hidden />{t('opr.br.required')}</p> : null}
        </div>

        <p className={page.note}><Info aria-hidden /><span>{t(phone ? 'opr.br.noteShort' : 'opr.br.note')}</span></p>
      </div>
    </Dialog>
  );
}
