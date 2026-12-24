import { http } from 'msw';
import { db } from '../db';
import type { MockAuditEntry } from '../fixtures/staff';
import { freshTwoFactorAccount } from '../fixtures/twoFactor';
import { allMockAccounts, createMockSellerAccount, createMockStaff, digitsOf, findMockUser, findMockUserById, isIndependentMockOperator, revokeMockSessions, type MockAccount } from '../fixtures/users';
import { currentLegalRow, markMockUnsignedAccount } from '../legalStore';
import { clearMockPasswordAttempts, passwordChangeRequired, SMS_LOGIN_ROLES, smsLoginOn, smsOpen } from '../passwordLogin';
import { isUzMobileNumber } from '../../shared/lib/phone';
import { linkMockWholesalerOwner, mockWholesalerOwnerSlot } from './wholesalers';
import { MOCK_OPERATORS } from '../orderStore';
import { deleteMockOperatorPhone, mockOperatorPhone, setMockOperatorPhone } from '../telephony';
import { API, fail, ok, pageOf } from '../utils';
import { currentMockUser } from './auth';
import { mockQueueOperator, releaseMockRemoteOperator } from './operator';
import { mockRemoteAllowed, setMockRemoteAllowed } from '../remoteWork';
import { clearMockDevice, mockDeviceBindings, unbindMockDevice } from '../deviceBinding';

/**
 * Foydalanuvchilar va xodimlar (FE-15): backend `/admin/users`, `/admin/team` (BE-05, BE-26, BE-27) va taklif
 * endpointlari — docs/api-taklif/fe-15-admin-foydalanuvchilar.md. Mock taklif bo'yicha ishlaydi (masalan, admin ham
 * xodim qo'shadi va rol beradi); backenddagi hozirgi farq hujjatda.
 */
const KNOWN_ROLES = ['AFFILIATE', 'WHOLESALER', 'OPERATOR_LEAD', 'SUPERVISOR', 'WAREHOUSE', 'FINANCE', 'ADMIN', 'SUPERADMIN'];
const STAFF_ROLES = ['OPERATOR_LEAD', 'SUPERVISOR', 'WAREHOUSE', 'FINANCE', 'ADMIN', 'SUPERADMIN'];
const ADMIN_ROLES = ['ADMIN', 'SUPERADMIN'];
/** Bu rollar hisobini faqat superadmin boshqaradi (blok, rol); parolini ham — 13-qaror [taklif]. */
const PRIVILEGED = ['ADMIN', 'SUPERADMIN'];
export const PHONE = /^\+998\d{9}$/;
const SANCTIONS = ['NONE', 'WARNING', 'HOLD'];
/** Oxirgi kirish bo'yicha kamayish; hali kirmaganlar oxirida. */
const byLastLogin = (a: { lastLoginAt?: string | null; createdAt: string }, b: { lastLoginAt?: string | null; createdAt: string }) => (b.lastLoginAt ?? '').localeCompare(a.lastLoginAt ?? '') || b.createdAt.localeCompare(a.createdAt);
const MOCK_IP = '127.0.0.1';

type Actor = { actor: MockAccount; denied?: undefined } | { actor?: undefined; denied: Response };

export function guard(request: Request, cookies: Record<string, string>, roles: readonly string[] = ADMIN_ROLES): Actor {
  const actor = currentMockUser(request, cookies);
  if (!actor) return { denied: fail(401, 'UNAUTHENTICATED', 'Token bekor qilingan, qayta tizimga kiring') };
  if (!roles.includes(actor.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas') };
  return { actor };
}

export const invalid = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, error: message }] });

/** `ValidationPipe` xatosi (backend): `message` — massiv, `details` — har maydon. */
export const rejected = (errors: ReadonlyArray<{ field: string; error: string }>) =>
  fail(400, 'VALIDATION_ERROR', errors.map((item) => item.error), undefined, { details: errors.map((item) => ({ ...item })) });

/** `forbidNonWhitelisted`: ruxsat etilmagan maydon — «property X should not exist». */
export const extraFields = (keys: Iterable<string>, allowed: readonly string[]) =>
  [...new Set(keys)].filter((key) => !allowed.includes(key)).map((field) => ({ field, error: `property ${field} should not exist` }));

export function audit(actor: MockAccount, action: string, target: MockAccount, meta: Record<string, unknown> = {}) {
  const entry: MockAuditEntry = {
    id: `UA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(),
    actorId: actor.id, actorName: actor.name, action, entityType: 'User', entityId: target.id, meta: { ip: MOCK_IP, ...meta },
  };
  db.userAudit.unshift(entry);
}

function teamView(teamId: string | null) {
  const team = teamId ? db.teams.find((item) => item.id === teamId) : undefined;
  if (!team) return null;
  return { id: team.id, supervisorId: team.supervisorId, supervisorName: findMockUserById(team.supervisorId)?.name ?? '' };
}

/** Sotuvchi: taklif maydonlari (fe-15 §11) — oxirgi kirish, sahifalar (blokda hammasi to'xtaydi), jazo, blok. */
function sellerView(account: MockAccount) {
  const { seller } = account;
  if (!seller) return {};
  const streams = seller.codes.length;
  return {
    lastLoginAt: seller.lastLoginAt, affiliate: { streams, stoppedStreams: account.isBlocked ? streams : 0 },
    sanction: account.isBlocked ? null : seller.sanction, block: account.isBlocked ? seller.block : null,
  };
}

/** `AdminUserDto` (backend) + taklif maydonlari (oxirgi kirish, kim qo'shgan, blok, 2FA tiklash, jamoa). */
export function view(account: MockAccount) {
  const tfa = db.twoFactor.accounts[digitsOf(account.phone)];
  const { staff } = account;
  const [first = '', ...rest] = account.name.split(' ');
  const createdAt = staff?.createdAt ?? '2026-11-01T08:00:00.000Z';
  return {
    id: account.id, role: account.role, name: account.name, firstName: staff?.firstName ?? first, lastName: staff?.lastName ?? rest.join(' '),
    phone: account.phone, email: null, avatarUrl: null, isActive: account.isActive, isBlocked: account.isBlocked, isDeleted: account.isDeleted,
    authVersion: account.authVersion, totpEnabledAt: tfa?.enabledAt ?? null, createdAt, updatedAt: createdAt, language: account.language,
    // BE-140: vaqtinchalik parol hali almashtirilmagan (faqat SMS o'chiq rejimda true).
    mustChangePassword: passwordChangeRequired(account),
    ...(staff ? {
      lastLoginAt: staff.lastLoginAt, createdBy: staff.createdBy, passwordSetAt: staff.passwordSetAt, temporaryPassword: staff.temporaryPassword,
      block: staff.block, twoFactorReset: tfa && !tfa.enabledAt ? tfa.reset : null, team: teamView(staff.teamId),
    } : {}),
    ...sellerView(account),
    // BE-78: ro'yxat va karta foydalanuvchi qatorini (entity) beradi — `remoteAllowed` ham (DTO da hujjatlanmagan).
    remoteAllowed: mockRemoteAllowed(account.id),
  };
}

/** BE-78 `OperatorRemoteAccessDto`: `mobileReady` — operatorga MOBILE telefon biriktirilgan. */
const remoteAccessView = (account: MockAccount, releasedBookings = 0) => ({
  operatorId: account.id, allowed: mockRemoteAllowed(account.id), mobileReady: mockOperatorPhone(account.id)?.kind === 'MOBILE', releasedBookings,
});

/** BE-78 `assertGated`: ruxsat faqat operatorga (GET ham). */
const notOperator = () => fail(400, 'VALIDATION_ERROR', 'Masofadan ishlash ruxsati faqat operatorga beriladi');

/** `PATCH …/role` va `POST /admin/team` qisqa javobi (backend). */
const shortView = (account: MockAccount) => ({
  id: account.id, name: account.name, phone: account.phone, email: null, role: account.role, isActive: account.isActive, isBlocked: account.isBlocked,
  createdAt: account.staff?.createdAt ?? '2026-11-01T08:00:00.000Z', updatedAt: new Date().toISOString(),
});

export const randomPassword = () => Array.from({ length: 16 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[Math.floor(Math.random() * 56)]).join('');

export function targetOf(id: unknown): MockAccount | null {
  const account = typeof id === 'string' ? findMockUserById(id) : null;
  return account && !account.isDeleted ? account : null;
}

const superadminsLeft = () => allMockAccounts().filter((item) => item.role === 'SUPERADMIN' && !item.isDeleted && !item.isBlocked).length;

/** Backend `authVersion`+1: eski access token keyingi so'rovda 401 (blok, rol, tiklash). */
export const bumpAuth = (account: MockAccount) => { account.authVersion += 1; };


/**
 * BE-140 `POST /admin/users` (faqat SUPERADMIN, SMS kod o'chiq rejimda): sotuvchi yoki optovik hisobi. Optovik katalogdagi
 * egasi yo'q optovikka (`wholesalerId`) kabinet egasi bo'lib bog'lanadi (`wholesaler.owner.link`). Vaqtinchalik parol
 * faqat shu javobda, SMS yuborilmaydi; birinchi kirishda parolni almashtirish, sotuvchida keyin oferta. Tartib backenddagidek:
 * DTO (400) → optovik (404, egasi bor — 409) → SMS rejimi (409 `SMS_LOGIN_ENABLED`) → raqam operatori (400
 * `PHONE_OPERATOR_INVALID`) → oferta e'lon qilinganmi (409 `OFFER_NOT_ACCEPTED`, sotuvchi) → raqam band (409
 * `PHONE_ALREADY_REGISTERED`).
 */
async function openSellerAccount(request: Request, cookies: Record<string, string>) {
  const { actor, denied } = guard(request, cookies, ['SUPERADMIN']);
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const problems = extraFields(Object.keys(body), ['role', 'phone', 'name', 'wholesalerId']);
  const role = body.role === 'AFFILIATE' || body.role === 'WHOLESALER' ? body.role : null;
  if (!role) problems.push({ field: 'role', error: 'role AFFILIATE yoki WHOLESALER bo‘lsin' });
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!PHONE.test(phone)) problems.push({ field: 'phone', error: 'Telefon +998XXXXXXXXX formatida bo‘lishi kerak' });
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 100) problems.push({ field: 'name', error: name ? 'name must be shorter than or equal to 100 characters' : 'name must be longer than or equal to 1 characters' });
  const wholesalerId = typeof body.wholesalerId === 'string' || typeof body.wholesalerId === 'number' ? String(body.wholesalerId) : '';
  if ((role === 'WHOLESALER' || body.wholesalerId !== undefined) && !/^[1-9]\d{0,18}$/.test(wholesalerId)) problems.push({ field: 'wholesalerId', error: 'wholesalerId musbat butun son (ID) bo‘lishi kerak' });
  if (problems.length || !role) return rejected(problems);
  if (role === 'AFFILIATE' && body.wholesalerId !== undefined) return invalid('wholesalerId', 'wholesalerId faqat optovik hisobi uchun');
  if (role === 'WHOLESALER') {
    const slot = mockWholesalerOwnerSlot(wholesalerId);
    if (slot === 'NOT_FOUND') return fail(404, 'NOT_FOUND', 'Optovik topilmadi');
    if (slot === 'TAKEN') return fail(409, 'CONFLICT', 'Optovikning kabinet egasi allaqachon bor — parolni uning kartasidan tiklang');
  }
  const closed = smsOpen();
  if (closed) return closed;
  if (!isUzMobileNumber(phone.slice(4))) return fail(400, 'PHONE_OPERATOR_INVALID', 'Bu raqam O‘zbekiston mobil operatoriga tegishli emas', undefined, { details: [{ field: 'phone', error: 'Bu raqam O‘zbekiston mobil operatoriga tegishli emas' }] });
  if (role === 'AFFILIATE' && !(['affiliate-offer', 'personal-data-consent'] as const).every((type) => currentLegalRow(type)?.sections.length)) {
    return fail(409, 'OFFER_NOT_ACCEPTED', 'Sotuvchi ofertasi yoki rozilik matni hali e’lon qilinmagan — avval e’lon qiling');
  }
  const existing = findMockUser(phone);
  if (existing) {
    return fail(409, 'PHONE_ALREADY_REGISTERED', existing.accountOpenedAt ? 'Bu raqamga hisob allaqachon ochilgan — parolni foydalanuvchi kartasidan tiklang' : role === 'WHOLESALER' && existing.role !== 'WHOLESALER' ? 'Bu raqam boshqa foydalanuvchiga tegishli' : 'Bu raqam allaqachon ro‘yxatdan o‘tgan');
  }
  const temporaryPassword = randomPassword();
  const account = createMockSellerAccount({ phone, role, name, password: temporaryPassword });
  clearMockPasswordAttempts([account.phone, account.id]);
  markMockUnsignedAccount(account.id);
  if (role === 'WHOLESALER') {
    linkMockWholesalerOwner(wholesalerId, account, actor.name);
    audit(actor, 'wholesaler.owner.link', account, { ownerUserId: account.id });
  }
  audit(actor, 'user.account.open', account, { role, phoneLast4: phone.slice(-4), ...(role === 'WHOLESALER' ? { wholesalerId } : {}) });
  const wholesaler = role === 'WHOLESALER' ? db.inbound.wholesalers.find((item) => item.id === wholesalerId) : undefined;
  return ok({
    id: account.id, role, name: account.name, phone: account.phone, createdAt: account.accountOpenedAt ?? new Date().toISOString(),
    temporaryPassword, mustChangePassword: true,
    wholesaler: wholesaler ? { id: wholesaler.id, name: wholesaler.name, status: wholesaler.status } : null,
  }, 201);
}

/** Operator jonli holati (queue-summary bilan bir xil); ro'yxatda yo'q — oflayn. */
export const liveOf = (id: string) => {
  const item = MOCK_OPERATORS.find((operator) => operator.id === id);
  return item ? mockQueueOperator(item) : null;
};
export const IN_CALL = ['CONNECTING', 'RINGING', 'IN_CALL', 'WRAP_UP'];
const softphoneAccount = (id: string) => id.replace(/^U-/, '');

/** Taklif §14 (nazoratchi jamoasi): softfon hisobi — raqam operator ID sidan; holat — server ro'yxati (blokda o'chiriladi). */
export function softphoneView(account: MockAccount) {
  const live = liveOf(account.id);
  const registered = !account.isBlocked && account.isActive && live !== null && live.state !== 'OFFLINE';
  return {
    operatorId: account.id, account: softphoneAccount(account.id),
    status: account.isBlocked || !account.isActive ? 'DISABLED' : registered ? 'REGISTERED' : 'UNREGISTERED',
    since: registered ? live.since : null,
    workspace: account.staff?.workspace ?? 'BROWSER',
    neverConnected: !(account.staff?.softphoneConnected ?? false),
    pendingWorkspace: account.staff?.pendingWorkspace ?? null,
  };
}

const asRecord = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {});

/** BE-15 `CALLER_ROLES`: telefon shu rollarga biriktiriladi. */
const PHONE_CALLER_ROLES = ['OPERATOR_LEAD', 'SUPERVISOR', 'SUPERADMIN'];
/** lead-service `setPhone` qoidalari va xabarlari (call.service.ts `EXTENSION`, `MOBILE`). */
const PHONE_RULES = {
  EXTENSION: { pattern: /^\d{2,10}$/, message: 'Ichki raqam 2–10 ta raqam bo‘lishi kerak' },
  MOBILE: { pattern: /^\+998\d{9}$/, message: 'Mobil raqam +998XXXXXXXXX ko‘rinishida bo‘lishi kerak' },
} as const;
export const normalizeMockPhone = (value: string) => value.replace(/[\s()-]/g, '');

/** `SetOperatorPhoneDto` (class-validator xabarlari): kind — IsEnum; value — IsString, IsNotEmpty, MaxLength(20). */
export function operatorPhoneDtoErrors(body: Record<string, unknown>): Array<[field: string, message: string]> {
  const errors: Array<[string, string]> = Object.keys(body).filter((key) => key !== 'kind' && key !== 'value').map((key) => [key, `property ${key} should not exist`]);
  if (body.kind !== 'EXTENSION' && body.kind !== 'MOBILE') errors.push(['kind', 'kind must be one of the following values: EXTENSION, MOBILE']);
  const { value } = body;
  if (typeof value !== 'string') errors.push(['value', 'value must be a string']);
  if (value === undefined || value === null || value === '') errors.push(['value', 'value should not be empty']);
  if (typeof value !== 'string' || value.length > 20) errors.push(['value', 'value must be shorter than or equal to 20 characters']);
  return errors;
}

/** Backend audit: `entityType: 'Operator'`, meta — oldingi va yangi telefon. */
function phoneAudit(actor: MockAccount, action: string, target: MockAccount, meta: Record<string, unknown>) {
  db.userAudit.unshift({
    id: `UA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(),
    actorId: actor.id, actorName: actor.name, action, entityType: 'Operator', entityId: target.id, meta: { ...meta, ip: MOCK_IP },
  });
}

const operatorsOf = () => allMockAccounts().filter((account) => account.role === 'OPERATOR_LEAD' && !account.isDeleted);

const teamDto = (team: { id: string; supervisorId: string; createdAt: string }) => ({
  id: team.id, supervisor: { id: team.supervisorId, name: findMockUserById(team.supervisorId)?.name ?? '' }, createdAt: team.createdAt,
  operatorCount: operatorsOf().filter((account) => account.staff?.teamId === team.id).length,
});

export const staffHandlers = [
  // Backend: `role` (bitta), `blocked`, `search` (ism yoki telefon), sahifa ≤ 100; SUPERADMIN ro'yxatda yashirin.
  // Taklif: `role=SUPERADMIN` so'ralsa — ko'rsatiladi; `unknownRole=true` — roli noma'lum hisoblar; qidiruv ID va sotuvchi
  // sahifa kodi bo'yicha ham; `sanction` (NONE | WARNING | HOLD) — sotuvchi jazosi; sotuvchilar oxirgi kirish bo'yicha.
  http.get(`${API}/admin/users`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const url = new URL(request.url);
    const role = url.searchParams.get('role');
    const blocked = url.searchParams.get('blocked');
    const search = url.searchParams.get('search')?.trim().toLowerCase().replace(/^\+/, '') ?? '';
    const unknownRole = url.searchParams.get('unknownRole') === 'true';
    const sanction = url.searchParams.get('sanction');
    if (role && !KNOWN_ROLES.includes(role)) return invalid('role', `role must be one of the following values: ${KNOWN_ROLES.join(', ')}`);
    if (sanction !== null && !SANCTIONS.includes(sanction)) return invalid('sanction', `sanction must be one of the following values: ${SANCTIONS.join(', ')}`);
    // Taklif (fe-57 §10): YaTT operatorlar xodim emas — ro'yxatda yo'q, ular «Operator bozori» yorlig'ida.
    const accounts = allMockAccounts().filter((account) => !account.isDeleted && !isIndependentMockOperator(account))
      .filter((account) => (unknownRole ? !KNOWN_ROLES.includes(account.role) : KNOWN_ROLES.includes(account.role)))
      .filter((account) => (role ? account.role === role : unknownRole || account.role !== 'SUPERADMIN'))
      .filter((account) => blocked === null || account.isBlocked === (blocked === 'true'))
      .filter((account) => !search || [account.name, account.phone.replace(/\D/g, ''), account.id, ...(account.seller?.codes ?? [])].some((value) => value.toLowerCase().includes(search)));
    const rows = accounts.map((account) => view(account))
      .filter((row) => sanction === null || (('sanction' in row && row.sanction?.kind) || 'NONE') === sanction)
      .sort(role === 'AFFILIATE' ? byLastLogin : (a, b) => b.createdAt.localeCompare(a.createdAt));
    return ok(pageOf(rows, url));
  }),

  // Backend: topilmasa — 409 CONFLICT (404 emas).
  http.get(`${API}/admin/users/:id`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const account = targetOf(params.id);
    return account ? ok(view(account)) : fail(409, 'CONFLICT', 'Foydalanuvchi topilmadi');
  }),

  // BE-78: masofadan ishlash ruxsati — ADMIN, SUPERADMIN. Operator emas — 400, topilmasa — 404.
  http.get(`${API}/admin/operators/:id/remote-access`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    if (target.role !== 'OPERATOR_LEAD') return notOperator();
    return ok(remoteAccessView(target));
  }),

  // Backend tartibi: `SetOperatorRemoteAccessDto` (whitelist, forbidNonWhitelisted: avval ortiqcha maydonlar, keyin
  // `allowed`) → foydalanuvchi (404) → faqat operator (400). Bir xil qiymat — audit yozilmaydi, sessiya tegmaydi. `false`
  // bo'lsa: `authVersion`+1, hamma sessiya bekor (kompyuter ham), audit `user.remote-access.update` `{from, to,
  // sessionsEnded, ip}`; bronlar navbatga qaytishi (lead-service) — har `false` da, qiymat o'zgarmasa ham.
  // Bloklangan operatorga ham beriladi (blok ruxsatni o'zgartirmaydi).
  http.put(`${API}/admin/operators/:id/remote-access`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = asRecord(await request.json().catch(() => ({})));
    const errors = extraFields(Object.keys(body), ['allowed']);
    if (typeof body.allowed !== 'boolean') errors.push({ field: 'allowed', error: 'allowed must be a boolean value' });
    if (errors.length) return rejected(errors);
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    if (target.role !== 'OPERATOR_LEAD') return notOperator();
    const allowed = body.allowed as boolean;
    const before = mockRemoteAllowed(target.id);
    if (before !== allowed) {
      setMockRemoteAllowed(target.id, allowed);
      if (!allowed) {
        bumpAuth(target);
        revokeMockSessions(target);
        // Taklif (fe-69 §5): ruxsat olinganda qurilma bog'lashi ham o'chadi.
        clearMockDevice(target.id);
      }
      audit(actor, 'user.remote-access.update', target, { from: before, to: allowed, sessionsEnded: !allowed });
    }
    return ok(remoteAccessView(target, allowed ? 0 : releaseMockRemoteOperator(target.id)));
  }),

  // Taklif (fe-69 §3, BE-94): qurilmaga bog'langan operatorlar — ADMIN, SUPERADMIN. `{items}` emas, massiv (BE-13 kabi).
  http.get(`${API}/admin/operators/devices`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    return ok(mockDeviceBindings());
  }),

  // Taklif (fe-69 §4): «Qurilmani ajratish». Tartib (NestJS): `UnbindOperatorDeviceDto` (forbidNonWhitelisted, `reason`
  // trim → 3–500) → foydalanuvchi (404) → faqat operator (400). Bog'lanmagan — 200 `{unbound: false}`, audit yo'q.
  // Bog'langan — shu qurilma sessiyalari tugaydi (keyingi so'rov 401), audit `user.device.unbind` `{device, reason, sessionsEnded}`.
  http.delete(`${API}/admin/operators/:id/device`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = asRecord(await request.json().catch(() => ({})));
    const errors = extraFields(Object.keys(body), ['reason']);
    const reason = typeof body.reason === 'string' ? body.reason.trim() : body.reason;
    if (typeof reason !== 'string') errors.push({ field: 'reason', error: 'reason must be a string' });
    if (typeof reason !== 'string' || reason.length < 3) errors.push({ field: 'reason', error: 'reason must be longer than or equal to 3 characters' });
    if (typeof reason !== 'string' || reason.length > 500) errors.push({ field: 'reason', error: 'reason must be shorter than or equal to 500 characters' });
    if (errors.length) return rejected(errors);
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    if (target.role !== 'OPERATOR_LEAD') return fail(400, 'VALIDATION_ERROR', 'Qurilmaga faqat operator bog‘lanadi');
    const sessionsEnded = target.staff?.sessions.filter((item) => item.live).length ?? 0;
    const device = unbindMockDevice(target);
    if (!device) return ok({ operatorId: target.id, unbound: false, sessionsEnded: 0 });
    revokeMockSessions(target);
    audit(actor, 'user.device.unbind', target, { device, reason, sessionsEnded });
    return ok({ operatorId: target.id, unbound: true, sessionsEnded });
  }),

  // Backend: faqat SUPERADMIN; `{name, phone, role, password?}` → 201 + `temporaryPassword` (SMS yo'q).
  // Taklif: ADMIN ham (superadmin rolidan boshqa), `firstName`/`lastName`, operatorga `teamId`, SMS yuboriladi (`smsSent`),
  // band raqamda — kimniki (`existingUser`).
  http.post(`${API}/admin/users`, ({ request, cookies }) => openSellerAccount(request, cookies)),

  http.post(`${API}/admin/team`, async ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
    const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 255) return invalid('name', 'name 1–255 belgi bo‘lishi kerak');
    if (typeof body.phone !== 'string' || !PHONE.test(body.phone)) return invalid('phone', 'phone +998XXXXXXXXX formatida bo\'lishi kerak');
    if (typeof body.role !== 'string' || !STAFF_ROLES.includes(body.role)) return invalid('role', 'Jamoa roli OPERATOR_LEAD, SUPERVISOR, WAREHOUSE, FINANCE, ADMIN, SUPERADMIN dan biri bo‘lishi kerak');
    if (body.role === 'SUPERADMIN' && actor.role !== 'SUPERADMIN') return fail(403, 'FORBIDDEN', 'Superadmin rolini faqat superadmin beradi');
    const teamId = body.role === 'OPERATOR_LEAD' && typeof body.teamId === 'string' ? body.teamId : null;
    if (teamId && !db.teams.some((team) => team.id === teamId)) return invalid('teamId', 'Jamoa topilmadi');
    const existing = findMockUser(body.phone);
    if (existing) return fail(409, 'CONFLICT', 'Bu telefon allaqachon ro‘yxatdan o‘tgan', undefined, { existingUser: { id: existing.id, name: existing.name } });
    const [first = name, ...rest] = name.split(' ');
    const account = createMockStaff({
      phone: body.phone, role: body.role, firstName: firstName || first, lastName: lastName || rest.join(' '),
      createdBy: { id: actor.id, name: actor.name }, teamId, smsSent: true,
    });
    audit(actor, 'admin.team.create', account, { before: null, after: { id: account.id, name: account.name, phone: account.phone, role: account.role } });
    return ok({ ...shortView(account), temporaryPassword: randomPassword(), smsSent: true }, 201);
  }),

  // Backend: faqat SUPERADMIN, istalgan rol; o'zgarsa authVersion+1, sessiyalar bekor, audit {before, after}.
  // Taklif: ADMIN ham — admin va superadmin bo'lmagan xodimga, superadmin rolisiz; o'z roli emas; operatorga `teamId`.
  http.patch(`${API}/admin/users/:id/role`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    const body = (await request.json().catch(() => ({}))) as { role?: unknown; teamId?: unknown };
    if (typeof body.role !== 'string' || !KNOWN_ROLES.includes(body.role)) return invalid('role', 'role must be a valid enum value');
    if (actor.role !== 'SUPERADMIN') {
      if (target.id === actor.id) return fail(403, 'FORBIDDEN', 'O‘z rolingizni o‘zgartira olmaysiz');
      if (PRIVILEGED.includes(target.role) || body.role === 'SUPERADMIN') return fail(403, 'FORBIDDEN', 'Superadmin va admin rolini faqat superadmin o‘zgartiradi');
    }
    if (target.role === 'SUPERADMIN' && body.role !== 'SUPERADMIN' && superadminsLeft() <= 1) return fail(409, 'CONFLICT', 'Oxirgi SUPERADMINni pasaytirib bo‘lmaydi');
    if (target.staff) target.staff.teamId = body.role === 'OPERATOR_LEAD' ? (typeof body.teamId === 'string' ? body.teamId : target.staff.teamId) : null;
    if (body.role !== target.role) {
      const before = target.role;
      target.role = body.role;
      // Taklif (fe-15 §15): `/auth/me` `roleChange` — qayta kirgan xodim «Rolingiz o‘zgardi» da kim, qachon ko'radi.
      target.lastRoleChange = { before, after: body.role, at: new Date().toISOString(), by: { name: actor.name, role: actor.role } };
      bumpAuth(target);
      revokeMockSessions(target);
      // BE-78 (`admin-user-access`): rol o'zgarsa masofadan ishlash ruxsati o'chadi.
      setMockRemoteAllowed(target.id, false);
      // Taklif (fe-69 §5): qurilma bog'lashi ham.
      clearMockDevice(target.id);
      audit(actor, 'user.role.update', target, { before: { role: before }, after: { role: body.role } });
    }
    return ok(shortView(target));
  }),

  // BE-90 (OPR-10): admin va superadmin istalgan foydalanuvchining profil tilini almashtiradi (`uz` | `ru`); javob — qisqa
  // ko'rinish va til. Audit `user.language.update` (`{from, to, ip}`); bir xil til — yozuvsiz. Boshqa rol — 403, yo'q — 404.
  http.patch(`${API}/admin/users/:id/language`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const extra = Object.keys(body).find((key) => key !== 'language');
    if (extra) return invalid(extra, `property ${extra} should not exist`);
    if (body.language !== 'uz' && body.language !== 'ru') return invalid('language', 'language must be one of the following values: uz, ru');
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    if (target.language !== body.language) {
      audit(actor, 'user.language.update', target, { from: target.language, to: body.language, ip: MOCK_IP });
      target.language = body.language;
    }
    return ok({ ...shortView(target), language: target.language });
  }),

  // Backend: bloklash tanasi `AdminUserBlockDto` — faqat `reason` (ixtiyoriy, ≤ 500; boshqa maydon — 400, tekshiruv
  // birinchi); blokdan chiqarish tanani o'qimaydi (sabab auditga yozilmaydi). 201; o'zini — 409; admin/superadminni
  // faqat superadmin. Blok paytida sessiyalar ham bekor (taklif — backendda yo'q).
  ...(['block', 'unblock'] as const).map((action) => http.post(`${API}/admin/users/:id/${action}`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const blocking = action === 'block';
    const body = blocking ? ((await request.json().catch(() => ({}))) as Record<string, unknown>) : {};
    if (blocking) {
      const errors = extraFields(Object.keys(body ?? {}), ['reason']);
      if (body.reason !== undefined && body.reason !== null && typeof body.reason !== 'string') errors.push({ field: 'reason', error: 'reason must be a string' });
      if (typeof body.reason === 'string' && body.reason.trim().length > 500) errors.push({ field: 'reason', error: 'reason 500 belgidan oshmasin' });
      if (errors.length) return rejected(errors);
    }
    const target = targetOf(params.id);
    if (!target) return fail(409, 'CONFLICT', 'Foydalanuvchi topilmadi');
    if (blocking && target.id === actor.id) return fail(409, 'CONFLICT', 'O‘zingizni bloklay olmaysiz');
    if (PRIVILEGED.includes(target.role) && actor.role !== 'SUPERADMIN') return fail(403, 'FORBIDDEN', 'Admin yoki superadmin hisobini faqat superadmin bloklaydi');
    const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim() : null;
    target.isBlocked = blocking;
    bumpAuth(target);
    if (blocking) revokeMockSessions(target);
    const block = blocking ? { at: new Date().toISOString(), by: actor.name, reason } : null;
    if (target.staff) target.staff.block = block;
    if (target.seller) target.seller.block = block;
    // Nazoratchining bloklash / blokdan chiqarish so'rovi admin amali bilan yopiladi (taklif §14).
    if (target.staff) target.staff.request = null;
    audit(actor, blocking ? 'user.block' : 'user.unblock', target, reason ? { reason } : {});
    return ok(view(target), 201);
  })),

  // BE-26: faqat superadmin; sir va zaxira kodlar o'chadi, hamma sessiya tugaydi. Taklif: `reason` auditga.
  http.post(`${API}/admin/users/:id/2fa/reset`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    if (actor.role !== 'SUPERADMIN') return fail(403, 'FORBIDDEN', '2FA ni faqat superadmin nolga tushiradi');
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    const body = (await request.json().catch(() => ({}))) as { reason?: unknown };
    db.twoFactor.accounts[digitsOf(target.phone)] = { ...freshTwoFactorAccount(), reset: { by: actor.name, at: new Date().toISOString() } };
    bumpAuth(target);
    revokeMockSessions(target);
    audit(actor, 'user.2fa.reset', target, typeof body.reason === 'string' && body.reason.trim() ? { reason: body.reason.trim() } : {});
    return ok({ reset: true });
  }),

  // Taklif: admin xodim parolini tiklaydi — vaqtinchalik parol SMS bilan yoki adminga bir marta ko'rsatiladi.
  // Admin va superadmin parolini — superadmin (13-qaror [taklif]; dizaynda admin moliya parolini tiklaydi); o'z paroli —
  // «Mening profilim»da.
  http.post(`${API}/admin/users/:id/password/reset`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    if (target.id === actor.id) return fail(403, 'FORBIDDEN', 'O‘z parolingiz «Mening profilim»da almashtiriladi');
    if (PRIVILEGED.includes(target.role) && actor.role !== 'SUPERADMIN') return fail(403, 'FORBIDDEN', 'Bu xodim parolini faqat superadmin tiklaydi');
    const body = (await request.json().catch(() => ({}))) as { delivery?: unknown };
    if (body.delivery !== 'SMS' && body.delivery !== 'SHOW') return invalid('delivery', 'delivery SMS yoki SHOW bo‘lishi kerak');
    // BE-140: sotuvchi va optovik — faqat SMS o'chiq rejimda (birinchi kirishda almashtiradi); hali ochilmagan hisobga
    // birinchi parol (hisob ochish) — faqat superadmin.
    const smsRole = SMS_LOGIN_ROLES.includes(target.role);
    if (smsRole && smsLoginOn()) return fail(409, 'CONFLICT', 'Sotuvchi va optovik SMS kod bilan kiradi — parol tiklanmaydi');
    const opening = smsRole && !target.accountOpenedAt && target.phoneUnverified === true;
    if (opening && actor.role !== 'SUPERADMIN') return fail(403, 'FORBIDDEN', 'Bu hisob hali ochilmagan — birinchi parolni faqat superadmin beradi');
    const now = new Date().toISOString();
    if (target.staff) target.staff.temporaryPassword = { issuedAt: now, smsSentAt: body.delivery === 'SMS' ? now : null };
    const temporaryPassword = randomPassword();
    if (smsRole) Object.assign(target, { password: temporaryPassword, mustChangePassword: true, ...(opening ? { accountOpenedAt: now } : {}) });
    // Backend (#238): noto'g'ri parollar bloki har rolda olinadi — kirish (raqam) va parolni almashtirish (ID) hisobi.
    clearMockPasswordAttempts([target.phone, target.id]);
    bumpAuth(target);
    revokeMockSessions(target);
    audit(actor, 'user.password.reset', target, { delivery: body.delivery, ...(opening ? { opened: true } : {}) });
    return ok({ temporaryPassword: body.delivery === 'SHOW' || smsRole ? temporaryPassword : null, smsSent: body.delivery === 'SMS' && !smsRole });
  }),

  // Taklif: hali kirmagan xodimga vaqtinchalik parol SMS ini qayta yuborish.
  http.post(`${API}/admin/users/:id/welcome-sms`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    if (!target?.staff) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    if (target.staff.lastLoginAt) return fail(409, 'CONFLICT', 'Xodim allaqachon kirgan — parolni tiklang');
    const sentAt = new Date().toISOString();
    target.staff.temporaryPassword = { issuedAt: target.staff.temporaryPassword?.issuedAt ?? sentAt, smsSentAt: sentAt };
    return ok({ sentAt });
  }),

  // Taklif: xodimning faol sessiyalari (qurilma, IP, kirgan va oxirgi faollik).
  http.get(`${API}/admin/users/:id/sessions`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    const items = (target.staff?.sessions ?? []).map(({ live, ...session }) => ({ ...session, current: live && target.id === actor.id }));
    return ok(items);
  }),

  // Taklif: bitta sessiyani yoki hammasini tugatish — keyingi so'rovda o'sha qurilma chiqadi.
  http.delete(`${API}/admin/users/:id/sessions/:sessionId`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    const session = target?.staff?.sessions.find((item) => item.id === params.sessionId);
    if (!target?.staff || !session) return fail(404, 'NOT_FOUND', 'Sessiya topilmadi');
    if (target.id === actor.id) return fail(403, 'FORBIDDEN', 'O‘z sessiyalaringiz «Mening profilim»da yopiladi');
    target.staff.sessions = target.staff.sessions.filter((item) => item.id !== session.id);
    if (session.live) {
      bumpAuth(target);
      target.sessionEpoch += 1;
    }
    audit(actor, 'user.session.revoke', target, { session: `${session.browser} · ${session.os}` });
    return ok({ id: session.id, revoked: true });
  }),
  http.delete(`${API}/admin/users/:id/sessions`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    if (target.id === actor.id) return fail(403, 'FORBIDDEN', 'O‘z sessiyalaringiz «Mening profilim»da yopiladi');
    bumpAuth(target);
    revokeMockSessions(target);
    audit(actor, 'user.session.revoke', target, { all: true });
    return ok({ revoked: true });
  }),

  // Taklif: kirishlar tarixi (oxirgi N ta: natija, usul, qurilma, IP).
  http.get(`${API}/admin/users/:id/logins`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    const limit = Math.min(50, Math.max(1, Number(new URL(request.url).searchParams.get('limit')) || 5));
    return ok((target.staff?.logins ?? []).slice(0, limit));
  }),

  // Taklif: operatorlar jamoalari — nazoratchi va operatorlar soni (admin-operatorlar-jamoasi).
  http.get(`${API}/admin/teams`, ({ request, cookies }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    return ok(db.teams.map(teamDto));
  }),

  // Taklif §13: jamoa — nazoratchi (SUPERVISOR, faol, hali jamoasi yo'q); nazoratchini almashtirish.
  ...(['create', 'update'] as const).map((mode) => (mode === 'create' ? http.post : http.patch)(`${API}/admin/teams${mode === 'create' ? '' : '/:id'}`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const team = mode === 'update' ? db.teams.find((item) => item.id === params.id) : null;
    if (mode === 'update' && !team) return fail(404, 'NOT_FOUND', 'Jamoa topilmadi');
    const body = (await request.json().catch(() => ({}))) as { supervisorId?: unknown };
    const supervisor = typeof body.supervisorId === 'string' ? targetOf(body.supervisorId) : null;
    if (!supervisor || supervisor.role !== 'SUPERVISOR' || supervisor.isBlocked) return invalid('supervisorId', 'Nazoratchi roli bor faol xodimni tanlang');
    if (db.teams.some((item) => item.supervisorId === supervisor.id && item.id !== team?.id)) return fail(409, 'CONFLICT', 'Bu nazoratchining jamoasi bor');
    const before = team ? { supervisorId: team.supervisorId } : null;
    const saved = team ?? { id: `T-${(db.teams.length + 1).toString()}`, supervisorId: supervisor.id, createdAt: new Date().toISOString() };
    saved.supervisorId = supervisor.id;
    if (!team) db.teams.push(saved);
    audit(actor, mode === 'create' ? 'team.create' : 'team.supervisor.update', supervisor, { teamId: saved.id, before, after: { supervisorId: supervisor.id } });
    return ok(teamDto(saved), mode === 'create' ? 201 : 200);
  })),

  // Taklif §13: operatorni jamoaga biriktirish (`teamId: null` — jamoadan chiqarish).
  http.patch(`${API}/admin/users/:id/team`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const target = targetOf(params.id);
    if (!target) return fail(404, 'NOT_FOUND', 'Foydalanuvchi topilmadi');
    if (target.role !== 'OPERATOR_LEAD' || !target.staff) return invalid('teamId', 'Jamoaga faqat operator biriktiriladi');
    const body = (await request.json().catch(() => ({}))) as { teamId?: unknown };
    const teamId = typeof body.teamId === 'string' ? body.teamId : null;
    if (teamId && !db.teams.some((team) => team.id === teamId)) return invalid('teamId', 'Jamoa topilmadi');
    const before = target.staff.teamId;
    target.staff.teamId = teamId;
    audit(actor, 'user.team.update', target, { before: { teamId: before }, after: { teamId } });
    return ok(view(target));
  }),

  // BE-15 (FE-105): operator telefoni — `AdminOperatorPhoneController` (ADMIN, SUPERADMIN). Biriktirilmagan — 404.
  http.get(`${API}/admin/operators/:id/phone`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const phone = mockOperatorPhone(String(params.id));
    return phone ? ok(phone) : fail(404, 'NOT_FOUND', 'Telefon biriktirilmagan');
  }),

  // Backend tartibi: `SetOperatorPhoneDto` (ValidationPipe, forbidNonWhitelisted) → foydalanuvchi operator / nazoratchi /
  // superadmin → raqam tozalanadi va tekshiriladi (lead-service `setPhone`) → raqam band — 409. Audit `operator.phone.set`.
  http.put(`${API}/admin/operators/:id/phone`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const body = asRecord(await request.json().catch(() => ({})));
    const dtoErrors = operatorPhoneDtoErrors(body);
    if (dtoErrors.length) {
      return fail(400, 'VALIDATION_ERROR', dtoErrors[0][1], undefined, { message: dtoErrors.map(([, message]) => message), details: dtoErrors.map(([field, error]) => ({ field, error })) });
    }
    const target = targetOf(params.id);
    if (!target || !PHONE_CALLER_ROLES.includes(target.role)) return fail(400, 'VALIDATION_ERROR', 'Telefon faqat operator, nazoratchi yoki superadminga biriktiriladi');
    const kind = body.kind as 'EXTENSION' | 'MOBILE';
    const value = normalizeMockPhone(String(body.value));
    const rule = PHONE_RULES[kind];
    if (!rule.pattern.test(value)) return fail(400, 'VALIDATION_ERROR', rule.message);
    const before = mockOperatorPhone(target.id);
    const saved = setMockOperatorPhone(target.id, kind, value, actor.id);
    if (!saved) return fail(409, 'CONFLICT', 'Bu telefon boshqa operatorga biriktirilgan');
    phoneAudit(actor, 'operator.phone.set', target, { before: before && { kind: before.kind, value: before.value }, after: { kind, value } });
    return ok(saved);
  }),

  // Telefonsiz operatorda ham 200 `{deleted: false}`; audit faqat o'chirilganda.
  http.delete(`${API}/admin/operators/:id/phone`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const before = mockOperatorPhone(id);
    const deleted = deleteMockOperatorPhone(id);
    const target = targetOf(id);
    if (deleted && target) phoneAudit(actor, 'operator.phone.delete', target, { before: before && { kind: before.kind, value: before.value } });
    return ok({ deleted });
  }),
];
