import { addDays, tashkentDate } from '../utils';

/**
 * Moliya hisoblari (FE-42) namunasi — dizayn lahzasi 14.01.2027, 14:37 bugungi kunga nisbatan (D0 — bugun). Yozuvlar
 * backend qoidasi bilan hosil qilinadi (BE-22 finance-service `split.ts`, `ledger.service.ts`):
 *  - yetkazildi → ORDER_DELIVERED jurnali: optovik bazasi, sotuvchi haqi (+ ustamaning 85%), qo'ng'iroq markazi,
 *    Elchi yashirilgan yetkazish, platforma qoldig'i (+ ustamaning 15%), COD −yalpi; hammasi HOLD;
 *  - Elchi o'tkazdi → yozuvlar AVAILABLE (`available_at`) + ELCHI_SETTLEMENT: ELCHI −yashirilgan (ELCHI_KEPT), COD +;
 *  - rad etildi → ORDER_REFUSED: PLATFORM −20 000, ELCHI +20 000 (HOLD; o'tkazmada AVAILABLE + ELCHI_KEPT);
 *  - mijoz qaytardi → asl yozuvlar REVERSED, ORDER_REVERSAL jurnalida −summa ko'zgu yozuvlar (balans manfiy bo'la oladi);
 *  - pul yechish to'landi → WITHDRAWAL_PAID: sotuvchi −summa, TAX +1%, COD +kartaga.
 * Hisob keshi = yozuvlar yig'indisi (MOL-1); `diff` ssenariysida qo'ng'iroq markazi keshi +12 000 (TC1).
 * Ssenariylar (`mockAccountsScenario`): `diff`, `pilot`, `late`, `missing` (taklif yo'llari 404), `error`, `slow`.
 */

export type MockAccountType = 'AFFILIATE' | 'WHOLESALER' | 'CALL_CENTER' | 'ELCHI' | 'TAX' | 'PLATFORM_SERVICE' | 'COD_CLEARING';
export type MockState = 'HOLD' | 'AVAILABLE' | 'REVERSED';
export type AccountsScenario = 'diff' | 'pilot' | 'late';

export interface MockLedgerAccount {
  id: string;
  type: MockAccountType;
  ownerId: string;
  ownerName: string | null;
  streamCode: string | null;
  productName: string | null;
  cardMask: string | null;
  cardSystem: 'UZCARD' | 'HUMO' | null;
  openOrders: number | null;
}

export interface MockLedgerEntry {
  id: string;
  journalId: string;
  journalKind: string;
  orderId: string | null;
  orderNumber: string | null;
  productName: string | null;
  accountId: string;
  lineKind: string;
  amount: number;
  state: MockState;
  stateBeforeReversal: 'HOLD' | 'AVAILABLE' | null;
  reversesEntryId: string | null;
  createdAt: string;
  availableAt: string | null;
  reversedAt: string | null;
  withdrawal: { id: string; cardMask: string | null; cardSystem: 'UZCARD' | 'HUMO' | null; taxAmount: number; netAmount: number } | null;
}

export interface MockLedgerOrder {
  id: string;
  number: string;
  product: 'Q' | 'T';
  sellerId: string;
  stream: string;
  markup: boolean;
  point: 'CENTER' | 'DOOR';
  createdAt: string;
  deliveredAt: string | null;
  refusedAt: string | null;
  remittedAt: string | null;
  returnedAt: string | null;
  collectingSince: string | null;
  duplicateAt: string | null;
  /** Kechikkan ssenariysi: qisman o'tkazmada kelgani. */
  paid: number | null;
  late: boolean;
}

export interface MockLedger {
  now: number;
  today: string;
  pilotStart: string;
  accounts: MockLedgerAccount[];
  entries: MockLedgerEntry[];
  orders: MockLedgerOrder[];
  /** Keshdagi balans (`account.hold_balance`, `available_balance`). */
  cache: Map<string, { hold: number; available: number }>;
  /** Oxirgi kechki tekshiruv (`finance.balance_check`) yoki hali o'tmagan. */
  check: { id: string; startedAt: string; finishedAt: string } | null;
}

export const PRODUCTS = {
  Q: { id: 'P-1', name: 'Simsiz quloqchinlar', short: 'quloqchin', goods: 262_000, base: 140_000, weight: 300 },
  T: { id: 'P-2', name: 'Bolalar termos shishasi', short: 'termos', goods: 180_000, base: 60_000, weight: 450 },
} as const;
export const AFFILIATE_FEE = 65_000;
export const MARKUP = 25_000;
export const MARKUP_AFFILIATE = 21_250;
export const CALL_CENTER_FEE = 12_000;
export const HIDDEN = 10_000;
export const REFUSAL_FEE = 20_000;
export const TAX_PERCENT = 1;
export const VISIBLE = { CENTER: 30_000, DOOR: 50_000 } as const;
export const TARIFF = { CENTER: 40_000, DOOR: 60_000 } as const;
export const WHOLESALER_NAME = 'Namuna Savdo MChJ';

const PLATFORM_ID = '1';
const CALL_CENTER_ID = '2';
export const ELCHI_ACCOUNT_ID = '3';
const TAX_ID = '4';
const COD_ID = '5';
const WHOLESALER_ID = '6';

interface Seller { userId: string; name: string; stream: string; card: string | null; system: 'UZCARD' | 'HUMO' | null; product?: string; open?: number }

/** Sotuvchilar: ID va karta FE-20 namunasi bilan bir xil (`/finance/accounts?sotuvchi=U-0103`). */
const SELLERS: Seller[] = [
  { userId: 'U-0102', name: 'Kamola Nazarova', stream: 'r9c4mn', card: '8600 **** **** 2208', system: 'UZCARD' },
  { userId: 'U-0101', name: 'Sherzod Aliyev', stream: 'h2k8pw', card: '9860 **** **** 4417', system: 'HUMO' },
  { userId: 'U-0001', name: 'Jasur Toshmatov', stream: 'k7m2qa', card: '8600 **** **** 7731', system: 'UZCARD' },
  { userId: 'U-0131', name: 'Bekzod Mirzayev', stream: 'b4n7rt', card: '8600 **** **** 1459', system: 'UZCARD' },
  { userId: 'U-0132', name: 'Nigora Tursunova', stream: 'n8q2vd', card: '9860 **** **** 8825', system: 'HUMO' },
  { userId: 'U-0134', name: 'Zafar Qodirov', stream: 'z3m6xc', card: '8600 **** **** 3381', system: 'UZCARD' },
  { userId: 'U-0010', name: 'Sevara Yusupova', stream: 's5t1lm', card: '8600 **** **** 9046', system: 'UZCARD' },
  { userId: 'U-0133', name: 'Akmal Rasulov', stream: 'a7p4ke', card: '9860 **** **** 5130', system: 'HUMO' },
  { userId: 'U-0103', name: 'Davron Ergashev', stream: 'v5d8nq', card: '9860 **** **** 6672', system: 'HUMO' },
];
const EMPTY_SELLERS: Seller[] = [
  { userId: 'U-0140', name: 'Diyor Saidov', stream: 'm5t8kd', card: null, system: null, product: 'Elektr choynak', open: 7 },
  { userId: 'U-0141', name: 'Ilhom Bakirov', stream: 'i3w9pa', card: null, system: null, open: 2 },
  { userId: 'U-0142', name: 'Firdavs Olimov', stream: 'f6r2kd', card: null, system: null },
  { userId: 'U-0143', name: 'Bobur Yoqubov', stream: 'y8b3ms', card: null, system: null, open: 1 },
  { userId: 'U-0135', name: 'Farrux Nurmatov', stream: 'f1n5qx', card: '8600 **** **** 5520', system: 'UZCARD' },
  { userId: 'U-0136', name: 'Anvar Jo‘rayev', stream: 'a2j7tv', card: '9860 **** **** 1184', system: 'HUMO' },
  { userId: 'U-0137', name: 'Shahlo Davletova', stream: 's4d1hz', card: '8600 **** **** 6093', system: 'UZCARD' },
  { userId: 'U-0138', name: 'Nargiza Olimova', stream: 'n9o6cw', card: '9860 **** **** 2741', system: 'HUMO' },
  { userId: 'U-0144', name: 'Komil Rustamov', stream: 'k5r8ue', card: null, system: null },
  ...['Aziza Karimova', 'Bahrom Sobirov', 'Dilnoza Ahmedova', 'Eldor Xolmatov', 'Feruza Rahmonova', 'G‘ayrat Ismoilov', 'Hilola Sattorova',
    'Islom Nabiyev', 'Jahongir Qosimov', 'Laylo Hamidova', 'Mansur Ortiqov', 'Nodira Usmonova', 'Otabek Yuldashev', 'Parizod Ergasheva',
    'Rustam Abdullayev', 'Sardor Tojiboyev', 'Tohir Mahmudov', 'Umida Sharipova', 'Vohid Jalilov', 'Xurshida Nazarova', 'Yulduz Bozorova',
    'Zarina Murodova', 'Shoxrux Baxtiyorov'].map((name, index): Seller => ({
    userId: `U-${(150 + index).toString().padStart(4, '0')}`, name, stream: `x${(index + 10).toString(36)}${index % 7}q${(index * 7) % 10}`, card: null, system: null,
  })),
];

/** Hisob raqami: sotuvchilar 11 dan. */
const sellerAccountId = (index: number) => String(11 + index);

const iso = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();

interface Spec {
  n: number;
  product: 'Q' | 'T';
  seller: string;
  markup?: boolean;
  point?: 'CENTER' | 'DOOR';
  stream?: string;
  delivered?: string;
  refused?: string;
  remitted?: string | null;
  returned?: string;
  collecting?: string;
  duplicate?: string;
  created?: string;
}

/** Namuna ledgeri. `scenario` — `diff` (kesh farqi), `pilot` (bo'sh), `late` (kechikkan posilkalar). */
export function mockLedger(scenario: AccountsScenario | null = null, now = Date.now()): MockLedger {
  const today = tashkentDate(now);
  const day = (offset: number) => addDays(today, -offset);
  // Bugungi vaqtlar dizayn lahzasiga (14:37) nisbatan: 13:42 → hozirdan 55 daqiqa oldin.
  const d0 = (clock: string) => {
    const [h, m] = clock.split(':').map(Number);
    return new Date(now - ((14 * 60 + 37) - (h * 60 + m)) * 60_000).toISOString();
  };
  const at = (offset: number, clock: string) => (offset === 0 ? d0(clock) : iso(day(offset), clock));
  const pilotStart = day(15);

  const accounts: MockLedgerAccount[] = [
    { id: PLATFORM_ID, type: 'PLATFORM_SERVICE', ownerId: 'platform', ownerName: null, streamCode: null, productName: null, cardMask: null, cardSystem: null, openOrders: null },
    { id: CALL_CENTER_ID, type: 'CALL_CENTER', ownerId: 'platform', ownerName: null, streamCode: null, productName: null, cardMask: null, cardSystem: null, openOrders: null },
    { id: ELCHI_ACCOUNT_ID, type: 'ELCHI', ownerId: 'elchi', ownerName: null, streamCode: null, productName: null, cardMask: null, cardSystem: null, openOrders: null },
    { id: TAX_ID, type: 'TAX', ownerId: 'platform', ownerName: null, streamCode: null, productName: null, cardMask: null, cardSystem: null, openOrders: null },
    { id: COD_ID, type: 'COD_CLEARING', ownerId: 'platform', ownerName: null, streamCode: null, productName: null, cardMask: null, cardSystem: null, openOrders: null },
    { id: WHOLESALER_ID, type: 'WHOLESALER', ownerId: 'W-01', ownerName: WHOLESALER_NAME, streamCode: null, productName: null, cardMask: null, cardSystem: null, openOrders: null },
    ...[...SELLERS, ...EMPTY_SELLERS].map((seller, index): MockLedgerAccount => ({
      id: sellerAccountId(index), type: 'AFFILIATE', ownerId: seller.userId, ownerName: seller.name, streamCode: seller.stream,
      productName: seller.product ?? (index < SELLERS.length ? PRODUCTS.Q.name : null), cardMask: seller.card, cardSystem: seller.system, openOrders: seller.open ?? null,
    })),
  ];
  const sellerAccount = new Map([...SELLERS, ...EMPTY_SELLERS].map((seller, index) => [seller.userId, sellerAccountId(index)]));
  const streamOf = new Map([...SELLERS, ...EMPTY_SELLERS].map((seller) => [seller.userId, seller.stream]));
  const [KAMOLA, SHERZOD, JASUR, BEKZOD, NIGORA, ZAFAR, SEVARA, AKMAL, DAVRON] = SELLERS.map((seller) => seller.userId);

  const cache = new Map<string, { hold: number; available: number }>();
  if (scenario === 'pilot') {
    for (const account of accounts) cache.set(account.id, { hold: 0, available: 0 });
    return { now, today, pilotStart: today, accounts, entries: [], orders: [], cache, check: null };
  }

  // ── Buyurtmalar ──
  const specs: Spec[] = [
    // Bugun yetkazilgan (D0), o'tkazma kutilmoqda — 11 ta
    { n: 1117, product: 'Q', seller: BEKZOD, delivered: at(0, '08:20') },
    { n: 1121, product: 'Q', seller: KAMOLA, delivered: at(0, '08:40') },
    { n: 1126, product: 'Q', seller: SHERZOD, delivered: at(0, '08:55') },
    { n: 1139, product: 'Q', seller: DAVRON, delivered: at(0, '09:15') },
    { n: 1142, product: 'T', seller: AKMAL, delivered: at(0, '11:54') },
    { n: 1146, product: 'T', seller: ZAFAR, point: 'DOOR', delivered: at(0, '12:20') },
    { n: 1150, product: 'Q', seller: AKMAL, delivered: at(0, '12:31') },
    { n: 1157, product: 'Q', seller: JASUR, markup: true, stream: 'p3v9tx', delivered: at(0, '13:05'), duplicate: at(0, '13:06') },
    { n: 1163, product: 'Q', seller: KAMOLA, delivered: at(0, '13:18') },
    { n: 1171, product: 'Q', seller: SHERZOD, delivered: at(0, '13:25') },
    { n: 1183, product: 'Q', seller: JASUR, delivered: at(0, '13:42') },
    // Bugun rad etilgan — 2 ta
    { n: 1129, product: 'Q', seller: BEKZOD, refused: at(0, '10:05') },
    { n: 1168, product: 'T', seller: ZAFAR, refused: at(0, '13:20') },
    // Kecha (D−1) — 8 yetkazildi, 3 rad etildi
    { n: 1086, product: 'Q', seller: KAMOLA, delivered: at(1, '10:12') },
    { n: 1078, product: 'Q', seller: KAMOLA, refused: at(1, '11:10') },
    { n: 1097, product: 'Q', seller: JASUR, delivered: at(1, '11:30') },
    { n: 1099, product: 'Q', seller: KAMOLA, delivered: at(1, '12:44') },
    { n: 1081, product: 'T', seller: SHERZOD, refused: at(1, '13:25') },
    { n: 1108, product: 'Q', seller: SHERZOD, delivered: at(1, '14:05') },
    { n: 1088, product: 'Q', seller: JASUR, markup: true, stream: 'p3v9tx', delivered: at(1, '15:15') },
    { n: 1104, product: 'Q', seller: DAVRON, delivered: at(1, '15:40') },
    { n: 1093, product: 'Q', seller: ZAFAR, delivered: at(1, '15:55') },
    { n: 1110, product: 'T', seller: AKMAL, delivered: at(1, '16:30') },
    { n: 1101, product: 'Q', seller: AKMAL, refused: at(1, '17:05') },
    // O'tkazilgan (mavjud) — dizayndagi raqamlar
    { n: 1071, product: 'Q', seller: JASUR, created: at(3, '13:10'), delivered: at(2, '11:30'), remitted: at(1, '16:05') },
    { n: 1064, product: 'Q', seller: KAMOLA, delivered: at(2, '10:05'), remitted: at(1, '16:05') },
    { n: 1049, product: 'Q', seller: KAMOLA, delivered: at(2, '09:40'), remitted: at(1, '16:05') },
    { n: 1029, product: 'Q', seller: JASUR, refused: at(2, '17:10'), remitted: at(1, '16:05') },
    { n: 1012, product: 'Q', seller: JASUR, markup: true, stream: 'p3v9tx', delivered: at(4, '12:10'), remitted: at(3, '16:05') },
    { n: 958, product: 'Q', seller: DAVRON, delivered: at(3, '16:05'), remitted: at(2, '16:05') },
    { n: 934, product: 'Q', seller: JASUR, markup: true, stream: 'p3v9tx', delivered: at(6, '10:40'), remitted: at(5, '16:05') },
    { n: 912, product: 'Q', seller: DAVRON, delivered: at(4, '14:30'), remitted: at(3, '16:05'), returned: at(0, '11:42') },
    { n: 890, product: 'Q', seller: DAVRON, delivered: at(4, '11:20'), remitted: at(3, '16:05') },
    { n: 871, product: 'Q', seller: DAVRON, delivered: at(5, '17:45'), remitted: at(3, '16:05') },
    // Hali yig'ilmoqda — yozuv yo'q
    { n: 1276, product: 'Q', seller: KAMOLA, created: at(0, '14:30'), collecting: at(0, '14:36') },
  ];
  // Qolgan o'tkazilgan buyurtmalar: har sotuvchiga dizayn soni (mavjud qoldig'i aynan chiqadi), 43 tasi termos.
  const generic: Array<[string, number]> = [[KAMOLA, 93], [SHERZOD, 16], [JASUR, 7], [BEKZOD, 6], [NIGORA, 3], [SEVARA, 2], [ZAFAR, 22], [AKMAL, 11]];
  const used = new Set(specs.map((spec) => spec.n));
  let next = 700;
  let index = 0;
  let termos = 0;
  for (const [seller, count] of generic) {
    for (let i = 0; i < count; i += 1) {
      while (used.has(next)) next += 1;
      used.add(next);
      const offset = 2 + (index % 13);
      const minutes = 9 * 60 + ((index * 37) % 480);
      const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
      const product = termos < 43 && (index % 4 === 3 || index < 3) ? 'T' : 'Q';
      if (product === 'T') termos += 1;
      specs.push({ n: next, product, seller, delivered: at(offset, clock), remitted: at(offset - 1, '16:05') });
      next += 2;
      index += 1;
    }
  }
  // Oldingi kunlarda rad etilgan, o'tkazmada ushlangan posilkalar
  for (const [n, offset, seller] of [[1003, 3, KAMOLA], [977, 4, ZAFAR], [951, 5, KAMOLA], [925, 6, SHERZOD], [899, 7, AKMAL], [862, 8, KAMOLA], [845, 9, ZAFAR]] as const) {
    let number = n;
    while (used.has(number)) number += 1;
    used.add(number);
    specs.push({ n: number, product: 'Q', seller, refused: at(offset, '15:30'), remitted: at(offset - 1, '16:05') });
  }
  // Kechikkan ssenariysi: L-1108 va L-1110 3 kun oldin yakunlangan; L-1108 qisman (123 000 keldi).
  if (scenario === 'late') {
    for (const spec of specs) {
      if (spec.n === 1108) spec.delivered = at(3, '14:05');
      if (spec.n === 1110) spec.delivered = at(3, '16:30');
    }
  }

  const orders: MockLedgerOrder[] = specs.map((spec) => {
    const finished = spec.delivered ?? spec.refused ?? null;
    const created = spec.created ?? (finished ? new Date(Date.parse(finished) - 26 * 3_600_000).toISOString() : d0('14:30'));
    return {
      id: String(spec.n), number: `L-${spec.n}`, product: spec.product, sellerId: spec.seller, stream: spec.stream ?? streamOf.get(spec.seller) ?? '',
      markup: Boolean(spec.markup), point: spec.point ?? 'CENTER', createdAt: created, deliveredAt: spec.delivered ?? null, refusedAt: spec.refused ?? null,
      remittedAt: spec.remitted ?? null, returnedAt: spec.returned ?? null, collectingSince: spec.collecting ?? null, duplicateAt: spec.duplicate ?? null,
      paid: scenario === 'late' && spec.n === 1108 ? 123_000 : null, late: scenario === 'late' && (spec.n === 1108 || spec.n === 1110),
    };
  });

  // ── Yozuvlar ──
  type Draft = Omit<MockLedgerEntry, 'id' | 'journalId' | 'reversesEntryId'> & { journal: string; mirrorOf?: Draft };
  const drafts: Draft[] = [];
  const line = (journal: string, journalKind: string, order: MockLedgerOrder | null, accountId: string, lineKind: string, amount: number, createdAt: string, extra: Partial<Draft> = {}): Draft => {
    const draft: Draft = {
      journal, journalKind, orderId: order?.id ?? null, orderNumber: order?.number ?? null, productName: order ? PRODUCTS[order.product].name : null, accountId, lineKind,
      amount, state: 'HOLD', stateBeforeReversal: null, createdAt, availableAt: null, reversedAt: null, withdrawal: null, ...extra,
    };
    drafts.push(draft);
    return draft;
  };
  for (const order of orders) {
    const product = PRODUCTS[order.product];
    if (order.deliveredAt) {
      const gross = product.goods + (order.markup ? MARKUP : 0);
      const journal = `D-${order.id}`;
      const affiliate = sellerAccount.get(order.sellerId) ?? '';
      const lines = [
        line(journal, 'ORDER_DELIVERED', order, WHOLESALER_ID, 'WHOLESALER_BASE', product.base, order.deliveredAt),
        line(journal, 'ORDER_DELIVERED', order, affiliate, 'AFFILIATE_FEE', AFFILIATE_FEE, order.deliveredAt),
        ...(order.markup ? [line(journal, 'ORDER_DELIVERED', order, affiliate, 'AFFILIATE_MARKUP', MARKUP_AFFILIATE, order.deliveredAt)] : []),
        line(journal, 'ORDER_DELIVERED', order, CALL_CENTER_ID, 'CALL_CENTER_FEE', CALL_CENTER_FEE, order.deliveredAt),
        line(journal, 'ORDER_DELIVERED', order, ELCHI_ACCOUNT_ID, 'HIDDEN_DELIVERY', HIDDEN, order.deliveredAt),
        line(journal, 'ORDER_DELIVERED', order, PLATFORM_ID, 'PLATFORM_SERVICE', product.goods - product.base - AFFILIATE_FEE - CALL_CENTER_FEE - HIDDEN, order.deliveredAt),
        ...(order.markup ? [line(journal, 'ORDER_DELIVERED', order, PLATFORM_ID, 'PLATFORM_MARKUP', MARKUP - MARKUP_AFFILIATE, order.deliveredAt)] : []),
        line(journal, 'ORDER_DELIVERED', order, COD_ID, 'COD_RECEIVABLE', -gross, order.deliveredAt),
      ];
      if (order.remittedAt) {
        for (const item of lines) Object.assign(item, { state: 'AVAILABLE', availableAt: order.remittedAt });
        const settle = `S-${order.id}`;
        line(settle, 'ELCHI_SETTLEMENT', order, ELCHI_ACCOUNT_ID, 'ELCHI_KEPT', -HIDDEN, order.remittedAt, { state: 'AVAILABLE', availableAt: order.remittedAt });
        line(settle, 'ELCHI_SETTLEMENT', order, COD_ID, 'ELCHI_KEPT', HIDDEN, order.remittedAt, { state: 'AVAILABLE', availableAt: order.remittedAt });
      }
      if (order.returnedAt) {
        const reversal = `R-${order.id}`;
        for (const item of lines) {
          const before = item.state === 'AVAILABLE' ? 'AVAILABLE' : 'HOLD';
          Object.assign(item, { state: 'REVERSED', stateBeforeReversal: before, reversedAt: order.returnedAt });
          line(reversal, 'ORDER_REVERSAL', order, item.accountId, item.lineKind, -item.amount, order.returnedAt, {
            state: 'REVERSED', stateBeforeReversal: before, reversedAt: order.returnedAt, mirrorOf: item,
          });
        }
      }
    } else if (order.refusedAt) {
      const journal = `F-${order.id}`;
      const lines = [
        line(journal, 'ORDER_REFUSED', order, PLATFORM_ID, 'REFUSAL_FEE', -REFUSAL_FEE, order.refusedAt),
        line(journal, 'ORDER_REFUSED', order, ELCHI_ACCOUNT_ID, 'REFUSAL_FEE', REFUSAL_FEE, order.refusedAt),
      ];
      if (order.remittedAt) {
        for (const item of lines) Object.assign(item, { state: 'AVAILABLE', availableAt: order.remittedAt });
        const settle = `S-${order.id}`;
        line(settle, 'ELCHI_SETTLEMENT', order, ELCHI_ACCOUNT_ID, 'ELCHI_KEPT', -REFUSAL_FEE, order.remittedAt, { state: 'AVAILABLE', availableAt: order.remittedAt });
        line(settle, 'ELCHI_SETTLEMENT', order, COD_ID, 'ELCHI_KEPT', REFUSAL_FEE, order.remittedAt, { state: 'AVAILABLE', availableAt: order.remittedAt });
      }
    }
  }
  // To'langan pul yechishlar (FE-20 namunasi bilan bir xil: 101, 102, 104) — 1% soliq.
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  for (const [id, seller, amount, paidAt] of [['101', DAVRON, 260_000, ago(1407)], ['102', ZAFAR, 1_300_000, ago(1267)], ['104', AKMAL, 650_000, ago(1197)]] as const) {
    const tax = Math.round((amount * TAX_PERCENT) / 100);
    const info = SELLERS.find((item) => item.userId === seller);
    const withdrawal = { id, cardMask: info?.card ?? null, cardSystem: info?.system ?? null, taxAmount: tax, netAmount: amount - tax };
    const journal = `W-${id}`;
    const extra = { state: 'AVAILABLE' as const, availableAt: paidAt };
    line(journal, 'WITHDRAWAL_PAID', null, sellerAccount.get(seller) ?? '', 'WITHDRAWAL', -amount, paidAt, { ...extra, withdrawal });
    line(journal, 'WITHDRAWAL_PAID', null, TAX_ID, 'WITHDRAWAL_TAX', tax, paidAt, { ...extra, withdrawal });
    line(journal, 'WITHDRAWAL_PAID', null, COD_ID, 'WITHDRAWAL_NET', amount - tax, paidAt, { ...extra, withdrawal });
  }

  // ID lar vaqt tartibida (bazadagi kabi): jurnal va yozuv.
  const sorted = drafts.map((draft, order) => ({ draft, order })).sort((a, b) => a.draft.createdAt.localeCompare(b.draft.createdAt) || a.order - b.order);
  const journalIds = new Map<string, string>();
  const entryIds = new Map<Draft, string>();
  sorted.forEach(({ draft }, position) => {
    if (!journalIds.has(draft.journal)) journalIds.set(draft.journal, String(journalIds.size + 1));
    entryIds.set(draft, String(position + 1));
  });
  const entries: MockLedgerEntry[] = sorted.map(({ draft }) => {
    const { journal, mirrorOf, ...rest } = draft;
    return { ...rest, id: entryIds.get(draft) ?? '', journalId: journalIds.get(journal) ?? '', reversesEntryId: mirrorOf ? entryIds.get(mirrorOf) ?? null : null };
  });

  for (const account of accounts) cache.set(account.id, { hold: 0, available: 0 });
  for (const entry of entries) {
    const balance = cache.get(entry.accountId);
    if (!balance) continue;
    const bucket = entry.state === 'REVERSED' ? entry.stateBeforeReversal ?? 'HOLD' : entry.state;
    if (bucket === 'HOLD') balance.hold += entry.amount;
    else balance.available += entry.amount;
  }
  if (scenario === 'diff') {
    const callCenter = cache.get(CALL_CENTER_ID);
    if (callCenter) callCenter.available += 12_000;
  }
  const checkStart = iso(today, '03:10');
  return { now, today, pilotStart, accounts, entries, orders, cache, check: { id: '41', startedAt: checkStart, finishedAt: new Date(Date.parse(checkStart) + 42_000).toISOString() } };
}

/** Taklif §1–§3 yordamchilari. */
export const sellerOf = (userId: string) => [...SELLERS, ...EMPTY_SELLERS].find((seller) => seller.userId === userId) ?? null;
export const VISIBLE_TYPES: readonly MockAccountType[] = ['AFFILIATE', 'WHOLESALER', 'CALL_CENTER', 'ELCHI', 'TAX', 'PLATFORM_SERVICE'];
export const COD_ACCOUNT_ID = COD_ID;
