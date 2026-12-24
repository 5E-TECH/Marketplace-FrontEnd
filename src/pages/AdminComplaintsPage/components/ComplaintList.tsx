import { useId } from 'react';
import { Link } from 'react-router-dom';
import type { Complaint, ComplaintTab } from '../../../features/complaints/model/complaintTypes';
import { STATUS_META, complaintTime, complaintTitle } from '../../../features/complaints/ui/complaintLabels';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { Badge } from '../../../shared/ui/Badge/Badge';
import styles from '../AdminComplaintsPage.module.css';

interface ComplaintListProps {
  items: readonly Complaint[];
  tab: ComplaintTab;
  /** `null` — telefon: tanlov yo'q, qator shikoyat sahifasiga olib boradi. */
  selectedId: string | null;
  phone: boolean;
  now: number;
  total: number;
  /** 100 tadan ko'p — toraytirish eslatmasi. */
  more: boolean;
  onSelect: (id: string) => void;
  hrefOf: (id: string) => string;
}

/**
 * Shikoyatlar ro'yxati (firibgarlik markazi ro'yxati namunasida): sabab, sotuvchi va mahsulot, raqam · lid · vaqt,
 * holat belgisi. Desktopda karta ichida chap ustun, planshet va telefonda alohida oq ro'yxat.
 */
export function ComplaintList({ items, tab, selectedId, phone, now, total, more, onSelect, hrefOf }: ComplaintListProps) {
  const { t } = useTranslation();
  const headingId = useId();
  const title = t(`cmp.list.title.${tab}`);
  return (
    <nav className={styles.list} aria-labelledby={headingId} data-testid="complaint-list">
      <div className={styles.listHead}>
        <h2 id={headingId}>{t('cmp.list.count', { title, count: total })}</h2>
        <p>{t('cmp.list.sub')}</p>
      </div>
      {items.length ? (
        <ul>
          {items.map((item) => {
            const meta = STATUS_META[item.status];
            const current = !phone && item.id === selectedId;
            return (
              <li key={item.id}>
                <Link
                  to={hrefOf(item.id)}
                  aria-current={current || undefined}
                  data-testid={`complaint-item-${item.id}`}
                  onClick={(event) => {
                    if (phone || event.metaKey || event.ctrlKey || event.shiftKey) return;
                    event.preventDefault();
                    onSelect(item.id);
                  }}
                >
                  <span className={styles.itemTitle}>{complaintTitle(item, t)}</span>
                  <span className={styles.itemSub}>{[item.affiliateId ? item.affiliateName ?? '—' : t('cmp.f.sellerNone'), item.productName].filter(Boolean).join(' · ')}</span>
                  <span className={styles.itemMeta}>{t('cmp.list.meta', { id: item.id, lead: item.leadId ? leadNumber(item.leadId) : t('cmp.f.leadNone'), time: complaintTime(item.createdAt, t, now) })}</span>
                  <span className={styles.itemBadge}><Badge tone={meta.tone} icon={meta.icon}>{t(`cmp.status.${item.status}`)}</Badge></span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.listEmpty}>{t('cmp.list.empty')}</p>
      )}
      {more ? <p className={styles.listMore}>{t('cmp.list.more', { shown: items.length })}</p> : null}
      <p className={styles.listFoot}>{t('cmp.list.foot')}</p>
    </nav>
  );
}

/** Yuklanish: 5 ta skelet qator. */
export function ComplaintListSkeleton({ tab }: { tab: ComplaintTab }) {
  const { t } = useTranslation();
  const headingId = useId();
  const widths = [[170, 130], [152, 118], [134, 130], [170, 118], [152, 130]];
  return (
    <nav className={styles.list} aria-labelledby={headingId}>
      <div className={styles.listHead}><h2 id={headingId}>{t(`cmp.list.title.${tab}`)}</h2></div>
      <ul aria-busy="true" className={styles.skeletonList}>
        {widths.map(([first, second], index) => (
          <li key={index}>
            <span aria-hidden style={{ width: first, height: 14 }} />
            <span aria-hidden style={{ width: second, height: 12 }} />
            <span aria-hidden style={{ width: 96, height: 12 }} />
            <span aria-hidden style={{ width: 110, height: 24, borderRadius: 999 }} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
