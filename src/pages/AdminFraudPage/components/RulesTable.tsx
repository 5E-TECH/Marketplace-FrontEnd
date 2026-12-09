import { ChevronRight } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FRAUD_RULES, type FraudRule } from '../../../features/adminFraud/model/fraudTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AdminFraudPage.module.css';

interface RulesTableProps {
  /** 7 kundagi hodisalar soni (taklif `countsByRule`, kelmasa — 7 kunlik ro'yxatdan); `null` — hali yo'q. */
  counts: Partial<Record<FraudRule, number>> | null;
  /** Qora ro'yxat yozuvlari (7 kunda `BLACKLIST` choralari). */
  blacklist: number | null;
  phone: boolean;
}

/** «Qoidalar — 8 ta xavf» (TZ 7): xavf, qanday aniqlanadi, kim aniqlaydi, chora, 7 kundagi hodisalar. */
export function RulesTable({ counts, blacklist, phone }: RulesTableProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const how = (rule: FraudRule): ReactNode => {
    if (rule === 'SELF_ORDER') return rich(t('fr.how.SELF_ORDER'), { note: <span className={ui.muted}>{t('fr.how.note')}</span> });
    if (rule === 'FAKE_CONFIRM') return rich(t('fr.how.FAKE_CONFIRM'), { note: <span className={ui.muted}>{t('fr.how.noteFake')}</span> });
    return t(`fr.how.${rule}`);
  };
  const week = (rule: FraudRule): string => {
    if (rule === 'BLACKLIST') return blacklist === null ? '—' : t('fr.rules.records', { count: blacklist });
    const value = counts?.[rule];
    return counts ? String(value ?? 0) : '—';
  };

  if (phone) {
    return (
      <section className={styles.phoneSection} aria-labelledby={headingId} data-testid="fraud-rules">
        <div className={styles.phoneSectionHead}>
          <h2 id={headingId}>{t('fr.rules.titlePhone')}</h2>
          <p>{t('fr.rules.textPhone')}</p>
        </div>
        <ul className={styles.ruleCards} aria-label={t('fr.rules.list')}>
          {FRAUD_RULES.map((rule) => (
            <li key={rule}>
              <div>
                <span className={styles.ruleCardTop}>
                  <span>{t(`fr.risk.${rule}`)}</span>
                  <span>{week(rule)}</span>
                </span>
                <dl>
                  <div><dt>{t('fr.rules.col.who')}</dt><dd>{t(`fr.who.${rule}`)}</dd></div>
                  <div><dt>{t('fr.rules.col.measure')}</dt><dd>{t(`fr.measure.${rule}`)}</dd></div>
                </dl>
              </div>
            </li>
          ))}
        </ul>
        <p className={styles.rulesFoot}>{t('fr.rules.foot')}</p>
      </section>
    );
  }

  return (
    <section className={ui.card} aria-labelledby={headingId} data-testid="fraud-rules">
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id={headingId}>{t('fr.rules.title')}</h2>
          <p>{t('fr.rules.text')}</p>
        </div>
        <Link to="/admin/settings/fraud" className={ui.link}>{t('fr.settingsLink')}<ChevronRight aria-hidden /></Link>
      </div>
      <div className={ui.tableWrap}>
        <table className={`${ui.table} ${styles.wideTable}`}>
          <caption>{t('fr.rules.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('fr.rules.col.risk')}</th>
              <th scope="col">{t('fr.rules.col.how')}</th>
              <th scope="col">{t('fr.rules.col.who')}</th>
              <th scope="col">{t('fr.rules.col.measure')}</th>
              <th scope="col" data-num>{t('fr.rules.col.week')}</th>
            </tr>
          </thead>
          <tbody>
            {FRAUD_RULES.map((rule) => (
              <tr key={rule} data-testid={`fraud-rule-${rule}`}>
                <td data-wrap className={styles.riskCell}><span>{t(`fr.risk.${rule}`)}</span></td>
                <td data-wrap><span className={styles.smallText}>{how(rule)}</span></td>
                <td data-wrap className={styles.whoCell}><span className={styles.smallText}>{t(`fr.who.${rule}`)}</span></td>
                <td data-wrap><span className={styles.smallText}>{t(`fr.measure.${rule}`)}</span></td>
                <td data-num>{week(rule)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.rulesFoot}>{t('fr.rules.foot')}</p>
    </section>
  );
}
