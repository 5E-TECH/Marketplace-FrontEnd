import { ChevronRight, CircleCheck, CircleX, Clock, PackageOpen, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { rowsOfTab, tabCounts, type ReturnRow, type ReturnTab } from '../../../features/returns/lib/returnRules';
import type { ReceiptsDay } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseReturnsPage.module.css';
import { NoticeBox } from './ScanNotice';
import { useReasonText } from './useReasonText';

const TABS: readonly ReturnTab[] = ['all', 'unsorted', 'sellable', 'defective'];

interface ReturnsListProps {
  rows: readonly ReturnRow[];
  receipts: ReceiptsDay | null;
  currentId: string | null;
  receiving: boolean;
  now: number;
  onOpen: (orderId: string) => void;
  phone: boolean;
}

/**
 * «Bugun qaytgan posilkalar» (ombor-qaytganlar): saralanmaganlar tepada, kun oxiri o'tganlari — qizil va ro'yxat
 * boshida (OMB-6, FE-18 TC3); hammasi saralansa — kun yakuni. Telefonda — qatorlar kartochka.
 */
export function ReturnsList({ rows, receipts, currentId, receiving, now, onOpen, phone }: ReturnsListProps) {
  const { t } = useTranslation();
  const reason = useReasonText();
  const counts = tabCounts(rows);
  const overdue = rows.filter((row) => row.overdue).length;
  const [tab, setTab] = useState<ReturnTab | null>(null);
  const active = tab ?? (overdue ? 'unsorted' : 'all');
  const visible = rowsOfTab(rows, active);
  const today = tashkentDate(now);
  const visits = (receipts?.items ?? []).filter((item) => item.status === 'DONE' || item.status === 'SHORT');
  const times = visits.map((item) => tashkentClock(Date.parse(item.arrivedAt)));
  const atCourier = receipts?.atCourier ?? 0;
  const allSorted = rows.length > 0 && counts.unsorted === 0;

  const when = (iso: string | null) => {
    if (!iso) return '—';
    const time = Date.parse(iso);
    return tashkentDate(time) === today ? tashkentClock(time) : `${tashkentDay(time).slice(0, 5)}, ${tashkentClock(time)}`;
  };
  const sub = [
    rows.length ? t('rtn.list.subReturned', { count: rows.length }) : null,
    times.length ? t('rtn.list.subVisits', { times: times.join(t('rtn.confirm.and')) }) : null,
    receiving ? t('rtn.list.subReceiving') : atCourier ? t('rtn.list.subCourier', { count: atCourier }) : null,
  ].filter(Boolean).join(' ');

  const gradeChip = (row: ReturnRow) => {
    if (row.kind === 'UNSORTED') return row.overdue ? <Badge tone="danger" icon={TriangleAlert}>{t('rtn.grade.overdue')}</Badge> : <Badge tone="warning" icon={Clock}>{t('rtn.grade.unsorted')}</Badge>;
    if (row.kind === 'DEFECTIVE') return <Badge tone="danger" icon={CircleX}>{t('rtn.grade.defective')}</Badge>;
    return <Badge tone="success" icon={CircleCheck}>{t('rtn.grade.sellable')}</Badge>;
  };
  const gradeNote = (row: ReturnRow) => {
    if (!row.graded) return null;
    return row.kind === 'DEFECTIVE' ? t('rtn.list.act', { act: row.graded.defectAct ?? '—' }) : row.graded.cell ? t('rtn.list.backCell', { cell: row.graded.cell }) : t('rtn.list.back');
  };
  const action = (row: ReturnRow, compact: boolean) => {
    if (row.kind !== 'UNSORTED' || receiving) return null;
    if (row.orderId === currentId) return <span className={styles.openHere}>{t('rtn.list.openHere')}</span>;
    return compact
      ? <button type="button" className={styles.chevron} aria-label={t('rtn.list.openAria', { id: leadNumber(row.orderId) })} onClick={() => onOpen(row.orderId)}><ChevronRight aria-hidden /></button>
      : <button type="button" className={shared.secondary} aria-label={t('rtn.list.openAria', { id: leadNumber(row.orderId) })} onClick={() => onOpen(row.orderId)}>{t('rtn.list.open')}</button>;
  };

  return (
    <section className={shared.card} aria-labelledby="returns-list" data-testid="returns-list">
      <div className={shared.cardHead}>
        <div className={shared.cardTitle}>
          <h2 id="returns-list">
            {allSorted ? t('rtn.list.dayEndTitle', { date: tashkentDay(now) }) : rows.length ? t('rtn.list.title', { count: counts.unsorted }) : t('rtn.list.emptyHead')}
          </h2>
          <span>{allSorted ? t('rtn.list.dayEndSub', { count: rows.length, visits: visits.length }) : rows.length ? sub : t('rtn.list.emptySub', { date: tashkentDay(now) })}</span>
        </div>
      </div>
      {!rows.length ? (
        <div className={styles.emptyBlock} data-testid="returns-empty">
          <span className={shared.iconCircle}><PackageOpen aria-hidden /></span>
          <p><strong>{t('rtn.list.emptyTitle')}</strong>{t('rtn.list.emptyText')}</p>
        </div>
      ) : (
        <>
          {overdue ? (
            <NoticeBox tone="danger" icon={<TriangleAlert aria-hidden />} title={t('rtn.list.overdueTitle', { count: overdue })} role="alert" testId="returns-overdue">
              {t('rtn.list.overdueText')} <span className={styles.placeholder}>{t('rtn.list.hourTbd')}</span>. {t('rtn.list.overdueWho')} <span className={styles.placeholder}>{t('rtn.list.whoTbd')}</span>. {t('rtn.list.overdueTomorrow')}
            </NoticeBox>
          ) : allSorted ? (
            <>
              <NoticeBox tone="success" icon={<CircleCheck aria-hidden />} title={t('rtn.list.dayEndOk')} role="status" testId="returns-day-end">
                {t('rtn.list.dayEndText')} <span className={styles.placeholder}>{t('rtn.list.hourTbd')}</span>.
              </NoticeBox>
              <div className={styles.dayEnd}>
                <div><span>{t('rtn.list.returned')}</span><strong>{t('rtn.list.parcels', { count: rows.length })}</strong><span>{visits.length ? t('rtn.list.visitIds', { count: visits.length, ids: visits.map((item) => item.id).join(', ') }) : '—'}</span></div>
                <div><span>{t('rtn.grade.sellable')}</span><strong>{counts.sellable}</strong><span>{t('rtn.list.back')}</span></div>
                <div><span>{t('rtn.grade.defective')}</span><strong>{counts.defective}</strong><span>{rows.filter((row) => row.graded?.defectAct).map((row) => row.graded?.defectAct).join(', ') || '—'}</span></div>
                <div><span>{t('rtn.list.atCourier')}</span><strong>{atCourier}</strong><span>{t('rtn.list.awaiting')}</span></div>
              </div>
            </>
          ) : (
            <NoticeBox tone="warning" icon={<TriangleAlert aria-hidden />} title={t('rtn.list.ruleTitle')} role="note">
              {receiving ? t('rtn.list.ruleReceiving') : <>{t('rtn.list.ruleText')} (<span className={styles.placeholder}>{t('rtn.list.hourTbd')}</span>) {t('rtn.list.ruleText2')}</>}
            </NoticeBox>
          )}
          <div className={styles.tabsScroll}>
            <div className={shared.pills} role="tablist" aria-label={t('rtn.list.tabsAria')}>
              {TABS.map((key) => (
                <button key={key} type="button" role="tab" className={shared.pill} aria-selected={active === key} onClick={() => setTab(key)}>
                  {t(`rtn.tab.${key}`)}<span className={shared.pillCount}>{counts[key]}</span>
                </button>
              ))}
            </div>
          </div>
          {phone ? (
            <ul className={styles.rows} aria-label={t('rtn.list.tableAria')}>
              {visible.map((row) => (
                <li key={row.orderId} data-selected={row.orderId === currentId ? '' : undefined} data-overdue={row.overdue ? '' : undefined} data-testid="returns-row">
                  <div className={styles.rowTop}><strong>{leadNumber(row.orderId)}</strong>{gradeChip(row)}</div>
                  <span className={styles.rowName}>{row.productName}</span>
                  <span className={styles.rowMeta}>{[reason(row, ' · '), gradeNote(row)].filter(Boolean).join(' · ')}</span>
                  <div className={styles.rowFoot}>
                    <span>{[t('rtn.list.came', { time: when(row.arrivedAt) }), row.receiptId].filter(Boolean).join(' · ')}</span>
                    <span>{row.graded ? `${row.graded.inspectedBy ?? '—'} · ${tashkentClock(Date.parse(row.graded.inspectedAt))}` : null}{action(row, true)}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className={shared.scroll}>
              <table className={`${shared.table} ${styles.table}`} aria-label={t('rtn.list.tableAria')}>
                <thead>
                  <tr>
                    <th><span className={styles.wideOnly}>{t('rtn.col.order')}</span><span className={styles.narrowOnly}>{t('rtn.col.orderCame')}</span></th>
                    <th>{t('rtn.col.product')}</th>
                    <th data-wide>{t('rtn.col.came')}</th>
                    <th>{t('rtn.col.grade')}</th>
                    <th data-wide>{t('rtn.col.by')}</th>
                    <th style={{ textAlign: 'right' }}><span className={shared.visuallyHidden}>{t('rtn.col.action')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const mark = { 'data-selected': row.orderId === currentId ? '' : undefined, 'data-overdue': row.overdue ? '' : undefined };
                    return (
                      <tr key={row.orderId} data-testid="returns-row">
                        <td {...mark}>
                          <span className={shared.stack}>
                            <span className={styles.rowNumber}>{leadNumber(row.orderId)}</span>
                            <span className={styles.narrowOnly}>{[when(row.arrivedAt), row.receiptId].filter(Boolean).join(' · ')}</span>
                          </span>
                        </td>
                        <td {...mark}><span className={styles.product}><span>{row.productName}</span><span>{reason(row, ' · ')}</span></span></td>
                        <td {...mark} data-wide><span className={shared.stack}><span>{when(row.arrivedAt)}</span>{row.receiptId ? <span>{row.receiptId}</span> : null}</span></td>
                        <td {...mark}><span className={styles.gradeCell}>{gradeChip(row)}{gradeNote(row) ? <span>{gradeNote(row)}</span> : null}</span></td>
                        <td {...mark} data-wide>
                          {row.graded ? <span className={shared.stack}><span>{row.graded.inspectedBy ?? '—'}</span><span>{tashkentClock(Date.parse(row.graded.inspectedAt))}</span></span> : <span className={shared.muted}>—</span>}
                        </td>
                        <td {...mark} style={{ textAlign: 'right' }}>
                          <span className={styles.wideOnly}>{action(row, false)}</span>
                          <span className={styles.narrowOnly}>{action(row, true)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!visible.length ? <p className={shared.empty}>{t('rtn.list.tabEmpty')}</p> : null}
        </>
      )}
    </section>
  );
}
