import { CirclePause, CirclePlay, CloudOff, Ellipsis, ExternalLink, FileText, Search, SearchX, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useProductNamesQuery } from '../../features/adminMetrics/api/metricsQueries';
import { isMissing } from '../../features/adminMetrics/model/metricsTypes';
import { FraudErrorBlock } from '../../features/adminFraud/ui/FraudStates';
import { STREAM_CODE } from '../../features/adminSellers/api/sellersApi';
import { useStreamCountsQuery, useStreamsQuery } from '../../features/adminSellers/api/sellersQueries';
import type { SellerStream, StreamView } from '../../features/adminSellers/model/sellerTypes';
import { SellerDialogs, type SellerDialogState } from '../../features/adminSellers/ui/SellerDialogs';
import { SellersSectionTabs } from '../../features/adminSellers/ui/SellersSectionTabs';
import { StreamsCards, StreamsTable, streamResult, type StreamAction } from '../../features/adminSellers/ui/StreamsTable';
import { useUserAccountQuery } from '../../features/staff/api/staffQueries';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { shortPersonName } from '../../shared/lib/personName';
import { Dialog } from '../../shared/ui/Dialog/Dialog';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect, type PillOption } from '../../shared/ui/PillSelect/PillSelect';
import list from '../AdminSellersPage/AdminSellersPage.module.css';
import styles from './AdminSellerPagesPage.module.css';

const PAGE_SIZE = 10;
const VIEWS: readonly StreamView[] = ['ACTIVE', 'STOPPED'];
const VIEW_VIEW: Record<'ALL' | StreamView, { label: TranslationKey; sub: TranslationKey; dot?: 'success' | 'warning' | 'danger' }> = {
  ALL: { label: 'sel.pages.count.ALL', sub: 'sel.pages.count.ALLSub' },
  ACTIVE: { label: 'sel.stream.ACTIVE', sub: 'sel.pages.count.ACTIVESub', dot: 'success' },
  STOPPED: { label: 'sel.stream.STOPPED', sub: 'sel.pages.count.STOPPEDSub', dot: 'danger' },
};

/**
 * «Sahifalar» (FE-35; admin-sahifalar №153 — taxta chizilmagan, sotuvchi kartasidagi «Sahifalar» bloki va «Sotuvchilar»
 * ro'yxati naqshidan): hamma sotuvchilar sahifalari — kod, sotuvchi, mahsulot, holat, natija; to'xtatish va yoqish
 * sabab bilan, landingni ochish. Manba — BE-55 `GET /admin/streams`: filtrlar faqat sotuvchi, mahsulot, holat va aniq
 * sahifa kodi (6 belgi); davr yo'q — kliklar va lidlar sahifa ochilgandan beri. Holat sonlari — har holatga `limit=1`.
 */
export default function AdminSellerPagesPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const tablet = useMediaQuery('(max-width: 1399.98px)');
  // Tor planshet: «Sotuvchi» va holat sahifa nomi ostiga o'tadi (kartadagi planshet jadvali kabi) — jadval aylanmaydi.
  const narrow = useMediaQuery('(max-width: 1023.98px)');
  const [params, setParams] = useSearchParams();
  const searchId = useId();
  const [dialog, setDialog] = useState<SellerDialogState | null>(null);
  const [sheet, setSheet] = useState<SellerStream | null>(null);
  const [phoneLimit, setPhoneLimit] = useState(PAGE_SIZE);

  const search = params.get('q') ?? '';
  const debounced = useDebouncedValue(search.trim(), 300);
  // Server faqat aniq kodni qidiradi (`code`, 6 belgi); boshqa matn yuborilmaydi — ro'yxat o'rnida izoh.
  const code = STREAM_CODE.test(debounced) ? debounced : undefined;
  const badSearch = Boolean(debounced) && !code;
  const view = (VIEWS as readonly string[]).includes(params.get('holat') ?? '') ? params.get('holat') as StreamView : undefined;
  const product = params.get('mahsulot') ?? '';
  const seller = params.get('sotuvchi') ?? '';
  const page = Math.max(1, Number(params.get('sahifa')) || 1);

  const scope = { productId: product || undefined, affiliateId: seller || undefined, code };
  const query = useStreamsQuery({ ...scope, status: view, page: phone ? 1 : page, limit: phone ? phoneLimit : PAGE_SIZE }, !badSearch);
  const countsQuery = useStreamCountsQuery(scope, !badSearch);
  const countsData = countsQuery.data && !isMissing(countsQuery.data) ? countsQuery.data : null;
  const products = useProductNamesQuery(true);
  const sellerAccount = useUserAccountQuery(seller || undefined);
  const missing = query.data !== undefined && isMissing(query.data);
  const data = query.data && !isMissing(query.data) ? query.data : null;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('sahifa' in patch)) {
      next.delete('sahifa');
      setPhoneLimit(PAGE_SIZE);
    }
    setParams(next, { replace: true });
  };
  const clear = () => update({ q: null, mahsulot: null, sotuvchi: null });
  const filtered = Boolean(debounced || product || seller);

  const onAction = (stream: SellerStream, action: StreamAction) => {
    if (action === 'open') {
      if (stream.link) window.open(stream.link, '_blank', 'noopener');
      return;
    }
    setDialog({ kind: action, stream });
  };

  const productOptions: PillOption[] = [{ value: '', label: t('sel.filter.all') }, ...[...(products.data ?? new Map<string, { name: string }>())].map(([id, item]) => ({ value: id, label: item.name }))];
  const sellerName = seller ? (sellerAccount.data?.name ? shortPersonName(sellerAccount.data.name) : `#${seller}`) : null;

  const counts = (
    <div className={`${list.counts} ${styles.counts}`} role="group" aria-label={t('sel.pages.count.aria')} data-testid="pages-counts">
      {(['ALL', ...VIEWS] as const).map((value) => {
        const pressed = value === 'ALL' ? !view : view === value;
        const viewOf = VIEW_VIEW[value];
        return (
          <button key={value} type="button" className={list.countCard} aria-pressed={pressed} onClick={() => update({ holat: value === 'ALL' || view === value ? null : value })} data-testid={`pages-count-${value}`}>
            <span className={list.countLabel}>{viewOf.dot ? <span className={list.dot} data-tone={viewOf.dot} aria-hidden /> : null}{t(viewOf.label)}</span>
            <span className={list.countValue}>{countsData && !badSearch ? countsData[value] : '—'}</span>
            <span className={list.countSub}>{t(viewOf.sub)}</span>
          </button>
        );
      })}
    </div>
  );

  const empty = filtered ? (
    <div className={list.emptyRow} data-testid="pages-filter-empty">
      <span className={list.emptyIcon} aria-hidden><SearchX /></span>
      <span className={list.emptyText}>
        <span className={list.emptyTitle}>{t('sel.pages.filterEmpty')}</span>
        <span className={list.emptyHint}>{badSearch ? t('sel.pages.searchHint') : debounced ? t('sel.pages.filterEmptySearch', { query: debounced }) : t('sel.pages.filterEmptyText')}</span>
      </span>
      <button type="button" className={list.ghostButton} onClick={clear}>{t('sel.filter.clearShort')}</button>
    </div>
  ) : (
    <div className={list.emptyState} data-testid="pages-empty">
      <span className={list.emptyStateIcon} aria-hidden><FileText /></span>
      <h3>{t(view ? `sel.pages.empty.${view}` : 'sel.pages.empty.title')}</h3>
      <p>{t('sel.pages.empty.text')}</p>
    </div>
  );

  const body = (): ReactNode => {
    if (badSearch) return empty;
    if (query.isError && !query.data) return <FraudErrorBlock title={t('sel.pages.error')} text={t('sel.error.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />;
    if (!query.data) return <div className={list.loading} role="status" aria-label={t('sel.loading')}><span /><span /><span /></div>;
    if (missing) {
      return (
        <div className={styles.missing} role="note" data-testid="pages-not-served">
          <CloudOff aria-hidden />
          <div><strong>{t('sel.pages.missingTitle')}</strong><p>{t('sel.pages.missingText')}</p></div>
        </div>
      );
    }
    if (!items.length) return empty;
    if (phone) {
      return (
        <>
          <StreamsCards items={items} variant="all" onSelect={setSheet} />
          {total > items.length ? (
            <div className={list.more}>
              <button type="button" className={list.moreButton} onClick={() => setPhoneLimit((limit) => Math.min(100, limit + PAGE_SIZE))}>{t('sel.pages.more', { count: Math.min(PAGE_SIZE, total - items.length) })}</button>
              <p>{t('sel.pages.shown', { shown: items.length, total })}</p>
            </div>
          ) : null}
        </>
      );
    }
    return (
      <>
        <StreamsTable items={items} variant="all" compact={narrow} sellerInline={narrow} onAction={onAction} />
        <Pager page={page} pageSize={PAGE_SIZE} total={total} onPage={(next) => update({ sahifa: next > 1 ? String(next) : null })} totalLabel={t('sel.pages.pager', { total })} />
      </>
    );
  };

  const title = view ? t('sel.pages.titleView', { view: t(VIEW_VIEW[view].label), count: total }) : t('sel.pages.title', { count: total });

  return (
    <div className={list.page} data-layout={phone ? 'phone' : tablet ? 'tablet' : 'desktop'}>
      <div className={list.top}><SellersSectionTabs current="pages" /></div>
      {counts}
      {phone ? (
        <div className={list.phoneFilters} role="search" aria-label={t('sel.filters')}>
          <span className={list.search}>
            <Search aria-hidden />
            <label htmlFor={searchId} className={list.visuallyHidden}>{t('sel.pages.searchAria')}</label>
            <input id={searchId} type="search" value={search} placeholder={t('sel.pages.searchPhone')} onChange={(event) => update({ q: event.target.value || null })} />
          </span>
        </div>
      ) : null}
      <section className={list.panel} aria-labelledby="pages-title" data-testid="pages-panel">
        <div className={list.panelHead}>
          <div className={list.panelTitle}>
            <h2 id="pages-title">{data && !badSearch ? title : t('sel.pages.titlePlain')}</h2>
            <p>{t('sel.pages.sub')}</p>
          </div>
        </div>
        <div className={list.filters} role="search" aria-label={t('sel.filters')}>
          {phone ? null : (
            <span className={list.search}>
              <Search aria-hidden />
              <label htmlFor={`${searchId}-d`} className={list.visuallyHidden}>{t('sel.pages.searchAria')}</label>
              <input id={`${searchId}-d`} type="search" value={search} placeholder={t('sel.pages.search')} onChange={(event) => update({ q: event.target.value || null })} data-testid="pages-search" />
            </span>
          )}
          <PillSelect label={t('sel.filter.product')} value={product} onChange={(value) => update({ mahsulot: value || null })} options={productOptions} onClear={product ? () => update({ mahsulot: null }) : undefined} clearLabel={t('sel.filter.productClear')} />
          {sellerName ? (
            <span className={list.chip} data-testid="pages-seller-chip">
              {t('sel.pages.sellerChip', { name: sellerName })}
              <button type="button" aria-label={t('sel.pages.sellerClear')} title={t('sel.pages.sellerClear')} onClick={() => update({ sotuvchi: null })}><X aria-hidden /></button>
            </span>
          ) : null}
        </div>
        {body()}
        <p className={list.footnote}>{t('sel.pages.foot')}</p>
        {data && !badSearch && items.length ? <p className={list.footnote}>{t('sel.streams.footMissing')}</p> : null}
      </section>
      {sheet ? (
        <Dialog open onClose={() => setSheet(null)} title={t('sel.stream.sheet', { code: sheet.code })} description={streamResult(sheet, t)} icon={<Ellipsis />} tone="neutral">
          <div className={styles.sheetList}>
            {sheet.link ? <button type="button" className={styles.sheetItem} onClick={() => { const target = sheet; setSheet(null); onAction(target, 'open'); }}><ExternalLink aria-hidden />{t('sel.stream.open')}</button> : null}
            {sheet.status === 'STOPPED'
              ? <button type="button" className={styles.sheetItem} onClick={() => { const target = sheet; setSheet(null); window.setTimeout(() => onAction(target, 'resume')); }}><CirclePlay aria-hidden />{t('sel.stream.resume')}</button>
              : <button type="button" className={styles.sheetItem} onClick={() => { const target = sheet; setSheet(null); window.setTimeout(() => onAction(target, 'pause')); }}><CirclePause aria-hidden />{t('sel.stream.pause')}</button>}
          </div>
        </Dialog>
      ) : null}
      <SellerDialogs state={dialog} onClose={() => setDialog(null)} returnTo="/admin/sellers/pages" />
    </div>
  );
}
