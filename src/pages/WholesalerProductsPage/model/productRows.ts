import type { CabinetProduct, StockTotals } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import type { ProductDraft } from '../../../features/wholesalerCabinet/lib/productDraft';
import { hasMovement } from '../../../features/wholesalerCabinet/lib/panelStats';

/** Tablar (optovik-mahsulotlar): «Qoralama» — qurilmadagi qoralamalar va admin to'ldirayotgan DRAFT. */
export const PRODUCT_TABS = ['ALL', 'PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'BLOCKED', 'DRAFT'] as const;
export type ProductTab = (typeof PRODUCT_TABS)[number];

export type ProductListRow =
  | { kind: 'product'; id: string; name: string; categoryId: string | null; tab: Exclude<ProductTab, 'ALL'>; product: CabinetProduct; stock: StockTotals | null }
  | { kind: 'draft'; id: string; name: string; categoryId: string | null; tab: 'DRAFT'; draft: ProductDraft };

/** Mahsulot qaysi tabda: admin to'xtatgani (`isBlocked`) — «To'xtatilgan»; arxivlangani ro'yxatda yo'q. */
export function productTab(product: CabinetProduct): Exclude<ProductTab, 'ALL'> | null {
  if (product.status === 'ARCHIVED') return null;
  if (product.isBlocked) return 'BLOCKED';
  if (product.status === 'OUT_OF_STOCK') return 'ACTIVE';
  return product.status;
}

const ORDER: Record<Exclude<ProductTab, 'ALL'>, number> = { PENDING_REVIEW: 0, ACTIVE: 1, REJECTED: 2, BLOCKED: 3, DRAFT: 4 };

/** Ro'yxat qatorlari: moderatsiyadagilar tepada (javob kutilmoqda), keyin faol, rad, to'xtatilgan, qoralamalar. */
export function buildProductRows(products: readonly CabinetProduct[], drafts: readonly ProductDraft[], stock: ReadonlyMap<string, StockTotals>): ProductListRow[] {
  const rows: ProductListRow[] = [];
  for (const product of products) {
    const tab = productTab(product);
    if (!tab) continue;
    rows.push({ kind: 'product', id: product.id, name: product.name, categoryId: product.categoryId, tab, product, stock: stock.get(product.id) ?? null });
  }
  rows.sort((a, b) => ORDER[a.tab] - ORDER[b.tab] || rowTime(b) - rowTime(a));
  for (const draft of drafts) rows.push({ kind: 'draft', id: draft.id, name: draft.name, categoryId: draft.categoryId, tab: 'DRAFT', draft });
  return rows;
}

const rowTime = (row: ProductListRow) =>
  row.kind === 'draft' ? row.draft.savedAt : Date.parse(row.product.statusChangedAt ?? row.product.submittedAt ?? row.product.updatedAt) || 0;

export function tabCounts(rows: readonly ProductListRow[]): Record<ProductTab, number> {
  const counts: Record<ProductTab, number> = { ALL: rows.length, PENDING_REVIEW: 0, ACTIVE: 0, REJECTED: 0, BLOCKED: 0, DRAFT: 0 };
  for (const row of rows) counts[row.tab] += 1;
  return counts;
}

/** Sotuvda — faol va to'xtatilmagan (qoldig'i tugagan ham «sotuvda» hisoblanadi: sahifalari ishlaydi). */
export const isOnSale = (row: ProductListRow) => row.kind === 'product' && row.tab === 'ACTIVE';

/** Qoldiq ustuni ko'rsatiladimi (faol yoki ombor harakati bor) — aks holda «— · postavka yo'q». */
export const showsStock = (row: ProductListRow) => row.kind === 'product' && (row.tab === 'ACTIVE' || hasMovement(row.stock ?? undefined));

export const matchesQuery = (row: ProductListRow, query: string) => !query || row.name.toLocaleLowerCase().includes(query.toLocaleLowerCase());
