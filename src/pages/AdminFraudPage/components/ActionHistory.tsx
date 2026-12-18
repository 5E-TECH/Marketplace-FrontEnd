import { useId } from 'react';
import { useFraudActionsQuery } from '../../../features/adminFraud/api/fraudQueries';
import { ACTION_META } from '../../../features/adminFraud/lib/fraudLabels';
import { dayClock } from '../../../features/adminFraud/lib/fraudTime';
import type { FraudAction, FraudIncident } from '../../../features/adminFraud/model/fraudTypes';
import { FraudErrorBlock, FraudSpinner } from '../../../features/adminFraud/ui/FraudStates';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useFraudNames } from '../../../features/adminFraud/ui/useFraudNames';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { lookupOr } from '../../../shared/lib/lookup';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { UNKNOWN_STATUS } from '../../../shared/ui/StatusBadge/statusConfig';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import type { HistoryBy } from '../model/fraudParams';
import { actionTarget } from '../model/incidentText';
import styles from '../AdminFraudPage.module.css';

const LIMIT = 50;

interface ActionHistoryProps {
  by: HistoryBy;
  range: { from: string; to: string } | null;
  days: number | null;
  phone: boolean;
  /** Ro'yxatdagi hodisalar — ushlov choralari qoidasi (`HOLD_FEE` da `rule` yo'q). */
  incidents: readonly FraudIncident[];
  onBy: (value: HistoryBy) => void;
}

/**
 * «Choralar tarixi» (TZ 7, BE-35 `GET /admin/fraud/actions`): har qaror sababi va dalili bilan; o'zgartirib bo'lmaydi.
 * «Kim:» filtri — tizim yoki admin. Telefonda — kartalar.
 */
export function ActionHistory({ by, range, days, phone, incidents, onBy }: ActionHistoryProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const query = useFraudActionsQuery({ by: by || undefined, from: range?.from, to: range?.to, page: 1, limit: LIMIT });
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const name = useFraudNames(items.flatMap((item) => [[item.actorId, item.actorName] as const, [item.affiliateId, item.affiliateName] as const]));
  const ruleOf = new Map(incidents.map((incident) => [incident.id, incident.rule]));
  const rule = (action: FraudAction) => action.rule ?? (action.incidentId ? ruleOf.get(action.incidentId) : null) ?? (action.action === 'HOLD_FEE' || action.action === 'RELEASE_FEE' ? 'SELF_ORDER' : null);
  const actor = (action: FraudAction) => (action.actorId ? name(action.actorId, action.actorName) ?? '—' : t('fr.history.system'));
  const title = query.data
    ? days ? t('fr.history.titleCount', { count: total, days }) : t('fr.history.titleAll', { count: total })
    : t('fr.history.title');

  const head = (
    <div className={ui.cardHead}>
      <div className={ui.cardTitle}>
        <h2 id={headingId}>{query.isError ? t('fr.history.title') : title}</h2>
        <p>{phone || query.isError ? t('fr.history.textShort') : t('fr.history.text')}</p>
      </div>
      {/* Planshet va telefon dizaynida «Kim:» yo'q — faqat tanlangan bo'lsa (URL dan) tozalash uchun ko'rinadi. */}
      {!query.isError && (!phone || by) ? (
        <PillSelect
          label={t('fr.history.by')}
          value={by}
          onChange={(value) => onBy(value as HistoryBy)}
          options={[{ value: '', label: t('fr.filter.all') }, { value: 'SYSTEM', label: t('fr.history.by.SYSTEM') }, { value: 'ADMIN', label: t('fr.history.by.ADMIN') }]}
          className={`${styles.pill} ${by ? '' : styles.historyBy}`}
        />
      ) : null}
    </div>
  );

  if (query.isError) {
    return (
      <section className={`${ui.card} ${styles.historyCard}`} aria-labelledby={headingId} data-testid="fraud-history">
        {head}
        <FraudErrorBlock title={t('fr.error.history.title')} text={t('fr.error.history.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      </section>
    );
  }

  const empty = query.data && !items.length ? <p className={styles.historyEmpty}>{t('fr.history.empty')}</p> : null;
  const more = total > items.length ? <p className={styles.historyFoot}>{t('fr.history.shown', { shown: items.length, total })}</p> : null;

  if (phone) {
    return (
      <section className={styles.phoneSection} aria-labelledby={headingId} data-testid="fraud-history">
        <div className={styles.phoneSectionHead}>
          <h2 id={headingId}>{title}</h2>
          <p>{t('fr.history.text')}</p>
        </div>
        {query.isPending ? <FraudSpinner>{t('fr.loading')}</FraudSpinner> : null}
        {items.length ? (
          <ul className={styles.historyCards} aria-label={title}>
            {items.map((action) => {
              const meta = lookupOr(ACTION_META, action.action, UNKNOWN_STATUS);
              const target = actionTarget(action, name, t);
              const ruleId = rule(action);
              return (
                <li key={action.id}>
                  <span className={styles.historyCardTop}>
                    <Badge tone={meta.tone} icon={meta.icon}>{t(`fr.action.${action.action}`) || t('status.unknown')}</Badge>
                    <span>{dayClock(action.createdAt)}</span>
                  </span>
                  <span className={styles.historyCardName}>{target.main}{target.sub ? <span> · {target.sub}</span> : null}</span>
                  <span className={styles.historyCardLine}>
                    {ruleId ? t('fr.history.cardLine', { rule: t(`fr.rule.${ruleId}`), reason: action.reason, who: actor(action) }) : `${action.reason} · ${actor(action)}`}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : empty}
        {more}
      </section>
    );
  }

  return (
    <section className={`${ui.card} ${styles.historyCard}`} aria-labelledby={headingId} data-testid="fraud-history">
      {head}
      {query.isPending ? <FraudSpinner>{t('fr.loading')}</FraudSpinner> : null}
      {items.length ? (
        <div className={ui.tableWrap}>
          <table className={`${ui.table} ${styles.wideTable}`}>
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">{t('fr.history.col.time')}</th>
                <th scope="col">{t('fr.history.col.action')}</th>
                <th scope="col">{t('fr.history.col.target')}</th>
                <th scope="col">{t('fr.history.col.rule')}</th>
                <th scope="col">{t('fr.history.col.reason')}</th>
                <th scope="col">{t('fr.history.col.actor')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((action) => {
                const meta = lookupOr(ACTION_META, action.action, UNKNOWN_STATUS);
                const target = actionTarget(action, name, t);
                const ruleId = rule(action);
                return (
                  <tr key={action.id} data-testid={`fraud-action-${action.id}`}>
                    <td className={styles.tabular}>{dayClock(action.createdAt)}</td>
                    <td><Badge tone={meta.tone} icon={meta.icon}>{t(`fr.action.${action.action}`) || t('status.unknown')}</Badge></td>
                    <td>
                      <span className={ui.cellStack}>
                        <span className={ui.cellMain}>{target.main}</span>
                        {target.sub ? <span className={ui.cellSub}>{target.sub}</span> : null}
                      </span>
                    </td>
                    <td data-wrap className={styles.ruleCell}>{ruleId ? t(`fr.rule.${ruleId}`) : '—'}</td>
                    <td data-wrap><span className={styles.reasonCell}>{action.reason}</span></td>
                    <td>{actor(action)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : empty}
      {more}
    </section>
  );
}
