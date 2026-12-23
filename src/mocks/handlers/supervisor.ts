import { http, HttpResponse } from 'msw';
import type { LeadOutcome } from '../../features/operator/model/operatorTypes';
import type { CallRecord, LeadTransfer, QueueLead, RecordingRetentionSetting, RedListItem } from '../../features/supervisor/model/supervisorTypes';
import {
  MOCK_DISPUTE_KEEP_DAYS,
  MOCK_RECORDING_KEEP_DAYS,
  mockClearDispute,
  mockDisputeUntil,
  mockMarkDispute,
  mockRetainUntil,
  mockRetentionView,
  type MockRetentionState,
} from '../callRetention';
import { db } from '../db';
import { supervisorCallSeeds } from '../fixtures/supervisorCalls';
import {
  SUPERVISOR_REVIEW_LEAD,
  supervisorOperator,
  supervisorProduct,
  supervisorQueueSeeds,
  type SupervisorQueueSeed,
} from '../fixtures/supervisorQueue';
import { addMockOperatorLoad, MOCK_OPERATORS, setMockOperatorOverride } from '../orderStore';
import { recordMockStateEvent } from '../shiftStore';
import { mockAttemptCall, mockCallOwner } from '../telephony';
import { mockOperatorCallOwner } from './operatorCalls';
import { API, fail, ok, tashkentDate } from '../utils';
import { currentMockUser } from './auth';
import { mockAdminLeadCard, mockAdminLeadExists } from './leadOrders';
import { mockOperatorState, mockQueueOperator, setMockOwnOperatorState } from './operator';
import { extraFields, guard, IN_CALL, invalid, liveOf, rejected } from './staff';

/**
 * Nazoratchi paneli (FE-11): navbat ro'yxati (taklif `GET /supervisor/queue`), qizil ro'yxat (BE-35), qo'ng'iroqlar
 * (BE-41 `GET /calls`), yozuv havolasi va audit (TEL-7), yozuv saqlash muddati va nizo belgisi (BE-52, TEL-6) va operator
 * holatini o'zgartirish (taklif).
 * FE-21: lidni boshqa operatorga o'tkazish va «Bugun o'tkazilgan» (BE-35 `GET /supervisor/transfers`).
 * Taklif — docs/api-taklif/fe-11-nazoratchi.md, docs/api-taklif/fe-21-qizil-royxat.md.
 */
const MINUTE = 60_000;
const STAFF = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const ADMIN = ['ADMIN', 'SUPERADMIN'];
/** BE-15 calls.controller `DENIED` — 403 xabarlari aynan. */
const RECORDING_DENIED = {
  NOT_OWNER: 'Faqat o‘z qo‘ng‘irog‘ingiz yozuvini tinglay olasiz',
  DOWNLOAD_FORBIDDEN: 'Yozuvni yuklab olish faqat admin uchun',
  ROLE: 'Yozuvni tinglash uchun ruxsat yo‘q',
} as const;
const GRACE_MINUTES = 15;
const BOOKING_MINUTES = 10;
const RED_WAIT_MINUTES = 10;
const iso = (at: number) => new Date(at).toISOString();
/** Backend `ParseLeadIdPipe`: musbat butun son. */
const POSITIVE_ID = /^[1-9]\d{0,18}$/;

/** Ichki qo'ng'iroq: `recording` — telefoniya holati (EXPIRED emas), saqlash ustunlari — `keep` (javobda hisoblanadi). */
interface MockCall extends Omit<CallRecord, 'retention'> {
  /** Yozuv davomiyligi, soniya (mock audio uzunligi). */
  audioSeconds: number;
  keep: MockRetentionState;
}

interface HistoryEntry {
  at: string;
  fromStatus: string | null;
  toStatus: string;
  actor: string;
  note: string | null;
}

interface SupervisorStore {
  leads: QueueLead[];
  calls: MockCall[];
  /** Yozuv havolalari: token → qo'ng'iroq (10 daqiqa). */
  links: Map<string, { callId: string; expiresAt: number }>;
  /** FE-21: o'tkazishlar (yangisi oxirida) va lid tarixiga qo'shilgan yozuvlar (o'tkazish, natija). */
  transfers: LeadTransfer[];
  history: Map<string, HistoryEntry[]>;
  /** BE-52 `lead.call_recording_setting` (id 1). */
  retention: { retentionDays: number; updatedBy: string | null; updatedAt: string };
}

function leadFrom(seed: SupervisorQueueSeed, now: number): QueueLead {
  const product = supervisorProduct(seed.product);
  const owner = seed.operator ? supervisorOperator(seed.operator) : null;
  const at = now + seed.at * MINUTE;
  const lastBy = seed.last ? supervisorOperator(seed.last[1]) : null;
  const last = seed.last && lastBy
    ? { outcome: seed.last[0], operatorId: lastBy.id, operatorName: lastBy.name, at: iso(now - seed.last[2] * MINUTE) }
    : null;
  const createdAt = seed.status === 'NEW' ? at : seed.status === 'BOOKED' ? at - 3 * MINUTE : now - ((seed.last?.[2] ?? 30) + 25) * MINUTE;
  return {
    id: seed.id,
    createdAt: iso(createdAt),
    status: seed.status,
    customerName: seed.name,
    regionName: seed.region,
    productId: product.id,
    productName: product.name,
    attemptsCount: seed.attempts ?? 0,
    operatorId: owner?.id ?? null,
    operatorName: owner?.name ?? null,
    callbackAt: seed.status === 'CALLBACK' ? iso(at) : null,
    queuePosition: null,
    statusAt: iso(seed.status === 'CALLBACK' && last ? Date.parse(last.at) : seed.status === 'BOOKED' ? at : createdAt),
    lastAttempt: last,
    bookedUntil: seed.status === 'BOOKED' ? iso(at + BOOKING_MINUTES * MINUTE) : null,
  };
}

const ANSWERED = new Set<LeadOutcome>(['CONFIRMED', 'REJECTED', 'CALL_LATER', 'THINKING', 'INVALID', 'DUPLICATE']);
const END_REASON: Partial<Record<LeadOutcome, CallRecord['endReason']>> = { NO_ANSWER: 'NO_ANSWER', BUSY: 'BUSY', PHONE_OFF: 'UNREACHABLE' };

function callsFrom(now: number): MockCall[] {
  return supervisorCallSeeds().map((seed, index) => {
    const requestedAt = now - seed.ago * MINUTE;
    const answered = seed.live || (seed.outcome !== null && ANSWERED.has(seed.outcome));
    const answeredAt = answered ? requestedAt + 12_000 : null;
    const seconds = seed.live ? null : seed.seconds;
    const endedAt = seed.live ? null : answeredAt !== null && seconds !== null ? answeredAt + seconds * 1000 : requestedAt + 30_000;
    const recording: CallRecord['recording'] = seed.live ? 'LIVE' : !answered ? 'NONE' : seed.missing ? 'MISSING' : 'READY';
    return {
      id: String(9001 + index),
      leadId: seed.leadId,
      operatorId: seed.operatorId,
      operatorName: seed.operatorName,
      customerName: seed.customerName,
      channel: 'OFFICE',
      status: seed.live ? 'CONNECTED' : answered ? 'ENDED' : 'FAILED',
      requestedAt: iso(requestedAt),
      answeredAt: answeredAt === null ? null : iso(answeredAt),
      endedAt: endedAt === null ? null : iso(endedAt),
      durationSeconds: seconds,
      endReason: seed.live ? null : answered ? 'ANSWERED' : END_REASON[seed.outcome ?? 'NO_ANSWER'] ?? 'NO_ANSWER',
      suggestedOutcome: seed.outcome && !answered ? seed.outcome : null,
      recording,
      attemptId: seed.live ? null : String(7001 + index),
      // BE-52: oddiy muddat — yozuv kelgan vaqtdan (mockda suhbat tugagan vaqt) 90 kun; nizoli — belgilangandan 1 yil.
      keep: {
        retainUntil: recording === 'READY' && endedAt !== null ? mockRetainUntil(iso(endedAt)) : null,
        dispute: seed.dispute ? {
          reason: seed.dispute.reason,
          note: seed.dispute.note,
          at: iso(now - seed.dispute.ago * MINUTE),
          until: mockDisputeUntil(now - seed.dispute.ago * MINUTE),
        } : null,
        copy: seed.dispute && recording === 'READY' ? 'STORED' : null,
        expiredAt: null,
      },
      // ── taklif ──
      productName: seed.productName,
      outcome: seed.outcome,
      attemptNumber: seed.attempt,
      endedBy: answered && !seed.live ? 'OPERATOR' : null,
      notice: answered ? { from: 0, to: 3 } : null,
      audioSeconds: seconds ?? 0,
    };
  });
}

/** Admin qo'lda belgilagan nizolar audit jurnalida (backend gateway `call.recording.dispute.set`, meta `{note, until, ip}`). */
function seedDisputeAudit(calls: readonly MockCall[]): void {
  const seeds = supervisorCallSeeds();
  calls.forEach((call, index) => {
    const by = seeds[index]?.dispute?.by;
    const dispute = call.keep.dispute;
    if (!by || !dispute || db.userAudit.some((entry) => entry.id === `CA-seed-${call.id}`)) return;
    db.userAudit.push({
      id: `CA-seed-${call.id}`, createdAt: dispute.at, actorId: by.id, actorName: by.name,
      action: 'call.recording.dispute.set', entityType: 'Call', entityId: call.id,
      meta: { note: dispute.note, until: dispute.until, ip: '127.0.0.1' },
    });
  });
}

/**
 * Bugungi o'tkazishlar namunasi (nazoratchi-qizil): 14:21 L-1237 Lola A. → Sabina X., 11:48 L-1234 Feruza Y. → Temur K.
 * Tun yarmidan keyin ishga tushsa ham «bugun» ichida qoladi.
 */
function transfersFrom(now: number): LeadTransfer[] {
  const dayStart = Date.parse(`${tashkentDate(now)}T00:00:00+05:00`);
  const at = (minutesAgo: number, order: number) => iso(Math.max(now - minutesAgo * MINUTE, Math.min(now, dayStart + order * MINUTE)));
  const seed = (leadId: string, minutesAgo: number, order: number, from: string, to: string, reason: string): LeadTransfer => {
    const source = MOCK_OPERATORS.find((item) => item.id === from);
    const target = MOCK_OPERATORS.find((item) => item.id === to);
    return {
      leadId, at: at(minutesAgo, order), fromOperatorId: from, toOperatorId: to, actorId: 'U-0004', reason,
      fromOperatorName: source?.name ?? null, toOperatorName: target?.name ?? null, actorName: 'Rustam Qodirov',
    };
  };
  return [
    seed('L-1234', 169, 0, 'U-1066', 'U-1062', 'bronlar 5/5 edi'),
    seed('L-1237', 16, 1, 'U-1054', 'U-1057', 'oflayn bo‘ldi'),
  ];
}

let store: SupervisorStore | null = null;
const current = (): SupervisorStore => {
  if (store) return store;
  const now = Date.now();
  store = {
    leads: supervisorQueueSeeds().map((seed) => leadFrom(seed, now)), calls: callsFrom(now), links: new Map(),
    transfers: transfersFrom(now), history: new Map(),
    retention: { retentionDays: MOCK_RECORDING_KEEP_DAYS, updatedBy: null, updatedAt: iso(now - 30 * 24 * 60 * MINUTE) },
  };
  seedDisputeAudit(store.calls);
  return store;
};

const addHistory = (leadId: string, entry: HistoryEntry) => {
  const entries = current().history.get(leadId) ?? [];
  current().history.set(leadId, [...entries, entry]);
};

export function resetMockSupervisor(): void {
  store = null;
}

/** FE-64 (baholash mocki): «Qo‘ng‘iroq yozuvlari» ro'yxatidagi qo'ng'iroqlar — baho shu qo'ng'iroqlarga qo'yiladi. */
export const mockSupervisorCalls = (): readonly CallRecord[] => current().calls.map((call) => publicCall(call));

/** e2e (FE-68): yozuv saqlash muddati sozlamasi (`lead.call_recording_setting`) — UI va «baza» solishtiriladi. */
export const mockRecordingRetention = () => ({ ...current().retention });

/** e2e (FE-34): qo'ng'iroqning saqlash ustunlari — UI va «baza» solishtiriladi. */
export function mockSupervisorCallKeep(callId: string): Readonly<MockRetentionState> | null {
  return current().calls.find((call) => call.id === callId)?.keep ?? null;
}

/**
 * e2e (FE-34): oddiy saqlash muddati o'tdi (real tekshiruvdagi `retain_until = now() - 1 daqiqa`) — nizo bo'lmasa
 * yozuv `EXPIRED`, tinglash 404 `RECORDING_EXPIRED`.
 */
export function expireMockSupervisorCall(callId: string, at = Date.now() - MINUTE): void {
  const call = current().calls.find((item) => item.id === callId);
  if (call && call.keep.retainUntil !== null) call.keep.retainUntil = iso(at);
}

/** TC1: admin arizani tekshiruvdan navbatga qo'ydi — navbat 14 → 15 (e2e shu yordamchini chaqiradi). */
export function addMockSupervisorQueueLead(seed: SupervisorQueueSeed = SUPERVISOR_REVIEW_LEAD): void {
  current().leads.push(leadFrom(seed, Date.now()));
}

/** TC2: operator holati o'zgardi (masalan, natijani saqlab tanaffusga chiqdi). */
export function setMockSupervisorOperatorState(operatorId: string, state: 'ONLINE' | 'BREAK' | 'OFFLINE'): void {
  // Dilnoza R. (U-0003) holati — operator ish joyining o'zidagi holat.
  if (operatorId === 'U-0003') {
    setMockOwnOperatorState(state);
    return;
  }
  if (state !== mockOperatorState(operatorId)) recordMockStateEvent(operatorId, state);
  setMockOperatorOverride(operatorId, state);
}

/** FE-21 (o'zgarish qatori): operator navbatdan lidni oldi — lid uning bronida, qizil ro'yxatdan chiqadi. */
export function takeMockSupervisorLead(leadId: string, operatorId: string): void {
  const lead = current().leads.find((item) => item.id === leadId);
  const operator = MOCK_OPERATORS.find((item) => item.id === operatorId);
  if (!lead || !operator) return;
  const now = Date.now();
  addHistory(lead.id, { at: iso(now), fromStatus: lead.status, toStatus: 'BOOKED', actor: operator.name, note: null });
  addMockOperatorLoad(operator.id, { bookings: 1 });
  Object.assign(lead, { status: 'BOOKED', operatorId: operator.id, operatorName: operator.name, statusAt: iso(now), bookedUntil: iso(now + BOOKING_MINUTES * MINUTE) });
}

/** FE-21 (LEAD_NOT_TRANSFERABLE): operator lidga natija kiritdi — endi o'tkazib bo'lmaydi. */
export function closeMockSupervisorLead(leadId: string, operatorId: string, status: 'CONFIRMED' | 'REJECTED' = 'CONFIRMED'): void {
  const lead = current().leads.find((item) => item.id === leadId);
  const operator = MOCK_OPERATORS.find((item) => item.id === operatorId);
  if (!lead || !operator) return;
  const now = Date.now();
  addHistory(lead.id, { at: iso(now - 30_000), fromStatus: lead.status, toStatus: 'BOOKED', actor: operator.name, note: null });
  addHistory(lead.id, { at: iso(now), fromStatus: 'BOOKED', toStatus: status, actor: operator.name, note: null });
  Object.assign(lead, { status, operatorId: operator.id, operatorName: operator.name, statusAt: iso(now), bookedUntil: null, callbackAt: null });
}

/** Navbat tartibi (7-qoida): vaqti kelgan qayta qo'ng'iroqlar (vaqt ↑), keyin yangi lidlar (eng yangisi oldin). */
function withPositions(leads: readonly QueueLead[], now: number): QueueLead[] {
  const grace = now - GRACE_MINUTES * MINUTE;
  const due = leads.filter((lead) => {
    if (lead.status !== 'CALLBACK' || !lead.callbackAt) return false;
    const at = Date.parse(lead.callbackAt);
    return at <= now && (!lead.operatorId || at <= grace);
  }).sort((a, b) => Date.parse(a.callbackAt ?? '') - Date.parse(b.callbackAt ?? '') || b.id.localeCompare(a.id));
  const fresh = leads.filter((lead) => lead.status === 'NEW').sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
  const positions = new Map([...due, ...fresh].map((lead, index) => [lead.id, index + 1]));
  return leads.map((lead) => ({ ...lead, queuePosition: positions.get(lead.id) ?? null }));
}

const waitingMinutes = (since: string, now: number) => Math.max(0, Math.floor((now - Date.parse(since)) / MINUTE));

function auditCall(actor: { id: string; name: string; role?: string }, action: string, call: Pick<MockCall, 'id' | 'leadId' | 'operatorName'>, meta: Record<string, unknown> = {}) {
  db.userAudit.unshift({
    id: `CA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`,
    createdAt: new Date().toISOString(),
    actorId: actor.id,
    actorName: actor.name,
    action,
    entityType: 'Call',
    entityId: call.id,
    // Backend (calls.controller): meta da rol ham bor — admin «Yozuv tarixi» «Rustam Q. · Nazoratchi» deb ko'rsatadi.
    meta: { ip: '127.0.0.1', leadId: call.leadId, operatorName: call.operatorName, role: actor.role ?? null, ...meta },
  });
}

/** Mock yozuv: ikki kanal (chap — operator, o'ng — mijoz), navbatma-navbat gapirish; 4 kHz, 8 bit (brauzer 3 kHz dan pastini ochmaydi). */
function dialogueWav(seconds: number): ArrayBuffer {
  const rate = 4000;
  const frames = Math.max(1, Math.round(rate * Math.max(seconds, 3)));
  const buffer = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + frames * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 8, true); text(36, 'data'); view.setUint32(40, frames * 2, true);
  let seed = 7;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let frame = 0; frame < frames; frame += 1) {
    const second = frame / rate;
    // 3–7 soniyalik navbatlar: juft bo'lak — operator, toq — mijoz; har bo'lak ichida jumlalar orasida sukunat.
    const turn = Math.floor(second / 5);
    const speaking = Math.sin(second * 2.3) > -0.35;
    const level = speaking ? 0.25 + 0.6 * Math.abs(Math.sin(second * 6.1)) : 0.02;
    const sample = (value: number) => Math.round(128 + Math.max(-1, Math.min(1, value)) * 110);
    const voice = (noise() * 2 - 1) * level;
    view.setUint8(44 + frame * 2, sample(turn % 2 === 0 ? voice : voice * 0.05));
    view.setUint8(45 + frame * 2, sample(turn % 2 === 1 ? voice : voice * 0.05));
  }
  return buffer;
}

function filterCalls(url: URL): { rows: CallRecord[]; missing: number; disputed: number } {
  const p = url.searchParams;
  const from = p.get('from');
  const to = p.get('to');
  const search = (p.get('search') ?? '').trim().toLowerCase().replace(/^l-?/, '');
  const result = p.get('result');
  const base = current().calls.map((call) => publicCall(call)).filter((call) => {
    const day = tashkentDate(Date.parse(call.requestedAt));
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (p.get('operatorId') && call.operatorId !== p.get('operatorId')) return false;
    // Backend `leadId` — raqam («1276»); mock lidlari «L-1276» ko'rinishida.
    if (p.get('leadId') && call.leadId.replace(/^L-/, '') !== p.get('leadId')) return false;
    if (search && !call.leadId.toLowerCase().replace(/^l-?/, '').includes(search) && !call.customerName.toLowerCase().includes(search)) return false;
    if (result && resultOf(call.outcome) !== result) return false;
    return true;
  });
  const recording = p.get('recording');
  const disputedOnly = p.get('disputed') === 'true';
  // Taklif `disputed` (backend 1c296dd da yo'q — 400): BE-52 `retention.dispute` bo'yicha.
  const rows = base.filter((call) => (!recording || call.recording === recording) && (!disputedOnly || call.retention.dispute));
  return { rows, missing: base.filter((call) => call.recording === 'MISSING').length, disputed: base.filter((call) => call.retention.dispute).length };
}

/** Yozuvlar ro'yxatidagi natija guruhi (lid holati): qayta qo'ng'iroqqa javob bermadi va band ham kiradi. */
function resultOf(outcome: LeadOutcome | null | undefined): string | null {
  if (!outcome) return null;
  if (outcome === 'CONFIRMED') return 'CONFIRMED';
  if (outcome === 'REJECTED') return 'REJECTED';
  if (outcome === 'INVALID' || outcome === 'DUPLICATE') return 'INVALID';
  return 'CALLBACK';
}

/** Urinish izohlari (nazoratchi-navbat lid tafsiloti: «Tushdan keyin, 14:20 dan keyin»). */
const ATTEMPT_COMMENTS: Record<string, string> = {
  'L-1255': 'Tushdan keyin, 14:20 dan keyin',
  'L-1253': 'Eri bilan maslahatlashadi',
  'L-1259': 'Ishda, kechroq qo‘ng‘iroq qiling',
};

/**
 * `GET /admin/leads/{id}` (BE-42 `LeadCardDto` shakli) — navbat namunasidagi lid uchun: urinishlar (`attempts[].call`),
 * tarix, ariza manbai. Telefon nazoratchiga ko'rinmaydi.
 */
function cardOf(lead: QueueLead) {
  const last = lead.lastAttempt ?? null;
  const call = last ? current().calls.find((item) => item.leadId === lead.id && item.recording === 'READY') ?? null : null;
  const attempts = last
    ? Array.from({ length: Math.max(1, lead.attemptsCount) }, (_, index) => {
      const count = Math.max(1, lead.attemptsCount);
      const latest = index === count - 1;
      return {
        at: latest ? last.at : iso(Date.parse(last.at) - (count - 1 - index) * 60 * MINUTE),
        operatorName: last.operatorName,
        outcome: latest ? last.outcome : 'NO_ANSWER',
        comment: latest ? ATTEMPT_COMMENTS[lead.id] ?? null : null,
        call: latest && ANSWERED.has(last.outcome)
          ? { id: call?.id ?? `C-${lead.id}`, durationSeconds: call?.durationSeconds ?? 47, recording: call ? 'READY' : 'MISSING' }
          : null,
      };
    })
    : [];
  const history = [
    { at: lead.createdAt, fromStatus: null, toStatus: 'NEW', actor: 'Tizim', note: null },
    ...attempts.flatMap((attempt, index) => [
      { at: iso(Date.parse(attempt.at) - 2 * MINUTE), fromStatus: index ? 'CALLBACK' : 'NEW', toStatus: 'BOOKED', actor: attempt.operatorName, note: null },
      { at: attempt.at, fromStatus: 'BOOKED', toStatus: 'CALLBACK', actor: attempt.operatorName, note: null },
    ]),
    ...(lead.status === 'BOOKED' && lead.statusAt && !current().history.has(lead.id) ? [{ at: lead.statusAt, fromStatus: last ? 'CALLBACK' : 'NEW', toStatus: 'BOOKED', actor: lead.operatorName ?? 'Tizim', note: null }] : []),
    ...(current().history.get(lead.id) ?? []),
  ];
  return {
    id: lead.id,
    status: lead.status,
    source: 'LANDING',
    customerName: lead.customerName,
    phoneMasked: '+998 ** *** ** 47',
    phone: null,
    product: { id: lead.productId, name: lead.productName, salePrice: 262_000 },
    quantity: 1,
    address: { regionSoato: null, regionName: lead.regionName, districtSoato: null, districtName: null, addressLine: null, whereDeliver: 'CENTER', confirmedAt: null, editedByOperator: false },
    attemptsCount: lead.attemptsCount,
    bookedUntil: lead.bookedUntil ?? null,
    nextAttemptAt: lead.callbackAt,
    attempts,
    history,
    createdAt: lead.createdAt,
    queuePosition: lead.queuePosition,
    operator: lead.operatorId ? { id: lead.operatorId, name: lead.operatorName, state: mockOperatorState(lead.operatorId), since: null, inCall: false } : null,
  };
}

/** Yozuvlar sahifasidagi lid (nazoratchi-yozuvlar «Lid va buyurtma»): narx, manzil, manba va izoh. */
const CALL_LEAD_PRICES: Record<string, number> = { 'Simsiz quloqchinlar': 262_000, 'Oshxona tarozisi': 149_000, 'Elektr choynak': 189_000 };
const CALL_LEAD_PLACES: Array<[string, string]> = [['Buxoro viloyati', 'Buxoro shahri'], ['Samarqand viloyati', 'Samarqand shahri'], ['Toshkent shahri', 'Chilonzor tumani'], ['Farg‘ona viloyati', 'Marg‘ilon shahri']];
const CALL_LEAD_COMMENTS: Record<string, string> = { 'L-1276': 'Ishdan keyin markazdan oladi' };
const statusAfter = (outcome: LeadOutcome) => (outcome === 'CONFIRMED' || outcome === 'REJECTED' || outcome === 'INVALID' ? outcome : outcome === 'DUPLICATE' ? 'MERGED' : 'CALLBACK');

/**
 * `GET /admin/leads/{id}` — qo'ng'iroqlar namunasidagi lid: har qo'ng'iroq — bron va urinish (`attempts[].call`),
 * tasdiqlangan bo'lsa buyurtma. Telefon nazoratchiga ko'rinmaydi.
 */
const callsOfLead = (leadId: string) => current().calls.filter((call) => call.leadId === leadId).sort((a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt));

/** Urinishlar qo'ng'iroqlar bo'yicha: har biriga `call` (id, boshlangan vaqt, davomiylik, yozuv holati). */
function callAttempts(leadId: string, calls: MockCall[], comments: ReadonlyArray<string | null> = []) {
  return calls.filter((call) => call.outcome).map((call, index) => ({
    at: call.endedAt ?? call.requestedAt,
    operatorName: call.operatorName,
    outcome: call.outcome as LeadOutcome,
    comment: comments[index] ?? (call.outcome === 'CONFIRMED' ? CALL_LEAD_COMMENTS[leadId] ?? null : null),
    call: { id: call.id, startedAt: call.requestedAt, answered: call.recording !== 'NONE', durationSeconds: call.durationSeconds, recording: publicCall(call).recording },
  }));
}

/** Pilotdagi nizoli lidlar (supervisorCalls DISPUTED): posilka rad etilgan. */
const REFUSED_LEADS = new Set(['L-1118', 'L-1092']);

function callLeadCardOf(leadId: string) {
  const calls = callsOfLead(leadId);
  if (!calls.length) return null;
  const number = Number(leadId.replace(/\D/g, '')) || 0;
  const [regionName, districtName] = CALL_LEAD_PLACES[number === 1276 ? 0 : number % CALL_LEAD_PLACES.length];
  const unit = CALL_LEAD_PRICES[calls[0].productName ?? ''] ?? 199_000;
  const createdAt = Date.parse(calls[0].requestedAt) - 3 * MINUTE;
  const attempts = callAttempts(leadId, calls);
  let status = 'NEW';
  const history: Array<{ at: string; fromStatus: string | null; toStatus: string; actor: string; note: null }> = [
    { at: iso(createdAt), fromStatus: null, toStatus: 'NEW', actor: 'Tizim', note: null },
  ];
  for (const call of calls) {
    history.push({ at: iso(Date.parse(call.requestedAt) - MINUTE), fromStatus: status, toStatus: 'BOOKED', actor: call.operatorName, note: null });
    status = 'BOOKED';
    if (!call.outcome) continue;
    const next = statusAfter(call.outcome);
    history.push({ at: call.endedAt ?? call.requestedAt, fromStatus: 'BOOKED', toStatus: next, actor: call.operatorName, note: null });
    status = next;
  }
  const confirmed = calls.find((call) => call.outcome === 'CONFIRMED');
  const total = unit + 30_000;
  return {
    id: leadId,
    status,
    source: 'LANDING',
    customerName: calls[0].customerName,
    phoneMasked: '+998 ** *** ** 47',
    phone: null,
    product: { id: `P-${calls[0].productName ?? ''}`, name: calls[0].productName, salePrice: unit },
    quantity: 1,
    items: [],
    confirmMode: 'CALL',
    address: { regionSoato: null, regionName, districtSoato: null, districtName, addressLine: '', whereDeliver: 'CENTER', confirmedAt: confirmed?.endedAt ?? null, editedByOperator: false },
    price: { unitPrice: unit, quantity: 1, subtotal: unit, whereDeliver: 'CENTER', deliveryFee: 30_000, totalAmount: total },
    rejectReason: null,
    callScript: null,
    stockShortage: false,
    blacklistRejections: null,
    attemptsCount: attempts.length,
    bookedUntil: null,
    nextAttemptAt: null,
    orderId: confirmed ? `O-${String(number)}` : null,
    attempts,
    history,
    previousLeads: [],
    createdAt: iso(createdAt),
    affiliateName: 'Kamola N.',
    stream: { code: 'r9c4mn', productName: calls[0].productName, createdAt: null, affiliateName: 'Kamola N.', affiliateId: null, sub1: null, subs: null, utmSource: null, fbclid: false, ip: null, device: null },
    // Nizoli yozuvlar (holatlar 12): mijoz posilkani olmagan — buyurtma «Rad etildi».
    order: confirmed ? { id: `O-${String(number)}`, status: REFUSED_LEADS.has(leadId) ? 'REFUSED' : 'CONFIRMED', createdAt: iso(Date.parse(confirmed.endedAt ?? confirmed.requestedAt) + 30_000), totalAmount: total } : null,
  };
}

/** Javobdagi qo'ng'iroq: `recording` (EXPIRED ham) va `retention` saqlash ustunlaridan hisoblanadi (backend `CALL_SELECT`). */
function publicCall(call: MockCall, now = Date.now()): CallRecord {
  const { audioSeconds, keep, ...rest } = call;
  void audioSeconds;
  return { ...rest, ...mockRetentionView(call.recording, keep, now) };
}

/** JSON tana obyekt bo'lmasa — bo'sh (backend `ValidationPipe` maydonlarni tekshiradi). */
const asBody = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

const retentionSetting = (): RecordingRetentionSetting => ({ ...current().retention, disputeKeepDays: MOCK_DISPUTE_KEEP_DAYS });

export const supervisorHandlers = [
  // Lid kartasi va o'tkazish — navbat namunasidagi lid uchun (FE-26 do'konidagi lid — o'sha handlerga o'tadi).
  http.get(`${API}/admin/leads/:id`, ({ request, cookies, params }) => {
    const id = String(params.id);
    // FE-26 do'konidagi lid (masalan, L-1276): karta o'sha yerdan, urinishlarga shu lid qo'ng'iroqlari qo'shiladi.
    if (mockAdminLeadExists(id)) {
      const calls = callsOfLead(id);
      if (!calls.length) return undefined;
      const { actor, denied } = guard(request, cookies, STAFF);
      if (denied) return denied;
      const card = mockAdminLeadCard(id, ADMIN.includes(actor.role));
      return card ? ok({ ...card, attempts: callAttempts(id, calls, card.attempts.map((attempt) => attempt.comment)) }) : undefined;
    }
    const lead = withPositions(current().leads, Date.now()).find((item) => item.id === id);
    const callLead = lead ? null : callLeadCardOf(id);
    if (!lead && !callLead) return undefined;
    const { denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    return ok(lead ? cardOf(lead) : callLead);
  }),

  http.post(`${API}/supervisor/leads/:id/transfer`, async ({ request, cookies, params }) => {
    const id = String(params.id);
    const lead = current().leads.find((item) => item.id === id);
    if (!lead) return undefined;
    // FE-26 do'konida ham bor lid (operatorning o'z lidlari, masalan L-1255): shu yerda ham yoziladi (qizil ro'yxat
    // va «Bugun o'tkazilgan»), javob va operator yuklamasi — FE-26 handlerida.
    const shared = mockAdminLeadExists(id);
    const { denied, actor } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const body = (await request.clone().json().catch(() => ({}))) as { operatorId?: string; reason?: string };
    const operator = MOCK_OPERATORS.find((item) => item.id === body.operatorId);
    if (!operator) return invalid('operatorId', 'operatorId noto‘g‘ri');
    const state = mockOperatorState(operator.id);
    if (state === 'BREAK') return fail(409, 'OPERATOR_ON_BREAK', 'Tanaffusdagi operatorga o‘tkazib bo‘lmaydi');
    if (state !== 'ONLINE') return fail(409, 'OPERATOR_OFFLINE', 'Oflayn operatorga o‘tkazib bo‘lmaydi');
    // BE-35: faqat navbatdagi, bronlangan yoki qayta qo'ng'iroqdagi lid; o'sha operatorning o'ziga — yo'q.
    if (!['NEW', 'BOOKED', 'CALLBACK'].includes(lead.status)) return fail(409, 'LEAD_NOT_TRANSFERABLE', 'Lid holati o‘tkazishga mos emas');
    if (lead.operatorId === operator.id && lead.status !== 'NEW') return fail(409, 'LEAD_NOT_TRANSFERABLE', 'Lid allaqachon shu operatorda');
    const now = Date.now();
    const scheduled = lead.status === 'CALLBACK' && Boolean(lead.callbackAt) && Date.parse(lead.callbackAt ?? '') > now;
    const target = mockQueueOperator(operator);
    if (!scheduled && target.activeBookings >= target.maxBookings) return fail(409, 'BOOKING_LIMIT_REACHED', `Operatorda ${target.maxBookings} ta bron bor — boshqasini tanlang`);
    const from = lead.operatorId;
    if (!shared) {
      addMockOperatorLoad(operator.id, scheduled ? { scheduled: 1 } : { bookings: 1 });
      if (from && from !== operator.id) addMockOperatorLoad(from, scheduled ? { scheduled: -1 } : lead.status === 'BOOKED' ? { bookings: -1 } : {});
    }
    const fromStatus = lead.status;
    Object.assign(lead, {
      status: scheduled ? 'CALLBACK' : 'BOOKED',
      operatorId: operator.id,
      operatorName: operator.name,
      statusAt: iso(now),
      bookedUntil: scheduled ? null : iso(now + BOOKING_MINUTES * MINUTE),
    });
    const reason = body.reason?.trim() || null;
    const transfer = { leadId: id, at: iso(now), fromOperatorId: from, toOperatorId: operator.id, actorId: actor.id, reason };
    // Taklif (FE-21): ismlar ham — «Bugun o'tkazilgan» jadvali qo'shimcha so'rovsiz.
    const source = from ? MOCK_OPERATORS.find((item) => item.id === from) : null;
    current().transfers.push({ ...transfer, fromOperatorName: source?.name ?? null, toOperatorName: operator.name, actorName: actor.name });
    addHistory(id, { at: iso(now), fromStatus, toStatus: lead.status, actor: actor.name, note: `O‘tkazildi: ${source?.name ?? 'navbat'} → ${operator.name}${reason ? ` · ${reason}` : ''}` });
    return shared ? undefined : ok(transfer);
  }),

  // BE-35: bugungi (Toshkent) o'tkazishlar, yangisi tepada. Taklif: ism maydonlari.
  http.get(`${API}/supervisor/transfers`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const date = new URL(request.url).searchParams.get('date') ?? tashkentDate(Date.now());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return invalid('date', 'date YYYY-MM-DD shaklida bo‘lsin');
    const items = current().transfers.filter((item) => tashkentDate(Date.parse(item.at)) === date).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return ok(items);
  }),

  // Taklif: navbat, bronlar va rejalashtirilgan qo'ng'iroqlar — bitta so'rovda, o'rni va oxirgi urinishi bilan.
  http.get(`${API}/supervisor/queue`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    return ok({ items: withPositions(current().leads, Date.now()), generatedAt: new Date().toISOString() });
  }),

  // BE-35: qizil ro'yxat — 10 daqiqadan ortiq kutgan yangi lidlar va vaqti o'tgan rejalashtirilgan qo'ng'iroqlar.
  http.get(`${API}/supervisor/red-list`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const now = Date.now();
    const leads = withPositions(current().leads, now);
    const items = leads.flatMap((lead): RedListItem[] => {
      const base = {
        leadId: lead.id, customerName: lead.customerName, productId: lead.productId ?? '', productName: lead.productName, status: lead.status,
        operatorId: lead.operatorId, queuePosition: lead.queuePosition, attempts: lead.attemptsCount,
        // Taklif (FE-21): operator ismi, viloyat va ariza vaqti.
        operatorName: lead.operatorName, regionName: lead.regionName, createdAt: lead.createdAt,
      };
      if (lead.status === 'NEW' && lead.queuePosition !== null && waitingMinutes(lead.createdAt, now) >= RED_WAIT_MINUTES) {
        return [{ ...base, reason: 'NEW_WAITING', since: lead.createdAt, waitingMinutes: waitingMinutes(lead.createdAt, now), operatorState: null, returnsToQueueAt: null }];
      }
      if (lead.status === 'CALLBACK' && lead.operatorId && lead.callbackAt && Date.parse(lead.callbackAt) <= now) {
        return [{
          ...base, reason: 'CALLBACK_OVERDUE', since: lead.callbackAt, waitingMinutes: waitingMinutes(lead.callbackAt, now),
          // Navbatga qaytgan bo'lsa (o'rni bor) — `returnsToQueueAt` yo'q (BE-35).
          operatorState: mockOperatorState(lead.operatorId),
          returnsToQueueAt: lead.queuePosition === null ? iso(Date.parse(lead.callbackAt) + GRACE_MINUTES * MINUTE) : null,
        }];
      }
      return [];
    }).sort((a, b) => Date.parse(a.since) - Date.parse(b.since) || a.leadId.localeCompare(b.leadId));
    return ok({
      generatedAt: new Date(now).toISOString(),
      queueSize: leads.filter((lead) => lead.queuePosition !== null).length,
      newWaiting: items.filter((item) => item.reason === 'NEW_WAITING').length,
      callbackOverdue: items.filter((item) => item.reason === 'CALLBACK_OVERDUE').length,
      items,
    });
  }),

  // BE-41: qo'ng'iroqlar (yangisi tepada). Taklif: `disputed`, `result`, `search` va maydonlar (natija, mahsulot…).
  http.get(`${API}/calls`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const url = new URL(request.url);
    // Backend CallListQueryDto: `leadId` — musbat butun son, `limit` ≤ 100, `from` ≤ `to` (aks holda 400).
    const leadId = url.searchParams.get('leadId');
    if (leadId !== null && !/^[1-9]\d{0,18}$/.test(leadId)) return invalid('leadId', 'leadId musbat son bo‘lishi kerak');
    if (Number(url.searchParams.get('limit')) > 100) return invalid('limit', 'limit must not be greater than 100');
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (from && to && from > to) return fail(400, 'VALIDATION_ERROR', 'from to dan katta');
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 20));
    const { rows, missing, disputed } = filterCalls(url);
    return ok({
      items: rows.slice((page - 1) * limit, page * limit),
      total: rows.length, page, limit, missingRecordings: missing, disputedCount: disputed,
    });
  }),

  /*
   * BE-15 `POST /calls/{id}/recording-link` (calls.controller + call.service `recordingAccess`) aynan: rol guard'i yo'q —
   * ruxsatni server hal qiladi (TEL-7). Tartib: qo'ng'iroq yo'q — 404; operator va nazoratchi/admin/superadmindan boshqa
   * rol — 403 ROLE; operator boshqaning qo'ng'irog'i — 403 NOT_OWNER; yuklab olish admin emas — 403 DOWNLOAD_FORBIDDEN;
   * saqlash muddati tugagan — 404 RECORDING_EXPIRED (BE-52); yozuv tayyor emas — 404 RECORDING_NOT_READY. Har rad
   * `call.recording.denied` bilan auditga yoziladi; ruxsat —
   * `call.recording.listen` / `download`. Tinglash havolasi 10 daqiqa.
   */
  http.post(`${API}/calls/:id/recording-link`, async ({ request, cookies, params }) => {
    const actor = currentMockUser(request, cookies);
    if (!actor) return fail(401, 'UNAUTHENTICATED', 'Token bekor qilingan, qayta tizimga kiring');
    const body = (await request.json().catch(() => ({}))) as { mode?: string; reason?: string };
    if (body.mode !== undefined && body.mode !== 'LISTEN' && body.mode !== 'DOWNLOAD') return invalid('mode', 'mode must be one of the following values: LISTEN, DOWNLOAD');
    const mode = body.mode ?? 'LISTEN';
    // FE-10 (mock telefoniya) va «Mening qo‘ng‘iroqlarim» qo'ng'iroqlari, keyin nazoratchi/admin ro'yxatidagilar.
    const own = mockCallOwner(String(params.id)) ?? mockOperatorCallOwner(String(params.id));
    const stored = current().calls.find((item) => item.id === params.id);
    const call = own ?? (stored ? publicCall(stored) : null);
    if (!call) return fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
    const all = STAFF.includes(actor.role);
    const deny = (reason: keyof typeof RECORDING_DENIED) => {
      auditCall(actor, 'call.recording.denied', call, { operatorId: call.operatorId, mode, reason });
      return fail(403, 'FORBIDDEN', RECORDING_DENIED[reason]);
    };
    if (!all && actor.role !== 'OPERATOR_LEAD') return deny('ROLE');
    if (!all && call.operatorId !== actor.id) return deny('NOT_OWNER');
    if (mode === 'DOWNLOAD' && !ADMIN.includes(actor.role)) return deny('DOWNLOAD_FORBIDDEN');
    if (call.recording === 'EXPIRED') return fail(404, 'RECORDING_EXPIRED', 'Yozuvning saqlash muddati tugagan');
    if (call.recording !== 'READY') return fail(404, 'RECORDING_NOT_READY', 'Yozuv yo‘q yoki hali tayyor emas');
    // Taklif (admin-yozuvlar): yuklab olish sababi auditga yoziladi.
    const reason = !own && typeof body.reason === 'string' && body.reason.trim() ? { reason: body.reason.trim() } : {};
    const token = `${call.id}-${Date.now().toString(36)}`;
    const expiresAt = Date.now() + 10 * MINUTE;
    current().links.set(token, { callId: call.id, expiresAt });
    // Backend: ruxsat auditida `mode` yo'q (amal nomi o'zi aytadi) — faqat leadId, operatorId, role, ip.
    auditCall(actor, mode === 'LISTEN' ? 'call.recording.listen' : 'call.recording.download', call, { operatorId: call.operatorId, ...reason });
    return ok({ url: `/api/v1/call-recordings/${token}`, expiresAt: iso(expiresAt) });
  }),

  http.get(`${API}/call-recordings/:token`, ({ params }) => {
    const link = current().links.get(String(params.token));
    // Backend (call-recordings.controller): imzosiz yoki muddati o'tgan havola — 403.
    if (!link || link.expiresAt < Date.now()) return fail(403, 'FORBIDDEN', 'Havola imzosiz yoki muddati o‘tgan');
    const call = current().calls.find((item) => item.id === link.callId);
    const seconds = call?.audioSeconds ?? Math.min(mockAttemptCall(link.callId)?.durationSeconds ?? mockOperatorCallOwner(link.callId)?.seconds ?? 3, 120);
    return new HttpResponse(dialogueWav(seconds), { headers: { 'Content-Type': 'audio/wav' } });
  }),

  /*
   * BE-52 (calls.controller, TEL-6): saqlash muddati sozlamasi — o'qish ADMIN, SUPERADMIN; o'zgartirish faqat
   * SUPERADMIN (yangi yozuvlarga qo'llanadi, mavjudlarining muddati o'zgarmaydi), audit `call.recording.retention.update`.
   */
  http.get(`${API}/calls/recording-retention`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    return ok(retentionSetting());
  }),

  http.put(`${API}/calls/recording-retention`, async ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    const body = asBody(await request.json().catch(() => ({})));
    const days = body.retentionDays === undefined || body.retentionDays === null ? Number.NaN : Number(body.retentionDays);
    const errors = extraFields(Object.keys(body), ['retentionDays']);
    if (days > 3650 || Number.isNaN(days)) errors.push({ field: 'retentionDays', error: 'retentionDays must not be greater than 3650' });
    if (days < 1 || Number.isNaN(days)) errors.push({ field: 'retentionDays', error: 'retentionDays must not be less than 1' });
    if (!Number.isInteger(days)) errors.push({ field: 'retentionDays', error: 'retentionDays must be an integer number' });
    if (errors.length) return rejected(errors);
    const before = current().retention.retentionDays;
    current().retention = { retentionDays: days, updatedBy: actor.id, updatedAt: new Date().toISOString() };
    db.userAudit.unshift({
      id: `CA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(),
      actorId: actor.id, actorName: actor.name, action: 'call.recording.retention.update', entityType: 'Call', entityId: 'retention',
      meta: { before, after: days, ip: '127.0.0.1' },
    });
    return ok(retentionSetting());
  }),

  /*
   * BE-52 `PUT /calls/{id}/dispute {note}` — faqat ADMIN, SUPERADMIN (nazoratchi, operator — 403). Izoh trim, 3–300
   * belgi; faqat shu qo'ng'iroq, sabab `ADMIN`; muddat belgilangandan 1 yil, allaqachon nizoli bo'lsa faqat uzayadi
   * (birinchi sabab va izoh qoladi). Javob — `CallRecordingRetentionDto`; audit `call.recording.dispute.set`
   * (meta `{note, until, ip}` — leadId va rolsiz). Qo'ng'iroq yo'q — 404.
   */
  http.put(`${API}/calls/:id/dispute`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    if (!POSITIVE_ID.test(String(params.id))) return fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');
    const body = asBody(await request.json().catch(() => ({})));
    const note = typeof body.note === 'string' ? body.note.trim() : body.note;
    const errors = extraFields(Object.keys(body), ['note']);
    const text = typeof note === 'string' ? note : null;
    if (text === null || text.length > 300) errors.push({ field: 'note', error: 'note must be shorter than or equal to 300 characters' });
    if (text === null || text.length < 3) errors.push({ field: 'note', error: 'note must be longer than or equal to 3 characters' });
    if (text === null) errors.push({ field: 'note', error: 'note must be a string' });
    if (errors.length || text === null) return rejected(errors);
    const call = current().calls.find((item) => item.id === params.id);
    if (!call) return fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
    mockMarkDispute(call.keep, 'ADMIN', text);
    const { retention } = publicCall(call);
    db.userAudit.unshift({
      id: `CA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(),
      actorId: actor.id, actorName: actor.name, action: 'call.recording.dispute.set', entityType: 'Call', entityId: call.id,
      meta: { note: text, until: retention.dispute?.until ?? null, ip: '127.0.0.1' },
    });
    return ok(retention);
  }),

  /*
   * BE-52 `DELETE /calls/{id}/dispute` — faqat ADMIN, SUPERADMIN: belgi olinadi, muddat yana oddiy, hali yuklanmagan
   * nusxa o'chadi; nizoli emas — 409 `CALL_DISPUTE_MISSING`. Audit `call.recording.dispute.clear` (meta `{ip}`).
   */
  http.delete(`${API}/calls/:id/dispute`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ADMIN);
    if (denied) return denied;
    if (!POSITIVE_ID.test(String(params.id))) return fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');
    const call = current().calls.find((item) => item.id === params.id);
    if (!call) return fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
    if (!call.keep.dispute) return fail(409, 'CALL_DISPUTE_MISSING', 'Qo‘ng‘iroq nizoli emas');
    mockClearDispute(call.keep);
    db.userAudit.unshift({
      id: `CA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(),
      actorId: actor.id, actorName: actor.name, action: 'call.recording.dispute.clear', entityType: 'Call', entityId: call.id,
      meta: { ip: '127.0.0.1' },
    });
    return ok(publicCall(call).retention);
  }),

  // Taklif ([savol] 62): nazoratchi operatorni tanaffus yoki oflayn qiladi; onlayn — faqat operatorning o'zi.
  http.post(`${API}/supervisor/operators/:id/state`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ['SUPERVISOR', ...ADMIN]);
    if (denied) return denied;
    const id = String(params.id);
    const body = (await request.json().catch(() => ({}))) as { state?: string; reason?: string };
    if (body.state !== 'BREAK' && body.state !== 'OFFLINE') return invalid('state', 'Faqat BREAK yoki OFFLINE');
    const reason = body.reason?.trim() ?? '';
    if (!reason) return invalid('reason', 'Sababni yozing');
    const live = liveOf(id);
    if (!live) return fail(404, 'NOT_FOUND', 'Operator topilmadi');
    if (IN_CALL.includes(live.activity?.kind ?? '')) return fail(409, 'OPERATOR_IN_CALL', 'Operator hozir suhbatda — suhbat tugagach o‘zgartiring');
    setMockSupervisorOperatorState(id, body.state);
    db.userAudit.unshift({
      id: `OS-${Date.now().toString(36)}-${db.userAudit.length.toString()}`,
      createdAt: new Date().toISOString(),
      actorId: actor.id,
      actorName: actor.name,
      action: 'operator.state.update',
      entityType: 'User',
      entityId: id,
      meta: { ip: '127.0.0.1', targetName: live.name, before: live.state, after: body.state, reason },
    });
    return ok({ operatorId: id, state: body.state });
  }),
];
