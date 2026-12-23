import { deviceOf } from './fixtures/staff';
import { findMockUserById, type MockAccount } from './fixtures/users';
import { mockRemoteAllowed } from './remoteWork';
import { fail } from './utils';

/**
 * Bitta hisob — bitta qurilma (FE-69, TEL-10; taklif BE-94 — docs/api-taklif/fe-69-qurilma-boglash.md). Masofadan
 * ishlash ruxsati bor operator kirganda shu qurilma (`X-Device-Id`) bog'lanadi; boshqa qurilmadan kirsa yangisi bog'lanadi,
 * eskisining keyingi so'rovi va refresh — 401 `SESSION_REPLACED` (`replacedBy`). Admin «Qurilmani ajratish» — bog'lash
 * o'chadi, shu qurilmaning keyingi so'rovi oddiy 401 («Sessiya tugadi»).
 * Mock tokenlarida sessiya ID si (`sid`) yo'q — qurilma `X-Device-Id` sarlavhasidan taniladi; sarlavhasiz so'rov
 * (testlardagi to'g'ridan-to'g'ri `fetch`) tekshirilmaydi. Backendda bu sessiya oilasining tugash sababi bo'ladi (§2).
 */
export const DEVICE_ID_HEADER = 'x-device-id';
/** Taklif §1: mobil ilova modeli — o'zi yuboradi; brauzer yubormaydi. */
const DEVICE_MODEL_HEADER = 'x-device-model';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MockDevice {
  client: 'APP' | 'WEB';
  model: string | null;
  browser: string | null;
  os: string | null;
}

interface Binding extends MockDevice {
  deviceId: string;
  boundAt: string;
  lastSeenAt: string;
}

type Ended = { kind: 'REPLACED'; at: string; by: MockDevice } | { kind: 'UNBOUND' };

/** Namuna: Temur K. (masofadan ishlash ruxsati bor) — Android ilovada; qolganlar bog'lanmagan. */
const SEED_DEVICE_ID = '5d0c8a2e-7b41-4e3f-9a6d-1c2b3e4f5a60';
function seed(): Map<string, Binding> {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  return new Map([['U-1062', { deviceId: SEED_DEVICE_ID, client: 'APP', model: 'Samsung Galaxy A54', browser: null, os: 'Android', boundAt: ago(9 * 24 * 60), lastSeenAt: ago(12) }]]);
}

let bindings = seed();
/** `${userId}|${deviceId}` — bu qurilmadagi sessiya nima uchun tugagan. */
let ended = new Map<string, Ended>();
const keyOf = (userId: string, deviceId: string) => `${userId}|${deviceId}`;

export function resetMockDeviceBinding(): void {
  bindings = seed();
  ended = new Map();
}

/** So'rovdagi qurilma ID si; noto'g'ri yoki yo'q — null (taklif §1: server bunday kirishni bog'lamaydi). */
export function deviceIdOf(request: Request): string | null {
  const value = (request.headers.get(DEVICE_ID_HEADER) ?? '').trim();
  return UUID.test(value) ? value.toLowerCase() : null;
}

/** Ilova (`X-Device-Model` bor) yoki brauzer — User-Agent dan (BE-25 sessiyalaridagidek). */
export function deviceFromRequest(request: Request): MockDevice {
  const { browser, os } = deviceOf(request.headers.get('user-agent'));
  const model = (request.headers.get(DEVICE_MODEL_HEADER) ?? '').trim().slice(0, 80) || null;
  const known = (value: string) => (value === 'Brauzer' || value === '—' ? null : value);
  return model ? { client: 'APP', model, browser: null, os: known(os) } : { client: 'WEB', model: null, browser: known(browser), os: known(os) };
}

/** Bog'lanadigan hisob (taklif §1): masofadan ishlash ruxsati bor operator. */
const bindable = (account: MockAccount) => account.role === 'OPERATOR_LEAD' && mockRemoteAllowed(account.id);

const deviceView = ({ client, model, browser, os }: MockDevice): MockDevice => ({ client, model, browser, os });

/**
 * Muvaffaqiyatli kirish (parol yoki 2FA): qurilmani bog'laydi. Boshqa qurilma bog'langan bo'lsa — u «almashtirildi»
 * (keyingi so'rovi 401 `SESSION_REPLACED`). Natija — almashtirilgan eski qurilma (audit uchun) yoki null.
 */
export function bindMockDevice(account: MockAccount, request: Request): { previous: MockDevice; device: MockDevice } | null {
  const deviceId = deviceIdOf(request);
  if (!deviceId || !bindable(account)) return null;
  const now = new Date().toISOString();
  const device = deviceFromRequest(request);
  const current = bindings.get(account.id);
  ended.delete(keyOf(account.id, deviceId));
  if (current?.deviceId === deviceId) {
    bindings.set(account.id, { ...current, ...device, lastSeenAt: now });
    return null;
  }
  bindings.set(account.id, { deviceId, ...device, boundAt: now, lastSeenAt: now });
  if (!current) return null;
  ended.set(keyOf(account.id, current.deviceId), { kind: 'REPLACED', at: now, by: device });
  return { previous: deviceView(current), device };
}

/**
 * Qurilma sessiyasi tugaganmi: almashtirilgan — 401 `SESSION_REPLACED` + `replacedBy`; ajratilgan — oddiy 401
 * (backend BE-25 sessiyasi bekor qilingandagidek). Bog'langan qurilma — oxirgi faollik yangilanadi.
 */
export function deviceSessionEnded(account: MockAccount | null, request: Request): Response | null {
  const deviceId = deviceIdOf(request);
  if (!account || !deviceId) return null;
  const mark = ended.get(keyOf(account.id, deviceId));
  if (!mark) {
    const binding = bindings.get(account.id);
    if (binding?.deviceId === deviceId) binding.lastSeenAt = new Date().toISOString();
    return null;
  }
  if (mark.kind === 'UNBOUND') return fail(401, 'UNAUTHENTICATED', 'Token bekor qilingan, qayta tizimga kiring');
  return fail(401, 'SESSION_REPLACED', 'Hisobingizga boshqa qurilmadan kirildi', undefined, { replacedBy: { ...mark.by, at: mark.at } });
}

/** Admin «Qurilmani ajratish»: bog'lash o'chadi, shu qurilma sessiyasi tugaydi. Bog'lanmagan bo'lsa — null. */
export function unbindMockDevice(account: MockAccount): MockDevice | null {
  const binding = bindings.get(account.id);
  if (!binding) return null;
  bindings.delete(account.id);
  ended.set(keyOf(account.id, binding.deviceId), { kind: 'UNBOUND' });
  return deviceView(binding);
}

/** Masofadan ishlash ruxsati olinganda (taklif §5): bog'lash o'chadi (sessiyalar BE-78 bo'yicha baribir tugaydi). */
export function clearMockDevice(userId: string): void {
  bindings.delete(userId);
}

/** `GET /admin/operators/devices`: o'chirilmagan operatorlar, ID bo'yicha. */
export function mockDeviceBindings() {
  return [...bindings.entries()]
    .flatMap(([operatorId, binding]) => {
      const account = findMockUserById(operatorId);
      if (!account || account.isDeleted || account.role !== 'OPERATOR_LEAD') return [];
      return [{ operatorId, ...deviceView(binding), boundAt: binding.boundAt, lastSeenAt: binding.lastSeenAt }];
    })
    .sort((a, b) => a.operatorId.localeCompare(b.operatorId));
}

/** Test: operator qaysi qurilmaga bog'langan (ID si). */
export const mockBoundDeviceId = (userId: string): string | null => bindings.get(userId)?.deviceId ?? null;
