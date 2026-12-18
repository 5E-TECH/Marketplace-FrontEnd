import { RefreshCw } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { useListAuditQuery } from '../api/moderationRulesQueries';
import { auditChange, auditReason, listStamp } from '../lib/moderationRules';
import styles from './ListAuditCard.module.css';

interface ListAuditCardProps {
  /** `ModerationList` — taqiqlar va reklama qoidalari; `Blacklist` — qora ro'yxat. */
  entityType: 'ModerationList' | 'Blacklist';
  phone: boolean;
  title: string;
}

/**
 * «Audit — ro‘yxat o‘zgarishlari»: mavjud `GET /admin/audit?entityType=…` (real backendda bor). Har qo'shish, tahrir va
 * o'chirish sabab bilan shu yerda (kriteriy 2) — o'chirilmaydi.
 */
export function ListAuditCard({ entityType, phone, title }: ListAuditCardProps) {
  const { t } = useTranslation();
  const query = useListAuditQuery(entityType);
  const rows = query.data ?? [];
  const who = (name: string | null) => (name ? shortPersonName(name) : t('bn.audit.system'));

  let body;
  if (query.isError && !query.data) {
    body = (
      <div className={styles.state} role="alert">
        <span>{t('bn.audit.error')}</span>
        <button type="button" className={styles.retry} onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw aria-hidden />{t('bn.retry')}</button>
      </div>
    );
  } else if (!query.data) {
    body = <p className={styles.state} aria-busy>{t('bn.audit.loading')}</p>;
  } else if (!rows.length) {
    body = <p className={styles.state} data-testid="list-audit-empty">{t('bn.audit.empty')}</p>;
  } else if (phone) {
    body = (
      <ul className={styles.list}>
        {rows.map((row) => (
          <li key={row.id}>
            <span className={styles.metaRow}><strong>{who(row.actorName)}</strong><span className={styles.meta}>{listStamp(row.at)}</span></span>
            <span>{auditChange(row, t)}</span>
            <span className={styles.reason}>{t('bn.audit.reasonShort', { reason: auditReason(row) })}</span>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={styles.wrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.when}>{t('bn.audit.when')}</th>
              <th scope="col" className={styles.who}>{t('bn.audit.who')}</th>
              <th scope="col">{t('bn.audit.change')}</th>
              <th scope="col" className={styles.why}>{t('bn.audit.reason')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className={styles.when}>{listStamp(row.at)}</td>
                <td className={styles.who}>{who(row.actorName)}</td>
                <td>{auditChange(row, t)}</td>
                <td className={styles.why}>{auditReason(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const id = `list-audit-${entityType}`;
  return (
    <section className={styles.card} aria-labelledby={id} data-testid={id}>
      <h3 id={id}>{t('bn.audit.title')} <span>— {title}</span></h3>
      <p className={styles.sub}>{t('bn.audit.sub')}</p>
      {body}
    </section>
  );
}
