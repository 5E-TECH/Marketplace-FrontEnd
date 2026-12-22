import { App } from 'antd';
import { CircleX, Info, Undo2 } from 'lucide-react';
import { useId, useState } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useLotReturnRequestMutation } from '../api/stockQueries';
import type { StockLot } from '../model/cabinetTypes';
import type { LotReturnRequestResult } from '../model/stockTypes';
import cabinet from './cabinet.module.css';
import styles from './lotReturn.module.css';

/**
 * Oynaga kerak partiya maydonlari: kabinet partiyasi (`StockLot`) yoki «Sekin sotilayotgan» qatori — u yerda
 * qo'shimcha «Sotuvsiz N kun» qatori chiqadi.
 */
export type ReturnRequestLot = Pick<StockLot, 'id' | 'number' | 'productName' | 'onHand' | 'expiryDate'> & {
  daysWithoutSale?: number;
  lastSaleAt?: string | null;
};

interface LotReturnRequestDialogProps {
  /** Ochiq — partiya berilganda; `null` — yopiq. */
  lot: ReturnRequestLot | null;
  onClose: () => void;
  onSent?: (result: LotReturnRequestResult) => void;
}

/**
 * «Qaytarib olish so‘rovi» (optovik-qoldiq 1.3 / 1.4, OMB-3; OMB-8 sotilmayotgan partiya): muddati sabab sotuvdan
 * chiqarilgan, muddati yaqin yoki 90 kundan beri sotilmagan partiyani optovik qaytarib olishni so'raydi — miqdor (standart: partiyadagi hammasi) va ixtiyoriy izoh. Taklif §9
 * `POST /wholesaler/stock/lots/{id}/return-request`; admin olib ketish kunini va aktni kelishadi.
 */
export function LotReturnRequestDialog({ lot, onClose, onSent }: LotReturnRequestDialogProps) {
  return lot ? <RequestDialog key={lot.id} lot={lot} onClose={onClose} onSent={onSent} /> : null;
}

function RequestDialog({ lot, onClose, onSent }: { lot: ReturnRequestLot; onClose: () => void; onSent?: (result: LotReturnRequestResult) => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useLotReturnRequestMutation();
  const ids = { qty: useId(), comment: useId() };
  const [quantity, setQuantity] = useState(String(lot.onHand));
  const [comment, setComment] = useState('');
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const count = /^\d+$/.test(quantity.trim()) ? Number(quantity.trim()) : NaN;
  const valid = Number.isSafeInteger(count) && count >= 1 && count <= lot.onHand;
  const qtyError = tried && !valid ? t('wc.stock.request.quantityError', { max: lot.onHand }) : null;

  const close = () => {
    if (mutation.isPending) return;
    onClose();
  };

  const send = () => {
    setTried(true);
    setFailure(null);
    if (!valid) return;
    mutation.mutate({ lotId: lot.id, quantity: count, comment }, {
      onSuccess: (result) => {
        notification.success({
          title: t('wc.stock.request.sent'),
          description: t('wc.stock.request.sentText', { number: lot.number, count }),
          placement: phone ? 'top' : 'bottomRight',
          duration: 5,
        });
        onSent?.(result);
        onClose();
      },
      onError: (error) => setFailure(getApiErrorMessage(error)),
    });
  };

  return (
    <Dialog
      open
      title={t('wc.stock.request.title')}
      description={t('wc.stock.request.sub', { number: lot.number })}
      icon={<Undo2 size={20} />}
      width={480}
      locked={mutation.isPending}
      onClose={close}
      testId="lot-return-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={mutation.isPending}>{t('wc.stock.request.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={mutation.isPending} savingLabel={t('wc.stock.request.sending')} onClick={send}>
            {t('wc.stock.request.send')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.stack}>
        <dl className={styles.facts}>
          <div><dt>{t('wc.stock.request.product')}</dt><dd>{lot.productName}</dd></div>
          <div>
            <dt>{t('wc.stock.request.lot')}</dt>
            <dd>
              {t('wc.stock.request.lotValue', { number: lot.number, count: lot.onHand })}
              {lot.expiryDate ? <span>{t('wc.stock.request.expiry', { date: tashkentDay(`${lot.expiryDate}T12:00:00+05:00`) })}</span> : null}
            </dd>
          </div>
          {lot.daysWithoutSale === undefined ? null : (
            <div>
              <dt>{t('ws.dialog.days')}</dt>
              <dd data-testid="lot-return-days">
                {lot.lastSaleAt
                  ? t('ws.dialog.daysValue', { count: lot.daysWithoutSale, date: tashkentDay(lot.lastSaleAt) })
                  : t('ws.dialog.daysNever', { count: lot.daysWithoutSale })}
              </dd>
            </div>
          )}
        </dl>
        <div>
          <label className={styles.label} htmlFor={ids.qty}>{t('wc.stock.request.quantity')}<span aria-hidden>*</span></label>
          <div className={styles.control} data-invalid={qtyError ? true : undefined}>
            <input
              id={ids.qty}
              inputMode="numeric"
              autoComplete="off"
              value={quantity}
              aria-required
              aria-invalid={qtyError ? true : undefined}
              aria-describedby={qtyError ? `${ids.qty}-e` : undefined}
              onChange={(event) => setQuantity(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
            />
            <span aria-hidden>{t('wc.stock.unit')}</span>
          </div>
          {qtyError ? <p className={styles.error} id={`${ids.qty}-e`}><CircleX aria-hidden />{qtyError}</p> : null}
        </div>
        <div>
          <label className={styles.label} htmlFor={ids.comment}>{t('wc.stock.request.comment')}<em>({t('wc.stock.request.optional')})</em></label>
          <textarea
            id={ids.comment}
            className={styles.textarea}
            rows={3}
            maxLength={500}
            value={comment}
            placeholder={t('wc.stock.request.commentPlaceholder')}
            onChange={(event) => setComment(event.target.value)}
          />
        </div>
        <p className={styles.info}><Info aria-hidden /><span>{t('wc.stock.request.note')}</span></p>
        {failure ? (
          <div className={cabinet.errorBlock} role="alert">
            <strong>{t('wc.stock.request.failed')}</strong>
            <p>{failure}</p>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
