import { CircleAlert, ListChecks } from 'lucide-react';
import { FraudErrorBlock, FraudSpinner } from '../../../features/adminFraud/ui/FraudStates';
import { useOperatorBonusLinesQuery } from '../../../features/financeBonus/api/bonusQueries';
import { lineEffect, shortOperatorName } from '../../../features/financeBonus/lib/bonusRules';
import type { MonthKey, OperatorBonusLine, OperatorBonusRow } from '../../../features/financeBonus/model/bonusTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel } from '../../../shared/ui/Dialog/Dialog';
import { minusMoney, money, monthLabel } from './bonusFormat';
import styles from '../FinanceOperatorBonusesPage.module.css';

interface Props {
  row: OperatorBonusRow | null;
  month: MonthKey;
  onClose: () => void;
}

/**
 * Operatorning shu oydagi bonus qatorlari (TC4): yetkazilgan upsell buyurtma — «Yozildi»; qaytarilsa — «Bekor qilindi»
 * (qaytarilgan oyda ayiriladi; o'tgan oyda yozilgan bo'lsa, o'sha oy o'zgarmaydi). Pastda — qatordagi jami bilan bir xil.
 */
export function BonusLinesDialog({ row, month, onClose }: Props) {
  const { t } = useTranslation();
  const lines = useOperatorBonusLinesQuery(row?.operatorId ?? null, month);
  if (!row) return null;
  const name = shortOperatorName(row.operatorName);

  const state = (line: OperatorBonusLine) => {
    if (line.earnedInPeriod && line.cancelledInPeriod) return <Badge tone="danger">{t('obn.line.both')}</Badge>;
    if (line.cancelledInPeriod) return <Badge tone="danger">{t('obn.line.cancelled')}</Badge>;
    return <Badge tone="success">{t('obn.line.earned')}</Badge>;
  };

  const when = (line: OperatorBonusLine) => {
    if (line.cancelledInPeriod && line.cancelledAt) {
      return line.earnedInPeriod
        ? t('obn.line.whenBoth', { earned: tashkentDateTime(line.earnedAt), cancelled: tashkentDateTime(line.cancelledAt) })
        : t('obn.line.whenCancelled', { cancelled: tashkentDateTime(line.cancelledAt), earned: tashkentDateTime(line.earnedAt) });
    }
    return line.cancelledAt
      ? t('obn.line.whenLater', { earned: tashkentDateTime(line.earnedAt), cancelled: tashkentDateTime(line.cancelledAt) })
      : t('obn.line.whenEarned', { earned: tashkentDateTime(line.earnedAt) });
  };

  let body;
  if (lines.isError) {
    body = <FraudErrorBlock title={t('obn.lines.error')} text={t('obn.error.text')} error={lines.error} onRetry={() => void lines.refetch()} retrying={lines.isFetching} />;
  } else if (!lines.data) {
    body = <FraudSpinner>{t('obn.loading')}</FraudSpinner>;
  } else if (!lines.data.available) {
    body = (
      <p className={styles.dialogNote} data-testid="obn-lines-unavailable">
        <CircleAlert aria-hidden />
        <span>{t('obn.lines.unavailable')}</span>
      </p>
    );
  } else if (!lines.data.items.length) {
    body = <p className={styles.dialogNote}>{t('obn.lines.empty')}</p>;
  } else {
    body = (
      <ul className={styles.lines}>
        {lines.data.items.map((line) => {
          const effect = lineEffect(line);
          return (
            <li key={line.id} data-testid={`obn-line-${line.id}`} data-state={line.cancelledInPeriod ? 'cancelled' : 'earned'}>
              <span className={styles.lineMain}>
                <strong>{[line.orderNumber, line.productName].filter(Boolean).join(' · ') || line.leadId}</strong>
                <span className={styles.sub}>{when(line)}</span>
              </span>
              <span className={styles.lineSide}>
                {state(line)}
                <span className={styles.lineAmount} data-danger={effect.net < 0 || undefined}>
                  {line.earnedInPeriod && line.cancelledInPeriod
                    ? `+${money(effect.earned)} ${minusMoney(effect.cancelled)}`
                    : effect.net < 0 ? minusMoney(effect.cancelled) : `+${money(effect.earned)}`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Dialog
      open
      title={t('obn.lines.title', { name })}
      description={t('obn.lines.sub', { month: monthLabel(month, t), earned: row.upsellBonusEarnedCount, cancelled: row.upsellBonusCancelledCount })}
      icon={<ListChecks />}
      width={560}
      onClose={onClose}
      testId="obn-lines"
      footer={<DialogCancel onClick={onClose}>{t('obn.lines.close')}</DialogCancel>}
    >
      <div className={styles.dialogStack}>
        {body}
        <dl className={styles.lineTotals}>
          <div><dt>{t('obn.col.upsell')}</dt><dd>{money(row.upsellBonusEarned)}</dd></div>
          <div><dt>{t('obn.col.cancelled')}</dt><dd>{minusMoney(row.upsellBonusCancelled)}</dd></div>
          <div data-strong><dt>{t('obn.lines.net')}</dt><dd data-testid="obn-lines-net">{t('obn.sum', { amount: money(row.upsellBonus) })}</dd></div>
        </dl>
      </div>
    </Dialog>
  );
}
