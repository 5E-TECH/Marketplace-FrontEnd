import { Undo2 } from 'lucide-react';
import type { OperatorStatsView } from '../../../features/operator/model/operatorStatsTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../OperatorStatsPage.module.css';

interface BonusDialogProps {
  stats: OperatorStatsView;
  /** «Bugun». */
  label: string;
  onClose: () => void;
}

/**
 * «Bonus qaytarib olindi» (operator-statistikam.holatlar 2 [savol]): buyurtma, tasdiq vaqti, sabab, kim qaror qildi,
 * summa. Ro'yxat — taklif `upsellBonusCancellations`; kelmasa — backenddagi jami summa va «tafsilot hali yo'q».
 */
export function BonusDialog({ stats, label, onClose }: BonusDialogProps) {
  const { t } = useTranslation();
  const list = stats.upsellBonusCancellations ?? [];
  const count = list.length;
  const reasonText = (reason: string) => (reason === 'RETURNED' || reason === 'FAKE_CONFIRM' ? t(`ost.bonus.reason.${reason}` as TranslationKey) : reason);
  return (
    <Dialog
      open
      title={t('ost.bonus.title')}
      description={count ? t('ost.bonus.subtitle', { period: label, count }) : t('ost.bonus.subtitleSum', { period: label, sum: formatMoney(stats.upsellBonusCancelled) })}
      icon={<Undo2 />}
      tone="danger"
      onClose={onClose}
      footer={<DialogCancel onClick={onClose}>{t('ost.bonus.close')}</DialogCancel>}
      testId="bonus-dialog"
    >
      {count ? list.map((item) => (
        <dl key={`${item.orderId}-${item.cancelledAt}`} className={styles.facts}>
          <dt>{t('ost.bonus.order')}</dt><dd>{leadNumber(item.orderId)}</dd>
          <dt>{t('ost.bonus.confirmedAt')}</dt><dd>{item.confirmedAt ? tashkentDateTime(item.confirmedAt) : '—'}</dd>
          <dt>{t('ost.bonus.reason')}</dt><dd>{reasonText(item.reason)}</dd>
          <dt>{t('ost.bonus.decidedBy')}</dt><dd>{item.decidedBy ?? t('ost.bonus.system')}</dd>
          <dt>{t('ost.bonus.amount')}</dt><dd>{item.amount === null ? '—' : `${formatMoney(item.amount)} ${t('ost.unit.sum')}`}</dd>
        </dl>
      )) : (
        <dl className={styles.facts}>
          <dt>{t('ost.bonus.amount')}</dt><dd>{formatMoney(stats.upsellBonusCancelled)} {t('ost.unit.sum')}</dd>
          <dt>{t('ost.bonus.order')}</dt><dd className={styles.muted}>{t('ost.bonus.noDetails')}</dd>
        </dl>
      )}
      <p className={styles.dialogNote}>{t('ost.bonus.note')}</p>
    </Dialog>
  );
}
