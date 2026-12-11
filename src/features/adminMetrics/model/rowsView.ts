import type { MetricsRow } from './metricsTypes';

/**
 * Kesim qatorlari nomlari bilan (BE-46 qatorida faqat ID: sotuvchi, operator yoki mahsulot). Nom — taklif `name`
 * maydoni, kelmasa ro'yxatdan; topilmasa — ID. Sonlar o'zgarmaydi (brauzer qayta hisoblamaydi).
 */
export interface OfferRowView {
  id: string;
  name: string;
  price: number | null;
  /** Davrda statistika yo'q offer (katalogda bor) — null: «Statistika hali yo‘q». */
  row: MetricsRow | null;
}

export function offerRows(rows: readonly MetricsRow[], products: ReadonlyMap<string, { name: string; price: number | null }> | undefined): OfferRowView[] {
  const seen = new Set<string>();
  const result: OfferRowView[] = rows.map((row) => {
    seen.add(row.key);
    const product = products?.get(row.key);
    return { id: row.key, name: row.name ?? product?.name ?? `#${row.key}`, price: row.price ?? product?.price ?? null, row };
  });
  for (const [id, product] of products ?? []) {
    if (!seen.has(id)) result.push({ id, name: product.name, price: product.price, row: null });
  }
  return result;
}

/** Offerlar daromad bo'yicha (statistikasizlar oxirida) — «bir klik eng ko‘p … daromad beradi». */
export const byIncome = (a: OfferRowView, b: OfferRowView) => (b.row?.affiliateIncome ?? -1) - (a.row?.affiliateIncome ?? -1);

/** Eng ko'p sotuv (yetkazilgan) bergan offer — «bugungi 11 sotuvdan 9 tasi Simsiz quloqchinlarda». */
export function topSeller(rows: readonly OfferRowView[]): OfferRowView | null {
  return rows.reduce<OfferRowView | null>((best, item) => ((item.row?.delivered ?? 0) > (best?.row?.delivered ?? 0) ? item : best), null);
}

/** EPC bo'yicha eng yaxshi offer. */
export function topEpc(rows: readonly OfferRowView[]): OfferRowView | null {
  return rows.reduce<OfferRowView | null>((best, item) => ((item.row?.epc ?? -1) > (best?.row?.epc ?? -1) ? item : best), null);
}

export const finishedOf = (row: Pick<MetricsRow, 'delivered' | 'refused'>) => row.delivered + row.refused;
