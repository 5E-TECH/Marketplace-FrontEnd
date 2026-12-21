import type { UseQueryResult } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight, CircleCheck, Clock, MapPinOff, Pencil, RotateCcw, Search, UserRoundSearch } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useRegionTree } from '../../address/api/regionsQueries';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { dayTime, shortTime } from '../../../shared/lib/dayTime';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { PAGE_SIZES } from '../../../shared/ui/Pager/pagerItems';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { customerPlace, problemDetail, problemRows } from '../lib/problemOrderView';
import { PROBLEM_REASONS, type ProblemOrder, type ProblemOrdersPage, type ProblemReason } from '../model/problemOrderTypes';
import { ResolveProblemDialog } from './ResolveProblemDialog';
import styles from './ProblemOrders.module.css';

interface ProblemOrdersProps {
  phone: boolean;
  now: number;
  reason: ProblemReason | null;
  page: number;
  size: number;
  list: UseQueryResult<ProblemOrdersPage>;
  orderHref: (orderId: string) => string;
  leadHref: (leadId: string) => string;
  onReason: (reason: ProblemReason | null) => void;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  /** Telefon: «Yana N ta» (sahifada ko'pi bilan 100 qator); yo'q bo'lsa — hammasi ko'rsatilgan. */
  onMore: (() => void) | null;
  moreCount: number;
}

const ICONS: Record<ProblemReason, ReactNode> = {
  STALE_STATUS: <Clock />,
  ADDRESS_INVALID: <MapPinOff />,
  CUSTOMER_REASKED: <UserRoundSearch />,
};

/**
 * «Muammoli» tabi (FE-74, TZ BUY-7; backend BE-96): sabab segmenti (Hammasi · 3 kundan ortiq · Manzil noto'g'ri ·
 * Qayta so'ragan) va qatorlar — eng eski muammo tepada. Qatorda: muammo (sabab, qachondan, tafsilot), buyurtma (kartaga
 * havola, holat), amallar — «Manzilni tuzatish» (buyurtma kartasida) va «Hal qilindi» (izohli oyna, qator ro'yxatdan chiqadi).
 */
export function ProblemOrders({ phone, now, reason, page, size, list, orderHref, leadHref, onReason, onPage, onPageSize, onMore, moreCount }: ProblemOrdersProps) {
  const { t } = useTranslation();
  const regions = useRegionTree();
  const [resolving, setResolving] = useState<ProblemOrder | null>(null);
  const data = list.data;
  const counts = data?.counts ?? null;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const allRows = problemRows(counts);
  const loading = list.isPending;
  const failed = list.isError && !data;
  const reasonTab = (key: ProblemReason | null) => t(key ? `prb.tab.${key}` : 'prb.tab.ALL');
  const placeOf = (row: ProblemOrder) => customerPlace(row.customer, regions.data ?? []);

  const tabs = (
    <div className={styles.reasons} role="tablist" aria-label={t('prb.reasons')}>
      {([null, ...PROBLEM_REASONS] as const).map((key) => {
        const count = counts ? (key ? counts[key] : allRows) : null;
        return (
          <button key={key ?? 'ALL'} type="button" role="tab" className={styles.reason} aria-selected={reason === key} onClick={() => onReason(key)}>
            {reasonTab(key)}
            {count !== null ? <span className={styles.count} data-alert={count > 0 && key !== null ? true : undefined}>{count}</span> : null}
          </button>
        );
      })}
    </div>
  );

  const detailOf = (row: ProblemOrder): ReactNode => {
    if (row.reason === 'STALE_STATUS') {
      return rich(t('prb.stale.detail', { status: t(`status.order.${row.status}`) }), { days: <strong>{t('prb.stale.days', { count: row.daysInStatus })}</strong> });
    }
    if (row.reason === 'CUSTOMER_REASKED') {
      const lead = row.signal.leadId;
      const link = lead ? <Link to={leadHref(lead)} aria-label={t('prb.openLead', { id: leadNumber(lead) })}>{leadNumber(lead)}</Link> : '—';
      return (
        <>
          {rich(t('prb.reasked.detail', { when: dayTime(row.signal.at, t, now, true) }), { lead: link })}
          {row.signalCount > 1 ? ` · ${t('prb.reasked.count', { count: row.signalCount })}` : null}
        </>
      );
    }
    return problemDetail(row, t, now);
  };

  const orderBlock = (row: ProblemOrder) => {
    const place = placeOf(row);
    const name = row.customer.name || '—';
    const meta = [row.customer.phoneMasked, t(`al.source.${row.source}`)].filter(Boolean).join(' · ');
    const status = (
      <span className={styles.statusRow}>
        <StatusBadge family="order" code={row.status} />
        <span>{t('prb.statusSince', { time: shortTime(row.statusSince, now) })}</span>
      </span>
    );
    return phone ? (
      <Link to={orderHref(row.orderId)} className={styles.orderBox} aria-label={t('prb.openOrder', { id: row.orderNumber, name })}>
        <span className={styles.orderTop}><strong>{`${row.orderNumber} · ${name}`}</strong><ChevronRight aria-hidden /></span>
        {place ? <span className={styles.muted}>{place}</span> : null}
        {status}
        <span className={styles.meta}>{meta}</span>
      </Link>
    ) : (
      <div className={styles.order}>
        <span>
          <Link to={orderHref(row.orderId)} aria-label={t('prb.openOrder', { id: row.orderNumber, name })}>{row.orderNumber}</Link>{' · '}<strong>{name}</strong>
          {place ? <span className={styles.muted}>{` · ${place}`}</span> : null}
        </span>
        {status}
        <span className={styles.meta}>{meta}</span>
      </div>
    );
  };

  const rowOf = (row: ProblemOrder) => {
    const reasonText = t(`prb.reason.${row.reason}`);
    return (
      <li key={`${row.orderId}-${row.reason}`} data-testid="problem-row" data-reason={row.reason}>
        <div className={styles.what}>
          <span className={styles.icon} data-reason={row.reason} aria-hidden>{ICONS[row.reason]}</span>
          <div>
            <span>{reasonText}</span>
            <span>{t('prb.since', { when: dayTime(row.problemSince, t, now, true) })}</span>
            <span>{detailOf(row)}</span>
            {row.reason === 'ADDRESS_INVALID' && row.customer.addressLine ? <span className={styles.muted}>{t('prb.address.line', { address: row.customer.addressLine })}</span> : null}
          </div>
        </div>
        {orderBlock(row)}
        <div className={styles.actions}>
          {row.reason === 'ADDRESS_INVALID' ? (
            <Link to={orderHref(row.orderId)} className={styles.secondary} aria-label={t('prb.fixAddressAria', { id: row.orderNumber })}><Pencil aria-hidden />{t('prb.fixAddress')}</Link>
          ) : null}
          <button type="button" className={styles.secondary} aria-label={t('prb.resolveAria', { id: row.orderNumber, reason: reasonText })} onClick={() => setResolving(row)}>
            <Check aria-hidden />
            {t('prb.resolve')}
          </button>
        </div>
      </li>
    );
  };

  const body = loading ? (
    <ul className={styles.list} aria-busy="true">{[0, 1, 2].map((key) => <li key={key} className={styles.skeleton}><span /><span /><span /></li>)}</ul>
  ) : failed ? (
    <LoadError variant="row" error={list.error} onRetry={() => void list.refetch()} title={t('prb.loadError')} />
  ) : items.length ? (
    <ul className={styles.list} aria-label={t('prb.caption', { reason: reasonTab(reason) })}>{items.map(rowOf)}</ul>
  ) : !allRows ? (
    <div className={styles.empty} data-testid="problems-empty">
      <span className={styles.emptyIcon} aria-hidden><CircleCheck /></span>
      <p className={styles.emptyTitle}>{t('prb.empty.title')}</p>
      <p className={styles.emptyText}>{t('prb.empty.text')}</p>
    </div>
  ) : (
    <div className={styles.message} data-testid="problems-empty">
      <span className={styles.messageIcon} aria-hidden><Search /></span>
      <span className={styles.messageText}>
        <span>{t('prb.empty.reasonTitle', { reason: t(reason ? `prb.reason.${reason}` : 'prb.tab.ALL') })}</span>
        <span>{t('prb.empty.reasonText')}</span>
      </span>
      {reason ? <button type="button" className={styles.secondary} onClick={() => onReason(null)}><RotateCcw aria-hidden />{t('prb.empty.all')}</button> : null}
    </div>
  );

  return (
    <div className={styles.root} data-layout={phone ? 'phone' : undefined} data-testid="problem-orders">
      {tabs}
      {body}
      {!loading && !failed && items.length ? (
        phone ? (
          <div className={styles.footer}>
            {onMore ? <button type="button" className={styles.secondary} onClick={onMore}><ChevronDown aria-hidden />{t('prb.more', { count: moreCount })}</button> : null}
            <p className={styles.shown}>{t(onMore ? 'prb.shown' : 'prb.shownAll', { shown: items.length, total })}</p>
          </div>
        ) : (
          <Pager page={page} pageSize={size} total={total} sizes={PAGE_SIZES} totalLabel={t('prb.pagerTotal', { total })} onPage={onPage} onPageSize={onPageSize} />
        )
      ) : null}
      {resolving ? <ResolveProblemDialog row={resolving} detail={problemDetail(resolving, t, now)} place={placeOf(resolving)} onClose={() => setResolving(null)} /> : null}
    </div>
  );
}
