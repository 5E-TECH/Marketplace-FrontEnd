import { http } from 'msw';
import type { OrderStatus } from '../../features/orders/model/orderTypes';
import {
  PROBLEM_REASONS, PROBLEM_RULES, type ProblemOrder, type ProblemReason, type ProblemResolution, type ProblemSignal, type ProblemSignalRow,
} from '../../features/problemOrders/model/problemOrderTypes';
import { shortPersonName } from '../../shared/lib/personName';
import { mockNow } from '../mockClock';
import { districtOf, findMockOrder, MOCK_OPERATORS, mockOrderNumericId, onMockOrdersReset, orderStore, type MockOrder } from '../orderStore';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * FE-74: nazoratchi «Muammoli buyurtmalar» (BE-96 `GET /supervisor/problem-orders`, `…/{orderId}/history`,
 * `POST …/{orderId}/resolve`). Ro'yxat backend qoidasi bilan har so'rovda hisoblanadi (`problem-orders.service.ts`):
 *  - «3 kundan ortiq» — joriy holatga o'tgandan (`statusAt`) ≥ 4 × 24 soat; yakuniy holatlar (SETTLED, CANCELLED,
 *    RETURNED_GRADED) hisoblanmaydi; «Hal qilindi» dan keyin sanoq shu holat uchun hal qilingan paytdan qayta boshlanadi;
 *  - «Manzil noto'g'ri» va «Mijoz qayta so'ragan» — signallar (operator belgisi, Elchi «tuman topilmadi», yangi ariza),
 *    faqat ochiq holatlarda (CONFIRMED…IN_TRANSIT) va oxirgi «Hal qilindi» dan keyingilari.
 * Buyurtma ID si backend kabi raqam (`1245`; mock ombordagi `O-1245`), raqami — `L-1245`. Tekshiruv xabarlari va kodlari
 * backend ValidationPipe (whitelist + forbidNonWhitelisted) va `ParseLeadIdPipe` dagidek.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ROLES = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const EXCLUDED: readonly OrderStatus[] = ['SETTLED', 'CANCELLED', 'RETURNED_GRADED'];
const SIGNAL_OPEN: readonly OrderStatus[] = ['CONFIRMED', 'PICKING', 'PACKED', 'HANDED_TO_ELCHI', 'IN_TRANSIT'];
const ID = /^[1-9]\d{0,18}$/;
const REASON_ERROR = `must be one of the following values: ${PROBLEM_REASONS.join(', ')}`;

type SignalReason = Exclude<ProblemReason, 'STALE_STATUS'>;

interface MockSignal extends ProblemSignal {
  seq: number;
  /** Mock ombor kaliti («O-1245»). */
  key: string;
  reason: SignalReason;
  actorName: string | null;
}

interface MockResolution extends ProblemResolution {
  key: string;
  /** «3 kundan ortiq» hal qilinganda — o'sha holatga o'tgan vaqt (backend `status_since`). */
  statusSince: string;
}

interface ProblemState {
  signals: MockSignal[];
  resolutions: MockResolution[];
  seq: number;
}

let state: ProblemState | null = null;
onMockOrdersReset(() => {
  state = null;
});

const iso = (ms: number) => new Date(ms).toISOString();
const operator = (name: string) => MOCK_OPERATORS.find((item) => item.name === name) ?? null;

/**
 * Namuna: L-1245 — operator «manzil noto'g'ri» belgisi (Dilnoza R.); L-1190 — mijoz qayta so'radi (L-1297);
 * L-1235 — ikki marta qayta so'radi (L-1298, L-1300); L-1017 — 12 kundan beri «Yetkazildi», 5 kun oldin bir marta
 * hal qilingan (Nodira K.), yana 4 kundan oshdi.
 */
function createState(): ProblemState {
  const now = mockNow();
  const ago = (minutes: number) => iso(now - minutes * MINUTE);
  const dilnoza = operator('Dilnoza R.');
  let seq = 0;
  const signal = (key: string, reason: SignalReason, source: ProblemSignal['source'], minutesAgo: number, extra: Partial<MockSignal> = {}): MockSignal => ({
    seq: (seq += 1), key, reason, source, at: ago(minutesAgo), note: null, leadId: null, actorId: null, actorName: null, ...extra,
  });
  const signals: MockSignal[] = [
    signal('O-1245', 'ADDRESS_INVALID', 'OPERATOR', 20, {
      note: 'Mijoz «19-mavze» dedi, Elchi bunday mavzeni topmaydi — mo‘ljal kerak', actorId: dilnoza?.id ?? 'U-0003', actorName: 'Dilnoza R.',
    }),
    signal('O-1190', 'CUSTOMER_REASKED', 'LEAD', 90, { leadId: 'L-1297' }),
    signal('O-1235', 'CUSTOMER_REASKED', 'LEAD', 110, { leadId: 'L-1298' }),
    signal('O-1235', 'CUSTOMER_REASKED', 'LEAD', 45, { leadId: 'L-1300' }),
  ];
  const resolutions: MockResolution[] = [];
  const delivered = orderStore().orders.get('O-1017');
  if (delivered) {
    resolutions.push({
      id: '1', key: delivered.id, orderId: mockOrderNumericId(delivered), reason: 'STALE_STATUS', note: 'Elchi bilan gaplashildi — pul o‘tkazmasi navbatda',
      orderStatus: delivered.status, resolvedBy: 'U-1002', resolvedByName: 'Nodira K.', resolvedRole: 'SUPERVISOR', resolvedAt: ago(5 * 1440), statusSince: delivered.statusAt,
    });
  }
  return { signals, resolutions, seq };
}

const problemState = () => (state ??= createState());

/** e2e: yangi signal (masalan, Elchi «tuman topilmadi» yoki yana bir ariza). */
export function addMockProblemSignal(input: { orderKey: string; reason: SignalReason; source: ProblemSignal['source']; at: string; note?: string | null; leadId?: string | null; actorName?: string | null }): void {
  const current = problemState();
  current.seq += 1;
  current.signals.push({
    seq: current.seq, key: input.orderKey, reason: input.reason, source: input.source, at: input.at, note: input.note ?? null, leadId: input.leadId ?? null,
    actorId: input.actorName ? 'U-0003' : null, actorName: input.actorName ?? null,
  });
}

/** e2e: boshqa nazoratchi shu paytda hal qildi (oynadagi «Hal qilindi» — 409 holati). */
export function resolveMockProblem(orderKey: string, reason: ProblemReason, byName = 'Nodira K.'): void {
  const order = orderStore().orders.get(orderKey);
  if (!order) return;
  const current = problemState();
  current.resolutions.push({
    id: String(current.resolutions.length + 1), key: order.id, orderId: mockOrderNumericId(order), reason, note: 'Mijoz bilan gaplashildi', orderStatus: order.status,
    resolvedBy: 'U-1002', resolvedByName: byName, resolvedRole: 'SUPERVISOR', resolvedAt: iso(mockNow()), statusSince: order.statusAt,
  });
}

const lastResolution = (key: string, reason: ProblemReason, statusSince?: string) =>
  problemState().resolutions
    .filter((item) => item.key === key && item.reason === reason && (statusSince === undefined || item.statusSince === statusSince))
    .reduce<number | null>((latest, item) => Math.max(latest ?? 0, Date.parse(item.resolvedAt)), null);

const resolutionDto = (item: MockResolution): ProblemResolution => ({
  id: item.id, orderId: item.orderId, reason: item.reason, note: item.note, orderStatus: item.orderStatus, resolvedBy: item.resolvedBy,
  resolvedByName: item.resolvedByName, resolvedRole: item.resolvedRole, resolvedAt: item.resolvedAt,
});
const signalDto = (item: MockSignal): ProblemSignalRow => ({
  reason: item.reason, source: item.source, at: item.at, note: item.note, leadId: item.leadId, actorId: item.actorId, actorName: item.actorName,
});

const maskPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 4 ? `****${digits.slice(-4)}` : null;
};

interface Row {
  order: MockOrder;
  reason: ProblemReason;
  problemSince: number;
  signal: ProblemSignal;
  signalCount: number;
}

/** Backend `PROBLEM_ROWS`: holat bo'yicha va signal bo'yicha qatorlar. */
function problemRows(now: number): Row[] {
  const rows: Row[] = [];
  for (const order of orderStore().orders.values()) {
    if (EXCLUDED.includes(order.status)) continue;
    const since = Date.parse(order.statusAt);
    const resolved = lastResolution(order.id, 'STALE_STATUS', order.statusAt);
    const start = Math.max(since, resolved ?? since);
    if (start <= now - (PROBLEM_RULES.staleDays + 1) * DAY) {
      rows.push({
        order, reason: 'STALE_STATUS', problemSince: start, signalCount: 1,
        signal: { source: 'STATUS_HISTORY', at: order.statusAt, note: null, leadId: null, actorId: null },
      });
    }
    if (!SIGNAL_OPEN.includes(order.status)) continue;
    for (const reason of ['ADDRESS_INVALID', 'CUSTOMER_REASKED'] as const) {
      const after = lastResolution(order.id, reason);
      const pending = problemState().signals
        .filter((item) => item.key === order.id && item.reason === reason && (after === null || Date.parse(item.at) > after))
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.seq - a.seq);
      const latest = pending[0];
      if (!latest) continue;
      rows.push({
        order, reason, signalCount: pending.length, problemSince: Math.min(...pending.map((item) => Date.parse(item.at))),
        signal: { source: latest.source, at: latest.at, note: latest.note, leadId: latest.leadId, actorId: latest.actorId },
      });
    }
  }
  const id = (row: Row) => BigInt(mockOrderNumericId(row.order));
  return rows.sort((a, b) => a.problemSince - b.problemSince || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0) || a.reason.localeCompare(b.reason));
}

function view(row: Row, now: number): ProblemOrder {
  const { order } = row;
  const orderId = mockOrderNumericId(order);
  return {
    orderId,
    orderNumber: `L-${orderId}`,
    reason: row.reason,
    status: order.status,
    statusSince: order.statusAt,
    daysInStatus: Math.max(0, Math.floor((now - Date.parse(order.statusAt)) / DAY)),
    problemSince: iso(row.problemSince),
    signal: row.signal,
    signalCount: row.signalCount,
    customer: {
      name: order.name,
      phoneMasked: maskPhone(order.phone),
      regionSoato: order.regionSoato || districtOf(order.districtSoato).regionSoato,
      districtSoato: order.districtSoato,
      addressLine: row.reason === 'ADDRESS_INVALID' ? order.addressLine : null,
    },
    leadId: order.leadId,
    source: 'LANDING',
    confirmedById: order.confirmedBy.id,
    createdAt: order.createdAt,
  };
}

const guard = (request: Request, cookies: Record<string, string>) => {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!ROLES.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user };
  return { denied: null, user };
};

/** class-validator xabarlari — backend kabi `message: string[]` va `details: [{field, error}]`. */
const invalid = (messages: string[]) => fail(400, 'VALIDATION_ERROR', '', undefined, {
  message: messages,
  details: messages.map((message) => ({ field: /^property\s+(\S+)\s+/.exec(message)?.[1] ?? /^([A-Za-z_$][\w$]*)\s+/.exec(message)?.[1] ?? '', error: message })),
});

/** `@Type(() => Number) @IsInt() @Min(1) [@Max(100)]` — xabarlar teskari tartibda (Max, Min, IsInt). */
function intErrors(name: string, raw: string | null, max?: number): string[] {
  if (raw === null) return [];
  const value = Number(raw);
  const errors: string[] = [];
  if (max !== undefined && !(value <= max)) errors.push(`${name} must not be greater than ${max}`);
  if (!(value >= 1)) errors.push(`${name} must not be less than 1`);
  if (!Number.isInteger(value)) errors.push(`${name} must be an integer number`);
  return errors;
}

/** `ParseLeadIdPipe`: ID — musbat butun son (aks holda 400, xabar — satr). */
const badId = (id: string) => (ID.test(id) ? null : fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak'));

export const problemOrdersHandlers = [
  http.get(`${API}/supervisor/problem-orders`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const extra = [...new Set(url.searchParams.keys())].filter((key) => !['reason', 'page', 'limit'].includes(key)).map((key) => `property ${key} should not exist`);
    const reasonRaw = url.searchParams.get('reason');
    const errors = [
      ...extra,
      ...(reasonRaw !== null && !(PROBLEM_REASONS as readonly string[]).includes(reasonRaw) ? [`reason ${REASON_ERROR}`] : []),
      ...intErrors('page', url.searchParams.get('page')),
      ...intErrors('limit', url.searchParams.get('limit'), PROBLEM_RULES.maxLimit),
    ];
    if (errors.length) return invalid(errors);
    const reason = reasonRaw as ProblemReason | null;
    const page = Number(url.searchParams.get('page') ?? 1);
    const limit = Number(url.searchParams.get('limit') ?? 20);
    // Avval namuna buyurtmalar (dangasa yaratiladi), keyin soat — aks holda «hozir» ulardan bir necha ms oldin qolib,
    // «12 kun» 11 bo'lib chiqardi.
    orderStore();
    const now = mockNow();
    const rows = problemRows(now);
    const counts = {
      STALE_STATUS: rows.filter((row) => row.reason === 'STALE_STATUS').length,
      ADDRESS_INVALID: rows.filter((row) => row.reason === 'ADDRESS_INVALID').length,
      CUSTOMER_REASKED: rows.filter((row) => row.reason === 'CUSTOMER_REASKED').length,
      orders: new Set(rows.map((row) => row.order.id)).size,
    };
    const selected = reason ? rows.filter((row) => row.reason === reason) : rows;
    const total = reason ? counts[reason] : counts.STALE_STATUS + counts.ADDRESS_INVALID + counts.CUSTOMER_REASKED;
    return ok({
      items: selected.slice((page - 1) * limit, page * limit).map((row) => view(row, now)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      counts,
      asOf: iso(now),
    });
  }),

  http.get(`${API}/supervisor/problem-orders/:orderId/history`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.orderId);
    const wrong = badId(id);
    if (wrong) return wrong;
    const order = findMockOrder(id);
    if (!order) return fail(404, 'NOT_FOUND', `Buyurtma #${id} topilmadi`);
    const current = problemState();
    const resolutions = current.resolutions
      .filter((item) => item.key === order.id)
      .sort((a, b) => Date.parse(b.resolvedAt) - Date.parse(a.resolvedAt))
      .map(resolutionDto);
    const signals = current.signals
      .filter((item) => item.key === order.id)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.seq - a.seq)
      .map(signalDto);
    return ok({ orderId: id, orderNumber: `L-${id}`, status: order.status, resolutions, signals });
  }),

  http.post(`${API}/supervisor/problem-orders/:orderId/resolve`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.orderId);
    const wrong = badId(id);
    if (wrong) return wrong;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const raw = typeof body.note === 'string' ? body.note.trim() : body.note;
    const note = typeof raw === 'string' ? raw : null;
    const noteErrors = [
      ...(note?.includes('\u0000') ? ['note da NUL belgisi bo‘lmasin'] : []),
      ...(note === null || note.length > PROBLEM_RULES.noteMax ? [`note must be shorter than or equal to ${PROBLEM_RULES.noteMax} characters`] : []),
      ...(note === null || note.length < PROBLEM_RULES.noteMin ? ['note izoh majburiy'] : []),
      ...(note === null ? ['note izoh majburiy'] : []),
    ];
    const errors = [
      ...Object.keys(body).filter((key) => !['reason', 'note'].includes(key)).map((key) => `property ${key} should not exist`),
      ...((PROBLEM_REASONS as readonly unknown[]).includes(body.reason) ? [] : [`reason ${REASON_ERROR}`]),
      ...noteErrors,
    ];
    if (errors.length) return invalid(errors);
    const order = findMockOrder(id);
    if (!order) return fail(404, 'NOT_FOUND', `Buyurtma #${id} topilmadi`);
    const reason = body.reason as ProblemReason;
    const now = mockNow();
    if (!problemRows(now).some((row) => row.order.id === order.id && row.reason === reason)) {
      return fail(409, 'INVALID_STATE', 'Buyurtma bu sabab bo‘yicha muammoli ro‘yxatda emas (allaqachon hal qilingan yoki muammo yo‘q)');
    }
    const current = problemState();
    const resolution: MockResolution = {
      id: String(current.resolutions.length + 1), key: order.id, orderId: id, reason, note: note ?? '', orderStatus: order.status, resolvedBy: user.id,
      resolvedByName: shortPersonName(user.name), resolvedRole: user.role, resolvedAt: iso(now), statusSince: order.statusAt,
    };
    current.resolutions.push(resolution);
    return ok(resolutionDto(resolution));
  }),
];
