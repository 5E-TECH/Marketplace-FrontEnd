import { CircleDot, Clock, ClockAlert } from 'lucide-react';
import type { QueueOperator, RedListItem } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes } from '../../../shared/lib/duration';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { nowCell, whySub } from '../model/redFormat';
import styles from '../SupervisorRedListPage.module.css';

interface RedTableProps {
  rows: readonly RedListItem[];
  operators: ReadonlyMap<string, QueueOperator>;
  selected: ReadonlySet<string>;
  onToggle: (leadId: string) => void;
  /** Qatorning o'zi bosilganda (checkbox emas): avtomatik tanlovni almashtiradi, aks holda — `onToggle`. */
  onPick?: (leadId: string) => void;
  onToggleAll: () => void;
  /** Planshet: qisqa sarlavha, «Hozir» ustuni yashirin (CSS). */
  compact: boolean;
}

/** Qizil ro'yxat jadvali (eng uzoq kutgani tepada): tanlash, lid, nega qizil, kutmoqda, hozir. */
export function RedTable({ rows, operators, selected, onToggle, onPick = onToggle, onToggleAll, compact }: RedTableProps) {
  const { t } = useTranslation();
  const picked = rows.filter((row) => selected.has(row.leadId)).length;
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table} data-testid="red-table">
        <caption className={styles.visuallyHidden}>{t(compact ? 'rl.captionShort' : 'rl.caption')}</caption>
        <thead>
          <tr>
            <th scope="col" data-col="check">
              <label className={styles.checkLabel}>
                <CheckBox
                  aria-label={t('rl.sel.all')}
                  checked={rows.length > 0 && picked === rows.length}
                  indeterminate={picked > 0 && picked < rows.length}
                  onChange={onToggleAll}
                />
              </label>
            </th>
            <th scope="col">{t('rl.col.lead')}</th>
            <th scope="col">{t('rl.col.why')}</th>
            <th scope="col" data-col="wait" data-align="right">{t('rl.col.wait')}</th>
            <th scope="col" data-col="now">{t('rl.col.now')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const checked = selected.has(row.leadId);
            const now = nowCell(t, row, operators);
            return (
              <tr key={row.leadId} data-selected={checked || undefined} data-testid="red-row" onClick={(event) => { if (!(event.target as HTMLElement).closest('label')) onPick(row.leadId); }}>
                <td data-col="check">
                  <label className={styles.checkLabel}>
                    <CheckBox aria-label={t('rl.sel.one', { id: leadNumber(row.leadId) })} checked={checked} onChange={() => onToggle(row.leadId)} />
                  </label>
                </td>
                <td>
                  <span className={styles.cellStack}>
                    <span className={styles.cellMain}>{leadNumber(row.leadId)} · {row.customerName}</span>
                    <span className={styles.cellSub}>{row.productName}</span>
                  </span>
                </td>
                <td>
                  <span className={styles.cellStack} data-badge>
                    {row.reason === 'NEW_WAITING'
                      ? <Badge tone="info" icon={CircleDot}>{t('rl.why.new')}</Badge>
                      : <Badge tone="warning" icon={Clock}>{t('rl.why.overdue')}</Badge>}
                    <span className={styles.cellSub}>{whySub(t, row, operators)}</span>
                  </span>
                </td>
                <td data-col="wait" data-align="right">
                  <span className={styles.wait}><ClockAlert aria-hidden />{t('rl.minutes', { duration: formatMinutes(t, row.waitingMinutes) })}</span>
                </td>
                <td data-col="now">
                  <span className={styles.cellStack}>
                    <span className={styles.cellMain}>{now.main}</span>
                    {now.sub ? <span className={styles.cellSub}>{now.sub}</span> : null}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Yuklanmoqda: sarlavhalar va kulrang chiziqlar (nazoratchi-qizil.holatlar «Yuklanmoqda»). */
export function RedTableSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>{t('rl.captionLoading')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('rl.col.lead')}</th>
            <th scope="col">{t('rl.col.why')}</th>
            <th scope="col" data-col="wait" data-align="right">{t('rl.col.wait')}</th>
            <th scope="col" data-col="now">{t('rl.col.now')}</th>
          </tr>
        </thead>
        <tbody aria-busy="true">
          {[0, 1, 2, 3].map((row) => (
            <tr key={row}>
              <td><span className={styles.cellStack} data-badge><span className={styles.bone} style={{ width: 120 }} /><span className={styles.bone} style={{ width: 90 }} /></span></td>
              <td><span className={styles.cellStack} data-badge><span className={styles.boneBadge} /><span className={styles.bone} style={{ width: 100 }} /></span></td>
              <td data-col="wait" data-align="right"><span className={styles.bone} style={{ width: 60, marginLeft: 'auto' }} /></td>
              <td data-col="now"><span className={styles.cellStack} data-badge><span className={styles.bone} style={{ width: 130 }} /><span className={styles.bone} style={{ width: 78 }} /></span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
