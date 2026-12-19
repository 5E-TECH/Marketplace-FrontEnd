import type { AdminProductListItem } from '../../../../features/adminProducts/model/adminProductTypes';
import type { PolicyLayer, PolicyScheduledChange, PolicyValues } from '../../../../features/categories/api/categoryPolicyApi';
import type { Category } from '../../../../features/categories/model/categoryTypes';
import { productOwnValues, type LevelAuditEntry } from '../../../../features/priceLevels/api/priceLevelsApi';
import { levelView, resolveLevel, type LevelView, type TariffInput } from '../../../../features/priceLevels/lib/levelRules';

/**
 * «Kategoriya va mahsulot» daraxti (admin-yetkazish naqshi): global sukut, kategoriyalar (ichki kategoriyalar bilan) va
 * ulardagi mahsulotlar. Qiymat manbasi backenddagidek: mahsulot → o'z kategoriyasi → global (ota kategoriya qatnashmaydi).
 */
export type RowKind = 'GLOBAL' | 'CATEGORY' | 'PRODUCT' | 'GROUP';

export interface LevelRow {
  key: string;
  kind: RowKind;
  id: string;
  name: string;
  depth: number;
  /** Ota qator (`c:ID` yoki `none`) — yig'ish uchun. */
  parentKey: string | null;
  categoryId: string | null;
  categoryName: string | null;
  own: Partial<PolicyValues> | null;
  view: LevelView;
  weightGrams: number;
  productCount: number;
  childCount: number;
  scheduled: PolicyScheduledChange[];
  /** Server rejalashtirishni biladimi (javobda `scheduled` bor — taklif). */
  canSchedule: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  status: AdminProductListItem['status'] | null;
  origin: 'server' | 'audit' | 'none';
}

export interface TreeInput {
  categories: readonly Category[];
  products: readonly AdminProductListItem[];
  global: PolicyValues & { updatedAt?: string | null; updatedBy?: string | null };
  categoryLayers: ReadonlyMap<string, PolicyLayer | undefined>;
  productLayers: ReadonlyMap<string, PolicyLayer | null | undefined>;
  audit: readonly LevelAuditEntry[] | undefined;
  tariff: TariffInput;
  now?: number;
}

/** Daraxt tartibida hamma qator (yig'ilgan/qidiruv — `visibleRows`). Arxivdagi mahsulot ko'rsatilmaydi. */
export function buildRows(input: TreeInput): LevelRow[] {
  const { tariff, global } = input;
  const base = tariff.baseWeightGrams;
  const live = input.products.filter((product) => product.status !== 'ARCHIVED');
  const rows: LevelRow[] = [{
    key: 'global', kind: 'GLOBAL', id: 'GLOBAL', name: '', depth: 0, parentKey: null, categoryId: null, categoryName: null, own: global,
    view: levelView(resolveLevel(global, null, null, 'GLOBAL'), null, tariff, base), weightGrams: base, productCount: live.length, childCount: 0,
    scheduled: [], canSchedule: false, updatedAt: global.updatedAt ?? null, updatedBy: global.updatedBy ?? null, status: null, origin: 'server',
  }];
  const productRow = (product: AdminProductListItem, depth: number, parentKey: string, category: Category | null): LevelRow => {
    const layer = input.productLayers.get(product.id);
    const own = productOwnValues(product.id, layer, input.audit, input.now);
    const categoryLayer = category ? input.categoryLayers.get(category.id) ?? null : null;
    const weightGrams = product.weightGrams ?? base;
    return {
      key: `p:${product.id}`, kind: 'PRODUCT', id: product.id, name: product.name, depth, parentKey, categoryId: category?.id ?? null, categoryName: category?.name ?? null,
      own: own.values, view: levelView(resolveLevel(global, categoryLayer, own.values, 'PRODUCT'), own.values, tariff, weightGrams), weightGrams,
      productCount: 0, childCount: 0, scheduled: layer?.scheduled ?? [], canSchedule: Array.isArray(layer?.scheduled), updatedAt: layer?.updatedAt ?? null, updatedBy: layer?.updatedBy ?? null,
      status: product.status, origin: own.origin,
    };
  };
  const walk = (items: readonly Category[], depth: number, parentKey: string | null) => {
    for (const category of [...items].sort((a, b) => a.sortOrder - b.sortOrder)) {
      const layer = input.categoryLayers.get(category.id);
      const mine = live.filter((product) => product.categoryId === category.id);
      rows.push({
        key: `c:${category.id}`, kind: 'CATEGORY', id: category.id, name: category.name, depth, parentKey, categoryId: category.id, categoryName: category.name,
        own: layer ?? null, view: levelView(resolveLevel(global, null, layer ?? null, 'CATEGORY'), layer ?? null, tariff, base), weightGrams: base,
        productCount: mine.length, childCount: category.children.length, scheduled: layer?.scheduled ?? [], canSchedule: Array.isArray(layer?.scheduled), updatedAt: layer?.updatedAt ?? null,
        updatedBy: layer?.updatedBy ?? null, status: null, origin: 'server',
      });
      walk(category.children, depth + 1, `c:${category.id}`);
      mine.forEach((product) => rows.push(productRow(product, depth + 1, `c:${category.id}`, category)));
    }
  };
  walk(input.categories, 0, null);
  const known = new Set(rows.filter((row) => row.kind === 'CATEGORY').map((row) => row.id));
  const orphans = live.filter((product) => !product.categoryId || !known.has(product.categoryId));
  if (orphans.length) {
    rows.push({ ...rows[0], key: 'none', kind: 'GROUP', id: 'none', own: null, view: levelView(resolveLevel(global, null, null, 'CATEGORY'), null, tariff, base), productCount: orphans.length, childCount: 0, updatedAt: null, updatedBy: null });
    orphans.forEach((product) => rows.push(productRow(product, 1, 'none', null)));
  }
  return rows;
}

const norm = (text: string) => text.toLocaleLowerCase('uz').replace(/[ʻʼ‘’`']/g, '');

/**
 * Ko'rinadigan qatorlar: qidiruvda — mos kelganlar va ularning otalari (yig'ilgan bo'lsa ham ochiq); aks holda
 * yig'ilgan kategoriyaning ichi yashiriladi. Global qator — har doim.
 */
export function visibleRows(rows: readonly LevelRow[], query: string, collapsed: ReadonlySet<string>): LevelRow[] {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const ancestors = (row: LevelRow) => {
    const keys: string[] = [];
    for (let parent = row.parentKey; parent; parent = byKey.get(parent)?.parentKey ?? null) keys.push(parent);
    return keys;
  };
  const needle = norm(query.trim());
  if (needle) {
    const keep = new Set<string>(['global']);
    rows.forEach((row) => {
      if ((row.kind === 'CATEGORY' || row.kind === 'PRODUCT') && norm(row.name).includes(needle)) {
        keep.add(row.key);
        ancestors(row).forEach((key) => keep.add(key));
      }
    });
    return keep.size > 1 ? rows.filter((row) => keep.has(row.key)) : [];
  }
  return rows.filter((row) => !ancestors(row).some((key) => collapsed.has(key)));
}
