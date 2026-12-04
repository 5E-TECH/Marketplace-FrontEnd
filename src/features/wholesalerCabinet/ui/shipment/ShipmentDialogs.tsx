import { ChevronDown, CircleX, Truck } from 'lucide-react';
import { useId, useState } from 'react';
import { getApiErrorMessage } from '../../../../shared/api/apiError';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { statusKey } from '../../../../shared/ui/StatusBadge/statusConfig';
import { useCancelShipmentMutation, useMarkShipmentSentMutation } from '../../api/cabinetQueries';
import { httpStatus } from '../../lib/httpStatus';
import { useShipmentProduct } from '../../lib/shipmentView';
import type { CabinetShipment } from '../../model/cabinetTypes';
import cabinet from '../cabinet.module.css';
import styles from './shipment.module.css';

const day = (iso: string) => tashkentDay(`${iso}T12:00:00+05:00`);

/** Taklif §6 yo'llari real backendda hali yo'q — 404/405 da tushunarli matn. */
function failureText(t: ReturnType<typeof useTranslation>['t'], error: unknown) {
  const status = httpStatus(error);
  return status === 404 || status === 405 ? t('wc.ship.dialog.unsupported') : getApiErrorMessage(error);
}

interface DialogProps {
  shipment: CabinetShipment | null;
  onClose: () => void;
  onDone: (shipment: CabinetShipment) => void;
}

/** «Jo'natdim» — tasdiq (optovik-postavka-karta holatlar 1): ariza «Yo'lda» bo'ladi, tahrir va bekor yopiladi. */
export function ShipmentSentDialog({ shipment, onClose, onDone }: DialogProps) {
  const { t } = useTranslation();
  const product = useShipmentProduct();
  const sent = useMarkShipmentSentMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const close = () => {
    if (sent.isPending) return;
    setFailure(null);
    onClose();
  };
  const confirm = () => {
    if (!shipment) return;
    setFailure(null);
    sent.mutate(shipment.id, {
      onSuccess: (next) => onDone(next),
      onError: (error) => setFailure(failureText(t, error)),
    });
  };
  return (
    <Dialog
      open={shipment !== null}
      title={t('wc.ship.sent.title')}
      description={shipment ? t('wc.ship.sent.sub', { number: shipment.number }) : undefined}
      icon={<Truck size={20} />}
      width={440}
      locked={sent.isPending}
      onClose={close}
      testId="shipment-sent-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={sent.isPending}>{t('wc.ship.dialog.back')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<Truck size={18} aria-hidden />} saving={sent.isPending} savingLabel={t('wc.ship.dialog.saving')} onClick={confirm}>
            {t('wc.ship.sent.confirm')}
          </DialogPrimary>
        </>
      }
    >
      {shipment ? (
        <div className={styles.dialogStack}>
          <dl className={styles.factsBox}>
            <div><dt>{t('wc.ship.dialog.shipment')}</dt><dd>{`${shipment.number} · ${product(shipment)}`}</dd></div>
            <div><dt>{t('wc.ship.dialog.quantity')}</dt><dd>{t('wc.ship.units', { count: shipment.declared })}</dd></div>
            <div><dt>{t('wc.ship.dialog.expected')}</dt><dd>{day(shipment.expectedAt)}</dd></div>
          </dl>
          <p className={styles.dialogNote}>{t('wc.ship.sent.note')}</p>
          {failure ? <div className={cabinet.errorBlock} role="alert"><strong>{t('wc.ship.sent.failed')}</strong><p>{failure}</p></div> : null}
        </div>
      ) : null}
    </Dialog>
  );
}

const CANCEL_REASONS = ['mistake', 'notReady', 'quantity', 'other'] as const;
type CancelReason = (typeof CANCEL_REASONS)[number];

/** Arizani bekor qilish — xavfli tasdiq, sabab majburiy (holatlar 1); faqat «E'lon qilindi». */
export function ShipmentCancelDialog({ shipment, onClose, onDone }: DialogProps) {
  const { t } = useTranslation();
  const product = useShipmentProduct();
  const cancel = useCancelShipmentMutation();
  const ids = { reason: useId(), other: useId() };
  const [reason, setReason] = useState<CancelReason>('mistake');
  const [other, setOther] = useState('');
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const otherError = tried && reason === 'other' && !other.trim() ? t('wc.ship.cancel.otherError') : null;

  const reset = () => {
    setReason('mistake');
    setOther('');
    setTried(false);
    setFailure(null);
  };
  const close = () => {
    if (cancel.isPending) return;
    reset();
    onClose();
  };
  const confirm = () => {
    if (!shipment) return;
    setTried(true);
    setFailure(null);
    if (reason === 'other' && !other.trim()) return;
    const text = reason === 'other' ? other.trim() : t(`wc.ship.cancel.reason.${reason}`);
    cancel.mutate({ id: shipment.id, reason: text }, {
      onSuccess: (next) => {
        reset();
        onDone(next);
      },
      onError: (error) => setFailure(failureText(t, error)),
    });
  };
  return (
    <Dialog
      open={shipment !== null}
      title={shipment ? t('wc.ship.cancel.title', { number: shipment.number }) : ''}
      description={t('wc.ship.cancel.sub')}
      icon={<CircleX size={20} />}
      tone="danger"
      width={440}
      locked={cancel.isPending}
      onClose={close}
      testId="shipment-cancel-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={cancel.isPending}>{t('wc.ship.dialog.back')}</DialogCancel>
          <DialogPrimary shortcut={false} danger saving={cancel.isPending} savingLabel={t('wc.ship.dialog.saving')} onClick={confirm}>
            {t('wc.ship.cancel.confirm')}
          </DialogPrimary>
        </>
      }
    >
      {shipment ? (
        <div className={styles.dialogStack}>
          <dl className={styles.factsBox}>
            <div><dt>{t('wc.ship.dialog.shipment')}</dt><dd>{`${shipment.number} · ${t(statusKey('shipment', shipment.status))}`}</dd></div>
            <div><dt>{t('wc.ship.dialog.product')}</dt><dd>{`${product(shipment)} · ${t('wc.ship.units', { count: shipment.declared })}`}</dd></div>
            <div><dt>{t('wc.ship.dialog.expected')}</dt><dd>{day(shipment.expectedAt)}</dd></div>
          </dl>
          <div>
            <label className={styles.fieldLabel} htmlFor={ids.reason}>{t('wc.ship.cancel.reason')}<span aria-hidden>*</span></label>
            <div className={styles.select}>
              <select id={ids.reason} value={reason} aria-required onChange={(event) => setReason(event.target.value as CancelReason)}>
                {CANCEL_REASONS.map((key) => <option key={key} value={key}>{t(`wc.ship.cancel.reason.${key}`)}</option>)}
              </select>
              <ChevronDown aria-hidden />
            </div>
          </div>
          {reason === 'other' ? (
            <div>
              <label className={styles.fieldLabel} htmlFor={ids.other}>{t('wc.ship.cancel.otherLabel')}<span aria-hidden>*</span></label>
              <div className={styles.control} data-invalid={otherError ? true : undefined}>
                <input
                  id={ids.other}
                  value={other}
                  maxLength={300}
                  aria-required
                  aria-invalid={otherError ? true : undefined}
                  aria-describedby={otherError ? `${ids.other}-e` : undefined}
                  onChange={(event) => setOther(event.target.value)}
                />
              </div>
              {otherError ? <p className={styles.fieldError} id={`${ids.other}-e`}><CircleX aria-hidden />{otherError}</p> : null}
            </div>
          ) : null}
          <p className={styles.dialogNote}>{t('wc.ship.cancel.note')}</p>
          {failure ? <div className={cabinet.errorBlock} role="alert"><strong>{t('wc.ship.cancel.failed')}</strong><p>{failure}</p></div> : null}
        </div>
      ) : null}
    </Dialog>
  );
}
