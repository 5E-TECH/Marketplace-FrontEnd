import { http, HttpResponse } from 'msw';
import { db } from '../db';
import {
  freshTwoFactorAccount,
  MOCK_NEW_RECOVERY_CODES,
  MOCK_SETUP_SECRET,
  TWO_FACTOR_BLOCK_SECONDS,
  TWO_FACTOR_CHALLENGE_SECONDS,
  TWO_FACTOR_MAX_FAILED,
  TWO_FACTOR_ROLES,
  type MockTwoFactorAccount,
} from '../fixtures/twoFactor';
import { allMockAccounts, digitsOf, findMockUser, findMockUserById, MOCK_WRONG_PASSWORD, mockTokenFor, moveMockAccountPhone, recordMockLogin, userFromMockToken, type MockAccount } from '../fixtures/users';
import { bindMockDevice, deviceSessionEnded } from '../deviceBinding';
import {
  clearMockPasswordAttempts, gateAllows, gateDenied, mockAccountGate, passwordAttemptsBlocked, passwordChangeRequired, passwordClosed,
  reserveMockPasswordAttempt, signsInBySms, smsLoginOn, smsOpen,
} from '../passwordLogin';
import { isRemoteRequest, mockRemoteAllowed, remoteDenied, remoteGated } from '../remoteWork';
import { verifyTotp } from '../totp';
import { API, bearerToken, fail, ok } from '../utils';

/**
 * Auth (identity): login, profil, refresh, chiqish, sessiyalar. Haqiqiy backenddagi
 * refresh cookie o'rnida oddiy mock cookie — yangi tab undan jim sessiya tiklaydi (TC2).
 */
const SESSION_COOKIE = 'elchi_mock_session';

/** Refresh cookie: telefonning 9 raqami va sessiyalar avlodi (backend sessiyalarni bekor qilsa — eski cookie yaroqsiz). */
export function sessionCookie(user: Pick<MockAccount, 'phone'>): string {
  const epoch = findMockUser(user.phone)?.sessionEpoch ?? 0;
  return `${SESSION_COOKIE}=${user.phone.slice(-9)}${epoch ? `.${epoch.toString()}` : ''}; Path=/; SameSite=Lax`;
}
const clearedCookie = `${SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;

/** `GET /auth/sessions`: shu brauzer sessiyasi (backend ID si — UUID). */
const CURRENT_SESSION_ID = '9b1f0c2e-6d4a-4c8e-9f3b-2a7d5e1c4b60';
/**
 * Optovik kabineti (FE-23, optovik-profil «Faol sessiyalar»): ikkinchi qurilma — «Safari · iPhone», yopsa bo'ladi.
 * Yopilganlari hisob obyektida — `resetMockDb()` hisoblarni qayta yaratganda o'zi tozalanadi.
 */
const closedDevices = new WeakMap<MockAccount, Set<string>>();
function otherDevices(account: MockAccount) {
  if (account.role !== 'WHOLESALER') return [];
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  return [{
    id: '4c2a7e91-0b3d-4f6a-8e15-7d9c3b2a1f04',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    ipAddress: '84.54.70.12', createdAt: ago(72), lastUsedAt: ago(14), expiresAt: ago(-96), current: false, active: true,
  }];
}

/** Cookie egasi va sessiyasi hali amaldami (bekor qilinmagan, hisob o'chirilmagan). */
function sessionFromCookie(value: string | undefined): { account: MockAccount; revoked: boolean } | null {
  const match = /^(\d{9})(?:\.(\d+))?$/.exec(value ?? '');
  const account = match ? findMockUser(match[1]) : null;
  if (!match || !account || account.isDeleted) return null;
  return { account, revoked: Number(match[2] ?? 0) !== account.sessionEpoch };
}

/**
 * Bearer token (body rejimi) yoki mock cookie — qaysi foydalanuvchi so'rayapti. Token kelgan bo'lsa faqat u
 * tekshiriladi: bloklangan yoki roli o'zgargan xodimning eski tokeni darhol rad etiladi (backend `CurrentRoleGuard`).
 */
export function currentMockUser(request: Request, cookies: Record<string, string>): MockAccount | null {
  const token = bearerToken(request);
  if (token) return userFromMockToken(token);
  const session = sessionFromCookie(cookies[SESSION_COOKIE]);
  return session && !session.revoked && !session.account.isBlocked ? session.account : null;
}

/** Operator jamoasining nazoratchisi (taklif fe-15 §15: `/auth/me` `team`, blok sahifasidagi «Nazoratchi»). */
function supervisorNameOf(account: MockAccount): string | null {
  const teamId = account.staff?.teamId;
  const team = teamId ? db.teams.find((item) => item.id === teamId) : null;
  return team ? findMockUserById(team.supervisorId)?.name ?? null : null;
}

/** Backend `CurrentUserDto`: hisob maydonlari, (BE-90) til va `totpEnabledAt` (karta ma'lumoti va sessiya avlodi — mock ichki holati). */
function currentUserView(user: MockAccount) {
  const { id, role, name, phone, email, avatarUrl, isActive, isDeleted, isBlocked, authVersion, staff, language } = user;
  const supervisorName = role === 'OPERATOR_LEAD' ? supervisorNameOf(user) : null;
  return {
    id, role, name, phone, email, avatarUrl, isActive, isDeleted, isBlocked, authVersion, language,
    // BE-78: `/auth/me` foydalanuvchi qatorini (entity) beradi — `remoteAllowed` ham keladi (DTO da hujjatlanmagan).
    remoteAllowed: mockRemoteAllowed(id),
    firstName: staff?.firstName ?? null, lastName: staff?.lastName ?? null, totpEnabledAt: db.twoFactor.accounts[digitsOf(phone)]?.enabledAt ?? null,
    // Taklif (fe-15 §15): oxirgi rol o'zgarishi va operator jamoasi — «Rolingiz o‘zgardi» sahifasi.
    roleChange: user.lastRoleChange ?? null,
    team: supervisorName ? { id: staff?.teamId, supervisorName } : null,
    // Taklif (fe-57 §1): operator turi — shtatdagi yoki YaTT (o'z kabineti, ariza va shartnoma tekshiruvi).
    ...(role === 'OPERATOR_LEAD' ? { operatorKind: user.operatorKind ?? 'STAFF' } : {}),
    // BE-140: vaqtinchalik parol almashtirilmagan — faqat SMS o'chiq rejimda true.
    mustChangePassword: passwordChangeRequired(user),
  };
}

/**
 * Hisob yopiq — taklif (fe-15 §15): 401 `ACCOUNT_BLOCKED` | `ACCOUNT_INACTIVE` va `account` tafsiloti (kim, qachon,
 * kim qaror qildi, sabab; sotuvchida dalil, asos, sahifalar va pul). Backend hozir: login «Hisobingiz bloklangan»,
 * refresh «Hisob faol emas», SMS kod — «hisob topilmadi». Faqat parol yoki kod to'g'ri bo'lgach beriladi.
 */
export function accountLockResponse(account: MockAccount) {
  if (!account.isBlocked && account.isActive) return null;
  const base = { id: account.id, name: account.name, role: account.role, supervisorName: account.role === 'OPERATOR_LEAD' ? supervisorNameOf(account) : null };
  if (!account.isBlocked) {
    const inactive = account.staff?.inactive;
    return fail(401, 'ACCOUNT_INACTIVE', 'Hisob faol emas', undefined, {
      account: { ...base, at: inactive?.at ?? null, by: inactive ? { name: inactive.by, role: 'SUPERVISOR' } : null, reason: inactive?.reason ?? null },
    });
  }
  const block = account.staff?.block ?? account.seller?.block ?? null;
  const actor = block ? allMockAccounts().find((item) => item.name === block.by) : null;
  const seller = account.role === 'AFFILIATE' || account.role === 'WHOLESALER';
  return fail(401, 'ACCOUNT_BLOCKED', 'Hisobingiz bloklangan', undefined, {
    account: {
      ...base,
      at: block?.at ?? null,
      by: block ? { name: block.by, role: actor?.role ?? 'ADMIN' } : null,
      reason: block?.reason ?? null,
      evidence: account.seller?.block?.evidence ?? null,
      basis: seller ? 'oferta' : null,
      // Taklif §11: blok sotuvchi sahifalarini to'xtatadi; ushlab turilgan haq bekor, balans — mock 0.
      seller: seller ? { pagesStopped: true, heldBonus: { amount: 0, cancelled: true }, balance: 0 } : null,
    },
  });
}

/**
 * BE-26: parol to'g'ri bo'lgach 2FA bosqichi. Taklif (fe-27 §2): kim kirayotgani (`user`) va superadmin tiklagani
 * (`reset`) — kod oynasidagi karta va «2FA tiklandi» xabari uchun.
 */
function challengeFor(user: MockAccount) {
  const digits = digitsOf(user.phone);
  const account = (db.twoFactor.accounts[digits] ??= freshTwoFactorAccount());
  const token = `mock2fa.${digits}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  db.twoFactor.challenges.set(token, { digits, expiresAt: Date.now() + TWO_FACTOR_CHALLENGE_SECONDS * 1000 });
  return {
    twoFactorRequired: Boolean(account.enabledAt),
    twoFactorSetupRequired: !account.enabledAt,
    challengeToken: token,
    user: { name: user.name, role: user.role },
    reset: account.enabledAt ? null : account.reset,
  };
}

const expiredChallenge = () => fail(401, 'UNAUTHENTICATED', '2FA bosqichi muddati o‘tdi — qayta kiring');

async function challengeSubject(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { challengeToken?: unknown; code?: unknown; recoveryCode?: unknown };
  const token = typeof body.challengeToken === 'string' ? body.challengeToken : '';
  const challenge = db.twoFactor.challenges.get(token);
  const user = challenge ? findMockUser(challenge.digits) : null;
  if (!challenge || challenge.expiresAt < Date.now() || !user) return { error: expiredChallenge() };
  return { token, body, user, account: (db.twoFactor.accounts[challenge.digits] ??= freshTwoFactorAccount()) };
}

/** Urinish band qilinadi: blokda — 423 (taklif: `retryAfterSeconds`); 3-urinishda blok shu yerda qo'yiladi. */
function reserveAttempt(account: MockTwoFactorAccount) {
  const now = Date.now();
  if (account.blockedUntil && account.blockedUntil > now) {
    const retryAfterSeconds = Math.ceil((account.blockedUntil - now) / 1000);
    return fail(423, 'RATE_LIMITED', '3 marta noto‘g‘ri 2FA kodi — 15 daqiqadan keyin qayta urining', { 'Retry-After': String(retryAfterSeconds) }, { retryAfterSeconds });
  }
  if (account.blockedUntil) Object.assign(account, { blockedUntil: null, failed: 0 });
  account.failed += 1;
  if (account.failed >= TWO_FACTOR_MAX_FAILED) account.blockedUntil = now + TWO_FACTOR_BLOCK_SECONDS * 1000;
  return null;
}

/** Taklif (fe-27 §3): xato kodda qolgan urinishlar soni. */
const wrongCode = (account: MockTwoFactorAccount, message: string) =>
  fail(401, 'UNAUTHENTICATED', message, undefined, { attemptsLeft: Math.max(0, TWO_FACTOR_MAX_FAILED - account.failed) });

function checkCode(account: MockTwoFactorAccount, code: string) {
  const blocked = reserveAttempt(account);
  if (blocked) return blocked;
  const step = verifyTotp(account.secret ?? '', code);
  // Backend: shu yoki eski oraliq kodi qayta ishlatilsa ham «noto'g'ri».
  if (step === null || (account.lastStep !== null && step <= account.lastStep)) return wrongCode(account, '2FA kodi noto‘g‘ri');
  return step;
}

/** `ValidationPipe` / `BadRequestException({message, details})` xatosi: `details[]` — har maydon. */
const validationFailed = (errors: ReadonlyArray<[string, string]>) =>
  fail(400, 'VALIDATION_ERROR', errors.length === 1 ? errors[0][1] : errors.map(([, message]) => message), undefined, { details: errors.map(([field, error]) => ({ field, error })) });

/** `@Public` yo'llar (backend): kirish, ro'yxat, kod, 2FA bosqichi, refresh; chiqish — `AllowStaleToken`. */
const GATED_AUTH_PATHS = ['/auth/me', '/auth/sessions', '/auth/profile'];
const PUBLIC_PREFIXES = ['/storefront', '/health', '/regions', '/webhooks', '/legal/documents', '/recordings', '/files'];

const pathOf = (request: Request) => new URL(request.url).pathname.replace(/^.*\/api\/v1/, '');

function remoteCheckedPath(request: Request): boolean {
  const path = pathOf(request);
  const under = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
  if (path.startsWith('/auth/')) return GATED_AUTH_PATHS.some(under);
  if (request.method === 'GET' && under('/categories')) return false;
  return !PUBLIC_PREFIXES.some(under);
}

/**
 * Taklif (fe-69 §1–2): muvaffaqiyatli kirishda operator qurilmasi bog'lanadi; boshqa qurilma almashtirilsa — audit
 * `user.device.replace` (amalni operatorning o'zi qilgan) `{device, previous, ip}`.
 */
function bindDeviceOnLogin(user: MockAccount, request: Request): void {
  const replaced = bindMockDevice(user, request);
  if (!replaced) return;
  db.userAudit.unshift({
    id: `UA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(), actorId: user.id, actorName: user.name,
    action: 'user.device.replace', entityType: 'User', entityId: user.id, meta: { ip: '127.0.0.1', device: replaced.device, previous: replaced.previous },
  });
}

export const authHandlers = [
  // BE-78 `CurrentRoleGuard`: telefon yoki planshetdan (masofaviy so'rov) ruxsatsiz operatorning har yopiq so'rovi — 403
  // `REMOTE_ACCESS_DENIED` (token yaroqli bo'lsa ham). Boshqa so'rov keyingi handler'larga o'tadi.
  http.all(`${API}/*`, ({ request, cookies }) => {
    if (!isRemoteRequest(request) || !remoteCheckedPath(request)) return undefined;
    return remoteGated(currentMockUser(request, cookies)) ? remoteDenied() : undefined;
  }),

  // BE-140: kirish rejimi — ochiq yo'l, `SMS_LOGIN` sozlamasi.
  http.get(`${API}/auth/login-methods`, () => ok({ smsLogin: smsLoginOn() })),

  // Taklif (fe-69 §2): boshqa qurilmadan kirilgan yoki admin ajratgan qurilmaning yopiq so'rovi va refresh — 401
  // (`SESSION_REPLACED` + `replacedBy` yoki oddiy «Token bekor qilingan»). Refresh cookie ham o'chadi.
  http.all(`${API}/*`, ({ request, cookies }) => {
    const refresh = pathOf(request) === '/auth/refresh';
    if (!refresh && !remoteCheckedPath(request)) return undefined;
    const account = refresh ? sessionFromCookie(cookies[SESSION_COOKIE])?.account ?? null : currentMockUser(request, cookies);
    const denied = deviceSessionEnded(account, request);
    if (denied && refresh) denied.headers.set('Set-Cookie', clearedCookie);
    return denied ?? undefined;
  }),

  // BE-140 `CurrentRoleGuard`: hisobda qadam qolgan (vaqtinchalik parol, sotuvchi ofertasi) — `@AllowAccountGate`
  // belgisiz yopiq yo'llar 403; `@Public` yo'llar va chiqish ochiq. SMS yoqiq rejimda almashtirilmagan vaqtinchalik parol
  // bilan ochilgan sessiya — 401.
  http.all(`${API}/*`, ({ request, cookies }) => {
    const path = pathOf(request);
    if (path === '/auth/logout' || (path !== '/auth/password/change' && !remoteCheckedPath(request))) return undefined;
    const account = currentMockUser(request, cookies);
    if (!account) return undefined;
    if (smsLoginOn() && signsInBySms(account) && account.mustChangePassword) return fail(401, 'UNAUTHENTICATED', 'Sessiya bekor qilingan');
    const gate = mockAccountGate(account);
    return gate && !gateAllows(request.method, path, gate) ? gateDenied(gate) : undefined;
  }),

  http.post(`${API}/auth/login`, async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as { phone?: unknown; password?: unknown };
    const user = typeof body.phone === 'string' ? findMockUser(body.phone) : null;
    // BE-140: SMS o'chiq — urinish raqam bo'yicha band qilinadi (10 xato → 15 daqiqa); xodim blokda ham to'g'ri parol bilan kiradi.
    const phone = typeof body.phone === 'string' ? body.phone : '';
    const wait = !smsLoginOn() && phone ? reserveMockPasswordAttempt(phone, 'LOGIN') : 0;
    const wrongPassword = typeof body.password !== 'string' || !body.password || body.password === MOCK_WRONG_PASSWORD || (user?.password !== undefined && body.password !== user.password) || (user ? passwordClosed(user) : false);
    const matches = Boolean(user && !user.isDeleted && !wrongPassword);
    if (wait && !(matches && user && !signsInBySms(user))) return passwordAttemptsBlocked(wait);
    if (!user || user.isDeleted || wrongPassword) {
      if (user) recordMockLogin(user, request, 'WRONG_PASSWORD', 'PASSWORD');
      return fail(401, 'UNAUTHENTICATED', 'Telefon yoki parol xato');
    }
    if (!smsLoginOn()) clearMockPasswordAttempts([phone], ['LOGIN']);
    // Backend: parol to'g'ri bo'lgach — bloklangan hisob kirmaydi. Taklif (fe-15 §14–15): nofaol ham; `errorCode` va tafsilot.
    const locked = accountLockResponse(user);
    if (locked) {
      recordMockLogin(user, request, 'BLOCKED', 'PASSWORD');
      return locked;
    }
    // BE-26: `ADMIN_2FA=on` — admin, superadmin va moliya sessiya o'rniga 2FA bosqichini oladi (cookie yozilmaydi).
    if (db.twoFactor.enabled && TWO_FACTOR_ROLES.includes(user.role)) return ok(challengeFor(user));
    // BE-78 `buildAuthResult`: ruxsatsiz operatorga telefon yoki planshetda sessiya ochilmaydi (kirish yozilmaydi).
    if (isRemoteRequest(request) && remoteGated(user)) return remoteDenied();
    recordMockLogin(user, request, 'SUCCESS', 'PASSWORD');
    bindDeviceOnLogin(user, request);
    // BE-140: vaqtinchalik parol — `mustChangePassword: true` (faqat true bo'lsa).
    return ok({ accessToken: mockTokenFor(user), ...(passwordChangeRequired(user) ? { mustChangePassword: true } : {}) }, 200, { 'Set-Cookie': sessionCookie(user) });
  }),

  // BE-140 (backend #238): har kim o'z parolini hozirgi parol bilan almashtiradi — xodim ikkala rejimda; sotuvchi, optovik va
  // YaTT operator faqat SMS o'chiq rejimda (yoqiq — 409 `SMS_LOGIN_ENABLED`). Hozirgi parol noto'g'ri — 400
  // `details[currentPassword]` (401 emas), foydalanuvchi bo'yicha ketma-ket 10 xato — 429. Boshqa sessiyalar yopiladi, shu
  // qurilmaga yangi token va cookie — javob `POST /auth/login` dagi kabi qobiqsiz. 2FA siz ochilgan sessiyadagi 401
  // («2FA kerak — qayta kiring») mockda yo'q: mock sessiyasi 2FA belgisini saqlamaydi (refresh dagi kabi).
  http.post(`${API}/auth/password/change`, async ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Token bekor qilingan, qayta tizimga kiring');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const errors: Array<[string, string]> = Object.keys(body)
      .filter((key) => key !== 'currentPassword' && key !== 'newPassword')
      .map((key) => [key, `property ${key} should not exist`]);
    const current = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const next = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!current || current.length > 255) errors.push(['currentPassword', 'currentPassword must be longer than or equal to 1 characters']);
    if (next.length < 8) errors.push(['newPassword', 'Yangi parol kamida 8 belgi bo‘lsin']);
    else if (next.length > 72) errors.push(['newPassword', 'Yangi parol 72 belgidan oshmasin']);
    if (errors.length) return validationFailed(errors);
    const closed = signsInBySms(user) ? smsOpen() : null;
    if (closed) return closed;
    if (new TextEncoder().encode(next).length > 72) return validationFailed([['newPassword', 'Yangi parol kamida 8 belgi, 72 baytdan oshmasin']]);
    const wait = reserveMockPasswordAttempt(user.id, 'CHANGE');
    if (wait) return passwordAttemptsBlocked(wait);
    const currentOk = user.password !== undefined ? current === user.password : current !== MOCK_WRONG_PASSWORD;
    if (!currentOk) return validationFailed([['currentPassword', 'Hozirgi parol noto‘g‘ri']]);
    clearMockPasswordAttempts([user.id], ['CHANGE']);
    if (next === current) return validationFailed([['newPassword', 'Yangi parol hozirgisidan boshqa bo‘lsin']]);
    const temporary = user.mustChangePassword === true;
    Object.assign(user, { password: next, mustChangePassword: false });
    user.authVersion += 1;
    user.sessionEpoch += 1;
    db.userAudit.unshift({
      id: `UA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(), actorId: user.id, actorName: user.name,
      action: 'user.password.change', entityType: 'User', entityId: user.id, meta: { temporary, ip: '127.0.0.1' },
    });
    return HttpResponse.json({ accessToken: mockTokenFor(user) }, { status: 200, headers: { 'Set-Cookie': sessionCookie(user) } });
  }),

  // BE-26: QR uchun sir — faqat 2FA hali ulanmagan bo'lsa.
  http.post(`${API}/auth/2fa/setup`, async ({ request }) => {
    const subject = await challengeSubject(request);
    if ('error' in subject) return subject.error;
    if (subject.account.enabledAt) return fail(409, 'CONFLICT', '2FA allaqachon ulangan');
    subject.account.secret = MOCK_SETUP_SECRET;
    const label = encodeURIComponent(`Elchi Marketplace:${subject.user.phone}`);
    return ok({ secret: MOCK_SETUP_SECRET, otpauthUrl: `otpauth://totp/${label}?secret=${MOCK_SETUP_SECRET}&issuer=Elchi%20Marketplace&algorithm=SHA1&digits=6&period=30` });
  }),

  // BE-26: birinchi kod bilan yoqish → bir martalik zaxira kodlar (faqat shu javobda) va sessiya.
  http.post(`${API}/auth/2fa/enable`, async ({ request }) => {
    const subject = await challengeSubject(request);
    if ('error' in subject) return subject.error;
    const { account, user, body } = subject;
    if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) return fail(400, 'VALIDATION_ERROR', 'Kod 6 raqam', undefined, { details: [{ field: 'code', error: 'Kod 6 raqam' }] });
    if (account.enabledAt) return fail(409, 'CONFLICT', '2FA allaqachon ulangan');
    if (!account.secret) return fail(400, 'VALIDATION_ERROR', 'Avval 2FA ni ulang (QR)');
    const step = checkCode(account, body.code);
    if (typeof step !== 'number') return step;
    Object.assign(account, { enabledAt: new Date().toISOString(), lastStep: step, recovery: [...MOCK_NEW_RECOVERY_CODES], failed: 0, blockedUntil: null, reset: null });
    db.twoFactor.challenges.delete(subject.token);
    recordMockLogin(user, request, 'SUCCESS', 'PASSWORD_CODE');
    bindDeviceOnLogin(user, request);
    return ok({ recoveryCodes: [...MOCK_NEW_RECOVERY_CODES], accessToken: mockTokenFor(user) }, 200, { 'Set-Cookie': sessionCookie(user) });
  }),

  // BE-26: kirish — ilovadagi kod yoki bir martalik zaxira kod (3 xato → 15 daqiqa blok, 423).
  http.post(`${API}/auth/2fa/verify`, async ({ request }) => {
    const subject = await challengeSubject(request);
    if ('error' in subject) return subject.error;
    const { account, user, body } = subject;
    if (body.code !== undefined && (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code))) return fail(400, 'VALIDATION_ERROR', 'Kod 6 raqam', undefined, { details: [{ field: 'code', error: 'Kod 6 raqam' }] });
    if (!account.enabledAt || !account.secret) return fail(400, 'VALIDATION_ERROR', '2FA ulanmagan — avval ulang');
    if (typeof body.recoveryCode === 'string' && body.recoveryCode) {
      const blocked = reserveAttempt(account);
      if (blocked) return blocked;
      // Backend kodni aynan kelganidek HMAC qiladi — tire, bo'shliq yoki kichik harf mos kelmaydi.
      const index = account.recovery.indexOf(body.recoveryCode);
      if (index < 0) {
        recordMockLogin(user, request, 'WRONG_CODE', 'RECOVERY_CODE');
        return wrongCode(account, 'Tiklash kodi noto‘g‘ri');
      }
      account.recovery.splice(index, 1);
      Object.assign(account, { failed: 0, blockedUntil: null });
    } else {
      const step = checkCode(account, typeof body.code === 'string' ? body.code : '');
      if (typeof step !== 'number') {
        recordMockLogin(user, request, 'WRONG_CODE', 'PASSWORD_CODE');
        return step;
      }
      Object.assign(account, { lastStep: step, failed: 0, blockedUntil: null });
    }
    db.twoFactor.challenges.delete(subject.token);
    recordMockLogin(user, request, 'SUCCESS', typeof body.recoveryCode === 'string' && body.recoveryCode ? 'RECOVERY_CODE' : 'PASSWORD_CODE');
    bindDeviceOnLogin(user, request);
    return ok({ accessToken: mockTokenFor(user) }, 200, { 'Set-Cookie': sessionCookie(user) });
  }),

  http.get(`${API}/auth/me`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Token bekor qilingan, qayta tizimga kiring');
    return ok(currentUserView(user));
  }),

  // Backend `PATCH /auth/profile` (`UpdateProfileDto` + `forbidNonWhitelisted`): ism, telefon, avatar va (BE-90) til — `uz` |
  // `ru`. Optovik telefonni bu yerda almashtira olmaydi (403). Parol (backend #238) — hech bir rolga, hech bir rejimda:
  // `password` yuborilsa 400 `details[password]` va so'rovdagi boshqa maydonlar ham saqlanmaydi (bo'sh qiymat e'tiborsiz);
  // parol faqat `POST /auth/password/change` bilan. Sotuvchi va YaTT operator hozirgisidan boshqa `phone` yuborsa — SMS
  // o'chiq rejimda 409 `SMS_LOGIN_DISABLED`, yoqiq rejimda 403. Javob — `CurrentUserDto`.
  http.patch(`${API}/auth/profile`, async ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Token bekor qilingan, qayta tizimga kiring');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const errors: Array<[string, string]> = Object.keys(body)
      .filter((key) => !['name', 'phone', 'avatarUrl', 'password', 'language'].includes(key))
      .map((key) => [key, `property ${key} should not exist`]);
    if (body.language !== undefined && body.language !== 'uz' && body.language !== 'ru') errors.push(['language', 'language must be one of the following values: uz, ru']);
    if (body.name !== undefined && (typeof body.name !== 'string' || body.name.length < 1 || body.name.length > 255)) errors.push(['name', 'name must be longer than or equal to 1 characters']);
    if (body.phone !== undefined && (typeof body.phone !== 'string' || !/^\+998\d{9}$/.test(body.phone))) errors.push(['phone', 'Telefon raqami +998XXXXXXXXX formatida bo‘lishi kerak']);
    // DTO `@Transform`: bo'sh (yoki faqat bo'shliq) parol — yuborilmagan hisoblanadi.
    const password = typeof body.password === 'string' && body.password.trim() ? body.password : undefined;
    if (password !== undefined && password.length < 4) errors.push(['password', 'password must be longer than or equal to 4 characters']);
    if (errors.length) {
      return fail(400, 'VALIDATION_ERROR', errors[0][1], undefined, { message: errors.map(([, message]) => message), details: errors.map(([field, error]) => ({ field, error })) });
    }
    if (user.role === 'WHOLESALER' && body.phone !== undefined) return fail(403, 'FORBIDDEN', 'Kirish raqami profil sahifasida SMS kod bilan almashtiriladi');
    if (password) return validationFailed([['password', 'Parol hozirgi parol bilan almashtiriladi: POST /auth/password/change']]);
    if (typeof body.phone === 'string' && body.phone !== user.phone) {
      // Sotuvchi va YaTT operator shu raqamga kelgan SMS kod bilan kiradi — tasdiqsiz almashtirish yopiq.
      if (signsInBySms(user)) {
        return smsLoginOn()
          ? fail(403, 'FORBIDDEN', 'Kirish raqami hozircha almashtirilmaydi — administratorga murojaat qiling')
          : fail(409, 'SMS_LOGIN_DISABLED', 'SMS kod vaqtincha o‘chiq — kirish raqami hozircha almashtirilmaydi, administratorga murojaat qiling');
      }
      const taken = findMockUser(body.phone);
      if (taken && taken.id !== user.id) return fail(409, 'CONFLICT', "Bu telefon raqam allaqachon ro'yxatdan o'tgan");
      // Mock sessiyasi telefon raqamiga bog'langan: raqam almashgach qayta kirish kerak (backendda sessiya qoladi).
      moveMockAccountPhone(user, body.phone);
    }
    if (typeof body.name === 'string') user.name = body.name.trim();
    if (body.language === 'uz' || body.language === 'ru') user.language = body.language;
    return ok(currentUserView(user));
  }),

  // Backend: bloklangan — «Hisob faol emas»; sessiyalar bekor qilingan (rol, 2FA tiklash) — «Sessiya bekor qilingan».
  // Taklif (fe-15 §15): bloklangan yoki nofaol — sessiya bekor qilingan bo'lsa ham `ACCOUNT_*` va tafsilot.
  http.post(`${API}/auth/refresh`, ({ request, cookies }) => {
    const session = sessionFromCookie(cookies[SESSION_COOKIE]);
    if (!session) return fail(401, 'UNAUTHENTICATED', 'Refresh token topilmadi');
    const locked = accountLockResponse(session.account);
    if (locked) return locked;
    if (session.revoked) return fail(401, 'UNAUTHENTICATED', 'Sessiya bekor qilingan');
    // BE-78: telefon yoki planshetdan ruxsatsiz operator — 403; backend eski refresh sessiyasini allaqachon bekor qilgan.
    if (isRemoteRequest(request) && remoteGated(session.account)) {
      const denied = remoteDenied();
      denied.headers.set('Set-Cookie', clearedCookie);
      return denied;
    }
    return ok({ accessToken: mockTokenFor(session.account) }, 200, { 'Set-Cookie': sessionCookie(session.account) });
  }),

  // Backend chiqishda foydalanuvchining hamma refresh sessiyasini bekor qiladi; mock — shu brauzer sessiyasi.
  http.post(`${API}/auth/logout`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies) ?? sessionFromCookie(cookies[SESSION_COOKIE])?.account;
    if (user?.staff) user.staff.sessions = user.staff.sessions.filter((item) => !item.live);
    return ok(null, 200, { 'Set-Cookie': clearedCookie });
  }),

  http.get(`${API}/auth/sessions`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    const closed = closedDevices.get(user);
    const now = Date.now();
    // Backend ro'yxati bekor qilingan sessiyani ham `active: false` bilan qaytaradi — frontend uni ko'rsatmaydi.
    return ok([
      { id: CURRENT_SESSION_ID, userAgent: request.headers.get('user-agent') ?? 'Brauzer', ipAddress: '127.0.0.1', createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 7 * 86_400_000).toISOString(), current: true, active: true },
      ...otherDevices(user).filter((item) => !closed?.has(item.id)),
      { id: '0d6e2b7a-3c51-4f08-b9a4-6e1f2c8d7a35', createdAt: new Date(now - 10 * 86_400_000).toISOString(), expiresAt: new Date(now - 3 * 86_400_000).toISOString(), current: false, active: false },
    ]);
  }),

  // Backend (`auth.sessions.revoke`): ID — UUID; topilmasa yoki allaqachon bekor qilingan — 400.
  http.delete(`${API}/auth/sessions/:id`, ({ request, cookies, params }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    const id = String(params.id);
    const closed = closedDevices.get(user) ?? new Set<string>();
    if (!otherDevices(user).some((item) => item.id === id) || closed.has(id)) return fail(400, 'BAD_REQUEST', 'Sessiya topilmadi yoki allaqachon bekor qilingan');
    closedDevices.set(user, closed.add(id));
    return ok({ id, revoked: true });
  }),
];
