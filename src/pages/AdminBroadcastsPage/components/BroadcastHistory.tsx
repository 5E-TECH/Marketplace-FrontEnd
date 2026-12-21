import { CircleCheck, CircleX, Clock, Copy, Loader2, Megaphone, ScrollText } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useBroadcastsQuery } from '../../../features/broadcasts/api/broadcastApi';
import { isInProgress, sentPercent } from '../../../features/broadcasts/lib/broadcastRules';
import { audienceText, channelsText } from '../../../features/broadcasts/lib/broadcastText';
import type { Broadcast, BroadcastStatus } from '../../../features/broadcasts/model/broadcastTypes';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { Pager } from '../../../shared/ui/Pager/Pager';
import list from '../../AdminSellersPage/AdminSellersPage.module.css';
import styles from '../AdminBroadcastsPage.module.css';

const PAGE_SIZE = 20;

const STATUS_ICON: Record<BroadcastStatus, typeof Clock> = { QUEUED: Clock, SENDING: Loader2, DONE: CircleCheck, FAILED: CircleX };

interface HistoryProps {
  phone: boolean;
  categoryName: (id: string) => string | undefined;
  /** Superadmin: tarixdagi xabar nusxasini formaga olish (xato bo'lganini qayta yuborish uchun). */
  onReuse: ((broadcast: Broadcast) => void) | null;
}

function StatusChip({ status }: { status: BroadcastStatus }) {
  const { t } = useTranslation();
  const Icon = STATUS_ICON[status];
  return <span className={styles.status} data-status={status}><Icon aria-hidden className={status === 'SENDING' ? styles.spin : undefined} />{t(`bc.status.${status}`)}</span>;
}

/** Yuborildi soni: «40 / 142» + jarayonda chiziq; tugagan, lekin hammasiga ketmagan — nechtasi o'tkazib yuborilgani. */
function SentCell({ item }: { item: Broadcast }) {
  const { t } = useTranslation();
  const skipped = item.status === 'DONE' ? item.recipientsCount - item.sentCount : 0;
  return (
    <>
      <span className={styles.sent}>{t('bc.hist.sentOf', { sent: item.sentCount, total: item.recipientsCount })}</span>
      {isInProgress(item.status) ? <span className={styles.progress} aria-hidden><span style={{ width: `${sentPercent(item.sentCount, item.recipientsCount)}%` }} /></span> : null}
      {skipped > 0 ? <span className={styles.sentNote}>{t('bc.hist.skipped', { count: skipped })}</span> : null}
    </>
  );
}

/**
 * Tarix (admin-ommaviy-xabarlar: «tarix bo‘sh; yuborilmoqda; yuborildi; xato»): `GET /admin/broadcasts`, yangisi tepada,
 * 20 tadan. Yuborilayotgan xabar bo'lsa — har 5 soniyada yangilanadi. Qator bosilsa — tafsilot oynasi.
 */
export function BroadcastHistory({ phone, categoryName, onReuse }: HistoryProps) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Broadcast | null>(null);
  const query = useBroadcastsQuery(page, PAGE_SIZE);
  const data = query.data;
  const items = data?.items ?? [];
  const sending = items.some((item) => isInProgress(item.status));

  const body = (): ReactNode => {
    if (query.isError && !data) {
      return <FraudErrorBlock title={t('bc.hist.error')} text={t('bc.hist.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="broadcast-history-error" />;
    }
    if (!data) return <div className={list.loading} role="status" aria-label={t('bc.hist.loading')}><span /><span /><span /></div>;
    if (!items.length) {
      return (
        <div className={list.emptyState} data-testid="broadcast-history-empty">
          <span className={list.emptyStateIcon} aria-hidden><Megaphone /></span>
          <h3>{t('bc.hist.emptyTitle')}</h3>
          <p>{t('bc.hist.emptyText')}</p>
        </div>
      );
    }
    const pager = <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} totalLabel={t('bc.hist.pager', { total: data.total })} compact={phone} />;
    if (phone) {
      return (
        <>
          <ul className={list.cards} data-testid="broadcast-history-cards">
            {items.map((item) => (
              <li key={item.id} data-testid="broadcast-row" data-status={item.status}>
                <button type="button" className={styles.cardButton} onClick={() => setOpen(item)}>
                  <span className={list.cardTop}>
                    <span className={styles.cardTitle}>{item.title}</span>
                    <StatusChip status={item.status} />
                  </span>
                  <span className={list.cardStats}>{audienceText(item, categoryName, t)}</span>
                  <span className={list.cardBottom}>
                    <span>{tashkentDateTime(item.createdAt)} · {channelsText(item.channels, t)}</span>
                    <span><SentCell item={item} /></span>
                  </span>
                  {item.status === 'FAILED' && item.lastError ? <span className={styles.errorNote}>{item.lastError}</span> : null}
                </button>
              </li>
            ))}
          </ul>
          {pager}
        </>
      );
    }
    return (
      <>
        <div className={list.tableWrap}>
          <table className={list.table} data-testid="broadcast-history-table">
            <thead>
              <tr>
                <th scope="col">{t('bc.hist.col.message')}</th>
                <th scope="col">{t('bc.hist.col.segment')}</th>
                <th scope="col" className={styles.channelsCol}>{t('bc.hist.col.channels')}</th>
                <th scope="col" data-num>{t('bc.hist.col.sent')}</th>
                <th scope="col">{t('bc.hist.col.status')}</th>
                <th scope="col" className={styles.dateCol}>{t('bc.hist.col.date')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className={list.row} onClick={() => setOpen(item)} data-testid="broadcast-row" data-status={item.status}>
                  <td className={styles.messageCell}>
                    <button type="button" className={styles.rowButton} onClick={(event) => { event.stopPropagation(); setOpen(item); }} aria-label={t('bc.hist.open', { title: item.title })}>
                      <span className={styles.messageTitle}>{item.title}</span>
                      <span className={styles.messageSub}>{item.offer ? t('bc.hist.offer', { name: item.offer.name }) : item.body}</span>
                      <span className={styles.messageDate}>{tashkentDateTime(item.createdAt)}</span>
                    </button>
                  </td>
                  <td className={styles.segmentCell}>
                    {audienceText(item, categoryName, t)}
                    <small className={styles.segmentChannels}>{channelsText(item.channels, t)}</small>
                  </td>
                  <td className={styles.channelsCol}>{channelsText(item.channels, t)}</td>
                  <td data-num><SentCell item={item} /></td>
                  <td>
                    <StatusChip status={item.status} />
                    {item.status === 'FAILED' && item.lastError ? <span className={styles.errorNote} title={item.lastError}>{item.lastError}</span> : null}
                  </td>
                  <td className={`${styles.dateCell} ${styles.dateCol}`}>
                    {tashkentDateTime(item.createdAt)}
                    {item.finishedAt ? <small>{t('bc.hist.finished', { time: tashkentDateTime(item.finishedAt) })}</small> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </>
    );
  };

  return (
    <section className={list.panel} aria-labelledby="broadcast-history-title" data-testid="broadcast-history">
      <div className={list.panelHead}>
        <div className={list.panelTitle}>
          <h2 id="broadcast-history-title">{data ? t('bc.hist.titleCount', { count: data.total }) : t('bc.hist.title')}</h2>
          <p>{sending ? t('bc.hist.subSending') : t('bc.hist.sub')}</p>
        </div>
      </div>
      {body()}
      {open ? <DetailDialog item={open} categoryName={categoryName} onReuse={onReuse} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

function DetailDialog({ item, categoryName, onReuse, onClose }: { item: Broadcast; categoryName: (id: string) => string | undefined; onReuse: HistoryProps['onReuse']; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      title={item.title}
      description={t('bc.detail.created', { time: tashkentDateTime(item.createdAt) })}
      icon={<ScrollText />}
      tone="neutral"
      width={560}
      onClose={onClose}
      testId="broadcast-detail"
      footer={
        <>
          <DialogCancel onClick={onClose}>{t('bc.detail.close')}</DialogCancel>
          {onReuse ? <DialogPrimary shortcut={false} icon={<Copy aria-hidden />} onClick={() => { onReuse(item); onClose(); }}>{t('bc.detail.reuse')}</DialogPrimary> : null}
        </>
      }
    >
      <p className={styles.detailBody}>{item.body}</p>
      <dl className={`${styles.summary} ${styles.detailMeta}`}>
        <div><dt>{t('bc.confirm.segment')}</dt><dd>{audienceText(item, categoryName, t)}</dd></div>
        <div><dt>{t('bc.confirm.offer')}</dt><dd>{item.offer ? item.offer.name : t('bc.field.offerNone')}</dd></div>
        <div><dt>{t('bc.confirm.channels')}</dt><dd>{channelsText(item.channels, t)}</dd></div>
        <div><dt>{t('bc.hist.col.status')}</dt><dd><StatusChip status={item.status} /></dd></div>
        <div><dt>{t('bc.hist.col.sent')}</dt><dd><SentCell item={item} /></dd></div>
        {item.finishedAt ? <div><dt>{t('bc.detail.finished')}</dt><dd>{tashkentDateTime(item.finishedAt)}</dd></div> : null}
        {item.lastError ? <div><dt>{t('bc.detail.error')}</dt><dd>{item.lastError}</dd></div> : null}
      </dl>
    </Dialog>
  );
}
