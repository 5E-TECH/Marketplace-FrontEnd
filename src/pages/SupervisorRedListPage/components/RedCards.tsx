import { CircleDot, Clock } from 'lucide-react';
import type { QueueOperator, RedListItem } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { cardSub } from '../model/redFormat';
import styles from '../SupervisorRedListPage.module.css';

interface RedCardsProps {
  rows: readonly RedListItem[];
  total: number;
  operators: ReadonlyMap<string, QueueOperator>;
  /** «Tanlash» rejimi: kartada katakcha, bosish — tanlash. */
  selecting: boolean;
  selected: ReadonlySet<string>;
  onToggle: (leadId: string) => void;
  onOpen: (leadId: string) => void;
}

/** Telefon (nazoratchi-qizil.mobil): lid kartalari — bosilsa o'tkazish varag'i ochiladi. */
export function RedCards({ rows, total, operators, selecting, selected, onToggle, onOpen }: RedCardsProps) {
  const { t } = useTranslation();
  return (
    <div className={styles.cardList}>
      <ul aria-label={t('rl.captionShort')}>
        {rows.map((row) => {
          const checked = selected.has(row.leadId);
          const title = `${leadNumber(row.leadId)} · ${row.customerName}`;
          const content = (
            <>
              <span className={styles.cardTop}>
                <span>{title}</span>
                {row.reason === 'NEW_WAITING'
                  ? <Badge tone="info" icon={CircleDot}>{t('rl.why.new')}</Badge>
                  : <Badge tone="warning" icon={Clock}>{t('rl.why.overdueShort')}</Badge>}
              </span>
              <span className={styles.cardProduct}>{row.productName}</span>
              <span className={styles.cardBottom}>
                <span>{cardSub(t, row, operators)}</span>
                <span className={styles.cardWait}>
                  <span>{t('rl.card.waiting')}</span>
                  <span>{t('rl.minutes', { duration: formatMinutes(t, row.waitingMinutes) })}</span>
                </span>
              </span>
            </>
          );
          return (
            <li key={row.leadId} data-selected={(selecting && checked) || undefined} data-testid="red-card">
              {selecting ? (
                <label className={styles.selectCard}>
                  <span><CheckBox aria-label={t('rl.sel.one', { id: leadNumber(row.leadId) })} checked={checked} onChange={() => onToggle(row.leadId)} /></span>
                  <span className={styles.leadCard}>{content}</span>
                </label>
              ) : (
                <button type="button" className={styles.leadCard} aria-haspopup="dialog" aria-label={t('rl.card.aria', { id: leadNumber(row.leadId), name: row.customerName })} onClick={() => onOpen(row.leadId)}>
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className={styles.cardFoot} role="status">{t('rl.card.all', { shown: rows.length, total })}</p>
    </div>
  );
}
