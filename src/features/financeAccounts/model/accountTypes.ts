/**
 * Moliya «Hisoblar», «Elchi bilan hisob-kitob» va buyurtma pul izi (FE-42; dizayn moliya-hisoblar №221,
 * moliya-elchi-hisobi №220, moliya-pul-izi №222). Hisoblar modeli — backend BE-22 (finance-service: `account`,
 * `journal`, `ledger_entry`, `balance_check`); HTTP yo'llari backendda hali yo'q — taklif BE-62
 * (docs/api-taklif/fe-42-moliya-hisoblar.md). Tiplar taklif DTO larini aynan takrorlaydi; nomlar backend jadval va
 * RPC javoblaridan (`finance.accounts.list`, `finance.order.split`, `finance.balance-check.latest`).
 */

/** Hisob turi (T4). `COD_CLEARING` — texnik qarshi hisob, ekranga chiqmaydi (taklif uni bermaydi). */
export type AccountType = 'AFFILIATE' | 'WHOLESALER' | 'CALL_CENTER' | 'ELCHI' | 'TAX' | 'PLATFORM_SERVICE';
export const ACCOUNT_TYPES: readonly AccountType[] = ['AFFILIATE', 'WHOLESALER', 'CALL_CENTER', 'ELCHI', 'TAX', 'PLATFORM_SERVICE'];

/** Yozuv holati (`ledger_entry.state`): HOLD → AVAILABLE → REVERSED. */
export type EntryState = 'HOLD' | 'AVAILABLE' | 'REVERSED';

/** Jurnal turi (`journal.kind`). DTO da `string`: noma'lum tur ham qabul qilinadi — ekranda umumiy «yozuv». */
export type JournalKind = 'ORDER_DELIVERED' | 'ORDER_REFUSED' | 'ORDER_REVERSAL' | 'ELCHI_SETTLEMENT' | 'WITHDRAWAL_PAID' | 'WHOLESALER_PAID';

/** Yozuv asosi (`ledger_entry.line_kind`, split.ts). DTO da `string` — yangi asos ham buzmaydi. */
export type LineKind =
  | 'WHOLESALER_BASE' | 'AFFILIATE_FEE' | 'AFFILIATE_MARKUP' | 'CALL_CENTER_FEE' | 'PLATFORM_SERVICE' | 'PLATFORM_MARKUP'
  | 'HIDDEN_DELIVERY' | 'REFUSAL_FEE' | 'COD_RECEIVABLE' | 'ELCHI_KEPT' | 'WITHDRAWAL' | 'WITHDRAWAL_TAX' | 'WITHDRAWAL_NET'
  | 'WHOLESALER_PAYOUT';

/** Pul yechish holati (FE-20, `WithdrawalDto.status`) — «Pul yechish» ustuni. */
export type WithdrawalStatus = 'REQUESTED' | 'APPROVED' | 'PAYING' | 'PAID' | 'REJECTED' | 'FAILED';

/** Hisob turi bo'yicha «Har yozuv asosi» raqamlari (taklif §1; bo'lmasa — umumiy matn). */
export interface TypeBasis {
  fee?: number | null;
  feeWithMarkup?: number | null;
  percent?: number | null;
  refusalFee?: number | null;
  prices?: Array<{ name: string; amount: number }> | null;
}

/** §1 `GET /admin/finance/accounts/summary` — bitta hisob turi (keshdagi balanslar yig'indisi). */
export interface AccountTypeSummary {
  type: AccountType;
  accounts: number;
  withEntries: number;
  hold: number;
  available: number;
  /** HOLD yozuvli buyurtmalar — «19 buyurtma — Elchi o‘tkazmasini kutmoqda». */
  heldOrders: number;
  /** AVAILABLE ga o'tgan (qaytarilgani chiqarilgan) buyurtmalar — «pilot boshidan 168 buyurtma». */
  availableOrders: number;
  /** Bitta hisobli tur egasi (optovik — «Namuna Savdo MChJ»). */
  ownerName: string | null;
  basis: TypeBasis | null;
}

export interface AccountsSummary {
  asOf: string;
  accounts: number;
  withEntries: number;
  /** HOLD yozuvli buyurtmalar (Elchi o'tkazmasini kutmoqda) va AVAILABLE ga o'tganlari (qaytarilgani chiqarilgan). */
  heldOrders: number;
  availableOrders: number;
  types: AccountTypeSummary[];
}

/** §2 ro'yxat guruhi va yozuv filtri. */
export type AccountGroup = 'SELLERS' | 'WHOLESALERS' | 'PLATFORM';
export type EntriesFilter = 'WITH' | 'WITHOUT';

export interface AccountRow {
  id: string;
  type: AccountType;
  ownerId: string | null;
  ownerName: string | null;
  /** Sotuvchi sahifasi kodi va mahsuloti («m5t8kd · Elektr choynak»), karta («Humo ···· 6672»). */
  streamCode: string | null;
  productName: string | null;
  cardMask: string | null;
  cardSystem: 'UZCARD' | 'HUMO' | null;
  hold: number;
  available: number;
  entries: number;
  lastEntryAt: string | null;
  lastWithdrawal: { status: WithdrawalStatus; amount: number; createdAt: string; approvals?: number; requiredApprovals?: number } | null;
  /** Tasdiqlangan, hali yetkazilmagan buyurtmalar — bo'sh hisob izohi. */
  openOrders: number | null;
}

export interface AccountsPage {
  items: AccountRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: Record<AccountGroup | EntriesFilter, number>;
  /** Filtrdagi hamma hisoblar jami (sahifa emas) — «Jami · 9 hisob». */
  totals: { hold: number; available: number };
}

export interface AccountsQuery {
  group: AccountGroup;
  entries?: EntriesFilter;
  search?: string;
  sort: 'available' | '-available';
  page: number;
  limit: number;
}

/** §3 yozuv (`ledger_entry` + jurnal). */
export interface LedgerEntry {
  id: string;
  journalId: string;
  journalKind: string;
  orderId: string | null;
  orderNumber: string | null;
  productName: string | null;
  lineKind: string;
  amount: number;
  state: EntryState;
  /** Teskari qilingan asl yozuv va uning ko'zgusida — teskari qilinishidan oldingi holat (`available_at` dan). */
  stateBeforeReversal: 'HOLD' | 'AVAILABLE' | null;
  /** Ko'zgu (teskari) yozuvda — asl yozuv ID si. */
  reversesEntryId: string | null;
  createdAt: string;
  availableAt: string | null;
  reversedAt: string | null;
  /** Pul yechish yozuvi (WITHDRAWAL): karta, soliq va kartaga o'tgan summa. */
  withdrawal: { id: string; cardMask: string | null; cardSystem: 'UZCARD' | 'HUMO' | null; taxAmount: number; netAmount: number } | null;
}

/** Ekrandagi holat: asl yozuv — teskari qilinishidan oldingi holati; ko'zgu — «Teskari yozildi». */
export type EntryView = 'HOLD' | 'AVAILABLE' | 'REVERSED';

/** Formula uchun: yozuvlar ustun va summa bo'yicha guruhlangan (`GROUP BY bucket, amount`). */
export interface EntryBreakdown {
  bucket: 'HOLD' | 'AVAILABLE';
  amount: number;
  count: number;
}

export interface EntriesPage {
  account: AccountRow;
  counts: Record<EntryView | 'ALL', number>;
  sums: Record<EntryView, number>;
  breakdown: EntryBreakdown[];
  items: LedgerEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** §4 `GET /admin/finance/balance-check` — `finance.balance-check.latest` aynan. */
export interface BalanceCheckAccount {
  accountId: string;
  type: AccountType | 'COD_CLEARING';
  ownerId: string;
  hold: number;
  holdSum: number;
  available: number;
  availableSum: number;
  reversedSum: number;
}

export interface BalanceCheck {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  ok: boolean;
  diffAbsTotal: number;
  details: {
    accounts: BalanceCheckAccount[];
    unbalancedJournals: Array<{ journalId: string; sum: number }>;
    grossMismatch: Array<{ journalId: string; gross: number; lines: number }>;
    openRemittances: Array<{ orderId: string; match: string }>;
  };
}

/** §5 pul izi. */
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

export interface TrailEntry {
  id: string;
  journalKind: string;
  account: AccountType;
  ownerName: string | null;
  streamCode: string | null;
  lineKind: string;
  amount: number;
  state: EntryState;
  stateBeforeReversal: 'HOLD' | 'AVAILABLE' | null;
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
  balances: Array<{ accountId: string; account: AccountType; ownerName: string | null; available: number }>;
  receipt: { number: string; amount: number; issuedAt: string; issuer: string | null; fiscalSign: string | null } | null;
}

/** §6 `GET /admin/finance/elchi-account`. */
export interface AgeBucket {
  /** 0 — bugun, 1 — kecha, 2 — 2 kun va ko'p (yig'indi). */
  bucket: 0 | 1 | 2;
  finishedOn: string;
  delivered: number;
  refused: number;
  /** `null` — Elchi fakti hali yo'q (haqiqiy `awaiting` dan olinganda; FE-19 kabi ekranda «—», «0» emas). */
  collected: number | null;
  elchiFee: number | null;
  refusalFee: number;
  expected: number;
}

export interface ElchiAccount {
  asOf: string;
  atElchi: { amount: number; parcels: number; delivered: number; refused: number; collected: number; elchiFee: number; refusalFee: number };
  byAge: AgeBucket[];
  account: { id: string; hold: number; available: number; hiddenOrders: number; hiddenAmount: number; refusalOrders: number; refusalAmount: number; perOrder: number | null };
  remitted: { since: string; orders: number } | null;
}

/** §7 Elchi'dagi posilkalar. */
export type ParcelTab = 'ALL' | 'DELIVERED' | 'REFUSED' | 'LATE';

export interface ElchiParcel {
  orderId: string;
  orderNumber: string;
  productName: string | null;
  deliveryPoint: 'CENTER' | 'DOOR' | null;
  kind: 'DELIVERED' | 'REFUSED';
  finishedAt: string;
  ageDays: number;
  /** `null` — Elchi fakti hali yo'q (haqiqiy `awaiting/items` dan olinganda); ekranda «—». */
  collected: number | null;
  elchiFee: number | null;
  refusalFee: number;
  expected: number;
  /** Qisman o'tkazmada kelgani. */
  paid: number | null;
  state: 'PENDING' | 'PARTIAL' | 'LATE';
}

export interface ElchiParcelsPage {
  items: ElchiParcel[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: Record<ParcelTab, number>;
  products: Array<{ id: string; name: string }>;
}

export interface ElchiParcelsQuery {
  tab: ParcelTab;
  search?: string;
  productId?: string;
  finishedOn?: string;
  page: number;
  limit: number;
}

/** Taklif endpointi backendda yo'q (404 «Cannot GET») — ekranda «server hali bermaydi», soxta son yo'q. */
export const MISSING = 'MISSING' as const;
export type Missing = typeof MISSING;
export type Served<T> = T | Missing;
