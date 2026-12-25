import { http, HttpResponse, type HttpHandler } from 'msw';
import type { CardSystem, Withdrawal, WithdrawalStatus } from '../../features/financeWithdrawals/model/withdrawalTypes';
import type { RejectReason, SelfEmployedApplication, SelfEmployedDetail, SelfEmployedStatus } from '../../features/selfEmployedReview/model/selfEmployedTypes';
import { REJECT_REASONS } from '../../features/selfEmployedReview/model/selfEmployedTypes';
import { db } from '../db';
import { findMockUserById, type MockAccount } from '../fixtures/users';
import { samplePdf } from '../samplePdf';
import { addDays, API, fail, ok, pageOf, tashkentDate } from '../utils';
import { guard } from './staff';

/**
 * Pul yechish so'rovlari va JShShIR tekshiruvi (FE-20): backend `admin/finance/withdrawals` (BE-32) va
 * `admin/finance/self-employed` (T01:471) + taklif maydonlari, filtrlari va `POST …/failed`
 * (docs/api-taklif/fe-20-moliya-yechish.md). Namuna — dizayn lahzasi 14.01.2027, 14:37 (moliya-yechish, admin-jshshir).
 */
const VIEW = ['ADMIN', 'FINANCE', 'SUPERADMIN'];
const ACT = ['FINANCE', 'SUPERADMIN'];
const BASE = `${API}/admin/finance`;
const TWO_OVER = 5_000_000;

interface MockSeller {
  id: string;
  fullName: string;
  card: string;
  system: CardSystem;
  available: number;
}

interface MockWithdrawal {
  id: string;
  affiliateId: string;
  amount: number;
  status: WithdrawalStatus;
  createdAt: string;
  approvals: { approvedBy: string; approvedAt: string }[];
  rejectReason: string | null;
  rejectedAt: string | null;
  rejectedBy: string | null;
  paidAt: string | null;
  paidBy: string | null;
  payoutMode: 'MANUAL' | 'CARD' | null;
  payoutSentAt: string | null;
  failReason: string | null;
  failedAt: string | null;
  autoPayout: boolean;
}

interface MockApplication {
  id: string;
  affiliateId: string;
  status: SelfEmployedStatus;
  pinfl: string;
  submittedAt: string;
  documentAt: string;
  checkedAt: string | null;
  checkedBy: string | null;
  reason: RejectReason | 'NAME_CHANGED' | null;
  comment: string | null;
}

interface Store {
  sellers: MockSeller[];
  withdrawals: MockWithdrawal[];
  applications: MockApplication[];
}

const REASON_TEXT: Record<RejectReason | 'NAME_CHANGED', string> = {
  PINFL_NOT_FOUND: 'JShShIR ro‘yxatda topilmadi',
  STATUS_INACTIVE: 'Maqom faol emas',
  ACTIVITY_MISMATCH: 'Faoliyat turi 34-band emas',
  DOCUMENT_UNREADABLE: 'Hujjat o‘qilmaydi',
  NAME_MISMATCH: 'F.I.Sh. mos emas',
  NAME_CHANGED: 'Ism o‘zgargan — qayta tekshiruv',
};

/** Namuna «hozir»i: e2e sahifa soati (14.01.2027, 14:37) bilan Node soati farqi. */
let clockOffset = 0;
const mockNow = () => Date.now() + clockOffset;
let store: Store = seed(Date.now());
let nextId = 200;

/** e2e: ro'yxat yoki amal xatosi (500) — «Aloqa uzildi» holati. */
export const mockWithdrawalFailures = { list: false, approve: false, queue: false };

/** e2e va skrinshot: namunani boshqa «hozir» bilan qayta yaratish. */
export function resetMockWithdrawals(now = Date.now()): void {
  clockOffset = now - Date.now();
  store = seed(now);
  nextId = 200;
  Object.assign(mockWithdrawalFailures, { list: false, approve: false, queue: false });
}

/** e2e: so'rovni boshqa holatga qo'yish (masalan, «JShShIR yo'q» sotuvchining yangi so'rovi). */
export function patchMockWithdrawal(id: string, patch: Partial<MockWithdrawal>): void {
  const item = store.withdrawals.find((row) => row.id === id);
  if (item) Object.assign(item, patch);
}

/** e2e: boshqa xodim (yoki o'sha xodim boshqa oynada) tasdiq berdi. */
export function addMockApproval(id: string, approvedBy: string, at = new Date(mockNow()).toISOString()): void {
  const item = store.withdrawals.find((row) => row.id === id);
  if (!item) return;
  item.approvals.push({ approvedBy, approvedAt: at });
  if (item.approvals.length >= requiredOf(item)) item.status = 'APPROVED';
}

/** FE-42 hisoblar ro'yxati («Pul yechish» ustuni): sotuvchining oxirgi so'rovi. */
export function mockLatestWithdrawal(affiliateId: string): { status: WithdrawalStatus; amount: number; createdAt: string; approvals: number; requiredApprovals: number } | null {
  const item = store.withdrawals.filter((row) => row.affiliateId === affiliateId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return item ? { status: item.status, amount: item.amount, createdAt: item.createdAt, approvals: item.approvals.length, requiredApprovals: requiredOf(item) } : null;
}

export function mockSellerAvailable(affiliateId: string): number | null {
  return store.sellers.find((seller) => seller.id === affiliateId)?.available ?? null;
}

export function mockWithdrawalStatus(id: string): WithdrawalStatus | null {
  return store.withdrawals.find((row) => row.id === id)?.status ?? null;
}

/** e2e: bo'sh holat. */
export function clearMockWithdrawals(): void {
  store.withdrawals = [];
}

function seed(now: number): Store {
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const today = tashkentDate(now);
  const on = (days: number, time: string) => new Date(`${addDays(today, -days)}T${time}:00+05:00`).toISOString();
  const FINANCE = 'U-0006';
  const SUPERADMIN = 'U-0008';

  const sellers: MockSeller[] = [
    { id: 'U-0131', fullName: 'Bekzod Mirzayev', card: '8600 **** **** 1459', system: 'UZCARD', available: 390_000 },
    { id: 'U-0132', fullName: 'Nigora Tursunova', card: '9860 **** **** 8825', system: 'HUMO', available: 130_000 },
    { id: 'U-0101', fullName: 'Sherzod Aliyev', card: '9860 **** **** 4417', system: 'HUMO', available: 1_240_000 },
    { id: 'U-0102', fullName: 'Kamola Nazarova', card: '8600 **** **** 2208', system: 'UZCARD', available: 6_175_000 },
    { id: 'U-0133', fullName: 'Akmal Rasulov', card: '9860 **** **** 5130', system: 'HUMO', available: 84_000 },
    { id: 'U-0010', fullName: 'Sevara Yusupova', card: '8600 **** **** 9046', system: 'UZCARD', available: 130_000 },
    { id: 'U-0134', fullName: 'Zafar Qodirov', card: '8600 **** **** 3381', system: 'UZCARD', available: 46_000 },
    { id: 'U-0103', fullName: 'Davron Ergashev', card: '9860 **** **** 6672', system: 'HUMO', available: 0 },
    { id: 'U-0001', fullName: 'Jasur Toshmatov', card: '8600 **** **** 7731', system: 'UZCARD', available: 692_500 },
    { id: 'U-0135', fullName: 'Farrux Nurmatov', card: '8600 **** **** 5520', system: 'UZCARD', available: 0 },
    { id: 'U-0136', fullName: 'Anvar Jo‘rayev', card: '9860 **** **** 1184', system: 'HUMO', available: 0 },
    { id: 'U-0137', fullName: 'Shahlo Davletova', card: '8600 **** **** 6093', system: 'UZCARD', available: 0 },
    { id: 'U-0138', fullName: 'Nargiza Olimova', card: '9860 **** **** 2741', system: 'HUMO', available: 75_000 },
  ];

  const row = (id: string, affiliateId: string, amount: number, status: WithdrawalStatus, createdAt: string, extra: Partial<MockWithdrawal> = {}): MockWithdrawal => ({
    id, affiliateId, amount, status, createdAt, approvals: [], rejectReason: null, rejectedAt: null, rejectedBy: null,
    paidAt: null, paidBy: null, payoutMode: null, payoutSentAt: null, failReason: null, failedAt: null, autoPayout: false, ...extra,
  });
  const withdrawals: MockWithdrawal[] = [
    row('108', 'U-0131', 390_000, 'REQUESTED', ago(45)),
    row('107', 'U-0132', 130_000, 'REQUESTED', ago(110)),
    row('106', 'U-0101', 1_000_000, 'APPROVED', ago(265), { approvals: [{ approvedBy: FINANCE, approvedAt: ago(212) }] }),
    row('105', 'U-0102', 6_000_000, 'REQUESTED', ago(297), { approvals: [{ approvedBy: SUPERADMIN, approvedAt: ago(272) }] }),
    row('104', 'U-0133', 650_000, 'PAID', ago(1232), { approvals: [{ approvedBy: FINANCE, approvedAt: ago(1225) }], paidAt: ago(1197), paidBy: FINANCE, payoutMode: 'MANUAL' }),
    row('103', 'U-0010', 50_000, 'REJECTED', ago(1335), {
      rejectReason: 'JShShIR tasdiqlanmagan. Maqomi yo‘q sotuvchiga to‘lov qilinmaydi — JShShIR ni profilda kiriting, moliya tekshirgandan keyin yangi so‘rov yuborasiz.',
      rejectedAt: ago(1317), rejectedBy: FINANCE,
    }),
    row('102', 'U-0134', 1_300_000, 'PAID', ago(1610), { approvals: [{ approvedBy: FINANCE, approvedAt: ago(1567) }], paidAt: ago(1267), paidBy: FINANCE, payoutMode: 'MANUAL' }),
    row('101', 'U-0103', 260_000, 'PAID', ago(1714), { approvals: [{ approvedBy: FINANCE, approvedAt: ago(1677) }], paidAt: ago(1407), paidBy: FINANCE, payoutMode: 'MANUAL' }),
  ];

  const app = (id: string, affiliateId: string, status: SelfEmployedStatus, pinfl: string, submittedAt: string, extra: Partial<MockApplication> = {}): MockApplication => ({
    id, affiliateId, status, pinfl, submittedAt, documentAt: new Date(Date.parse(submittedAt) - 60_000).toISOString(),
    checkedAt: null, checkedBy: null, reason: null, comment: null, ...extra,
  });
  const verified = (id: string, affiliateId: string, pinfl: string, days: number, time: string) =>
    app(id, affiliateId, 'VERIFIED', pinfl, on(days, '09:00'), { checkedAt: on(days, time), checkedBy: FINANCE });
  const applications: MockApplication[] = [
    app('41', 'U-0135', 'PENDING', '31207199357190', ago(2647)),
    app('42', 'U-0010', 'PENDING', '42904199523365', ago(1292)),
    app('43', 'U-0136', 'PENDING', '30512199814418', ago(325)),
    app('44', 'U-0137', 'PENDING', '41101200015573', ago(177)),
    verified('31', 'U-0001', '30203199417731', 6, '10:02'),
    verified('30', 'U-0131', '31509199111459', 8, '15:40'),
    verified('29', 'U-0132', '42011199628825', 9, '11:25'),
    verified('28', 'U-0103', '30107199016672', 11, '09:50'),
    verified('27', 'U-0101', '31812199314417', 12, '16:10'),
    verified('26', 'U-0102', '42305199212208', 15, '12:30'),
    verified('25', 'U-0133', '30909199715130', 17, '10:15'),
    verified('24', 'U-0134', '31402199213381', 18, '14:05'),
    verified('23', 'U-0104', '30625199912290', 20, '11:00'),
    verified('22', 'U-0139', '42117199716641', 22, '09:35'),
    verified('21', 'U-0140', '30830199418812', 24, '16:45'),
    verified('20', 'U-0141', '41219199814405', 25, '10:20'),
    app('40', 'U-0138', 'REJECTED', '42008199612741', on(1, '10:00'), { checkedAt: on(1, '15:20'), checkedBy: FINANCE, reason: 'ACTIVITY_MISMATCH', comment: 'Hujjatda boshqa faoliyat turi.' }),
  ];
  // 14 tadan (taklif hisobi uchun) — 12 tasdiqlangan ariza qatoridagi qolgan sotuvchilar.
  sellers.push(
    { id: 'U-0139', fullName: 'Malika Xolmatova', card: '8600 **** **** 6641', system: 'UZCARD', available: 210_000 },
    { id: 'U-0140', fullName: 'Otabek Yo‘ldoshev', card: '9860 **** **** 8812', system: 'HUMO', available: 0 },
    { id: 'U-0141', fullName: 'Dilnoza Rahimova', card: '8600 **** **** 4405', system: 'UZCARD', available: 58_000 },
    { id: 'U-0104', fullName: 'Firdavs Olimov', card: '9860 **** **** 2290', system: 'HUMO', available: 0 },
  );
  return { sellers, withdrawals, applications };
}

const requiredOf = (item: MockWithdrawal) => (item.amount > TWO_OVER ? 2 : 1);
const sellerOf = (id: string) => store.sellers.find((seller) => seller.id === id);
/** Sotuvchining oxirgi arizasi (backend: bir sotuvchi — bitta qator). */
const latestApplication = (affiliateId: string) => store.applications
  .filter((item) => item.affiliateId === affiliateId)
  .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
const selfEmployedOf = (affiliateId: string) => latestApplication(affiliateId)?.status ?? 'NONE';
const nameOf = (id: string | null) => (id ? findMockUserById(id)?.name ?? null : null);
const roleOf = (id: string) => findMockUserById(id)?.role ?? null;

function withdrawalView(item: MockWithdrawal): Withdrawal {
  const seller = sellerOf(item.affiliateId);
  const tax = Math.ceil(item.amount / 100);
  const status = selfEmployedOf(item.affiliateId);
  return {
    id: item.id,
    // BE-81 (backend 0d2c3b2): mockdagi so'rovlar — sotuvchiniki (1 %); operator maydonlari sotuvchida null.
    ownerType: 'AFFILIATE',
    affiliateId: item.affiliateId,
    amount: item.amount,
    taxAmount: tax,
    taxPercent: 1,
    payeeName: null,
    payeeTin: null,
    requestedBy: null,
    comment: null,
    netAmount: item.amount - tax,
    status: item.status,
    requiredApprovals: requiredOf(item),
    approvals: item.approvals.map((approval) => ({ ...approval, approvedByName: nameOf(approval.approvedBy), approvedByRole: roleOf(approval.approvedBy) })),
    rejectReason: item.rejectReason,
    createdAt: item.createdAt,
    paidAt: item.paidAt,
    paidBy: item.paidBy,
    payoutMode: item.payoutMode,
    cardMask: item.payoutMode === 'CARD' || item.payoutSentAt ? seller?.card ?? null : null,
    payoutSentAt: item.payoutSentAt,
    failReason: item.failReason,
    failedAt: item.failedAt,
    autoPayout: item.autoPayout,
    payoutConflict: null,
    // Taklif §2
    affiliateName: seller?.fullName ?? null,
    selfEmployedStatus: status === 'SUPERSEDED' ? 'PENDING' : status,
    available: seller?.available ?? null,
    affiliateCardMask: seller?.card ?? null,
    cardSystem: seller?.system ?? null,
    paidByName: nameOf(item.paidBy),
    rejectedAt: item.rejectedAt,
    rejectedBy: item.rejectedBy,
    rejectedByName: nameOf(item.rejectedBy),
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES: readonly string[] = ['REQUESTED', 'APPROVED', 'PAYING', 'PAID', 'REJECTED', 'FAILED'];
const serverError = () => fail(500, 'INTERNAL_ERROR', 'Ichki server xatosi');
const conflict = (message: string) => fail(409, 'INVALID_STATE', message);
const textOf = async (request: Request, key: string) => {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const value = body[key];
  return typeof value === 'string' ? value.trim() : '';
};

function find(params: { id?: string | readonly string[] }) {
  return store.withdrawals.find((item) => item.id === String(params.id));
}

function applicationList(item: MockApplication): SelfEmployedApplication {
  const seller = sellerOf(item.affiliateId);
  return {
    id: item.id,
    affiliateId: item.affiliateId,
    fullName: seller?.fullName ?? item.affiliateId,
    status: item.status,
    source: 'SELLER',
    pinflLast4: item.pinfl.slice(-4),
    activity: 'SMM va internet-marketing',
    submittedAt: item.submittedAt,
    checkedAt: item.checkedAt,
    checkedBy: item.checkedBy,
    reason: item.reason,
    reasonText: item.reason ? REASON_TEXT[item.reason] : null,
    comment: item.comment,
    documentName: 'maqom-malumotnoma.pdf',
    // Taklif §6
    checkedByName: nameOf(item.checkedBy),
    available: seller?.available ?? 0,
  };
}

function applicationDetail(item: MockApplication): SelfEmployedDetail {
  const base: Omit<SelfEmployedApplication, 'available'> & { available?: number | null } = applicationList(item);
  delete base.available;
  return {
    ...base,
    current: latestApplication(item.affiliateId)?.id === item.id,
    available: sellerOf(item.affiliateId)?.available ?? 0,
    samePinflAffiliateIds: [],
    documentUploadedAt: item.documentAt,
  };
}

function reviewer(actor: MockAccount, item: MockApplication, status: SelfEmployedStatus) {
  Object.assign(item, { status, checkedAt: new Date(mockNow()).toISOString(), checkedBy: actor.id });
}

export const financeWithdrawalsHandlers: HttpHandler[] = [
  http.get(`${BASE}/withdrawals`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW);
    if (denied) return denied;
    if (mockWithdrawalFailures.list) return serverError();
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    if (status && !STATUSES.includes(status)) return fail(400, 'VALIDATION_ERROR', 'status noto‘g‘ri');
    if (Number(url.searchParams.get('limit') ?? 20) > 100) return fail(400, 'VALIDATION_ERROR', 'limit ≤ 100', undefined, { details: [{ field: 'limit', error: 'limit must not be greater than 100' }] });
    const affiliateId = url.searchParams.get('affiliateId');
    const search = url.searchParams.get('search')?.trim().toLocaleLowerCase('uz') ?? '';
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if ((from && !DAY.test(from)) || (to && !DAY.test(to))) return fail(400, 'VALIDATION_ERROR', 'from va to: YYYY-MM-DD');
    const items = store.withdrawals
      .filter((item) => !status || item.status === status)
      .filter((item) => !affiliateId || item.affiliateId === affiliateId)
      .filter((item) => {
        if (!search) return true;
        const seller = sellerOf(item.affiliateId);
        const digits = search.replace(/\D/g, '');
        return Boolean(seller?.fullName.toLocaleLowerCase('uz').includes(search)) || (digits.length >= 2 && Boolean(seller?.card.replace(/\D/g, '').includes(digits)));
      })
      .filter((item) => {
        const day = tashkentDate(Date.parse(item.createdAt));
        return (!from || day >= from) && (!to || day <= to);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(withdrawalView);
    return ok(pageOf(items, url, 20));
  }),

  http.post(`${BASE}/withdrawals/:id/approve`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    if (mockWithdrawalFailures.approve) return serverError();
    const item = find(params);
    if (!item) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    if (item.status !== 'REQUESTED') return conflict(`So‘rov ${item.status} holatida — tasdiqlab bo‘lmaydi`);
    if (selfEmployedOf(item.affiliateId) !== 'VERIFIED') {
      return fail(400, 'BUSINESS_RULE_VIOLATION', 'O‘zini o‘zi band qilganlik maqomi tasdiqlanmagan — to‘lov qilinmaydi (T01:471)');
    }
    if (item.approvals.some((approval) => approval.approvedBy === actor.id)) return conflict('Bu so‘rovni siz tasdiqlagansiz — ikkinchi tasdiqni boshqa xodim beradi');
    item.approvals.push({ approvedBy: actor.id, approvedAt: new Date(mockNow()).toISOString() });
    if (item.approvals.length >= requiredOf(item)) item.status = 'APPROVED';
    return ok(withdrawalView(item));
  }),

  http.post(`${BASE}/withdrawals/:id/reject`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const item = find(params);
    if (!item) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    const reason = await textOf(request, 'reason');
    if (!reason || reason.length > 500) return fail(400, 'VALIDATION_ERROR', 'reason: 1–500 belgi', undefined, { details: [{ field: 'reason', error: 'reason: 1–500 belgi' }] });
    if (item.status === 'PAYING') return conflict('So‘rov kartaga yuborilgan — natija provayderdan keladi; tekshirib bo‘lgach «Natijani kiritish»');
    if (item.status !== 'REQUESTED' && item.status !== 'APPROVED') return conflict(`So‘rov ${item.status} holatida — rad etib bo‘lmaydi`);
    Object.assign(item, { status: 'REJECTED', rejectReason: reason, rejectedAt: new Date(mockNow()).toISOString(), rejectedBy: actor.id });
    return ok(withdrawalView(item));
  }),

  http.post(`${BASE}/withdrawals/:id/paid`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const item = find(params);
    if (!item) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    if (item.status === 'PAID') return item.payoutMode === 'CARD' ? conflict('So‘rov kartaga avtomatik to‘langan — qo‘lda o‘tkazmang') : ok(withdrawalView(item));
    if (item.status === 'PAYING') return conflict('So‘rov kartaga yuborilgan — natija provayderdan keladi; tekshirib bo‘lgach «Natijani kiritish»');
    if (item.status !== 'APPROVED') return conflict(`So‘rov ${item.status} holatida — «To‘landi» faqat tasdiqlangandan keyin`);
    if (item.approvals.length < requiredOf(item)) return conflict(`Tasdiqlar yetmaydi: ${item.approvals.length}/${requiredOf(item)}`);
    if (selfEmployedOf(item.affiliateId) !== 'VERIFIED') return fail(400, 'BUSINESS_RULE_VIOLATION', 'O‘zini o‘zi band qilganlik maqomi tasdiqlanmagan — to‘lov qilinmaydi (T01:471)');
    if (item.autoPayout) return conflict('So‘rov kartaga avtomatik yuboriladi — qo‘lda «To‘landi» yo‘q (sotuvchi kartani o‘chirsa — qo‘lda)');
    const seller = sellerOf(item.affiliateId);
    if (seller && seller.available < item.amount) return conflict(`Mavjud balans yetmaydi: ${seller.available} so‘m (kartaga yuborilayotganlardan keyin), so‘rov ${item.amount} — rad eting yoki kuting`);
    if (seller) seller.available -= item.amount;
    Object.assign(item, { status: 'PAID', paidAt: new Date(mockNow()).toISOString(), paidBy: actor.id, payoutMode: 'MANUAL' });
    return ok(withdrawalView(item));
  }),

  http.post(`${BASE}/withdrawals/:id/payout-result`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const item = find(params);
    if (!item) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    const body = (await request.json().catch(() => ({}))) as { result?: unknown; note?: unknown };
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (body.result !== 'PAID' && body.result !== 'FAILED') return fail(400, 'VALIDATION_ERROR', 'result: PAID yoki FAILED');
    if (!note || note.length > 500) return fail(400, 'VALIDATION_ERROR', 'note: 1–500 belgi', undefined, { details: [{ field: 'note', error: 'note: 1–500 belgi' }] });
    if (item.status !== 'PAYING') return conflict(`So‘rov ${item.status} holatida — natija faqat kartaga yuborilgan so‘rovga kiritiladi`);
    if (item.payoutSentAt && mockNow() - Date.parse(item.payoutSentAt) < 3_600_000) return conflict('Kartaga yuborilganiga 1 soat bo‘lmadi — provayder javobini kuting');
    const at = new Date(mockNow()).toISOString();
    if (body.result === 'PAID') {
      const seller = sellerOf(item.affiliateId);
      if (seller) seller.available -= item.amount;
      Object.assign(item, { status: 'PAID', paidAt: at, paidBy: actor.id });
    } else {
      Object.assign(item, { status: 'FAILED', failReason: note, failedAt: at });
    }
    return ok(withdrawalView(item));
  }),

  // Taklif §4: qo'lda to'lanadigan so'rov — bank pulni qaytardi.
  http.post(`${BASE}/withdrawals/:id/failed`, async ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const item = find(params);
    if (!item) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    const reason = await textOf(request, 'reason');
    if (!reason || reason.length > 500) return fail(400, 'VALIDATION_ERROR', 'reason: 1–500 belgi', undefined, { details: [{ field: 'reason', error: 'reason: 1–500 belgi' }] });
    if (item.status !== 'APPROVED' || item.autoPayout) return conflict(`So‘rov ${item.status} holatida — «To‘lov o‘tmadi» faqat qo‘lda to‘lanadigan tasdiqlangan so‘rovga`);
    Object.assign(item, { status: 'FAILED', failReason: reason, failedAt: new Date(mockNow()).toISOString() });
    return ok(withdrawalView(item));
  }),

  // ── JShShIR arizalari ──
  http.get(`${BASE}/self-employed`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, VIEW);
    if (denied) return denied;
    if (mockWithdrawalFailures.queue) return serverError();
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const latest = [...new Set(store.applications.map((item) => item.affiliateId))].map((id) => latestApplication(id)).filter((item) => item.status !== 'SUPERSEDED');
    const pending = latest.filter((item) => item.status === 'PENDING').sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
    const rest = latest.filter((item) => item.status !== 'PENDING').sort((a, b) => (b.checkedAt ?? '').localeCompare(a.checkedAt ?? ''));
    const items = [...pending, ...rest].filter((item) => !status || item.status === status).map(applicationList);
    const count = (value: SelfEmployedStatus) => latest.filter((item) => item.status === value).length;
    const counts = { PENDING: count('PENDING'), VERIFIED: count('VERIFIED'), REJECTED: count('REJECTED'), REVOKED: count('REVOKED'), NOT_SUBMITTED: 24 };
    const page = pageOf(items, url, 20);
    return ok({ items: page.items, total: page.total, page: page.page, limit: page.limit, counts });
  }),

  http.get(`${BASE}/self-employed/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, VIEW);
    if (denied) return denied;
    const item = store.applications.find((row) => row.id === String(params.id));
    return item ? ok(applicationDetail(item)) : fail(404, 'NOT_FOUND', 'Ariza topilmadi');
  }),

  // Backend kabi: avval audit (`self-employed.reveal`, yozilmasa — ochilmaydi), keyin eskirgan ariza — 409.
  http.post(`${BASE}/self-employed/:id/reveal`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const item = store.applications.find((row) => row.id === String(params.id));
    if (!item) return fail(404, 'NOT_FOUND', 'Ariza topilmadi');
    db.userAudit.unshift({
      id: `UA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date(mockNow()).toISOString(), actorId: actor.id,
      actorName: actor.name, action: 'self-employed.reveal', entityType: 'SelfEmployed', entityId: item.id,
      meta: { affiliateId: item.affiliateId, role: actor.role, ip: '127.0.0.1' },
    });
    if (latestApplication(item.affiliateId)?.id !== item.id) return conflict('Ariza eskirgan — sotuvchining yangi arizasini oching');
    return ok({ pinfl: item.pinfl });
  }),

  http.get(`${BASE}/self-employed/:id/document`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const item = store.applications.find((row) => row.id === String(params.id));
    if (!item) return fail(404, 'NOT_FOUND', 'Ariza yoki hujjat yo‘q');
    const name = sellerOf(item.affiliateId)?.fullName ?? item.affiliateId;
    return new HttpResponse(samplePdf(['Maqom ma\'lumotnomasi', name, 'SMM va internet-marketing (34-band)']).buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="maqom-malumotnoma.pdf"' },
    });
  }),

  http.post(`${BASE}/self-employed/:id/approve`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const item = store.applications.find((row) => row.id === String(params.id));
    if (!item) return fail(404, 'NOT_FOUND', 'Ariza topilmadi');
    if (item.status !== 'PENDING') return conflict('Ariza tekshiruvda emas');
    reviewer(actor, item, 'VERIFIED');
    return ok(applicationDetail(item));
  }),

  http.post(`${BASE}/self-employed/:id/reject`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ACT);
    if (denied) return denied;
    const item = store.applications.find((row) => row.id === String(params.id));
    if (!item) return fail(404, 'NOT_FOUND', 'Ariza topilmadi');
    const body = (await request.json().catch(() => ({}))) as { reason?: unknown; comment?: unknown };
    if (!REJECT_REASONS.includes(body.reason as RejectReason)) return fail(400, 'VALIDATION_ERROR', 'reason noto‘g‘ri', undefined, { details: [{ field: 'reason', error: 'reason must be one of the following values' }] });
    const comment = typeof body.comment === 'string' ? body.comment.trim() : '';
    if (comment.length > 500) return fail(400, 'VALIDATION_ERROR', 'comment: 500 belgigacha');
    if (item.status !== 'PENDING') return conflict('Ariza tekshiruvda emas');
    reviewer(actor, item, 'REJECTED');
    Object.assign(item, { reason: body.reason as RejectReason, comment: comment || null });
    return ok(applicationDetail(item));
  }),
];

/** e2e: yangi id (kelajakdagi so'rovlar uchun). */
/** FE-35: sotuvchining oxirgi JShShIR arizasi (admin «Sotuvchilar» mock'i — FE-20 bilan bir manba). */
/** Admin sotuvchi kartasi (BE-55 `withdrawals`): sotuvchining pul yechish so'rovlari, yangisi oldin, `limit` ta. */
export function mockWithdrawalsPageOf(affiliateId: string, limit = 10) {
  const items = store.withdrawals.filter((item) => item.affiliateId === affiliateId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { items: items.slice(0, limit).map(withdrawalView), total: items.length, page: 1, limit, totalPages: Math.ceil(items.length / limit) };
}

/** Ochiq (so'ralgan, tasdiqlangan, to'lanmoqda) so'rovlarda band summa — balansdagi `reserved`. */
export function mockReservedOf(affiliateId: string): number {
  return store.withdrawals
    .filter((item) => item.affiliateId === affiliateId && (item.status === 'REQUESTED' || item.status === 'APPROVED' || item.status === 'PAYING'))
    .reduce((sum, item) => sum + item.amount, 0);
}

export function mockSelfEmployedOf(affiliateId: string) {
  const item = latestApplication(affiliateId);
  return item ? {
    id: item.id, status: item.status, submittedAt: item.submittedAt, pinflLast4: item.pinfl.slice(-4), activity: 'SMM va internet-marketing', checkedAt: item.checkedAt,
    reason: item.reason, comment: item.comment,
  } : null;
}

export function addMockWithdrawal(affiliateId: string, amount: number, minutesAgo = 5): string {
  nextId += 1;
  const id = String(nextId);
  store.withdrawals.unshift({
    id, affiliateId, amount, status: 'REQUESTED', createdAt: new Date(mockNow() - minutesAgo * 60_000).toISOString(), approvals: [],
    rejectReason: null, rejectedAt: null, rejectedBy: null, paidAt: null, paidBy: null, payoutMode: null, payoutSentAt: null,
    failReason: null, failedAt: null, autoPayout: false,
  });
  return id;
}

/**
 * FE-43 e2e: to'langan so'rov qo'shish (soliq reestri — bir necha oy, bir sotuvchining bir nechta to'lovi). `paidAt` —
 * ISO; so'rov `paidAt` dan `hoursBefore` soat oldin yaratilgan (backend tartibi `createdAt` kamayishi).
 */
export function addMockPaidWithdrawal(affiliateId: string, amount: number, paidAt: string, hoursBefore = 3): string {
  nextId += 1;
  const id = String(nextId);
  const createdAt = new Date(Date.parse(paidAt) - hoursBefore * 3_600_000).toISOString();
  store.withdrawals.push({
    id, affiliateId, amount, status: 'PAID', createdAt, approvals: [{ approvedBy: 'U-0006', approvedAt: createdAt }],
    rejectReason: null, rejectedAt: null, rejectedBy: null, paidAt, paidBy: 'U-0006', payoutMode: 'MANUAL', payoutSentAt: null,
    failReason: null, failedAt: null, autoPayout: false,
  });
  return id;
}

/** FE-43 e2e: sotuvchiga yangi JShShIR arizasi (masalan, to'lovdan keyin qayta yuborilgan yoki bekor qilingan maqom). */
export function addMockApplication(affiliateId: string, status: SelfEmployedStatus, pinfl: string, submittedAt: string): string {
  const id = String(500 + store.applications.length);
  store.applications.push({ id, affiliateId, status, pinfl, submittedAt, documentAt: submittedAt, checkedAt: status === 'PENDING' ? null : submittedAt, checkedBy: status === 'PENDING' ? null : 'U-0006', reason: null, comment: null });
  return id;
}

/** FE-43: JShShIR ochilishlari audit jurnalida (backend `self-employed.reveal`, `entityType=SelfEmployed`). */
export function mockRevealAudit() {
  return db.userAudit.filter((entry) => entry.action === 'self-employed.reveal');
}

/**
 * FE-43 soliq reestri fayli (taklif §2) uchun manba: to'langan so'rovlar (backend ko'rinishida) va har sotuvchining
 * amaldagi arizasi to'liq JShShIR bilan.
 */
export function mockTaxSources() {
  const paid = store.withdrawals.filter((item) => item.status === 'PAID').map(withdrawalView);
  const applications = new Map<string, { applicationId: string; fullName: string; status: SelfEmployedStatus; pinfl: string; pinflLast4: string; submittedAt: string }>();
  for (const affiliateId of new Set(store.applications.map((item) => item.affiliateId))) {
    const item = latestApplication(affiliateId);
    if (!item || item.status === 'SUPERSEDED') continue;
    applications.set(affiliateId, {
      applicationId: item.id, fullName: sellerOf(affiliateId)?.fullName ?? affiliateId, status: item.status, pinfl: item.pinfl,
      pinflLast4: item.pinfl.slice(-4), submittedAt: item.submittedAt,
    });
  }
  return { paid, applications };
}
