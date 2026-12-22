import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import {
  addMockOperatorLiveCall,
  clearMockOperatorCalls,
  MOCK_OPERATOR_EXPIRED_DAYS,
  mockBonusCancellations,
  mockOperatorCallId,
  setMockOperatorBonus,
  setMockOperatorCallRecording,
  setMockOperatorCallsMoment,
} from '../../src/mocks/handlers/operatorCalls';
import { setMockRemoteAllowed } from '../../src/mocks/remoteWork';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * «Qo‘ng‘iroqlar» guruhi sahifalari: operator «Mening qo‘ng‘iroqlarim» (operator-qongiroqlarim), «Statistikam»
 * (operator-statistikam) va admin «Qo‘ng‘iroq yozuvlari» (admin-yozuvlar). Operator — Dilnoza R. (900000003),
 * admin — Nodira K. (900000007). Sahifa soati va mock qo'ng'iroqlar lahzasi — bugun 14:37 (Toshkent).
 */
const TODAY = tashkentDate();
const NOW = Date.parse(`${TODAY}T14:37:00+05:00`);
const dotted = (date: string) => date.split('-').reverse().join('.');

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  setMockOperatorCallsMoment(NOW);
});

async function signIn(page: Page, phone: string) {
  await page.clock.setFixedTime(NOW);
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const OPERATOR = '900000003';
const ADMIN = '900000007';
const callActions = () => db.userAudit.filter((entry) => entry.action.startsWith('call.recording.')).map((entry) => entry.action);

test.describe('operator — Mening qo‘ng‘iroqlarim', () => {
  test('bugungi qo‘ng‘iroqlar: sarlavha, tablar, qatorlar va o‘z yozuvini tinglash (audit)', async ({ page }) => {
    await signIn(page, OPERATOR);
    await page.goto('/operator/calls');
    await expect(page.getByTestId('operator-calls-title')).toHaveText('Bugun 38 ta qo‘ng‘iroq yozildi');
    await expect(page.getByTestId('operator-calls-tab-all')).toContainText('38');
    await expect(page.getByTestId('operator-calls-tab-talked')).toContainText('25');
    await expect(page.getByTestId('operator-calls-tab-missed')).toContainText('13');

    const rows = page.getByTestId('operator-call-row');
    await expect(rows).toHaveCount(10);
    await expect(rows.first()).toContainText('14:33');
    await expect(rows.first()).toContainText('L-1230');
    await expect(rows.first()).toContainText('Dildora');

    const murod = rows.filter({ hasText: 'Murod' });
    await murod.getByTestId('operator-call-play').click();
    const player = page.getByTestId('call-inline-player');
    await expect(player).toBeVisible();
    await expect(player).toHaveAttribute('data-state', /ready|idle/, { timeout: 15_000 });
    await expect.poll(() => callActions()[0]).toBe('call.recording.listen');
    expect(db.userAudit[0]).toMatchObject({ actorId: 'U-0003', entityType: 'Call', entityId: mockOperatorCallId('L-1262') });

    await page.getByTestId('operator-calls-tab-missed').click();
    await expect(rows.first()).toContainText('L-1230');
    await expect(page).toHaveURL(/tab=missed/);
  });

  test('davom etayotgan suhbat ro‘yxatda yo‘q, qidiruv bo‘sh, yozuv tayyorlanmoqda va topilmadi', async ({ page }) => {
    addMockOperatorLiveCall();
    setMockOperatorCallRecording(mockOperatorCallId('L-1230', 2), 'PENDING');
    setMockOperatorCallRecording(mockOperatorCallId('L-1262'), 'MISSING');
    await signIn(page, OPERATOR);
    await page.goto('/operator/calls');
    const rows = page.getByTestId('operator-call-row');
    await expect(page.getByTestId('operator-calls-title')).toHaveText('Bugun 38 ta qo‘ng‘iroq yozildi');
    await expect(page.getByTestId('operator-calls-rows')).not.toContainText('Aziza');
    await expect(rows.first()).toHaveAttribute('data-state', 'PENDING');
    await expect(rows.first()).toContainText('Tayyorlanmoqda…');
    await expect(rows.filter({ hasText: 'Murod' })).toContainText('Yozuv topilmadi');

    await page.getByTestId('operator-calls-search').fill('Aziza');
    await expect(page.getByTestId('operator-calls-message')).toContainText('«Aziza» bo‘yicha tugagan qo‘ng‘iroq yo‘q');
    await expect(rows).toHaveCount(0);
    await page.getByTestId('operator-calls-reset').click();
    await expect(rows.first()).toContainText('L-1230');
  });

  test('90 kun o‘tgan davr: yozuvlar o‘chirilgan, qatorlar qoladi', async ({ page }) => {
    await signIn(page, OPERATOR);
    const day = addDays(TODAY, -MOCK_OPERATOR_EXPIRED_DAYS);
    await page.goto(`/operator/calls?davr=custom&dan=${day}&gacha=${day}`);
    await expect(page.getByTestId('operator-calls-page')).toContainText('90 kun o‘tdi: yozuvlar o‘chirildi');
    await expect(page.getByTestId('operator-call-row').first()).toHaveAttribute('data-state', 'EXPIRED');
    await expect(page.getByTestId('operator-call-row').first()).toContainText('O‘chirilgan · 90 kun');
  });

  test('yangi operator — bo‘sh; server xatosi — sahifa ichida', async ({ page }) => {
    clearMockOperatorCalls();
    await signIn(page, OPERATOR);
    await page.goto('/operator/calls');
    const empty = page.getByTestId('operator-calls-empty');
    await expect(empty).toContainText('Bugun hali qo‘ng‘iroq yo‘q');
    await expect(empty.getByRole('link', { name: 'Ish joyiga o‘tish' })).toHaveAttribute('href', '/operator');

    await page.route('**/api/v1/operator/calls?*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Ichki xato' }) }));
    await page.reload();
    await expect(page.getByTestId('operator-calls-page')).toContainText('Ma’lumotni yuklab bo‘lmadi');
    await expect(page.getByTestId('operator-calls-page')).not.toContainText('undefined');
  });

  test('telefon: ish joyi faqat kompyuterda, bugungi qo‘ng‘iroqlar soni', async ({ page }) => {
  // Telefondan holat, bronlar va statistika — faqat masofadan ishlash ruxsati bilan (BE-78): ruxsatsiz operatorga server 403 beradi.
  setMockRemoteAllowed('U-0003', true);
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, OPERATOR);
    await page.goto('/operator/calls');
    const stub = page.getByTestId('operator-calls-phone');
    await expect(stub).toContainText('Ish joyi faqat kompyuterda');
    await expect(stub).toContainText('38');
  });
});

test.describe('operator — Statistikam', () => {
  test('bugun va oxirgi 7 kun: ko‘rsatkichlar, natijalar taqsimoti, kunlar', async ({ page }) => {
    await signIn(page, OPERATOR);
    await page.goto('/operator/stats');
    const today = page.getByTestId('operator-stats-today');
    await expect(today.getByTestId('kpi-attempts')).toContainText('38');
    await expect(today.getByTestId('kpi-confirmed')).toContainText('9');
    await expect(today.getByTestId('kpi-approve')).toContainText('41');
    await expect(today.getByTestId('kpi-first')).toContainText('4');
    await expect(page.getByTestId('operator-stats-outcomes')).toContainText('38 urinishdan 9 tasi buyurtma bo‘ldi');

    const period = page.getByTestId('operator-stats-period');
    await expect(period).toContainText('7 kunda 94 ta buyurtma tasdiqladingiz');
    const days = page.getByTestId('operator-stats-days').locator('tbody tr');
    await expect(days).toHaveCount(7);
    await expect(days.first()).toContainText(dotted(TODAY).slice(0, 5));
    await expect(period).not.toContainText('NaN');
  });

  test('bonus qaytarib olindi — «Batafsil» oynasi (BE-51 `bonusCancellations`)', async ({ page }) => {
    setMockOperatorBonus({ salesEarned: 45_000, salesCount: 3, cancellations: mockBonusCancellations(NOW) });
    await signIn(page, OPERATOR);
    await page.goto('/operator/stats');
    const bonus = page.getByTestId('operator-stats-today').getByTestId('kpi-bonus');
    await expect(bonus).toContainText('Qaytarib olindi: 2 ta buyurtma');
    await bonus.getByTestId('bonus-details').click();
    const dialog = page.getByTestId('bonus-dialog');
    await expect(dialog).toContainText('Bugun · 2 ta buyurtma bo‘yicha');
    await expect(dialog).toContainText('L-1219');
    await expect(dialog).toContainText('Soxta tasdiq');
  });

  test('yangi operator — bo‘sh; statistika xatosi; telefon', async ({ page }) => {
    clearMockOperatorCalls();
    await signIn(page, OPERATOR);
    await page.goto('/operator/stats');
    await expect(page.getByTestId('operator-stats-empty')).toContainText('Statistika hali yo‘q');

    await page.route('**/api/v1/operator/stats?*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Ichki xato' }) }));
    await page.reload();
    await expect(page.getByTestId('operator-stats-today')).toContainText('Statistikani yuklab bo‘lmadi');

    await page.unroute('**/api/v1/operator/stats?*');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByTestId('operator-stats-phone')).toBeVisible();
  });
});

test.describe('admin — Qo‘ng‘iroq yozuvlari', () => {
  const playerTitle = (page: Page) => page.getByTestId('call-player').getByRole('heading', { level: 2 });

  test('tinglash, yozuv tarixi, saqlash va yuklab olish (sabab — auditda)', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011');
    await expect(playerTitle(page)).toHaveText(/L-1276/);
    await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
    await expect(page.getByTestId('call-player')).toContainText('Shifrlangan · O‘zbekistondagi serverda');
    await expect(page.getByTestId('call-lead')).toContainText('lid kartasida · faqat admin');
    await expect(page.getByTestId('call-storage')).toContainText('90 kun, keyin avtomatik o‘chiriladi');
    const history = page.getByTestId('call-record-history');
    await expect(history).toContainText('Yozuv saqlandi — ikki kanal');
    await expect(history).toContainText('Nodira K. · Admin (siz)');

    await page.getByTestId('call-download').click();
    const dialog = page.getByTestId('download-dialog');
    await expect(dialog).toContainText('L-1276 · Rustam · 1-urinish');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    await expect(dialog).toContainText('Sababni yozing — u audit jurnaliga yoziladi');
    await dialog.getByTestId('download-reason').fill('Elchi bilan nizo: mijoz summani boshqacha eshitgan');
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    await download;
    await expect(page.getByText('Yozuv yuklab olindi')).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(db.userAudit[0]).toMatchObject({ action: 'call.recording.download', actorId: 'U-0007', entityId: '9011', meta: { reason: 'Elchi bilan nizo: mijoz summani boshqacha eshitgan' } });
    await expect(history).toContainText('Yuklab oldi');
  });

  test('yuklab olishga ruxsat yo‘q (403) — oynada xato, sahifa joyida', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.route('**/api/v1/calls/*/recording-link', async (route) => {
      const body = route.request().postDataJSON() as { mode?: string } | null;
      if (body?.mode !== 'DOWNLOAD') return route.fallback();
      return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ statusCode: 403, message: 'Yozuvni yuklab olish faqat admin uchun' }) });
    });
    await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011&download=1');
    const dialog = page.getByTestId('download-dialog');
    await dialog.getByTestId('download-reason').fill('Tekshiruv');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    await expect(dialog.getByTestId('admin-dialog-error')).toContainText('Yuklab olishga ruxsat yo‘q');
    await expect(playerTitle(page)).toHaveText(/L-1276/);
  });

  test('nizoni yopish (DELETE) va qayta belgilash (PUT); server xatosi — oynada', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.goto('/admin/recordings?period=month&tab=disputed');
    await page.getByTestId('call-row').filter({ hasText: 'L-1092' }).click();
    await expect(playerTitle(page)).toHaveText(/L-1092/);
    const callId = new URL(page.url()).searchParams.get('call');
    await expect(page.getByTestId('call-dispute-facts')).toContainText('Nodira K.');

    await page.route('**/api/v1/calls/*/dispute', (route) => (route.request().method() === 'DELETE'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Ichki xato', errorCode: 'INTERNAL_ERROR', requestId: 'e2e-500' }) })
      : route.fallback()));
    await page.getByTestId('call-dispute-close').click();
    const close = page.getByTestId('close-dispute-dialog');
    await expect(close).toContainText('Nodira K.');
    await expect(close).toContainText('1 yillik muddat bekor bo‘ladi');
    await expect(close.getByRole('textbox')).toHaveCount(0);
    await close.getByRole('button', { name: 'Nizoni yopish' }).click();
    await expect(close.getByTestId('admin-dialog-error')).toContainText('Nizo yopilmadi');

    await page.unroute('**/api/v1/calls/*/dispute');
    await close.getByRole('button', { name: 'Nizoni yopish' }).click();
    await expect(page.getByText('Nizo yopildi')).toBeVisible();
    await expect(close).toBeHidden();
    expect(db.userAudit[0]).toMatchObject({ action: 'call.recording.dispute.clear', entityId: callId, meta: { ip: '127.0.0.1' } });
    // Yozuv nizoli tabdan chiqdi — pleyerda yangilangan holat («Nizoli deb belgilash» qaytdi).
    await page.getByTestId('call-dispute').click();
    const mark = page.getByTestId('dispute-dialog');
    await expect(mark).not.toContainText('Yopadi');
    await mark.getByTestId('dispute-kind').selectOption('CUSTOMER_COMPLAINT');
    await mark.getByTestId('dispute-reason').fill('Mijoz yana e’tiroz bildirdi');
    await mark.getByRole('button', { name: 'Nizoli deb belgilash' }).click();
    await expect(page.getByText('Nizoli deb belgilandi')).toBeVisible();
    await expect(page.getByTestId('call-dispute-close')).toBeVisible();
    expect(db.userAudit[0]).toMatchObject({ action: 'call.recording.dispute.set', entityId: callId, meta: { note: 'Mijoz e’tirozi — Mijoz yana e’tiroz bildirdi' } });
  });

  test('yozuvsiz qo‘ng‘iroq — integratsiya jurnali havolasi, amallar yo‘q', async ({ page }) => {
    await signIn(page, ADMIN);
    await page.goto('/admin/recordings?period=week&operator=U-1059');
    await page.getByTestId('calls-missing-banner').getByRole('button').click();
    const player = page.getByTestId('call-player');
    await expect(player).toHaveAttribute('data-state', 'MISSING');
    await expect(player.getByRole('link', { name: 'Integratsiya jurnalini ochish' })).toHaveAttribute('href', '/admin/integrations');
    await expect(page.getByTestId('call-download')).toHaveCount(0);
  });

  test('telefon: ro‘yxat, «Saqlash va ruxsat», ⋯ varag‘ida yuklab olish', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, ADMIN);
    await page.goto('/admin/recordings?period=week&operator=U-1059');
    await expect(page.getByTestId('call-storage')).toContainText('Telefoniya sozlamalari');
    await page.goto('/admin/recordings?period=week&operator=U-1059&call=9011&player=1');
    await page.getByTestId('call-menu').click();
    const sheet = page.getByTestId('call-actions-sheet');
    await expect(sheet).toContainText('sababi bilan audit jurnaliga yoziladi');
    await sheet.getByTestId('call-actions-download').click();
    await expect(page.getByTestId('download-dialog')).toBeVisible();
  });
});
