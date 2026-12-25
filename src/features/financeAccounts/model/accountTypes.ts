import type { RemittanceDay } from '../../financeReconciliation/model/reconciliationTypes';

/**
 * Moliya «Hisoblar», «Elchi bilan hisob-kitob» va buyurtma pul izi (FE-42; dizayn moliya-hisoblar №221,
 * moliya-elchi-hisobi №220, moliya-pul-izi №222). Hisoblar, yozuvlar, kechki tekshiruv, Elchi hisobi va posilkalar —
 * backend BE-62 (`GET /admin/finance/accounts`, `…/accounts/{type}/{ownerId|-}/entries`, `…/elchi-account`,
 * `…/elchi-account/parcels`): tiplar backend DTO larini aynan takrorlaydi (`src/shared/api/contractAssertions.ts`
 * tekshiradi). Pul izi va eksportlar backendda hali yo'q — taklif (docs/api-taklif/fe-42-moliya-hisoblar.md).
 */

/**
 * Hisob turi (`FinanceAccountType`, backend tartibi). `COD_CLEARING` — mijoz puli kliringi, texnik hisob. `OPERATOR` —
 * mustaqil operator haqi (BE-81, backend 0d2c3b2).
 */
export type AccountType = 'PLATFORM_SERVICE' | 'CALL_CENTER' | 'WHOLESALER' | 'AFFILIATE' | 'OPERATOR' | 'ELCHI' | 'TAX' | 'COD_CLEARING';
export const ACCOUNT_TYPES: readonly AccountType[] = ['PLATFORM_SERVICE', 'CALL_CENTER', 'WHOLESALER', 'AFFILIATE', 'OPERATOR', 'ELCHI', 'TAX', 'COD_CLEARING'];
/** Egasi bor turlar (backend `FINANCE_OWNER_ACCOUNT_TYPES`): hisob ega bo'yicha (yo'lda ega ID si), qolganlari — bitta tizim hisobi (yo'lda «-»). */
export const OWNER_TYPES: readonly AccountType[] = ['WHOLESALER', 'AFFILIATE', 'OPERATOR'];

/** Yozuv holati (`ledger_entry.state`): HOLD → AVAILABLE; qaytarishda asl yozuv va ko'zgusi REVERSED. */
export type EntryState = 'HOLD' | 'AVAILABLE' | 'REVERSED';
export const ENTRY_STATES: readonly EntryState[] = ['HOLD', 'AVAILABLE', 'REVERSED'];
/** Ekrandagi holat nishoni (hisob yozuvlarida — backend holati; pul izida asl teskari yozuv — oldingi holati). */
export type EntryView = EntryState;

/**
 * Jurnal turi (`journal.kind`). `STORAGE_FEE` — kunlik saqlash xizmati (BE-118, optovik −, platforma +), `EARLY_PAYMENT` —
 * «To‘landi» bosilgan erta to'lov (BE-120, `early-payment:<id>`).
 */
export type JournalKind =
  | 'ORDER_DELIVERED' | 'ORDER_REFUSED' | 'ORDER_REVERSAL' | 'ELCHI_SETTLEMENT' | 'WITHDRAWAL_PAID' | 'WHOLESALER_PAID' | 'STORAGE_FEE'
  | 'EARLY_PAYMENT' | 'OPERATOR_FEE';

/**
 * Yozuv asosi (`ledger_entry.line_kind`, split.ts; `DELIVERY_ROUNDING` — BE-54 yaxlitlash qoldig'i; `STORAGE_FEE` — BE-118;
 * `EARLY_PAYMENT` va platforma foizi `EARLY_PAYMENT_FEE` — BE-120).
 */
export type LineKind =
  | 'WHOLESALER_BASE' | 'AFFILIATE_FEE' | 'AFFILIATE_MARKUP' | 'CALL_CENTER_FEE' | 'PLATFORM_SERVICE' | 'PLATFORM_MARKUP'
  | 'HIDDEN_DELIVERY' | 'REFUSAL_FEE' | 'COD_RECEIVABLE' | 'ELCHI_KEPT' | 'DELIVERY_ROUNDING' | 'WITHDRAWAL' | 'WITHDRAWAL_TAX'
  | 'WITHDRAWAL_NET' | 'WHOLESALER_PAYOUT' | 'STORAGE_FEE' | 'EARLY_PAYMENT' | 'EARLY_PAYMENT_FEE' | 'OPERATOR_FEE';

/** `FinanceAccountTypeTotalDto` — bitta tur bo'yicha jami (kesh). */
export interface AccountTypeTotal {
  type: AccountType;
  ownerScoped: boolean;
  technical: boolean;
  accountId: string | null;
  accountCount: number;
  hold: number;
  available: number;
  balance: number;
  reversed: number;
  feeHeld: number;
  nightlyDiff: number | null;
}

/** `FinanceAccountTotalsDto` — hamma hisoblar: Σ balans 0 bo'lishi kerak (`zeroSum`). */
export interface AccountTotals {
  hold: number;
  available: number;
  balance: number;
  reversed: number;
  zeroSum: boolean;
}

/** `FinanceAccountDiffDto` — kechki tekshiruvda farqi bor hisob. */
export interface AccountDiff {
  accountId: string;
  type: AccountType;
  ownerId: string | null;
  hold: number;
  holdSum: number;
  available: number;
  availableSum: number;
  reversedSum: number;
  diff: number;
}

/** `FinanceBalanceCheckDto` — oxirgi kechki (03:00) MOL-1 tekshiruvi. */
export interface BalanceCheck {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean;
  diffAbsTotal: number;
  stale: boolean;
  accountDiffCount: number;
  accountDiffs: AccountDiff[];
  unbalancedJournalCount: number;
  grossMismatchCount: number;
  openRemittanceCount: number;
}

/** `FinanceAccountDto` — hisob qatori. Ega ismi va kartasi backendda yo'q — FE o'zi topadi. */
export interface FinanceAccount {
  accountId: string | null;
  type: AccountType;
  ownerId: string | null;
  hold: number;
  available: number;
  balance: number;
  reversed: number;
  feeHeld: number;
  nightlyDiff: number | null;
  createdAt: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** `FinanceAccountsDto` — `GET /admin/finance/accounts`. `owners` — faqat `type=WHOLESALER|AFFILIATE` bilan. */
export interface AccountsOverview {
  generatedAt: string;
  types: AccountTypeTotal[];
  totals: AccountTotals;
  check: BalanceCheck | null;
  owners: Page<FinanceAccount> | null;
}

/** `GET /admin/finance/accounts` so'rovi: faqat shu to'rt parametr (boshqasi — 400). */
export interface AccountsQuery {
  type?: AccountType;
  ownerId?: string;
  page?: number;
  limit?: number;
}

/** Hisob manzili (yo'l `accounts/{type}/{ownerId|-}/entries`): tizim hisobida `ownerId` — null. */
export interface AccountRef {
  type: AccountType;
  ownerId: string | null;
}

/** `FinanceAccountEntryDto`. */
export interface LedgerEntry {
  id: string;
  journalId: string;
  journalKind: JournalKind;
  lineKind: LineKind;
  state: EntryState;
  amount: number;
  itemSeq: number;
  productId: string | null;
  quantity: number | null;
  orderId: string | null;
  orderNumber: string | null;
  leadId: string | null;
  referenceId: string;
  reversesEntryId: string | null;
  occurredAt: string;
  createdAt: string;
  availableAt: string | null;
  reversedAt: string | null;
  feeHoldStatus: 'HELD' | 'CANCELLED' | null;
}

/** `FinanceAccountVerificationDto` — jonli MOL-1 (butun hisob, filtrlarsiz). */
export interface AccountVerification {
  entries: number;
  holdSum: number;
  availableSum: number;
  reversedSum: number;
  entriesSum: number;
  diff: number;
  ok: boolean;
}

/** `FinanceAccountEntryPageDto`. */
export interface EntriesPage extends Page<LedgerEntry> {
  account: FinanceAccount;
  verification: AccountVerification;
}

/** Yozuvlar filtri (`FinanceAccountEntriesQueryDto`). */
export interface EntriesQuery {
  state?: EntryState;
  journalKind?: JournalKind;
  from?: string;
  to?: string;
  search?: string;
  page: number;
  limit: number;
}

// ── Elchi hisobi (`ElchiAccountDto`) ──

export type AgeBucketKey = 'D0_2' | 'D3_7' | 'D8_PLUS';
export const AGE_BUCKETS: readonly AgeBucketKey[] = ['D0_2', 'D3_7', 'D8_PLUS'];

/** `ElchiMoneyCountDto` / `LateSummaryDto`. */
export interface MoneyCount {
  count: number;
  amount: number;
}

/** `ElchiAgeBucketDto`. */
export interface AgeBucket extends MoneyCount {
  bucket: AgeBucketKey;
  minDays: number;
  maxDays: number | null;
  late: boolean;
}

/** `ElchiAwaitingDto` — Elchi'dan kutilayotgan (hamma yoshda), guruhlar, kechikkan, hali muddati kelmagan. */
export interface ElchiAwaiting extends MoneyCount {
  buckets: AgeBucket[];
  late: MoneyCount;
  notYetDue: MoneyCount;
}

/** `ElchiStuckDto`. */
export interface StuckMoney {
  count: number;
  expected: number;
  paid: number;
}

/** `ElchiLedgerBridgeDto` — Elchi'dan kutilgan (ledger) = sverka qismlari; `unexplained` doim 0. */
export interface ElchiLedgerBridge {
  codHold: number;
  hiddenDeliveryHold: number;
  expected: number;
  orders: number;
  outstanding: number;
  partialPaid: MoneyCount;
  mismatch: StuckMoney;
  resolved: StuckMoney;
  other: MoneyCount;
  unexplained: number;
}

/** `ElchiBalanceLineDto`. */
export interface ElchiBalanceLine {
  lineKind: LineKind;
  state: EntryState;
  orders: number;
  amount: number;
}

/** `ElchiBalanceDto` — ELCHI hisobi: + — platforma Elchi'ga qarz. */
export interface ElchiBalance {
  accountId: string | null;
  hold: number;
  available: number;
  reversed: number;
  balance: number;
  lines: ElchiBalanceLine[];
  ok: boolean;
}

/** `ElchiTransfersDto` — o'tkazma kunlari (FE-19 `reconciliation/days` bilan bir xil). */
export interface ElchiTransfers {
  from: string;
  to: string;
  days: RemittanceDay[];
}

/** `ElchiAccountDto` — `GET /admin/finance/elchi-account`. */
export interface ElchiAccount {
  generatedAt: string;
  today: string;
  awaiting: ElchiAwaiting;
  ledger: ElchiLedgerBridge;
  balance: ElchiBalance;
  transfers: ElchiTransfers;
}

/** `ElchiParcelDto` — puli to'liq kelmagan yetkazilgan posilka. */
export interface ElchiParcel {
  orderId: string;
  orderNumber: string | null;
  shipmentId: string | null;
  productName: string | null;
  deliveryMode: 'CENTER' | 'DOOR' | null;
  state: 'NOT_REPORTED' | 'PENDING' | 'PARTIAL';
  remittanceItemId: string | null;
  finishedAt: string;
  finishedOn: string;
  ageDays: number;
  bucket: AgeBucketKey;
  sverkaDay: string;
  lateDays: number | null;
  expectedAmount: number;
  paidAmount: number;
  remaining: number;
  systemCollected: number | null;
  systemElchiFee: number | null;
}

export type ElchiParcelsPage = Page<ElchiParcel>;

/** Posilkalar so'rovi (`ElchiParcelsQueryDto`): yosh guruhi, aniq qidiruv, sahifa. */
export interface ElchiParcelsQuery {
  bucket?: AgeBucketKey;
  search?: string;
  page: number;
  limit: number;
}

// ── Buyurtma pul izi (taklif §5 — backendda yo'q) ──

export interface TrailOrder {
  id: string;
  number: string;
  status: string;
  productName: string | null;
  goodsAmount: number;
  markup: number;
  deliveryFee: number;
  sellerName: string | null;
  streamCode: string | null;
  wholesalerName: string | null;
  deliveryMode: 'FULL' | 'PARTIAL' | 'FREE' | null;
  deliveryPoint: 'CENTER' | 'DOOR' | null;
  weightGrams: number | null;
  createdAt: string | null;
  deliveredAt: string | null;
  refusedAt: string | null;
  returnedAt: string | null;
  remittedAt: string | null;
  statusAt: string | null;
}

/** Pul izi yozuvi — `FinanceAccountEntryDto` maydonlari va hisob egasi. */
export interface TrailEntry {
  id: string;
  journalKind: string;
  account: AccountType;
  ownerId: string | null;
  ownerName: string | null;
  streamCode: string | null;
  lineKind: string;
  amount: number;
  state: EntryState;
  reversesEntryId: string | null;
  createdAt: string;
  availableAt: string | null;
  reversedAt: string | null;
}

export interface OrderTrail {
  order: TrailOrder;
  cash: { collected: number; elchiFee: number; visibleDelivery: number; hiddenDelivery: number; refusalFee: number; remittance: number } | null;
  entries: TrailEntry[];
  /** Takroriy Elchi hodisalari (o'sha `event_id`) — yozuv qo'shilmagan. */
  duplicates: Array<{ at: string; eventId: string }>;
  balances: Array<{ account: AccountType; ownerId: string | null; ownerName: string | null; available: number }>;
  receipt: { number: string; amount: number; issuedAt: string; issuer: string | null; fiscalSign: string | null } | null;
}

/** Taklif endpointi backendda yo'q (404 «Cannot GET») — ekranda «server hali bermaydi», soxta son yo'q. */
export const MISSING = 'MISSING' as const;
export type Missing = typeof MISSING;
export type Served<T> = T | Missing;
