import type { ShipmentRequest } from '../../../features/wholesalerCabinet/api/cabinetApi';
import type { CabinetProduct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { addDays } from '../../../shared/lib/tashkentTime';

/** Backend (`DeclareInboundItemDto`, `DeclareInboundDto`): miqdor 1…1 000 000, 1…100 qator, izoh 500 belgigacha. */
export const MAX_QUANTITY = 1_000_000;
export const MAX_ROWS = 100;
export const NOTE_MAX = 500;
/** OMB-3: kelish kunida muddatga 60 kundan kam qolgan partiya sotuvga chiqmaydi. */
export const SALE_MIN_DAYS = 60;

export interface FormRow {
  key: number;
  productId: string;
  quantity: string;
  batch: string;
  expiryDate: string | null;
}

let rowKey = 0;
export const emptyRow = (productId = ''): FormRow => ({ key: (rowKey += 1), productId, quantity: '', batch: '', expiryDate: null });

/**
 * Tanlovdagi mahsulot holati: postavka faqat tasdiqlangan (`ACTIVE`) mahsulotga — backend boshqasini 400 bilan
 * qaytaradi. `OUT_OF_STOCK` ro'yxatlarda faol hisoblanadi (taklif §6: unga ham postavka ochiq bo'lsin).
 */
export type ProductState = 'approved' | 'review' | 'rejected' | 'draft' | 'blocked';

export function productState(product: Pick<CabinetProduct, 'status' | 'isBlocked'>): ProductState | null {
  if (product.status === 'ARCHIVED') return null;
  if (product.isBlocked) return 'blocked';
  if (product.status === 'ACTIVE' || product.status === 'OUT_OF_STOCK') return 'approved';
  if (product.status === 'PENDING_REVIEW') return 'review';
  if (product.status === 'REJECTED') return 'rejected';
  return 'draft';
}

/** Miqdor: faqat raqam, 1…1 000 000; aks holda `null`. */
export function parseQuantity(text: string): number | null {
  const value = text.trim();
  if (!/^\d+$/.test(value)) return null;
  const quantity = Number(value);
  return quantity >= 1 && quantity <= MAX_QUANTITY ? quantity : null;
}

export type ProductProblem = 'product' | 'duplicate' | 'unavailable';
export type DateProblem = 'required' | 'past';
export type ExpiryProblem = 'required' | 'past';

export interface RowCheck {
  product: ProductProblem | null;
  /** Takror bo'lsa — birinchi uchragan qator raqami (1 dan). */
  duplicateOf: number | null;
  quantity: boolean;
  expiry: ExpiryProblem | null;
}

export interface FormCheck {
  rows: RowCheck[];
  date: DateProblem | null;
  /** Xato maydonlar soni — «3 ta maydonni to'ldiring». */
  count: number;
}

export interface CheckInput {
  rows: readonly FormRow[];
  expectedAt: string | null;
  today: string;
  /** Tanlangan mahsulot postavkaga ochiqmi (tasdiqlangan). */
  deliverable: (productId: string) => boolean;
  /** Kategoriyasida yaroqlilik muddati kuzatiladimi (taklif — kategoriya `expiryTracked`). */
  tracked: (productId: string) => boolean;
}

/**
 * Forma tekshiruvi (komponentlar-E §11): har qatorda mahsulot (takrorsiz, tasdiqlangan) va miqdor, muddatli
 * kategoriyada yaroqlilik muddati (kelishdan keyin); kelish sanasi bugundan oldin emas.
 */
export function checkForm({ rows, expectedAt, today, deliverable, tracked }: CheckInput): FormCheck {
  const firstRow = new Map<string, number>();
  const checks = rows.map((row, index): RowCheck => {
    let product: ProductProblem | null = null;
    let duplicateOf: number | null = null;
    if (!row.productId) product = 'product';
    else if (firstRow.has(row.productId)) {
      product = 'duplicate';
      duplicateOf = (firstRow.get(row.productId) ?? 0) + 1;
    } else {
      firstRow.set(row.productId, index);
      if (!deliverable(row.productId)) product = 'unavailable';
    }
    let expiry: ExpiryProblem | null = null;
    if (row.productId && tracked(row.productId)) {
      if (!row.expiryDate) expiry = 'required';
      else if (row.expiryDate <= (expectedAt ?? today)) expiry = 'past';
    }
    return { product, duplicateOf, quantity: parseQuantity(row.quantity) === null, expiry };
  });
  const date: DateProblem | null = !expectedAt ? 'required' : expectedAt < today ? 'past' : null;
  const count = checks.reduce((total, row) => total + (row.product ? 1 : 0) + (row.quantity ? 1 : 0) + (row.expiry ? 1 : 0), date ? 1 : 0);
  return { rows: checks, date, count };
}

/** «3 mahsulot · 330 dona»: tanlangan mahsulotlar va to'g'ri kiritilgan miqdorlar yig'indisi. */
export function formTotals(rows: readonly FormRow[]): { count: number; quantity: number } {
  return rows.reduce(
    (total, row) => ({
      count: total.count + (row.productId ? 1 : 0),
      quantity: total.quantity + (row.productId ? parseQuantity(row.quantity) ?? 0 : 0),
    }),
    { count: 0, quantity: 0 },
  );
}

const DAY_MS = 86_400_000;
const dayValue = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/**
 * Muddat ogohlantirishi (holatlar 3): kelish kunida muddatgacha qolgan kun; 60 dan kam bo'lsa partiya qabul
 * qilinadi, lekin sotuvga chiqmaydi — sotuv uchun eng erta muddat `saleFrom` (kelish + 60 kun).
 */
export function expiryWindow(expiryDate: string, arrival: string): { daysLeft: number; short: boolean; saleFrom: string } {
  const daysLeft = Math.round((dayValue(expiryDate) - dayValue(arrival)) / DAY_MS);
  return { daysLeft, short: daysLeft < SALE_MIN_DAYS, saleFrom: addDays(arrival, SALE_MIN_DAYS) };
}

/** `POST /wholesaler/shipments` tanasi: partiya va muddat — faqat muddatli qatorda (backend ortiqcha maydonni rad etadi). */
export function buildRequest(rows: readonly FormRow[], expectedAt: string, note: string, tracked: (productId: string) => boolean): ShipmentRequest {
  const text = note.trim();
  return {
    expectedAt,
    ...(text ? { note: text } : {}),
    items: rows.map((row) => {
      const item = { productId: row.productId, quantity: parseQuantity(row.quantity) ?? 0 };
      if (!tracked(row.productId)) return item;
      const batch = row.batch.trim();
      return { ...item, ...(batch ? { batch } : {}), ...(row.expiryDate ? { expiryDate: row.expiryDate } : {}) };
    }),
  };
}

/** «Simsiz quloqchinlar · 1-qatorda»: mahsulot qaysi qatorda tanlangan (joriy qatordan tashqari). */
export function rowOfProduct(rows: readonly FormRow[], productId: string, exceptKey: number): number | null {
  const index = rows.findIndex((row) => row.productId === productId && row.key !== exceptKey);
  return index < 0 ? null : index + 1;
}

/** Shtrix-kod — mahsulot API sida yo'q; o'z postavkalaridagi qatordan olinadi (birinchi uchragani). */
export function barcodeMap(shipments: readonly { items: readonly { productId: string; barcode: string | null }[] }[]): Map<string, string> {
  const result = new Map<string, string>();
  for (const shipment of shipments) {
    for (const item of shipment.items) if (item.barcode && !result.has(item.productId)) result.set(item.productId, item.barcode);
  }
  return result;
}
