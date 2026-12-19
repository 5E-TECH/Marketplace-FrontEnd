/**
 * Admin → «Integratsiyalar» (FE-37; dizayn admin-elchi-posilkalar №161, admin-integratsiya-jurnali №162).
 *
 * Backend (be908a7) `admin/integration/*`: posilkalar (`GET shipments`), webhook jurnali (`GET webhooks`), viloyatlarni
 * sinxronlash (`POST geo/sync`); buyurtma kartasidagi `POST admin/orders/{id}/elchi/resend|refresh`. «?» bilan
 * belgilangan maydonlar va «Jurnal» bo'limi — taklif (docs/api-taklif/fe-37-admin-integratsiya.md): backend bermasa
 * ekran ularsiz ishlaydi (ustun yashirinadi, qism ko'rinmaydi), soxta qiymat chizilmaydi.
 */

/** Backend `shipmentState`: hammasi, Elchi posilkasi bor, yaratilmagan (navbatda). */
export type ShipmentState = 'all' | 'created' | 'missing';
/** «Posilkalar» tablari. */
export type ParcelTab = 'elchi' | 'delivered' | 'problem' | 'queue' | 'all';
/** Taklif §1 `view` — Elchi'dagi (yakunlanmagan), yetkazilgan, muammoli. */
export type ParcelView = 'AT_ELCHI' | 'DELIVERED' | 'PROBLEM';
/** `checkout.parcel.elchi_state` — posilka so'rovi holati. */
export type ElchiParcelState = 'PENDING' | 'CREATED' | 'FAILED';
/** `integration.parcel_request.status` (BE-20). */
export type QueueStatus = 'PENDING' | 'CREATED' | 'FAILED' | 'CANCEL_PENDING' | 'CANCELLED';

/** Taklif §1: yaratish navbatidagi so'rov — urinishlar va Elchi'ning oxirgi javobi. */
export interface ShipmentQueue {
  status: QueueStatus;
  attempts: number;
  /** «vaqt tugadi (15 s)», «503», Elchi xato matni — sirsiz. */
  lastError: string | null;
  /** HTTP kodi (400, 503) yoki `TIMEOUT`. */
  lastErrorCode: string | null;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
}

export interface ShipmentAct {
  id: string;
  /** «T-0228» */
  code: string;
  at: string;
}

/** Taklif §1: nomuvofiqlik — bizdagi holat Elchi'dagidan farq qiladi (masalan, Elchi qaytardi, ombor qabul qilmagan). */
export interface ShipmentMismatch {
  kind: 'RETURN_NOT_RECEIVED' | 'STATUS_MISMATCH' | 'NO_WEBHOOK';
  since: string;
}

/** `GET /admin/integration/shipments` qatori (backend `AdminShipmentsQueryDto` javobi) + taklif maydonlari. */
export interface AdminShipment {
  id: string;
  salesOrderId: string;
  shopId: string;
  elchiMarketId: string | null;
  /** Elchi posilka id si (trek); yaratilmagan bo'lsa `null`. */
  shipmentId: string | null;
  trackingUrl: string | null;
  status: string;
  subtotal: number;
  deliveryFee: number;
  /** «Olganda to‘lanadi» — buyurtmaga muhrlangan summa. */
  codAmount: number;
  orderStatus: string;
  paymentMethod: string;
  buyerName: string | null;
  deliveryAddress: string | null;
  whereDeliver: 'CENTER' | 'ADDRESS' | null;
  createdAt: string;
  updatedAt: string;
  // ── taklif §1 ──
  elchiState?: ElchiParcelState | null;
  /** `checkout.parcel.elchi_error`: «ELCHI_REJECTED: …» (Elchi rad etgan 4xx) yoki «INVALID_EVENT: …». */
  elchiError?: string | null;
  queue?: ShipmentQueue | null;
  productName?: string | null;
  productCount?: number | null;
  regionName?: string | null;
  districtName?: string | null;
  act?: ShipmentAct | null;
  /** Elchi'dagi oxirgi holat (webhook lug'ati, xom ko'rinishda: «on the road», «returned_to_market»). */
  elchiStatus?: string | null;
  elchiStatusAt?: string | null;
  mismatch?: ShipmentMismatch | null;
}

export interface ShipmentCounts {
  atElchi: number;
  delivered: number;
  problem: number;
  queue: number;
  all: number;
}

export interface ShipmentPage {
  items: AdminShipment[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Taklif §1: tab sonlari. */
  counts?: ShipmentCounts | null;
}

export interface ShipmentQuery {
  state: ShipmentState;
  view?: ParcelView;
  search?: string;
  productId?: string;
  regionSoato?: string;
  actId?: string;
  handedFrom?: string;
  handedTo?: string;
  page: number;
  limit: number;
}

/** Javob va qaysi taklif parametri qo'llanmagani (backend 400 bilan rad etgani). */
export interface ShipmentResult {
  page: ShipmentPage;
  dropped: string[];
  /** Qidiruv backendda yo'q bo'lganda raqam trek (`shipmentId`) bo'yicha izlandi. */
  searchedTrack: boolean;
  /** Qidiruv backendda yo'q: shu tabning oxirgi N posilkasi ichida (buyurtma raqami, trek, mijoz) izlandi; aks holda `null`. */
  searchedLocal: number | null;
}

// ── Webhook jurnali ──

/** Backend natijalari (`APPLIED|NOOP|REJECTED|IGNORED`) + taklif §2 (`DUPLICATE`, `UNKNOWN_PARCEL`). */
export type WebhookResult = 'APPLIED' | 'NOOP' | 'REJECTED' | 'IGNORED' | 'DUPLICATE' | 'UNKNOWN_PARCEL';
export const WEBHOOK_RESULTS: readonly WebhookResult[] = ['APPLIED', 'NOOP', 'REJECTED', 'IGNORED', 'DUPLICATE', 'UNKNOWN_PARCEL'];

/** `GET /admin/integration/webhooks` qatori (`checkout.elchi_webhook_event`) + taklif maydonlari. */
export interface ElchiWebhook {
  eventId: string;
  shipmentId: string | null;
  sellerOrderId: string | null;
  /** Normal holat (`on_the_road`, `sold`, `returned`…). */
  status: string;
  occurredAt: string | null;
  processedAt: string;
  result: string;
  /** «IN_TRANSIT → DELIVERED: faqat oldinga», «holatga ta’siri yo‘q: received (HANDED_TO_ELCHI)», «oraliq: A → B → C». */
  detail: string | null;
  orderId: string | null;
  /** Normal hodisa (sirsiz). */
  payload: Record<string, unknown> | null;
  // ── taklif §2 ──
  /** Qator kaliti: dublikat yozuvi o'z `id` si bilan (event_id takrorlanadi). */
  id?: string | null;
  /** Elchi yuborgan xom holat («cancelled (sent)», «returned_to_market»). */
  rawStatus?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  /** Dublikat — asl yozuv qabul qilingan vaqt. */
  duplicateOf?: string | null;
  /** Noma'lum posilka — Elchi yuborgan `external_order_id`. */
  externalOrderId?: string | null;
  /** Bizning javob kodi (201/200). */
  responseCode?: number | null;
}

export interface WebhookCounts {
  ALL: number;
  APPLIED: number;
  NOOP: number;
  REJECTED: number;
  DUPLICATE?: number;
  UNKNOWN_PARCEL?: number;
}

export interface WebhookPage {
  items: ElchiWebhook[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts?: WebhookCounts | null;
}

export interface WebhookQuery {
  orderId?: string;
  result?: WebhookResult;
  eventId?: string;
  page: number;
  limit: number;
}

// ── Viloyatlar ──

/** `POST /admin/integration/geo/sync` → `GeoSyncResultDto`. */
export interface GeoSyncResult {
  regions: number;
  districts: number;
  added: number;
  updated: number;
  deleted: number;
}

// ── Buyurtma amallari (admin-buyurtma-karta bilan umumiy backend) ──

/** `POST /admin/orders/{id}/elchi/refresh` → `ElchiRefreshDto`. */
export interface ElchiRefreshResult {
  orderId: string;
  elchiStatus: string | null;
  status: string;
  applied: boolean;
  detail: string | null;
}

/** `POST /admin/orders/{id}/elchi/resend` → `ElchiResendDto`. */
export interface ElchiResendResult {
  orderId: string;
  elchiState: string;
}

/** `GET /admin/orders/{id}` dan posilka qismi — navbat qatori va qayta yuborish oynasi uchun. */
export interface OrderParcelInfo {
  orderId: string;
  state: ElchiParcelState | null;
  error: string | null;
  track: string | null;
  productName: string | null;
  quantity: number | null;
  regionName: string | null;
  districtName: string | null;
  act: { code: string; at: string } | null;
  lastWebhookAt: string | null;
}

// ── Taklif §3: holat xulosasi (KPI, diqqat talab qiladi, bugungi tekshiruvlar) ──

export type ElchiApiState = 'UP' | 'DOWN' | 'NOT_CONNECTED';

export interface AttentionItem {
  orderId: string;
  kind: ShipmentMismatch['kind'];
  productName: string | null;
  since: string;
  ourStatus: string;
  elchiStatus: string | null;
  elchiStatusAt: string | null;
  /** Qaytgan posilka akti («QQ-0018») va kim skanerlagan. */
  act: { code: string; by: string | null; at: string | null } | null;
  /** Oxirgi webhook — «Webhookni ko‘rish». */
  eventId: string | null;
  codAmount: number | null;
}

export interface IntegrationSummary {
  api: { state: ElchiApiState; errors5m: number; alertThreshold: number; downSince: string | null; checkedAt: string | null };
  queue: { pending: number; failed: number; since: string | null; failedOrderId: string | null };
  atElchi: { total: number; inTransit: number; returning: number };
  finishedToday: { total: number; delivered: number; refused: number };
  checksToday: { createFailed: number; unknownParcel: number; rejected: number; rejectedOrderId: string | null; duplicate: number; duplicateOrderId: string | null };
  attention: AttentionItem[];
}

/** `GET /warehouse/handover-acts` (BE-19) — oxirgi aktlar. */
export interface HandoverActRow {
  id: string;
  parcelCount: number;
  createdAt: string;
  /** Aktdagi Elchi posilkasi bor qatorlar (akt faqat posilkasi borlardan tuziladi). */
  created: number;
}

// ── Taklif §4: «Jurnal» — postback, CAPI, SMS, karta to'lovi, DLQ ──

export type ChannelKey = 'POSTBACK' | 'CAPI' | 'SMS' | 'CARD_PAYOUT' | 'DLQ';
export type ChannelState = 'OK' | 'RETRYING' | 'ERROR' | 'NOT_CONNECTED' | 'EMPTY' | 'HAS_MESSAGES';

export interface IntegrationChannel {
  key: ChannelKey;
  state: ChannelState;
  /** Oxirgi yuborish: vaqt, hodisa, obyekt. */
  last: { at: string; event: string | null; orderId: string | null; code: number | null } | null;
  queued: number;
  failed7d: number;
  failedOrderId: string | null;
  /** Navbatdagi so'rov egasi (postback — sotuvchi). */
  queuedOwner: string | null;
  /** Xato bor kanal: qisqa sabab («token yaroqsiz»). */
  error: string | null;
  errorOrderId: string | null;
  /** DLQ — xabarlar soni va eng eskisi. */
  messages: number;
  oldestAt: string | null;
  oldestConsumer: string | null;
}

export type DeliveryChannel = 'POSTBACK' | 'CAPI' | 'SMS';
export type DeliveryStatus = 'PENDING' | 'FAILED' | 'SKIPPED' | 'SENT';

export interface DeliveryAttempt {
  n: number;
  at: string;
  /** HTTP kodi; `null` — javob yo'q (vaqt tugadi). */
  code: number | null;
  /** `DONE` | `FAILED` | `WAITING` (kutilmoqda) | `PLANNED` (rejada). */
  state: 'DONE' | 'FAILED' | 'WAITING' | 'PLANNED';
  error: string | null;
}

export interface IntegrationDelivery {
  id: string;
  channel: DeliveryChannel;
  /** `lead` | `rejected` | `delivered` | `test` | `Lead` | `order_confirmed` | `order_shipped`… */
  event: string;
  orderId: string | null;
  leadId: string | null;
  streamCode: string | null;
  sellerName: string | null;
  /** Qabul qiluvchi: «[treker domeni]», «Meta piksel», «lid telefoni». */
  recipient: string;
  attempts: number;
  maxAttempts: number;
  responseCode: number | null;
  /** «vaqt tugadi», «token yaroqsiz». */
  error: string | null;
  status: DeliveryStatus;
  nextAttemptAt: string | null;
  createdAt: string;
  updatedAt: string;
  // tafsilot (`GET …/deliveries/{id}`)
  request?: { url: string; method: string | null; params: Record<string, string> } | null;
  attemptLog?: DeliveryAttempt[] | null;
}

export interface DeliveryCounts {
  ALL: number;
  PENDING: number;
  FAILED: number;
  SKIPPED: number;
}

export interface DeliveryPage {
  items: IntegrationDelivery[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: DeliveryCounts | null;
}

export interface DeliveryQuery {
  status?: DeliveryStatus;
  channel?: DeliveryChannel;
  event?: string;
  search?: string;
  from: string;
  to: string;
  page: number;
  limit: number;
}

export interface CardPayout {
  id: string;
  at: string;
  sellerName: string;
  requestedAt: string;
  cardMasked: string;
  amount: number;
  requested: number;
  code: string | null;
  error: string | null;
  status: 'FAILED' | 'PAID' | 'PENDING';
}

export interface DlqMessage {
  id: string;
  at: string;
  event: string;
  orderId: string | null;
  note: string | null;
  consumer: string;
  attempts: number;
  error: string | null;
}
