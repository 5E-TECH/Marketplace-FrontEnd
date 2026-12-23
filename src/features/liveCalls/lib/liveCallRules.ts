import type { LiveCall, LiveCallsView, LiveFilter, MonitorSession, MonitorUnavailable } from '../model/liveCallTypes';

/**
 * Jonli qo'ng'iroqlar qoidalari (FE-67): ro'yxat tartibi va filtri, sonlar, suhbat vaqti, qaysi qatorda tinglash
 * tugmalari ishlaydi. Server ham xuddi shu shartlarda rad etadi (taklif §3 — 409 kodlari); interfeys tugmani oldindan
 * o'chirib, sababini yozadi.
 */

/** Suhbatda — mijoz javob bergan; qolganlari (operator yoki mijoz telefoni jiringlayapti) — ulanmoqda. */
export const isTalking = (call: Pick<LiveCall, 'status'>) => call.status === 'CONNECTED';

export const matchesLiveFilter = (call: LiveCall, filter: LiveFilter) =>
  filter === 'all' || (filter === 'talking' ? isTalking(call) : !isTalking(call));

export function parseLiveFilter(value: string | null): LiveFilter {
  return value === 'talking' || value === 'ringing' ? value : 'all';
}

export interface LiveCounts {
  all: number;
  talking: number;
  ringing: number;
  /** Kimdir (nazoratchi yoki admin) kuzatayotgan suhbatlar. */
  monitored: number;
}

export function liveCounts(items: readonly LiveCall[]): LiveCounts {
  const talking = items.filter(isTalking).length;
  return { all: items.length, talking, ringing: items.length - talking, monitored: items.filter((call) => call.monitor).length };
}

/** Suhbat necha soniyadan beri (javob berilgandan); hali javob bermagan — null. */
export function talkSeconds(call: Pick<LiveCall, 'answeredAt'>, now: number): number | null {
  if (!call.answeredAt) return null;
  const at = Date.parse(call.answeredAt);
  return Number.isNaN(at) ? null : Math.max(0, Math.floor((now - at) / 1000));
}

/** «03:05», bir soatdan oshsa «1:03:05». */
export function clockText(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(rest).padStart(2, '0');
  return hours ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Tartib: avval suhbatdagilar (eng uzun suhbat tepada), keyin ulanayotganlar (eng eskisi tepada). */
export function sortLive(items: readonly LiveCall[]): LiveCall[] {
  const time = (value: string | null) => (value ? Date.parse(value) : Number.POSITIVE_INFINITY);
  return [...items].sort((a, b) => {
    if (isTalking(a) !== isTalking(b)) return isTalking(a) ? -1 : 1;
    const diff = isTalking(a) ? time(a.answeredAt) - time(b.answeredAt) : time(a.requestedAt) - time(b.requestedAt);
    return diff || a.id.localeCompare(b.id);
  });
}

/** Eng uzun davom etayotgan suhbat (KPI «Eng uzun suhbat»). */
export function longestCall(items: readonly LiveCall[]): LiveCall | null {
  return sortLive(items.filter(isTalking))[0] ?? null;
}

/** Faol (tugamagan) seans; tugagani — null. */
export const activeSession = (session: MonitorSession | null | undefined): MonitorSession | null =>
  session && session.state !== 'ENDED' ? session : null;

/**
 * Qatordagi tinglash tugmalari nega o'chiq:
 * - `missing` — server tinglash amallarini hali bermaydi (taklif endpointi yo'q);
 * - telefoniya/provayder/telefon sababi (`MonitorUnavailable`);
 * - `notConnected` — mijoz hali javob bermagan;
 * - `busy` — suhbatni boshqa nazoratchi kuzatyapti;
 * - `otherSession` — o'zingiz boshqa suhbatni tinglayapsiz (avval to'xtating);
 * - `own` — shu suhbatni o'zingiz kuzatyapsiz (boshqaruv — seans panelida).
 */
export type MonitorBlock = 'missing' | MonitorUnavailable | 'notConnected' | 'busy' | 'otherSession' | 'own';

export function monitorBlock(call: LiveCall, view: Pick<LiveCallsView, 'source' | 'monitor' | 'session'>, selfId: string): MonitorBlock | null {
  const session = activeSession(view.session);
  if (session?.callId === call.id) return 'own';
  if (view.source !== 'server' || !view.monitor) return 'missing';
  if (!view.monitor.enabled) return view.monitor.reason ?? 'TELEPHONY_NOT_CONFIGURED';
  if (!isTalking(call)) return 'notConnected';
  if (call.monitor && call.monitor.supervisorId !== selfId) return 'busy';
  if (session) return 'otherSession';
  return null;
}

/** Seansdagi suhbat: ro'yxatdan (bo'lmasa — null: suhbat tugagan). */
export const sessionCall = (items: readonly LiveCall[], session: MonitorSession | null) =>
  (session ? items.find((call) => call.id === session.callId) ?? null : null);
