import { http } from 'msw';
import {
  DISTRIBUTION_MODES,
  GROUP_MEMBERS_MAX,
  GROUP_NAME_MAX,
  GROUP_NAME_MIN,
  GROUP_NOTE_MAX,
  OWN_OPERATOR_MAX,
  SELECTED_MAX,
  type DistributionMode,
  type DistributionModeStats,
  type DistributionOperator,
  type MarketOperator,
  type OperatorGroup,
  type OwnOperator,
  type StreamDistribution,
  type SupervisorDistributionOperator,
  type SupervisorDistributionPage,
} from '../../features/leadDistribution/model/distributionTypes';
import { isUzMobileNumber } from '../../shared/lib/phone';
import { db } from '../db';
import { EMPTY_STATS, MOCK_FALLBACK_MINUTES, MOCK_OPERATOR_STATS } from '../fixtures/leadDistribution';
import { digitsOf, findMockUser, findMockUserById, isIndependentMockOperator } from '../fixtures/users';
import { mockDistribution, mockOperatorAvailability, mockOwnerOf, nextMockSequence, type MockDistributionRow } from '../leadDistributionStore';
import { mockNow } from '../mockClock';
import { MOCK_AFFILIATES, MOCK_OPERATORS } from '../orderStore';
import { API, fail, ok } from '../utils';
import { streamsOf } from './affiliate';
import { mockOperatorState, mockQueueByStream } from './operator';
import { mockIndependentOperatorIds, mockMarketSince } from './operatorMarket';
import { extraFields, guard, rejected } from './staff';

/**
 * Lid taqsimoti (FE-56) — taklif docs/api-taklif/fe-56-lid-taqsimoti.md bo'yicha (backendda hali yo'q, BE-82 / BE-80):
 * - sotuvchi: `GET /affiliate/operators` (katalog), `GET|PUT /affiliate/streams/:id/distribution`,
 *   `GET|POST /affiliate/own-operators`, `DELETE /affiliate/own-operators/:id`;
 * - nazoratchi: `GET /supervisor/distribution`, `GET /supervisor/distribution/operators`,
 *   `GET|POST /supervisor/operator-groups`, `DELETE /supervisor/operator-groups/:id`.
 * Tekshiruvlar backend uslubida: `forbidNonWhitelisted` (ortiqcha maydon — 400), maydon xatolari `details` da, noto'g'ri
 * rol — 403. Mijoz raqami va manzili hech bir javobda yo'q (mezon 2).
 */

const SELLER = ['AFFILIATE'];
const SUPERVISORS = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const iso = (time: number) => new Date(time).toISOString();

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => ({}));
  return typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/** Sahifa so'rovi (`page` ≥ 1, `limit` 1–100) va ruxsat etilgan parametrlar; xato — 400. */
function pageQuery(url: URL, allowed: readonly string[]): { page: number; limit: number } | Response {
  const extra = extraFields(url.searchParams.keys(), allowed);
  if (extra.length) return rejected(extra);
  const errors: Array<{ field: string; error: string }> = [];
  const page = Number(url.searchParams.get('page') ?? 1);
  const limit = Number(url.searchParams.get('limit') ?? 20);
  if (!Number.isInteger(page) || page < 1) errors.push({ field: 'page', error: 'page must not be less than 1' });
  if (!Number.isInteger(limit) || limit < 1) errors.push({ field: 'limit', error: 'limit must not be less than 1' });
  else if (limit > 100) errors.push({ field: 'limit', error: 'limit must not be greater than 100' });
  return errors.length ? rejected(errors) : { page, limit };
}

function paged<T>(items: readonly T[], { page, limit }: { page: number; limit: number }) {
  return { items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit, totalPages: Math.max(1, Math.ceil(items.length / limit)) };
}

const statsOf = (id: string) => MOCK_OPERATOR_STATS[id] ?? EMPTY_STATS;
const nameOf = (id: string) => findMockUserById(id)?.name ?? id;

/** Katalogga kiradi: YaTT operator, bozorda faol (tasdiqlangan, shartnoma amaldagi, chiqmagan) va hech kimning o'z operatori emas. */
const isMarketOperator = (id: string) => isIndependentMockOperator(findMockUserById(id) ?? {});
const inCatalogue = (id: string) => isMarketOperator(id) && mockOperatorAvailability(id) === 'ACTIVE' && mockOwnerOf(id) === null;

function marketView(id: string): MarketOperator {
  const stats = statsOf(id);
  return {
    id, name: nameOf(id), rating: stats.rating, confirmRate: stats.confirmRate, calls30d: stats.calls30d, languages: [...stats.languages], online: stats.online,
    marketSince: mockMarketSince(id) ?? iso(mockNow()),
  };
}

function distributionOperator(id: string): DistributionOperator {
  const stats = statsOf(id);
  return { id, name: nameOf(id), rating: stats.rating, confirmRate: stats.confirmRate, availability: mockOperatorAvailability(id) };
}

function distributionView(streamId: string): StreamDistribution {
  const row = mockDistribution().rows.get(streamId);
  return {
    streamId,
    mode: row?.mode ?? 'ALL',
    operators: (row?.operatorIds ?? []).map(distributionOperator),
    fallbackMinutes: MOCK_FALLBACK_MINUTES,
    updatedAt: row?.updatedAt ?? null,
  };
}

const ownLinksOf = (sellerId: string) => mockDistribution().own.filter((link) => link.sellerId === sellerId);

function ownView(sellerId: string, operatorId: string, addedAt: string): OwnOperator {
  const stats = statsOf(operatorId);
  const account = findMockUserById(operatorId);
  const sellerStreams = new Set(streamsOfSeller(sellerId));
  const streams = [...mockDistribution().rows.values()].filter((row) => row.mode === 'OWN' && sellerStreams.has(row.streamId) && row.operatorIds.includes(operatorId)).length;
  return {
    id: operatorId, name: account?.name ?? operatorId, phoneLast4: digitsOf(account?.phone ?? '').slice(-4), availability: mockOperatorAvailability(operatorId),
    rating: stats.rating, confirmRate: stats.confirmRate, addedAt, streams,
  };
}

/** Sotuvchi sahifalari ID lari (`db.streams` — Jasur T., `db.otherStreams` — Sevara Y.; namuna sahifalar — o'z egasi). */
function streamsOfSeller(sellerId: string): string[] {
  const account = findMockUserById(sellerId);
  const own = account?.role === 'AFFILIATE' ? streamsOf(account).map((stream) => stream.id) : [];
  const extra = [...mockDistribution().rows.values()].filter((row) => row.extra?.sellerId === sellerId).map((row) => row.streamId);
  return [...own, ...extra];
}

// ── Nazoratchi ──

function supervisorOperator(id: string): SupervisorDistributionOperator {
  const staff = MOCK_OPERATORS.find((item) => item.id === id);
  const independent = isMarketOperator(id);
  return {
    id,
    name: findMockUserById(id)?.name ?? staff?.name ?? id,
    kind: independent ? 'INDEPENDENT' : 'STAFF',
    availability: mockOperatorAvailability(id),
    online: independent ? statsOf(id).online : mockOperatorState(id) === 'ONLINE',
  };
}

interface MockPage {
  streamId: string;
  code: string;
  productName: string;
  sellerName: string;
}

/** Hamma sotuvchi sahifalari: Jasur T. va Sevara Y. sahifalari, boshqa sotuvchilar (lidlar ro'yxatidagi kodlar), namuna sahifalar. */
function allPages(): MockPage[] {
  const pages = new Map<string, MockPage>();
  const add = (page: MockPage) => { if (![...pages.values()].some((item) => item.code === page.code)) pages.set(page.streamId, page); };
  for (const stream of db.streams) add({ streamId: stream.id, code: stream.code, productName: stream.productName, sellerName: 'Jasur Toshmatov' });
  for (const stream of db.otherStreams) add({ streamId: stream.id, code: stream.code, productName: stream.productName, sellerName: 'Sevara Yusupova' });
  for (const row of mockDistribution().rows.values()) {
    if (row.extra) add({ streamId: row.streamId, code: row.code, productName: row.extra.productName, sellerName: row.extra.sellerName });
  }
  for (const seller of MOCK_AFFILIATES) {
    for (const code of seller.streams) add({ streamId: `S-${code}`, code, productName: '', sellerName: seller.fullName });
  }
  return [...pages.values()];
}

function waitingOf(page: MockPage, row: MockDistributionRow | undefined, queue: ReturnType<typeof mockQueueByStream>) {
  if (row?.extra) return { waiting: row.extra.waitingLeads, oldestAt: row.extra.waitingLeads ? row.extra.oldestAt : null };
  const entry = queue.get(page.code);
  return { waiting: entry?.waiting ?? 0, oldestAt: entry?.oldestAt ?? null };
}

function candidates(): SupervisorDistributionOperator[] {
  const staff = MOCK_OPERATORS.map((item) => item.id);
  const market = mockIndependentOperatorIds().filter((id) => mockOperatorAvailability(id) === 'ACTIVE');
  return [...new Set([...staff, ...market])].map(supervisorOperator).sort((a, b) => a.name.localeCompare(b.name));
}

function groupView(row: { id: string; name: string; note: string | null; operatorIds: string[]; createdAt: string; createdBy: string }): OperatorGroup {
  return { id: row.id, name: row.name, note: row.note, operators: row.operatorIds.map(supervisorOperator), createdAt: row.createdAt, createdBy: row.createdBy };
}

const MODE_SORT: readonly string[] = ['RATING', 'CONFIRM_RATE', 'CALLS'];
const byNullDesc = (a: number | null, b: number | null) => (b ?? -1) - (a ?? -1);

export const leadDistributionHandlers = [
  // ── Sotuvchi: operatorlar katalogi (taklif §2) ──
  http.get(`${API}/affiliate/operators`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, SELLER);
    if (denied) return denied;
    const url = new URL(request.url);
    const query = pageQuery(url, ['search', 'sort', 'page', 'limit']);
    if (query instanceof Response) return query;
    const sort = url.searchParams.get('sort') ?? 'RATING';
    if (!MODE_SORT.includes(sort)) return rejected([{ field: 'sort', error: `sort must be one of the following values: ${MODE_SORT.join(', ')}` }]);
    const search = (url.searchParams.get('search') ?? '').trim().toLocaleLowerCase();
    const items = mockIndependentOperatorIds()
      .filter(inCatalogue)
      .map(marketView)
      .filter((item) => !search || item.name.toLocaleLowerCase().includes(search))
      .sort((a, b) => (sort === 'CALLS' ? b.calls30d - a.calls30d : sort === 'CONFIRM_RATE' ? byNullDesc(a.confirmRate, b.confirmRate) : byNullDesc(a.rating, b.rating)) || a.name.localeCompare(b.name));
    return ok(paged(items, query));
  }),

  // ── Sahifa taqsimoti (taklif §3) ──
  http.get(`${API}/affiliate/streams/:id/distribution`, ({ request, cookies, params }) => {
    const { denied, actor } = guard(request, cookies, SELLER);
    if (denied) return denied;
    const stream = streamsOf(actor).find((item) => item.id === params.id);
    if (!stream) return fail(404, 'NOT_FOUND', 'Sahifa bu sotuvchiniki emas');
    return ok(distributionView(stream.id));
  }),

  http.put(`${API}/affiliate/streams/:id/distribution`, async ({ request, cookies, params }) => {
    const { denied, actor } = guard(request, cookies, SELLER);
    if (denied) return denied;
    const body = await bodyOf(request);
    const mode = body.mode;
    const ids = body.operatorIds;
    const problems = [
      ...((DISTRIBUTION_MODES as readonly unknown[]).includes(mode) ? [] : [{ field: 'mode', error: `mode must be one of the following values: ${DISTRIBUTION_MODES.join(', ')}` }]),
      ...(Array.isArray(ids) && ids.every((id) => typeof id === 'string') ? [] : [{ field: 'operatorIds', error: 'each value in operatorIds must be a string' }]),
      ...(Array.isArray(ids) && new Set(ids).size !== ids.length ? [{ field: 'operatorIds', error: "All operatorIds's elements must be unique" }] : []),
      ...extraFields(Object.keys(body), ['mode', 'operatorIds']),
    ];
    if (!problems.length) {
      const list = ids as string[];
      if (mode === 'ALL' && list.length) problems.push({ field: 'operatorIds', error: 'operatorIds must be empty when mode is ALL' });
      if (mode !== 'ALL' && !list.length) problems.push({ field: 'operatorIds', error: 'operatorIds must contain at least 1 elements' });
      if (mode === 'SELECTED' && list.length > SELECTED_MAX) problems.push({ field: 'operatorIds', error: `operatorIds must contain no more than ${SELECTED_MAX.toString()} elements` });
    }
    if (problems.length) return rejected(problems);
    const stream = streamsOf(actor).find((item) => item.id === params.id);
    if (!stream) return fail(404, 'NOT_FOUND', 'Sahifa bu sotuvchiniki emas');
    if (stream.status === 'STOPPED') return fail(409, 'STREAM_STOPPED', 'Sahifa to‘xtatilgan — taqsimotni o‘zgartirib bo‘lmaydi');
    const list = ids as string[];
    const chosen = mode as DistributionMode;
    if (chosen === 'OWN') {
      const own = new Set(ownLinksOf(actor.id).map((link) => link.operatorId));
      const foreign = list.filter((id) => !own.has(id));
      if (foreign.length) {
        return fail(400, 'OPERATOR_NOT_OWN', 'Faqat o‘z operatoringizni tanlash mumkin', undefined, { details: foreign.map((id) => ({ field: 'operatorIds', error: `${id} sizning operatoringiz emas` })) });
      }
    }
    const idle = list.filter((id) => (chosen === 'SELECTED' ? !inCatalogue(id) : mockOperatorAvailability(id) !== 'ACTIVE'));
    if (idle.length) {
      return fail(400, 'OPERATOR_NOT_AVAILABLE', 'Tanlangan operator bozorda faol emas', undefined, { details: idle.map((id) => ({ field: 'operatorIds', error: `${nameOf(id)} lid ololmaydi` })) });
    }
    const rows = mockDistribution().rows;
    if (chosen === 'ALL') rows.delete(stream.id);
    else rows.set(stream.id, { streamId: stream.id, code: stream.code, mode: chosen, operatorIds: [...list], updatedAt: iso(mockNow()), extra: null });
    return ok(distributionView(stream.id));
  }),

  // ── O'z operatorlari (taklif §4) ──
  http.get(`${API}/affiliate/own-operators`, ({ request, cookies }) => {
    const { denied, actor } = guard(request, cookies, SELLER);
    if (denied) return denied;
    return ok({ items: ownLinksOf(actor.id).map((link) => ownView(actor.id, link.operatorId, link.addedAt)) });
  }),

  http.post(`${API}/affiliate/own-operators`, async ({ request, cookies }) => {
    const { denied, actor } = guard(request, cookies, SELLER);
    if (denied) return denied;
    const body = await bodyOf(request);
    const phone = typeof body.phone === 'string' ? body.phone.replace(/[\s-]/g, '') : '';
    const problems = [
      ...(/^\+998\d{9}$/.test(phone) && isUzMobileNumber(phone.slice(4)) ? [] : [{ field: 'phone', error: 'phone must be a valid phone number' }]),
      ...extraFields(Object.keys(body), ['phone']),
    ];
    if (problems.length) return rejected(problems);
    const account = findMockUser(phone);
    if (!account || account.role !== 'OPERATOR_LEAD') return fail(404, 'OPERATOR_NOT_FOUND', 'Bu raqam bilan operator ro‘yxatdan o‘tmagan');
    if (!isIndependentMockOperator(account)) return fail(409, 'OPERATOR_IS_STAFF', 'Platforma shtatidagi operatorni o‘z operatoringiz qilib bo‘lmaydi');
    const owner = mockOwnerOf(account.id);
    if (owner === actor.id) return fail(409, 'OPERATOR_ALREADY_ADDED', 'Bu operator ro‘yxatingizda bor');
    if (owner) return fail(409, 'OPERATOR_TAKEN', 'Bu operator boshqa sotuvchiga biriktirilgan');
    if (ownLinksOf(actor.id).length >= OWN_OPERATOR_MAX) return fail(409, 'OWN_OPERATOR_LIMIT', `Ko‘pi bilan ${OWN_OPERATOR_MAX.toString()} ta o‘z operatori`);
    const link = { sellerId: actor.id, operatorId: account.id, addedAt: iso(mockNow()) };
    mockDistribution().own.push(link);
    return ok(ownView(actor.id, account.id, link.addedAt), 201);
  }),

  http.delete(`${API}/affiliate/own-operators/:id`, ({ request, cookies, params }) => {
    const { denied, actor } = guard(request, cookies, SELLER);
    if (denied) return denied;
    const store = mockDistribution();
    const index = store.own.findIndex((link) => link.sellerId === actor.id && link.operatorId === params.id);
    if (index < 0) return fail(404, 'NOT_FOUND', 'Operator ro‘yxatingizda yo‘q');
    store.own.splice(index, 1);
    // O'z operatori rejimidagi sahifalardan chiqariladi; operator qolmasa — sahifa umumiy navbatga qaytadi.
    let streamsReset = 0;
    for (const streamId of streamsOfSeller(actor.id)) {
      const row = store.rows.get(streamId);
      if (!row || row.mode !== 'OWN' || !row.operatorIds.includes(String(params.id))) continue;
      row.operatorIds = row.operatorIds.filter((id) => id !== params.id);
      row.updatedAt = iso(mockNow());
      if (!row.operatorIds.length) {
        store.rows.delete(streamId);
        streamsReset += 1;
      }
    }
    return ok({ removed: true, streamsReset });
  }),

  // ── Nazoratchi (taklif §6–§7) ──
  http.get(`${API}/supervisor/distribution/operators`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, SUPERVISORS);
    if (denied) return denied;
    return ok({ items: candidates() });
  }),

  http.get(`${API}/supervisor/distribution`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, SUPERVISORS);
    if (denied) return denied;
    const url = new URL(request.url);
    const query = pageQuery(url, ['mode', 'page', 'limit']);
    if (query instanceof Response) return query;
    const mode = url.searchParams.get('mode');
    if (mode !== null && mode !== 'SELECTED' && mode !== 'OWN') return rejected([{ field: 'mode', error: 'mode must be one of the following values: SELECTED, OWN' }]);
    const queue = mockQueueByStream();
    const rows = mockDistribution().rows;
    const pages = allPages().map((page) => ({ page, row: rows.get(page.streamId) ?? [...rows.values()].find((row) => row.code === page.code) }));
    const modes: DistributionModeStats[] = DISTRIBUTION_MODES.map((item) => {
      const inMode = pages.filter(({ row }) => (row?.mode ?? 'ALL') === item);
      return {
        mode: item,
        pages: inMode.length,
        waitingLeads: inMode.reduce((total, { page, row }) => total + waitingOf(page, row, queue).waiting, 0),
        operators: item === 'ALL' ? null : new Set(inMode.flatMap(({ row }) => row?.operatorIds ?? [])).size,
      };
    });
    const items: SupervisorDistributionPage[] = pages
      .filter((entry): entry is { page: MockPage; row: MockDistributionRow } => Boolean(entry.row) && (!mode || entry.row?.mode === mode))
      .map(({ page, row }) => {
        const waiting = waitingOf(page, row, queue);
        return {
          streamId: row.streamId, code: row.code, productName: page.productName, sellerName: page.sellerName, mode: row.mode,
          operators: row.operatorIds.map(supervisorOperator), waitingLeads: waiting.waiting, oldestWaitingAt: waiting.oldestAt, updatedAt: row.updatedAt,
        };
      })
      .sort((a, b) => b.waitingLeads - a.waitingLeads || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return ok({ fallbackMinutes: MOCK_FALLBACK_MINUTES, modes, ...paged(items, query) });
  }),

  http.get(`${API}/supervisor/operator-groups`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, SUPERVISORS);
    if (denied) return denied;
    return ok({ items: [...mockDistribution().groups].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(groupView) });
  }),

  http.post(`${API}/supervisor/operator-groups`, async ({ request, cookies }) => {
    const { denied, actor } = guard(request, cookies, ['SUPERVISOR']);
    if (denied) return denied;
    const body = await bodyOf(request);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const note = typeof body.note === 'string' ? body.note.trim() : body.note === null || body.note === undefined ? null : undefined;
    const ids = body.operatorIds;
    const allowed = new Set(candidates().map((item) => item.id));
    const problems = [
      ...(name.length >= GROUP_NAME_MIN ? [] : [{ field: 'name', error: `name must be longer than or equal to ${GROUP_NAME_MIN.toString()} characters` }]),
      ...(name.length > GROUP_NAME_MAX ? [{ field: 'name', error: `name must be shorter than or equal to ${GROUP_NAME_MAX.toString()} characters` }] : []),
      ...(note === undefined ? [{ field: 'note', error: 'note must be a string' }] : note && note.length > GROUP_NOTE_MAX ? [{ field: 'note', error: `note must be shorter than or equal to ${GROUP_NOTE_MAX.toString()} characters` }] : []),
      ...(Array.isArray(ids) && ids.length >= 1 ? [] : [{ field: 'operatorIds', error: 'operatorIds must contain at least 1 elements' }]),
      ...(Array.isArray(ids) && ids.length > GROUP_MEMBERS_MAX ? [{ field: 'operatorIds', error: `operatorIds must contain no more than ${GROUP_MEMBERS_MAX.toString()} elements` }] : []),
      ...(Array.isArray(ids) && new Set(ids).size !== ids.length ? [{ field: 'operatorIds', error: "All operatorIds's elements must be unique" }] : []),
      ...(Array.isArray(ids) ? ids.filter((id) => typeof id !== 'string' || !allowed.has(id)).map((id) => ({ field: 'operatorIds', error: `${String(id)} faol operator emas` })) : []),
      ...extraFields(Object.keys(body), ['name', 'note', 'operatorIds']),
    ];
    if (problems.length) return rejected(problems);
    const store = mockDistribution();
    if (store.groups.some((group) => group.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return fail(409, 'GROUP_NAME_TAKEN', 'Bu nomli guruh bor');
    const row = { id: `G-${(100 + nextMockSequence()).toString()}`, name, note: note || null, operatorIds: [...(ids as string[])], createdAt: iso(mockNow()), createdBy: actor.name };
    store.groups.unshift(row);
    return ok(groupView(row), 201);
  }),

  http.delete(`${API}/supervisor/operator-groups/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies, ['SUPERVISOR']);
    if (denied) return denied;
    const store = mockDistribution();
    const index = store.groups.findIndex((group) => group.id === params.id);
    if (index < 0) return fail(404, 'NOT_FOUND', 'Guruh topilmadi');
    store.groups.splice(index, 1);
    return ok({ deleted: true });
  }),
];
