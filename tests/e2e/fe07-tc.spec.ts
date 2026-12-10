import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { bindMockPayoutCard, setMockSellerFinanceNow } from '../../src/mocks/handlers/sellerFinance';
import { installMockApi } from './support/mockApi';

/**
 * FE-07 «Sotuvchi: balans va pul yechish» (sotuvchi-balans, sotuvchi-pul-yechish, sotuvchi-yechish-tarixi,
 * sotuvchi-karta): TC1–TC5 va qabul mezonlari — chegaralar UI da, balans = FE-06 daromadi. Namuna sanasi —
 * 14.01.2027, 14:37 (Toshkent): brauzer soati ham, mock soati ham shu lahzada turadi.
 */
const NOW = Date.parse('2027-01-14T09:37:00Z');

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context, page }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  setMockSellerFinanceNow(NOW);
  await page.clock.setFixedTime(NOW);
});

async function scenario(context: BrowserContext, cookies: Record<string, string>) {
  await context.addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: test.info().project.use.baseURL })));
}

async function loginSeller(page: Page, phone = '900000001') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

async function registerSeller(page: Page, phone: string) {
  await page.goto('/register');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Tasdiqlash', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Ofertani o‘qidim va qabul qilaman' }).check();
  await page.getByRole('checkbox', { name: /Shaxsiy ma’lumotlarim/ }).check();
  await page.getByRole('button', { name: 'Ro‘yxatdan o‘tish' }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

async function openBalance(page: Page) {
  await page.goto('/affiliate/balance');
  await expect(page.getByTestId('wallet-available')).toBeVisible();
}

/** «−38 000 so‘m» → −38000; bo'sh joy, belgi va «so‘m» olib tashlanadi. */
const amountOf = (text: string | null) => Number((text ?? '').replace(/−/g, '-').replace(/[^\d-]/g, ''));
const toast = (page: Page) => page.locator('.ant-notification-notice').last();

test.describe('FE-07 test holatlari', () => {
  test('TC1: 40 000 — «Kamida 50 000 so‘m» xatosi, yuborish yopiq; mavjuddan ko‘p ham yopiq (mezon 1)', async ({ context, page }) => {
    await scenario(context, { mockSellerFinance: 'design' });
    await loginSeller(page);
    await openBalance(page);
    const panel = page.getByTestId('withdraw-panel');
    const submit = panel.getByTestId('withdraw-submit');
    await expect(submit).toBeDisabled();
    await expect(panel.getByTestId('withdraw-note')).toHaveText(/Summani kiriting — tugma shundan keyin ochiladi/);

    let posted = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/affiliate/withdrawals')) posted += 1;
    });

    const input = panel.getByTestId('withdraw-amount');
    await input.fill('40000');
    // Summa guruhlab ko'rsatiladi («40 000», bo'sh joy — bo'linmas).
    await expect.poll(async () => amountOf(await input.inputValue())).toBe(40_000);
    await expect(panel.getByRole('alert')).toHaveText('Kamida 50 000 so‘m kiriting');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(submit).toBeDisabled();
    await expect(panel.getByTestId('withdraw-lock')).toHaveText('Summani tuzating — tugma shundan keyin ochiladi.');
    await expect(panel.getByTestId('calc-tax')).toHaveCount(0);
    await input.press('Enter');
    await expect(page.getByTestId('withdraw-confirm')).toHaveCount(0);

    // Yuqori chegara: «Mavjud» dan ko'p — xato va «… kiritish» tugmasi summani to'g'rilaydi.
    const available = amountOf(await page.getByTestId('wallet-available').textContent());
    await input.fill(String(available + 1_000));
    await expect(panel.getByRole('alert')).toContainText('«Mavjud» summasidan oshmasin');
    await expect(submit).toBeDisabled();
    await panel.getByRole('button', { name: /so‘m kiritish$/ }).click();
    expect(amountOf(await input.inputValue())).toBe(available);
    await expect(submit).toBeEnabled();

    // 50 000 — chegara ichida.
    await input.fill('50000');
    await expect(panel.getByRole('alert')).toHaveCount(0);
    await expect(submit).toBeEnabled();
    expect(posted).toBe(0);
  });

  test('TC2: 1 000 000 — soliq 10 000, kartaga 990 000; tasdiqlash oynasi, so‘rov yuboriladi', async ({ context, page }) => {
    await scenario(context, { mockSellerFinance: 'rich' });
    await loginSeller(page);
    await openBalance(page);
    const panel = page.getByTestId('withdraw-panel');
    await panel.getByTestId('withdraw-amount').fill('1000000');
    expect(amountOf(await panel.getByTestId('calc-amount').textContent())).toBe(1_000_000);
    expect(amountOf(await panel.getByTestId('calc-tax').textContent())).toBe(-10_000);
    expect(amountOf(await panel.getByTestId('calc-net').textContent())).toBe(990_000);
    await expect(panel.getByTestId('withdraw-calc')).toContainText('1 000 000 − 1 000 000 × 1% = 990 000');
    await expect(panel.getByTestId('withdraw-note')).toHaveText('Kuniga 1 ta so‘rov — bugun hali yuborilmagan.');

    const posted = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/api/v1/affiliate/withdrawals'));
    await panel.getByTestId('withdraw-submit').click();
    const confirm = page.getByTestId('withdraw-confirm');
    await expect(confirm).toBeVisible();
    expect(amountOf(await confirm.getByTestId('confirm-amount').textContent())).toBe(1_000_000);
    expect(amountOf(await confirm.getByTestId('confirm-tax').textContent())).toBe(-10_000);
    expect(amountOf(await confirm.getByTestId('confirm-net').textContent())).toBe(990_000);
    await expect(confirm).toContainText('Uzcard ···· 2208');
    await confirm.getByRole('button', { name: 'So‘rov yuborish' }).click();
    expect((await posted).postDataJSON()).toEqual({ amount: 1_000_000 });

    await expect(toast(page)).toContainText('So‘rov yuborildi');
    await expect(toast(page)).toContainText('1 000 000 so‘m · kartaga 990 000 so‘m, 24 soat ichida.');
    const today = panel.getByTestId('today-request');
    await expect(today).toContainText('So‘raldi');
    await expect(today).toContainText('kartaga 990 000 so‘m');
    await expect(today).toContainText('soliq 1% −10 000 so‘m');
    // Shu kuni ikkinchi so'rov yo'q (TC3 ning shu zahoti ko'rinishi).
    await expect(panel.getByTestId('withdraw-submit')).toBeDisabled();
    await expect(panel.getByTestId('withdraw-lock')).toHaveText('Bugun so‘rov yuborilgan. Keyingisini 15.01.2027 dan yuborishingiz mumkin — kuniga 1 ta.');
  });

  test('TC3: bugun so‘rov bor — tugma yopiq, sababi va keyingi kun; qayta yuklansa ham', async ({ context, page }) => {
    await scenario(context, { mockSellerFinance: 'statuses' });
    await loginSeller(page);
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await openBalance(page);
      const panel = page.getByTestId('withdraw-panel');
      await expect(panel.getByTestId('withdraw-submit')).toBeDisabled();
      // Dizayn: bugungi so'rov bo'lsa summa maydoni yo'q — «Bugungi so‘rov» bloki chiqadi.
      await expect(panel.getByTestId('withdraw-amount')).toHaveCount(0);
      await expect(panel.getByTestId('withdraw-lock')).toHaveText('Bugun so‘rov yuborilgan. Keyingisini 15.01.2027 dan yuborishingiz mumkin — kuniga 1 ta.');
      const today = panel.getByTestId('today-request');
      await expect(today).toContainText('390 000 so‘m');
      await expect(today).toContainText('yuborildi 13:52');
      await expect(today).toContainText('15.01.2027, 13:52 gacha');
    }
    // Bosh sahifadagi «Balans» kartasi ham shu sababni aytadi.
    await page.goto('/affiliate');
    await expect(page.getByText('Bugun so‘rov yuborilgan — keyingisi ertaga, kuniga 1 ta.')).toBeVisible();
  });

  test('TC4: JShShIR (o‘zini o‘zi band qilganlik) belgisi yo‘q — yuborish yopiq, sabab ko‘rinadi', async ({ page }) => {
    // Sevara: maqomi rad etilgan, kechagi 50 000 lik so'rovi shu sabab rad etilgan.
    await loginSeller(page, '900000010');
    await openBalance(page);
    const panel = page.getByTestId('withdraw-panel');
    await expect(panel.getByTestId('withdraw-submit')).toBeDisabled();
    await expect(panel.getByTestId('withdraw-lock')).toHaveText('JShShIR tasdiqlanmaguncha pul yechib bo‘lmaydi.');
    await expect(panel).toContainText('JShShIR tasdiqlanmagan');
    await expect(panel).toContainText('Maqomi yo‘q sotuvchiga to‘lov qilinmaydi.');
    await expect(panel).toContainText('50 000 so‘mlik so‘rovingiz shu sabab rad etilgan.');
    await expect(panel.getByRole('link', { name: 'JShShIR kiritish' })).toHaveAttribute('href', '/profile/self-employed');
    const status = page.getByTestId('request-status');
    await expect(status).toContainText('Rad etildi');
    await expect(status).toContainText('JShShIR tasdiqlanmagan');
  });

  test('TC4: server rad etsa (BE-23 400) — «So‘rov qabul qilinmadi» va sabab o‘zbekcha', async ({ context, page }) => {
    await scenario(context, { mockSellerFinance: 'design' });
    await loginSeller(page);
    await openBalance(page);
    await page.route('**/api/v1/affiliate/withdrawals', (route) => (route.request().method() === 'POST'
      ? route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ statusCode: 400, errorCode: 'BUSINESS_RULE_VIOLATION', message: 'O‘zini o‘zi band qilganlik maqomi tasdiqlanmagan — to‘lov qilinmaydi (T01:471)' }),
      })
      : route.fallback()));
    const panel = page.getByTestId('withdraw-panel');
    await panel.getByTestId('withdraw-amount').fill('100000');
    await panel.getByTestId('withdraw-submit').click();
    await page.getByTestId('withdraw-confirm').getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(toast(page)).toContainText('So‘rov qabul qilinmadi');
    await expect(toast(page)).toContainText('O‘zini o‘zi band qilganlik maqomi tasdiqlanmagan — maqomi yo‘q sotuvchiga to‘lov qilinmaydi.');
    // Summa saqlanadi, oyna yopiladi.
    await expect(page.getByTestId('withdraw-confirm')).toHaveCount(0);
    expect(amountOf(await panel.getByTestId('withdraw-amount').inputValue())).toBe(100_000);
  });

  test('TC5: Humo karta «To‘lov kartasi»da niqob bilan; qayta yuklansa ham to‘liq raqam yo‘q', async ({ context, page }) => {
    await context.route('https://provayder.invalid/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Provayder</title><p>Karta raqami</p>' }));
    await registerSeller(page, '977771170');
    await page.goto('/profile');
    const block = page.getByTestId('payout-card-block');
    await expect(block.getByRole('heading', { name: 'To‘lov kartasi' })).toBeVisible();
    await expect(block).toContainText('Karta qo‘shilmagan');
    await block.getByRole('button', { name: 'Karta qo‘shish' }).click();

    const dialog = page.getByTestId('payout-card-dialog');
    await expect(dialog).toContainText('Karta raqamini provayder sahifasida kiritasiz');
    const popup = context.waitForEvent('page');
    await dialog.getByRole('button', { name: 'Provayder sahifasiga o‘tish' }).click();
    const provider = await popup;
    await provider.waitForURL(/provayder\.invalid\/karta\//);
    await expect(dialog).toContainText('Provayder javobini kutyapmiz');
    const ref = provider.url().split('/').pop() ?? '';
    // Provayder kartani bog'ladi — bizga faqat niqob keladi.
    expect(bindMockPayoutCard(ref, '9860 1234 5678 6672')).not.toBeNull();
    await provider.close();

    await expect(toast(page)).toContainText('Karta qo‘shildi');
    await expect(toast(page)).toContainText('Humo ···· 6672 — pul yechishga tayyor.');
    await expect(dialog).toHaveCount(0);
    const tile = block.getByTestId('payout-card');
    await expect(tile).toContainText('Humo');
    await expect(tile).toContainText('···· 6672');
    await expect(page.locator('body')).not.toContainText('1234 5678');

    const cardResponse = page.waitForResponse((response) => response.url().endsWith('/api/v1/affiliate/payout-card'));
    await page.reload();
    const body = await (await cardResponse).text();
    expect(body).toContain('9860 **** **** 6672');
    expect(body).not.toMatch(/9860\s?1234|1234\s?5678/);
    await expect(block.getByTestId('payout-card')).toContainText('···· 6672');
    await expect(page.locator('body')).not.toContainText('1234 5678');
    await expect(page.locator('body')).not.toContainText('9860 1234');

    // Balans sahifasida ham faqat oxirgi 4 raqam.
    await openBalance(page);
    await expect(page.getByTestId('withdraw-card')).toContainText('Humo');
    await expect(page.getByTestId('withdraw-card')).toContainText('···· 6672');
    await expect(page.locator('body')).not.toContainText('1234 5678');
  });
});

test.describe('FE-07 qabul mezonlari va holatlar', () => {
  for (const name of ['design', 'negative'] as const) {
    test(`mezon 2: balans = FE-06 daromadi (${name}) — jami, ushlab turilgan, mavjud + yechilgan`, async ({ context, page }) => {
      await scenario(context, { mockSellerFinance: name });
      await loginSeller(page);
      await openBalance(page);
      await expect(page.getByTestId('wallet-equation')).toBeVisible();
      const total = amountOf(await page.getByTestId('wallet-total').textContent());
      const available = amountOf(await page.getByTestId('wallet-available').textContent());
      const hold = amountOf(await page.getByTestId('wallet-hold').textContent());
      const equation = (await page.getByTestId('wallet-equation').textContent()) ?? '';
      const paid = amountOf(equation.split('kartaga yechilgan').pop() ?? '');
      expect(total).toBe(available + hold + paid);
      if (name === 'negative') {
        expect(available).toBeLessThan(0);
        expect(paid).toBe(260_000);
      }

      // FE-06 «Statistika»: 7 kun (08.01–14.01) namunaning hamma yozuvini qamraydi.
      await page.goto('/affiliate/stats');
      const funnel = page.getByTestId('stats-funnel');
      await expect(funnel).toBeVisible();
      expect(amountOf(await funnel.locator('[data-kpi="income"]').locator('span').nth(1).textContent())).toBe(total);
      expect(amountOf(await funnel.locator('[data-income="hold"] b').textContent())).toBe(hold);
      expect(amountOf(await funnel.locator('[data-income="available"] b').textContent())).toBe(available + paid);
    });
  }

  test('manfiy balans: banner, yuborish yopiq va sababi', async ({ context, page }) => {
    await scenario(context, { mockSellerFinance: 'negative' });
    await loginSeller(page);
    await openBalance(page);
    await expect(page.getByText(/^Mavjud manfiy: −[\d\s]+ so‘m$/).first()).toBeVisible();
    const panel = page.getByTestId('withdraw-panel');
    await expect(panel.getByTestId('withdraw-submit')).toBeDisabled();
    await expect(panel.getByTestId('withdraw-lock')).toHaveText('Mavjud manfiy — pul yechib bo‘lmaydi.');
  });

  test('so‘rovlar tarixi: holatlar, 24 soatdan oshgani, rad etilgan sabab va «JShShIR kiritish»', async ({ context, page }) => {
    await scenario(context, { mockSellerFinance: 'statuses' });
    await loginSeller(page);
    await openBalance(page);
    const history = page.getByTestId('history');
    await history.getByRole('tab', { name: /Pul yechish so‘rovlari/ }).click();
    await expect(page).toHaveURL(/tab=withdrawals/);
    const rows = history.getByTestId('withdrawal-row');
    await expect(rows).toHaveCount(7);
    await expect(rows.nth(0)).toHaveAttribute('data-stage', 'REQUESTED');
    await expect(history.locator('[data-stage="SECOND_APPROVAL"]')).toContainText('Ikkinchi tasdiq');
    await expect(history.locator('[data-stage="SECOND_APPROVAL"]')).toContainText('24 soatdan oshdi');
    await expect(history.locator('[data-stage="PAID"]')).toContainText('Humo ···· 5130');

    await history.locator('[data-stage="REJECTED"]').click();
    const detail = page.getByTestId('withdrawal-detail');
    await expect(detail).toContainText('Rad etildi');
    await expect(detail).toContainText('JShShIR tasdiqlanmagan');
    await detail.getByRole('button', { name: 'JShShIR kiritish' }).click();
    await expect(page).toHaveURL(/\/profile\/self-employed$/);
  });

  test('balans harakatlari hali ulanmagan (404) — tab izoh bilan, balans ishlaydi', async ({ context, page }) => {
    await scenario(context, { mockSellerFinance: 'design' });
    await page.route('**/api/v1/affiliate/balance/movements**', (route) => route.fulfill({
      status: 404, contentType: 'application/json', body: JSON.stringify({ statusCode: 404, message: 'Cannot GET /api/v1/affiliate/balance/movements' }),
    }));
    await loginSeller(page);
    await openBalance(page);
    await expect(page.getByTestId('movements-unavailable')).toContainText('Balans harakatlari hali ulanmagan');
    await expect(page.getByTestId('withdraw-panel').getByTestId('withdraw-amount')).toBeEnabled();
  });

  test('pilot: karta ulash o‘chiq — karta talab qilinmaydi, pul moliya orqali', async ({ context, page }) => {
    await scenario(context, { mockSellerFinance: 'design', mockPayoutCard: 'pilot' });
    await loginSeller(page);
    await openBalance(page);
    const panel = page.getByTestId('withdraw-panel');
    // Karta bo'lsa ham pilotda pul moliya orqali — panelda karta emas, izoh.
    await expect(panel).toContainText('To‘lovni moliya bo‘limi qo‘lda o‘tkazadi; muddat o‘zgarmaydi — 24 soat ichida.');
    await expect(panel.getByTestId('withdraw-card')).toHaveCount(0);
    await panel.getByTestId('withdraw-amount').fill('100000');
    await panel.getByTestId('withdraw-submit').click();
    const confirm = page.getByTestId('withdraw-confirm');
    await expect(confirm).toContainText('moliya bo‘limi qo‘lda o‘tkazadi');
    await confirm.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(toast(page)).toContainText('So‘rov yuborildi');
  });

  test('telefon: «Pul yechish» varaqda — summa, soliq va yuborish', async ({ context, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await scenario(context, { mockSellerFinance: 'design' });
    await loginSeller(page);
    await openBalance(page);
    await expect(page.locator('[data-layout="phone"]').first()).toBeAttached();
    await page.getByTestId('withdraw-open').click();
    const sheet = page.getByTestId('withdraw-sheet');
    await sheet.getByTestId('withdraw-amount').fill('40000');
    await expect(sheet.getByRole('alert')).toHaveText('Kamida 50 000 so‘m kiriting');
    await expect(sheet.getByRole('button', { name: 'So‘rov yuborish' })).toBeDisabled();
    await sheet.getByTestId('withdraw-amount').fill('100000');
    expect(amountOf(await sheet.getByTestId('calc-tax').textContent())).toBe(-1_000);
    expect(amountOf(await sheet.getByTestId('calc-net').textContent())).toBe(99_000);
    await sheet.getByRole('button', { name: 'So‘rov yuborish' }).click();
    await expect(page.getByTestId('withdraw-confirm')).toBeVisible();
  });
});
