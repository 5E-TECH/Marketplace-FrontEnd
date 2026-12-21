import { ShieldOff } from 'lucide-react';
import { maskedPhone } from '../../../features/adminFraud/lib/blacklistLogic';
import { fullDayClock } from '../../../features/adminFraud/lib/fraudTime';
import type { BlacklistEntry } from '../../../features/adminFraud/model/blacklistTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../AdminBlacklistPage.module.css';
import { leadsText } from '../model/blacklistText';

interface ListProps {
  items: readonly BlacklistEntry[];
  onRelease: (entry: BlacklistEntry) => void;
}

const stamp = (value: string | null) => (value ? fullDayClock(value) : '—');

function ReleaseButton({ entry, onRelease }: { entry: BlacklistEntry; onRelease: (entry: BlacklistEntry) => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className={styles.small}
      onClick={() => onRelease(entry)}
      aria-label={t('bl.remove.aria', { value: maskedPhone(entry.phoneMasked) })}
      data-testid={`blacklist-remove-${entry.leadId}`}
    >
      <ShieldOff aria-hidden />
      {t('bl.remove')}
    </button>
  );
}

/** Ro'yxat jadvali: raqam (niqobda) va mijoz, rad etishlar va lidlar, oxirgi rad etilgan vaqt, «Chiqarish». */
export function BlacklistTable({ items, onRelease }: ListProps) {
  const { t } = useTranslation();
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} data-testid="blacklist-table">
        <caption>{t('bl.list.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('bl.col.value')}</th>
            <th scope="col">{t('bl.col.reason')}</th>
            <th scope="col">{t('bl.col.since')}</th>
            <th scope="col"><span className={ui.visuallyHidden}>{t('bl.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((entry) => (
            <tr key={entry.leadId} data-testid={`blacklist-row-${entry.leadId}`}>
              <td>
                <span className={ui.cellStack}>
                  <span className={styles.value}>{maskedPhone(entry.phoneMasked)}</span>
                  <span className={ui.cellSub}>{entry.customerName || '—'}</span>
                </span>
              </td>
              <td data-wrap>
                <span className={ui.cellStack}>
                  <span className={styles.reason}>{t('bl.reason.auto', { count: entry.rejections })}</span>
                  <span className={ui.cellSub}>{leadsText(entry.rejectedLeadIds)}</span>
                </span>
              </td>
              <td>{stamp(entry.lastRejectedAt)}</td>
              <td><ReleaseButton entry={entry} onRelease={onRelease} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BlacklistCards({ items, onRelease }: ListProps) {
  const { t } = useTranslation();
  return (
    <ul className={styles.cards} data-testid="blacklist-cards">
      {items.map((entry) => (
        <li key={entry.leadId} className={styles.cardItem} data-testid={`blacklist-row-${entry.leadId}`}>
          <div className={styles.cardTop}>
            <span className={styles.value}>{maskedPhone(entry.phoneMasked)}</span>
          </div>
          <span className={styles.cardMeta}>{entry.customerName || '—'}</span>
          <p>{t('bl.reason.auto', { count: entry.rejections })}</p>
          <span className={styles.cardMeta}>{leadsText(entry.rejectedLeadIds)}</span>
          <span className={styles.cardMeta}>{t('bl.card.since', { date: stamp(entry.lastRejectedAt) })}</span>
          <ReleaseButton entry={entry} onRelease={onRelease} />
        </li>
      ))}
    </ul>
  );
}
