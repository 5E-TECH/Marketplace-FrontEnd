import { useId } from 'react';
import { Link } from 'react-router-dom';
import { displayStatus } from '../../../features/adminFraud/lib/fraudLogic';
import { STATUS_META } from '../../../features/adminFraud/lib/fraudLabels';
import type { FraudIncident, FraudState } from '../../../features/adminFraud/model/fraudTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { incidentMeta, incidentSub, incidentTitle, type NameOf } from '../model/incidentText';
import styles from '../AdminFraudPage.module.css';

interface IncidentListProps {
  items: readonly FraudIncident[];
  state: FraudState;
  /** `null` — telefon: tanlov yo'q, qator hodisa sahifasiga olib boradi. */
  selectedId: string | null;
  phone: boolean;
  name: NameOf;
  now: number;
  /** Ro'yxat sarlavhasi soni (filtrlangan jami). */
  total: number;
  /** 100 tadan ko'p bo'lsa — toraytirish eslatmasi. */
  more: boolean;
  onSelect: (id: string) => void;
  /** Havola manzili (telefon — hodisa sahifasi, qolgani — `?incident=`). */
  hrefOf: (id: string) => string;
}

/** Ro'yxat ostidagi izoh: ochiq — kim ochgani va ushlov, yopilgan — chora/asossiz, hammasi — ochiq/yopilgan. */
function summary(items: readonly FraudIncident[], state: FraudState, t: ReturnType<typeof useTranslation>['t']): string {
  if (state === 'OPEN') {
    const statuses = items.map((item) => displayStatus(item));
    return t('fr.list.openSummary', {
      system: statuses.filter((status) => status === 'AWAITING').length,
      admin: statuses.filter((status) => status === 'REVIEW').length,
      held: statuses.filter((status) => status === 'FEE_HELD').length,
    });
  }
  if (state === 'CLOSED') {
    return t('fr.list.closedSummary', {
      resolved: items.filter((item) => item.status === 'RESOLVED').length,
      dismissed: items.filter((item) => item.status === 'DISMISSED').length,
    });
  }
  const open = items.filter((item) => item.status === 'OPEN').length;
  return t('fr.list.allSummary', { open, closed: items.length - open });
}

/**
 * Hodisalar ro'yxati (dizayn: desktopda karta ichida chap 300 px ustun, planshet va telefonda alohida oq ro'yxat).
 * Qator — havola: desktop/planshetda shu sahifada tanlaydi, telefonda hodisa sahifasini ochadi.
 */
export function IncidentList({ items, state, selectedId, phone, name, now, total, more, onSelect, hrefOf }: IncidentListProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const title = t(`fr.list.title.${state}`);
  return (
    <nav className={styles.list} aria-labelledby={headingId} data-testid="fraud-list">
      <div className={styles.listHead}>
        <h2 id={headingId}>{t('fr.list.count', { title, count: total })}</h2>
        <p>{summary(items, state, t)}</p>
      </div>
      <ul>
        {items.map((item) => {
          const status = displayStatus(item);
          const meta = STATUS_META[status];
          const current = !phone && item.id === selectedId;
          return (
            <li key={item.id}>
              <Link
                to={hrefOf(item.id)}
                aria-current={current || undefined}
                data-testid={`fraud-item-${item.id}`}
                onClick={(event) => {
                  if (phone || event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  onSelect(item.id);
                }}
              >
                <span className={styles.itemTitle}>{incidentTitle(item, t)}</span>
                <span className={styles.itemSub}>{incidentSub(item, name, t)}</span>
                <span className={styles.itemMeta}>{incidentMeta(item, name, t, now)}</span>
                <span className={styles.itemBadge}><Badge tone={meta.tone} icon={meta.icon}>{t(`fr.status.${status}`)}</Badge></span>
              </Link>
            </li>
          );
        })}
      </ul>
      {more ? <p className={styles.listMore}>{t('fr.list.more', { shown: items.length })}</p> : null}
      <p className={styles.listFoot}>{t('fr.list.foot')}</p>
    </nav>
  );
}

/** Yuklanish: sarlavha soni yo'q, 5 ta skelet qator. */
export function IncidentListSkeleton({ state }: { state: FraudState }) {
  const { t } = useTranslation();
  const headingId = useId();
  const widths = [[170, 130], [152, 118], [134, 130], [170, 118], [152, 130]];
  return (
    <nav className={styles.list} aria-labelledby={headingId}>
      <div className={styles.listHead}><h2 id={headingId}>{t(`fr.list.title.${state}`)}</h2></div>
      <ul aria-busy="true" aria-labelledby={headingId} className={styles.skeletonList}>
        {widths.map(([first, second], index) => (
          <li key={index}>
            <span aria-hidden style={{ width: first, height: 14 }} />
            <span aria-hidden style={{ width: second, height: 12 }} />
            <span aria-hidden style={{ width: 96, height: 12 }} />
            <span aria-hidden style={{ width: 120, height: 24, borderRadius: 999 }} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
