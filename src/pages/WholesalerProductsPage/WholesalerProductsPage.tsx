import { App } from 'antd';
import { ChevronRight, CircleX, Image as ImageIcon, Package, PackageOpen, Plus, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { usePublicCategoryNames } from '../../features/categories/api/categoryQueries';
import { useAllCabinetShipmentsQuery, useCabinetDashboardQuery, useCabinetProductsQuery, useCabinetProfileQuery } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { canDeclareShipments, canProposeProducts } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { productPath, proposalPath, shipmentPath } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import { incomingFor, ranOut, stockByProduct } from '../../features/wholesalerCabinet/lib/panelStats';
import { deleteProductDraft, readProductDrafts, type ProductDraft } from '../../features/wholesalerCabinet/lib/productDraft';
import { sentence } from '../../features/wholesalerCabinet/lib/sentence';
import type { CabinetProduct } from '../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { loadingCountText } from '../../shared/lib/countText';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDate, tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { SafeImage } from '../../shared/ui/SafeImage/SafeImage';
import { SearchInput } from '../../shared/ui/SearchInput/SearchInput';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import { DeleteDraftDialog, RejectReasonDialog } from './components/ProductDialogs';
import { ProductRowMenu, type ProductAction } from './components/ProductRowMenu';
import { buildProductRows, isOnSale, matchesQuery, PRODUCT_TABS, showsStock, tabCounts, type ProductListRow, type ProductTab } from './model/productRows';
import styles from './WholesalerProductsPage.module.css';

/**
 * Optovik «Mahsulotlar» (optovik-mahsulotlar, OPT-2): holat tablari, qidiruv va kategoriya, «qoldiq tugadi» va
 * «rad etildi» bannerlari, jadval (narx — mijoz ko'radi, siz olasiz, qoldiq, sotilgan) va qator menyusi. Backend
 * `page/limit` beradi — tab, son, qidiruv va filtr brauzerda (taklif §4). Qoralama — shu qurilmada.
 */
export default function WholesalerProductsPage() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const userId = useAppSelector(selectAuthUser)?.id;
  const [params, setParams] = useSearchParams();
  const tab = (PRODUCT_TABS as readonly string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as ProductTab) : 'ALL';
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [drafts, setDrafts] = useState(() => readProductDrafts(userId));
  const [reason, setReason] = useState<CabinetProduct | null>(null);
  const [removing, setRemoving] = useState<ProductDraft | null>(null);

  const profile = useCabinetProfileQuery();
  const products = useCabinetProductsQuery();
  const dashboard = useCabinetDashboardQuery();
  const shipments = useAllCabinetShipmentsQuery();
  const categories = usePublicCategoryNames();
  const canPropose = canProposeProducts(profile.data);
  const canRequest = canDeclareShipments(profile.data);

  const stock = useMemo(() => stockByProduct(dashboard.data?.stock ?? []), [dashboard.data]);
  const rows = useMemo(() => (products.data ? buildProductRows(products.data, drafts, stock) : null), [products.data, drafts, stock]);
  const counts = rows ? tabCounts(rows) : null;
  const inTab = rows?.filter((row) => (tab === 'ALL' || row.tab === tab) && (!categoryId || row.categoryId === categoryId)) ?? [];
  const shown = inTab.filter((row) => matchesQuery(row, query.trim()));
  const onSale = rows?.filter(isOnSale).length ?? 0;
  const categoryName = (id: string | null) => (id ? categories.get(id) : null) ?? t('wc.products.noCategory');
  const categoryOptions = [...new Set((rows ?? []).map((row) => row.categoryId).filter((id): id is string => Boolean(id)))]
    .map((id) => ({ value: id, label: categoryName(id) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const outRow = rows?.find((row): row is Extract<ProductListRow, { kind: 'product' }> => row.kind === 'product' && row.tab === 'ACTIVE' && row.stock !== null && ranOut(row.stock));
  const rejected = rows?.find((row): row is Extract<ProductListRow, { kind: 'product' }> => row.kind === 'product' && row.tab === 'REJECTED');
  const incoming = outRow ? incomingFor(outRow.id, shipments.data?.items ?? []) : null;

  const setTab = (next: ProductTab) => setParams(next === 'ALL' ? {} : { tab: next }, { replace: true });
  const when = (time: number) => (tashkentDate(time) === tashkentDate() ? t('wc.products.today', { time: tashkentClock(time) }) : tashkentDateTime(time));

  const act = (row: ProductListRow, action: ProductAction) => {
    if (row.kind === 'draft') {
      if (action === 'continue') void navigate(proposalPath({ draft: row.id }));
      else if (action === 'copy') void navigate(proposalPath({ copyDraft: row.id }));
      else if (action === 'delete') setRemoving(row.draft);
      return;
    }
    if (action === 'open') void navigate(productPath(row.id));
    else if (action === 'fix' || action === 'copy') void navigate(proposalPath({ from: row.id }));
    else if (action === 'reason') setReason(row.product);
    else if (action === 'shipment') void navigate(`/wholesaler/shipments/new?product=${encodeURIComponent(row.id)}`);
  };
  const actionsFor = (row: ProductListRow): ProductAction[] => {
    if (row.kind === 'draft') return ['continue', 'copy', 'delete'];
    if (row.tab === 'REJECTED') return ['open', 'reason', 'fix'];
    if (row.tab === 'ACTIVE' && canRequest) return ['open', 'shipment', 'copy'];
    return ['open', 'copy'];
  };
  const openRow = (row: ProductListRow) => void navigate(row.kind === 'draft' ? proposalPath({ draft: row.id }) : productPath(row.id));

  const statusBadges = (row: ProductListRow) =>
    row.kind === 'draft' ? (
      <StatusBadge family="product" code="DRAFT" />
    ) : (
      <>
        <StatusBadge family="product" code={row.tab === 'BLOCKED' ? 'BLOCKED' : row.product.status === 'OUT_OF_STOCK' ? 'ACTIVE' : row.product.status} />
        {row.tab === 'ACTIVE' && row.stock && row.stock.available <= 0 ? <StatusBadge family="product" code="OUT_OF_STOCK" /> : null}
      </>
    );
  const statusSub = (row: ProductListRow) => {
    if (row.kind === 'draft') return t('wc.products.draftLocal', { when: when(row.draft.savedAt) });
    const product = row.product;
    if (product.status === 'DRAFT') return t('wc.products.draftAdmin');
    const at = product.statusChangedAt ?? product.submittedAt ?? product.updatedAt;
    if (row.tab === 'REJECTED') return tashkentDateTime(at);
    return t('wc.products.since', { date: row.tab === 'ACTIVE' ? tashkentDay(at) : tashkentDateTime(at) });
  };
  const modeLabel = (mode: string) => t(`products.mode.${mode}` as TranslationKey);
  const price = (row: ProductListRow): { main: string; sub: string | null } => {
    if (row.kind === 'draft') return { main: t('wc.panel.dash'), sub: t('wc.products.priceLater') };
    const list = row.product.listPrice;
    if (list) {
      return {
        main: t(list.recommended ? 'wc.products.priceRecommended' : 'wc.products.price', { amount: formatMoney(list.customer) }),
        sub: t('wc.products.delivery', { amount: formatMoney(list.delivery), mode: modeLabel(list.deliveryMode) }),
      };
    }
    if (row.product.approvedPrice) return { main: t('wc.products.price', { amount: formatMoney(row.product.approvedPrice) }), sub: null };
    return { main: t('wc.panel.dash'), sub: row.tab === 'PENDING_REVIEW' ? t('wc.products.priceChecking') : null };
  };
  const basePrice = (row: ProductListRow) => {
    const value = row.kind === 'draft' ? row.draft.basePrice : row.product.basePrice;
    return value === null ? t('wc.panel.dash') : t('wc.products.price', { amount: formatMoney(value) });
  };
  const stockCell = (row: ProductListRow): { main: string; sub: string | null } => {
    if (row.kind === 'draft') return { main: t('wc.panel.dash'), sub: null };
    if (!showsStock(row)) return { main: t('wc.panel.dash'), sub: t('wc.products.noShipment') };
    const totals = row.stock;
    return { main: formatMoney(totals?.available ?? 0), sub: t('wc.products.stockSub', { onHand: formatMoney(totals?.onHand ?? 0), reserved: formatMoney(totals?.reserved ?? 0) }) };
  };
  const soldCell = (row: ProductListRow): { main: string; sub: string | null } => {
    if (row.kind === 'draft') return { main: t('wc.panel.dash'), sub: null };
    if (!showsStock(row)) return { main: t('wc.panel.dash'), sub: t('wc.products.notOnSale') };
    const sold = row.stock?.sold ?? 0;
    if (sold > 0) return { main: formatMoney(sold), sub: row.product.basePrice ? t('wc.products.soldAmount', { amount: formatMoney(sold * row.product.basePrice) }) : null };
    return { main: '0', sub: (row.stock?.outForDelivery ?? 0) > 0 ? t('wc.products.notDelivered') : t('wc.products.notSold') };
  };

  const thumb = (row: ProductListRow) => {
    const url = row.kind === 'draft' ? row.draft.images[0]?.url : row.product.imageUrl ?? row.product.images[0];
    // Rasm yuklanmasa SafeImage yo'qoladi — ostidagi belgi ko'rinadi.
    return <span className={styles.thumb} aria-hidden><ImageIcon />{url ? <SafeImage src={url} alt="" loading="lazy" /> : null}</span>;
  };
  const displayName = (row: ProductListRow) => row.name.trim() || t('wc.products.untitled');

  const elsewhere = query.trim() && !shown.length && tab !== 'ALL'
    ? rows?.filter((row) => row.tab !== tab && matchesQuery(row, query.trim())) ?? []
    : [];

  const removeDraft = () => {
    if (!removing) return;
    deleteProductDraft(userId, removing.id);
    setDrafts(readProductDrafts(userId));
    setRemoving(null);
    void message.success(t('wc.products.deleted'));
  };

  const proposeButton = canPropose ? (
    <Link to={proposalPath()} className={cabinet.primary}>
      <Plus aria-hidden />
      {t('wc.products.propose')}
    </Link>
  ) : (
    <button type="button" className={cabinet.primary} disabled>
      <Plus aria-hidden />
      {t('wc.products.propose')}
    </button>
  );

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('wc.products.tabs')}>
      {PRODUCT_TABS.map((key) => (
        <button key={key} type="button" role="tab" className={styles.tab} aria-selected={tab === key} onClick={() => setTab(key)} data-count>
          {t(`wc.products.tab.${key}` as TranslationKey)}
          <span className={styles.count}>{loadingCountText(counts?.[key], products.isError)}</span>
        </button>
      ))}
    </div>
  );

  const banners = tab === 'ALL' && (outRow || rejected || !canPropose) ? (
    <div className={styles.banners}>
      {!canPropose && profile.data ? (
        <div className={styles.banner} data-tone="warning" role="status">
          <CircleX aria-hidden />
          <div>
            <p className={styles.bannerTitle}>{t('wc.products.noContractTitle')}</p>
            <p className={styles.bannerText}>{t('wc.products.noContractText')}</p>
            <Link to="/wholesaler/profile" className={styles.bannerLink}>{t('wc.products.noContractCta')}<ChevronRight aria-hidden /></Link>
          </div>
        </div>
      ) : null}
      {outRow ? (
        <div className={styles.banner} data-tone="warning" role="status">
          <Package aria-hidden />
          <div>
            <p className={styles.bannerTitle}>{t('wc.products.out.title', { name: outRow.name })}</p>
            <p className={styles.bannerText}>
              {outRow.stock && outRow.stock.onHand > 0 ? t('wc.products.out.reserved', { count: formatMoney(outRow.stock.onHand) }) : t('wc.products.out.empty')}{' '}
              {incoming ? t('wc.products.out.incoming', { shipment: incoming.shipment.number, count: formatMoney(incoming.quantity) }) : t('wc.products.out.noIncoming')}
            </p>
            {incoming ? (
              <Link to={shipmentPath(incoming.shipment.id)} className={styles.bannerLink}>{t('wc.products.out.open', { shipment: incoming.shipment.number })}<ChevronRight aria-hidden /></Link>
            ) : canRequest ? (
              <Link to={`/wholesaler/shipments/new?product=${encodeURIComponent(outRow.id)}`} className={styles.bannerLink}>{t('wc.products.out.request')}<ChevronRight aria-hidden /></Link>
            ) : null}
          </div>
        </div>
      ) : null}
      {rejected ? (
        <div className={styles.banner} data-tone="danger" role="status">
          <CircleX aria-hidden />
          <div>
            <p className={styles.bannerTitle}>{t('wc.products.rej.title', { name: rejected.name })}</p>
            <p className={styles.bannerText}>{t('wc.products.rej.text', { reason: rejected.product.moderationNote ? sentence(rejected.product.moderationNote) : t('wc.products.rej.noReason') })}</p>
            <button type="button" className={styles.bannerLink} onClick={() => setReason(rejected.product)}>{t('wc.products.rej.view')}<ChevronRight aria-hidden /></button>
          </div>
        </div>
      ) : null}
    </div>
  ) : null;

  const emptyState = () => {
    if (rows && rows.length === 0) {
      return (
        <section className={styles.emptyCard} aria-labelledby="wc-products-empty">
          <span className={styles.emptyIcon} aria-hidden><PackageOpen /></span>
          <h2 id="wc-products-empty">{canPropose ? t('wc.products.emptyTitle') : t('wc.products.noContractEmptyTitle')}</h2>
          <p>{canPropose ? t('wc.products.emptyText') : t('wc.products.noContractEmptyText')}</p>
          <div className={styles.emptyActions}>
            {canPropose ? proposeButton : <Link to="/wholesaler/profile" className={cabinet.primary}>{t('wc.products.signContract')}</Link>}
          </div>
          {canPropose ? (
            <ol className={styles.flow}>
              {(['offer', 'moderation', 'shipment', 'sale'] as const).map((step) => (
                <li key={step}>
                  <strong>{t(`wc.products.flow.${step}`)}</strong>
                  <span>{t(`wc.products.flow.${step}Text`)}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      );
    }
    const tabLabel = t(`wc.products.tab.${tab}` as TranslationKey);
    if (query.trim()) {
      const first = elsewhere[0];
      return (
        <section className={styles.emptyCard} aria-live="polite">
          <h2>{t('wc.products.searchEmpty', { query: query.trim(), tab: tabLabel })}</h2>
          <p>{first ? t('wc.products.searchElsewhere', { name: first.name, tab: t(`wc.products.tab.${first.tab}` as TranslationKey), count: elsewhere.filter((row) => row.tab === first.tab).length }) : t('wc.products.searchNone')}</p>
          <div className={styles.emptyActions}>
            <button type="button" className={cabinet.smallButton} onClick={() => setQuery('')}>{t('wc.products.clearSearch')}</button>
            {first ? <button type="button" className={cabinet.smallButton} onClick={() => setTab(first.tab)}>{t('wc.products.goTab', { tab: t(`wc.products.tab.${first.tab}` as TranslationKey) })}</button> : null}
          </div>
        </section>
      );
    }
    return (
      <section className={styles.emptyCard}>
        <h2>{tab === 'BLOCKED' ? t('wc.products.blockedEmptyTitle') : t('wc.products.tabEmptyTitle', { tab: tabLabel })}</h2>
        <p>{tab === 'BLOCKED' ? t('wc.products.blockedEmptyText') : t('wc.products.tabEmptyText')}</p>
      </section>
    );
  };

  const noteRow = (row: ProductListRow) => {
    if (row.kind !== 'product') return null;
    if (row.tab === 'REJECTED') {
      return (
        <div className={styles.reasonBox}>
          <p>
            <strong>{t('wc.products.rejRow', { who: t('wc.products.adminWho'), time: tashkentDateTime(row.product.statusChangedAt ?? row.product.updatedAt) })}</strong>{' '}
            {t('wc.products.rejRowText', { reason: row.product.moderationNote ? sentence(row.product.moderationNote) : t('wc.products.rej.noReason') })}
          </p>
          <button type="button" className={cabinet.smallButton} onClick={() => act(row, 'fix')}>{t('wc.products.fix')}</button>
        </div>
      );
    }
    if (row.tab === 'BLOCKED' && (row.product.blockReason || row.product.moderationNote)) {
      return (
        <div className={styles.reasonBox} data-tone="neutral">
          <p>
            <strong>{t('wc.products.blockedRow', { time: tashkentDateTime(row.product.statusChangedAt ?? row.product.updatedAt) })}</strong>{' '}
            {t('wc.products.blockedRowText', { reason: sentence(row.product.blockReason ?? row.product.moderationNote ?? '') })}
          </p>
        </div>
      );
    }
    return null;
  };

  const loading = products.isPending;
  const failed = products.isError && !products.data;

  return (
    <div className={cabinet.page}>
      <div className={styles.top}>
        <div className={styles.tabsRow}>
          {tabs}
          <div className={styles.proposeWrap}>{proposeButton}</div>
        </div>
        <div className={styles.toolbar}>
          <SearchInput className={styles.search} placeholder={t('wc.products.search')} aria-label={t('wc.products.search')} value={query} onValueChange={setQuery} allowClear />
          <PillSelect
            label={t('wc.products.category')}
            value={categoryId}
            onChange={setCategoryId}
            options={[{ value: '', label: t('wc.products.categoryAll') }, ...categoryOptions]}
          />
          <span className={styles.summary}>
            {rows ? t(phone ? 'wc.products.summaryShort' : 'wc.products.summary', { count: rows.length, onSale }) : null}
          </span>
        </div>
        {banners}
      </div>

      {failed ? (
        <section className={styles.emptyCard} role="alert">
          <span className={styles.emptyIcon} aria-hidden><CircleX /></span>
          <h2>{t('wc.products.errorTitle')}</h2>
          <p>{t('wc.products.errorText')}</p>
          <div className={styles.emptyActions}>
            <button type="button" className={cabinet.smallButton} onClick={() => void products.refetch()}><RefreshCw aria-hidden />{t('loadError.retry')}</button>
          </div>
        </section>
      ) : !loading && shown.length === 0 ? (
        emptyState()
      ) : phone ? (
        <div className={styles.phoneCard}>
          <p className={styles.phoneHint}>{t('wc.products.phoneNote')}</p>
          <ul className={styles.phoneList} aria-busy={loading || undefined}>
            {loading ? (
              <li className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wc.products.loading')}</li>
            ) : shown.map((row) => {
              const list = row.kind === 'product' ? row.product.listPrice : null;
              const meta = row.kind === 'draft'
                ? `${categoryName(row.categoryId)} · ${t('wc.products.phoneDraftPrice')}`
                : [categoryName(row.categoryId), list ? t(list.recommended ? 'wc.products.priceRecommended' : 'wc.products.price', { amount: formatMoney(list.customer) }) : row.product.approvedPrice ? t('wc.products.price', { amount: formatMoney(row.product.approvedPrice) }) : null].filter(Boolean).join(' · ');
              const bottom = row.kind === 'draft'
                ? t('wc.products.phoneDraftState', { when: when(row.draft.savedAt) })
                : showsStock(row) ? t('wc.products.phoneStock', { available: formatMoney(row.stock?.available ?? 0), sold: formatMoney(row.stock?.sold ?? 0) }) : t('wc.products.noShipment');
              return (
                <li key={row.id}>
                  <Link to={row.kind === 'draft' ? proposalPath({ draft: row.id }) : productPath(row.id)} className={styles.phoneItem}>
                    <span className={styles.phoneTop}>
                      <strong>{displayName(row)}</strong>
                      <span className={styles.statusBadges}>{statusBadges(row)}</span>
                    </span>
                    <span className={styles.phoneMeta}>{meta}</span>
                    <span className={styles.phoneBottom}>
                      <span>{bottom}</span>
                      <strong>
                        {basePrice(row)}
                        <span className={cabinet.visuallyHidden}> {t('wc.products.phoneBase')}</span>
                      </strong>
                    </span>
                    {row.kind === 'product' && row.tab === 'REJECTED' && row.product.moderationNote ? (
                      <span className={styles.phoneReason}>{t('wc.products.phoneReason', { reason: row.product.moderationNote })}</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className={styles.tableCard}>
          <div className={cabinet.tableWrap}>
            <table className={`${cabinet.table} ${styles.table}`} aria-busy={loading || undefined}>
              <caption className={cabinet.visuallyHidden}>{t('wc.products.caption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('wc.products.colProduct')}</th>
                  <th scope="col">{t('wc.products.colStatus')}</th>
                  <th scope="col">{t('wc.products.colPrice')}</th>
                  <th scope="col" data-end>{t('wc.products.colBase')}</th>
                  <th scope="col">{t('wc.products.colStock')}</th>
                  <th scope="col">{t('wc.products.colSold')}</th>
                  <th scope="col"><span className={cabinet.visuallyHidden}>{t('wc.products.colActions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <>
                    <tr><td colSpan={7}><span className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wc.products.loading')}</span></td></tr>
                    {[0, 1, 2].map((index) => (
                      <tr key={index}>{[...Array(7).keys()].map((cell) => <td key={cell}><span className={styles.bone} /></td>)}</tr>
                    ))}
                  </>
                ) : shown.flatMap((row) => {
                  const note = noteRow(row);
                  const priceValue = price(row);
                  const stockValue = stockCell(row);
                  const soldValue = soldCell(row);
                  return [
                    <tr key={row.id} className={`${cabinet.clickRow} ${note ? styles.hasNote : ''}`} onClick={() => openRow(row)}>
                      <td data-wrap data-name>
                        <Link to={row.kind === 'draft' ? proposalPath({ draft: row.id }) : productPath(row.id)} className={styles.productLink} onClick={(event) => event.stopPropagation()}>
                          {thumb(row)}
                          <span className={styles.nameStack}>
                            <span className={styles.productName}>{displayName(row)}</span>
                            <span className={styles.productSub}>{categoryName(row.categoryId)}</span>
                          </span>
                        </Link>
                      </td>
                      <td data-wrap data-status>
                        <div className={styles.statusCell}>
                          <div className={styles.statusBadges}>{statusBadges(row)}</div>
                          <p className={styles.statusSub}>{statusSub(row)}</p>
                        </div>
                      </td>
                      <td>
                        <span className={styles.valueStack}>
                          <span className={styles.valueMain}>{priceValue.main}</span>
                          {priceValue.sub ? <span className={styles.productSub}>{priceValue.sub}</span> : null}
                        </span>
                      </td>
                      <td data-end><strong className={styles.base}>{basePrice(row)}</strong></td>
                      <td>
                        <span className={styles.valueStack}>
                          <span className={styles.valueMain}>{stockValue.main}</span>
                          {stockValue.sub ? <span className={styles.productSub}>{stockValue.sub}</span> : null}
                        </span>
                      </td>
                      <td>
                        <span className={styles.valueStack}>
                          <span className={styles.valueMain}>{soldValue.main}</span>
                          {soldValue.sub ? <span className={styles.productSub}>{soldValue.sub}</span> : null}
                        </span>
                      </td>
                      <td data-end data-menu>
                        <ProductRowMenu name={displayName(row)} actions={actionsFor(row)} onAction={(action) => act(row, action)} />
                      </td>
                    </tr>,
                    note ? (
                      <tr key={`${row.id}-note`}>
                        <td colSpan={7} className={styles.noteCell}>{note}</td>
                      </tr>
                    ) : null,
                  ];
                })}
              </tbody>
            </table>
          </div>
          {loading ? null : (
            <p className={styles.tableFoot}>
              {tab === 'PENDING_REVIEW' ? t('wc.products.footerPending') : t(tab === 'REJECTED' ? 'wc.products.footerRejected' : 'wc.products.footer', { count: shown.length })}
            </p>
          )}
        </div>
      )}

      <p className={styles.pageNote}>{t('wc.products.note')}</p>

      <PageActionBar>
        {canPropose ? (
          <Link to={proposalPath()} className={cabinet.barPrimary}><Plus aria-hidden />{t('wc.products.propose')}</Link>
        ) : (
          <button type="button" className={cabinet.barPrimary} disabled><Plus aria-hidden />{t('wc.products.propose')}</button>
        )}
      </PageActionBar>

      <RejectReasonDialog
        product={reason}
        category={categoryName(reason?.categoryId ?? null)}
        onClose={() => setReason(null)}
        onFix={(product) => {
          setReason(null);
          void navigate(proposalPath({ from: product.id }));
        }}
      />
      <DeleteDraftDialog draft={removing} onClose={() => setRemoving(null)} onDelete={removeDraft} />
    </div>
  );
}
