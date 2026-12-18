import { ShieldOff } from 'lucide-react';
import { displayValue, isExpired } from '../../../features/adminFraud/lib/blacklistLogic';
import { fullDayClock } from '../../../features/adminFraud/lib/fraudTime';
import type { BlacklistEntry } from '../../../features/adminFraud/model/blacklistTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { Badge } from '../../../shared/ui/Badge/Badge';
import styles from '../AdminBlacklistPage.module.css';
import { leadsText, reasonText } from '../model/blacklistText';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

function typeLine(entry: BlacklistEntry, t: Translate): string {
  return [t(`bl.type.${entry.type}`), entry.customerName].filter(Boolean).join(' · ');
}

function Expiry({ entry, now }: { entry: BlacklistEntry; now: number }) {
  const { t } = useTranslation();
  if (isExpired(entry, now)) return <Badge tone="muted">{t('bl.status.EXPIRED')}</Badge>;
  return <>{entry.expiresAt ? t('bl.expires.until', { date: fullDayClock(entry.expiresAt).split(',')[0] }) : t('bl.expires.none')}</>;
}

function Source({ entry }: { entry: BlacklistEntry }) {
  const { t } = useTranslation();
  return <Badge tone={entry.source === 'AUTO' ? 'info' : 'neutral'}>{t(`bl.source.${entry.source}`)}</Badge>;
}

interface ListProps {
  items: readonly BlacklistEntry[];
  now: number;
  /** Chiqarish yopiq (server bermaydi) — tugma ko'rinadi, lekin o'chiq va sababi yozilgan. */
  locked: boolean;
  onRemove: (entry: BlacklistEntry) => void;
}

function RemoveButton({ entry, locked, onRemove }: { entry: BlacklistEntry; locked: boolean; onRemove: (entry: BlacklistEntry) => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className={styles.small}
      onClick={() => onRemove(entry)}
      disabled={locked}
      title={locked ? t('bl.locked') : undefined}
      aria-label={t('bl.remove.aria', { value: displayValue(entry) })}
      data-testid={`blacklist-remove-${entry.id}`}
    >
      <ShieldOff aria-hidden />
      {t('bl.remove')}
    </button>
  );
}

export function BlacklistTable({ items, now, locked, onRemove }: ListProps) {
  const { t } = useTranslation();
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} data-testid="blacklist-table">
        <caption>{t('bl.list.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('bl.col.value')}</th>
            <th scope="col">{t('bl.col.reason')}</th>
            <th scope="col">{t('bl.col.source')}</th>
            <th scope="col">{t('bl.col.since')}</th>
            <th scope="col" data-col="expires">{t('bl.col.expires')}</th>
            <th scope="col"><span className={ui.visuallyHidden}>{t('bl.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((entry) => (
            <tr key={entry.id} data-testid={`blacklist-row-${entry.id}`}>
              <td>
                <span className={ui.cellStack}>
                  <span className={styles.value}>{displayValue(entry)}</span>
                  <span className={ui.cellSub}>{typeLine(entry, t)}</span>
                </span>
              </td>
              <td data-wrap>
                <span className={ui.cellStack}>
                  <span className={styles.reason}>{reasonText(entry, t)}</span>
                  {leadsText(entry) ? <span className={ui.cellSub}>{leadsText(entry)}</span> : null}
                </span>
              </td>
              <td>
                <span className={ui.cellStack}>
                  <span><Source entry={entry} /></span>
                  <span className={ui.cellSub}>{entry.source === 'AUTO' ? t('bl.source.system') : entry.addedByName ? shortPersonName(entry.addedByName) : '—'}</span>
                </span>
              </td>
              <td>{fullDayClock(entry.createdAt)}</td>
              <td data-col="expires"><Expiry entry={entry} now={now} /></td>
              <td>{isExpired(entry, now) ? null : <RemoveButton entry={entry} locked={locked} onRemove={onRemove} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BlacklistCards({ items, now, locked, onRemove }: ListProps) {
  const { t } = useTranslation();
  return (
    <ul className={styles.cards} data-testid="blacklist-cards">
      {items.map((entry) => (
        <li key={entry.id} className={styles.cardItem} data-testid={`blacklist-row-${entry.id}`}>
          <div className={styles.cardTop}>
            <span className={styles.value}>{displayValue(entry)}</span>
            <Source entry={entry} />
            {isExpired(entry, now) ? <Badge tone="muted">{t('bl.status.EXPIRED')}</Badge> : null}
          </div>
          <span className={styles.cardMeta}>{typeLine(entry, t)}</span>
          <p>{reasonText(entry, t)}</p>
          {leadsText(entry) ? <span className={styles.cardMeta}>{leadsText(entry)}</span> : null}
          <span className={styles.cardMeta}>
            {t('bl.card.since', { date: fullDayClock(entry.createdAt) })}
            {' · '}
            {isExpired(entry, now) ? t('bl.status.EXPIRED') : entry.expiresAt ? t('bl.expires.until', { date: fullDayClock(entry.expiresAt).split(',')[0] }) : t('bl.expires.none')}
          </span>
          {isExpired(entry, now) ? null : <RemoveButton entry={entry} locked={locked} onRemove={onRemove} />}
        </li>
      ))}
    </ul>
  );
}
