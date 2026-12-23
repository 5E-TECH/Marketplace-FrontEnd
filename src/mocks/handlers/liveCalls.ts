import { http } from 'msw';
import { MONITOR_MODES, type LiveCall, type LiveCallMonitor, type LiveCallStatus, type MonitorAccess, type MonitorMode } from '../../features/liveCalls/model/liveCallTypes';
import { shortPersonName } from '../../shared/lib/personName';
import { db } from '../db';
import { supervisorProduct, supervisorQueueSeeds } from '../fixtures/supervisorQueue';
import {
  changeMockMonitor,
  endMockMonitorsExcept,
  mockLastMonitorOfActor,
  mockLiveMonitor,
  mockMonitorOfActor,
  mockMonitorOfCall,
  monitorSessionView,
  startMockMonitor,
  stopMockMonitor,
  type MockMonitorRow,
} from '../liveMonitorStore';
import { MOCK_OPERATORS } from '../orderStore';
import { mockActiveCalls, mockOperatorPhone, mockTelephony } from '../telephony';
import { API, fail, ok } from '../utils';
import { mockOperatorLeads, mockQueueOperator } from './operator';
import { extraFields, guard, rejected } from './staff';
import { mockSupervisorCalls } from './supervisor';

/**
 * Jonli qo'ng'iroqlar (FE-67 taklifi — docs/api-taklif/fe-67-jonli-qongiroqlar.md): `GET /supervisor/live-calls` va
 * `POST|PATCH|DELETE /supervisor/live-calls/{callId}/monitor`. Backend qoidasi (NestJS): rol guard → `ParseIntPipe`
 * (`callId`) → `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `mode` — `@IsIn`) → biznes tekshiruvlar (telefoniya,
 * telefon, suhbat holati, band) → audit. Ro'yxat — operatorlarning hozirgi telefoniya bosqichi (`queue-summary`
 * `activity`) va operator ish joyidan boshlangan qo'ng'iroqlar (telefoniya mocki).
 */
const STAFF = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const POSITIVE_ID = /^[1-9]\d{0,18}$/;
/** Tugagan seans shuncha vaqt javobda qoladi — ekran tugash sababini ko'rsatadi. */
const ENDED_VISIBLE_MS = 60_000;
const MODE_ERROR = `mode must be one of the following values: ${MONITOR_MODES.join(', ')}`;
const STATUS_OF: Record<string, LiveCallStatus> = { IN_CALL: 'CONNECTED', RINGING: 'RINGING_CUSTOMER', CONNECTING: 'RINGING_OPERATOR' };

const iso = (at: number) => new Date(at).toISOString();
/** Mijoz raqamining oxirgi 4 raqami — lid raqamidan barqaror (namuna). */
const maskedOf = (leadId: string) => `****${String((Number(leadId.replace(/\D/g, '')) * 7919) % 10_000).padStart(4, '0')}`;

function monitorOf(callId: string): LiveCallMonitor | null {
  const row = mockMonitorOfCall(callId);
  if (!row || row.state === 'ENDED') return null;
  return { sessionId: row.id, supervisorId: row.supervisorId, supervisorName: row.supervisorName, mode: row.mode, state: row.state, since: iso(row.startedAt) };
}

/**
 * Faol qo'ng'iroqlar (backend taklifi: `lead.call` da `ended_at IS NULL`, bir kundan yangi). L-1249 — «Qo‘ng‘iroq
 * yozuvlari» dagi jonli qo'ng'iroq (o'sha ID va vaqt); qolganlari — `98` + lid raqami.
 */
function liveCalls(now: number): LiveCall[] {
  const report = mockSupervisorCalls().filter((call) => call.status === 'CONNECTED' && call.recording === 'LIVE');
  const seeds = supervisorQueueSeeds();
  const fromTeam = MOCK_OPERATORS.flatMap((operator): LiveCall[] => {
    const activity = mockQueueOperator(operator).activity;
    const status = activity?.leadId ? STATUS_OF[activity.kind] : undefined;
    if (!activity?.leadId || !status) return [];
    const leadId = activity.leadId;
    const since = Date.parse(activity.since);
    const known = report.find((call) => call.leadId === leadId && call.operatorId === operator.id);
    const seed = seeds.find((item) => item.id === leadId);
    const phone = mockOperatorPhone(operator.id);
    return [{
      id: known?.id ?? `98${leadId.replace(/\D/g, '')}`,
      leadId,
      operatorId: operator.id,
      operatorName: operator.name,
      customerName: known?.customerName ?? seed?.name ?? '—',
      customerPhoneMasked: maskedOf(leadId),
      productName: known?.productName ?? (seed ? supervisorProduct(seed.product).name : null),
      channel: phone?.kind === 'MOBILE' ? 'APP_BRIDGE' : 'OFFICE',
      status,
      requestedAt: known?.requestedAt ?? iso(status === 'CONNECTED' ? since - 12_000 : since),
      answeredAt: status === 'CONNECTED' ? known?.answeredAt ?? iso(since) : null,
      monitor: null,
    }];
  });
  const leads = mockOperatorLeads();
  const fromDesk = mockActiveCalls().flatMap((call): LiveCall[] => {
    if (call.status === 'ENDED' || call.status === 'FAILED') return [];
    const lead = leads.find((item) => item.id === call.leadId);
    return [{
      id: call.id,
      leadId: call.leadId,
      operatorId: call.operatorId,
      operatorName: call.operatorName,
      customerName: call.customerName,
      customerPhoneMasked: lead?.phoneMasked ?? null,
      productName: lead?.product.name ?? null,
      channel: call.channel,
      status: call.status,
      requestedAt: call.requestedAt,
      answeredAt: call.answeredAt,
      monitor: null,
    }];
  });
  const byId = new Map([...fromTeam, ...fromDesk].map((call) => [call.id, call]));
  // Suhbatdagisi tugasa (ro'yxatda yo'q yoki endi suhbatda emas) — uning seansi `CALL_ENDED`.
  endMockMonitorsExcept(new Set([...byId.values()].filter((call) => call.status === 'CONNECTED').map((call) => call.id)), now);
  return [...byId.values()].map((call) => ({ ...call, monitor: monitorOf(call.id) }));
}

/** Xodim tinglay oladimi: telefoniya ulangan, provayder qo'llaydi, telefon biriktirilgan (BE-15 `lead.operator_phone`). */
function accessOf(actorId: string): MonitorAccess {
  const phone = mockOperatorPhone(actorId);
  const reason = !mockTelephony().configured ? 'TELEPHONY_NOT_CONFIGURED' as const
    : !mockLiveMonitor().supported ? 'MONITOR_UNSUPPORTED' as const
      : !phone ? 'PHONE_MISSING' as const : null;
  return { enabled: reason === null, reason, phone: phone ? { kind: phone.kind, value: phone.value } : null };
}

/** Telefoniya, provayder va telefon — boshlashdan oldin (503 / 409). */
function accessError(actorId: string) {
  const access = accessOf(actorId);
  if (access.reason === 'TELEPHONY_NOT_CONFIGURED') return fail(503, 'TELEPHONY_NOT_CONFIGURED', 'Telefoniya ulanmagan');
  if (access.reason === 'MONITOR_UNSUPPORTED') return fail(503, 'MONITOR_UNSUPPORTED', 'Telefoniya tinglash, shivirlash va qo‘shilishni qo‘llamaydi');
  if (access.reason === 'PHONE_MISSING') return fail(409, 'OPERATOR_PHONE_MISSING', 'Sizga telefon biriktirilmagan — admin ichki raqam yoki mobil raqam kiritadi');
  return null;
}

function auditMonitor(actor: { id: string; name: string; role: string }, action: string, row: MockMonitorRow, meta: Record<string, unknown>) {
  db.userAudit.unshift({
    id: `LM-${Date.now().toString(36)}-${db.userAudit.length.toString()}`,
    createdAt: new Date().toISOString(),
    actorId: actor.id,
    actorName: actor.name,
    action,
    entityType: 'Call',
    entityId: row.callId,
    meta: { ip: '127.0.0.1', leadId: row.leadId, sessionId: row.id, role: actor.role, ...meta },
  });
}

/** `ParseIntPipe` (`callId`) — xato matni NestJS dagidek. */
const badCallId = (value: unknown) => (POSITIVE_ID.test(String(value)) ? null : fail(400, 'VALIDATION_ERROR', 'Validation failed (numeric string is expected)'));

/** `MonitorDto { @IsIn(MODES) mode }` + `forbidNonWhitelisted`. */
async function modeOf(request: Request): Promise<{ mode: MonitorMode } | { error: Response }> {
  const body: unknown = await request.json().catch(() => null);
  const record = typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const errors = extraFields(Object.keys(record), ['mode']);
  const mode = record.mode;
  if (typeof mode !== 'string' || !(MONITOR_MODES as readonly string[]).includes(mode)) errors.push({ field: 'mode', error: MODE_ERROR });
  if (errors.length) return { error: rejected(errors) };
  return { mode: mode as MonitorMode };
}

export const liveCallsHandlers = [
  http.get(`${API}/supervisor/live-calls`, ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const unknown = extraFields(new URL(request.url).searchParams.keys(), []);
    if (unknown.length) return rejected(unknown);
    const now = Date.now();
    // O'z qo'ng'irog'i (ish joyida lid olgan nazoratchi) ro'yxatga kirmaydi.
    const items = liveCalls(now).filter((call) => call.operatorId !== actor.id);
    const session = mockLastMonitorOfActor(actor.id, ENDED_VISIBLE_MS, now);
    return ok({ items, monitor: accessOf(actor.id), session: session ? monitorSessionView(session) : null, generatedAt: iso(now) });
  }),

  http.post(`${API}/supervisor/live-calls/:callId/monitor`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const callError = badCallId(params.callId);
    if (callError) return callError;
    const input = await modeOf(request);
    if ('error' in input) return input.error;
    const access = accessError(actor.id);
    if (access) return access;
    const callId = String(params.callId);
    const call = liveCalls(Date.now()).find((item) => item.id === callId);
    if (!call) {
      const ended = mockSupervisorCalls().some((item) => item.id === callId);
      return ended ? fail(409, 'CALL_NOT_ACTIVE', 'Suhbat tugagan') : fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
    }
    if (call.operatorId === actor.id) return fail(409, 'CALL_NOT_ACTIVE', 'O‘z qo‘ng‘irog‘ingizni tinglab bo‘lmaydi');
    if (call.status !== 'CONNECTED') return fail(409, 'CALL_NOT_ACTIVE', 'Mijoz hali javob bermagan');
    if (mockMonitorOfActor(actor.id)) return fail(409, 'MONITOR_ACTIVE', 'Siz boshqa suhbatni tinglayapsiz — avval uni to‘xtating');
    const busy = mockMonitorOfCall(callId);
    if (busy) return fail(409, 'MONITOR_BUSY', `Bu suhbatni ${busy.supervisorName} kuzatyapti`);
    if (mockLiveMonitor().failStart) return fail(502, 'TELEPHONY_FAILED', 'Telefoniya qo‘ng‘iroqni boshlamadi — qayta urinib ko‘ring');
    const row = startMockMonitor({ callId, leadId: call.leadId, supervisorId: actor.id, supervisorName: shortPersonName(actor.name), mode: input.mode });
    auditMonitor(actor, 'call.monitor.start', row, { operatorId: call.operatorId, operatorName: call.operatorName, after: { mode: row.mode } });
    return ok(monitorSessionView(row), 201);
  }),

  http.patch(`${API}/supervisor/live-calls/:callId/monitor`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const callError = badCallId(params.callId);
    if (callError) return callError;
    const input = await modeOf(request);
    if ('error' in input) return input.error;
    const row = mockMonitorOfActor(actor.id);
    if (!row || row.callId !== String(params.callId)) return fail(404, 'MONITOR_NOT_FOUND', 'Tinglash topilmadi yoki tugagan');
    // Bir xil rejim — o'zgarish yo'q, audit yozilmaydi (idempotent).
    if (row.mode === input.mode) return ok(monitorSessionView(row));
    const before = row.mode;
    changeMockMonitor(row, input.mode);
    auditMonitor(actor, 'call.monitor.mode', row, { before: { mode: before }, after: { mode: row.mode } });
    return ok(monitorSessionView(row));
  }),

  http.delete(`${API}/supervisor/live-calls/:callId/monitor`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const callError = badCallId(params.callId);
    if (callError) return callError;
    const row = mockMonitorOfActor(actor.id);
    if (!row || row.callId !== String(params.callId)) return fail(404, 'MONITOR_NOT_FOUND', 'Tinglash topilmadi yoki tugagan');
    stopMockMonitor(row);
    auditMonitor(actor, 'call.monitor.stop', row, { before: { mode: row.mode } });
    return ok(monitorSessionView(row));
  }),
];
