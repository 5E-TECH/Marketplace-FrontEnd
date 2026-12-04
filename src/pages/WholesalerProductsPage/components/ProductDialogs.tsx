import { CircleX, Pencil, Trash2 } from 'lucide-react';
import { sentence } from '../../../features/wholesalerCabinet/lib/sentence';
import type { CabinetProduct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerProductsPage.module.css';

/**
 * Rad sababi (optovik-mahsulotlar holatlar 2.1): «Sababni ko'rish» yoki qatordagi «Rad etildi». Mahsulot, kim va qachon,
 * admin yozgan sabab; «Yangi taklif sifatida tuzatish» shu ma'lumotlardan yangi forma ochadi.
 */
export function RejectReasonDialog({ product, category, onClose, onFix }: { product: CabinetProduct | null; category: string; onClose: () => void; onFix: (product: CabinetProduct) => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={product !== null}
      title={product ? t('wc.products.reasonTitle', { name: product.name }) : ''}
      description={t('wc.products.reasonSub')}
      icon={<CircleX size={20} />}
      tone="danger"
      onClose={onClose}
      footer={
        <>
          <DialogCancel onClick={onClose}>{t('wc.products.close')}</DialogCancel>
          <DialogPrimary shortcut={false} onClick={() => product && onFix(product)}>
            <Pencil size={16} aria-hidden />
            {t('wc.products.fix')}
          </DialogPrimary>
        </>
      }
    >
      {product ? (
        <div className={styles.dialogBody}>
          <dl className={styles.dialogFacts}>
            <div>
              <dt>{t('wc.products.reasonProduct')}</dt>
              <dd>{t('wc.products.reasonProductValue', { category, amount: product.basePrice === null ? '—' : formatMoney(product.basePrice) })}</dd>
            </div>
            <div>
              <dt>{t('wc.products.reasonWho')}</dt>
              <dd>{t('wc.products.reasonWhoValue', { time: tashkentDateTime(product.statusChangedAt ?? product.updatedAt) })}</dd>
            </div>
          </dl>
          <p className={styles.reasonQuote}>
            <strong>{t('wc.products.reasonLabel')}</strong> {product.moderationNote ? sentence(product.moderationNote) : t('wc.products.rej.noReason')}
          </p>
          <p className={styles.dialogNote}>{t('wc.products.reasonNote')}</p>
        </div>
      ) : null}
    </Dialog>
  );
}

/** Qoralamani o'chirish (holatlar 2.2): qaytarib bo'lmaydi; admin uni ko'rmagan. */
export function DeleteDraftDialog({ draft, onClose, onDelete }: { draft: { name: string; savedAt: number } | null; onClose: () => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={draft !== null}
      title={t('wc.products.deleteTitle')}
      description={draft ? t('wc.products.deleteSub', { name: draft.name || t('wc.products.untitled'), time: tashkentDateTime(draft.savedAt) }) : undefined}
      icon={<Trash2 size={20} />}
      tone="danger"
      onClose={onClose}
      footer={
        <>
          <DialogCancel onClick={onClose}>{t('wc.products.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} danger onClick={onDelete}>{t('wc.products.delete')}</DialogPrimary>
        </>
      }
    >
      <p className={styles.dialogNote}>{t('wc.products.deleteText')}</p>
    </Dialog>
  );
}
