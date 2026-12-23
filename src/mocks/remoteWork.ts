import { fail } from './utils';

/**
 * Masofadan ishlash ruxsati (BE-78, DZ-11): operator telefon yoki planshetdan faqat admin ruxsati bilan ishlaydi.
 * Backenddagidek: so'rov masofaviy — `X-Client-Platform: mobile` yoki mobil User-Agent (`isRemoteClient`); ruxsatsiz
 * operatorning har yopiq so'rovi (va kirish) — 403 `REMOTE_ACCESS_DENIED`. Faqat OPERATOR_LEAD tekshiriladi.
 * Playwright handler'lari test jarayonida ishlaydi — test shu funksiyalarni to'g'ridan-to'g'ri chaqiradi.
 */

/** Backend `MOBILE_USER_AGENT`: telefon va planshet brauzerlari. */
const MOBILE_USER_AGENT = /\b(?:iPhone|iPad|iPod|Android|Mobile)\b/;

/** Backend `REMOTE_GATED_ROLES`. */
const GATED_ROLES = ['OPERATOR_LEAD'];

/** Namuna: Temur K. (mobil raqam biriktirilgan) — ruxsat berilgan; qolganlar — sukut bo'yicha o'chiq. */
const seed = () => new Set(['U-1062']);

let allowed = seed();

export function resetMockRemoteWork(): void {
  allowed = seed();
}

/** `users.remote_allowed`. */
export const mockRemoteAllowed = (userId: string): boolean => allowed.has(userId);

/** Test va admin `PUT …/remote-access`: ruxsatni to'g'ridan-to'g'ri qo'yish. */
export function setMockRemoteAllowed(userId: string, value: boolean): void {
  if (value) allowed.add(userId);
  else allowed.delete(userId);
}

/** Backend `isRemoteClient`: sarlavha faqat «masofaviy» tomonga ishlaydi (`web` yuborgan telefon brauzeri — baribir masofaviy). */
export function isRemoteRequest(request: Request): boolean {
  if ((request.headers.get('x-client-platform') ?? '').trim().toLowerCase() === 'mobile') return true;
  return MOBILE_USER_AGENT.test(request.headers.get('user-agent') ?? '');
}

/** Ruxsat tekshiriladigan, lekin ruxsati yo'q foydalanuvchi (backend `remote-access.gate`). */
export const remoteGated = (user: { id: string; role: string } | null): boolean => Boolean(user && GATED_ROLES.includes(user.role) && !allowed.has(user.id));

/** Faqat operatorda: masofaviy so'rovda telefon turi MOBILE bo'lishi kerak (`RemoteMobileGuard`). */
export const remoteMobileChecked = (user: { role: string } | null, request: Request): boolean => Boolean(user && GATED_ROLES.includes(user.role) && isRemoteRequest(request));

export const remoteDenied = () => fail(403, 'REMOTE_ACCESS_DENIED', 'Telefon yoki planshetdan ishlashga ruxsat yo‘q. Kompyuterdan kiring yoki adminga murojaat qiling');

export const mobileMissing = () => fail(409, 'OPERATOR_MOBILE_MISSING', 'Telefondan ishlash uchun mobil raqamingiz biriktirilmagan. Adminga murojaat qiling');
