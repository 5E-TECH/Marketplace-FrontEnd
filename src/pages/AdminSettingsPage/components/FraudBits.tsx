import { ArrowRight } from 'lucide-react';
import type { FraudChange } from '../../../features/fraudSettings/lib/fraudRules';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useRuleText } from './useRuleText';
import styles from './FraudSection.module.css';

/** «50 lid → 60 lid»: ekran o'quvchiga «Oldin:» va «Keyin:». */
export function Delta({ before, after }: { before: string; after: string }) {
  const { t } = useTranslation();
  return (
    <span className={styles.delta}>
      <span className={styles.srOnly}>{t('fs.dlg.before')}</span>
      <span className={styles.deltaBefore}>{before}</span>
      <ArrowRight className={styles.deltaArrow} aria-hidden />
      <span className={styles.srOnly}>{t('fs.dlg.after')}</span>
      <span className={styles.deltaAfter}>{after}</span>
    </span>
  );
}

/** Oynalardagi «O‘zgarishlar» ro'yxati: chapda qoida nomi, o'ngda Oldin → Keyin. */
export function ChangeList({ changes }: { changes: FraudChange[] }) {
  const { t } = useTranslation();
  const text = useRuleText();
  return (
    <ul className={styles.changes} data-testid="fraud-change-list">
      {changes.map((change) => (
        <li key={change.spec.key} className={styles.change}>
          <span className={styles.changeLabel}>{t(change.spec.label)}</span>
          <Delta before={text(change, change.before)} after={text(change, change.after)} />
        </li>
      ))}
    </ul>
  );
}
