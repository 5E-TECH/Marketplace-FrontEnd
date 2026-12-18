import { isUzMobileNumber } from '../../../shared/lib/phone';
import type { BlacklistCounts, BlacklistEntry, BlacklistEvidence, BlacklistQuery, BlacklistTerm, BlacklistType } from '../model/blacklistTypes';
import type { FraudAction } from '../model/fraudTypes';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Telefon niqobi (savol 25): ekranda faqat oxirgi 4 raqam — `****4567`. Server niqoblab beradi; bu himoya —
 * to'liq raqam kelib qolsa ham ko'rinmasin.
 */
export function maskPhoneValue(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 4) return value.includes('*') ? value : '****';
  return `****${digits.slice(-4)}`;
}

/** Ro'yxatdagi qiymat: telefon — niqobda, IP va qurilma — o'zicha. */
export const displayValue = (entry: Pick<BlacklistEntry, 'type' | 'value'>) => (entry.type === 'PHONE' ? maskPhoneValue(entry.value) : entry.value);

/** Muddati o'tganmi (server `status` i yoki `expiresAt` hozirdan oldin). */
export function isExpired(entry: Pick<BlacklistEntry, 'status' | 'expiresAt'>, now = Date.now()): boolean {
  return entry.status === 'EXPIRED' || (entry.expiresAt !== null && Date.parse(entry.expiresAt) <= now);
}

const toText = (value: unknown) => (typeof value === 'string' && value ? value : typeof value === 'number' ? String(value) : null);

/** Dalil: rad etishlar soni va lidlar (backend `{ leadId, rejections }`, taklif `{ leadIds, rejections }`). */
export function readEvidence(evidence: Record<string, unknown> | null | undefined): BlacklistEvidence {
  const source = evidence ?? {};
  const rejections = typeof source.rejections === 'number' ? source.rejections : Number(source.rejections) || null;
  const many = Array.isArray(source.leadIds) ? source.leadIds.map(toText).filter((id): id is string => Boolean(id)) : [];
  const single = toText(source.leadId);
  const leadIds = many.length ? many : single ? [single] : [];
  return { rejections, leadIds };
}

/**
 * Taklif endpointi yo'q (404): `BLACKLIST` choralaridan (LID-4: 2 marta rad etgan raqam) ro'yxat. Backend bir raqam
 * uchun bitta chora yozadi va chiqarish yo'q — hammasi faol, muddatsiz.
 */
export function blacklistFromActions(actions: readonly FraudAction[]): BlacklistEntry[] {
  const byTarget = new Map<string, BlacklistEntry>();
  const ordered = [...actions].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || Number(a.id) - Number(b.id));
  for (const action of ordered) {
    if (action.action !== 'BLACKLIST' || action.targetType !== 'PHONE') continue;
    byTarget.set(action.target, {
      id: `action-${action.id}`,
      type: 'PHONE',
      value: maskPhoneValue(action.target),
      source: action.actorId ? 'MANUAL' : 'AUTO',
      reason: action.reason,
      evidence: readEvidence(action.evidence),
      createdAt: action.createdAt,
      expiresAt: null,
      status: 'ACTIVE',
      addedBy: action.actorId,
      addedByName: action.actorName ?? null,
      customerName: action.targetName ?? null,
    });
  }
  return [...byTarget.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Yorliq sonlari: faol telefonlar, IP, qurilmalar va muddati tugaganlar. */
export function blacklistCounts(items: readonly BlacklistEntry[], now = Date.now()): BlacklistCounts {
  const active = items.filter((item) => !isExpired(item, now));
  const count = (type: BlacklistType) => active.filter((item) => item.type === type).length;
  return { all: active.length, PHONE: count('PHONE'), IP: count('IP'), DEVICE: count('DEVICE'), expired: items.length - active.length };
}

/** Qidiruv: telefonning oxirgi raqamlari (niqobdan), IP yoki qurilma qismi, mijoz ismi. */
export function matchesBlacklistSearch(entry: BlacklistEntry, search: string): boolean {
  const query = search.trim().toLocaleLowerCase('uz');
  if (!query) return true;
  const digits = query.replace(/\D/g, '');
  if (entry.type === 'PHONE') {
    const shown = displayValue(entry).replace(/\D/g, '');
    return (digits.length > 0 && digits.length <= 4 && shown.endsWith(digits)) || (entry.customerName ?? '').toLocaleLowerCase('uz').includes(query);
  }
  return entry.value.toLocaleLowerCase('uz').includes(query);
}

/** 404 dagi ro'yxat filtri (server filtri bilan bir xil ma'no). */
export function filterBlacklist(items: readonly BlacklistEntry[], query: Omit<BlacklistQuery, 'page' | 'limit'>, now = Date.now()): BlacklistEntry[] {
  return items.filter((item) => (!query.type || item.type === query.type)
    && (!query.source || item.source === query.source)
    && (!query.status || (query.status === 'EXPIRED') === isExpired(item, now))
    && (!query.search || matchesBlacklistSearch(item, query.search)));
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6 = /^(?=.*:)[0-9a-f:]{2,39}$/i;

/** IP: IPv4 (`185.12.40.7`) yoki IPv6. */
export function isValidIp(value: string): boolean {
  const ip = value.trim();
  if (IPV4.test(ip)) return true;
  return IPV6.test(ip) && (ip.match(/::/g) ?? []).length <= 1 && ip.split(':').every((part) => part.length <= 4);
}

/** Qurilma identifikatori: 4–128 belgi, bo'shliqsiz. */
export const isValidDevice = (value: string) => /^[\w.:-]{4,128}$/.test(value.trim());

export interface BlacklistDraft {
  type: BlacklistType;
  /** Telefon: mahalliy 9 raqam (`PhoneInput`); IP va qurilma — matn. */
  value: string;
  reason: string;
  term: BlacklistTerm;
}

export const emptyBlacklistDraft = (type: BlacklistType = 'PHONE'): BlacklistDraft => ({ type, value: '', reason: '', term: null });

/** Qiymat to'g'rimi (xato matni kerak bo'lsa — qaysi xil). */
export function blacklistValueError(draft: Pick<BlacklistDraft, 'type' | 'value'>): 'empty' | 'phone' | 'ip' | 'device' | null {
  const value = draft.value.trim();
  if (!value) return 'empty';
  if (draft.type === 'PHONE') return isUzMobileNumber(value) ? null : 'phone';
  if (draft.type === 'IP') return isValidIp(value) ? null : 'ip';
  return isValidDevice(value) ? null : 'device';
}

/** «Qo‘shish» faqat qiymat to'g'ri va sabab yozilgan bo'lsa ochiq (TC6). */
export const blacklistDraftValid = (draft: BlacklistDraft) => blacklistValueError(draft) === null && draft.reason.trim().length > 0 && draft.reason.trim().length <= 500;

/** Server tanasi: telefon `+998…` (E.164), muddat — hozirdan N kun. */
export function blacklistBody(draft: BlacklistDraft, now = Date.now()) {
  const value = draft.type === 'PHONE' ? `+998${draft.value.trim()}` : draft.value.trim();
  return { type: draft.type, value, reason: draft.reason.trim(), expiresAt: draft.term === null ? null : new Date(now + draft.term * DAY_MS).toISOString() };
}
