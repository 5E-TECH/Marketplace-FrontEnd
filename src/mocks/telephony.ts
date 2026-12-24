import type {
  CallEndReason,
  CallSupervisor,
  LeadAttemptCall,
  LeadCall,
  LeadCallStatus,
  LeadOutcome,
} from '../features/operator/model/operatorTypes';
import { mockCallRetention } from './callRetention';
import { mockCallSupervisor } from './liveMonitorStore';

/**
 * Mock telefoniya (BE-15, TZ 6.4 TEL-1–5): server qo'ng'irog'i bosqichlari, «Tugatish», yozuv holati va natija
 * tekshiruvi (TEL-4) backend'dagidek (lead-service `telephony/call.service.ts`). Bosqichlar vaqt bo'yicha o'zi
 * o'tadi (`auto`) — namoyishda real tezlikda, testda `scale` kichik yoki `auto: false` bilan `advanceMockCall()`.
 * Playwright handler'lari test jarayonida ishlaydi — test `configureMockTelephony()` ni to'g'ridan-to'g'ri chaqiradi.
 */

/** ANSWERED — mijoz oldi; NO_ANSWER / BUSY / UNREACHABLE — tizim aniqlaydi; OPERATOR_NO_ANSWER — stol telefoni olinmadi;
 * DROPPED — provayder qo'ng'iroqni yo'qotdi («Qo'ng'iroq ulanmadi»); STALLED — provayder javob bermadi, qo'ng'iroq `REQUESTED`
 * da qoladi (ekran 15 s dan keyin «Qo'ng'iroq ulanmadi»); START_FAILED — provayder boshlamadi (502). */
export type MockCallScenario = 'ANSWERED' | 'NO_ANSWER' | 'BUSY' | 'UNREACHABLE' | 'OPERATOR_NO_ANSWER' | 'DROPPED' | 'STALLED' | 'START_FAILED';

export interface MockTelephonyConfig {
  /** Provayder ulangan (`TELEPHONY_API_URL`): yo'q bo'lsa `callEnabled: false`, qo'ng'iroq — 503. */
  configured: boolean;
  /** Taklif: brauzer softfoni beriladi (`GET /operator/softphone`); false — faqat stol telefoni. */
  softphone: boolean;
  scenario: MockCallScenario;
  /** Bosqichlar o'zi o'tadi; false — faqat `advanceMockCall()` bilan (test). */
  auto: boolean;
  /** Bosqichlar vaqti ko'paytuvchisi: 1 — real (TEL-2: 3 s ichida ulanadi). */
  scale: number;
  /** Mijoz suhbatni shuncha soniyadan keyin o'zi tugatadi; null — operator tugatadi. */
  talkSeconds: number | null;
  /** Taklif (TEL-5): yozuv ogohlantirishi — AUTO eshittiriladi, SKIPPED eshittirilmadi (11-kadr), NONE — maydon yo'q. */
  notice: 'AUTO' | 'SKIPPED' | 'NONE';
  noticeSeconds: number;
  /** Taklif (2-bosqich): suhbatga ulangan nazoratchi. */
  supervisor: CallSupervisor | null;
  /** Yozuv tugagandan shuncha ms keyin tayyor; null — kelmaydi (MISSING bo'ladi). */
  recordingReadyMs: number | null;
  /**
   * BE-139 taklifi (fe-106): `OPERATOR_PHONE_REVEAL` — telefoniyasiz rejimda operatorga bron qilgan lidining to'liq
   * raqami. Sukut — o'chiq (backend env); `configured` (telefoniya ulangan) bo'lsa e'tiborsiz.
   */
  phoneReveal: boolean;
}

const DEFAULTS: MockTelephonyConfig = {
  configured: false,
  softphone: true,
  scenario: 'ANSWERED',
  auto: true,
  scale: 1,
  talkSeconds: null,
  notice: 'AUTO',
  noticeSeconds: 6,
  supervisor: null,
  recordingReadyMs: 3_000,
  phoneReveal: false,
};

type Step = readonly [ms: number, status: LeadCallStatus, endReason?: CallEndReason];

/** Bosqichlar (ms, `scale` gacha): tizim avval operator telefonini, keyin mijozni chaqiradi. */
const TIMELINE: Record<Exclude<MockCallScenario, 'START_FAILED'>, readonly Step[]> = {
  ANSWERED: [[400, 'RINGING_OPERATOR'], [1_200, 'RINGING_CUSTOMER'], [2_600, 'CONNECTED']],
  NO_ANSWER: [[400, 'RINGING_OPERATOR'], [1_200, 'RINGING_CUSTOMER'], [9_200, 'ENDED', 'NO_ANSWER']],
  BUSY: [[400, 'RINGING_OPERATOR'], [1_200, 'RINGING_CUSTOMER'], [2_400, 'ENDED', 'BUSY']],
  UNREACHABLE: [[400, 'RINGING_OPERATOR'], [1_200, 'RINGING_CUSTOMER'], [2_000, 'ENDED', 'UNREACHABLE']],
  OPERATOR_NO_ANSWER: [[400, 'RINGING_OPERATOR'], [6_400, 'ENDED', 'OPERATOR_NO_ANSWER']],
  DROPPED: [[400, 'RINGING_OPERATOR'], [1_200, 'RINGING_CUSTOMER'], [3_000, 'FAILED', 'FAILED']],
  // provayder 5xx/timeout: backend qo'ng'iroqni «natija noma'lum» deb qoldiradi, hodisa kelmaydi
  STALLED: [],
};

/** Bosqich faqat oldinga (backend `RANK`). */
const RANK: Record<LeadCallStatus, number> = { REQUESTED: 0, RINGING_OPERATOR: 1, RINGING_CUSTOMER: 2, CONNECTED: 3, ENDED: 4, FAILED: 4 };
/** Mijozgacha yetgan qo'ng'iroq — TEL-4 dalili. */
const REACHED = new Set<CallEndReason>(['ANSWERED', 'NO_ANSWER', 'BUSY', 'UNREACHABLE']);
/** TEL-4: server holatidan taklif qilinadigan natija. */
const CALL_OUTCOME: Partial<Record<CallEndReason, LeadOutcome>> = { NO_ANSWER: 'NO_ANSWER', BUSY: 'BUSY', UNREACHABLE: 'PHONE_OFF' };
/** Shu natijalar qo'lda kiritilmaydi — faqat server holati tasdiqlanadi. */
export const MOCK_SERVER_OUTCOMES: readonly LeadOutcome[] = ['NO_ANSWER', 'BUSY', 'PHONE_OFF'];

interface MockCallRow {
  id: string;
  leadId: string;
  operatorId: string;
  operatorName: string;
  customerName: string;
  channel: LeadCall['channel'];
  scenario: Exclude<MockCallScenario, 'START_FAILED'>;
  requestedAt: number;
  status: LeadCallStatus;
  answeredAt: number | null;
  endedAt: number | null;
  endReason: CallEndReason | null;
  attemptId: string | null;
}

let config: MockTelephonyConfig = { ...DEFAULTS };
let rows: MockCallRow[] = [];
let sequence = 0;

/**
 * Operatorga biriktirilgan telefon (BE-15 `lead.operator_phone`; admin `PUT|DELETE /admin/operators/{id}/phone`):
 * EXTENSION — ichki raqam (softfon yoki stol telefoni, ofis), MOBILE — mobil (ko'prik). Bitta raqam — bitta operator.
 */
export interface MockOperatorPhone {
  operatorId: string;
  kind: 'EXTENSION' | 'MOBILE';
  value: string;
  updatedBy: string;
  updatedAt: string;
}

/** Namuna: ish joyidagi operator (U-0003) — 1003 (brauzer softfoni shu raqam bilan); jamoa — ichki raqamlar, Temur K. —
 * mobil (masofadan); hali kirmagan Marjona I. va Ravshan T. — telefonsiz («Qo‘ng‘iroq» chiqmaydi). Nazoratchi Rustam Q.
 * (U-0004) — 1004: jonli tinglashda (FE-67) tizim shu raqamga qo'ng'iroq qiladi (BE-15: telefon nazoratchiga ham beriladi). */
const SEED_PHONES: ReadonlyArray<readonly [operatorId: string, kind: MockOperatorPhone['kind'], value: string]> = [
  ['U-0003', 'EXTENSION', '1003'],
  ['U-0004', 'EXTENSION', '1004'],
  ['U-1053', 'EXTENSION', '1053'],
  ['U-1054', 'EXTENSION', '1054'],
  ['U-1057', 'EXTENSION', '1057'],
  ['U-1058', 'EXTENSION', '1058'],
  ['U-1059', 'EXTENSION', '1059'],
  ['U-1060', 'EXTENSION', '1060'],
  ['U-1061', 'EXTENSION', '1061'],
  ['U-1062', 'MOBILE', '+998901231062'],
  ['U-1066', 'EXTENSION', '1066'],
  ['U-1078', 'EXTENSION', '1078'],
];
const SEED_AT = '2026-11-20T05:00:00.000Z';
const seedPhones = () => new Map(SEED_PHONES.map(([operatorId, kind, value]) => [operatorId, { operatorId, kind, value, updatedBy: 'U-0001', updatedAt: SEED_AT }]));
let phones: Map<string, MockOperatorPhone> = seedPhones();

export const mockOperatorPhone = (operatorId: string): MockOperatorPhone | null => phones.get(operatorId) ?? null;

/** Backend `setPhone`: raqam boshqa operatorda bo'lsa — `null` (409, `uq_lead_operator_phone_value`). */
export function setMockOperatorPhone(operatorId: string, kind: MockOperatorPhone['kind'], value: string, actorId: string): MockOperatorPhone | null {
  if ([...phones.values()].some((phone) => phone.value === value && phone.operatorId !== operatorId)) return null;
  const phone = { operatorId, kind, value, updatedBy: actorId, updatedAt: new Date().toISOString() };
  phones.set(operatorId, phone);
  return phone;
}

export const deleteMockOperatorPhone = (operatorId: string): boolean => phones.delete(operatorId);

export function configureMockTelephony(patch: Partial<MockTelephonyConfig>): void {
  config = { ...config, ...patch };
}

export const mockTelephony = (): Readonly<MockTelephonyConfig> => config;

export function resetMockTelephony(): void {
  config = { ...DEFAULTS };
  rows = [];
  sequence = 0;
  phones = seedPhones();
}

/** `GET /operator/state.callEnabled` (backend `enabledFor`): provayder ulangan va shu operatorga telefon biriktirilgan. */
export const mockCallEnabled = (operatorId: string) => config.configured && phones.has(operatorId);

/** BE-139 taklifi (fe-106 §2): telefoniyasiz rejim yoqilgan — sozlama bor va telefoniya ulanmagan. */
export const mockPhoneRevealed = () => config.phoneReveal && !config.configured;

const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString());

function apply(row: MockCallRow, status: LeadCallStatus, at: number, endReason?: CallEndReason): void {
  if (row.endedAt !== null || RANK[status] <= RANK[row.status]) return;
  row.status = status;
  if (status === 'CONNECTED') row.answeredAt ??= at;
  if (status === 'ENDED' || status === 'FAILED') {
    row.endedAt = at;
    // backend `onCompleted`: suhbat bo'lgan bo'lsa sabab — ANSWERED
    row.endReason = row.answeredAt !== null ? 'ANSWERED' : endReason ?? 'FAILED';
  }
}

/** Vaqti kelgan bosqichlarni qo'llaydi (provayder hodisalari o'rnida). */
function tick(row: MockCallRow, now = Date.now()): void {
  if (!config.auto || row.endedAt !== null) return;
  for (const [ms, status, endReason] of TIMELINE[row.scenario]) {
    const at = row.requestedAt + ms * config.scale;
    if (at > now) break;
    apply(row, status, at, endReason);
  }
  if (row.answeredAt !== null && config.talkSeconds !== null) {
    const at = row.answeredAt + config.talkSeconds * 1000 * config.scale;
    if (at <= now) apply(row, 'ENDED', at, 'ANSWERED');
  }
}

function recordingOf(row: MockCallRow, now: number): LeadCall['recording'] {
  if (row.answeredAt === null) return 'NONE';
  if (row.endedAt === null) return 'LIVE';
  if (config.recordingReadyMs !== null && now >= row.endedAt + config.recordingReadyMs * config.scale) return 'READY';
  return config.recordingReadyMs === null && now - row.endedAt > 30 * 60_000 ? 'MISSING' : 'PENDING';
}

function view(row: MockCallRow): LeadCall {
  const now = Date.now();
  tick(row, now);
  const durationSeconds = row.answeredAt === null ? null : Math.max(0, Math.round(((row.endedAt ?? now) - row.answeredAt) / 1000));
  const talking = row.status === 'CONNECTED' && row.answeredAt !== null;
  // FE-67: nazoratchi suhbatga ulangan (jonli tinglash seansi `ACTIVE`) — operator ekranidagi «Rustam Q. tinglaydi».
  const supervisor = talking ? mockCallSupervisor(row.id) : null;
  const noticeState = row.answeredAt === null ? null
    : config.notice === 'SKIPPED' ? 'SKIPPED' as const
      : (row.endedAt ?? now) - row.answeredAt < config.noticeSeconds * 1000 * config.scale ? 'PLAYING' as const : 'PLAYED' as const;
  return {
    id: row.id,
    leadId: row.leadId,
    operatorId: row.operatorId,
    operatorName: row.operatorName,
    customerName: row.customerName,
    channel: row.channel,
    status: row.status,
    requestedAt: new Date(row.requestedAt).toISOString(),
    answeredAt: iso(row.answeredAt),
    endedAt: iso(row.endedAt),
    durationSeconds: row.endedAt === null ? null : durationSeconds,
    endReason: row.endReason,
    suggestedOutcome: row.endReason ? CALL_OUTCOME[row.endReason] ?? null : null,
    recording: recordingOf(row, now),
    attemptId: row.attemptId,
    retention: mockCallRetention(recordingOf(row, now), iso(row.endedAt)),
    ...(config.notice !== 'NONE' && noticeState ? { notice: { state: noticeState, seconds: config.noticeSeconds } } : {}),
    ...(talking && (supervisor ?? config.supervisor) ? { supervisor: supervisor ?? config.supervisor } : {}),
  };
}

const active = (row: MockCallRow) => {
  tick(row);
  return row.endedAt === null;
};

export type MockCallError = { status: number; errorCode: string; message: string };

/** `POST /operator/leads/{id}/call` — lid bronda ekanini chaqiruvchi tekshiradi. */
export function startMockCall(input: { leadId: string; operatorId: string; operatorName: string; customerName: string }): LeadCall | MockCallError {
  if (!config.configured) return { status: 503, errorCode: 'TELEPHONY_NOT_CONFIGURED', message: 'Telefoniya ulanmagan' };
  if (rows.some((row) => row.leadId === input.leadId && row.operatorId !== input.operatorId && active(row))) {
    return { status: 409, errorCode: 'CALL_ACTIVE', message: 'Bu mijoz bilan hozir boshqa operator gaplashmoqda' };
  }
  const phone = phones.get(input.operatorId);
  if (!phone) {
    return { status: 409, errorCode: 'OPERATOR_PHONE_MISSING', message: 'Sizga telefon biriktirilmagan — admin ichki raqam yoki mobil raqam kiritadi' };
  }
  if (rows.some((row) => row.operatorId === input.operatorId && active(row))) {
    return { status: 409, errorCode: 'CALL_ACTIVE', message: 'Tugamagan qo‘ng‘iroq bor — avval uni tugating' };
  }
  if (config.scenario === 'START_FAILED') {
    return { status: 502, errorCode: 'TELEPHONY_FAILED', message: 'Telefoniya qo‘ng‘iroqni boshlamadi — qayta urinib ko‘ring' };
  }
  sequence += 1;
  const row: MockCallRow = {
    ...input,
    id: String(90_000 + sequence),
    channel: phone.kind === 'MOBILE' ? 'APP_BRIDGE' : 'OFFICE',
    scenario: config.scenario,
    requestedAt: Date.now(),
    status: 'REQUESTED',
    answeredAt: null,
    endedAt: null,
    endReason: null,
    attemptId: null,
  };
  rows.push(row);
  return view(row);
}

/** Operatorning tugamagan qo'ng'irog'i (FE-50: «Hozir» o'chirishda uziladi; admin «Hozir» qatori). */
export function mockLiveCall(operatorId: string): { id: string; leadId: string; requestedAt: string; answeredAt: string | null } | null {
  const row = [...rows].reverse().find((item) => item.operatorId === operatorId && active(item));
  return row ? { id: row.id, leadId: row.leadId, requestedAt: new Date(row.requestedAt).toISOString(), answeredAt: iso(row.answeredAt) } : null;
}

/** FE-67: tugamagan qo'ng'iroqlar (nazoratchining «Jonli» ro'yxati) — operator ish joyidan boshlanganlari. */
export const mockActiveCalls = (): LeadCall[] => rows.filter(active).map(view);

export function getMockCall(operatorId: string, callId: string): LeadCall | null {
  const row = rows.find((item) => item.id === callId && item.operatorId === operatorId);
  return row ? view(row) : null;
}

/** «Tugatish»: suhbat bo'lgan bo'lsa — ANSWERED, bo'lmasa operator to'xtatdi (CANCELLED). */
export function hangupMockCall(operatorId: string, callId: string): LeadCall | null {
  const row = rows.find((item) => item.id === callId && item.operatorId === operatorId);
  if (!row) return null;
  tick(row);
  if (row.endedAt === null) apply(row, 'ENDED', Date.now(), row.answeredAt !== null ? 'ANSWERED' : 'CANCELLED');
  return view(row);
}

/**
 * Test: joriy (oxirgi) qo'ng'iroqni keyingi bosqichga o'tkazadi (`auto: false` bilan). `ENDED` — `endReason` bilan.
 */
export function advanceMockCall(status: LeadCallStatus, endReason?: CallEndReason): LeadCall | null {
  const row = rows.at(-1);
  if (!row) return null;
  apply(row, status, Date.now(), endReason);
  return view(row);
}

/** Test: qo'ng'iroq boshlanganidan beri o'tgan vaqtni surish (suhbat davomiyligi, yozuv tayyor bo'lishi). */
export function shiftMockCall(ms: number): void {
  const row = rows.at(-1);
  if (!row) return;
  row.requestedAt -= ms;
  if (row.answeredAt !== null) row.answeredAt -= ms;
  if (row.endedAt !== null) row.endedAt -= ms;
}

/**
 * Natija kiritilganda (TEL-4, backend `checkResult`): shu lid bo'yicha natijaga bog'lanmagan qo'ng'iroqlar urinishga
 * bog'lanadi. Telefoniya ulangan operatorda «javob bermadi», «band», «o'chiq» qo'lda kiritilmaydi — oxirgi mijozgacha
 * yetgan qo'ng'iroqning server holati bilan bir xil bo'lishi shart.
 */
export function checkMockCallResult(leadId: string, operatorId: string, outcome: LeadOutcome): { error: MockCallError | null; link: (attemptId: string) => LeadAttemptCall | null } {
  const calls = rows.filter((row) => row.leadId === leadId && row.operatorId === operatorId && row.attemptId === null).reverse();
  calls.forEach((row) => tick(row));
  const reached = calls.filter((row) => row.endReason !== null && REACHED.has(row.endReason));
  let shown = calls.find((row) => row.answeredAt !== null) ?? reached[0] ?? calls[0] ?? null;
  const link = (attemptId: string) => {
    calls.forEach((row) => { row.attemptId = attemptId; });
    return shown ? mockAttemptCall(shown.id) : null;
  };
  if (!MOCK_SERVER_OUTCOMES.includes(outcome) || !mockCallEnabled(operatorId)) return { error: null, link };
  if (calls.some((row) => row.endedAt === null)) return { error: { status: 409, errorCode: 'CALL_ACTIVE', message: 'Qo‘ng‘iroq hali tugamagan' }, link };
  const [latest] = reached;
  if (!latest) {
    return { error: { status: 409, errorCode: 'CALL_REQUIRED', message: 'Avval qo‘ng‘iroq qiling: bu natija qo‘ng‘iroq holatidan olinadi (TEL-4)' }, link };
  }
  const suggested = CALL_OUTCOME[latest.endReason as CallEndReason] ?? null;
  if (suggested !== outcome) {
    return {
      error: {
        status: 409,
        errorCode: 'CALL_OUTCOME_MISMATCH',
        message: suggested
          ? `Natija qo‘ng‘iroq holatiga mos emas: server «${suggested}» deb aniqladi`
          : 'Bu qo‘ng‘iroqda «javob bermadi», «band» yoki «o‘chiq» aniqlanmagan — boshqa natija tanlang yoki qayta qo‘ng‘iroq qiling',
      },
      link,
    };
  }
  shown = latest;
  return { error: null, link };
}

/** Urinishdagi qo'ng'iroq (`LeadAttemptDto.call`) — yozuv holati o'qilganda hisoblanadi. */
export function mockAttemptCall(callId: string): LeadAttemptCall | null {
  const row = rows.find((item) => item.id === callId);
  if (!row) return null;
  const call = view(row);
  return { id: call.id, startedAt: call.requestedAt, answered: call.answeredAt !== null, durationSeconds: call.durationSeconds, recording: call.recording };
}

/** Yozuv havolasi: operator faqat o'z qo'ng'irog'ini ochadi (TEL-7). `null` — bu mock qo'ng'iroq emas. */
export function mockCallOwner(callId: string): { id: string; leadId: string; operatorId: string; operatorName: string; recording: LeadCall['recording'] } | null {
  const row = rows.find((item) => item.id === callId);
  return row ? { id: row.id, leadId: row.leadId, operatorId: row.operatorId, operatorName: row.operatorName, recording: recordingOf(row, Date.now()) } : null;
}
