import { Send } from 'lucide-react';
import shipment from '../../../features/wholesalerCabinet/ui/shipment/shipment.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../WholesalerShipmentFormPage.module.css';

export interface ConfirmSummary {
  /** «3 mahsulot · 330 dona». */
  total: string;
  lines: readonly { key: number; name: string; quantity: string }[];
  /** «21.01.2027, payshanba». */
  day: string;
}

/**
 * «Arizani yuborasizmi?» (holatlar 4; telefonda varaq 7): mahsulotlar va jami, kelish sanasi. Telefonda faqat
 * jami — qatorlar formada ko'rinib turibdi.
 */
export function ConfirmDialog({ open, company, summary, phone, onClose, onConfirm }: {
  open: boolean;
  company: string | null;
  summary: ConfirmSummary | null;
  phone: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      title={t('wc.shipNew.confirm.title')}
      description={company ? t('wc.shipNew.confirm.sub', { name: company }) : t('wc.shipNew.confirm.subShort')}
      icon={<Send size={20} />}
      width={440}
      onClose={onClose}
      testId="ship-new-confirm"
      footer={
        <>
          <DialogCancel onClick={onClose}>{t('wc.shipNew.confirm.back')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<Send size={18} aria-hidden />} onClick={onConfirm}>{t('wc.shipNew.confirm.send')}</DialogPrimary>
        </>
      }
    >
      {summary ? (
        <div className={shipment.dialogStack}>
          <dl className={shipment.factsBox}>
            <div><dt>{t('wc.shipNew.confirm.products')}</dt><dd>{summary.total}</dd></div>
            {phone ? null : summary.lines.map((line) => <div key={line.key}><dt className={styles.factName}>{line.name}</dt><dd>{line.quantity}</dd></div>)}
            <div><dt>{t('wc.shipNew.confirm.date')}</dt><dd>{summary.day}</dd></div>
          </dl>
          <p className={shipment.dialogNote}>{t('wc.shipNew.confirm.note')}</p>
        </div>
      ) : null}
    </Dialog>
  );
}
