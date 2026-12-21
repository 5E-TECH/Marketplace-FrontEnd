import { Undo2 } from 'lucide-react';
import { FRAUD_RULES } from '../../../features/adminFraud/model/fraudTypes';
import { bonusCancellationGroups, cancelledOrdersCount, type BonusCancellationGroup } from '../../../features/operator/lib/operatorStatsView';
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

const isFraudRule = (rule: string | null): rule is (typeof FRAUD_RULES)[number] => FRAUD_RULES.some((item) => item === rule);

/**
 * «Bonus qaytarib olindi» (operator-statistikam.holatlar 2): har buyurtma — buyurtma, tasdiq vaqti, sabab, kim qaror
 * qildi, summa. Manba — BE-51 `bonusCancellations` (har bonus alohida; bir buyurtmaning sotuv va upsell bonuslari bitta
 * blokda). Sabab: `RETURNED` — yetkazilgan buyurtma qaytarildi (tizim); `FRAUD` — firibgarlik markazidagi admin qarori,
 * `rule` bo'yicha («Soxta tasdiq» va boshqa qoidalar).
 */
export function BonusDialog({ stats, label, onClose }: BonusDialogProps) {
  const { t } = useTranslation();
  const groups = bonusCancellationGroups(stats.bonusCancellations);
  const reasonText = (group: BonusCancellationGroup) => {
    if (group.reason === 'RETURNED') return t('ost.bonus.reason.RETURNED');
    if (group.rule === 'FAKE_CONFIRM') return t('ost.bonus.reason.FAKE_CONFIRM');
    return isFraudRule(group.rule)
      ? t('ost.bonus.reason.FRAUD', { rule: t(`fr.rule.${group.rule}` as TranslationKey) })
      : t('ost.bonus.reason.FRAUD_PLAIN');
  };
  const kindsText = (group: BonusCancellationGroup) => group.kinds.map((kind) => t(`ost.bonus.kind.${kind}` as TranslationKey)).join(', ');
  return (
    <Dialog
      open
      title={t('ost.bonus.title')}
      description={t('ost.bonus.subtitle', { period: label, count: cancelledOrdersCount(stats.bonusCancellations) })}
      icon={<Undo2 />}
      tone="danger"
      onClose={onClose}
      footer={<DialogCancel onClick={onClose}>{t('ost.bonus.close')}</DialogCancel>}
      testId="bonus-dialog"
    >
      {groups.map((group) => (
        <dl key={`${group.leadId}-${group.reason}-${group.rule ?? ''}-${group.decidedBy ?? ''}`} className={styles.facts} data-testid="bonus-cancellation">
          <dt>{t('ost.bonus.order')}</dt><dd>{leadNumber(group.leadId)}</dd>
          <dt>{t('ost.bonus.confirmedAt')}</dt><dd>{group.confirmedAt ? tashkentDateTime(group.confirmedAt) : '—'}</dd>
          <dt>{t('ost.bonus.reason')}</dt><dd>{reasonText(group)}</dd>
          <dt>{t('ost.bonus.decidedBy')}</dt><dd>{group.decidedBy ?? (group.reason === 'RETURNED' ? t('ost.bonus.system') : '—')}</dd>
          <dt>{t('ost.bonus.amount')}</dt><dd>{formatMoney(group.amount)} {t('ost.unit.sum')} <span className={styles.muted}>· {kindsText(group)}</span></dd>
        </dl>
      ))}
      <p className={styles.dialogNote}>{t('ost.bonus.note')}</p>
    </Dialog>
  );
}
