import type { ClientDevice } from '../../../shared/lib/clientDevice';
import { tashkentDate } from '../../../shared/lib/tashkentTime';

/**
 * Masofadan ishlash (FE-50, DZ-11): admin ruxsat bersa operator ish joyi telefon va planshetda ham ochiladi.
 * Backendda hali yo'q — taklif `RemoteWorkDto` (docs/api-taklif/fe-50-operator-masofaviy.md §1). Maydon kelmasa
 * (hozirgi backend) — ruxsat yo'q deb hisoblanadi: telefon va planshetda «Ish joyi faqat kompyuterda».
 */
export interface RemoteWorkActor {
  id: string;
  name: string;
  role: string;
}

export type RemoteRevokeMode = 'AFTER_CALL' | 'NOW';

export interface RemoteWork {
  /** Telefon va planshetda ish joyi ochiladi («Suhbatdan keyin» kutilayotganda ham — joriy bron yopilguncha). */
  allowed: boolean;
  /** «Suhbatdan keyin» o'chirildi: yangi lid berilmaydi, joriy bronlar yopilgach telefondagi ish joyi yopiladi. */
  pending: { at: string; by: RemoteWorkActor; comment: string | null } | null;
  grantedAt: string | null;
  grantedBy: RemoteWorkActor | null;
  revokedAt: string | null;
  revokedBy: RemoteWorkActor | null;
  revokeMode: RemoteRevokeMode | null;
  /** Telefondagi ish joyi amalda yopilgan payt (o'chirish yakunlandi). */
  closedAt: string | null;
  /** Oxirgi marta telefon yoki planshetdan kirilgan payt; hech qachon — null. */
  lastRemoteAt: string | null;
  /**
   * Provayder avval shu raqamga qiladi (BE-15 `operator_phone`, faqat MOBILE). Mobil raqam biriktirilmagan — null:
   * telefon va planshetda lid berilmaydi («Qo'ng'iroq ulanmagan»).
   */
  callPhone: string | null;
}

/** Admin kartasidagi «Hozir» qatori (taklif §1, faqat admin javobida): telefon yoki planshetda faol bo'lsa. */
export interface RemoteWorkActivity {
  device: 'PHONE' | 'TABLET';
  seenAt: string;
  state: 'ONLINE' | 'BREAK' | 'OFFLINE';
  bookings: number;
  maxBookings: number;
  lead: { id: string; customerName: string; bookedUntil: string | null } | null;
  /** Joriy qo'ng'iroq: `answeredAt` yo'q — hali jiringlamoqda. */
  call: { requestedAt: string; answeredAt: string | null } | null;
  /** Bugungi rejalashtirilgan qo'ng'iroqlar vaqti (operatorda qoladi). */
  callbacksToday: string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

function actorOf(value: unknown): RemoteWorkActor | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const name = text(value.name);
  if ((typeof id !== 'string' && typeof id !== 'number') || !name) return null;
  return { id: String(id), name, role: text(value.role) ?? '' };
}

/** Javobdagi `remoteWork`: kelmasa yoki shakli noto'g'ri bo'lsa — null (ruxsat yo'q). */
export function parseRemoteWork(value: unknown): RemoteWork | null {
  if (!isRecord(value) || typeof value.allowed !== 'boolean') return null;
  const pending = isRecord(value.pending) ? value.pending : null;
  const pendingBy = pending ? actorOf(pending.by) : null;
  const mode = value.revokeMode === 'AFTER_CALL' || value.revokeMode === 'NOW' ? value.revokeMode : null;
  return {
    allowed: value.allowed,
    pending: pending && pendingBy && text(pending.at) ? { at: text(pending.at) ?? '', by: pendingBy, comment: text(pending.comment) } : null,
    grantedAt: text(value.grantedAt),
    grantedBy: actorOf(value.grantedBy),
    revokedAt: text(value.revokedAt),
    revokedBy: actorOf(value.revokedBy),
    revokeMode: mode,
    closedAt: text(value.closedAt),
    lastRemoteAt: text(value.lastRemoteAt),
    callPhone: text(value.callPhone),
  };
}

export function parseRemoteActivity(value: unknown): RemoteWorkActivity | null {
  if (!isRecord(value) || (value.device !== 'PHONE' && value.device !== 'TABLET') || !text(value.seenAt)) return null;
  const state = value.state === 'ONLINE' || value.state === 'BREAK' ? value.state : 'OFFLINE';
  const lead = isRecord(value.lead) && text(value.lead.id) ? { id: text(value.lead.id) ?? '', customerName: text(value.lead.customerName) ?? '', bookedUntil: text(value.lead.bookedUntil) } : null;
  const call = isRecord(value.call) && text(value.call.requestedAt) ? { requestedAt: text(value.call.requestedAt) ?? '', answeredAt: text(value.call.answeredAt) } : null;
  return {
    device: value.device,
    seenAt: text(value.seenAt) ?? '',
    state,
    bookings: typeof value.bookings === 'number' ? value.bookings : 0,
    maxBookings: typeof value.maxBookings === 'number' ? value.maxBookings : 5,
    lead,
    call,
    callbacksToday: Array.isArray(value.callbacksToday) ? value.callbacksToday.filter((item): item is string => typeof item === 'string') : [],
  };
}

/**
 * Ish joyi qaysi holatda ochiladi:
 * - `desktop` — kompyuter: hech narsa o'zgarmaydi (mezon 6);
 * - `loading` — holat hali kelmagan (32-kadr);
 * - `blocked` — ruxsat yo'q yoki backend maydonni bermaydi (1, 29-kadrlar, TC1);
 * - `open` — ruxsat bor (TC2);
 * - `ending` — «Suhbatdan keyin»: yangi lid yo'q, joriy suhbat va natija davom etadi (4-kadr);
 * - `closed` — bugun o'chirildi va telefondagi ish joyi yopildi (5, 6, 30-kadrlar, TC4).
 */
export type RemoteGate = 'desktop' | 'loading' | 'blocked' | 'open' | 'ending' | 'closed';

export function remoteGate(device: ClientDevice, state: { remoteWork?: RemoteWork | null } | undefined, now: number): RemoteGate {
  if (device === 'DESKTOP') return 'desktop';
  if (!state) return 'loading';
  const remote = state.remoteWork;
  if (!remote) return 'blocked';
  if (remote.allowed) return remote.pending ? 'ending' : 'open';
  // Yopilgan ish joyi kartasi faqat shu kuni — ertasiga oddiy «Ish joyi faqat kompyuterda».
  if (remote.closedAt && tashkentDate(Date.parse(remote.closedAt)) === tashkentDate(now)) return 'closed';
  return 'blocked';
}

/** Masofaviy rejim: ish joyi telefon yoki planshetda ochiq (navbat, karta, qo'ng'iroq). */
export const isRemoteOpen = (gate: RemoteGate) => gate === 'open' || gate === 'ending';

/** Server telefon/planshetdagi so'rovni ruxsatsiz rad etdi (taklif §3) — holat darhol qayta so'raladi. */
export const REMOTE_WORK_REQUIRED = 'REMOTE_WORK_REQUIRED';
/** «Suhbatdan keyin» kutilmoqda — `POST /operator/leads/next` rad etiladi (taklif §3). */
export const REMOTE_WORK_ENDING = 'REMOTE_WORK_ENDING';
/** Backend (BE-15 `CallErrorCode`): operatorga telefon biriktirilmagan; telefondan lid olishda — mobil raqam yo'q (taklif §3). */
export const OPERATOR_PHONE_MISSING = 'OPERATOR_PHONE_MISSING';

/**
 * Mijoz raqami — faqat oxirgi 4 raqam (backend `maskPhone`: `****4567`). Boshqa shakl kelsa ham to'liq raqam
 * ko'rsatilmaydi: oxirgi 4 raqam olinadi.
 */
export function lastFourMasked(phoneMasked: string | null | undefined): string {
  const digits = (phoneMasked ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? `****${digits.slice(-4)}` : '****';
}

