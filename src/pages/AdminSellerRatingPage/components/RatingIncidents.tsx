import { CircleCheck, CircleSlash, Info, ShieldAlert, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DASH, pct } from '../../../features/adminMetrics/lib/format';
import { useFraudNames } from '../../../features/adminFraud/ui/useFraudNames';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import { useRatingIncidentsQuery } from '../../../features/sellerRating/api/ratingApi';
import { RATING_METRICS, isLow, metricOf, type RatingMetric } from '../../../features/sellerRating/lib/ratingRules';
import type { RatingIncident } from '../../../features/sellerRating/model/ratingTypes';
import { Avatar } from '../../../features/staff/ui/StaffBadges';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatCsvDate } from '../../../shared/lib/csv';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import { sellerPath } from '../../AdminSellersPage/components/SellersList';
import list from '../../AdminSellersPage/AdminSellersPage.module.css';
import styles from '../AdminSellerRatingPage.module.css';

const METRIC_COL: Record<RatingMetric, TranslationKey> = { valid: 'srt.metric.valid', confirm: 'srt.metric.confirm', sale: 'srt.metric.sale' };
const STATUS_VIEW: Record<RatingIncident['status'], { tone: BadgeTone; icon: LucideIcon; key: TranslationKey }> = {
  OPEN: { tone: 'warning', icon: ShieldAlert, key: 'srt.inc.status.OPEN' },
  RESOLVED: { tone: 'success', icon: CircleCheck, key: 'srt.inc.status.RESOLVED' },
  DISMISSED: { tone: 'neutral', icon: CircleSlash, key: 'srt.inc.status.DISMISSED' },
};
const incidentPath = (id: string) => `/admin/fraud/incidents/${encodeURIComponent(id)}`;
const sellerId = (id: string | null) => (id ? `U-${id.replace(/^U-/, '')}` : DASH);

/** Holat va tizim taklifi: «Ochiq» + «taklif: ogohlantirish / bloklash»; yopilgani — «Hal qilingan» / «Asossiz». */
function StatusCell({ incident }: { incident: RatingIncident }) {
  const { t } = useTranslation();
  const view = STATUS_VIEW[incident.status];
  const proposed = incident.status === 'OPEN' && incident.proposedAction
    ? t(incident.proposedAction === 'BLOCK_AFFILIATE' ? 'srt.inc.proposed.BLOCK' : 'srt.inc.proposed.WARN')
    : null;
  return (
    <>
      <Badge tone={view.tone} icon={view.icon} testId="rating-incident-status">{t(view.key)}</Badge>
      {proposed ? <span className={list.since}>{proposed}</span> : null}
    </>
  );
}

/**
 * «Past reyting — firibgarlik hodisalari» (admin-sifat-reytingi «past» holati): kunlik hisob past reytingda firibgarlik
 * markazida hodisa ochadi (qoida «Sifatsiz trafik», sotuvchi bo'yicha). Bu yerda — dalildagi kun va ko'rsatkichlar
 * (sotuvchi kabinetidagi reyting bilan bir xil yozuv), holat va «Ochish» (chora — firibgarlik markazida).
 * Manba — `GET /admin/fraud/incidents?rule=QUALITY` (100 tagacha).
 */
export function RatingIncidents({ phone }: { phone: boolean }) {
  const { t } = useTranslation();
  const query = useRatingIncidentsQuery();
  const items = query.data ?? [];
  const name = useFraudNames(items.map((item) => [item.affiliateId, item.affiliateName] as const));
  const open = items.filter((item) => item.status === 'OPEN').length;

  let body;
  if (query.isError && !query.data) {
    body = <FraudErrorBlock title={t('srt.inc.errorTitle')} text={t('srt.admin.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="rating-incidents-error" />;
  } else if (!query.data) {
    body = <div className={list.loading} role="status" aria-label={t('sel.loading')}><span /><span /><span /></div>;
  } else if (!items.length) {
    body = (
      <div className={styles.note} role="note" data-testid="rating-incidents-empty">
        <Info aria-hidden />
        <div><p>{t('srt.inc.empty')}</p></div>
      </div>
    );
  } else if (phone) {
    body = (
      <ul className={list.cards} aria-label={t('srt.inc.title')} data-testid="rating-incidents-cards">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={incidentPath(item.id)} className={list.cardLink} data-testid={`rating-incident-${item.id}`} data-status={item.status}>
              <span className={list.cardTop}>
                <span className={list.cardName}>{name(item.affiliateId, item.affiliateName) ?? sellerId(item.affiliateId)}</span>
                <StatusCell incident={item} />
              </span>
              <span className={list.cardStats}>
                <strong>{item.day ? formatCsvDate(item.day) : DASH}</strong>
                {' · '}{t('sel.card.leads', { count: item.leads ?? 0 })}
                {RATING_METRICS.map((metric) => (
                  <span key={metric}>
                    {' · '}{t(METRIC_COL[metric]).toLocaleLowerCase()} <span data-danger={isLow(item, metric) || undefined}>{pct(metricOf(item, metric))}</span>
                  </span>
                ))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={list.tableWrap}>
        <table className={list.table} data-testid="rating-incidents-table">
          <caption className={list.visuallyHidden}>{t('srt.inc.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('sel.col.seller')}</th>
              <th scope="col">{t('srt.col.day')}</th>
              <th scope="col" data-num>{t('srt.kpi.leads')}</th>
              {RATING_METRICS.map((metric) => <th key={metric} scope="col" data-num>{t(METRIC_COL[metric])}</th>)}
              <th scope="col">{t('srt.inc.col.status')}</th>
              <th scope="col"><span className={list.visuallyHidden}>{t('srt.inc.open')}</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const person = name(item.affiliateId, item.affiliateName);
              return (
                <tr key={item.id} data-testid={`rating-incident-${item.id}`} data-status={item.status}>
                  <td className={list.personCell}>
                    <span className={list.person}>
                      <Avatar name={person ?? sellerId(item.affiliateId)} tone="dark" />
                      <span className={list.personText}>
                        {item.affiliateId ? <Link to={sellerPath(item.affiliateId)} className={list.personName}>{person ?? sellerId(item.affiliateId)}</Link> : <span className={list.personName}>{DASH}</span>}
                        <span className={list.personSub}>{sellerId(item.affiliateId)}</span>
                      </span>
                    </span>
                  </td>
                  <td data-testid="rating-incident-day">{item.day ? formatCsvDate(item.day) : DASH}</td>
                  <td data-num data-testid="rating-incident-leads">{item.leads ?? DASH}</td>
                  {RATING_METRICS.map((metric) => (
                    <td key={metric} data-num data-testid={`rating-incident-${metric}`}>
                      <span className={styles.rate} data-low={isLow(item, metric) || undefined}>{pct(metricOf(item, metric))}</span>
                    </td>
                  ))}
                  <td className={list.stackCell}><StatusCell incident={item} /></td>
                  <td><Link className={styles.link} to={incidentPath(item.id)}>{t('srt.inc.open')}</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={list.panel} aria-labelledby="rating-incidents-title" data-testid="rating-incidents">
      <div className={list.panelHead}>
        <div className={list.panelTitle}>
          <h2 id="rating-incidents-title">{t('srt.inc.title')}</h2>
          <p>{query.data ? t('srt.inc.sub', { open, total: items.length }) : t('srt.inc.subEmpty')}</p>
        </div>
      </div>
      {body}
    </section>
  );
}
