/**
 * Inventarizatsiya (FE-75, TZ 6.6 OMB-7): oyiga bir marta to‘liq va har kuni tanlab sanash; farq 0,5% dan oshsa
 * ogohlantirish. Backendda hali yo‘q — taklif docs/api-taklif/fe-75-inventarizatsiya.md (`/admin/inventory/counts`).
 */
export const COUNT_TYPES = ['FULL', 'SAMPLE'] as const;
/** `FULL` — oylik to‘liq (hamma SKU), `SAMPLE` — kunlik tanlab (server tanlagan bir nechta SKU). */
export type CountType = (typeof COUNT_TYPES)[number];

export const COUNT_STATUSES = ['PLANNED', 'COUNTING', 'REVIEW', 'COMPLETED', 'CANCELLED'] as const;
/**
 * `PLANNED` — rejalashtirilgan; `COUNTING` — sanalmoqda; `REVIEW` — sanash tugadi, farq bor — admin tasdig‘i kutilmoqda;
 * `COMPLETED` — yakunlandi (farqsiz yoki tasdiqlangan); `CANCELLED` — admin bekor qildi.
 */
export type CountStatus = (typeof COUNT_STATUSES)[number];

/** Ekrandagi holat: `REVIEW` va farq 0,5% dan oshgan — «Farq > 0,5%» (qizil). */
export type CountDisplayStatus = CountStatus | 'OVER_THRESHOLD';

/** Vazifa qayerdan: jadval (oy boshida to‘liq, har kuni tanlab) yoki admin qo‘lda. */
export type CountSource = 'SCHEDULE' | 'MANUAL';

export interface CountLine {
  variantId: string;
  productName: string;
  sku: string | null;
  barcode: string | null;
  cell: string | null;
  wholesalerId: string | null;
  wholesalerName: string | null;
  /**
   * Tizimdagi qoldiq — tovar birinchi sanalgan paytdagi «omborda» (server yozib qo‘yadi). Sanash tugaguncha `null`:
   * omborchi ko‘r-ko‘rona sanaydi (son tizimdagiga «moslanmasin»).
   */
  expected: number | null;
  /** Sanalgan son; `null` — hali sanalmagan. */
  counted: number | null;
  countedAt: string | null;
  /** Tasdiqdan keyin qoldiq tuzatilgan vaqt (farqi bor qatorlarda). */
  adjustedAt: string | null;
}

/** Vazifa yig‘indisi — farq foizi butun vazifa bo‘yicha (ombor aniqligi), qatorlarniki alohida. */
export interface CountSummary {
  lines: number;
  counted: number;
  /** Farqi bor (sanaldi ≠ tizimda) qatorlar. */
  differenceLines: number;
  /** Farqi 0,5% dan oshgan qatorlar. */
  overLines: number;
  expectedTotal: number;
  countedTotal: number;
  /** Σ|sanaldi − tizimda| — kam va ortiqcha bir-birini «yopmaydi». */
  absDifference: number;
  /** Σ(sanaldi − tizimda): manfiy — kamomad. */
  netDifference: number;
  /** absDifference ÷ expectedTotal × 100; tizimda 0 (va farq bor) — `null`. */
  percent: number | null;
  overThreshold: boolean;
}

export interface CountPerson {
  id: string | null;
  name: string | null;
}

export interface InventoryCount {
  id: string;
  number: string;
  type: CountType;
  status: CountStatus;
  source: CountSource;
  /** Reja kuni (Toshkent), `YYYY-MM-DD`. */
  plannedFor: string;
  note: string | null;
  createdAt: string | null;
  createdBy: CountPerson | null;
  startedAt: string | null;
  startedBy: CountPerson | null;
  finishedAt: string | null;
  finishedBy: CountPerson | null;
  approvedAt: string | null;
  approvedBy: CountPerson | null;
  approvalComment: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  summary: CountSummary;
  /** Ro‘yxatda bo‘sh (faqat yig‘indi), kartada — hamma qator. */
  lines: CountLine[];
}

export interface CountListParams {
  page: number;
  limit: number;
  status?: CountStatus;
}

export type CountStatusCounts = Record<CountStatus | 'OVER_THRESHOLD', number>;

export interface CountPage {
  items: InventoryCount[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: CountStatusCounts | null;
}

/** Ro‘yxat yoki vazifa: server yo‘li yo‘q (404 «Cannot …») — `available: false`. */
export type Maybe<T> = { available: true; data: T } | { available: false };

export interface CreateCountPayload {
  type: CountType;
  plannedFor: string;
  /** Faqat `SAMPLE`: nechta SKU sanaladi (1–50); qaysilari — server tanlaydi. */
  sampleSize?: number;
  note?: string;
}

/** Skan yoki qo‘lda kiritilgan son javobi: qator va vazifa jarayoni. */
export interface CountLineResult {
  line: CountLine;
  progress: { lines: number; counted: number };
}

/** Tasdiq natijasi: server tasdiqladi yoki (server yo‘li yo‘q) qoldiq mavjud tuzatish yo‘li bilan yangilandi. */
export type ApproveResult =
  | { mode: 'server'; count: InventoryCount }
  | { mode: 'adjusted'; adjusted: { variantId: string; delta: number; onHand: number }[] };
