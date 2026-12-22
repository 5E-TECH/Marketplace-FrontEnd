import { statSync } from 'node:fs';
import { expect, test, type Page, type Request } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { supervisorCallSeeds } from '../../src/mocks/fixtures/supervisorCalls';
import { setMockOperatorCallsMoment } from '../../src/mocks/handlers/operatorCalls';
import { expireMockSupervisorCall, mockSupervisorCallKeep, mockSupervisorCalls } from '../../src/mocks/handlers/supervisor';
import { tashkentDate, tashkentDay } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-34 «Admin: qo‘ng‘iroq yozuvlari — tinglash, yuklab olish, nizo belgisi, yozuvsizlar» (admin-yozuvlar):
 * kartadagi TC1–TC4, uchta qabul mezoni, filtrlar (operator, sana, natija, lid, «yozuvsiz») backend parametrlariga va
 * real backend rad etadigan taklif maydonlarida sahifa buzilmasligi. Nizo belgisi va saqlash muddati — BE-52
 * (`PUT/DELETE /calls/{id}/dispute`, `retention`, `GET /calls/recording-retention`, `EXPIRED`), mock = backend 1c296dd. Admin — Nodira K. (900000007),
 * superadmin — Akmal S. (900000008), nazoratchi — Rustam Q. (900000004), operator — Dilnoza R. (900000003).
 * Mock qo'ng'iroqlar «hozirdan 4–325 daqiqa oldin» — davr «Oxirgi 7 kun» (soatga bog'liq emas).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
});

const ADMIN = '900000007';
const SUPERADMIN = '900000008';
const SUPERVISOR = '900000004';
const OPERATOR = '900000003';

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const playerTitle = (page: Page) => page.getByTestId('call-player').getByRole('heading', { level: 2 });
const callAudit = () => db.userAudit.filter((entry) => entry.action.startsWith('call.recording.'));
/** `GET /calls` so'rovlari parametrlari (yangisi oxirida). */
function callsRequests(page: Page): URLSearchParams[] {
  const seen: URLSearchParams[] = [];
  page.on('request', (request: Request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/api/v1/calls') && request.method() === 'GET') seen.push(url.searchParams);
  });
  return seen;
}
/** Backend be908a7: noma'lum so'rov maydoni — 400 «property X should not exist». */
const rejectField = (field: string) => ({
  status: 400,
  contentType: 'application/json',
  body: JSON.stringify({ statusCode: 400, message: [`property ${field} should not exist`], errorCode: 'VALIDATION_ERROR', details: [{ field, error: `property ${field} should not exist` }], requestId: 'e2e-400' }),
});

test.describe('TC1 / mezon 1: yuklab olish — faqat admin va superadmin, fayl va audit', () => {
  for (const [role, phone, actorId] of [['ADMIN', ADMIN, 'U-0007'], ['SUPERADMIN', SUPERADMIN, 'U-0008']] as const) {
    test(`TC1: ${role} yozuvni yukladi → fayl, auditda call.recording.download`, async ({ page }) => {
      await signIn(page, phone);
      await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011');
      await expect(playerTitle(page)).toHaveText(/L-1276/);
      await page.getByTestId('call-download').click();
      const dialog = page.getByTestId('download-dialog');
      await dialog.getByTestId('download-reason').fill('Elchi bilan nizo: mijoz summani boshqacha eshitgan');
      const downloading = page.waitForEvent('download');
      await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
      const download = await downloading;
      expect(download.suggestedFilename()).toBe('qongiroq-9011.wav');
      const file = await download.path();
      expect(statSync(file).size).toBeGreaterThan(44);
      await expect(page.getByText('Yozuv yuklab olindi')).toBeVisible();
      await expect(dialog).toBeHidden();
      const downloads = callAudit().filter((entry) => entry.action === 'call.recording.download');
      expect(downloads).toHaveLength(1);
      expect(downloads[0]).toMatchObject({ actorId, entityType: 'Call', entityId: '9011', meta: { role, leadId: 'L-1276' } });
      await expect(page.getByTestId('call-record-history')).toContainText('Yuklab oldi');
    });
  }

  test('TC1 (real backend shakli): `reason` maydoni 400 — sababsiz qayta yuboriladi, fayl yuklanadi, «sabab saqlanmadi» deyiladi', async ({ page }) => {
    await signIn(page, ADMIN);
    const bodies: string[] = [];
    await page.route('**/api/v1/calls/*/recording-link', async (route) => {
      const body = (route.request().postDataJSON() ?? {}) as { mode?: string; reason?: string };
      bodies.push(JSON.stringify(body));
      return body.reason === undefined ? route.fallback() : route.fulfill(rejectField('reason'));
    });
    await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011');
    await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
    await page.getByTestId('call-download').click();
    const dialog = page.getByTestId('download-dialog');
    await dialog.getByTestId('download-reason').fill('Elchi bilan nizo');
    const downloading = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    expect(statSync(await (await downloading).path()).size).toBeGreaterThan(44);
    await expect(page.getByText('sabab esa saqlanmadi')).toBeVisible();
    expect(bodies.slice(-2)).toEqual([JSON.stringify({ mode: 'DOWNLOAD', reason: 'Elchi bilan nizo' }), JSON.stringify({ mode: 'DOWNLOAD' })]);
    const download = callAudit().find((entry) => entry.action === 'call.recording.download');
    expect(download?.meta).not.toHaveProperty('reason');
  });

  test('Mezon 1: nazoratchi «Yozuvlar»da va operator «Mening qo‘ng‘iroqlarim»da «Yuklab olish» yo‘q', async ({ page }) => {
    await signIn(page, SUPERVISOR);
    await page.goto('/supervisor/recordings?period=week&operator=U-1059&call=9011');
    await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
    await expect(page.getByTestId('call-download')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Yuklab olish/ })).toHaveCount(0);
    await expect(page.getByTestId('call-player')).toContainText('Yuklab olish — faqat admin');

    const operator = await page.context().browser()!.newContext({ viewport: { width: 1440, height: 1000 } });
    await installMockApi(operator, { reset: false });
    const now = Date.parse(`${tashkentDate()}T14:37:00+05:00`);
    setMockOperatorCallsMoment(now);
    const op = await operator.newPage();
    await op.clock.setFixedTime(now);
    await signIn(op, OPERATOR);
    await op.goto('/operator/calls');
    await expect(op.getByTestId('operator-call-play').first()).toBeVisible();
    const main = op.getByTestId('operator-calls-page');
    await expect(main.getByRole('button', { name: /Yuklab olish/ })).toHaveCount(0);
    await expect(main.getByRole('link', { name: /Yuklab olish/ })).toHaveCount(0);
    await expect(main.locator('a[download]')).toHaveCount(0);
    await operator.close();
  });
});

test('TC2: SUPERVISOR /admin/recordings ni ochsa — 403 sahifa, qo‘ng‘iroqlar so‘ralmaydi; yuklab olish havolasi — server 403 va audit', async ({ page }) => {
  await signIn(page, SUPERVISOR);
  const requests = callsRequests(page);
  await page.goto('/admin/recordings?period=week');
  const forbidden = page.getByTestId('forbidden-page');
  await expect(forbidden).toContainText('Xato 403');
  await expect(forbidden).toContainText('Bu sahifa nazoratchi uchun yopiq');
  await expect(forbidden).toContainText('«Qo‘ng‘iroq yozuvlari» faqat admin va superadmin uchun');
  await expect(page.getByTestId('supervisor-recordings')).toHaveCount(0);
  expect(requests).toHaveLength(0);

  // Server tomoni (TEL-7): nazoratchi yuklab olish havolasini ochsa — 403, urinish auditda.
  await page.goto('/supervisor/recordings?period=week&operator=U-1059&call=9011&download=1');
  await expect(page.getByTestId('download-denied')).toContainText('Yozuvni yuklab olish faqat admin uchun');
  expect(callAudit()[0]).toMatchObject({ action: 'call.recording.denied', actorId: 'U-0004', entityId: '9011' });
  expect(callAudit().some((entry) => entry.action === 'call.recording.download')).toBe(false);
});

test('TC3: «Yozuvsiz» filtri → faqat yozuvsiz qo‘ng‘iroqlar (server filtri recording=MISSING)', async ({ page }) => {
  await signIn(page, ADMIN);
  const requests = callsRequests(page);
  await page.goto('/admin/recordings?period=week');
  await expect(page.getByTestId('call-row').first()).toBeVisible();
  await page.getByRole('tab', { name: /Yozuvsiz/ }).click();
  await expect(page).toHaveURL(/tab=missing/);
  const rows = page.getByTestId('call-row');
  const expected = supervisorCallSeeds().filter((seed) => seed.missing).length;
  await expect(rows).toHaveCount(expected);
  for (const row of await rows.all()) {
    await expect(row).toHaveAttribute('data-state', 'MISSING');
    await expect(row).toContainText('Yozuv yo‘q');
  }
  await expect(page.getByRole('tab', { name: /Yozuvsiz/ })).toContainText(String(expected));
  // Filtr serverda: so'rovda `recording=MISSING`, qolgan qatorlar brauzerda yashirilmagan.
  expect(requests.some((params) => params.get('recording') === 'MISSING' && params.get('limit') === '10')).toBe(true);
  await rows.first().click();
  await expect(page.getByTestId('call-player')).toHaveAttribute('data-state', 'MISSING');
  await expect(page.getByTestId('call-download')).toHaveCount(0);
});

/** Mock «bazasi» (BE-52 `lead.call`): qo'ng'iroq id si va saqlash ustunlari. */
const callIdOf = (leadId: string) => String(mockSupervisorCalls().find((call) => call.leadId === leadId)?.id);
const keepOf = (callId: string) => mockSupervisorCallKeep(callId)!;
/** Brauzer ichidan API (sessiya cookie si, CSRF sarlavhasi) — server javobi. */
type ApiJson = { errorCode?: string; message?: unknown; data?: unknown };
async function apiIn(page: Page, method: string, path: string, body?: unknown): Promise<{ status: number; json: ApiJson }> {
  return page.evaluate(async (request: { method: string; url: string; payload: unknown }) => {
    const response = await fetch(request.url, {
      method: request.method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: request.payload === undefined ? undefined : JSON.stringify(request.payload),
    });
    const json = (await response.json().catch(() => ({}))) as ApiJson;
    return { status: response.status, json };
  }, { method, url: `/api/v1${path}`, payload: body });
}

test('TC4 / mezon 3: admin nizo belgiladi → PUT {note}, muddat 1 yil (ro‘yxat, pleyer, fakt = audit = baza); belgi olinsa — yana 90 kun', async ({ page }) => {
  await signIn(page, ADMIN);
  const sent: string[] = [];
  page.on('request', (request) => {
    if (/\/calls\/9011\/dispute$/.test(request.url())) sent.push(`${request.method()} ${request.postData() ?? ''}`);
  });
  await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011');
  await expect(playerTitle(page)).toHaveText(/L-1276/);
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  const plain = tashkentDay(Date.parse(String(keepOf('9011').retainUntil)));
  await expect(page.getByTestId('call-kept-note')).toHaveText(`${plain} gacha saqlanadi (90 kun)`);

  await page.getByTestId('call-dispute').click();
  const dialog = page.getByTestId('dispute-dialog');
  await expect(dialog).toContainText('90 kun o‘rniga 1 yil');
  await dialog.getByTestId('dispute-kind').selectOption('CUSTOMER_COMPLAINT');
  await dialog.getByTestId('dispute-reason').fill('Mijoz «buyurtma bermaganman» demoqda');
  await dialog.getByRole('button', { name: 'Nizoli deb belgilash' }).click();
  await expect(page.getByText('Nizoli deb belgilandi')).toBeVisible();
  const note = 'Mijoz e’tirozi — Mijoz «buyurtma bermaganman» demoqda';
  expect(sent).toEqual([`PUT ${JSON.stringify({ note })}`]);

  // Audit (gateway shakli) == mock bazasi: sabab ADMIN, muddat belgilangan paytdan UTC yil +1.
  const audit = callAudit()[0];
  expect(audit).toMatchObject({ action: 'call.recording.dispute.set', actorId: 'U-0007', entityType: 'Call', entityId: '9011', meta: { note, ip: '127.0.0.1' } });
  const dispute = keepOf('9011').dispute!;
  expect(dispute).toMatchObject({ reason: 'ADMIN', note, until: audit.meta?.until });
  const yearLater = new Date(dispute.at);
  yearLater.setUTCFullYear(yearLater.getUTCFullYear() + 1);
  expect(dispute.until).toBe(yearLater.toISOString());
  expect(keepOf('9011').copy).toBe('PENDING');

  const kept = tashkentDay(Date.parse(dispute.until));
  await expect(page.getByTestId('call-kept-note')).toHaveText(`${kept} gacha saqlanadi (1 yil, nizoli)`);
  await expect(page.getByTestId('call-row').filter({ hasText: 'L-1276' })).toContainText(`Nizoli · ${kept} gacha`);
  const facts = page.getByTestId('call-dispute-facts');
  await expect(facts).toHaveAttribute('data-reason', 'ADMIN');
  await expect(facts).toContainText('Nodira K.');
  await expect(facts).toContainText(note);
  await expect(facts).toContainText(`${kept} gacha (1 yil)`);
  await expect(page.getByTestId('call-record-history')).toContainText('Nizoli deb belgiladi');
  await expect(page.getByTestId('call-record-history')).toContainText(`«${note}»`);

  // Belgini olish: DELETE, muddat yana oddiy (server javobidagi sana).
  await page.getByTestId('call-dispute-close').click();
  const close = page.getByTestId('close-dispute-dialog');
  await expect(close).toContainText('yozuv kelganidan 90 kun');
  await close.getByRole('button', { name: 'Nizoni yopish' }).click();
  await expect(page.getByText('Nizo yopildi')).toBeVisible();
  await expect(page.getByText(`L-1276 · yozuv ${plain} gacha saqlanadi.`)).toBeVisible();
  expect(sent.at(-1)).toBe('DELETE ');
  expect(callAudit()[0]).toMatchObject({ action: 'call.recording.dispute.clear', actorId: 'U-0007', entityId: '9011', meta: { ip: '127.0.0.1' } });
  expect(keepOf('9011')).toMatchObject({ dispute: null, copy: null });
  await expect(page.getByTestId('call-kept-note')).toHaveText(`${plain} gacha saqlanadi (90 kun)`);
  await expect(page.getByTestId('call-dispute-facts')).toHaveCount(0);
  await expect(page.getByTestId('call-dispute')).toBeVisible();
  await expect(page.getByTestId('call-row').filter({ hasText: 'L-1276' })).not.toContainText('Nizoli');

  // Belgi yo'q — qayta olish 409 CALL_DISPUTE_MISSING; izoh 3 belgidan kam — 400 (backend xabari aynan).
  expect(await apiIn(page, 'DELETE', '/calls/9011/dispute')).toMatchObject({ status: 409, json: { errorCode: 'CALL_DISPUTE_MISSING', message: 'Qo‘ng‘iroq nizoli emas' } });
  expect(await apiIn(page, 'PUT', '/calls/9011/dispute', { note: '  ab ' })).toMatchObject({ status: 400, json: { message: ['note must be longer than or equal to 3 characters'] } });
  expect(await apiIn(page, 'PUT', '/calls/9011/dispute', { note: 'Tekshiruv', kind: 'OTHER' })).toMatchObject({ status: 400, json: { message: ['property kind should not exist'] } });
  expect(await apiIn(page, 'PUT', '/calls/abc/dispute', { note: 'Tekshiruv' })).toMatchObject({ status: 400, json: { message: 'id musbat son bo‘lishi kerak' } });
});

test('TC4: nazoratchi nizo belgisi va 1 yillik muddatni ko‘radi, lekin qo‘ya/ola olmaydi (tugma yo‘q, server 403)', async ({ page }) => {
  await signIn(page, SUPERVISOR);
  const admin = callIdOf('L-1092');
  const fraud = callIdOf('L-1118');
  await page.goto(`/supervisor/recordings?period=week&tab=disputed&call=${admin}`);
  await expect(playerTitle(page)).toHaveText(/L-1092/);
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  const kept = tashkentDay(Date.parse(String(keepOf(admin).dispute?.until)));
  const facts = page.getByTestId('call-dispute-facts');
  await expect(facts).toHaveAttribute('data-reason', 'ADMIN');
  await expect(facts).toContainText('Admin ·');
  await expect(facts).toContainText('Mijoz e’tirozi — «buyurtma bermaganman»');
  await expect(facts).toContainText(`${kept} gacha (1 yil)`);
  await expect(page.getByTestId('call-kept-note')).toHaveText(`${kept} gacha saqlanadi (1 yil, nizoli)`);
  for (const id of ['call-dispute', 'call-dispute-close', 'call-download']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Nizoli deb belgilash|Nizoni yopish/ })).toHaveCount(0);

  await page.getByTestId('call-row').filter({ hasText: 'L-1118' }).click();
  await expect(page.getByTestId('call-dispute-facts')).toHaveAttribute('data-reason', 'FRAUD');
  await expect(page.getByTestId('call-dispute-facts')).toContainText('Tizim (avtomatik)');
  await expect(page.getByTestId('call-dispute-facts')).toContainText('Firibgarlik hodisasi');

  const before = callAudit().length;
  for (const [method, body] of [['PUT', { note: 'Tekshiruv uchun' }], ['DELETE', undefined]] as const) {
    expect(await apiIn(page, method, `/calls/${fraud}/dispute`, body)).toMatchObject({ status: 403, json: { errorCode: 'FORBIDDEN', message: 'Bu amal uchun ruxsat yetarli emas' } });
  }
  expect(await apiIn(page, 'GET', '/calls/recording-retention')).toMatchObject({ status: 403, json: { errorCode: 'FORBIDDEN' } });
  expect(keepOf(fraud).dispute).toMatchObject({ reason: 'FRAUD' });
  expect(callAudit()).toHaveLength(before);
});

test('Muddati tugagan yozuv (EXPIRED): pleyer o‘rnida «saqlash muddati tugagan», tinglash 404 RECORDING_EXPIRED, amallar yo‘q', async ({ page }) => {
  await signIn(page, ADMIN);
  expireMockSupervisorCall('9011');
  await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011');
  const player = page.getByTestId('call-player');
  await expect(player).toHaveAttribute('data-state', 'EXPIRED');
  const date = tashkentDay(Date.parse(String(keepOf('9011').retainUntil)));
  await expect(player).toContainText('Saqlash muddati tugagan — yozuvni tinglab bo‘lmaydi');
  await expect(player).toContainText(`Yozuv ${date} gacha saqlangan edi`);
  await expect(page.getByTestId('call-playback')).toHaveCount(0);
  for (const id of ['call-download', 'call-dispute', 'call-dispute-close']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByTestId('call-row').filter({ hasText: 'L-1276' })).toHaveAttribute('data-state', 'EXPIRED');
  expect(await apiIn(page, 'POST', '/calls/9011/recording-link', {})).toMatchObject({ status: 404, json: { errorCode: 'RECORDING_EXPIRED', message: 'Yozuvning saqlash muddati tugagan' } });
});

test('«Nizoli» tabi: real backend `disputed` ni rad etadi (400) — bo‘sh, halol izoh; mockda (taklif) — nizoli yozuvlar', async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto('/admin/recordings?period=week&tab=disputed');
  const rows = page.getByTestId('call-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'L-1118' })).toContainText('Nizoli ·');

  await page.route('**/api/v1/calls?*', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    return params.has('disputed') ? route.fulfill(rejectField('disputed')) : route.fallback();
  });
  await page.reload();
  await expect(page.getByTestId('calls-empty')).toContainText('Nizoli yozuvlarni alohida saralash hali ishlamaydi');
  await expect(page.getByTestId('call-row')).toHaveCount(0);
});

test('Mezon 2: yozuvsiz qo‘ng‘iroq — qizil xato qatori (kompyuter va telefon), banner va pleyerda xato', async ({ page }) => {
  await signIn(page, ADMIN);
  await page.goto('/admin/recordings?period=week&operator=U-1059');
  const missing = page.getByTestId('call-row').filter({ hasText: 'L-1264' });
  await expect(missing).toHaveAttribute('data-state', 'MISSING');
  await expect(missing).toHaveCSS('background-color', 'rgb(253, 232, 234)');
  await expect(missing).toHaveCSS('box-shadow', /rgb\(190, 42, 59\)/);
  await expect(missing.getByText('Yozuv yo‘q')).toHaveCSS('color', 'rgb(190, 42, 59)');
  const ready = page.getByTestId('call-row').filter({ hasText: 'L-1241' });
  await expect(ready).not.toHaveCSS('background-color', 'rgb(253, 232, 234)');
  await expect(page.getByTestId('calls-missing-banner')).toContainText('yozuvsiz qoldi — hisobotda xato');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('call-row').filter({ hasText: 'L-1264' })).toHaveCSS('background-color', 'rgb(253, 232, 234)');

  // Tanlanganda fon — tanlov rangi, chapdagi qizil chiziq qoladi; pleyerda xato, amallar yo'q.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await missing.click();
  await expect(missing).toHaveAttribute('aria-current', 'true');
  await expect(missing).toHaveCSS('box-shadow', /rgb\(190, 42, 59\)/);
  await expect(page.getByTestId('call-player')).toHaveAttribute('data-state', 'MISSING');
  await expect(page.getByTestId('call-player')).toContainText('Yozuv topilmadi — hisobotda xato');
  await expect(page.getByTestId('call-download')).toHaveCount(0);
  await expect(page.getByTestId('call-dispute')).toHaveCount(0);
});

test('Mezon 3: saqlash muddati ko‘rinadi — pleyer va yuklab olish oynasida (server `keepUntil`); «Saqlash va ruxsat» — sozlamadan (90 kun, nizoli 1 yil)', async ({ page }) => {
  await signIn(page, ADMIN);
  const settings: number[] = [];
  page.on('response', (response) => {
    if (response.url().endsWith('/api/v1/calls/recording-retention')) settings.push(response.status());
  });
  await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011');
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  const kept = tashkentDay(Date.parse(String(keepOf('9011').retainUntil)));
  await expect(page.getByTestId('call-kept-note')).toHaveText(`${kept} gacha saqlanadi (90 kun)`);
  const storage = page.getByTestId('call-storage');
  await expect(storage).toContainText('90 kun, keyin avtomatik o‘chiriladi');
  await expect(storage).toContainText('Nizoli buyurtma');
  await expect(storage).toContainText('1 yil');
  expect(settings).toContain(200);
  await page.getByTestId('call-download').click();
  await expect(page.getByTestId('download-dialog')).toContainText(`${kept} gacha (90 kun)`);
  await page.getByTestId('download-dialog').getByRole('button', { name: 'Bekor qilish' }).click();

  // Nizoli yozuv (L-1092): «1 yil, nizoli» — muddat nizo belgisidan.
  const disputed = callIdOf('L-1092');
  await page.goto(`/admin/recordings?period=week&tab=disputed&call=${disputed}`);
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  const until = tashkentDay(Date.parse(String(keepOf(disputed).dispute?.until)));
  await expect(page.getByTestId('call-kept-note')).toHaveText(`${until} gacha saqlanadi (1 yil, nizoli)`);
  await expect(page.getByTestId('call-dispute-facts')).toContainText('Nodira K.');
});

test('Mezon 3: sozlama ochilmasa — muddat o‘rnida «—» va izoh, soxta 90 kun yo‘q', async ({ page }) => {
  await signIn(page, ADMIN);
  await page.route('**/api/v1/calls/recording-retention', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Ichki xato', errorCode: 'INTERNAL_ERROR', requestId: 'e2e-500' }) }));
  await page.goto('/admin/recordings?period=week&operator=U-1059');
  const storage = page.getByTestId('call-storage');
  await expect(storage).toContainText('Sozlama ochilmadi — muddat ko‘rsatilmadi');
  await expect(storage).not.toContainText('90 kun');
});

test('Filtrlar backend parametrlariga: operator → operatorId, sana → from/to, lid → leadId; topilmasa «Filtrlarni tozalash»', async ({ page }) => {
  await signIn(page, ADMIN);
  const requests = callsRequests(page);
  await page.goto('/admin/recordings?period=week&operator=U-1059');
  await expect(page.getByTestId('call-row').first()).toBeVisible();
  const last = () => requests.at(-1)!;
  expect(last().get('operatorId')).toBe('U-1059');
  expect(last().get('to')).toBe(tashkentDate());
  expect(last().get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  const search = page.getByRole('searchbox', { name: 'Yozuvlarni qidirish' });
  await search.fill('L-1276');
  await expect(page.getByTestId('call-row')).toHaveCount(1);
  await expect(page.getByTestId('call-row')).toContainText('L-1276');
  expect(requests.some((params) => params.get('leadId') === '1276' && !params.has('search'))).toBe(true);

  await search.fill('L-1299');
  const empty = page.getByTestId('calls-empty');
  await expect(empty).toContainText('«L-1299» bo‘yicha qo‘ng‘iroq yo‘q');
  await expect(empty).toContainText('Lid raqamini tekshiring yoki operator va davr filtrlarini tozalang.');
  await empty.getByRole('button', { name: 'Filtrlarni tozalash' }).click();
  await expect(page).not.toHaveURL(/operator=/);
  await expect(page).toHaveURL(/period=all/);
  await expect(page).toHaveURL(/q=L-1299/);
  await expect.poll(() => requests.some((params) => params.get('leadId') === '1299' && !params.has('operatorId') && !params.has('from'))).toBe(true);
  await expect(empty.getByRole('button', { name: 'Filtrlarni tozalash' })).toHaveCount(0);
});

test('Filtrlar: natija va ism bo‘yicha qidiruv backendda yo‘q (400) — sahifa buzilmaydi, «serverda hali yoqilmagan»', async ({ page }) => {
  await signIn(page, ADMIN);
  await page.route('**/api/v1/calls?*', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const field = ['search', 'result', 'disputed'].find((name) => params.has(name));
    return field ? route.fulfill(rejectField(field)) : route.fallback();
  });
  await page.goto('/admin/recordings?period=week&operator=U-1059');
  await expect(page.getByTestId('call-row').first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Yozuvlarni qidirish' }).fill('Rustam');
  await expect(page.getByTestId('calls-empty')).toContainText('Qidiruv va «Natija» filtri serverda hali yoqilmagan');
  await page.getByRole('searchbox', { name: 'Yozuvlarni qidirish' }).fill('');
  await expect(page.getByTestId('call-row').first()).toBeVisible();
  await page.getByRole('combobox', { name: /Natija/ }).selectOption({ label: 'Tasdiqlandi' });
  await expect(page.getByTestId('calls-empty')).toContainText('serverda hali yoqilmagan');
  await expect(page.getByTestId('call-storage')).toBeVisible();
});

test('Tinglash: har tanlangan yozuv — yangi recording-link (LISTEN) va server auditi; «Yozuv tarixi»da «Tingladi»', async ({ page }) => {
  await signIn(page, ADMIN);
  const links: string[] = [];
  page.on('request', (request) => {
    if (/\/calls\/[^/]+\/recording-link$/.test(request.url())) links.push(`${request.url().replace(/^.*\/calls\//, '')} ${request.postData() ?? ''}`);
  });
  await page.goto('/admin/recordings?period=week&operator=U-1059');
  // Avtomatik tanlangan yozuv tinglanmagan — havola so'ralmaydi, audit yo'q.
  await expect(page.getByTestId('call-audit-note')).toContainText('Tinglash audit jurnaliga yoziladi');
  expect(links).toEqual([]);
  await page.getByTestId('call-row').filter({ hasText: 'L-1276' }).click();
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  await expect(page.getByTestId('call-audit-note')).toContainText('Tinglash audit jurnaliga yozildi');
  await page.getByTestId('call-row').filter({ hasText: 'L-1241' }).click();
  await expect(playerTitle(page)).toHaveText(/L-1241/);
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  expect(links.map((line) => line.split(' ')[1])).toEqual(['{}', '{}']);
  const listens = callAudit().filter((entry) => entry.action === 'call.recording.listen');
  expect(listens.map((entry) => [entry.actorId, entry.meta?.role])).toEqual([['U-0007', 'ADMIN'], ['U-0007', 'ADMIN']]);
  await expect(page.getByTestId('call-record-history')).toContainText('Nodira K. · Admin (siz)');
});

test('360 px: ro‘yxat va pleyer sahifasida gorizontal aylantirish yo‘q; matnda ichki belgilar yo‘q', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signIn(page, ADMIN);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  await page.goto('/admin/recordings?period=week&operator=U-1059');
  await expect(page.getByTestId('call-row').first()).toBeVisible();
  await expect(page.getByTestId('call-storage')).toBeVisible();
  expect(await fits()).toBe(true);
  const listText = await page.getByTestId('supervisor-recordings').innerText();
  await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011&player=1');
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  expect(await fits()).toBe(true);
  const playerText = await page.getByTestId('supervisor-recordings').innerText();
  for (const text of [listText, playerText]) {
    expect(text).not.toMatch(/\bTZ\b|\b(TEL|EQ|BE|FE)-\d|\(taklif\)|\[taklif\]|backend|\[savol\]|undefined|NaN/i);
  }
});
