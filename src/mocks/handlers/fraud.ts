import { http, type HttpHandler } from 'msw';
import type {
  FeeHold,
  FraudAction,
  FraudDecisionAction,
  FraudIncident,
  FraudIncidentDetail,
  FraudRule,
} from '../../features/adminFraud/model/fraudTypes';
import { FRAUD_RULES } from '../../features/adminFraud/model/fraudTypes';
import { holdCounts } from '../../features/adminFraud/lib/fraudLogic';
import { shortPersonName } from '../../shared/lib/personName';
import { FRAUD_LEADS, FRAUD_PEOPLE, FRAUD_STREAMS, fraudSeed, type FraudSeed } from '../fixtures/fraud';
import { API, addDays, fail, ok, pageOf, tashkentDate } from '../utils';
import { pushMockFraudMeasureNotification } from './common';
import { guard, invalid } from './staff';

/** Firibgarlik markazi va ushlab turilgan haqlar (FE-21, BE-35 `admin/fraud/*` + taklif `admin/fraud/fee-holds`). */

let store: FraudSeed = fraudSeed();
let nextId = 100;
/** Namuna «hozir»i: e2e sahifa soati (14.01.2027) bilan Node soati farqi. */
let clockOffset = 0;
const mockNow = () => Date.now() + clockOffset;

/** e2e: xato holatlari — BLOCK da identity ishlamadi (502), chora mos emas (400), ro'yxat / hodisa / tarix / haqlar yuklanmadi (500). */
export const mockFraudFailures = { blockIdentity: false, notApplicable: false, incidents: false, incident: false, actions: false, holds: false };

/** e2e va skrinshot: namunani boshqa «hozir» bilan qayta yaratish (dizayn sanasi 14.01.2027, 14:37). */
export function resetMockFraud(now = Date.now()): void {
  clockOffset = now - Date.now();
  store = fraudSeed(now);
  nextId = 100;
  Object.assign(mockFraudFailures, { blockIdentity: false, notApplicable: false, incidents: false, incident: false, actions: false, holds: false });
}

/** e2e: namunani o'zgartirmay «hozir»ni surish (28-kun, 31-kun holatlari). */
export function setMockFraudNow(now: number): void {
  clockOffset = now - Date.now();
}

/** e2e: boshqa admin qaror qildi (409 FRAUD_INCIDENT_CLOSED tekshiruvi). */
export function closeMockIncident(id: string, at = new Date(mockNow()).toISOString()): void {
  const incident = store.incidents.find((item) => item.id === id);
  if (!incident) return;
  Object.assign(incident, { status: 'RESOLVED', closedAt: at, closedBy: 'U-0008', closedByName: 'Akmal S.', decision: { action: 'WARN', reason: 'Boshqa admin', actorId: 'U-0008', actorName: 'Akmal S.', at } });
}

/** e2e: bo'sh holat. */
export function clearMockFraud(): void {
  store = { incidents: [], actions: [], holds: [] };
}

/** Sotuvchi «Sifat va choralar» mocki (FE-46) uchun: ombor, server «hozir»i va oxirgi tekshiruv vaqti. */
export function mockFraudSnapshot(): { store: Readonly<FraudSeed>; now: number; lastCheckAt: string } {
  return { store, now: mockNow(), lastCheckAt: lastCheck() };
}

/** e2e (FE-46): admin qarorini UI siz qo'llash — Nodira K. nomidan (backend `decide` bilan bir xil). */
export function decideMockFraud(incidentId: string, action: FraudDecisionAction, reason: string): number {
  const incident = store.incidents.find((item) => item.id === incidentId);
  if (!incident || incident.status !== 'OPEN') return 409;
  return decide(incident, action, reason, { id: 'U-0007', name: 'Nodira K.' }).status;
}

const serverError = () => fail(500, 'INTERNAL_ERROR', 'Ichki server xatosi');

/** Oxirgi soatlik tekshiruv: soat boshi yoki tizim ochgan eng yangi hodisa (namunada 14:20). */
function lastCheck(): string {
  const hour = mockNow() - (mockNow() % 3_600_000);
  const system = store.incidents.filter((incident) => incident.detectedBy === null).map((incident) => Date.parse(incident.detectedAt));
  return new Date(Math.max(hour, ...system)).toISOString();
}

/** Toshkent kuni boshi (`from`) va keyingi kun boshi (`to` kiradi). */
const dayStart = (date: string, plus = 0) => Date.parse(`${addDays(date, plus)}T00:00:00+05:00`);

function inRange(iso: string, from: string | null, to: string | null): boolean {
  const time = Date.parse(iso);
  return (!from || time >= dayStart(from)) && (!to || time < dayStart(to, 1));
}

function activeHold(leadId: string | null, incidentId?: string): FeeHold | undefined {
  return leadId ? store.holds.find((hold) => hold.leadId === leadId && hold.status === 'HELD' && (!incidentId || hold.incidentId === incidentId)) : undefined;
}

const withHold = (incident: FraudIncident): FraudIncident => ({ ...incident, feeHeld: incident.status === 'OPEN' && Boolean(activeHold(incident.leadId, incident.id)) });

function detailOf(incident: FraudIncident): FraudIncidentDetail {
  const actions = store.actions
    .filter((action) => action.incidentId === incident.id || (incident.streamId && action.targetType === 'STREAM' && action.target === incident.streamId))
    .slice(0, 50);
  // Taklif: bloklash oynasi uchun sotuvchining sahifalari va ushlab turilgan haqlari.
  const affiliateStreams = incident.affiliateId ? Object.values(FRAUD_STREAMS).filter((stream) => stream.affiliateId === incident.affiliateId).map((stream) => stream.code) : null;
  const affiliateHeldAmount = incident.affiliateId
    ? store.holds.filter((hold) => hold.status === 'HELD' && hold.affiliateId === incident.affiliateId).reduce((sum, hold) => sum + (hold.amount ?? 0), 0)
    : null;
  return { ...withHold(incident), affiliateStreams, affiliateHeldAmount, actions };
}

function record(value: Omit<FraudAction, 'id' | 'createdAt' | 'affiliateName' | 'actorName' | 'streamCode'>, at: string): FraudAction {
  nextId += 1;
  const stream = Object.entries(FRAUD_STREAMS).find(([id]) => value.targetType === 'STREAM' && value.target === id)?.[1];
  const action: FraudAction = {
    ...value,
    id: String(nextId),
    createdAt: at,
    affiliateName: value.affiliateId ? FRAUD_PEOPLE[value.affiliateId] ?? null : null,
    actorName: value.actorId ? FRAUD_PEOPLE[value.actorId] ?? null : null,
    streamCode: stream?.code ?? null,
  };
  store.actions.unshift(action);
  notifySeller(action);
  return action;
}

/**
 * Backend (BE-66): sotuvchiga chora xabari faqat shu choralarda (`lead-messages.ts` SELLER_MEASURES) — haqni ushlash va
 * qo'yib yuborish moliyaga ketadi, sotuvchiga xabar yo'q.
 */
const SELLER_MEASURES = ['WARN', 'STOP_STREAM', 'BLOCK_AFFILIATE'] as const;
type SellerMeasureKind = (typeof SELLER_MEASURES)[number];
const isSellerMeasure = (action: string): action is SellerMeasureKind => (SELLER_MEASURES as readonly string[]).includes(action);

/** Backend `fraud.service` `measure()`: sahifa — hodisaniki (bloklashda yo'q), kodi `lead.stream` dan. */
function notifySeller(action: FraudAction): void {
  if (!action.affiliateId || !isSellerMeasure(action.action)) return;
  const incident = store.incidents.find((item) => item.id === action.incidentId);
  const streamId = action.action === 'BLOCK_AFFILIATE' ? null : incident?.streamId ?? (action.targetType === 'STREAM' ? action.target : null);
  pushMockFraudMeasureNotification({
    userId: action.affiliateId,
    action: action.action,
    streamId,
    streamCode: streamId ? FRAUD_STREAMS[streamId]?.code ?? null : null,
    reason: action.reason,
    createdAt: action.createdAt,
  });
}

/** FE-35: sotuvchi choralari — admin «Sotuvchilar» mock'i holatni (ogohlantirilgan) shu tarixdan chiqaradi. */
export const mockFraudActionsOf = (affiliateId: string): readonly FraudAction[] => store.actions.filter((action) => action.affiliateId === affiliateId);

/** FE-35: sotuvchi kartasidagi qaror (haqni ushlash, sahifani to'xtatish) choralar tarixiga yoziladi. */
export function addMockFraudAction(value: Omit<FraudAction, 'id' | 'createdAt' | 'affiliateName' | 'actorName' | 'streamCode'>, streamCode: string | null = null): FraudAction {
  const action = record(value, new Date(mockNow()).toISOString());
  if (streamCode) action.streamCode = streamCode;
  return action;
}

/**
 * FE-47 (BE-67 `ComplaintService.close`): chora bilan yopilgan shikoyat — MISLEADING_AD hodisasi (`complaint:<id>`),
 * choralar tarixida REMOVE_CREATIVE va BLOCK_AFFILIATE. «Aldovli reklama» tanlanmagan yoki blok bo'lsa hodisa shu admin
 * nomidan yopiladi (RESOLVED), aks holda ochiq qoladi. Qaytadi — hodisa ID si.
 */
export function openMockComplaintIncident(input: {
  complaintId: string; text: string; comment: string; affiliateId: string; affiliateName: string | null; leadId: string | null;
  streamCode: string | null; productName: string | null; creativeId: string | null; measures: readonly string[]; actor: { id: string; name: string };
}): string {
  const now = new Date(mockNow()).toISOString();
  nextId += 1;
  const reason = `Mijoz shikoyati #${input.complaintId}: ${input.comment}`;
  const incident: FraudIncident = {
    id: String(nextId), rule: 'MISLEADING_AD', status: 'OPEN', summary: `Mijoz shikoyati #${input.complaintId}: ${input.text}`.slice(0, 300),
    affiliateId: input.affiliateId, affiliateName: input.affiliateName, streamId: null, streamCode: input.streamCode, productName: input.productName,
    leadId: input.leadId, operatorId: null, operatorName: null,
    evidence: { complaintId: input.complaintId, text: input.text, comment: input.comment, creativeId: input.creativeId, measures: [...input.measures] },
    proposedAction: 'WARN', detectedBy: input.actor.id, detectedByName: shortPersonName(input.actor.name),
    detectedAt: now, closedAt: null, closedBy: null, closedByName: null, decision: null, feeHeld: false,
  };
  store.incidents.unshift(incident);
  const base = { incidentId: incident.id, rule: 'MISLEADING_AD' as const, affiliateId: input.affiliateId, actorId: input.actor.id, reason };
  if (input.measures.includes('REMOVE_CREATIVE') && input.creativeId) {
    record({ ...base, action: 'REMOVE_CREATIVE', targetType: 'CREATIVE', target: input.creativeId, evidence: { complaintId: input.complaintId, leadId: input.leadId } }, now);
  }
  if (input.measures.includes('BLOCK_AFFILIATE')) {
    record({ ...base, action: 'BLOCK_AFFILIATE', targetType: 'AFFILIATE', target: input.affiliateId, evidence: { complaintId: input.complaintId } }, now);
  }
  if (!input.measures.includes('MISLEADING_AD') || input.measures.includes('BLOCK_AFFILIATE')) {
    Object.assign(incident, { status: 'RESOLVED', closedAt: now, closedBy: input.actor.id, closedByName: shortPersonName(input.actor.name) });
  }
  return incident.id;
}

/**
 * FE-58 (backend BE-83 `rateDay` → BE-35 `upsertOpen`): kunlik reyting past — sotuvchi bo'yicha QUALITY hodisasi
 * (`affiliate:<id>`, sahifasiz). Admin shu davr boshidan keyin qaror qilgan bo'lsa (`closedAt ≥ from`) — hech narsa
 * qilinmaydi; ochiq hodisa bo'lsa — xulosa, dalil va taklif yangilanadi (ochilgan vaqt o'zgarmaydi); aks holda yangisi.
 * Taklif: sotuvchi avval sifat bo'yicha ogohlantirilgan bo'lsa — bloklash, aks holda — ogohlantirish.
 * Qaytadi — hodisa ID si yoki `null`.
 */
export function upsertMockRatingIncident(input: {
  affiliateId: string; affiliateName: string | null; from: string; summary: string; evidence: Record<string, unknown>; detectedAt: string;
}): string | null {
  const subject = `affiliate:${input.affiliateId}`;
  const own = store.incidents.filter((incident) => incident.rule === 'QUALITY' && incidentSubject(incident) === subject);
  if (own.some((incident) => incident.status !== 'OPEN' && incident.closedAt && incident.closedAt >= input.from)) return null;
  const warned = store.actions.some((action) => action.action === 'WARN' && action.targetType === 'AFFILIATE' && action.target === input.affiliateId && action.rule === 'QUALITY');
  const proposedAction = warned ? 'BLOCK_AFFILIATE' : 'WARN';
  const open = own.find((incident) => incident.status === 'OPEN');
  if (open) {
    Object.assign(open, { summary: input.summary, evidence: input.evidence, proposedAction });
    return open.id;
  }
  nextId += 1;
  store.incidents.unshift({
    id: String(nextId), rule: 'QUALITY', status: 'OPEN', summary: input.summary, affiliateId: input.affiliateId, affiliateName: input.affiliateName,
    streamId: null, streamCode: null, productName: null, leadId: null, operatorId: null, operatorName: null, evidence: input.evidence, proposedAction,
    detectedBy: null, detectedByName: null, detectedAt: input.detectedAt, closedAt: null, closedBy: null, closedByName: null, decision: null, feeHeld: false,
  });
  return String(nextId);
}

const NOT_APPLICABLE = 'FRAUD_ACTION_NOT_APPLICABLE';
const DECISIONS: readonly FraudDecisionAction[] = ['WARN', 'STOP_STREAM', 'HOLD_FEE', 'RELEASE_FEE', 'BLOCK_AFFILIATE', 'REVOKE_BONUS', 'DISMISS'];

/** Qaror — backend `FraudService.decide` mantig'i. */
function decide(incident: FraudIncident, action: FraudDecisionAction, reason: string, actor: { id: string; name: string }) {
  const now = new Date(mockNow()).toISOString();
  const need = (value: string | null, what: string) => (value ? null : fail(400, NOT_APPLICABLE, `Bu chora uchun hodisada ${what} yo‘q`));
  const base = { incidentId: incident.id, rule: incident.rule, affiliateId: incident.affiliateId, actorId: actor.id, reason };
  let status: FraudIncident['status'] = 'RESOLVED';
  switch (action) {
    case 'WARN': {
      const missing = need(incident.affiliateId, 'sotuvchi');
      if (missing) return missing;
      record({ ...base, action, targetType: incident.streamId ? 'STREAM' : 'AFFILIATE', target: incident.streamId ?? String(incident.affiliateId), evidence: incident.evidence }, now);
      break;
    }
    case 'STOP_STREAM': {
      const missing = need(incident.streamId, 'sahifa') ?? need(incident.affiliateId, 'sotuvchi');
      if (missing) return missing;
      record({ ...base, action, targetType: 'STREAM', target: String(incident.streamId), evidence: incident.evidence }, now);
      break;
    }
    case 'HOLD_FEE': {
      const missing = need(incident.leadId, 'lid') ?? need(incident.affiliateId, 'sotuvchi');
      if (missing) return missing;
      if (!activeHold(incident.leadId)) {
        record({ ...base, rule: null, action, targetType: 'LEAD', target: String(incident.leadId), evidence: {} }, now);
        const stream = incident.streamId ? FRAUD_STREAMS[incident.streamId] : undefined;
        store.holds.unshift({
          leadId: String(incident.leadId), affiliateId: incident.affiliateId, affiliateName: incident.affiliateName, streamId: incident.streamId,
          streamCode: stream?.code ?? incident.streamCode, productName: incident.productName, rule: incident.rule, incidentId: incident.id, status: 'HELD',
          reason, heldAt: now, heldBy: actor.id, heldByName: actor.name, decidedAt: null, decidedBy: null, decidedByName: null, decidedVia: null,
          decisionReason: null, amount: null, delivered: false,
        });
      }
      status = 'OPEN';
      break;
    }
    case 'RELEASE_FEE': {
      const missing = need(incident.leadId, 'lid');
      if (missing) return missing;
      const hold = activeHold(incident.leadId, incident.id);
      if (!hold) return fail(400, NOT_APPLICABLE, 'Bu lid bo‘yicha ushlangan haq yo‘q');
      record({ ...base, rule: null, action, targetType: 'LEAD', target: hold.leadId, evidence: {} }, now);
      Object.assign(hold, { status: 'RELEASED', decidedAt: now, decidedBy: actor.id, decidedByName: actor.name, decidedVia: 'RELEASE_FEE', decisionReason: reason });
      break;
    }
    case 'BLOCK_AFFILIATE': {
      const missing = need(incident.affiliateId, 'sotuvchi');
      if (missing) return missing;
      const held = store.holds.filter((hold) => hold.status === 'HELD' && hold.affiliateId === incident.affiliateId);
      const streams = Object.values(FRAUD_STREAMS).filter((stream) => stream.affiliateId === incident.affiliateId);
      record({ ...base, action, targetType: 'AFFILIATE', target: String(incident.affiliateId), evidence: { streamsStopped: streams.length, cancelledLeadIds: held.map((hold) => hold.leadId) } }, now);
      held.forEach((hold) => Object.assign(hold, { status: 'CANCELLED', decidedAt: now, decidedBy: actor.id, decidedByName: actor.name, decidedVia: 'BLOCK_AFFILIATE', decisionReason: reason }));
      break;
    }
    case 'REVOKE_BONUS': {
      const missing = need(incident.operatorId, 'operator');
      if (missing) return missing;
      record({ ...base, action, targetType: 'OPERATOR', target: String(incident.operatorId), evidence: { note: 'Operator bonusi (14-qoida) hali hisoblanmaydi — EQ-04; qaror yozib qo‘yildi' } }, now);
      break;
    }
    case 'DISMISS': {
      const hold = activeHold(incident.leadId, incident.id);
      if (hold) {
        record({ ...base, rule: null, action: 'RELEASE_FEE', targetType: 'LEAD', target: hold.leadId, reason: `Asossiz: ${reason}`, evidence: {} }, now);
        Object.assign(hold, { status: 'RELEASED', decidedAt: now, decidedBy: actor.id, decidedByName: actor.name, decidedVia: 'DISMISS', decisionReason: reason });
      }
      const [targetType, target] = incident.leadId ? ['LEAD', incident.leadId] : incident.streamId ? ['STREAM', incident.streamId] : incident.operatorId ? ['OPERATOR', incident.operatorId] : ['AFFILIATE', String(incident.affiliateId)];
      record({ ...base, action, targetType, target, evidence: {} }, now);
      status = 'DISMISSED';
      break;
    }
  }
  // Haq ushlangan lid bo'yicha hodisa haq taqdiri hal bo'lgandagina yopiladi.
  if (status === 'RESOLVED' && action !== 'RELEASE_FEE' && action !== 'BLOCK_AFFILIATE' && activeHold(incident.leadId, incident.id)) status = 'OPEN';
  if (status !== 'OPEN') {
    Object.assign(incident, { status, closedAt: now, closedBy: actor.id, closedByName: actor.name, decision: { action, reason, actorId: actor.id, actorName: actor.name, at: now } });
  }
  if (action === 'BLOCK_AFFILIATE' && mockFraudFailures.blockIdentity) {
    return fail(502, 'INTERNAL_ERROR', 'Qaror yozildi va sahifalar to‘xtatildi, lekin akkaunt bloklanmadi — «Foydalanuvchilar» bo‘limida bloklang');
  }
  return ok(detailOf(incident), 201);
}

const subjectKey = (body: { leadId?: string; streamId?: string; operatorId?: string; affiliateId?: string }) =>
  body.leadId ? `lead:${body.leadId}` : body.streamId ? `stream:${body.streamId}` : body.operatorId ? `operator:${body.operatorId}` : body.affiliateId ? `affiliate:${body.affiliateId}` : null;

const incidentSubject = (incident: FraudIncident) =>
  subjectKey({ leadId: incident.leadId ?? undefined, streamId: incident.streamId ?? undefined, operatorId: incident.operatorId ?? undefined, affiliateId: incident.affiliateId ?? undefined });

function feeHoldItems(url: URL): FeeHold[] {
  const status = url.searchParams.get('status');
  const rule = url.searchParams.get('rule');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const search = (url.searchParams.get('search') ?? '').trim().toLowerCase().replace(/^l-/, '');
  return store.holds
    .filter((hold) => (!status || hold.status === status) && (!rule || hold.rule === rule) && inRange(hold.heldAt, from, to)
      && (!search || hold.leadId.includes(search) || (hold.affiliateName ?? '').toLowerCase().includes(search) || (hold.streamCode ?? '').includes(search)))
    .sort((a, b) => b.heldAt.localeCompare(a.heldAt));
}

export const fraudHandlers: HttpHandler[] = [
  http.get(`${API}/admin/fraud/incidents`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockFraudFailures.incidents) return serverError();
    const url = new URL(request.url);
    const state = url.searchParams.get('state');
    const rule = url.searchParams.get('rule');
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (rule && !(FRAUD_RULES as readonly string[]).includes(rule)) return invalid('rule', 'rule noto‘g‘ri');
    const scoped = store.incidents.filter((incident) => (!rule || incident.rule === rule) && inRange(incident.detectedAt, from, to));
    const items = scoped
      .filter((incident) => !state || (state === 'OPEN' ? incident.status === 'OPEN' : incident.status !== 'OPEN'))
      .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt))
      .map(withHold);
    const week = store.incidents.filter((incident) => inRange(incident.detectedAt, addDays(tashkentDate(mockNow()), -6), tashkentDate(mockNow())));
    const countsByRule = Object.fromEntries(FRAUD_RULES.map((key) => [key, week.filter((incident) => incident.rule === key).length]));
    countsByRule.BLACKLIST = store.actions.filter((action) => action.action === 'BLACKLIST').length;
    const open = scoped.filter((incident) => incident.status === 'OPEN').length;
    return ok({
      ...pageOf(items, url, 20),
      open: store.incidents.filter((incident) => incident.status === 'OPEN').length,
      counts: { open, closed: scoped.length - open, all: scoped.length },
      countsByRule,
      lastCheckAt: lastCheck(),
    });
  }),

  http.post(`${API}/admin/fraud/incidents`, async ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { rule?: string; affiliateId?: string; streamId?: string; leadId?: string; operatorId?: string; reason?: string };
    if (!body.rule || !(FRAUD_RULES as readonly string[]).includes(body.rule)) return invalid('rule', 'rule noto‘g‘ri');
    const reason = String(body.reason ?? '').trim();
    if (!reason) return invalid('reason', 'reason dalil va sabab majburiy');
    let { affiliateId, streamId } = body;
    if (body.leadId) {
      const leadStream = FRAUD_LEADS[body.leadId];
      if (!leadStream) return fail(404, 'NOT_FOUND', 'Lid topilmadi');
      streamId ??= leadStream;
      affiliateId ??= FRAUD_STREAMS[leadStream]?.affiliateId;
    }
    if (streamId && !affiliateId) {
      const stream = FRAUD_STREAMS[streamId];
      if (!stream) return fail(404, 'NOT_FOUND', 'Sahifa topilmadi');
      affiliateId = stream.affiliateId;
    }
    const key = subjectKey({ ...body, streamId, affiliateId });
    if (!key) return invalid('affiliateId', 'Kim yoki nima: affiliateId, streamId, leadId yoki operatorId kerak');
    const existing = store.incidents.find((incident) => incident.status === 'OPEN' && incident.rule === body.rule && incidentSubject(incident) === key);
    if (existing) return fail(409, 'CONFLICT', `Bu qoida bo‘yicha ochiq hodisa bor (#${existing.id})`);
    nextId += 1;
    const stream = streamId ? FRAUD_STREAMS[streamId] : undefined;
    const incident: FraudIncident = {
      id: String(nextId), rule: body.rule as FraudRule, status: 'OPEN', summary: reason,
      affiliateId: affiliateId ?? null, affiliateName: affiliateId ? FRAUD_PEOPLE[affiliateId] ?? null : null,
      streamId: streamId ?? null, streamCode: stream?.code ?? null, productName: stream?.product ?? null,
      leadId: body.leadId ?? null, operatorId: body.operatorId ?? null, operatorName: body.operatorId ? FRAUD_PEOPLE[body.operatorId] ?? null : null,
      evidence: { note: reason }, proposedAction: null, detectedBy: actor.id, detectedByName: shortPersonName(actor.name),
      detectedAt: new Date(mockNow()).toISOString(), closedAt: null, closedBy: null, closedByName: null, decision: null, feeHeld: false,
    };
    store.incidents.unshift(incident);
    return ok(detailOf(incident), 201);
  }),

  http.get(`${API}/admin/fraud/incidents/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockFraudFailures.incident) return serverError();
    const incident = store.incidents.find((item) => item.id === String(params.id));
    return incident ? ok(detailOf(incident)) : fail(404, 'NOT_FOUND', 'Hodisa topilmadi');
  }),

  http.post(`${API}/admin/fraud/incidents/:id/decision`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { action?: string; reason?: string };
    const incident = store.incidents.find((item) => item.id === String(params.id));
    if (!body.action || !(DECISIONS as readonly string[]).includes(body.action)) return invalid('action', 'action noto‘g‘ri');
    const reason = String(body.reason ?? '').trim();
    if (!reason) return invalid('reason', 'reason sabab va dalil majburiy');
    if (!incident) return fail(404, 'NOT_FOUND', 'Hodisa topilmadi');
    if (incident.status !== 'OPEN') return fail(409, 'FRAUD_INCIDENT_CLOSED', 'Hodisa allaqachon yopilgan');
    if (mockFraudFailures.notApplicable) return fail(400, NOT_APPLICABLE, 'Bu lid bo‘yicha ushlangan haq yo‘q');
    return decide(incident, body.action as FraudDecisionAction, reason, { id: actor.id, name: shortPersonName(actor.name) });
  }),

  http.get(`${API}/admin/fraud/actions`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockFraudFailures.actions) return serverError();
    const url = new URL(request.url);
    const get = (key: string) => url.searchParams.get(key);
    const by = get('by');
    const items = store.actions.filter((action) => (!get('incidentId') || action.incidentId === get('incidentId'))
      && (!get('streamId') || (action.targetType === 'STREAM' && action.target === get('streamId')))
      && (!get('affiliateId') || action.affiliateId === get('affiliateId'))
      && (!by || (by === 'SYSTEM' ? action.actorId === null : action.actorId !== null))
      && inRange(action.createdAt, get('from'), get('to')));
    return ok(pageOf(items, url, 50));
  }),

  // ── Taklif: ushlab turilgan haqlar ──
  http.get(`${API}/admin/fraud/fee-holds`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    if (mockFraudFailures.holds) return serverError();
    const url = new URL(request.url);
    return ok({ ...pageOf(feeHoldItems(url), url, 50), counts: holdCounts(store.holds, mockNow()) });
  }),

  http.get(`${API}/admin/fraud/fee-holds/:leadId`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const leadId = String(params.leadId).replace(/^L-/i, '');
    const hold = store.holds.find((item) => item.leadId === leadId);
    return hold ? ok(hold) : fail(404, 'NOT_FOUND', 'Ushlab turilgan haq topilmadi');
  }),

  http.post(`${API}/admin/fraud/fee-holds/:leadId/cancel`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { reason?: string };
    const reason = String(body.reason ?? '').trim();
    if (!reason) return invalid('reason', 'reason sabab majburiy');
    const hold = store.holds.find((item) => item.leadId === String(params.leadId));
    if (!hold) return fail(404, 'NOT_FOUND', 'Ushlab turilgan haq topilmadi');
    if (hold.status !== 'HELD') return fail(409, 'CONFLICT', 'Haq bo‘yicha qaror allaqachon qilingan');
    const now = new Date(mockNow()).toISOString();
    const name = shortPersonName(actor.name);
    Object.assign(hold, { status: 'CANCELLED', decidedAt: now, decidedBy: actor.id, decidedByName: name, decidedVia: 'CANCEL', decisionReason: reason });
    return ok(hold);
  }),
];
