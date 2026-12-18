import type { OrderStatus } from '../../orders/model/orderTypes';
import type {
  AdminShipment,
  ElchiWebhook,
  OrderParcelInfo,
  ParcelTab,
  ParcelView,
  ShipmentState,
  WebhookResult,
} from '../model/integrationTypes';
import { WEBHOOK_RESULTS } from '../model/integrationTypes';

/** Kompyuter va planshetda bir sahifada 10 ta (dizayn «1–10 / 29 ta posilka»); telefonda «Yana 10 ta». */
export const PAGE_SIZE = 10;

/** Tab → backend so'rovi: `shipmentState` (backendda bor) va `view` (taklif §1). */
export function tabQuery(tab: ParcelTab): { state: ShipmentState; view?: ParcelView } {
  switch (tab) {
    case 'elchi':
      return { state: 'created', view: 'AT_ELCHI' };
    case 'delivered':
      return { state: 'created', view: 'DELIVERED' };
    case 'problem':
      return { state: 'all', view: 'PROBLEM' };
    case 'queue':
      return { state: 'missing' };
    default:
      return { state: 'all' };
  }
}

/** «L-1166», «l1166», «1166» → «1166» (backend `orderId` — ^[1-9]\d*$). Boshqa matn — `null`. */
export function orderIdFromSearch(text: string): string | null {
  const match = /^\s*(?:l-?)?([1-9]\d{0,17})\s*$/i.exec(text);
  return match ? match[1] : null;
}

/** Faqat raqam (trek — Elchi posilka id si). */
export const isTrackNumber = (text: string) => /^[1-9]\d{0,17}$/.test(text.trim());

/**
 * Elchi webhook lug'ati → buyurtma holati (backend `ELCHI_STATUS_ALIASES` + `targetOf`): xom holat → normal holat →
 * bizdagi holat. `null` — holatga ta'siri yo'q (Elchi'ga topshirildi holatini akt qo'yadi).
 */
export const ELCHI_ALIASES: Readonly<Record<string, string>> = {
  created: 'shipment_created',
  new: 'shipment_created',
  received: 'received',
  'on the road': 'on_the_road',
  on_the_road: 'on_the_road',
  waiting: 'on_the_road',
  waiting_customer: 'on_the_road',
  sold: 'sold',
  delivered: 'delivered',
  cancelled: 'cancelled',
  canceled: 'cancelled',
  'cancelled (sent)': 'cancelled',
  returned_to_market: 'returned',
  returned: 'returned',
  paid: 'paid',
  partly_paid: 'partly_paid',
  closed: 'closed',
};

/**
 * «Holatlar mosligi» jadvali — backend `ELCHI_STATUS_ALIASES` + `targetOf` bo'yicha (dizayndan farqi: «cancelled (sent)»
 * backendda `cancelled` ga teng — «Rad etildi»; `closed` holatga ta'sir qilmaydi; `partly_paid` — «Yetkazildi»).
 */
export const STATUS_MAP: ReadonlyArray<{ raw: readonly string[]; ours: OrderStatus | null; meaning: 'created' | 'road' | 'sold' | 'cancelled' | 'returning' | 'paid' | 'closed' }> = [
  { raw: ['created', 'new', 'received'], ours: 'HANDED_TO_ELCHI', meaning: 'created' },
  { raw: ['on the road', 'waiting', 'waiting_customer'], ours: 'IN_TRANSIT', meaning: 'road' },
  { raw: ['sold', 'delivered', 'partly_paid'], ours: 'DELIVERED', meaning: 'sold' },
  { raw: ['cancelled', 'cancelled (sent)'], ours: 'REFUSED', meaning: 'cancelled' },
  { raw: ['returned', 'returned_to_market'], ours: 'RETURNING', meaning: 'returning' },
  { raw: ['paid'], ours: 'REMITTED', meaning: 'paid' },
  { raw: ['closed'], ours: null, meaning: 'closed' },
];

/** Normal Elchi holati → bizdagi maqsad holat (`null` — ta'siri yo'q). Topshirilgunga qadar «bekor» — Bekor qilindi. */
export function elchiTarget(status: string, current?: string | null): OrderStatus | null {
  const normal = ELCHI_ALIASES[status.trim().toLowerCase()] ?? status.trim().toLowerCase();
  switch (normal) {
    case 'on_the_road':
      return 'IN_TRANSIT';
    case 'delivered':
    case 'sold':
    case 'partly_paid':
      return 'DELIVERED';
    case 'paid':
      return 'REMITTED';
    case 'returned':
      return 'RETURNING';
    case 'cancelled':
      return current && ['CONFIRMED', 'PICKING', 'PACKED'].includes(current) ? 'CANCELLED' : 'REFUSED';
    default:
      return null;
  }
}

/** Elchi holati ekranda: normal nom (`on_the_road`) xom ko'rinishga («on the road») o'giriladi. */
export function elchiStatusText(status: string | null | undefined): string {
  if (!status) return '—';
  if (status === 'on_the_road') return 'on the road';
  if (status === 'shipment_created') return 'created';
  return status;
}

export type WebhookTransition =
  | { kind: 'changed'; from: string | null; to: string; via: string[] }
  | { kind: 'rejected'; from: string; to: string }
  | { kind: 'unchanged'; at: string | null };

const STATUS_TOKEN = /^[A-Z_]+$/;

/**
 * «Bizda» ustuni: avval taklif maydonlari (`fromStatus`, `toStatus`), bo'lmasa backend `detail` matni —
 * «IN_TRANSIT → DELIVERED: faqat oldinga» (rad), «holatga ta’siri yo‘q: received (HANDED_TO_ELCHI)» (o'zgarmadi),
 * «oraliq: A → B → C» (bir necha qadam). Qo'llangan, `detail` siz qator — maqsad holat Elchi holatidan.
 */
export function webhookTransition(row: Pick<ElchiWebhook, 'result' | 'detail' | 'status' | 'fromStatus' | 'toStatus'>): WebhookTransition {
  const detail = row.detail?.trim() ?? '';
  if (row.result === 'REJECTED') {
    const match = /^([A-Z_]+)\s*→\s*([A-Z_]+)/.exec(detail);
    const from = row.fromStatus ?? match?.[1] ?? null;
    const to = row.toStatus ?? match?.[2] ?? elchiTarget(row.status) ?? null;
    if (from && to) return { kind: 'rejected', from, to };
    return { kind: 'unchanged', at: from };
  }
  if (row.result === 'APPLIED') {
    const path = /^oraliq:\s*(.+)$/.exec(detail)?.[1].split('→').map((part) => part.trim()).filter((part) => STATUS_TOKEN.test(part)) ?? [];
    const to = row.toStatus ?? path[path.length - 1] ?? elchiTarget(row.status);
    if (to) return { kind: 'changed', from: row.fromStatus ?? null, to, via: path.slice(0, -1) };
    return { kind: 'unchanged', at: null };
  }
  const noEffect = /\(([A-Z_]+)\)\s*$/.exec(detail);
  return { kind: 'unchanged', at: row.fromStatus ?? noEffect?.[1] ?? null };
}

/** Natija nomi (backend + taklif); noma'lumi — `IGNORED` ko'rinishida. */
export const webhookResult = (value: string): WebhookResult => (WEBHOOK_RESULTS as readonly string[]).includes(value) ? (value as WebhookResult) : 'IGNORED';

/** Admin «Holatni yangilash» yozuvi (backend `refresh:<trek>:<holat>` event_id bilan yozadi). */
export const isRefreshEvent = (eventId: string) => eventId.startsWith('refresh:');

/** Qator kaliti: dublikat yozuvi bir xil event_id bilan keladi. */
export const webhookKey = (row: Pick<ElchiWebhook, 'eventId' | 'id' | 'processedAt'>) => row.id ?? `${row.eventId}@${row.processedAt}`;

/** Yetkazish turi va pul: qaytgan/rad etilgan posilkada «olinmadi». */
const NOT_COLLECTED = new Set(['REFUSED', 'RETURNING', 'RETURNED_GRADED', 'CANCELLED', 'RETURN_REQUESTED']);
export function collectNote(row: Pick<AdminShipment, 'orderStatus' | 'whereDeliver'>): 'notCollected' | 'center' | 'door' | null {
  if (NOT_COLLECTED.has(row.orderStatus)) return 'notCollected';
  if (row.whereDeliver === 'ADDRESS') return 'door';
  if (row.whereDeliver === 'CENTER') return 'center';
  return null;
}

/** «ELCHI_REJECTED: Manzil topilmadi» → kod va matn (backend `elchi_error` = «SABAB: xabar»). */
export function errorParts(error: string | null | undefined): { code: string | null; text: string } | null {
  const value = error?.trim();
  if (!value) return null;
  const match = /^([A-Z0-9_]{2,40}):\s*(.+)$/s.exec(value);
  return match ? { code: match[1], text: match[2] } : { code: null, text: value };
}

export type QueueRowState = 'failed' | 'queued' | 'created' | 'unknown';

/**
 * Navbat qatori: xato (Elchi rad etdi — qo'lda qayta yuborish), navbatda (avtomatik qayta urinadi), yaratildi.
 * Manba: taklif `queue`/`elchiState`/`elchiError`; bo'lmasa — buyurtma kartasidagi posilka (`GET /admin/orders/{id}`).
 */
export function queueRow(row: AdminShipment, info: OrderParcelInfo | null | undefined): { state: QueueRowState; error: string | null; code: string | null; attempts: number | null; at: string | null; next: string | null } {
  const queue = row.queue ?? null;
  const elchiState = row.elchiState ?? info?.state ?? null;
  const error = row.elchiError ?? queue?.lastError ?? info?.error ?? null;
  const failed = queue?.status === 'FAILED' || elchiState === 'FAILED';
  const created = Boolean(row.shipmentId) || queue?.status === 'CREATED' || elchiState === 'CREATED';
  const state: QueueRowState = failed ? 'failed' : created ? 'created' : elchiState === 'PENDING' || queue ? 'queued' : 'unknown';
  return { state, error, code: queue?.lastErrorCode ?? null, attempts: queue?.attempts ?? null, at: queue?.lastAttemptAt ?? null, next: queue?.nextAttemptAt ?? null };
}

/** Qayta yuborish: posilka so'rovi rad etilgan (FAILED) va buyurtma hali topshirilmagan (backend `BEFORE_HANDOVER`). */
export const canResend = (state: QueueRowState, orderStatus: string) => state === 'failed' && ['CONFIRMED', 'PICKING', 'PACKED'].includes(orderStatus);

/** «Holatni yangilash» — backend `AT_ELCHI`: trek bor va posilka Elchi'da, yakuni hali kelmagan (aks holda 409). */
const AT_ELCHI = new Set(['HANDED_TO_ELCHI', 'IN_TRANSIT']);
export const canRefresh = (row: Pick<AdminShipment, 'shipmentId' | 'orderStatus'>) => Boolean(row.shipmentId) && AT_ELCHI.has(row.orderStatus);

/** Act raqami (backend `handoverActNumber`): «T-0042». */
export const actCode = (id: string) => `T-${id.padStart(4, '0')}`;

/** Tana JSON — chiroyli, sirsiz (backend `payload` allaqachon sirsiz). */
export function prettyPayload(payload: unknown): string {
  try {
    return JSON.stringify(payload ?? {}, null, 2);
  } catch {
    return '{}';
  }
}

/** Davomiylik: «4 soat 32 daqiqa». */
export function sinceParts(from: string, now: number): { hours: number; minutes: number } | null {
  const at = Date.parse(from);
  if (Number.isNaN(at)) return null;
  const total = Math.max(0, Math.floor((now - at) / 60_000));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}
