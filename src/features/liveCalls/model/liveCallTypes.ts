import type { components } from '../../../generated/api-types';

/**
 * Jonli qo'ng'iroqlar (FE-67; TZ TEL-11, sahifalar-royxati №128 `nazoratchi-jonli`): nazoratchi faol qo'ng'iroqlarni
 * ko'radi va suhbatni tinglaydi, operatorga shivirlaydi yoki suhbatga qo'shiladi. Backendda hali yo'q — taklif:
 * docs/api-taklif/fe-67-jonli-qongiroqlar.md (`/supervisor/live-calls`). Tizim nazoratchining biriktirilgan telefoniga
 * qo'ng'iroq qiladi (BE-15 server qo'ng'irog'idagidek) va go'shak olingach tanlangan rejimda ulaydi.
 * Alohida faylda: mock (`src/mocks`) ham ishlatadi, u `httpClient` ni import qilmaydi.
 */

type Schemas = components['schemas'];

/** LISTEN — faqat tinglaydi; WHISPER — operatorga gapiradi (mijoz eshitmaydi); BARGE — suhbatga qo'shiladi (hamma eshitadi). */
export const MONITOR_MODES = ['LISTEN', 'WHISPER', 'BARGE'] as const;
export type MonitorMode = (typeof MONITOR_MODES)[number];

/** CONNECTING — nazoratchi telefoni jiringlayapti; ACTIVE — ulangan; ENDED — tugadi (`endReason`). */
export type MonitorState = 'CONNECTING' | 'ACTIVE' | 'ENDED';
/** STOPPED — o'zi to'xtatdi; CALL_ENDED — suhbat tugadi; NO_ANSWER — telefonini olmadi; FAILED — provayder ulamadi. */
export type MonitorEndReason = 'STOPPED' | 'CALL_ENDED' | 'NO_ANSWER' | 'FAILED';

/** Faol qo'ng'iroq bosqichi (BE-15 `LeadCallDto.status`, tugaganlari ro'yxatga kirmaydi). */
export type LiveCallStatus = Exclude<Schemas['LeadCallDto']['status'], 'ENDED' | 'FAILED'>;
export type LiveCallChannel = Schemas['LeadCallDto']['channel'];

/** Suhbatni hozir kim kuzatyapti (bir suhbatni bir kishi kuzatadi). */
export interface LiveCallMonitor {
  sessionId: string;
  supervisorId: string;
  /** Qisqa ism: «Rustam Q.». */
  supervisorName: string;
  mode: MonitorMode;
  state: Exclude<MonitorState, 'ENDED'>;
  since: string;
}

export interface LiveCall {
  /** Qo'ng'iroq ID si (`lead.call.id`). */
  id: string;
  leadId: string;
  operatorId: string;
  operatorName: string;
  customerName: string;
  /** Nazoratchiga faqat oxirgi 4 raqam: «****4567»; zaxira ro'yxatda (qo'ng'iroqlar hisoboti) — null. */
  customerPhoneMasked: string | null;
  productName: string | null;
  channel: LiveCallChannel;
  status: LiveCallStatus;
  requestedAt: string;
  /** Mijoz javob bergan vaqt — «Suhbatda 03:05» shundan; hali javob bermagan — null. */
  answeredAt: string | null;
  monitor: LiveCallMonitor | null;
}

/** Nazoratchining tinglash seansi. */
export interface MonitorSession {
  id: string;
  callId: string;
  mode: MonitorMode;
  state: MonitorState;
  startedAt: string;
  connectedAt: string | null;
  endedAt: string | null;
  endReason: MonitorEndReason | null;
}

/** Nega tinglab bo'lmaydi: telefoniya ulanmagan, provayder bu amallarni bermaydi, nazoratchiga telefon biriktirilmagan. */
export type MonitorUnavailable = 'TELEPHONY_NOT_CONFIGURED' | 'MONITOR_UNSUPPORTED' | 'PHONE_MISSING';

export interface MonitorAccess {
  enabled: boolean;
  reason: MonitorUnavailable | null;
  /** Nazoratchining o'z telefoni (tizim shunga qo'ng'iroq qiladi); yo'q — null. */
  phone: { kind: 'EXTENSION' | 'MOBILE'; value: string } | null;
}

/** `GET /supervisor/live-calls` javobi (taklif). `session` — faol seans yoki oxirgi 60 soniyada tugagani (sababi uchun). */
export interface LiveCallsResponse {
  items: LiveCall[];
  monitor: MonitorAccess;
  session: MonitorSession | null;
  generatedAt: string;
}

/**
 * Ekran ma'lumoti. `server` — taklif endpointi bor; `calls` — u serverda hali yo'q (404 «Cannot GET»): ro'yxat haqiqiy
 * qo'ng'iroqlar hisobotidan (`GET /calls?recording=LIVE` — suhbatdagilar), tinglash amallari yo'q.
 */
export interface LiveCallsView {
  source: 'server' | 'calls';
  items: LiveCall[];
  monitor: MonitorAccess | null;
  session: MonitorSession | null;
}

/** `POST|PATCH /supervisor/live-calls/{callId}/monitor` tanasi. */
export interface MonitorInput {
  mode: MonitorMode;
}

/** Ro'yxat filtri: hammasi, suhbatda, ulanmoqda. */
export const LIVE_FILTERS = ['all', 'talking', 'ringing'] as const;
export type LiveFilter = (typeof LIVE_FILTERS)[number];

/** Seans telefoni jiringlayotganda ro'yxat tezroq so'raladi — ulangani 2 s ichida ko'rinsin. */
export const CONNECTING_POLL_MS = 2_000;
