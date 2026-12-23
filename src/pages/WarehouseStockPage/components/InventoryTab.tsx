import type { UseQueryResult } from '@tanstack/react-query';
import { ChevronRight, CircleAlert, ClipboardList, ServerOff } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCountsQuery } from '../../../features/inventoryCount/api/inventoryCountQueries';
import { displayStatus, formatPercent, THRESHOLD_PERCENT } from '../../../features/inventoryCount/lib/countDifference';
import { COUNT_STATUSES, type CountPage, type CountStatus, type InventoryCount, type Maybe } from '../../../features/inventoryCount/model/inventoryCountTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { isoToDots } from '../../../shared/ui/DateInput/dateInput';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import styles from '../WarehouseStockPage.module.css';

const PAGE_SIZE = 20;
/** Omborchi ro‘yxatidagi chiplar: bekor qilinganlar «Hammasi» ichida. */
const CHIPS = COUNT_STATUSES.filter((status) => status !== 'CANCELLED');

const countPath = (count: Pick<InventoryCount, 'id'>) => `/warehouse/stock/inventory/${encodeURIComponent(count.id)}`;

interface InventoryTabProps {
  /** Ro‘yxat (sahifa tablari soni ham shundan) — sahifa o‘zi so‘raydi, yorliq faqat ko‘rsatadi. */
  summary: UseQueryResult<Maybe<CountPage>>;
  phone: boolean;
}

/**
 * «Inventarizatsiya» (ombor-inventarizatsiya №218, OMB-7): oylik to‘liq va kunlik tanlab sanash vazifalari. Holatlar —
 * rejalashtirilgan, sanalmoqda, farq > 0,5%, yakunlandi. Server yo‘li yo‘q — halol bo‘sh holat (soxta ma'lumot yo‘q).
 */
export function InventoryTab({ summary, phone }: InventoryTabProps) {
  const { t, language } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<CountStatus | ''>('');
  const [page, setPage] = useState(1);
  const filtered = Boolean(status) || page > 1;
  const list = useCountsQuery({ page, limit: PAGE_SIZE, ...(status ? { status } : {}) }, filtered && summary.data?.available !== false);
  const review = useCountsQuery({ page: 1, limit: PAGE_SIZE, status: 'REVIEW' }, summary.data?.available === true && (summary.data.data.counts?.OVER_THRESHOLD ?? 0) > 0);
  const current = filtered ? list : summary;

  if (summary.isError && !summary.data) return <LoadError error={summary.error} onRetry={() => void summary.refetch()} />;
  if (summary.data?.available === false) {
    return (
      <section className={styles.card} data-testid="inventory-missing">
        <div className={styles.emptyBlock}>
          <span aria-hidden><ServerOff /></span>
          <strong>{t('ivc.missing.title')}</strong>
          <p>{t('ivc.missing.text')}</p>
        </div>
      </section>
    );
  }

  const counts = summary.data?.available ? summary.data.data.counts : null;
  const allTotal = summary.data?.available ? summary.data.data.total : 0;
  const items = current.data?.available ? current.data.data.items : [];
  const total = current.data?.available ? current.data.data.total : 0;
  const totalPages = current.data?.available ? current.data.data.totalPages : 1;
  const firstOf = (code: CountStatus) => (summary.data?.available ? summary.data.data.items.filter((item) => item.status === code) : []);
  const nearest = firstOf('PLANNED').map((item) => item.plannedFor).sort()[0];
  const over = (review.data?.available ? review.data.data.items : []).filter((item) => item.summary.overThreshold);
  const threshold = formatPercent(THRESHOLD_PERCENT, language);

  const kpis: { key: string; label: string; value: number; sub: string; tone?: string }[] = counts ? [
    { key: 'planned', label: t('status.inventoryCount.PLANNED'), value: counts.PLANNED, sub: nearest ? t('ivc.kpi.plannedSub', { date: isoToDots(nearest) }) : t('ivc.kpi.none') },
    { key: 'counting', label: t('status.inventoryCount.COUNTING'), value: counts.COUNTING, tone: counts.COUNTING ? 'warning' : undefined, sub: counts.COUNTING ? t('ivc.kpi.countingSub') : t('ivc.kpi.none') },
    {
      key: 'over', label: t('status.inventoryCount.OVER_THRESHOLD'), value: counts.OVER_THRESHOLD, tone: counts.OVER_THRESHOLD ? 'danger' : undefined,
      sub: counts.REVIEW > counts.OVER_THRESHOLD ? t('ivc.kpi.reviewSub', { count: counts.REVIEW - counts.OVER_THRESHOLD }) : counts.OVER_THRESHOLD ? t('ivc.kpi.overSub') : t('ivc.kpi.none'),
    },
    { key: 'completed', label: t('status.inventoryCount.COMPLETED'), value: counts.COMPLETED, sub: t('ivc.kpi.completedSub') },
  ] : [];

  const action = (count: InventoryCount) => {
    const key = count.status === 'PLANNED' ? 'ivc.action.start' : count.status === 'COUNTING' ? 'ivc.action.continue' : 'ivc.action.open';
    const primary = count.status === 'PLANNED' || count.status === 'COUNTING';
    return (
      <Link className={primary ? styles.primaryLink : styles.secondary} to={countPath(count)} onClick={(event) => event.stopPropagation()} data-testid="count-action">
        {t(key)}{primary ? null : <ChevronRight aria-hidden />}
      </Link>
    );
  };
  const percent = (count: InventoryCount) => {
    if (count.status === 'PLANNED' || count.status === 'COUNTING' || count.summary.percent === null) {
      return <span className={styles.sub}>{count.status === 'PLANNED' || count.status === 'COUNTING' ? t('ivc.blind') : '—'}</span>;
    }
    const text = formatPercent(count.summary.percent, language, count.summary.overThreshold);
    return <span className={count.summary.overThreshold ? styles.danger : undefined}>{text}</span>;
  };
  const badge = (count: InventoryCount) => <StatusBadge family="inventoryCount" code={displayStatus(count.status, count.summary.overThreshold)} />;
  const typeLine = (count: InventoryCount) => `${t(`ivc.type.${count.type}`)} · ${t(`ivc.source.${count.source}`)}`;

  return (
    <>
      <div className={styles.rules} data-testid="inventory-rules">
        <div><strong>{t('ivc.rule.full')}</strong><span>{t('ivc.rule.fullText')}</span></div>
        <div><strong>{t('ivc.rule.sample')}</strong><span>{t('ivc.rule.sampleText')}</span></div>
        <div><strong className={styles.danger}>&gt; {threshold}</strong><span>{t('ivc.rule.thresholdText')}</span></div>
      </div>
      {kpis.length ? (
        <div className={styles.kpis}>
          {kpis.map((kpi) => (
            <div key={kpi.key} className={styles.kpi} data-kpi={kpi.key}>
              <span className={styles.kpiLabel}>{kpi.label}</span>
              <span className={styles.kpiValue} data-tone={kpi.tone}>{kpi.value}</span>
              <span className={styles.kpiSub}>{kpi.sub}</span>
            </div>
          ))}
        </div>
      ) : null}

      {over.length ? (
        <div className={styles.banner} data-tone="danger" role="note" data-testid="inventory-over">
          <div className={styles.bannerBody}>
            <CircleAlert aria-hidden />
            <div>
              <p className={styles.bannerTitle}>{t('ivc.banner.overTitle', { number: over[0].number, percent: formatPercent(over[0].summary.percent ?? 0, language, true) })}</p>
              <p>{t('ivc.banner.overText')}{over.length > 1 ? ` ${t('ivc.banner.overMore', { count: over.length - 1 })}` : ''}</p>
            </div>
          </div>
          <Link className={styles.bannerLink} to={countPath(over[0])}>{over[0].number}<ChevronRight aria-hidden /></Link>
        </div>
      ) : null}

      <section className={styles.card} data-testid="inventory-list">
        <div className={styles.cardHead}>
          <h2>{t('ivc.list.title')}</h2>
          {current.data?.available ? <span>{t('ivc.list.sub', { count: total })}</span> : null}
        </div>
        <div className={styles.tabs} role="tablist" aria-label={t('ivc.list.aria')}>
          {(['', ...CHIPS] as const).map((key) => (
            <button key={key || 'ALL'} type="button" role="tab" className={styles.tab} aria-selected={status === key} onClick={() => { setStatus(key); setPage(1); }}>
              {key ? t(`status.inventoryCount.${key}`) : t('ivc.list.all')}
              {counts ? <span className={styles.count}>{key ? counts[key] : allTotal}</span> : null}
            </button>
          ))}
        </div>
        {current.isError && !current.data ? <LoadError error={current.error} onRetry={() => void current.refetch()} /> : !items.length && !current.isPending ? (
          status ? <p className={styles.empty}>{t('ivc.list.empty')}</p> : (
            <div className={styles.emptyBlock}>
              <span aria-hidden><ClipboardList /></span>
              <strong>{t('ivc.empty.title')}</strong>
              <p>{t('ivc.empty.text')}</p>
            </div>
          )
        ) : phone ? (
          <ul className={styles.skuCards}>
            {items.map((count) => (
              <li key={count.id} data-count={count.number} onClick={() => void navigate(countPath(count))}>
                <span className={styles.cardLine}>
                  <span className={styles.stack}>
                    <span className={styles.strong}>{count.number}</span>
                    <span className={styles.sub}>{typeLine(count)} · {isoToDots(count.plannedFor)}</span>
                  </span>
                  {badge(count)}
                </span>
                <span className={styles.cardLine}>
                  <span className={styles.sub}>{t('ivc.col.progress')}: <strong className={styles.medium}>{t('ivc.progressValue', { counted: count.summary.counted, lines: count.summary.lines })}</strong> · {t('ivc.col.percent')}: {percent(count)}</span>
                  {action(count)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t('ivc.col.task')}</th>
                  <th>{t('ivc.col.planned')}</th>
                  <th>{t('ivc.col.status')}</th>
                  <th className={styles.num}>{t('ivc.col.progress')}</th>
                  <th className={styles.num}>{t('ivc.col.percent')}</th>
                  <th className={styles.actions}><span className={styles.visuallyHidden}>{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((count) => (
                  <tr key={count.id} data-count={count.number} data-link onClick={() => void navigate(countPath(count))}>
                    <td>
                      <span className={styles.stack}>
                        <span className={styles.strong}>{count.number}</span>
                        <span className={styles.sub}>{typeLine(count)}</span>
                      </span>
                    </td>
                    <td>{isoToDots(count.plannedFor)}</td>
                    <td>{badge(count)}</td>
                    <td className={styles.num}>{t('ivc.progressValue', { counted: count.summary.counted, lines: count.summary.lines })}</td>
                    <td className={styles.num}>{percent(count)}</td>
                    <td className={styles.rowAction}>{action(count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {totalPages > 1 ? (
          <div className={styles.pager}>
            <button type="button" className={styles.secondary} disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('ivc.prev')}</button>
            <span>{t('ivc.pager', { page, pages: totalPages })}</span>
            <button type="button" className={styles.secondary} disabled={page >= totalPages} onClick={() => setPage(page + 1)}>{t('ivc.next')}</button>
          </div>
        ) : null}
      </section>
    </>
  );
}
