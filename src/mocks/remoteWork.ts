/**
 * Masofadan ishlash ruxsati (FE-50, taklif docs/api-taklif/fe-50-operator-masofaviy.md): operator ish joyi telefon va
 * planshetda faqat ruxsat bilan. Backendda hali yo'q — mock taklif bo'yicha ishlaydi; `mockRemoteWork=absent` cookie bilan
 * hozirgi backenddagidek: maydon yo'q, `PATCH …/remote-work` — 404, `X-Client-Device` e'tiborsiz.
 * Playwright handler'lari test jarayonida ishlaydi — test shu funksiyalarni to'g'ridan-to'g'ri chaqiradi.
 */

export interface MockRemoteActor {
  id: string;
  name: string;
  role: string;
}

export interface MockRemoteWork {
  allowed: boolean;
  pending: { at: string; by: MockRemoteActor; comment: string | null } | null;
  grantedAt: string | null;
  grantedBy: MockRemoteActor | null;
  revokedAt: string | null;
  revokedBy: MockRemoteActor | null;
  revokeMode: 'AFTER_CALL' | 'NOW' | null;
  closedAt: string | null;
  lastRemoteAt: string | null;
}

export type MockRemoteDevice = 'PHONE' | 'TABLET';

const OFF: MockRemoteWork = {
  allowed: false, pending: null, grantedAt: null, grantedBy: null, revokedAt: null, revokedBy: null, revokeMode: null, closedAt: null, lastRemoteAt: null,
};
const NODIRA: MockRemoteActor = { id: 'U-0007', name: 'Nodira Karimova', role: 'ADMIN' };
const DAY = 86_400_000;

/** Namuna: Temur K. (mobil raqam biriktirilgan) — 4 kun oldin yoqilgan; qolganlar — sukut bo'yicha o'chiq. */
function seed(): Map<string, MockRemoteWork> {
  const at = new Date(Date.now() - 4 * DAY).toISOString();
  return new Map([['U-1062', { ...OFF, allowed: true, grantedAt: at, grantedBy: NODIRA, lastRemoteAt: new Date(Date.now() - DAY).toISOString() }]]);
}

let store = seed();
/** Oxirgi marta telefon yoki planshetdan so'rov kelgan payt (admin «Hozir» qatori). */
let seen = new Map<string, { device: MockRemoteDevice; at: number }>();

export function resetMockRemoteWork(): void {
  store = seed();
  seen = new Map();
}

export const mockRemoteWork = (operatorId: string): MockRemoteWork => store.get(operatorId) ?? OFF;

/** Javobdagi `RemoteWorkDto`: `callPhone` — operatorga biriktirilgan MOBILE raqam (BE-15 `operator_phone`), bo'lmasa null. */
export function remoteWorkDto(operatorId: string, phone: { kind: string; value: string } | null) {
  return { ...mockRemoteWork(operatorId), callPhone: phone?.kind === 'MOBILE' ? phone.value : null };
}

/** `mockRemoteWork=absent` — hozirgi backend: taklif maydoni va endpointi yo'q. */
export const remoteWorkAbsent = (cookies: Record<string, string>) => (cookies.mockRemoteWork ?? '').split(',').includes('absent');

/** So'rov sarlavhasidagi qurilma (taklif §3): faqat telefon va planshet; boshqasi — kompyuter. */
export function remoteDeviceOf(request: Request): MockRemoteDevice | null {
  const value = request.headers.get('x-client-device');
  return value === 'PHONE' || value === 'TABLET' ? value : null;
}

export function touchMockRemote(operatorId: string, device: MockRemoteDevice): void {
  seen.set(operatorId, { device, at: Date.now() });
  const remote = store.get(operatorId);
  if (remote) remote.lastRemoteAt = new Date().toISOString();
}

/** 2 daqiqa ichida telefon yoki planshetdan so'rov bo'lgan bo'lsa — qurilma. */
export function mockRemoteSeen(operatorId: string): { device: MockRemoteDevice; at: string } | null {
  const item = seen.get(operatorId);
  return item && Date.now() - item.at <= 2 * 60_000 ? { device: item.device, at: new Date(item.at).toISOString() } : null;
}

export function grantMockRemoteWork(operatorId: string, actor: MockRemoteActor): MockRemoteWork {
  const before = mockRemoteWork(operatorId);
  const next: MockRemoteWork = { ...before, allowed: true, pending: null, grantedAt: new Date().toISOString(), grantedBy: actor, closedAt: null };
  store.set(operatorId, next);
  return next;
}

/**
 * O'chirish: «Hozir» — darhol yopiladi; «Suhbatdan keyin» — bron bo'lsa kutiladi (`pending`), bo'lmasa darhol yopiladi.
 * Bron va qo'ng'iroqni chaqiruvchi (operator store) hal qiladi.
 */
export function revokeMockRemoteWork(operatorId: string, actor: MockRemoteActor, mode: 'AFTER_CALL' | 'NOW', comment: string | null, waits: boolean): MockRemoteWork {
  const at = new Date().toISOString();
  const before = mockRemoteWork(operatorId);
  const next: MockRemoteWork = mode === 'AFTER_CALL' && waits
    ? { ...before, allowed: true, pending: { at, by: actor, comment }, revokedAt: at, revokedBy: actor, revokeMode: mode }
    : { ...before, allowed: false, pending: null, revokedAt: at, revokedBy: actor, revokeMode: mode, closedAt: at };
  store.set(operatorId, next);
  return next;
}

/** «Suhbatdan keyin» kutilayotgan bo'lsa yopadi (oxirgi bron natijasi saqlandi yoki bron muddati tugadi). */
export function closeMockRemotePending(operatorId: string): boolean {
  const remote = store.get(operatorId);
  if (!remote?.pending) return false;
  store.set(operatorId, { ...remote, allowed: false, pending: null, closedAt: new Date().toISOString() });
  return true;
}

/** Test: holatni to'g'ridan-to'g'ri qo'yish (masalan, ruxsat oldindan berilgan). */
export function setMockRemoteWork(operatorId: string, patch: Partial<MockRemoteWork>): void {
  store.set(operatorId, { ...mockRemoteWork(operatorId), ...patch });
}
