import type { MonitorEndReason, MonitorMode, MonitorSession, MonitorState } from '../features/liveCalls/model/liveCallTypes';
import type { CallSupervisor } from '../features/operator/model/operatorTypes';

/**
 * Mock jonli tinglash seanslari (FE-67 taklifi, docs/api-taklif/fe-67-jonli-qongiroqlar.md): nazoratchi «Tinglash» ni
 * bosganda tizim uning telefoniga qo'ng'iroq qiladi (`CONNECTING`), go'shak olingach — `ACTIVE`; olinmasa 30 s dan keyin
 * `ENDED / NO_ANSWER`. Bir suhbatni bir kishi kuzatadi, bir kishi bir vaqtda bitta suhbatni. Telefoniya mocki
 * (`telephony.ts`) operatorning suhbat qatoriga `supervisor` ni shu yerdan oladi — bu fayl telefoniyani import qilmaydi.
 */
export interface MockLiveMonitorConfig {
  /** Provayder tinglash/shivirlash/qo'shilishni qo'llaydi; false — `monitor.enabled=false`, 503 `MONITOR_UNSUPPORTED`. */
  supported: boolean;
  /** Nazoratchi telefonni shuncha ms da oladi; null — olmaydi (30 s dan keyin `NO_ANSWER`). */
  answerMs: number | null;
  /** Provayder qo'ng'iroqni boshlamadi — 502 `TELEPHONY_FAILED`. */
  failStart: boolean;
}

const DEFAULTS: MockLiveMonitorConfig = { supported: true, answerMs: 1_500, failStart: false };
/** Telefon shuncha vaqt jiringlaydi, keyin seans `NO_ANSWER` bilan tugaydi. */
export const MOCK_MONITOR_RING_MS = 30_000;

export interface MockMonitorRow {
  id: string;
  callId: string;
  leadId: string;
  supervisorId: string;
  /** Qisqa ism: «Nodira K.». */
  supervisorName: string;
  mode: MonitorMode;
  state: MonitorState;
  startedAt: number;
  connectedAt: number | null;
  endedAt: number | null;
  endReason: MonitorEndReason | null;
}

let config: MockLiveMonitorConfig = { ...DEFAULTS };
let rows: MockMonitorRow[] = [];
let sequence = 0;

/**
 * Namuna: admin Nodira K. Temur K. ning L-1246 suhbatini 70 soniyadan beri tinglayapti — ro'yxatda «band» qator
 * (bir suhbatni bir kishi kuzatadi). Qo'ng'iroq ID si — jonli ro'yxat mockidagi `98` + lid raqami.
 */
function seedRows(now: number): MockMonitorRow[] {
  return [{
    id: '5001', callId: '981246', leadId: 'L-1246', supervisorId: 'U-0007', supervisorName: 'Nodira K.',
    mode: 'LISTEN', state: 'ACTIVE', startedAt: now - 75_000, connectedAt: now - 70_000, endedAt: null, endReason: null,
  }];
}

let seeded = false;
const current = (): MockMonitorRow[] => {
  if (!seeded) {
    rows = seedRows(Date.now());
    seeded = true;
  }
  return rows;
};

export function configureMockLiveMonitor(patch: Partial<MockLiveMonitorConfig>): void {
  config = { ...config, ...patch };
}

export const mockLiveMonitor = (): Readonly<MockLiveMonitorConfig> => config;

/** `seed: false` — namunaviy «band» seanssiz (bo'sh holat testlari). */
export function resetMockLiveMonitor({ seed = true }: { seed?: boolean } = {}): void {
  config = { ...DEFAULTS };
  rows = seed ? seedRows(Date.now()) : [];
  seeded = true;
  sequence = 0;
}

function end(row: MockMonitorRow, reason: MonitorEndReason, at = Date.now()): void {
  if (row.state === 'ENDED') return;
  row.state = 'ENDED';
  row.endedAt = at;
  row.endReason = reason;
}

/** Telefon olingani yoki olinmagani — vaqt bo'yicha (provayder hodisalari o'rnida). */
function tick(row: MockMonitorRow, now = Date.now()): MockMonitorRow {
  if (row.state !== 'CONNECTING') return row;
  if (config.answerMs !== null && now >= row.startedAt + config.answerMs) {
    row.state = 'ACTIVE';
    row.connectedAt = row.startedAt + config.answerMs;
  } else if (now >= row.startedAt + MOCK_MONITOR_RING_MS) {
    end(row, 'NO_ANSWER', row.startedAt + MOCK_MONITOR_RING_MS);
  }
  return row;
}

/** Suhbatning tugamagan seansi (kim kuzatayotgan bo'lsa ham). */
export const mockMonitorOfCall = (callId: string): MockMonitorRow | null =>
  current().map((row) => tick(row)).find((row) => row.callId === callId && row.state !== 'ENDED') ?? null;

/** Xodimning tugamagan seansi (istalgan suhbatda). */
export const mockMonitorOfActor = (actorId: string): MockMonitorRow | null =>
  current().map((row) => tick(row)).find((row) => row.supervisorId === actorId && row.state !== 'ENDED') ?? null;

/** Xodimning oxirgi seansi: faol yoki `withinMs` ichida tugagani (ekranda tugash sababi uchun). */
export function mockLastMonitorOfActor(actorId: string, withinMs: number, now = Date.now()): MockMonitorRow | null {
  const mine = current().map((row) => tick(row, now)).filter((row) => row.supervisorId === actorId);
  return mine.find((row) => row.state !== 'ENDED')
    ?? [...mine].reverse().find((row) => row.endedAt !== null && now - row.endedAt <= withinMs)
    ?? null;
}

/** Ro'yxatda yo'q (tugagan) suhbatlarning seanslari — `CALL_ENDED`. */
export function endMockMonitorsExcept(activeCallIds: ReadonlySet<string>, now = Date.now()): void {
  for (const row of current()) {
    tick(row, now);
    if (row.state !== 'ENDED' && !activeCallIds.has(row.callId)) end(row, 'CALL_ENDED', now);
  }
}

export function startMockMonitor(input: { callId: string; leadId: string; supervisorId: string; supervisorName: string; mode: MonitorMode }): MockMonitorRow {
  sequence += 1;
  const row: MockMonitorRow = {
    ...input, id: String(6000 + sequence), state: 'CONNECTING', startedAt: Date.now(), connectedAt: null, endedAt: null, endReason: null,
  };
  current().push(row);
  return row;
}

export function changeMockMonitor(row: MockMonitorRow, mode: MonitorMode): MockMonitorRow {
  row.mode = mode;
  return row;
}

export function stopMockMonitor(row: MockMonitorRow): MockMonitorRow {
  end(row, 'STOPPED');
  return row;
}

/** Test: oxirgi jiringlayotgan seansda nazoratchi go'shakni oldi (`answerMs: null` bilan). */
export function answerMockMonitor(): MockMonitorRow | null {
  const row = [...current()].reverse().find((item) => item.state === 'CONNECTING');
  if (!row) return null;
  row.state = 'ACTIVE';
  row.connectedAt = Date.now();
  return row;
}

/** Test: seanslar holati (e2e «baza» bilan solishtiradi). */
export const mockMonitorRows = (): readonly MockMonitorRow[] => current().map((row) => tick(row));

const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString());

export function monitorSessionView(row: MockMonitorRow): MonitorSession {
  return {
    id: row.id, callId: row.callId, mode: row.mode, state: row.state, startedAt: new Date(row.startedAt).toISOString(),
    connectedAt: iso(row.connectedAt), endedAt: iso(row.endedAt), endReason: row.endReason,
  };
}

/**
 * Operator ekranidagi belgi (FE-10 `LeadCall.supervisor`, operator-softfon.holatlar 21–23): faqat ulangan (`ACTIVE`)
 * seans — telefon hali jiringlayotganda operatorga hech narsa ko'rinmaydi.
 */
export function mockCallSupervisor(callId: string): CallSupervisor | null {
  const row = mockMonitorOfCall(callId);
  return row && row.state === 'ACTIVE' && row.connectedAt !== null
    ? { name: row.supervisorName, mode: row.mode, since: new Date(row.connectedAt).toISOString() }
    : null;
}
