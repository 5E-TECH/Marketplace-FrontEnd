import { Layers, MousePointerClick } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAllAdminProductsQuery } from '../../../../features/adminProducts/api/adminProductsQueries';
import { useCurrentUserQuery } from '../../../../features/auth/api/useCurrentUserQuery';
import { useGlobalPolicyQuery } from '../../../../features/categories/api/categoryPolicyApi';
import { useAdminCategoriesQuery } from '../../../../features/categories/api/categoryQueries';
import { useElchiTariffsQuery } from '../../../../features/platformSettings/api/platformSettingsQueries';
import { splitTariffs } from '../../../../features/platformSettings/lib/deliveryRules';
import { useCategoryLayersQuery, useLevelAuditQuery, useProductLayersQuery } from '../../../../features/priceLevels/api/priceLevelsApi';
import { useShellLayout } from '../../../../layouts/AppShell/useShellLayout';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { Dialog } from '../../../../shared/ui/Dialog/Dialog';
import { usePageBack, usePageTitle } from '../../../../shared/ui/PageHeader/pageTitle';
import { flatten } from '../../../AdminCategoriesPage/model/categoryRows';
import type { SettingsLayout } from '../../components/FraudSection';
import base from '../../components/FraudSection.module.css';
import styles from '../Delivery.module.css';
import { LoadError, LoadingRow } from '../SettingsParts';
import { LevelAudit } from './LevelAudit';
import { LevelEditor, type LevelTarget } from './LevelEditor';
import { rowName } from './levelText';
import { LevelTree } from './LevelTree';
import { buildRows, visibleRows, type LevelRow } from './levelTree';

const NONE: ReadonlySet<string> = new Set();
const layoutOf = (layout: ReturnType<typeof useShellLayout>): SettingsLayout => (layout === 'phone' ? 'phone' : layout === 'desktop' ? 'desktop' : 'tablet');
const kgText = (grams: number) => String(Math.round(grams / 100) / 10);

/**
 * «Narx darajalari» (FE-48; №171 dizayni yo'q — admin-yetkazish «Kategoriya va mahsulot» bloki, tahrir paneli va audit
 * kartasi naqshidan): global → kategoriya → mahsulot daraxti (rejim, ko'rinadigan summa, ustama va manbasi), daraja
 * sozlamasi (izoh, kuchga kirish vaqti, «Merosga qaytarish») va audit. Global sukut — «Yetkazish ko‘rinishi» sahifasida.
 * `?level=c:12` / `?level=p:501` — shu daraja tahriri ochiq (mahsulot va kategoriya sahifasidan havola).
 */
export function PriceLevelsPage() {
  const { t } = useTranslation();
  const layout = layoutOf(useShellLayout());
  usePageTitle(t('plv.title'));
  usePageBack({ path: '/admin/settings', label: t('nav.settings') });
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const panelRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(NONE);
  const [now] = useState(() => Date.now());

  const role = useCurrentUserQuery().data?.role;
  const categoriesQuery = useAdminCategoriesQuery();
  const productsQuery = useAllAdminProductsQuery();
  const globalQuery = useGlobalPolicyQuery();
  const tariffsQuery = useElchiTariffsQuery();
  const flat = useMemo(() => flatten(categoriesQuery.data ?? []), [categoriesQuery.data]);
  const categoryIds = useMemo(() => flat.map((item) => item.id), [flat]);
  const categoryLayers = useCategoryLayersQuery(categoryIds);
  const products = useMemo(() => (productsQuery.data ?? []).filter((product) => product.status !== 'ARCHIVED'), [productsQuery.data]);
  const productIds = useMemo(() => products.map((product) => product.id), [products]);
  const productLayers = useProductLayersQuery(productIds);
  const audit = useLevelAuditQuery();
  const tariff = useMemo(() => splitTariffs(tariffsQuery.data ?? []).current, [tariffsQuery.data]);
  const global = globalQuery.data;

  const loading = categoriesQuery.isPending || productsQuery.isPending || globalQuery.isPending || tariffsQuery.isPending || categoryLayers.pending
    || productLayers.pending || (!productLayers.available && audit.isPending);
  const loadError = categoriesQuery.error ?? productsQuery.error ?? globalQuery.error ?? tariffsQuery.error ?? categoryLayers.error;
  const rows = useMemo(() => (global && tariff && !loading ? buildRows({
    categories: categoriesQuery.data ?? [],
    products,
    global,
    categoryLayers: categoryLayers.layers,
    productLayers: productLayers.layers,
    audit: audit.data,
    tariff,
    now,
  }) : []), [global, tariff, loading, categoriesQuery.data, products, categoryLayers.layers, productLayers.layers, audit.data, now]);
  const shown = useMemo(() => visibleRows(rows, query, collapsed), [rows, query, collapsed]);
  const names = useMemo(() => new Map(rows.filter((row) => row.kind === 'CATEGORY' || row.kind === 'PRODUCT').map((row) => [`${row.kind}:${row.id}`, row.name] as const)), [rows]);

  const selectedKey = params.get('level');
  const selected = rows.find((row) => row.key === selectedKey && (row.kind === 'CATEGORY' || row.kind === 'PRODUCT')) ?? null;
  const select = (row: LevelRow) => {
    if (row.kind === 'GLOBAL') {
      void navigate('/admin/settings/delivery');
      return;
    }
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('level', row.key);
      return next;
    }, { replace: true });
    window.requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const close = () => setParams((current) => {
    const next = new URLSearchParams(current);
    next.delete('level');
    return next;
  }, { replace: true });

  const target: LevelTarget | null = selected ? targetOf(selected, rows, (row) => rowName(t, row), (row) => (row.kind === 'CATEGORY'
    ? t('plv.products', { count: row.productCount })
    : [`${kgText(row.weightGrams)} ${t('pst.dv.kg')}`, row.categoryName].filter(Boolean).join(' · '))) : null;
  const canEdit = selected?.kind === 'PRODUCT' ? role === 'ADMIN' || role === 'SUPERADMIN' : role === 'SUPERADMIN';
  // Kalit — faqat daraja: fon so'rovlari (audit, qatlamlar) yangilanganda kiritilgan qiymatlar o'chib ketmasin; saqlangach panel yopiladi.
  const editor = target && global ? (
    <LevelEditor
      key={`${target.kind}:${target.id}`}
      ref={panelRef}
      target={target}
      global={global}
      tariff={tariff}
      canEdit={canEdit}
      layout={layout}
      variant={layout === 'phone' ? 'dialog' : 'panel'}
      onClose={close}
    />
  ) : null;

  const tree = loadError ? (
    <section className={styles.card} data-layout={layout}>
      <LoadError
        error={loadError}
        retrying={categoriesQuery.isFetching || productsQuery.isFetching || globalQuery.isFetching || tariffsQuery.isFetching || categoryLayers.fetching}
        onRetry={() => {
          void categoriesQuery.refetch();
          void productsQuery.refetch();
          void globalQuery.refetch();
          void tariffsQuery.refetch();
          categoryLayers.refetch();
        }}
      />
    </section>
  ) : loading || !global ? (
    <section className={styles.card} data-layout={layout}><LoadingRow /></section>
  ) : !tariff ? (
    <section className={styles.card} data-layout={layout}><p className={base.desc}>{t('pst.dv.noTariff')}</p></section>
  ) : (
    <LevelTree
      layout={layout}
      rows={shown}
      query={query}
      onQuery={setQuery}
      collapsed={collapsed}
      onToggle={(key) => setCollapsed((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      })}
      selected={selected?.key ?? null}
      onSelect={select}
      canEditCategories={role === 'SUPERADMIN'}
      auditFallback={!productLayers.available && productIds.length > 0}
    />
  );
  const auditCard = (
    <LevelAudit
      layout={layout}
      entries={audit.data ?? []}
      names={names}
      loading={audit.isPending}
      error={audit.isError ? audit.error : null}
      retrying={audit.isFetching}
      onRetry={() => void audit.refetch()}
      now={now}
    />
  );
  const hint = (
    <section className={styles.card} data-layout={layout} data-testid="level-hint">
      <div className={base.headText}>
        <h2 className={base.title}>{t('pst.dv.edit')}</h2>
        <p className={base.desc}>{t('plv.hint.pick')}</p>
      </div>
      <p className={styles.smallNote}><MousePointerClick aria-hidden style={{ width: 14, height: 14, verticalAlign: '-2px', marginRight: 6 }} />{t('plv.hint.rules')}</p>
      <Link to="/admin/settings/delivery" className={styles.textLink}><Layers aria-hidden />{t('plv.hint.global')}</Link>
    </section>
  );

  return (
    <div className={styles.page} data-layout={layout} data-testid="price-levels">
      {layout === 'desktop' ? (
        <>
          <div className={styles.main}>{tree}{auditCard}</div>
          <div className={styles.side}>{editor ?? hint}</div>
        </>
      ) : (
        <>
          {tree}
          {layout === 'tablet' ? editor : null}
          {auditCard}
        </>
      )}
      {layout === 'phone' && editor && target ? (
        <Dialog open title={t(target.kind === 'CATEGORY' ? 'plv.dialogCategory' : 'plv.dialogProduct')} icon={<Layers />} tone="neutral" onClose={close} testId="level-dialog">
          {editor}
        </Dialog>
      ) : null}
    </div>
  );
}

/** Tanlangan qatordan tahrir nishoni: kategoriyada — uning mahsulotlari, mahsulotda — kategoriya qatlami. */
function targetOf(row: LevelRow, rows: readonly LevelRow[], nameOf: (row: LevelRow) => string, metaOf: (row: LevelRow) => string): LevelTarget {
  const categoryRow = row.kind === 'PRODUCT' && row.categoryId ? rows.find((item) => item.key === `c:${row.categoryId ?? ''}`) : undefined;
  return {
    kind: row.kind === 'CATEGORY' ? 'CATEGORY' : 'PRODUCT',
    id: row.id,
    name: nameOf(row),
    meta: metaOf(row),
    own: row.own,
    category: categoryRow?.own ?? null,
    categoryName: row.kind === 'PRODUCT' ? row.categoryName : null,
    weightGrams: row.weightGrams,
    scheduled: row.canSchedule ? row.scheduled : null,
    updatedAt: row.updatedAt,
    products: row.kind === 'CATEGORY'
      ? rows.filter((item) => item.kind === 'PRODUCT' && item.parentKey === row.key).map((item) => ({ id: item.id, name: item.name, own: item.own, weightGrams: item.weightGrams }))
      : undefined,
  };
}
