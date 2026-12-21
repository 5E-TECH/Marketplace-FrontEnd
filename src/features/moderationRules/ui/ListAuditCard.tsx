import { RefreshCw } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { useListAuditQuery } from '../api/moderationRulesQueries';
import { auditChange, auditReason, listStamp } from '../lib/moderationRules';
import type { ListAuditSource } from '../model/moderationRulesTypes';
import styles from './ListAuditCard.module.css';

interface ListAuditCardProps {
  /** `lists` — taqiqlar va tekshiruv bandlari; `blacklist` — qora ro'yxatdan chiqarishlar. */
  source: ListAuditSource;
  phone: boolean;
  title: string;
}

/**
 * «Audit — ro‘yxat o‘zgarishlari»: `GET /admin/audit` (BE-27) — backend har qo'shish, tahrir, o'chirish va qora
 * ro'yxatdan chiqarishni yozadi (kriteriy 2); yozuvlar o'chirilmaydi.
 */
export function ListAuditCard({ source, phone, title }: ListAuditCardProps) {
  const { t } = useTranslation();
  const query = useListAuditQuery(source);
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

  const id = `list-audit-${source}`;
  return (
    <section className={styles.card} aria-labelledby={id} data-testid={id}>
      <h3 id={id}>{t('bn.audit.title')} <span>— {title}</span></h3>
      <p className={styles.sub}>{t('bn.audit.sub')}</p>
      {body}
    </section>
  );
}
