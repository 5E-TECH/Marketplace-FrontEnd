import { App } from 'antd';
import { CloudOff, LayoutGrid, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import { useCollectionMutations, useSiteCollectionsQuery } from '../../../features/siteContent/api/siteContentApi';
import {
  cacheMinutes,
  collectionsOverLimit,
  collectionStatus,
  moveItem,
  nextSortOrder,
  SITE_CACHE_SECONDS,
} from '../../../features/siteContent/lib/siteContentRules';
import { SITE_CONTENT_LIMITS, type CollectionStatus, type SiteCollection } from '../../../features/siteContent/model/siteContentTypes';
import { useShellLayout } from '../../../layouts/AppShell/useShellLayout';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import ac from '../../AdminAcademyPage/AdminAcademyPage.module.css';
import list from '../../AdminSellersPage/AdminSellersPage.module.css';
import own from '../AdminSiteContentPage.module.css';
import { CollectionDialog } from './CollectionDialog';
import { CacheNote, CollectionStatusBadge, DeleteDialog, OrderButtons } from './ContentParts';

type Translate = ReturnType<typeof useTranslation>['t'];
type CollectionFilter = CollectionStatus | 'ALL';
const STATUSES: readonly CollectionStatus[] = ['VISIBLE', 'EMPTY', 'OFF'];
const DOT: Partial<Record<CollectionFilter, 'success' | 'warning'>> = { VISIBLE: 'success', EMPTY: 'warning' };
const THUMBS = 4;

/**
 * «To‘plamlar» (SAYT-1, DZ-09 bosh-3): bosh sahifa bloklari — nomi, mahsulotlar (rasm, «saytda emas» soni), holat,
 * tartib. Manba — BE-136 `GET /admin/content/collections`. Server yo‘lni bermasa (eski backend) — ochiq izoh, soxta
 * to‘plam yo‘q; bannerlar tabi ishlayveradi.
 */
export function CollectionsPanel() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const compact = layout !== 'desktop';
  const query = useSiteCollectionsQuery();
  const { reorder, remove } = useCollectionMutations();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<SiteCollection | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SiteCollection | null>(null);
  const collections = query.data?.available ? query.data.data : null;
  const missing = query.data?.available === false;
  const raw = params.get('holat');
  const filter: CollectionFilter = (STATUSES as readonly string[]).includes(raw ?? '') ? raw as CollectionStatus : 'ALL';
  const counts = collections ? countOf(collections) : null;
  const overLimit = collections ? collectionsOverLimit(collections) : new Set<string>();
  const visible = collections ? collections.filter((item) => filter === 'ALL' || collectionStatus(item) === filter) : [];
  const full = (collections?.length ?? 0) >= SITE_CONTENT_LIMITS.maxCollections;

  const setFilter = (next: CollectionFilter) => {
    const search = new URLSearchParams(params);
    if (next === 'ALL' || next === filter) search.delete('holat');
    else search.set('holat', next);
    setParams(search, { replace: true });
  };

  const move = (id: string, delta: -1 | 1) => {
    if (!collections || reorder.isPending) return;
    const items = moveItem(collections, id, delta);
    if (!items) return;
    reorder.mutate({ items }, {
      onError: (error) => notification.error({ title: t('stc.order.failed'), description: getApiErrorMessage(error), placement: 'bottomRight' }),
    });
  };

  const rowProps: RowProps = {
    overLimit,
    orderDisabled: filter !== 'ALL' || reorder.isPending,
    count: visible.length,
    onMove: move,
    onEdit: setEditing,
    onDelete: setDeleting,
  };

  const add = (size?: 'small') => (
    <button type="button" className={ac.button} data-tone="primary" data-size={size} onClick={() => setEditing('new')} disabled={full}
      title={full ? t('stc.collection.full', { max: SITE_CONTENT_LIMITS.maxCollections }) : undefined} data-testid="stc-add-collection">
      <Plus aria-hidden />{t('stc.collection.add')}
    </button>
  );

  const body = (): ReactNode => {
    if (query.isError && !query.data) return <FraudErrorBlock title={t('stc.error.title')} text={t('stc.error.collections')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="stc-collections-error" />;
    if (!query.data) return <div className={list.loading} role="status" aria-label={t('stc.loading')}><span /><span /><span /></div>;
    if (missing || !collections) {
      return (
        <div className={`${ac.missing} ${own.missingBox}`} role="note" data-testid="stc-collections-missing">
          <CloudOff aria-hidden />
          <div><strong>{t('stc.collection.missingTitle')}</strong><p>{t('stc.collection.missingText')}</p></div>
        </div>
      );
    }
    if (!collections.length) {
      return (
        <div className={list.emptyState} data-testid="stc-collections-empty">
          <span className={list.emptyStateIcon} aria-hidden><LayoutGrid /></span>
          <h3>{t('stc.collection.emptyTitle')}</h3>
          <p>{t('stc.collection.emptyText')}</p>
          {add()}
        </div>
      );
    }
    if (!visible.length) {
      return (
        <div className={list.emptyRow} data-testid="stc-collections-filter-empty">
          <span className={list.emptyIcon} aria-hidden><LayoutGrid /></span>
          <span className={list.emptyText}>
            <span className={list.emptyTitle}>{t('stc.collection.filterEmpty', { status: t(`stc.collection.status.${filter as CollectionStatus}`) })}</span>
            <span className={list.emptyHint}>{t('stc.filterHint')}</span>
          </span>
          <button type="button" className={list.ghostButton} onClick={() => setFilter('ALL')}>{t('stc.showAll')}</button>
        </div>
      );
    }
    return phone ? <CollectionCards collections={visible} {...rowProps} /> : <CollectionTable collections={visible} compact={compact} {...rowProps} />;
  };

  const title = collections
    ? filter === 'ALL' ? t('stc.collection.listTitle', { count: visible.length }) : `${t(`stc.collection.status.${filter}`)} — ${visible.length}`
    : t('stc.tab.collections');

  return (
    <>
      <div className={`${list.counts} ${own.counts}`} data-columns="4" role="group" aria-label={t('stc.collection.countsAria')} data-testid="stc-collection-counts">
        {(['ALL', ...STATUSES] as const).map((value) => (
          <button key={value} type="button" className={list.countCard} aria-pressed={filter === value} onClick={() => setFilter(value)} data-testid={`stc-count-${value}`}>
            <span className={list.countLabel}>{DOT[value] ? <span className={list.dot} data-tone={DOT[value]} aria-hidden /> : null}{t(value === 'ALL' ? 'stc.collection.count.ALL' : `stc.collection.status.${value}`)}</span>
            <span className={list.countValue}>{counts ? counts[value] : '—'}</span>
            <span className={list.countSub}>{t(`stc.collection.count.${value}Sub`)}</span>
          </button>
        ))}
      </div>
      <section className={list.panel} aria-labelledby="stc-collections-title" data-testid="stc-collections-panel">
        <div className={list.panelHead}>
          <div className={list.panelTitle}>
            <h2 id="stc-collections-title">{title}</h2>
            <p>{t('stc.collection.listSub', { max: SITE_CONTENT_LIMITS.storefrontCollections, products: SITE_CONTENT_LIMITS.storefrontCollectionProducts })}</p>
          </div>
          {collections?.length ? add('small') : null}
        </div>
        <CacheNote testId="stc-collections-cache">{t('stc.cache.minutes', { minutes: cacheMinutes(SITE_CACHE_SECONDS.collections) })}</CacheNote>
        {body()}
        <p className={`${list.footnote} ${own.foot}`}>{t('stc.collection.foot')}</p>
      </section>
      {editing ? <CollectionDialog collection={editing === 'new' ? undefined : editing} nextOrder={nextSortOrder(collections ?? [])} onClose={() => setEditing(null)} /> : null}
      {deleting ? (
        <DeleteDialog title={t('stc.collection.deleteTitle')} name={deleting.title} text={t('stc.collection.deleteText')} testId="stc-collection-delete"
          onClose={() => setDeleting(null)} onConfirm={() => remove.mutateAsync(deleting.id)} />
      ) : null}
    </>
  );
}

function countOf(collections: readonly SiteCollection[]): Record<CollectionFilter, number> {
  const counts: Record<CollectionFilter, number> = { ALL: collections.length, VISIBLE: 0, EMPTY: 0, OFF: 0 };
  collections.forEach((item) => { counts[collectionStatus(item)] += 1; });
  return counts;
}

interface RowProps {
  overLimit: Set<string>;
  orderDisabled: boolean;
  count: number;
  onMove: (id: string, delta: -1 | 1) => void;
  onEdit: (collection: SiteCollection) => void;
  onDelete: (collection: SiteCollection) => void;
}

function productsLine(collection: SiteCollection, t: Translate): string {
  const off = collection.products.filter((product) => !product.onSite).length;
  const total = t('stc.collection.productsCount', { count: collection.products.length });
  return off ? `${total} · ${t('stc.collection.offSiteCount', { count: off })}` : total;
}

function StatusCell({ collection, overLimit }: { collection: SiteCollection; overLimit: Set<string> }) {
  const { t } = useTranslation();
  const status = collectionStatus(collection);
  return (
    <span className={own.statusStack}>
      <CollectionStatusBadge status={status} />
      {status === 'EMPTY' ? <span className={own.statusHint}>{t('stc.collection.emptyHint')}</span> : null}
      {overLimit.has(collection.id) ? <span className={own.statusHint} data-testid="stc-over-limit">{t('stc.collection.overLimit', { max: SITE_CONTENT_LIMITS.storefrontCollections })}</span> : null}
    </span>
  );
}

/** Mahsulot rasmi; yo‘q yoki ochilmasa — bo‘sh kvadrat (buzilgan rasm belgisi chiqmaydi). */
function ThumbImage({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span />;
  return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function Thumbs({ collection }: { collection: SiteCollection }) {
  const shown = collection.products.slice(0, THUMBS);
  const rest = collection.products.length - shown.length;
  return (
    <span className={own.thumbs} aria-hidden>
      {shown.map((product) => <ThumbImage key={product.id} src={product.imageUrl} />)}
      {rest > 0 ? <span data-more>+{rest}</span> : null}
    </span>
  );
}

function CollectionTable({ collections, compact, overLimit, orderDisabled, count, onMove, onEdit, onDelete }: RowProps & { collections: SiteCollection[]; compact: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={list.tableWrap}>
      <table className={list.table} data-testid="stc-collections-table">
        <thead>
          <tr>
            <th scope="col" className={own.orderCell}>{t('stc.col.order')}</th>
            <th scope="col">{t('stc.col.collection')}</th>
            {compact ? null : <th scope="col">{t('stc.col.products')}</th>}
            <th scope="col">{t('stc.col.status')}</th>
            {compact ? null : <th scope="col">{t('stc.col.updated')}</th>}
            <th scope="col" className={list.actionsCol}><span className={ac.visuallyHidden}>{t('stc.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {collections.map((collection, index) => (
            <tr key={collection.id} data-testid={`stc-collection-${collection.id}`} data-status={collectionStatus(collection)}>
              <td className={own.orderCell}><OrderButtons index={index} count={count} disabled={orderDisabled} onMove={(delta) => onMove(collection.id, delta)} label={collection.title} /></td>
              <td className={own.bannerCell}>
                <span className={own.bannerText}>
                  <span className={own.bannerTitle}>{collection.title}</span>
                  <span className={list.since}>{productsLine(collection, t)}</span>
                  {compact ? <Thumbs collection={collection} /> : null}
                </span>
              </td>
              {compact ? null : <td><Thumbs collection={collection} /></td>}
              <td className={own.statusCell}><StatusCell collection={collection} overLimit={overLimit} /></td>
              {compact ? null : <td><span className={list.since}>{tashkentDateTime(collection.updatedAt)}</span></td>}
              <td className={list.actionsCol}>
                <span className={own.actions}>
                  <button type="button" className={ac.iconButton} onClick={() => onEdit(collection)} aria-label={t('stc.editAria', { name: collection.title })} title={t('stc.edit')} data-testid="stc-edit"><Pencil aria-hidden /></button>
                  <button type="button" className={ac.iconButton} data-tone="danger" onClick={() => onDelete(collection)} aria-label={t('stc.deleteAria', { name: collection.title })} title={t('stc.delete')} data-testid="stc-delete"><Trash2 aria-hidden /></button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CollectionCards({ collections, overLimit, orderDisabled, count, onMove, onEdit, onDelete }: RowProps & { collections: SiteCollection[] }) {
  const { t } = useTranslation();
  return (
    <ul className={list.cards} data-testid="stc-collections-cards">
      {collections.map((collection, index) => (
        <li key={collection.id} className={own.card} data-testid={`stc-collection-${collection.id}`} data-status={collectionStatus(collection)}>
          <span className={own.cardTop}>
            <p className={own.cardTitle}>{collection.title}</p>
            <StatusCell collection={collection} overLimit={overLimit} />
          </span>
          <span className={own.cardMeta}><span>{productsLine(collection, t)}</span></span>
          <Thumbs collection={collection} />
          <span className={own.cardActions}>
            <OrderButtons index={index} count={count} disabled={orderDisabled} onMove={(delta) => onMove(collection.id, delta)} label={collection.title} touch />
            <span className={own.actions}>
              <button type="button" className={`${ac.iconButton} ${own.touch}`} onClick={() => onEdit(collection)} aria-label={t('stc.editAria', { name: collection.title })} data-testid="stc-edit"><Pencil aria-hidden /></button>
              <button type="button" className={`${ac.iconButton} ${own.touch}`} data-tone="danger" onClick={() => onDelete(collection)} aria-label={t('stc.deleteAria', { name: collection.title })} data-testid="stc-delete"><Trash2 aria-hidden /></button>
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
