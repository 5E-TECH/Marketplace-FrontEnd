import { http } from 'msw';
import type { components } from '../../generated/api-types';
import { callResultOf } from '../../features/supervisor/lib/callResult';
import { mockCallRetention, mockDisputeUntil, mockRetainUntil, mockRetentionView, type MockRetentionState } from '../callRetention';
import type { CallRecord } from '../../features/supervisor/model/supervisorTypes';
import type { LeadOutcome, LeadRejectReason } from '../../features/operator/model/operatorTypes';
import { mockPercent, periodOf } from '../fixtures/operatorDays';
import { findMockUserById } from '../fixtures/users';
import { API, ok, tashkentDate } from '../utils';
import { guard, invalid } from './staff';
import { mockQualityStats } from './callEvaluations';

/**
 * «Mening qo‘ng‘iroqlarim» (operator-qongiroqlarim): BE-15 `GET /operator/calls` — faqat o'z qo'ng'iroqlari (TEL-7).
 * Dizayn lahzasi: Dilnoza R. (U-0003) bugun 14:37 — 38 ta tugagan qo'ng'iroq (25 suhbat, 13 javobsiz), Aziza (L-1284)
 * bilan suhbat 14:36:30 dan davom etmoqda (ro'yxatga tushmaydi). 91 kun oldingi kun — o'sha 38 ta, saqlash muddati
 * tugagan (BE-52 `recording: EXPIRED`), Murod (L-1262) — buyurtma nizosi (tizim belgisi, 1 yil saqlanadi). Vaqt — «lahza» dan necha daqiqa oldin; e2e lahzani
 * `setMockOperatorCallsMoment` bilan beradi. Taklif parametrlari (`answered`, `result`, `productId`, `search`) va
 * `facets.products` — docs/api-taklif/sahifa-qongiroqlar.md §1.
 */
type Schemas = components['schemas'];

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const OPERATOR = { operatorId: 'U-0003', operatorName: 'Dilnoza Rahimova' };
/** Muddati o'tgan kun: dizayndagi 14.01.2027 → 15.04.2027 (91 kun). */
export const MOCK_OPERATOR_EXPIRED_DAYS = 91;

const PRODUCTS = {
  scale: { productId: 'P-101', productName: 'Oshxona tarozisi' },
  thermos: { productId: 'P-102', productName: 'Bolalar termos shishasi' },
  earbuds: { productId: 'P-103', productName: 'Simsiz quloqchinlar' },
  kettle: { productId: 'P-104', productName: 'Elektr choynak' },
} as const;
type Product = (typeof PRODUCTS)[keyof typeof PRODUCTS];

interface Seed {
  leadId: string;
  customerName: string;
  product: Product;
  /** Lahzadan necha daqiqa oldin. */
  ago: number;
  outcome: LeadOutcome;
  /** Suhbat (javob bo'lgan) yoki jiringlash davomiyligi, soniya. */
  seconds: number;
  answered: boolean;
  rejectReason?: LeadRejectReason;
  /** Keyingi urinish: lahzadan necha daqiqa keyin (manfiy — oldin). */
  next?: number;
  /** Javobsiz qo'ng'iroq ham yozilgan (provayder jiringlashni yozdi) — dizayndagi ▶. */
  recorded?: boolean;
}

/** Dizayndagi birinchi sahifa (14:33 … 13:44). */
const DESIGN: Seed[] = [
  { leadId: 'L-1230', customerName: 'Dildora', product: PRODUCTS.scale, ago: 4, outcome: 'REJECTED', rejectReason: 'NOT_NEEDED', seconds: 118, answered: true },
  { leadId: 'L-1281', customerName: 'Shahzoda', product: PRODUCTS.thermos, ago: 8, outcome: 'CALL_LATER', next: 24 * 60 - 37, seconds: 167, answered: true },
  { leadId: 'L-1262', customerName: 'Murod', product: PRODUCTS.earbuds, ago: 16, outcome: 'CONFIRMED', seconds: 192, answered: true },
  { leadId: 'L-1230', customerName: 'Dildora', product: PRODUCTS.scale, ago: 21, outcome: 'NO_ANSWER', next: -6, seconds: 40, answered: false, recorded: true },
  { leadId: 'L-1279', customerName: 'Malika', product: PRODUCTS.earbuds, ago: 28, outcome: 'CALL_LATER', next: 43, seconds: 58, answered: true },
  { leadId: 'L-1274', customerName: 'Sherzod', product: PRODUCTS.kettle, ago: 29, outcome: 'INVALID', seconds: 52, answered: true },
  { leadId: 'L-1232', customerName: 'Kamron', product: PRODUCTS.thermos, ago: 35, outcome: 'CONFIRMED', seconds: 125, answered: true },
  { leadId: 'L-1245', customerName: 'Lola', product: PRODUCTS.earbuds, ago: 38, outcome: 'CONFIRMED', seconds: 151, answered: true },
  { leadId: 'L-1273', customerName: 'Nilufar', product: PRODUCTS.scale, ago: 45, outcome: 'THINKING', next: 24 * 60 - 337, seconds: 104, answered: true },
  { leadId: 'L-1232', customerName: 'Kamron', product: PRODUCTS.thermos, ago: 53, outcome: 'PHONE_OFF', next: -38, seconds: 9, answered: false, recorded: true },
];

const NAMES = ['Ozoda', 'Bekzod', 'Gulnora', 'Javlon', 'Zarina', 'Otabek', 'Feruza', 'Sardor', 'Madina', 'Ulugbek', 'Komila', 'Doniyor', 'Hilola', 'Akmal', 'Nodira', 'Jasur', 'Muhlisa', 'Sanjar'];
const ROTATION = [PRODUCTS.earbuds, PRODUCTS.scale, PRODUCTS.kettle, PRODUCTS.thermos];
/** Qolgan 17 suhbat natijasi: tasdiq 6, keyinroq 3, o'ylab ko'radi 2, rad 3, yaroqsiz 1, dublikat 2 (statistikam bilan bir xil). */
const TALKED: Array<[LeadOutcome, LeadRejectReason?]> = [
  ['CONFIRMED'], ['REJECTED', 'TOO_EXPENSIVE'], ['CALL_LATER'], ['CONFIRMED'], ['DUPLICATE'], ['THINKING'], ['CONFIRMED'],
  ['REJECTED', 'BOUGHT_ELSEWHERE'], ['INVALID'], ['CONFIRMED'], ['CALL_LATER'], ['DUPLICATE'], ['CONFIRMED'], ['THINKING'],
  ['REJECTED', 'OTHER'], ['CONFIRMED'], ['CALL_LATER'],
];
const MISSED: LeadOutcome[] = ['NO_ANSWER', 'BUSY', 'PHONE_OFF'];

/** 09:05 … 13:40 — 28 ta: 17 suhbat va 11 javobsiz (har 5 tadan 2 tasi), 18 ta lid. */
function morning(): Seed[] {
  let talked = 0;
  let missed = 0;
  return Array.from({ length: 28 }, (_, index) => {
    const ago = 57 + Math.round((index * 275) / 27);
    const lead = Math.floor((index * 18) / 28);
    const base = { leadId: `L-${(1228 - lead).toString()}`, customerName: NAMES[lead], product: ROTATION[lead % ROTATION.length], ago };
    if (index % 5 === 1 || index % 5 === 3) {
      const outcome = MISSED[missed++ % MISSED.length];
      return { ...base, outcome, seconds: outcome === 'BUSY' ? 6 : 30 + (index % 4) * 5, answered: false, next: -ago + 15 };
    }
    const [outcome, rejectReason] = TALKED[talked++];
    const later = outcome === 'CALL_LATER' ? 24 * 60 + 60 : outcome === 'THINKING' ? 24 * 60 - 337 : undefined;
    return { ...base, outcome, rejectReason, seconds: 60 + ((index * 37) % 180), answered: true, next: later };
  });
}

const END_REASON: Partial<Record<LeadOutcome, CallRecord['endReason']>> = { NO_ANSWER: 'NO_ANSWER', BUSY: 'BUSY', PHONE_OFF: 'UNREACHABLE' };

type MockOperatorCall = CallRecord & {
  productId: string;
  rejectReason: LeadRejectReason | null;
  nextAttemptAt: string | null;
};

function callsFrom(moment: number, withLive = false): MockOperatorCall[] {
  const seeds = [...DESIGN, ...morning()];
  // Urinish raqami: shu lidga eski qo'ng'iroqdan boshlab.
  const order = [...seeds].sort((a, b) => b.ago - a.ago);
  const attempt = new Map<Seed, number>();
  const seen = new Map<string, number>();
  for (const seed of order) {
    const number = (seen.get(seed.leadId) ?? 0) + 1;
    seen.set(seed.leadId, number);
    attempt.set(seed, number);
  }
  const build = (seed: Seed, shift: number, prefix: string, dispute: MockRetentionState['dispute'] = null): MockOperatorCall => {
    const at = moment - shift - seed.ago * MINUTE;
    const answeredAt = seed.answered ? at + 9_000 : null;
    const endedAt = (answeredAt ?? at) + seed.seconds * 1000;
    // BE-52: oddiy muddat yozuv kelgandan 90 kun; o'tgan bo'lsa (lahzaga nisbatan) — `EXPIRED`, nizoli — 1 yil.
    const base = seed.answered || seed.recorded ? 'READY' as const : 'NONE' as const;
    const view = mockRetentionView(base, {
      retainUntil: base === 'READY' ? mockRetainUntil(new Date(endedAt).toISOString()) : null,
      dispute,
      copy: dispute && base === 'READY' ? 'STORED' : null,
    }, moment);
    return {
      id: `${prefix}-${seed.leadId}-${(attempt.get(seed) ?? 1).toString()}`,
      leadId: seed.leadId,
      ...OPERATOR,
      customerName: seed.customerName,
      channel: 'OFFICE',
      status: 'ENDED',
      requestedAt: new Date(at).toISOString(),
      answeredAt: answeredAt === null ? null : new Date(answeredAt).toISOString(),
      endedAt: new Date(endedAt).toISOString(),
      durationSeconds: seed.seconds,
      endReason: seed.answered ? 'ANSWERED' : END_REASON[seed.outcome] ?? 'NO_ANSWER',
      suggestedOutcome: seed.answered ? null : seed.outcome,
      recording: view.recording,
      attemptId: `A-${prefix}-${seed.leadId}-${(attempt.get(seed) ?? 1).toString()}`,
      retention: view.retention,
      productId: seed.product.productId,
      productName: seed.product.productName,
      outcome: seed.outcome,
      attemptNumber: attempt.get(seed) ?? 1,
      rejectReason: seed.rejectReason ?? null,
      nextAttemptAt: seed.next === undefined ? null : new Date(moment - shift + seed.next * MINUTE).toISOString(),
    };
  };
  const today = seeds.map((seed) => build(seed, 0, 'OC'));
  const shift = MOCK_OPERATOR_EXPIRED_DAYS * DAY;
  const old = seeds.map((seed) => {
    if (seed !== DESIGN[2]) return build(seed, shift, 'OCX');
    // Buyurtma nizosi (checkout `order.dispute.opened` → lidning qo'ng'iroqlari): qo'ng'iroqdan 2 kun keyin, 1 yil.
    const disputeAt = moment - shift - seed.ago * MINUTE + 2 * DAY;
    return build(seed, shift, 'OCX', { reason: 'ORDER_DISPUTE', note: null, at: new Date(disputeAt).toISOString(), until: mockDisputeUntil(disputeAt) });
  });
  const liveAt = moment - 30_000;
  const live: MockOperatorCall = {
    ...build({ leadId: 'L-1284', customerName: 'Aziza', product: PRODUCTS.scale, ago: 0.5, outcome: 'CONFIRMED', seconds: 0, answered: true }, 0, 'OC'),
    status: 'CONNECTED', answeredAt: new Date(liveAt + 5_000).toISOString(), endedAt: null, durationSeconds: null, endReason: null, recording: 'LIVE', outcome: null,
  };
  return withLive ? [live, ...today, ...old] : [...today, ...old];
}

interface Store {
  moment: number;
  calls: MockOperatorCall[];
  /** Yangi operator (holatlar «Bo‘sh», statistikam 3): urinish va statistika yo'q. */
  fresh: boolean;
  /**
   * Bugungi sotuv bonuslari va bekor qilingan bonuslar (BE-51; statistikam holatlar 2). Yo'q bo'lsa — davrda bonus
   * yozilmagan («— so‘m», taxtadagi sukut holati).
   */
  bonus: MockOperatorBonus | null;
  /** E2E: lahzadan keyin tasdiqlangan lidlar (FE-31 TC1/TC3) — «Bugun» va davr sanoqlariga qo'shiladi. */
  added: { confirmed: number; upsold: number };
}

let store: Store | null = null;
let pinnedMoment: number | null = null;
const current = (): Store => {
  if (store) return store;
  const moment = pinnedMoment ?? Date.now();
  store = { moment, calls: callsFrom(moment), fresh: false, bonus: null, added: { confirmed: 0, upsold: 0 } };
  return store;
};

export function resetMockOperatorCalls(): void {
  store = null;
  pinnedMoment = null;
}

/** E2E: dizayn lahzasi (sahifa soati bilan bir xil) — qo'ng'iroqlar shu vaqtdan oldin. */
export function setMockOperatorCallsMoment(moment: number): void {
  pinnedMoment = moment;
  store = null;
}

/** E2E: davom etayotgan suhbat (Aziza, L-1284) — ro'yxatda ko'rinmaydi, «Aziza» qidiruvi bo'sh (holatlar). */
export function addMockOperatorLiveCall(): void {
  const state = current();
  const [live] = callsFrom(state.moment, true);
  state.calls = [live, ...state.calls];
}

/** E2E: yozuv holati (tayyorlanmoqda, topilmadi). Yozuv kelmagan bo'lsa backend `keepUntil` bermaydi. */
export function setMockOperatorCallRecording(callId: string, recording: CallRecord['recording']): void {
  const ready = recording === 'READY' || recording === 'EXPIRED';
  current().calls = current().calls.map((call) => (call.id === callId
    ? { ...call, recording, retention: ready ? call.retention : { ...call.retention, keepUntil: null, copy: null } }
    : call));
}

/** E2E: yangi operator — qo'ng'iroq, urinish va statistika yo'q. */
export function clearMockOperatorCalls(): void {
  current().calls = [];
  current().fresh = true;
}

type BonusCancellation = Schemas['OperatorBonusCancellationDto'];

/** Bugungi bonuslar: yozilgan sotuv bonuslari (so‘m, soni) va bekor qilinganlar — backend `bonusCancellations` shakli. */
export interface MockOperatorBonus {
  salesEarned: number;
  salesCount: number;
  cancellations: BonusCancellation[];
}

/**
 * Namunaviy bekor qilishlar (backend shakli, yangisi birinchi): L-1219 — firibgarlik markazida «Soxta tasdiq» qarori
 * (sotuv va upsell bonusi), L-1204 — yetkazilgan buyurtma qaytarildi (tizim).
 */
export function mockBonusCancellations(now = Date.now()): BonusCancellation[] {
  const fraud = { leadId: '1219', orderId: '90219', confirmedAt: new Date(now - 3 * DAY).toISOString(), cancelledAt: new Date(now - 40 * MINUTE).toISOString(), reason: 'FRAUD' as const, rule: 'FAKE_CONFIRM', decidedBy: 'Nodira Karimova' };
  return [
    { ...fraud, kind: 'SALE', amount: 15_000 },
    { ...fraud, kind: 'UPSELL', amount: 10_000 },
    { kind: 'SALE', leadId: '1204', orderId: '90204', amount: 15_000, confirmedAt: new Date(now - 6 * DAY).toISOString(), cancelledAt: new Date(now - 2 * 60 * MINUTE).toISOString(), reason: 'RETURNED', rule: null, decidedBy: null },
  ];
}

/** E2E: bugungi bonuslar (BE-51) — sotuv bonusi yozildi va/yoki bekor qilindi (`null` — bonus yo'q). */
export function setMockOperatorBonus(bonus: MockOperatorBonus | null): void {
  current().bonus = bonus;
}

/**
 * Backend hisobi (lead-stats.service `operatorStats`): davrda yozilganlar minus davrda bekor qilinganlar, turlar
 * bo'yicha. Bekor qilishlar bugun — bugunni o'z ichiga olgan davrga kiradi.
 */
function bonusFields(upsell: { upsellBonus: number; upsellBonusCount: number }, bonus: MockOperatorBonus | null) {
  const list = bonus?.cancellations ?? [];
  const sum = (kind: BonusCancellation['kind']) => list.filter((item) => item.kind === kind).reduce((total, item) => total + item.amount, 0);
  const count = (kind: BonusCancellation['kind']) => list.filter((item) => item.kind === kind).length;
  return {
    upsellBonus: upsell.upsellBonus - sum('UPSELL'),
    upsellBonusCount: upsell.upsellBonusCount - count('UPSELL'),
    upsellBonusCancelled: sum('UPSELL'),
    salesBonus: (bonus?.salesEarned ?? 0) - sum('SALE'),
    salesBonusCount: (bonus?.salesCount ?? 0) - count('SALE'),
    salesBonusCancelled: sum('SALE'),
    bonusCancellations: list,
  };
}

const ADDED_NAMES = ['Sevara', 'Bobur', 'Charos', 'Diyor', 'Gulchehra'];

/**
 * E2E (FE-31 TC1/TC3): operator hozirgina `count` ta yangi lidni tasdiqladi, `upsell` tasi qo'shimcha tovar bilan.
 * Qo'ng'iroqlar ro'yxati, urinishlar va `/operator/stats` («Bugun» va bugunni o'z ichiga olgan davr) backend formulasi
 * bilan qayta hisoblanadi. Qaytaradi — yangi lid id lari.
 */
export function addMockOperatorConfirmations(count: number, upsell = 0): string[] {
  const state = current();
  const base = state.added.confirmed;
  const added = Array.from({ length: count }, (_, index): MockOperatorCall => {
    const number = base + index;
    const leadId = `L-${(1290 + number).toString()}`;
    const endedAt = state.moment - (count - index) * 10_000;
    const seconds = 61 + number * 7;
    const product = ROTATION[number % ROTATION.length];
    return {
      id: mockOperatorCallId(leadId),
      leadId,
      ...OPERATOR,
      customerName: ADDED_NAMES[number % ADDED_NAMES.length],
      channel: 'OFFICE',
      status: 'ENDED',
      requestedAt: new Date(endedAt - seconds * 1000 - 9_000).toISOString(),
      answeredAt: new Date(endedAt - seconds * 1000).toISOString(),
      endedAt: new Date(endedAt).toISOString(),
      durationSeconds: seconds,
      endReason: 'ANSWERED',
      suggestedOutcome: null,
      recording: 'READY',
      attemptId: `A-${mockOperatorCallId(leadId)}`,
      retention: mockCallRetention('READY', new Date(endedAt).toISOString()),
      productId: product.productId,
      productName: product.productName,
      outcome: 'CONFIRMED',
      attemptNumber: 1,
      rejectReason: null,
      nextAttemptAt: null,
    };
  });
  state.calls = [...added.reverse(), ...state.calls];
  state.added = { confirmed: base + count, upsold: state.added.upsold + Math.min(upsell, count) };
  return added.map((call) => call.leadId);
}

/** E2E (FE-31 TC5): bugun faqat eng so'nggi `count` ta qo'ng'iroq qoladi. */
export function keepMockOperatorCalls(count: number): void {
  const state = current();
  const today = tashkentDate(state.moment);
  state.calls = state.calls
    .filter((call) => call.recording !== 'LIVE' && tashkentDate(Date.parse(call.requestedAt)) === today)
    .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
    .slice(0, count);
}

/** Yozuv havolasi (`POST /calls/{id}/recording-link`): shu qo'ng'iroq egasi. */
export function mockOperatorCallOwner(callId: string) {
  const call = current().calls.find((item) => item.id === callId);
  return call ? { id: call.id, leadId: call.leadId, operatorId: call.operatorId, operatorName: call.operatorName, recording: call.recording, seconds: call.durationSeconds ?? 3 } : null;
}

/** Dizayndagi qo'ng'iroq id si (e2e): `OC-L-1262-1` — Murod, bugun 14:21. */
export const mockOperatorCallId = (leadId: string, attempt = 1, old = false) => `${old ? 'OCX' : 'OC'}-${leadId}-${attempt.toString()}`;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Bugungi «Bugun» ko'rsatkichlari — operator.ts dagi `/operator/stats` bilan bir xil (operator-bosh e2e). */
const TODAY_STATS = { attempts: 38, confirmed: 9, approveRate: 41, saleRate: 72, firstCallMedianMinutes: 4, upsellRate: 15, upsellBonus: 20_000, upsellBonusCount: 2, upsellBonusCancelled: 0, salesBonus: 0, salesBonusCount: 0, salesBonusCancelled: 0, bonusCancellations: [] };
/** «Bugun» sanoqlari: 26 lid, 22 yaroqli (9 / 22 = 41%), qo'shimcha tovarli tasdiq — 1. */
const TODAY_COUNTS = { leads: 26, validLeads: 22, upsold: 1 };
/** Bitta upsell tovari bonusi (mock; real summa — admin sozlamasi). */
const UPSELL_ITEM_BONUS = 10_000;
const FIXTURE_OPERATOR = OPERATOR.operatorId;

/** Davrdagi urinishlar (qo'ng'iroqlardan): «Mening qo‘ng‘iroqlarim» qatorlari va «Statistikam» taqsimoti uchun. */
function attemptsOf(from: string | null, to: string | null) {
  return current().calls
    .filter((call) => call.recording !== 'LIVE' && call.outcome)
    .filter((call) => {
      const day = tashkentDate(Date.parse(call.requestedAt));
      return (!from || day >= from) && (!to || day <= to);
    })
    .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
    .map((call) => ({
      at: call.endedAt ?? call.requestedAt,
      leadId: call.leadId,
      customerName: call.customerName,
      productName: call.productName ?? '',
      outcome: call.outcome as LeadOutcome,
      comment: null,
      rejectReason: call.rejectReason,
      nextAttemptAt: call.nextAttemptAt,
      durationSeconds: call.answeredAt ? call.durationSeconds : null,
      call: { id: call.id, startedAt: call.requestedAt, answered: Boolean(call.answeredAt), durationSeconds: call.durationSeconds, recording: call.recording },
    }));
}

const ZERO_STATS = { attempts: 0, confirmed: 0, approveRate: null, saleRate: null, firstCallMedianMinutes: null, upsellRate: null, upsellBonus: 0, upsellBonusCount: 0, upsellBonusCancelled: 0, salesBonus: 0, salesBonusCount: 0, salesBonusCancelled: 0, bonusCancellations: [] };
/** Backend foizi (`Math.round(part * 100 / whole)`). */
const rate = mockPercent;

export const operatorCallsHandlers = [
  /*
   * BE-25 `GET /operator/attempts` — davr (`limit` > 10: «Mening qo‘ng‘iroqlarim» va «Statistikam» 100 tasini so'raydi):
   * dizayn operatorining qo'ng'iroqlaridan. Boshqa so'rovlar (operator-bosh «oxirgi 10 tasi») — operator.ts ga o'tadi.
   */
  http.get(`${API}/operator/attempts`, ({ request, cookies }) => {
    // Backend `operator-leads` controller: OPERATOR_LEAD, SUPERVISOR, SUPERADMIN (FE-32: nazoratchi ish joyi).
    const { actor, denied } = guard(request, cookies, ['OPERATOR_LEAD', 'SUPERVISOR', 'SUPERADMIN']);
    if (denied) return denied;
    const query = new URL(request.url).searchParams;
    const limit = Number(query.get('limit')) || 10;
    if (limit <= 10 || (actor.id !== FIXTURE_OPERATOR && !current().fresh)) return undefined;
    const items = current().fresh ? [] : attemptsOf(query.get('from'), query.get('to'));
    return ok({ items: items.slice(0, Math.min(100, limit)), total: items.length });
  }),

  // BE-25/BE-45/BE-51 `GET /operator/stats` (sotuv bonusi, bekor qilingan bonuslar) + taklif maydonlari (leads, validLeads, delivered, refused).
  http.get(`${API}/operator/stats`, ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, ['OPERATOR_LEAD', 'SUPERVISOR', 'SUPERADMIN']);
    if (denied) return denied;
    const query = new URL(request.url).searchParams;
    const from = query.get('from') ?? '';
    const to = query.get('to') ?? '';
    if (!DATE.test(from)) return invalid('from', 'from YYYY-MM-DD bo‘lishi kerak');
    if (!DATE.test(to)) return invalid('to', 'to YYYY-MM-DD bo‘lishi kerak');
    const today = tashkentDate();
    // BE-89: sifat balli (davrda yozilgan baholar o'rtachasi va soni).
    const quality = mockQualityStats(cookies, actor.id, from, to);
    // Bugungi bonuslar — bugunni o'z ichiga olgan har davrga (backend: davrda yozilgan / bekor qilingan).
    const bonus = from <= today && today <= to ? current().bonus : null;
    // Urinishsiz operator: bonus faqat yetkazish / qaytarish / firibgarlik qarorida yoziladi — urinishsiz kunda ham.
    if (current().fresh) return ok({ ...ZERO_STATS, ...bonusFields({ upsellBonus: 0, upsellBonusCount: 0 }, bonus), leads: 0, validLeads: 0, delivered: 0, refused: 0, ...quality });
    const account = findMockUserById(actor.id);
    if (!account) return undefined;
    const added = actor.id === FIXTURE_OPERATOR && from <= today && today <= to ? current().added : { confirmed: 0, upsold: 0 };
    if (from === today && to === today) {
      if (actor.id !== FIXTURE_OPERATOR) return undefined;
      if (!added.confirmed) return ok({ ...TODAY_STATS, ...bonusFields(TODAY_STATS, bonus), leads: TODAY_COUNTS.leads, validLeads: TODAY_COUNTS.validLeads, delivered: 0, refused: 0, ...quality });
      // Yangi tasdiqlar (TC1/TC3): backend formulasi — tasdiq / yaroqli lid, qo'shimcha tovarli / tasdiq.
      const confirmed = TODAY_STATS.confirmed + added.confirmed;
      const validLeads = TODAY_COUNTS.validLeads + added.confirmed;
      return ok({
        ...TODAY_STATS,
        attempts: TODAY_STATS.attempts + added.confirmed,
        confirmed,
        approveRate: rate(confirmed, validLeads),
        upsellRate: rate(TODAY_COUNTS.upsold + added.upsold, confirmed),
        ...bonusFields({ upsellBonus: TODAY_STATS.upsellBonus + added.upsold * UPSELL_ITEM_BONUS, upsellBonusCount: TODAY_STATS.upsellBonusCount + added.upsold }, bonus),
        leads: TODAY_COUNTS.leads + added.confirmed,
        validLeads,
        delivered: 0,
        refused: 0,
        ...quality,
      });
    }
    const period = periodOf(account, from, to, today);
    const total = { ...period.total, attempts: period.total.attempts + added.confirmed, confirmed: period.total.confirmed + added.confirmed, valid: period.total.valid + added.confirmed };
    const upsold = Math.round(period.total.confirmed * 0.15) + added.upsold;
    return ok({
      attempts: total.attempts,
      confirmed: total.confirmed,
      approveRate: rate(total.confirmed, total.valid),
      saleRate: rate(total.received, total.received + total.refused),
      firstCallMedianMinutes: total.attempts ? total.firstCallMedianMinutes : null,
      upsellRate: rate(upsold, total.confirmed),
      ...bonusFields({ upsellBonus: upsold * UPSELL_ITEM_BONUS, upsellBonusCount: upsold }, bonus),
      leads: total.valid + Math.round(total.valid * 0.18),
      validLeads: total.valid,
      delivered: total.received,
      refused: total.refused,
      ...quality,
    });
  }),

  // Taklif (docs/api-taklif/sahifa-qongiroqlar.md §2): kunlar jadvali — har kun, dam olish kuni ham.
  http.get(`${API}/operator/stats/days`, ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, ['OPERATOR_LEAD']);
    if (denied) return denied;
    const query = new URL(request.url).searchParams;
    const from = query.get('from') ?? '';
    const to = query.get('to') ?? '';
    if (!DATE.test(from) || !DATE.test(to) || from > to) return invalid('from', 'from va to — YYYY-MM-DD, from ≤ to');
    if (Date.parse(to) - Date.parse(from) > 30 * DAY) return invalid('to', 'Davr 31 kungacha');
    const account = findMockUserById(actor.id);
    if (!account) return invalid('operatorId', 'Operator topilmadi');
    const today = tashkentDate();
    const { days } = periodOf(account, from, to, today);
    return ok({
      from,
      to,
      days: days.map((day) => (current().fresh ? { ...day, attempts: 0, confirmed: 0, valid: 0, firstCallMedianMinutes: null, received: 0, refused: 0 } : day)),
    });
  }),

  http.get(`${API}/operator/calls`, ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, ['OPERATOR_LEAD', 'SUPERVISOR', 'SUPERADMIN']);
    if (denied) return denied;
    const url = new URL(request.url);
    const query = url.searchParams;
    const from = query.get('from');
    const to = query.get('to');
    if (from && !DATE.test(from)) return invalid('from', 'from YYYY-MM-DD bo‘lishi kerak');
    if (to && !DATE.test(to)) return invalid('to', 'to YYYY-MM-DD bo‘lishi kerak');
    const answered = query.get('answered');
    if (answered && answered !== 'true' && answered !== 'false') return invalid('answered', 'answered true yoki false');
    const page = Math.max(1, Number(query.get('page')) || 1);
    const limit = Number(query.get('limit') ?? 20);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return invalid('limit', 'limit 1 dan 100 gacha');
    const recording = query.get('recording');
    const result = query.get('result');
    const productId = query.get('productId');
    const search = (query.get('search') ?? '').trim().toLocaleLowerCase('uz');

    // Backend `operatorId` ni o'zi qo'yadi: operator faqat o'zinikini ko'radi.
    const own = current().calls.filter((call) => actor.role !== 'OPERATOR_LEAD' || call.operatorId === actor.id);
    const inPeriod = own.filter((call) => {
      const day = tashkentDate(Date.parse(call.requestedAt));
      return (!from || day >= from) && (!to || day <= to);
    });
    const rows = inPeriod
      .filter((call) => !recording || call.recording === recording)
      .filter((call) => answered === null || (answered === 'true') === Boolean(call.answeredAt))
      .filter((call) => !result || callResultOf(call.outcome ?? call.suggestedOutcome) === result)
      .filter((call) => !productId || call.productId === productId)
      .filter((call) => !search || call.leadId.toLocaleLowerCase('uz').includes(search) || call.leadId.replace('L-', '').includes(search) || call.customerName.toLocaleLowerCase('uz').includes(search))
      .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
    const products = [...new Map(inPeriod.map((call) => [call.productId, { id: call.productId, name: call.productName ?? '' }])).values()]
      .sort((a, b) => a.name.localeCompare(b.name, 'uz'));
    return ok({
      items: rows.slice((page - 1) * limit, page * limit),
      total: rows.length,
      page,
      limit,
      missingRecordings: rows.filter((call) => call.recording === 'MISSING').length,
      facets: { products },
    });
  }),
];
