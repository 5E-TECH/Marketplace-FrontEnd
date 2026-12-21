import type { BalanceMovement, PayoutCard, Withdrawal } from '../../features/sellerFinance/model/sellerFinanceTypes';

/**
 * Sotuvchi moliyasi namunalari (FE-07) — dizayn taxtalaridagi raqamlar aynan (namuna lahza 14.01.2027, 14:37).
 * Cookie `mockSellerFinance` bilan tanlanadi; e2e `setMockSellerFinanceNow` bilan mock soatini shu lahzaga qo'yadi.
 * - `design` — Jasur T.: mavjud 692 500, ushlab turilgan 302 500, jami 995 000 (14 yetkazilgan), so'rov yo'q;
 * - `rich` — Kamola N.: mavjud 6 175 000 (5 mln+ izohi, FE-07 TC2);
 * - `negative` — Davron E.: L-0912 teskari yozilgan, mavjud −65 000, 260 000 kartaga yechilgan;
 * - `statuses` — har holatdagi so'rovlar (So'raldi, 2-tasdiq va 24 soatdan oshgan, Tasdiqlandi, O'tkazilmoqda, To'landi, Rad etildi, O'tmadi);
 * - `taxes` — FE-43 daromad ma'lumotnomasi: noyabr 1 000 000, dekabr 650 000 + 692 500 (rad etilgani hisoblanmaydi),
 *   yanvar 390 000 — hammasi to'langan; dekabr jami 1 342 500, ushlangan 13 425; 2026 yili 2 342 500 / 23 425.
 */
export const SELLER_FINANCE_SCENARIOS = ['design', 'rich', 'negative', 'statuses', 'taxes'] as const;
export type SellerFinanceScenario = (typeof SELLER_FINANCE_SCENARIOS)[number];

/** Namuna lahza — 14.01.2027, 14:37 (Toshkent). */
export const SELLER_FINANCE_SAMPLE_NOW = Date.parse('2027-01-14T09:37:00Z');

/** Toshkent vaqti → ISO (UTC): `tk('2027-01-14', '14:37')`. */
export const tk = (day: string, time: string) => new Date(Date.parse(`${day}T${time}:00+05:00`)).toISOString();

const PRODUCT = 'Simsiz quloqchinlar';
const BASE_FEE = 65_000;
/** Ustama: sahifa narxi 287 000 − tasdiqlangan 262 000 = 25 000; sotuvchiga 85% — 21 250 (content-spec 0.7). */
const MARKUP = 21_250;

const empty: Omit<BalanceMovement, 'id' | 'kind' | 'state' | 'amount' | 'at'> = {
  leadId: null, streamCode: null, productName: null, baseFee: null, markup: null, pagePrice: null, approvedPrice: null,
  releasedAt: null, originalAmount: null, originalAt: null, withdrawalId: null, cardMask: null, taxAmount: null, netAmount: null, reason: null,
};

/** Haq yozuvi: `p3v9tx` sahifasida ustama bilan (86 250), `k7m2qa` da — asosiy haq (65 000). */
export function feeMovement(leadId: string, at: string, stream: 'k7m2qa' | 'p3v9tx', releasedAt: string | null): BalanceMovement {
  const markup = stream === 'p3v9tx' ? MARKUP : 0;
  return {
    ...empty,
    id: `mv-${leadId}`, kind: 'FEE', state: releasedAt ? 'AVAILABLE' : 'HOLD', amount: BASE_FEE + markup, at,
    leadId, streamCode: stream, productName: PRODUCT, baseFee: BASE_FEE, markup,
    pagePrice: stream === 'p3v9tx' ? 287_000 : 262_000, approvedPrice: 262_000, releasedAt,
  };
}

export function reversalMovement(leadId: string, at: string, original: { amount: number; at: string }): BalanceMovement {
  return {
    ...empty,
    id: `mv-${leadId}-rev`, kind: 'REVERSAL', state: 'REVERSED', amount: -original.amount, at,
    leadId, streamCode: 'k7m2qa', productName: PRODUCT, originalAmount: original.amount, originalAt: original.at,
  };
}

/** Pul yechish yozuvi — to'langan so'rovdan. */
export function withdrawalMovement(withdrawal: Withdrawal): BalanceMovement {
  return {
    ...empty,
    id: `mv-${withdrawal.id}`, kind: 'WITHDRAWAL', state: 'PAID', amount: -withdrawal.amount, at: withdrawal.paidAt ?? withdrawal.createdAt,
    withdrawalId: withdrawal.id, cardMask: withdrawal.cardMask, taxAmount: withdrawal.taxAmount, netAmount: withdrawal.netAmount,
  };
}

const card = (mask: string, system: PayoutCard['system'], boundAt: string): PayoutCard => ({ mask, system, holderName: null, boundAt });

export const UZCARD_7731 = '8600 **** **** 7731';
export const HUMO_6672 = '9860 **** **** 6672';

interface WithdrawalSeed {
  id: string;
  amount: number;
  status: Withdrawal['status'];
  createdAt: string;
  cardMask: string | null;
  approvals?: string[];
  requiredApprovals?: number;
  paidAt?: string;
  payoutSentAt?: string;
  rejectReason?: string;
  failReason?: string;
  failedAt?: string;
}

export function withdrawalOf(seed: WithdrawalSeed, affiliateId: string): Withdrawal {
  const taxAmount = Math.ceil(seed.amount / 100);
  return {
    id: seed.id, affiliateId, amount: seed.amount, taxAmount, netAmount: seed.amount - taxAmount, status: seed.status,
    requiredApprovals: seed.requiredApprovals ?? (seed.amount > 5_000_000 ? 2 : 1),
    approvals: (seed.approvals ?? []).map((approvedAt, index) => ({ approvedBy: `U-000${6 + index}`, approvedAt })),
    rejectReason: seed.rejectReason ?? null, createdAt: seed.createdAt, paidAt: seed.paidAt ?? null, paidBy: seed.paidAt ? 'U-0006' : null,
    payoutMode: seed.cardMask ? 'CARD' : 'MANUAL', cardMask: seed.cardMask, payoutSentAt: seed.payoutSentAt ?? null,
    failReason: seed.failReason ?? null, failedAt: seed.failedAt ?? null, autoPayout: Boolean(seed.cardMask), payoutConflict: null,
  };
}

/** Bir xil 65 000 lik haqlar: `count` ta, `firstDay` dan boshlab kuniga 3 tadan (Elchi ertasi kuni o'tkazgan). */
function feeSeries(prefix: number, count: number, firstDay: string): BalanceMovement[] {
  const items: BalanceMovement[] = [];
  for (let index = 0; index < count; index += 1) {
    const day = new Date(Date.parse(`${firstDay}T00:00:00Z`) + Math.floor(index / 3) * 86_400_000).toISOString().slice(0, 10);
    const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    items.push(feeMovement(`L-${prefix + index}`, tk(day, `${String(10 + (index % 3) * 3).padStart(2, '0')}:15`), 'k7m2qa', tk(next, '16:05')));
  }
  return items;
}

/** Ushlab turilgan to'rtta haq (302 500) — dizayn «Balans harakatlari» 1–4 qatorlari. */
const DESIGN_HOLD: BalanceMovement[] = [
  feeMovement('L-1183', tk('2027-01-14', '13:42'), 'k7m2qa', null),
  feeMovement('L-1157', tk('2027-01-14', '13:05'), 'p3v9tx', null),
  feeMovement('L-1093', tk('2027-01-13', '15:55'), 'k7m2qa', null),
  feeMovement('L-1088', tk('2027-01-13', '15:15'), 'p3v9tx', null),
];

export interface ScenarioSeed {
  /** Haq va teskari yozuvlar (pul yechish yozuvlari to'langan so'rovlardan qo'shiladi). */
  movements: BalanceMovement[];
  withdrawals: WithdrawalSeed[];
  card: PayoutCard | null;
}

export function scenarioSeed(scenario: SellerFinanceScenario): ScenarioSeed {
  switch (scenario) {
    case 'design':
      return {
        movements: [
          ...DESIGN_HOLD,
          feeMovement('L-1032', tk('2027-01-12', '11:50'), 'p3v9tx', tk('2027-01-13', '16:05')),
          feeMovement('L-1071', tk('2027-01-12', '11:30'), 'k7m2qa', tk('2027-01-13', '16:05')),
          feeMovement('L-1064', tk('2027-01-12', '10:05'), 'k7m2qa', tk('2027-01-13', '16:05')),
          feeMovement('L-1027', tk('2027-01-11', '15:48'), 'k7m2qa', tk('2027-01-12', '16:05')),
          feeMovement('L-1015', tk('2027-01-11', '12:10'), 'k7m2qa', tk('2027-01-12', '16:05')),
          feeMovement('L-1003', tk('2027-01-11', '09:42'), 'k7m2qa', tk('2027-01-12', '16:05')),
          feeMovement('L-0987', tk('2027-01-10', '16:20'), 'p3v9tx', tk('2027-01-11', '16:05')),
          feeMovement('L-0964', tk('2027-01-10', '11:05'), 'k7m2qa', tk('2027-01-11', '16:05')),
          feeMovement('L-0941', tk('2027-01-09', '17:30'), 'k7m2qa', tk('2027-01-10', '16:05')),
          feeMovement('L-0925', tk('2027-01-09', '10:15'), 'k7m2qa', tk('2027-01-10', '16:05')),
        ],
        withdrawals: [],
        card: card(UZCARD_7731, 'UZCARD', tk('2027-01-08', '10:02')),
      };
    case 'rich':
      return {
        movements: [...feeSeries(2000, 4, '2027-01-13').map((item) => ({ ...item, state: 'HOLD' as const, releasedAt: null })), ...feeSeries(1000, 95, '2026-11-10')],
        withdrawals: [],
        card: card('8600 **** **** 2208', 'UZCARD', tk('2026-11-12', '09:00')),
      };
    case 'negative': {
      const original = { amount: BASE_FEE, at: tk('2027-01-10', '14:30') };
      return {
        movements: [
          reversalMovement('L-0912', tk('2027-01-14', '11:42'), original),
          { ...feeMovement('L-1139', tk('2027-01-14', '09:15'), 'k7m2qa', null), productName: null },
          { ...feeMovement('L-1104', tk('2027-01-13', '15:40'), 'k7m2qa', null), productName: null },
          { ...feeMovement('L-0958', tk('2027-01-11', '16:05'), 'k7m2qa', tk('2027-01-12', '16:05')), productName: null },
          { ...feeMovement('L-0912', original.at, 'k7m2qa', tk('2027-01-11', '16:05')), productName: null },
          { ...feeMovement('L-0890', tk('2027-01-10', '11:20'), 'k7m2qa', tk('2027-01-11', '16:05')), productName: null },
          { ...feeMovement('L-0871', tk('2027-01-09', '17:45'), 'k7m2qa', tk('2027-01-11', '16:05')), productName: null },
        ],
        withdrawals: [
          { id: 'wd-3001', amount: 260_000, status: 'PAID', createdAt: tk('2027-01-13', '10:03'), cardMask: HUMO_6672, approvals: [tk('2027-01-13', '11:20')], payoutSentAt: tk('2027-01-13', '11:25'), paidAt: tk('2027-01-13', '15:10') },
        ],
        card: card(HUMO_6672, 'HUMO', tk('2027-01-08', '12:30')),
      };
    }
    case 'taxes':
      return {
        movements: feeSeries(5000, 45, '2026-11-01'),
        withdrawals: [
          { id: 'wd-5005', amount: 390_000, status: 'PAID', createdAt: tk('2027-01-12', '09:10'), cardMask: UZCARD_7731, approvals: [tk('2027-01-12', '10:00')], payoutSentAt: tk('2027-01-12', '10:05'), paidAt: tk('2027-01-12', '10:20') },
          { id: 'wd-5004', amount: 692_500, status: 'PAID', createdAt: tk('2026-12-19', '11:40'), cardMask: UZCARD_7731, approvals: [tk('2026-12-19', '12:30')], payoutSentAt: tk('2026-12-19', '12:35'), paidAt: tk('2026-12-19', '12:50') },
          { id: 'wd-5003', amount: 120_000, status: 'REJECTED', createdAt: tk('2026-12-11', '15:00'), cardMask: UZCARD_7731, rejectReason: 'Karta ma’lumoti noto‘g‘ri' },
          { id: 'wd-5002', amount: 650_000, status: 'PAID', createdAt: tk('2026-12-05', '10:15'), cardMask: UZCARD_7731, approvals: [tk('2026-12-05', '11:00')], payoutSentAt: tk('2026-12-05', '11:05'), paidAt: tk('2026-12-05', '11:30') },
          { id: 'wd-5001', amount: 1_000_000, status: 'PAID', createdAt: tk('2026-11-18', '16:20'), cardMask: UZCARD_7731, approvals: [tk('2026-11-18', '17:00')], payoutSentAt: tk('2026-11-18', '17:05'), paidAt: tk('2026-11-18', '17:40') },
        ],
        card: card(UZCARD_7731, 'UZCARD', tk('2026-11-02', '10:02')),
      };
    case 'statuses':
    default:
      return {
        movements: [...DESIGN_HOLD, ...feeSeries(3000, 140, '2026-11-20')],
        withdrawals: [
          { id: 'wd-4008', amount: 390_000, status: 'REQUESTED', createdAt: tk('2027-01-14', '13:52'), cardMask: '8600 **** **** 1459' },
          { id: 'wd-4007', amount: 1_000_000, status: 'APPROVED', createdAt: tk('2027-01-13', '18:20'), cardMask: '9860 **** **** 4417', approvals: [tk('2027-01-14', '11:05')] },
          { id: 'wd-4006', amount: 692_500, status: 'PAYING', createdAt: tk('2027-01-13', '16:10'), cardMask: UZCARD_7731, approvals: [tk('2027-01-14', '10:40')], payoutSentAt: tk('2027-01-14', '10:45') },
          { id: 'wd-4005', amount: 6_000_000, status: 'REQUESTED', createdAt: tk('2027-01-13', '09:40'), cardMask: '8600 **** **** 2208', approvals: [tk('2027-01-13', '10:05')] },
          { id: 'wd-4004', amount: 650_000, status: 'PAID', createdAt: tk('2027-01-12', '18:05'), cardMask: '9860 **** **** 5130', approvals: [tk('2027-01-12', '18:15')], payoutSentAt: tk('2027-01-12', '18:20'), paidAt: tk('2027-01-12', '18:40') },
          { id: 'wd-4003', amount: 50_000, status: 'REJECTED', createdAt: tk('2027-01-11', '16:22'), cardMask: '8600 **** **** 9046', rejectReason: 'JShShIR tasdiqlanmagan' },
          { id: 'wd-4002', amount: 130_000, status: 'FAILED', createdAt: tk('2027-01-10', '12:47'), cardMask: '9860 **** **** 8825', approvals: [tk('2027-01-10', '13:30')], payoutSentAt: tk('2027-01-10', '13:35'), failReason: 'Karta bloklangan', failedAt: tk('2027-01-10', '13:36') },
        ],
        card: card(UZCARD_7731, 'UZCARD', tk('2027-01-08', '10:02')),
      };
  }
}

/** Cookie dagi namuna (`mockSellerFinance=design`); bo'lmasa `null` — jonli mock (statistika qatorlaridan). */
export const sellerFinanceScenarioOf = (cookies: Record<string, string>): SellerFinanceScenario | null =>
  SELLER_FINANCE_SCENARIOS.find((item) => item === cookies.mockSellerFinance) ?? null;

export interface StatsDayCounts {
  clicks: number;
  leads: number;
  validLeads: number;
  confirmed: number;
  delivered: number;
  refused: number;
  incomeHold: number;
  incomeAvailable: number;
}

const tashkentDay = (iso: string) => new Date(Date.parse(iso) + 5 * 3_600_000).toISOString().slice(0, 10);

/**
 * Namunaning kunlik statistikasi — haq yozuvlaridan (backenddagidek: `incomeHold`/`incomeAvailable` ledger haq
 * qatorlaridan, teskari yozuv — minus; pul yechish kirmaydi). Shuning uchun «Statistika» daromadi = balans + yechilgan.
 */
export function scenarioStatsByDay(scenario: SellerFinanceScenario): Map<string, StatsDayCounts> {
  const days = new Map<string, StatsDayCounts>();
  for (const movement of scenarioSeed(scenario).movements) {
    const key = tashkentDay(movement.at);
    const row = days.get(key) ?? { clicks: 0, leads: 0, validLeads: 0, confirmed: 0, delivered: 0, refused: 0, incomeHold: 0, incomeAvailable: 0 };
    if (movement.kind === 'FEE') {
      row.delivered += 1;
      row.confirmed += 1;
      row.leads += 2;
      row.validLeads += 2;
      row.clicks += 24;
      if (movement.state === 'HOLD') row.incomeHold += movement.amount;
      else row.incomeAvailable += movement.amount;
    } else if (movement.kind === 'REVERSAL') {
      row.incomeAvailable += movement.amount;
    }
    days.set(key, row);
  }
  return days;
}
