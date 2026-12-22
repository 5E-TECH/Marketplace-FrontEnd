import { http } from 'msw';
import {
  DISTRIBUTION_MODES,
  GROUP_MEMBERS_MAX,
  GROUP_NAME_MAX,
  GROUP_NAME_MIN,
  GROUP_NOTE_MAX,
  SELECTED_MAX,
  type DistributionModeStats,
  type OperatorGroup,
  type StreamDistribution,
  type SupervisorDistributionOperator,
  type SupervisorDistributionPage,
} from '../../features/leadDistribution/model/distributionTypes';
import { db } from '../db';
import { allMockAccounts, findMockUserById, type MockAccount } from '../fixtures/users';
import {
  isActiveMockOperator,
  mockDistribution,
  mockDistributionCandidates,
  mockOperatorName,
  mockOwnerOf,
  nextMockSequence,
  type MockDistributionRow,
} from '../leadDistributionStore';
import { mockNow } from '../mockClock';
import { MOCK_AFFILIATES } from '../orderStore';
import { API, fail, ok } from '../utils';
import { streamsOf } from './affiliate';
import { mockOperatorState, mockQueueByStream } from './operator';
import { extraFields, guard, rejected } from './staff';

/**
 * Lid taqsimoti (FE-56).
 * - Sotuvchi — backend BE-82 (`lead-distribution`) javoblari va xatolari: `GET /affiliate/distribution-operators`,
 *   `GET|PUT /affiliate/streams/:id/distribution`. Rol — faqat AFFILIATE (boshqasi 403), begona sahifa — 404
 *   «Sahifa topilmadi», `ValidationPipe` (`forbidNonWhitelisted`) va servis xatolari — 400 `VALIDATION_ERROR`
 *   (`message` massiv, `details[].field`). Farq: mock ID lari `U-0003` ko'rinishida (backendda — son), shuning uchun
 *   `operatorIds` tekshiruvi `U-` prefiksini ham qabul qiladi.
 * - Nazoratchi — taklif (backendda yo'q, docs/api-taklif/fe-56-lid-taqsimoti.md §6–§7): `GET /supervisor/distribution`,
 *   `GET /supervisor/distribution/operators`, `GET|POST /supervisor/operator-groups`, `DELETE /supervisor/operator-groups/:id`.
 * Mijoz raqami va manzili hech bir javobda yo'q (mezon 2).
 */

const SELLER = ['AFFILIATE'];
const SUPERVISORS = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const iso = (time: number) => new Date(time).toISOString();
const MODE_ERROR = `mode must be one of the following values: ${DISTRIBUTION_MODES.join(', ')}`;
const ID_ERROR = 'id musbat son bo‘lishi kerak';
const MOCK_ID = /^(U-\d+|[1-9]\d*)$/;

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

/** `StreamDistributionDto`: SELECTED — tanlanganlar (bloklangani ham), boshqa rejimda — bo'sh. */
function distributionView(streamId: string, sellerId: string): StreamDistribution {
  const { rows, settings } = mockDistribution();
  const row = rows.get(streamId);
  return {
    streamId,
    mode: row?.mode ?? 'ALL',
    operators: row?.mode === 'SELECTED' ? row.operatorIds.map((id) => ({ id, name: mockOperatorName(id), own: mockOwnerOf(id) === sellerId })) : [],
    fallbackMinutes: settings.selectedFallbackMinutes,
    ownModeEnabled: settings.ownModeEnabled,
  };
}

const sellerStream = (actor: MockAccount, id: string) => streamsOf(actor).find((item) => item.id === id) ?? null;
const notFound = () => fail(404, 'NOT_FOUND', 'Sahifa topilmadi');

/** `UpdateStreamDistributionDto` (class-validator): rejim, massiv, 20 dan ko'p emas, takrorsiz, musbat son ID lar. */
function dtoProblems(body: Record<string, unknown>): Array<{ field: string; error: string }> {
  const problems = [...extraFields(Object.keys(body), ['mode', 'operatorIds'])];
  if (!(DISTRIBUTION_MODES as readonly unknown[]).includes(body.mode)) problems.push({ field: 'mode', error: MODE_ERROR });
  const ids = body.operatorIds;
  if (ids === undefined || ids === null) return problems;
  if (!Array.isArray(ids)) return [...problems, { field: 'operatorIds', error: 'operatorIds must be an array' }];
  if (ids.length > SELECTED_MAX) problems.push({ field: 'operatorIds', error: `operatorIds must contain no more than ${SELECTED_MAX.toString()} elements` });
  if (new Set(ids).size !== ids.length) problems.push({ field: 'operatorIds', error: "All operatorIds's elements must be unique" });
  if (ids.some((id) => typeof id !== 'string' || !MOCK_ID.test(id))) problems.push({ field: 'operatorIds', error: 'operatorIds musbat son bo‘lishi kerak' });
  return problems;
}

/** Servis tekshiruvlari (backend matnlari). */
function ruleProblem(actor: MockAccount, mode: string, ids: string[]): { field: string; error: string } | null {
  const { settings, own } = mockDistribution();
  if (mode === 'SELECTED') {
    if (!ids.length) return { field: 'operatorIds', error: 'operatorIds SELECTED rejimida 1–20 ta operator tanlanadi' };
    // Backend tartibi: avval boshqa sotuvchining o'z operatori, keyin faol emaslar.
    const foreign = ids.filter((id) => {
      const owner = mockOwnerOf(id);
      return owner !== null && owner !== actor.id;
    });
    if (foreign.length) return { field: 'operatorIds', error: `operatorIds boshqa sotuvchining operatori tanlanmaydi: ${foreign.join(', ')}` };
    const inactive = ids.filter((id) => !isActiveMockOperator(findMockUserById(id)));
    if (inactive.length) return { field: 'operatorIds', error: `operatorIds faqat faol operator tanlanadi: ${inactive.join(', ')}` };
    return null;
  }
  if (ids.length) return { field: 'operatorIds', error: 'operatorIds faqat SELECTED rejimida beriladi (ALL — hamma operator, OWN — sotuvchining o‘z operatorlari)' };
  if (mode === 'OWN') {
    if (!settings.ownModeEnabled) return { field: 'mode', error: 'mode OWN (sotuvchining o‘z operatori) hali yoqilmagan (EQ-23)' };
    if (!own.some((link) => link.sellerId === actor.id)) return { field: 'mode', error: 'mode OWN uchun sotuvchining o‘z operatori kerak — hali biriktirilmagan' };
  }
  return null;
}

// ── Nazoratchi (taklif) ──

function supervisorOperator(id: string): SupervisorDistributionOperator {
  return {
    id,
    name: mockOperatorName(id) ?? id,
    availability: isActiveMockOperator(findMockUserById(id)) ? 'ACTIVE' : 'INACTIVE',
    online: mockOperatorState(id) === 'ONLINE',
  };
}

/** Sahifa operatorlari: SELECTED — tanlanganlar, OWN — sotuvchining o'z operatorlari. */
const rowOperatorIds = (row: MockDistributionRow) =>
  row.mode === 'SELECTED' ? row.operatorIds : mockDistribution().own.filter((link) => link.sellerId === row.sellerId).map((link) => link.operatorId);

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

/** Guruhga qo'shiladigan operatorlar: hamma faol operator. */
const candidates = (): SupervisorDistributionOperator[] =>
  allMockAccounts().filter(isActiveMockOperator).map((account) => supervisorOperator(account.id)).sort((a, b) => a.name.localeCompare(b.name));

function groupView(row: { id: string; name: string; note: string | null; operatorIds: string[]; createdAt: string; createdBy: string }): OperatorGroup {
  return { id: row.id, name: row.name, note: row.note, operators: row.operatorIds.map(supervisorOperator), createdAt: row.createdAt, createdBy: row.createdBy };
}

export const leadDistributionHandlers = [
  // ── Sotuvchi (BE-82) ──
  http.get(`${API}/affiliate/distribution-operators`, ({ request, cookies }) => {
    const { denied, actor } = guard(request, cookies, SELLER);
    if (denied) return denied;
    return ok(mockDistributionCandidates(actor.id));
  }),

  http.get(`${API}/affiliate/streams/:id/distribution`, ({ request, cookies, params }) => {
    const { denied, actor } = guard(request, cookies, SELLER);
    if (denied) return denied;
    const id = String(params.id);
    if (!/^[1-9]\d*$/.test(id)) return rejected([{ field: 'id', error: ID_ERROR }]);
    const stream = sellerStream(actor, id);
    if (!stream) return notFound();
    return ok(distributionView(stream.id, actor.id));
  }),

  http.put(`${API}/affiliate/streams/:id/distribution`, async ({ request, cookies, params }) => {
    const { denied, actor } = guard(request, cookies, SELLER);
    if (denied) return denied;
    const id = String(params.id);
    if (!/^[1-9]\d*$/.test(id)) return rejected([{ field: 'id', error: ID_ERROR }]);
    const body = await bodyOf(request);
    const problems = dtoProblems(body);
    if (problems.length) return rejected(problems);
    const stream = sellerStream(actor, id);
    if (!stream) return notFound();
    const mode = body.mode as MockDistributionRow['mode'] | 'ALL';
    const ids = Array.isArray(body.operatorIds) ? (body.operatorIds as string[]) : [];
    const problem = ruleProblem(actor, mode, ids);
    if (problem) return rejected([problem]);
    const rows = mockDistribution().rows;
    if (mode === 'ALL') rows.delete(stream.id);
    else rows.set(stream.id, { streamId: stream.id, code: stream.code, sellerId: actor.id, mode, operatorIds: mode === 'SELECTED' ? [...ids] : [], updatedAt: iso(mockNow()), extra: null });
    return ok(distributionView(stream.id, actor.id));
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
    const { rows, settings } = mockDistribution();
    const pages = allPages().map((page) => ({ page, row: rows.get(page.streamId) ?? [...rows.values()].find((row) => row.code === page.code) }));
    const modes: DistributionModeStats[] = DISTRIBUTION_MODES.map((item) => {
      const inMode = pages.filter(({ row }) => (row?.mode ?? 'ALL') === item);
      return {
        mode: item,
        pages: inMode.length,
        waitingLeads: inMode.reduce((total, { page, row }) => total + waitingOf(page, row, queue).waiting, 0),
        operators: item === 'ALL' ? null : new Set(inMode.flatMap(({ row }) => (row ? rowOperatorIds(row) : []))).size,
      };
    });
    const items: SupervisorDistributionPage[] = pages
      .filter((entry): entry is { page: MockPage; row: MockDistributionRow } => Boolean(entry.row) && (!mode || entry.row?.mode === mode))
      .map(({ page, row }) => {
        const waiting = waitingOf(page, row, queue);
        return {
          streamId: row.streamId, code: row.code, productName: page.productName, sellerName: page.sellerName, mode: row.mode,
          operators: rowOperatorIds(row).map(supervisorOperator), waitingLeads: waiting.waiting, oldestWaitingAt: waiting.oldestAt, updatedAt: row.updatedAt,
        };
      })
      .sort((a, b) => b.waitingLeads - a.waitingLeads || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return ok({ fallbackMinutes: settings.selectedFallbackMinutes, modes, ...paged(items, query) });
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
