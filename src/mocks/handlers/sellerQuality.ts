import { delay, http, type HttpHandler } from 'msw';
import type { FraudAction } from '../../features/adminFraud/model/fraudTypes';
import { maskPhones } from '../../features/sellerQuality/lib/sellerQualityLogic';
import type {
  SellerFeeHold,
  SellerFeeHolds,
  SellerMeasure,
  SellerMeasureAction,
  SellerMeasureStatus,
  SellerQuality,
  SellerQualityRow,
  SellerStage,
} from '../../features/sellerQuality/model/sellerQualityTypes';
import { FRAUD_LEADS, FRAUD_STREAMS } from '../fixtures/fraud';
import type { MockAccount } from '../fixtures/users';
import { addDays, API, fail, ok, pageOf, tashkentDate } from '../utils';
import { mockStreamStats, streamsOf } from './affiliate';
import { currentMockUser } from './auth';
import { mockFraudSnapshot } from './fraud';
import { mockFraudSettingValue } from './fraudSettings';

/**
 * Sotuvchi «Sifat va choralar» (FE-46) — taklif endpointlari (docs/api-taklif/fe-46-sifat-choralar.md):
 * `GET /affiliate/fraud/measures`, `/fee-holds`, `/quality`. Faqat AFFILIATE (boshqasi 403), sotuvchi sessiyadan — so'rovda
 * sotuvchi ID si yo'q (TC6: boshqa sotuvchining choralari ko'rinmaydi). Manba — FE-21 firibgarlik ombori (`fraud.ts`):
 * admin qarori shu zahoti shu yerda ko'rinadi.
 *
 * Cookie `mockSellerQuality`: `missing` — uchala endpoint 404 (hozirgi backend: sifat jadvali /affiliate/stats dan),
 * `slow` — javob kelmaydi (yuklanish), `error` — 500.
 */
const BASE = `${API}/affiliate/fraud`;
const SELLER_ACTIONS: readonly SellerMeasureAction[] = ['WARN', 'STOP_STREAM', 'HOLD_FEE', 'RELEASE_FEE', 'BLOCK_AFFILIATE'];
/** Keyingi qadam — ogohlantirish «Bajarildi» bo'ladi. */
const ESCALATIONS: readonly string[] = ['STOP_STREAM', 'HOLD_FEE', 'BLOCK_AFFILIATE'];
const DAY = 86_400_000;

type Cookies = Record<string, string>;

/**
 * Taklif chorasi «Kreativ o‘chirildi» (FraudActionType da yo'q): Bobur Y. — aldovli reklama, bloklash bilan bir vaqtda
 * (sotuvchi-sifat-choralar.holatlar «4. Kreativ o‘chirilgan, bloklangan»).
 */
function creativeMeasures(blockAt: string | undefined): SellerMeasure[] {
  if (!blockAt) return [];
  return [{
    id: '5', incidentId: '6', action: 'REMOVE_CREATIVE', rule: 'MISLEADING_AD', streamId: '505', streamCode: 'r4k8mn', productName: 'Massaj yostig‘i',
    leadId: null, creativeName: 'reels-kafolat.mp4', reason: 'Aldovli reklama: «100% kafolat, pulni qaytaramiz» — mahsulot kartasida bunday shart yo‘q',
    evidence: {}, status: 'ACTIVE', by: 'ADMIN', createdAt: blockAt, endedAt: null,
  }];
}

function guard(request: Request, cookies: Cookies): { denied: Response; user: null } | { denied: null; user: MockAccount } {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (user.role !== 'AFFILIATE') return { denied: fail(403, 'FORBIDDEN', 'Bu bo‘lim sotuvchi uchun'), user: null };
  return { denied: null, user };
}

async function scenario(cookies: Cookies): Promise<Response | null> {
  const value = cookies.mockSellerQuality;
  if (value === 'slow') await delay('infinite');
  if (value === 'missing') return fail(404, 'NOT_FOUND', 'Cannot GET');
  if (value === 'error') return fail(500, 'INTERNAL_ERROR', 'Server javob bermadi');
  return null;
}

/** Dalil: faqat sonlar va vaqt (ip, izoh, telefon, chegaralar — yo'q). */
function numericEvidence(evidence: Record<string, unknown> | undefined): Record<string, unknown> {
  return Object.fromEntries(Object.entries(evidence ?? {}).filter(([key, value]) => typeof value === 'number' || ((key === 'from' || key === 'to') && typeof value === 'string')));
}

function streamOf(action: FraudAction, incidentStream: string | null): string | null {
  if (action.action === 'BLOCK_AFFILIATE') return null;
  if (action.targetType === 'STREAM') return action.target;
  if (action.targetType === 'LEAD') return FRAUD_LEADS[action.target] ?? incidentStream;
  return incidentStream;
}

/** Sotuvchining choralari — backend `fraud_action` dan (taklif §1 qoidalari). */
function measuresOf(userId: string): { items: SellerMeasure[]; stage: SellerStage } {
  const { store } = mockFraudSnapshot();
  const own = store.actions.filter((action) => action.affiliateId === userId && (SELLER_ACTIONS as readonly string[]).includes(action.action));
  const time = (iso: string) => Date.parse(iso);
  const items = own.map((action): SellerMeasure => {
    const incident = store.incidents.find((item) => item.id === action.incidentId);
    const streamId = streamOf(action, incident?.streamId ?? null);
    const stream = streamId ? FRAUD_STREAMS[streamId] : undefined;
    const leadId = action.targetType === 'LEAD' ? action.target : null;
    let status: SellerMeasureStatus = 'ACTIVE';
    let endedAt: string | null = null;
    if (action.action === 'WARN') {
      const next = own.filter((item) => ESCALATIONS.includes(item.action) && time(item.createdAt) >= time(action.createdAt) && item.id !== action.id)
        .sort((a, b) => time(a.createdAt) - time(b.createdAt))[0];
      if (next) [status, endedAt] = ['DONE', next.createdAt];
    } else if (action.action === 'HOLD_FEE') {
      const hold = store.holds.find((item) => item.leadId === leadId);
      if (hold && hold.status !== 'HELD') [status, endedAt] = ['ENDED', hold.decidedAt];
    } else if (action.action === 'RELEASE_FEE') {
      [status, endedAt] = ['ENDED', action.createdAt];
    }
    const decision = action.action === 'WARN' || action.action === 'STOP_STREAM';
    return {
      id: action.id,
      incidentId: action.incidentId,
      action: action.action as SellerMeasureAction,
      rule: action.rule ?? incident?.rule ?? null,
      streamId,
      streamCode: stream?.code ?? null,
      productName: stream?.product ?? null,
      leadId,
      creativeName: null,
      reason: maskPhones(action.reason),
      evidence: numericEvidence(decision && incident ? incident.evidence : action.evidence),
      status,
      by: action.actorId ? 'ADMIN' : 'SYSTEM',
      createdAt: action.createdAt,
      endedAt,
    };
  });
  const blockAt = own.find((action) => action.action === 'BLOCK_AFFILIATE' && action.rule === 'MISLEADING_AD')?.createdAt;
  const all = [...items, ...creativeMeasures(blockAt)].sort((a, b) => time(b.createdAt) - time(a.createdAt) || Number(b.id) - Number(a.id));
  const step = (action: SellerMeasureAction): SellerStage => (action === 'BLOCK_AFFILIATE' ? 3 : action === 'HOLD_FEE' ? 2 : action === 'RELEASE_FEE' ? 0 : 1);
  const stage = all.filter((item) => item.status === 'ACTIVE').reduce<SellerStage>((top, item) => Math.max(top, step(item.action)) as SellerStage, 0);
  return { items: all, stage };
}

function holdsOf(userId: string): SellerFeeHolds {
  const { store } = mockFraudSnapshot();
  const items = store.holds
    .filter((hold) => hold.affiliateId === userId)
    .sort((a, b) => Date.parse(b.heldAt) - Date.parse(a.heldAt))
    .map((hold): SellerFeeHold => ({
      leadId: hold.leadId, streamCode: hold.streamCode ?? null, productName: hold.productName ?? null, rule: hold.rule, status: hold.status,
      amount: hold.amount, delivered: hold.delivered, heldAt: hold.heldAt, decidedAt: hold.decidedAt,
      decidedVia: hold.decidedVia,
    }));
  const held = items.filter((hold) => hold.status === 'HELD');
  return {
    items: items.slice(0, 50),
    heldAmount: held.reduce((sum, hold) => sum + (hold.amount ?? 0), 0),
    heldCount: held.length,
    maxDays: mockFraudSettingValue('fee_hold_max_days') ?? 30,
  };
}

/** Firibgarlik namunasidagi sahifalar: tizim tekshiruvi sonlari (64 lid, yaroqli 34, tasdiq 7 — hodisa #12 dalili). */
const CHECK_COUNTS: Record<string, Pick<SellerQualityRow, 'leads' | 'valid' | 'confirmed' | 'delivered' | 'refused'>> = {
  '501': { leads: 64, valid: 34, confirmed: 7, delivered: 0, refused: 0 },
  '502': { leads: 23, valid: 20, confirmed: 9, delivered: 3, refused: 1 },
  '503': { leads: 41, valid: 36, confirmed: 14, delivered: 5, refused: 2 },
  '504': { leads: 0, valid: 0, confirmed: 0, delivered: 0, refused: 0 },
  '505': { leads: 12, valid: 7, confirmed: 2, delivered: 0, refused: 1 },
};

function qualityOf(user: MockAccount, cookies: Cookies): SellerQuality {
  const { store, now, lastCheckAt } = mockFraudSnapshot();
  const thresholds = {
    minLeads: mockFraudSettingValue('quality_min_leads') ?? 50,
    validPercent: mockFraudSettingValue('quality_min_valid_percent') ?? 60,
    confirmPercent: mockFraudSettingValue('quality_min_confirm_percent') ?? 25,
    windowDays: mockFraudSettingValue('quality_window_days') ?? 7,
    feeHoldMaxDays: mockFraudSettingValue('fee_hold_max_days') ?? 30,
  };
  const windowStart = now - thresholds.windowDays * DAY;
  const hour = now - (now % 3_600_000);
  const base = { lastCheckAt, nextCheckAt: new Date(hour + 3_600_000).toISOString(), thresholds };
  const fraudStreams = Object.entries(FRAUD_STREAMS).filter(([, stream]) => stream.affiliateId === user.id);
  if (fraudStreams.length) {
    const blocked = store.actions.some((action) => action.action === 'BLOCK_AFFILIATE' && action.affiliateId === user.id);
    const items = fraudStreams.map(([id, stream]): SellerQualityRow => {
      // O'lchov boshi: oxirgi ogohlantirishdan keyin faqat yangi trafik (7 kun ichida bo'lsa).
      const warnAt = store.actions.filter((action) => action.action === 'WARN' && action.targetType === 'STREAM' && action.target === id)
        .map((action) => Date.parse(action.createdAt)).sort((a, b) => b - a)[0];
      const since = warnAt !== undefined && warnAt > windowStart ? 'DECISION' : 'WINDOW';
      const stopped = blocked || store.actions.some((action) => action.action === 'STOP_STREAM' && action.targetType === 'STREAM' && action.target === id);
      return {
        streamId: id, code: stream.code, productName: stream.product, status: stopped ? 'STOPPED' : 'ACTIVE',
        createdAt: new Date(now - 40 * DAY).toISOString(), from: new Date(since === 'DECISION' ? warnAt : windowStart).toISOString(), since,
        ...CHECK_COUNTS[id],
      };
    });
    return { ...base, items };
  }
  // Boshqa sotuvchilar: sonlar «Statistika» (BE-28 mocki) bilan bir xil — oxirgi 7 Toshkent kuni.
  const to = tashkentDate(now);
  const from = addDays(to, -(thresholds.windowDays - 1));
  const rows = mockStreamStats(user, cookies, from, to);
  const items = streamsOf(user).map((stream): SellerQualityRow => {
    const row = rows.find((item) => item.key === stream.code);
    return {
      streamId: stream.id, code: stream.code, productName: stream.productName, status: stream.status, createdAt: stream.createdAt,
      from: new Date(`${from}T00:00:00+05:00`).toISOString(), since: 'WINDOW',
      leads: row?.leads ?? 0, valid: row?.validLeads ?? 0, confirmed: row?.confirmed ?? 0, delivered: row?.delivered ?? 0, refused: row?.refused ?? 0,
    };
  });
  return { ...base, items };
}

export const sellerQualityHandlers: HttpHandler[] = [
  http.get(`${BASE}/measures`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const failure = await scenario(cookies);
    if (failure) return failure;
    const url = new URL(request.url);
    const limit = url.searchParams.get('limit');
    if (limit !== null && (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 100)) {
      return fail(400, 'VALIDATION_ERROR', 'limit must not be greater than 100', undefined, { details: [{ field: 'limit', error: 'limit 1–100' }] });
    }
    const { items, stage } = measuresOf(user.id);
    return ok({ ...pageOf(items, url, 50), stage });
  }),

  http.get(`${BASE}/fee-holds`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const failure = await scenario(cookies);
    if (failure) return failure;
    return ok(holdsOf(user.id));
  }),

  http.get(`${BASE}/quality`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const failure = await scenario(cookies);
    if (failure) return failure;
    return ok(qualityOf(user, cookies));
  }),
];
