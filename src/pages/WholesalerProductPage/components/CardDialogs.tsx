import { ChevronRight, CircleX, Info, PackagePlus } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDeclareShipmentMutation } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import type { CabinetShipment } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../WholesalerProductPage.module.css';

interface ShipDialogProps {
  open: boolean;
  product: { id: string; name: string; barcode: string | null };
  category: string;
  expiryTracked: boolean;
  phone: boolean;
  onClose: () => void;
  onSent: (shipment: CabinetShipment) => void;
}

/**
 * Postavka arizasi — shu mahsulot uchun (holatlar 2.1, telefonda varaq 3.2): miqdor va kelish sanasi; bir nechta
 * mahsulot — to'liq forma (`/wholesaler/shipments/new?product=`). `POST /wholesaler/shipments` (OPT-4).
 */
export function ShipDialog({ open, product, category, expiryTracked, phone, onClose, onSent }: ShipDialogProps) {
  const { t } = useTranslation();
  const declare = useDeclareShipmentMutation();
  const ids = { qty: useId(), date: useId() };
  const today = tashkentDate();
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState('');
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const count = /^\d+$/.test(quantity.trim()) ? Number(quantity.trim()) : NaN;
  const qtyError = tried && !(Number.isSafeInteger(count) && count >= 1) ? t('wc.card.shipDialog.qtyError') : null;
  const dateError = tried && !(/^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today) ? t('wc.card.shipDialog.dateError') : null;

  const close = () => {
    if (declare.isPending) return;
    setQuantity('');
    setDate('');
    setTried(false);
    setFailure(null);
    onClose();
  };

  const send = () => {
    setTried(true);
    setFailure(null);
    if (!(Number.isSafeInteger(count) && count >= 1) || !(/^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today)) return;
    declare.mutate({ expectedAt: date, items: [{ productId: product.id, quantity: count }] }, {
      onSuccess: (shipment) => {
        setQuantity('');
        setDate('');
        setTried(false);
        onSent(shipment);
      },
      onError: (error) => setFailure(getApiErrorMessage(error)),
    });
  };

  return (
    <Dialog
      open={open}
      title={t('wc.card.ship')}
      description={t('wc.card.shipDialog.sub')}
      icon={<PackagePlus size={20} />}
      width={480}
      locked={declare.isPending}
      onClose={close}
      testId="ship-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={declare.isPending}>{t('wc.products.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={declare.isPending} savingLabel={t('wc.card.shipDialog.sending')} onClick={send}>
            {t(phone ? 'wc.card.shipDialog.sendShort' : 'wc.card.shipDialog.send')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogStack} style={{ gap: 12 }}>
        <div>
          <p className={styles.fieldLabel}>{t('wc.card.product')}</p>
          <div className={styles.readonly}>{product.barcode ? `${product.name} · ${product.barcode}` : product.name}</div>
        </div>
        <div className={styles.dialogGrid}>
          <div>
            <label className={styles.fieldLabel} htmlFor={ids.qty}>{t('wc.card.shipDialog.qty')}<span aria-hidden>*</span></label>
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
              <span aria-hidden>{t('wc.card.shipDialog.unit')}</span>
            </div>
            {qtyError ? <p className={styles.fieldError} id={`${ids.qty}-e`}><CircleX aria-hidden />{qtyError}</p> : null}
          </div>
          <div>
            <label className={styles.fieldLabel} htmlFor={ids.date}>{t('wc.card.shipDialog.date')}<span aria-hidden>*</span></label>
            <div className={styles.control} data-invalid={dateError ? true : undefined}>
              <input
                id={ids.date}
                type="date"
                min={today}
                value={date}
                aria-required
                aria-invalid={dateError ? true : undefined}
                aria-describedby={dateError ? `${ids.date}-e` : undefined}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
            {dateError ? <p className={styles.fieldError} id={`${ids.date}-e`}><CircleX aria-hidden />{dateError}</p> : null}
          </div>
        </div>
        <div className={styles.noteBox}>
          <p>
            <strong>{t('wc.card.shipDialog.expiry')}</strong>{' '}
            {t(expiryTracked ? 'wc.card.shipDialog.expiryOn' : 'wc.card.shipDialog.expiryOff', { category })}{' '}
            {t('wc.card.shipDialog.where')} <span className={cabinet.tbd}>{t('wc.card.shipDialog.whereTbd')}</span>.
          </p>
        </div>
        <p className={styles.info}><Info aria-hidden /><span>{t('wc.card.shipDialog.note')}</span></p>
        <Link className={cabinet.link} to={`/wholesaler/shipments/new?product=${encodeURIComponent(product.id)}`}>{t('wc.card.shipDialog.full')}<ChevronRight aria-hidden size={16} /></Link>
        {failure ? (
          <div className={cabinet.errorBlock} role="alert">
            <strong>{t('wc.card.shipDialog.failed')}</strong>
            <p>{failure}</p>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** «Narx o'zgartirish» — 2-bosqich (OPT-6, holatlar 2.2): hozircha faqat tushuntirish. */
export function Stage2Dialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      title={t('wc.card.stage2.title')}
      description="OPT-6"
      icon={<Info size={20} />}
      width={440}
      onClose={onClose}
      testId="stage2-dialog"
      footer={<DialogPrimary shortcut={false} onClick={onClose}>{t('wc.card.stage2.ok')}</DialogPrimary>}
    >
      <p className={styles.empty} style={{ color: 'var(--color-text)' }}>{t('wc.card.stage2.text')}</p>
    </Dialog>
  );
}
