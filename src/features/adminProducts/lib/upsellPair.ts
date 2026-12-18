import type { AdminProduct, AdminProductListItem } from '../model/adminProductTypes';

/**
 * Upsell juftligi (admin-offer «Upsell juftligi», BE-45; EQ-14 «M2»): admin mahsulotga bitta qo'shimcha tovar
 * belgilaydi — operator tasdiqlash qo'ng'irog'ida shuni taklif qiladi. Qoidalar backenddagidek:
 * - yozish — `PUT /admin/products/{id}/upsell-pair`, kontroller `@Roles(ADMIN, SUPERADMIN)`;
 * - juftlik bo'lmaydi (catalog `ProductUpsellService.setPair`): o'zi bilan — 400; arxivdagi, rad etilgan yoki CPA
 *   o'chirilgan — 409. Qoldig'i 0, narxi tasdiqlanmagan yoki to'xtatilgan juftlik saqlanadi, lekin operator
 *   ekrani uni taklif qilmaydi (lead-service `offerView`: UNAVAILABLE → NO_PRICE → OUT_OF_STOCK).
 */

/** Juftlikni o'zgartira oladigan rollar — backend guard bilan bir xil. */
const PAIR_WRITERS: ReadonlySet<string> = new Set(['ADMIN', 'SUPERADMIN']);

export const canEditUpsellPair = (role: string | null | undefined): boolean => Boolean(role && PAIR_WRITERS.has(role));

/** Operatorga hozir taklif qilinmaslik sababi (operator ekranidagi `unavailableReason` bilan bir xil tartibda). */
export type PairBlocker = 'UNAVAILABLE' | 'NO_PRICE' | 'OUT_OF_STOCK';

type PairFields = Pick<AdminProduct, 'status' | 'isBlocked' | 'cpaEnabled' | 'approvedPrice'>;

/**
 * Juftlik mahsuloti operatorga taklif qilinadimi: sotuvda (faol, to'xtatilmagan, CPA yoqilgan), narxi tasdiqlangan,
 * bo'sh qoldig'i bor. `available` — `null`: qoldiq noma'lum (ombor javob bermadi) — to'siq hisoblanmaydi.
 */
export function pairBlocker(product: PairFields, available: number | null): PairBlocker | null {
  if (product.status !== 'ACTIVE' || product.isBlocked || !product.cpaEnabled) return 'UNAVAILABLE';
  if (product.approvedPrice === null || product.approvedPrice === undefined) return 'NO_PRICE';
  if (available !== null && available < 1) return 'OUT_OF_STOCK';
  return null;
}

/** Backend 409 beradigan mahsulot: arxivda, rad etilgan yoki CPA o'chirilgan. */
export const rejectedAsPair = (product: Pick<AdminProduct, 'status' | 'cpaEnabled'>): boolean =>
  product.status === 'ARCHIVED' || product.status === 'REJECTED' || !product.cpaEnabled;

export interface UpsellCandidate {
  product: AdminProductListItem;
  blocker: PairBlocker | null;
}

/**
 * Oynadagi tanlov ro'yxati: o'zi (400) va backend rad etadiganlar (409) chiqarilmaydi; taklif qilib bo'lmaydiganlari
 * (qoldiq 0, narx tasdiqlanmagan) — oxirida, tanlanmaydi. Ichida — nom bo'yicha (o'zbek alifbosi).
 */
export function upsellCandidates(items: readonly AdminProductListItem[], selfId: string): UpsellCandidate[] {
  const list = items
    .filter((item) => item.id !== selfId && !rejectedAsPair(item))
    .map((product) => ({ product, blocker: pairBlocker(product, product.stock ? product.stock.available : null) }));
  const byName = (a: UpsellCandidate, b: UpsellCandidate) => a.product.name.localeCompare(b.product.name, 'uz');
  return [...list.filter((item) => !item.blocker).sort(byName), ...list.filter((item) => item.blocker).sort(byName)];
}
