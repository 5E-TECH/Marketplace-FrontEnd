import { expect, test, type Page } from '@playwright/test';
import { installAuthenticatedSession, seedAccessToken } from './support/auth';

// C4.2 bildirishnomalari: return_submitted (sotuvchiga), return_refunded (ikkalasiga) va boshqalar.
const notification = (overrides: Record<string, unknown> = {}) => ({
  id: '11', type: 'return_submitted', title: 'Yangi qaytarish so‘rovi', body: '#62 buyurtma bo‘yicha xaridor tovarni qaytarmoqchi',
  isRead: false, data: { returnId: '1', orderId: '62', status: 'SUBMITTED' }, createdAt: '2026-09-28T10:00:00.000Z', ...overrides,
});

interface NotificationsApi { reads: string[]; readAll: number }

async function mockNotificationsApi(page: Page, items: ReturnType<typeof notification>[]): Promise<NotificationsApi> {
  const api: NotificationsApi = { reads: [], readAll: 0 };
  const store = items.map((item) => ({ ...item }));
  await page.route('**/api/v1/notifications**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'PATCH' && path.endsWith('/read-all')) { api.readAll += 1; store.forEach((item) => { item.isRead = true; }); return route.fulfill({ json: { statusCode: 200, message: 'OK', data: null } }); }
    const read = path.match(/\/notifications\/([^/]+)\/read$/);
    if (request.method() === 'PATCH' && read) { api.reads.push(read[1]); store.forEach((item) => { if (item.id === read[1]) item.isRead = true; }); return route.fulfill({ json: { statusCode: 200, message: 'OK', data: null } }); }
    return route.fulfill({ json: { statusCode: 200, message: 'OK', data: { items: store, total: store.length, unreadCount: store.filter((item) => !item.isRead).length, page: 1, limit: 20 } } });
  });
  return api;
}

const panel = (page: Page) => page.getByTestId('notification-panel');
const bell = (page: Page) => page.getByTestId('notification-bell');

test('sotuvchi: boshqa kartaning xabari — backend sarlavhasi va matni; sahifasi yo‘q — bosilganda faqat o‘qiladi', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 404, json: { message: 'mock yo‘q' } }));
  await installAuthenticatedSession(page);
  const api = await mockNotificationsApi(page, [notification(), notification({ id: '12', type: 'shop_approved', title: 'Do‘kon tasdiqlandi', body: 'Do‘koningiz faol', isRead: true, data: {} })]);
  await page.goto('/');

  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 1');
  await bell(page).click();
  await expect(panel(page)).toContainText('Yangi qaytarish so‘rovi');
  await expect(panel(page)).toContainText('#62 buyurtma bo‘yicha xaridor tovarni qaytarmoqchi');
  await expect(panel(page)).toContainText('Do‘kon tasdiqlandi');
  await panel(page).getByRole('button', { name: /Yangi qaytarish so‘rovi/ }).click();

  // Eski do'kon qaytarishlar sahifasi uzilgan (FE-01): sahifa o'zgarmaydi, panel ochiq qoladi.
  await expect.poll(() => api.reads).toEqual(['11']);
  await expect(page).toHaveURL(/\/affiliate$/);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 0');
  await expect(panel(page)).toBeVisible();
});

test('«Hammasi o‘qildi» tasdiq oynasidan keyin hisoblagich nolga tushadi; sahifasi yo‘q tur faqat o‘qiladi', async ({ page }) => {
  await installAuthenticatedSession(page);
  const api = await mockNotificationsApi(page, [notification({ id: '21', type: 'shop_approved', title: 'Do‘kon tasdiqlandi', data: {} }), notification({ id: '22' })]);
  await page.goto('/');
  await bell(page).click();
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Bildirishnomalar · 2 ta yangi');
  // Sahifasi yo'q bildirishnoma: o'qiladi, lekin sahifa o'zgarmaydi.
  await panel(page).getByRole('button', { name: /Do‘kon tasdiqlandi/ }).click();
  await expect.poll(() => api.reads).toEqual(['21']);
  await expect(page).toHaveURL(/\/affiliate$/);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 1');
  await panel(page).getByRole('button', { name: 'Hammasi o‘qildi' }).click();
  const confirm = page.getByTestId('notification-mark-all');
  await expect(confirm).toContainText('1 ta o‘qilmagan xabar o‘qilgan bo‘ladi.');
  await expect(confirm).toContainText('Yangi qaytarish so‘rovi');
  await confirm.getByRole('button', { name: 'O‘qilgan qilish' }).click();
  await expect.poll(() => api.readAll).toBe(1);
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 0');
  await expect(bell(page).getByTestId('notification-count')).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: 'Hammasi o‘qildi' })).toHaveCount(0);
});

test('admin qaytarish bildirishnomasi: qaytarishlar sahifasi uzilgan (FE-01) — faqat o‘qiladi', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 404, json: { message: 'mock yo‘q' } }));
  await seedAccessToken(page);
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({ json: { data: { id: 'super', role: 'SUPERADMIN', name: 'Bosh admin', phone: '+998900000002', isActive: true, isDeleted: false } } }));
  const api = await mockNotificationsApi(page, [notification({ id: '31', type: 'return_refunded', title: 'Pul qaytarildi', data: { returnId: '7', orderId: '62', status: 'REFUNDED' } })]);
  await page.goto('/admin/moderation');
  await bell(page).click();
  await panel(page).getByRole('button', { name: /Pul qaytarildi/ }).click();
  await expect.poll(() => api.reads).toEqual(['31']);
  await expect(page).toHaveURL(/\/admin\/moderation$/);
});

test('yuklanayotganda skelet, yuklanmasa xato va qayta urinish, bo‘lsa bo‘sh holat', async ({ page }) => {
  await installAuthenticatedSession(page);
  let fail = true;
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/v1/notifications**', async (route) => {
    await held;
    return fail
      ? route.fulfill({ status: 500, json: { message: 'xato', requestId: 'req-7f3a' } })
      : route.fulfill({ json: { data: { items: [], total: 0, unreadCount: 0, page: 1, limit: 20 } } });
  });
  await page.goto('/');
  await bell(page).click();
  // Javob kelmaguncha — skelet (400 ms dan keyin), o'qish uchun «Yuklanmoqda…».
  await expect(panel(page).getByTestId('notification-skeleton')).toBeVisible();
  release();
  await expect(panel(page).getByRole('alert')).toContainText('Xabarlarni yuklab bo‘lmadi', { timeout: 20_000 });
  await expect(panel(page).getByRole('alert')).toContainText('Xato raqami: req-7f3a');
  fail = false;
  await panel(page).getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(panel(page)).toContainText('Hozircha xabar yo‘q');
  await expect(bell(page)).toHaveAccessibleName('Bildirishnomalar: 0');
});
