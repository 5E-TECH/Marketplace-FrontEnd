import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_TEAM_ID } from '../../src/mocks/fixtures/staff';
import { createMockStaff } from '../../src/mocks/fixtures/users';
import { setMockSupervisorOperatorState } from '../../src/mocks/handlers/supervisor';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';

/**
 * FE-21 «Operator profili» (nazoratchi-operator-profili): Dilnoza R. (U-0003) — to'ldirilgan; Temur K. (U-1062) — soxta
 * tasdiq shubhasi; Sanjar B. (U-1058) — bonus qaytarilgan; yangi operator — «Ma’lumot kam». Nazoratchi — Rustam Q.
 * Mock qo'ng'iroqlar «hozirdan 4–325 daqiqa oldin»: Toshkent 00:00–00:04 da bugungi yozuv bo'lmasdi (tinglash testi) —
 * shuning uchun soat 12:00 ga qotirilgan (`fixClock`).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

// Mock vaqtlari «hozirdan N soat oldin»: brauzer va mock soati Toshkent 12:00 da — tunda ham «bugun» (support/clock.ts).
fixClock();

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
});

async function signIn(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000004');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const profile = (page: Page) => page.getByTestId('operator-profile');
const dotted = (date: string) => date.split('-').reverse().join('.');
const missing = { status: 404, json: { statusCode: 404, errorCode: 'NOT_FOUND', message: 'Cannot GET' } };

test('«To‘liq profil» — Operatorlar oynasidan profil sahifasiga, orqaga havola ro‘yxatga qaytaradi', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators');
  await page.getByTestId('ops-row').filter({ hasText: 'Temur K.' }).getByRole('button', { name: 'Temur K.', exact: true }).click();
  await page.getByTestId('operator-detail').getByTestId('operator-full-profile').click();
  await expect(page).toHaveURL(/\/supervisor\/operators\/U-1062$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Temur K.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Operatorlar', exact: true }).first()).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Orqaga: Operatorlar' }).click();
  await expect(page).toHaveURL(/\/supervisor\/operators$/);
});

test('to‘ldirilgan: barcha bloklar — Bugun, rad foizi, qo‘ng‘iroqlar, sifat, bonus, 7 kun; davr almashadi', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators/U-0003');
  await expect(page.getByRole('heading', { level: 1, name: 'Dilnoza R.' })).toBeVisible();
  await expect(profile(page)).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('profile-card')).toContainText('Operator · U-0003');
  await expect(page.getByTestId('profile-card')).toContainText('ko‘pi bilan 5 ta yangi lid');
  await expect(page.getByTestId('profile-card').getByRole('link', { name: 'Qo‘ng‘iroq yozuvlari' })).toHaveAttribute('href', '/supervisor/recordings?operator=U-0003');

  await expect(page.getByTestId('today-attempts')).toContainText('38');
  await expect(page.getByTestId('today-attempts')).toContainText('25 suhbat, 13 javobsiz');
  await expect(page.getByTestId('today-approve')).toContainText('41%');
  await expect(page.getByTestId('today-approve')).toContainText('9 / 22 yaroqli · jamoa 42%');
  await expect(page.getByTestId('today-upsell')).toContainText('hozircha hisoblanmaydi');

  const outcome = page.getByTestId('outcome-section');
  await expect(page.getByTestId('outcome-rate')).toHaveText('28%');
  await expect(outcome).toContainText('7 / 25 yakunlangan buyurtma');
  await expect(page.getByTestId('outcome-badge')).toHaveText('O‘rtachadan yuqori emas');
  await expect(outcome).toContainText('94 ta tasdiqlagan buyurtmadan:');
  await expect(outcome).toContainText('Jamoa, shu davr: 30% (72 / 244)');

  await expect(page.getByTestId('profile-call').first()).toBeVisible();
  await expect(page.getByTestId('calls-section')).toContainText('Har tinglash audit jurnaliga yoziladi. Yuklab olish — faqat admin.');
  await expect(page.getByTestId('quality-section')).toContainText('Baholash mezonlari hali belgilanmagan.');
  await expect(page.getByTestId('bonus-section')).toContainText('Qaytarib olingan');

  const week = page.getByTestId('week-section');
  await expect(week.getByRole('heading', { name: '7 kunda 94 ta buyurtma tasdiqladi' })).toBeVisible();
  await expect(page.getByTestId('week-row')).toHaveCount(7);
  await expect(page.getByTestId('week-row').first()).toContainText(dotted(tashkentDate()));
  await expect(week.getByText('dam olish', { exact: false }).first()).toBeVisible();
  await expect(week.locator('tfoot')).toContainText('Jami, 7 kun');
  await expect(week.locator('tfoot')).toContainText('391');

  await week.getByLabel('Davr:').selectOption('prev7');
  await expect(page.getByTestId('week-row').first()).toContainText(dotted(addDays(tashkentDate(), -7)));
  // Rad foizi davr tanlovidan qat'i nazar — oxirgi 7 kun.
  await expect(page.getByTestId('outcome-rate')).toHaveText('28%');
});

test('soxta tasdiq shubhasi: hodisa ogohlantirishi, rad foizi o‘rtachadan yuqori', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators/U-1062');
  const incident = page.getByTestId('profile-incident');
  await expect(incident).toContainText('Soxta tasdiq shubhasi — Firibgarlik markazida ko‘rib chiqilmoqda');
  await expect(incident).toContainText(`Hodisa ${dotted(addDays(tashkentDate(), -1))}, 18:00 da ochilgan.`);
  await expect(incident.getByRole('button', { name: 'Hodisani ochish' })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId('outcome-rate')).toHaveText('42%');
  await expect(page.getByTestId('outcome-badge')).toHaveText('O‘rtachadan yuqori');
  await expect(page.getByTestId('outcome-section')).toContainText('8 / 19 yakunlangan buyurtma');
});

test('bonusni qaytarish so‘rovi: sababsiz xato, yuborilgach so‘rov qatori va audit; takror so‘rab bo‘lmaydi', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators/U-1062');
  await page.getByTestId('profile-menu').click();
  await page.getByRole('menuitem', { name: 'Bonusni qaytarishni so‘rash' }).click();
  const dialog = page.getByTestId('bonus-request-dialog');
  await expect(dialog).toContainText('Temur K. · U-1062');
  await expect(dialog.getByTestId('bonus-order')).toHaveText(['L-1258', 'L-1240']);

  await dialog.getByRole('button', { name: 'Adminga yuborish' }).click();
  await expect(dialog).toContainText('Sabab va dalilni yozing — qaror jurnalga shu bilan tushadi');
  await expect(dialog.getByLabel('Sabab va dalil')).toHaveAttribute('aria-invalid', 'true');

  await dialog.getByRole('button', { name: 'L-1240 ni olib tashlash' }).click();
  await dialog.getByRole('button', { name: 'Buyurtma qo‘shish' }).click();
  await dialog.getByLabel('Buyurtma raqami').fill('1246');
  await dialog.getByLabel('Buyurtma raqami').press('Enter');
  await expect(dialog.getByTestId('bonus-order')).toHaveText(['L-1258', 'L-1246']);
  await dialog.getByLabel('Sabab va dalil').fill('Yozuvlarda mijoz buyurtmani aniq tasdiqlamagan');
  await dialog.getByRole('button', { name: 'Adminga yuborish' }).click();
  await expect(page.getByText('So‘rov adminga yuborildi')).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(db.userAudit[0]).toMatchObject({ action: 'operator.bonus.revoke-request', actorId: 'U-0004', entityId: 'U-1062', meta: { orderIds: ['L-1258', 'L-1246'] } });

  await expect(page.getByTestId('bonus-request')).toContainText('adminda');
  await page.getByTestId('profile-menu').click();
  await expect(page.getByRole('menuitem', { name: 'Bonusni qaytarishni so‘rash' })).toHaveAttribute('aria-disabled', 'true');
});

test('bonus qaytarilgan: admin qarori ogohlantirishi va buyurtma; hodisasiz menyu bandi o‘chiq', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators/U-1058');
  const revoked = page.getByTestId('bonus-revoked');
  await expect(revoked).toContainText('Bonus qaytarib olindi — 1 ta buyurtma');
  await expect(page.getByTestId('bonus-section')).toContainText('L-1219');
  await expect(page.getByTestId('bonus-section')).toContainText('Firibgarlik markazi · Nodira K.');
  await page.getByTestId('profile-menu').click();
  await expect(page.getByRole('menuitem', { name: 'Bonusni qaytarishni so‘rash' })).toHaveAttribute('aria-disabled', 'true');
});

test('holatni o‘zgartirish: ⋯ → Tanaffus + sabab — profil holati yangilanadi', async ({ page }) => {
  setMockSupervisorOperatorState('U-0003', 'ONLINE');
  await signIn(page);
  await page.goto('/supervisor/operators/U-0003');
  await expect(page.getByTestId('profile-card')).toContainText('Onlayn');
  await page.getByTestId('profile-menu').click();
  await page.getByRole('menuitem', { name: 'Holatini o‘zgartirish' }).click();
  const dialog = page.getByTestId('operator-state-dialog');
  await expect(dialog).toContainText('Dilnoza R. holatini o‘zgartirish');
  await dialog.getByRole('radio', { name: 'Tanaffus' }).check();
  await dialog.getByLabel('Sabab').fill('Jamoa yig‘ilishi');
  await dialog.getByRole('button', { name: 'Tanaffusga chiqarish' }).click();
  await expect(page.getByText('Dilnoza R. tanaffusga chiqarildi')).toBeVisible();
  await expect(page.getByTestId('profile-card')).toContainText('Tanaffus');
});

test('tinglash: yozuv oynasi, audit jurnaliga yoziladi; saqlash muddati ko‘rinadi, nizo belgisi tugmasi yo‘q (faqat admin)', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators/U-0003');
  const call = page.getByTestId('profile-call').first();
  await call.getByRole('button', { name: /^Tinglash:/ }).click();
  const dialog = page.getByTestId('profile-listen-dialog');
  await expect(dialog.getByRole('heading', { name: 'Yozuvni tinglash' })).toBeVisible();
  await expect(dialog.getByTestId('listen-audited')).toContainText('Tinglash audit jurnaliga yozildi', { timeout: 15_000 });
  expect(db.userAudit.some((entry) => entry.action === 'call.recording.listen' && entry.actorId === 'U-0004')).toBe(true);
  await expect(dialog).toContainText('Yuklab olish — faqat admin');
  await expect(dialog).toContainText(/gacha saqlanadi/);
  // BE-52: nizo belgisini nazoratchi qo'ya olmaydi (server 403) — tugma yo'q.
  await expect(dialog.getByRole('button', { name: 'Nizoli deb belgilash' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Yopish' }).last().click();
  await expect(dialog).toBeHidden();
});

test('operator topilmadi (404): sarlavha va ro‘yxatga havola', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor/operators/U-9999');
  await expect(profile(page)).toHaveAttribute('data-state', 'not-found');
  await expect(page.getByRole('heading', { level: 1, name: 'Operator topilmadi' })).toBeVisible();
  await page.getByRole('link', { name: 'Operatorlar ro‘yxati' }).click();
  await expect(page).toHaveURL(/\/supervisor\/operators$/);
});

test('taklif endpointlari yo‘q (404): ism, holat va qo‘ng‘iroqlar chiqadi, ko‘rsatkichlar «—», bloklar yashirilmaydi', async ({ page }) => {
  await page.route('**/api/v1/supervisor/operators/*/profile', (route) => route.fulfill(missing));
  await page.route('**/api/v1/supervisor/operators/*/stats**', (route) => route.fulfill(missing));
  // Zaxira manbai (BE-55 `/supervisor/metrics`) ham javob bermasa — ko'rsatkichlar «—», bloklar joyida.
  await page.route('**/api/v1/supervisor/metrics**', (route) => route.fulfill(missing));
  await page.route('**/api/v1/supervisor/team**', (route) => route.fulfill(missing));
  await signIn(page);
  // Qo'ng'iroqlar — mavjud `GET /calls` dan (bugungi): namunadagi qo'ng'iroqlar nisbiy vaqtda, yarim tundan keyin kechaga
  // o'tishi mumkin — shuning uchun ro'yxat javobdagi songa solishtiriladi.
  const callsResponse = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/api/v1/calls') && response.url().includes('operatorId='));
  await page.goto('/supervisor/operators/U-1062');
  await expect(page.getByRole('heading', { level: 1, name: 'Temur K.' })).toBeVisible();
  await expect(profile(page)).toHaveAttribute('data-state', 'ready');
  await expect(page.getByTestId('profile-card')).toContainText('Onlayn');
  const calls = await callsResponse;
  expect(calls.status()).toBe(200);
  const { data } = (await calls.json()) as { data: { items: unknown[] } };
  await expect(page.getByTestId('profile-call')).toHaveCount(data.items.length);
  for (const key of ['attempts', 'confirmed', 'approve', 'first']) await expect(page.getByTestId(`today-${key}`)).toContainText('—');
  await expect(page.getByTestId('outcome-rate')).toHaveText('—');
  await expect(page.getByTestId('outcome-section')).toContainText('Jamoa, shu davr: —');
  await expect(page.getByTestId('week-row')).toHaveCount(7);
  await expect(page.getByTestId('quality-section')).toBeVisible();
  await expect(page.getByTestId('bonus-section')).toBeVisible();
  // Hodisa ma'lumoti yo'q — bonus so'rovi o'chiq.
  await page.getByTestId('profile-menu').click();
  await expect(page.getByRole('menuitem', { name: 'Bonusni qaytarishni so‘rash' })).toHaveAttribute('aria-disabled', 'true');
});

test('xato: profil, jamoa va jonli holat javob bermasa — «Profil ochilmadi», qayta urinish', async ({ page }) => {
  const failed = { status: 500, json: { statusCode: 500, errorCode: 'INTERNAL', message: 'x' } };
  await page.route('**/api/v1/supervisor/operators/*/profile', (route) => route.fulfill(failed));
  await page.route('**/api/v1/supervisor/team**', (route) => route.fulfill(failed));
  await page.route('**/api/v1/operator/queue-summary**', (route) => route.fulfill(failed));
  await signIn(page);
  await page.goto('/supervisor/operators/U-0003');
  await expect(profile(page)).toHaveAttribute('data-state', 'error', { timeout: 15_000 });
  await expect(page.getByTestId('profile-error')).toContainText('Profil ochilmadi');
  await page.unroute('**/api/v1/supervisor/operators/*/profile');
  await page.unroute('**/api/v1/supervisor/team**');
  await page.unroute('**/api/v1/operator/queue-summary**');
  await page.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dilnoza R.' })).toBeVisible();
});

test('ma’lumot kam: hali kirmagan operator — «Hali kirmagan» va jamoa sahifasiga havola', async ({ page }) => {
  const created = createMockStaff({ phone: '901234567', role: 'OPERATOR_LEAD', firstName: 'Bahrom', lastName: 'Olimov', createdBy: { id: 'U-0004', name: 'Rustam Q.' }, teamId: MOCK_TEAM_ID, smsSent: true });
  await signIn(page);
  await page.goto(`/supervisor/operators/${created.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bahrom O.' })).toBeVisible();
  await expect(profile(page)).toHaveAttribute('data-state', 'sparse');
  await expect(page.getByTestId('profile-card')).toContainText('Hali kirmagan');
  const sparse = page.getByTestId('sparse-section');
  await expect(sparse).toContainText('Hali qo‘ng‘iroq yo‘q');
  await expect(sparse.getByRole('link', { name: 'Jamoa sahifasi' })).toHaveAttribute('href', '/supervisor/operators?tab=team');
  await expect(page.getByTestId('outcome-section')).toHaveCount(0);
});

test('planshet 768: tartib — profil, Bugun, rad foizi, 7 kun, qo‘ng‘iroqlar; Bugun 3 ustun', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await signIn(page);
  await page.goto('/supervisor/operators/U-0003');
  await expect(page.getByTestId('week-row')).toHaveCount(7);
  const top = async (id: string) => (await page.getByTestId(id).boundingBox())?.y ?? Number.NaN;
  const order = await Promise.all(['profile-card', 'today-section', 'outcome-section', 'week-section', 'calls-section', 'quality-section'].map(top));
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(await top('today-approve')).toBe(await top('today-attempts'));
  expect(await top('today-first')).toBeGreaterThan(await top('today-attempts'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
});

test('telefon 390: kartalar, kunlar ro‘yxati, ⋯ varaq va pastdagi «Qo‘ng‘iroq yozuvlari»', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/supervisor/operators/U-1062');
  await expect(profile(page)).toHaveAttribute('data-phone', 'true');
  await expect(page.getByRole('heading', { name: 'Tasdiqlaganlari yakuni' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Kunlar bo‘yicha' }).getByTestId('week-day')).toHaveCount(7);
  const foot = page.getByRole('link', { name: 'Qo‘ng‘iroq yozuvlari' }).last();
  await expect(foot).toBeInViewport();
  await page.mouse.wheel(0, 1500);
  await expect(foot).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByTestId('profile-menu').click();
  const sheet = page.getByTestId('profile-actions-sheet');
  await expect(sheet).toContainText('Temur K. — amallar');
  await sheet.getByRole('menuitem', { name: 'Bonusni qaytarishni so‘rash' }).click();
  await expect(page.getByTestId('bonus-request-dialog')).toBeVisible();
});
