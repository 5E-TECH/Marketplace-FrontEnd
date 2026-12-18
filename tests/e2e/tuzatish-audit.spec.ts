import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import { getResponse } from 'msw';
import { handlers } from '../../src/mocks/handlers';
import { installAuthenticatedSession, openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav } from './support/shell';

/**
 * Audit tuzatishlari (N1–N9): server eski yoki kutilmagan javob bersa ham sahifa global «Nimadir noto‘g‘ri ketdi»ga
 * tushmaydi, cheksiz skeletda qolmaydi, xato paytida «0» ko‘rsatmaydi. Prod simulyatsiyasi — `page.route` bilan eski
 * javob shakllari (prod backend: `PAID`, `PENDING_PAYMENT`, `leadId`siz qator, `lead`siz karta).
 * Sana qotirilgan: 14.01.2027, 14:37 (Toshkent).
 */
const NOW = Date.parse('2027-01-14T09:37:00.000Z');
const ADMIN = '900000007';
const SUPERADMIN = '900000008';
const SUPERVISOR = '900000004';
const GLOBAL_ERROR = 'Nimadir noto‘g‘ri ketdi';
const ORDER_ID = 'O-1183';

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ page, context }) => {
  await installMockApi(context);
  await setNow(page, context);
});

async function setNow(page: Page, context: BrowserContext) {
  await context.addCookies([{ name: 'mockNow', value: new Date(NOW).toISOString(), url: test.info().project.use.baseURL }]);
  await page.clock.setFixedTime(NOW);
}

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Mock (src/mocks) javobi — test uni o'zgartirib qaytaradi (masalan, eski holat kodi). */
async function mockJson(route: Route): Promise<{ data: Record<string, unknown> }> {
  const request = route.request();
  const response = await getResponse(handlers, new Request(request.url(), { method: request.method(), headers: await request.allHeaders() }));
  if (!response) throw new Error(`Mock topilmadi: ${request.url()}`);
  return (await response.json()) as { data: Record<string, unknown> };
}

const serverError = { status: 500, json: { statusCode: 500, message: 'Internal server error', errorCode: 'INTERNAL', requestId: 'req-audit' } };
const notFound = { status: 404, json: { statusCode: 404, message: 'Cannot GET', errorCode: 'NOT_FOUND' } };
const ORDERS_LIST = /\/api\/v1\/admin\/orders(\?.*)?$/;
const ORDER_CARD = new RegExp(`/api/v1/admin/orders/${ORDER_ID}$`);

/** Qobiq tirik: menyu (telefonda — yuqori panel) turadi, global xato ekrani yo'q. */
async function expectShellAlive(page: Page, phone = false) {
  await expect(phone ? page.getByRole('banner') : mainNav(page)).toBeVisible();
  await expect(page.getByText(GLOBAL_ERROR)).toHaveCount(0);
}

test.describe('N1: eski va noma’lum buyurtma holatlari', () => {
  test('eski ro‘yxat shakli (leadIdsiz, PAID) — sahifa joyida xato, menyu turadi', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.route(ORDERS_LIST, (route) => route.fulfill({
      json: {
        data: {
          items: [
            { id: 'O-1', status: 'PAID', createdAt: '2027-01-13T08:00:00.000Z', buyerName: 'Eski mijoz', totalAmount: 120000 },
            { id: 'O-2', status: 'PENDING_PAYMENT', createdAt: '2027-01-13T09:00:00.000Z', buyerName: 'Eski mijoz 2', totalAmount: 90000 },
          ],
          total: 2, page: 1, limit: 10, totalPages: 1,
        },
      },
    }));
    await page.goto('/admin/orders');
    await expect(page.getByRole('alert').filter({ hasText: 'yuklab bo‘lmadi' }).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Qayta urinish' }).first()).toBeVisible();
    await expectShellAlive(page);
  });

  test('yangi shakl, lekin jadvalda yo‘q holat — «Noma’lum holat» belgisi', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.route(ORDERS_LIST, async (route) => {
      const body = await mockJson(route);
      const items = body.data.items as Record<string, unknown>[];
      items.forEach((item, index) => { if (index < 2) item.status = index ? 'FULFILLED' : 'PAID'; });
      await route.fulfill({ json: body });
    });
    await page.goto('/admin/orders');
    await expect(page.getByTestId('order-row').first()).toBeVisible();
    await expect(page.getByText('Noma’lum holat').first()).toBeVisible();
    await expectShellAlive(page);
  });

  test('eski karta shakli (leadsiz) — karta joyida xato, menyu turadi', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.route(ORDER_CARD, (route) => route.fulfill({
      json: { data: { id: ORDER_ID, status: 'PAID', buyerName: 'Eski mijoz', sellerOrders: [], totalAmount: 120000, createdAt: '2027-01-13T08:00:00.000Z' } },
    }));
    await page.goto(`/admin/orders/${ORDER_ID}`);
    await expect(page.getByRole('alert').filter({ hasText: 'yuklab bo‘lmadi' }).first()).toBeVisible({ timeout: 15_000 });
    await expectShellAlive(page);
  });

  test('karta: jadvalda yo‘q holat — karta ochiladi, belgi «Noma’lum holat»', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.route(ORDER_CARD, async (route) => {
      const body = await mockJson(route);
      body.data.status = 'FULFILLED';
      await route.fulfill({ json: body });
    });
    await page.goto(`/admin/orders/${ORDER_ID}`);
    await expect(page.getByTestId('order-card')).toBeVisible();
    await expect(page.getByTestId('order-card').getByText('Noma’lum holat').first()).toBeVisible();
    await expectShellAlive(page);
  });

  test('chizishda kutilmagan xato — mazmun joyida xato holati, «Qayta urinish» tiklaydi', async ({ page }) => {
    await signIn(page, ADMIN);
    // Format tekshiruvidan o'tadigan, lekin chizishda yiqiladigan javob (posilkada `items` yo'q).
    await page.route(ORDER_CARD, async (route) => {
      const body = await mockJson(route);
      body.data.sellerOrders = [{}];
      await route.fulfill({ json: body });
    });
    await page.goto(`/admin/orders/${ORDER_ID}`);
    await expect(page.getByRole('alert')).toContainText('Sahifaning bu qismini ko‘rsatib bo‘lmadi');
    await expectShellAlive(page);

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.getByRole('button', { name: 'Qayta urinish' }).click();
    await expect(page.getByTestId('order-card')).toBeVisible();
  });
});

test.describe('N2: moderatsiya kartasi telefonda', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('navbat so‘rovi xato — mahsulot to‘g‘ridan-to‘g‘ri ochiladi, cheksiz skelet yo‘q', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.route(/\/api\/v1\/admin\/products\?/, (route) => route.fulfill(serverError));
    await page.goto('/admin/moderation/509');
    await expect(page.getByText('Soch quritgich').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('moderation-loading')).toHaveCount(0);
    await expectShellAlive(page, true);
  });

  test('navbat ham, mahsulot ham xato — qayta urinish tugmasi bilan xato', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.route(/\/api\/v1\/admin\/products(\?|\/509$)/, (route) => route.fulfill(serverError));
    await page.goto('/admin/moderation/509');
    await expect(page.getByRole('button', { name: 'Qayta urinish' }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('moderation-loading')).toHaveCount(0);
  });
});

test('N3: yetkazish sozlamalari — audit yuklanmasa xato holati, «Yuklanmoqda…» da qolmaydi', async ({ page }) => {
  await signIn(page, SUPERADMIN);
  await page.route(/\/api\/v1\/admin\/audit\?/, (route) => route.fulfill(serverError));
  await page.goto('/admin/settings/delivery');
  const audit = page.getByTestId('delivery-audit');
  await expect(audit).toContainText('Auditni yuklab bo‘lmadi', { timeout: 20_000 });
  await expect(audit).not.toContainText('Yuklanmoqda');
  await expect(audit.getByRole('button', { name: 'Qayta urinish' })).toBeVisible();

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await audit.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(audit).not.toContainText('Auditni yuklab bo‘lmadi');
});

test('N4: moderatsiya sanog‘i yuklanmasa «0» emas, «—»', async ({ page }) => {
  await page.route('**/api/v1/admin/moderation/summary', (route) => route.fulfill(notFound));
  await signIn(page, ADMIN);
  const tabs = page.getByRole('tablist', { name: 'Moderatsiya navbatlari' });
  // Mahsulot soni navbatning o'zidan (2), narx soni — faqat yig'indidan: noma'lum.
  await expect(tabs.getByRole('tab', { name: /^Mahsulot/ })).toContainText('2');
  await expect(tabs.getByRole('tab', { name: /^Narx/ })).toContainText('—');
  await expect(tabs.getByRole('tab', { name: /^Narx/ })).not.toContainText('0');
});

test('N5: faol sessiyalar — faqat faollari, joriy aniqlanmasa hech biri belgilanmaydi', async ({ page }) => {
  await installAuthenticatedSession(page);
  await page.route('**/api/v1/auth/sessions', (route) => route.fulfill({
    json: {
      data: [
        { id: 's-active', createdAt: '2027-01-14T07:01:00.000Z', expiresAt: '2027-01-21T07:01:00.000Z', current: false, active: true },
        { id: 's-revoked', createdAt: '2027-01-13T07:01:00.000Z', expiresAt: '2027-01-20T07:01:00.000Z', current: false, active: false },
        { id: 's-expired', createdAt: '2027-01-01T07:01:00.000Z', expiresAt: '2027-01-08T07:01:00.000Z', current: false, active: true },
      ],
    },
  }));
  await page.goto('/settings');
  const sessions = page.getByTestId('settings-session');
  await expect(sessions).toHaveCount(1);
  await expect(sessions.first()).toContainText('14.01.2027');
  await expect(sessions.first()).toContainText('dagi kirish');
  await expect(page.getByTestId('settings-sessions-note')).toContainText('qaysi sessiya shu qurilmaniki ekanini ko‘rsatmaydi');
  await expect(page.getByText('Joriy qurilma')).toHaveCount(0);
  await expect(sessions.first().getByRole('button')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('acs.');
});

test('N9: uzoq kutish — «14 kun 20 soat», «21398 daq» emas', async ({ page }) => {
  await signIn(page, SUPERVISOR);
  await page.route('**/api/v1/supervisor/queue', async (route) => {
    const body = await mockJson(route);
    const items = body.data.items as Record<string, unknown>[];
    const oldest = items.find((item) => item.status === 'NEW');
    if (oldest) oldest.createdAt = new Date(NOW - 21_398 * 60_000).toISOString();
    await route.fulfill({ json: body });
  });
  await page.goto('/supervisor');
  await expect(page.locator('main')).toContainText('14 kun 20 soat', { timeout: 15_000 });
  await expect(page.locator('main')).not.toContainText('21398');
  await expectShellAlive(page);
});
