import { CalendarClock, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { DeliveryMode } from '../../../../features/adminProducts/model/adminProductTypes';
import type { LevelAuditEntry } from '../../../../features/priceLevels/api/priceLevelsApi';
import { layerChanges, type LevelChange } from '../../../../features/priceLevels/lib/levelRules';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../../shared/lib/personName';
import { tashkentDateTime } from '../../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../../shared/ui/MoneyText/formatMoney';
import type { SettingsLayout } from '../../components/FraudSection';
import base from '../../components/FraudSection.module.css';
import { useModeText } from '../useModeText';
import styles from '../Delivery.module.css';
import { LoadError, LoadingRow } from '../SettingsParts';
import own from './PriceLevels.module.css';

interface AuditRow {
  entry: LevelAuditEntry;
  level: string;
  change: string;
  effective: string;
  scheduled: boolean;
  actor: string;
}

/**
 * «Audit — narx darajalari» (admin-yetkazish audit kartasi naqshi): har o'zgarish — kim, qachon, qaysi daraja,
 * oldin → keyin, izoh va kuchga kirish vaqti (rejalashtirilgani — belgi bilan). Manba — `pricing.policy.update`.
 */
export function LevelAudit({ layout, entries, names, loading, error, retrying, onRetry, now }: {
  layout: SettingsLayout;
  entries: readonly LevelAuditEntry[];
  /** `CATEGORY:12` / `PRODUCT:501` → nom. */
  names: ReadonlyMap<string, string>;
  loading: boolean;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
  now: number;
}) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const phone = layout === 'phone';

  const value = (change: LevelChange, raw: LevelChange['before']) => {
    if (raw === null) return t('plv.inheritShort');
    if (change.key === 'deliveryMode') return modeText(raw as DeliveryMode);
    if (change.key === 'markupCapPercent') return `${String(raw)}%`;
    return formatMoney(Number(raw));
  };
  const rows: AuditRow[] = entries.flatMap((entry) => {
    const changes = layerChanges(entry.before, entry.after);
    if (!changes.length) return [];
    const parts = changes.map((change) => `${t(`plv.field.${change.key}` as TranslationKey)}: ${value(change, change.before)} → ${value(change, change.after)}`);
    const created = entry.before === null && changes.every((change) => change.before === null);
    const level = entry.kind === 'GLOBAL'
      ? t('pst.dv.global')
      : names.get(`${entry.kind}:${entry.entityId}`) ?? t(entry.kind === 'CATEGORY' ? 'plv.audit.category' : 'plv.audit.product', { id: entry.entityId });
    const change = created
      ? t('plv.audit.created', { list: changes.map((item) => `${t(`plv.field.${item.key}` as TranslationKey).toLowerCase()} ${value(item, item.after)}`).join(' · ') })
      : parts.join(' · ');
    const effectiveAt = entry.effectiveFrom ?? entry.createdAt;
    return [{
      entry,
      level,
      change,
      effective: tashkentDateTime(effectiveAt).replace(',', ''),
      // Faqat aniq kuchga kirish vaqti bilan yozilgan o'zgarish «Rejalashtirilgan» (sahifa ochilgandan keyingi darhol o'zgarish — yo'q).
      scheduled: entry.effectiveFrom !== null && Date.parse(entry.effectiveFrom) > now,
      actor: shortOptionalName(entry.actorName) ?? (entry.actorId ? t('plv.audit.actor', { id: entry.actorId }) : '—'),
    }];
  });

  const chip = <span className={own.chip}><CalendarClock aria-hidden />{t('plv.audit.scheduled')}</span>;
  const body = error ? (
    <LoadError error={error} retrying={retrying} onRetry={onRetry} />
  ) : loading ? (
    <LoadingRow />
  ) : !rows.length ? (
    <p className={own.empty} role="status">{t('plv.audit.empty')}</p>
  ) : phone ? (
    <ul className={styles.auditList} data-testid="level-audit-rows">
      {rows.map((row) => (
        <li key={row.entry.id} className={styles.auditItem}>
          <div className={styles.auditItemHead}>
            <span className={styles.auditLevel}>{row.level}</span>
            {row.scheduled ? chip : null}
          </div>
          <span className={styles.auditChange}>{row.change}</span>
          {row.entry.comment ? <span className={styles.auditMeta}>{t('plv.audit.comment', { comment: row.entry.comment })}</span> : null}
          <span className={styles.auditMeta}>
            <span>{tashkentDateTime(row.entry.createdAt).replace(',', '')} · {row.actor}</span>
            <span>{t('pst.dv.effectiveShort')} <strong>{row.effective}</strong></span>
          </span>
        </li>
      ))}
    </ul>
  ) : (
    <div className={styles.tableBox}>
      <table className={`${styles.table} ${styles.auditTable}`}>
        <thead>
          <tr>
            <th scope="col" className={styles.w150}>{t('plv.audit.when')}</th>
            <th scope="col" className={styles.w150}>{t('pst.dv.level')}</th>
            <th scope="col">{t('pst.dv.change')}</th>
            <th scope="col" className={`${styles.right} ${styles.w160}`}>{t('pst.dv.effective')}</th>
          </tr>
        </thead>
        <tbody data-testid="level-audit-rows">
          {rows.map((row) => (
            <tr key={row.entry.id}>
              <td className={styles.num}>{tashkentDateTime(row.entry.createdAt).replace(',', '')}<span className={styles.cellSub}>{row.actor}</span></td>
              <td data-strong>{row.level}</td>
              <td className={styles.num}>
                {row.change}
                {row.entry.comment ? <span className={styles.cellSub}>{t('plv.audit.comment', { comment: row.entry.comment })}</span> : null}
              </td>
              <td className={`${styles.right} ${styles.num}`}>
                <div className={styles.whenCell}>{row.effective}{row.scheduled ? chip : null}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <section className={styles.card} data-layout={layout} aria-labelledby="levels-audit-title" data-testid="levels-audit">
      <div className={base.head}>
        <div className={base.headText}>
          <h2 id="levels-audit-title" className={base.title}>{t('plv.audit.title')}</h2>
          <p className={base.desc}>{t('plv.audit.desc')}</p>
        </div>
        <Link to="/admin/audit-logs?action=pricing.policy.update" className={styles.textLink}>{t('plv.audit.open')}<ChevronRight aria-hidden /></Link>
      </div>
      {body}
    </section>
  );
}
