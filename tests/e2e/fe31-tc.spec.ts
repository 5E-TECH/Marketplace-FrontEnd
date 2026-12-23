import { expect, test, type Browser, type Page, type Response } from '@playwright/test';
import { db } from '../../src/mocks/db';
import {
  addMockOperatorConfirmations,
  clearMockOperatorCalls,
  keepMockOperatorCalls,
  mockBonusCancellations,
  mockOperatorCallId,
  setMockOperatorBonus,
  setMockOperatorCallsMoment,
} from '../../src/mocks/handlers/operatorCalls';
import { setMockRemoteAllowed } from '../../src/mocks/remoteWork';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { formatAudioTime } from '../../src/shared/ui/AudioPlayer/audioTime';
import { formatMoney } from '../../src/shared/ui/MoneyText/formatMoney';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-31: operator «Statistikam» (operator-statistikam) va «Mening qo‘ng‘iroqlarim» (operator-qongiroqlarim) — karta
 * TC1–TC8 va qabul mezonlari. Operator — Dilnoza R. (U-0003, 900000003), nazoratchi — Rustam Q. (900000004).
 * Sahifa soati va mock qo'ng'iroqlar lahzasi — bugun 14:37 (Toshkent). Raqamlar javobdan olinadi va ekrandagi bilan
 * solishtiriladi (BE-28 `GET /operator/stats` shakli; nazoratchi — BE-55 `GET /supervisor/metrics?groupBy=OPERATOR`).
 */
const TODAY = tashkentDate();
const WEEK_FROM = addDays(TODAY, -6);
const NOW = Date.parse(`${TODAY}T14:37:00+05:00`);
const OPERATOR = '900000003';
const SUPERVISOR = '900000004';

interface StatsJson {
  attempts: number;
  confirmed: number;
  approveRate: number | null;
  saleRate: number | null;
  firstCallMedianMinutes: number | null;
  upsellRate: number | null;
  upsellBonus: number;
  upsellBonusCount: number;
  validLeads?: number;
  delivered?: number;
  refused?: number;
}

/** BE-55 `SupervisorMetricsRowDto` (operator kesimi): `worked` — tasdiq foizi maxraji, `delivered` / `refused` — sotilish. */
interface OpsRow {
  key: string;
  attempts: number;
  confirmed: number;
  worked: number;
  firstCallMedianMinutes: number | null;
  delivered: number;
  refused: number;
}
type OpsJson = { leads: { rows: OpsRow[] } };

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
  setMockOperatorCallsMoment(NOW);
});

/** `clock: 'fixed'` — soat to'xtagan; `'live'` — yuradi, polling `fastForward` bilan (FE-02, 60 s). */
async function signIn(page: Page, phone = OPERATOR, clock: 'fixed' | 'live' = 'fixed') {
  if (clock === 'fixed') await page.clock.setFixedTime(NOW);
  else await page.clock.install({ time: NOW });
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Ikkinchi foydalanuvchi — o'sha mock bazada (reset yo'q). */
async function secondPage(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  return context.newPage();
}

const isStats = (response: Response, from: string, to: string) => {
  const url = new URL(response.url());
  return url.pathname === '/api/v1/operator/stats' && url.searchParams.get('from') === from && url.searchParams.get('to') === to;
};
const statsResponse = (page: Page, from: string, to: string) => page.waitForResponse((response) => isStats(response, from, to));
const json = async <T,>(response: Promise<Response>) => ((await (await response).json()) as { data: T }).data;
const percent = (value: number | null) => (value === null ? '—' : `${value.toString()}%`);

const todayCard = (page: Page) => page.getByTestId('operator-stats-today');
const periodCard = (page: Page) => page.getByTestId('operator-stats-period');
const callRows = (page: Page) => page.getByTestId('operator-call-row');
const recordingLinks = (page: Page) => {
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/api\/v1\/calls\/[^/]+\/recording-link$/.test(new URL(request.url()).pathname)) posts.push(`${request.url()} ${request.postData() ?? ''}`);
  });
  return posts;
};
const audits = (action: string) => db.userAudit.filter((entry) => entry.action === action);

/** «Bugun» kataklari javob bilan bir xil. */
async function expectToday(page: Page, stats: StatsJson) {
  const card = todayCard(page);
  await expect(card.getByTestId('kpi-attempts')).toContainText(String(stats.attempts));
  await expect(card.getByTestId('kpi-confirmed')).toContainText(String(stats.confirmed));
  await expect(card.getByTestId('kpi-approve')).toContainText(percent(stats.approveRate));
  await expect(card.getByTestId('kpi-first')).toContainText(stats.firstCallMedianMinutes === null ? '—' : `${stats.firstCallMedianMinutes.toString()} daq`);
  await expect(card.getByTestId('kpi-upsell')).toContainText(percent(stats.upsellRate));
}

test('TC1: operator 3 lidni tasdiqladi — «Tasdiq» va urinishlar 1 daqiqada yangilanadi (polling 60 s)', async ({ page }) => {
  await signIn(page, OPERATOR, 'live');
  const first = statsResponse(page, TODAY, TODAY);
  await page.goto('/operator/stats');
  const before = await json<StatsJson>(first);
  await expectToday(page, before);
  await expect(todayCard(page).getByTestId('kpi-approve')).toContainText(`${before.confirmed.toString()} / 22 yaroqli lid`);

  addMockOperatorConfirmations(3);
  // 30 s da hali so'rov yo'q — sonlar o'zgarmagan.
  await page.clock.fastForward('00:30');
  await expect(todayCard(page).getByTestId('kpi-confirmed')).toContainText(String(before.confirmed));
  const polled = statsResponse(page, TODAY, TODAY);
  await page.clock.fastForward('00:31');
  const after = await json<StatsJson>(polled);
  expect(after).toMatchObject({ attempts: before.attempts + 3, confirmed: before.confirmed + 3, approveRate: Math.round(((before.confirmed + 3) * 100) / 25) });
  await expectToday(page, after);
  await expect(todayCard(page).getByTestId('kpi-approve')).toContainText(`${after.confirmed.toString()} / 25 yaroqli lid`);
  await expect(page.getByTestId('operator-stats-outcomes')).toContainText(`${after.attempts.toString()} urinishdan ${after.confirmed.toString()} tasi buyurtma bo‘ldi`);
});

test('TC2: davr «Oxirgi 7 kun» — har ko‘rsatkich API javobi bilan bir xil', async ({ page }) => {
  await signIn(page);
  const week = statsResponse(page, WEEK_FROM, TODAY);
  await page.goto('/operator/stats');
  const stats = await json<StatsJson>(week);

  // Boshqa davr, keyin yana «Oxirgi 7 kun».
  await page.getByTestId('period-pill').click();
  await page.getByTestId('period-dialog').getByRole('menuitemradio', { name: 'Kecha' }).click();
  await page.getByTestId('period-dialog').getByRole('button', { name: 'Qo‘llash' }).click();
  await expect(periodCard(page).getByRole('heading', { level: 2 })).toContainText(addDays(TODAY, -1).split('-').reverse().join('.'));
  await page.getByTestId('period-pill').click();
  await page.getByTestId('period-dialog').getByRole('menuitemradio', { name: 'Oxirgi 7 kun' }).click();
  await page.getByTestId('period-dialog').getByRole('button', { name: 'Qo‘llash' }).click();
  await expect(page.getByTestId('period-pill')).toContainText('Oxirgi 7 kun');

  const card = periodCard(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(`7 kunda ${stats.confirmed.toString()} ta buyurtma tasdiqladingiz`);
  await expect(card.getByTestId('period-attempts')).toContainText(String(stats.attempts));
  await expect(card.getByTestId('period-confirmed')).toContainText(String(stats.confirmed));
  await expect(card.getByTestId('period-approve')).toContainText(percent(stats.approveRate));
  await expect(card.getByTestId('period-approve')).toContainText(`${stats.confirmed.toString()} / ${String(stats.validLeads)} yaroqli lid`);
  await expect(card.getByTestId('period-first')).toContainText(`${String(stats.firstCallMedianMinutes)} daq`);
  await expect(card.getByTestId('kpi-upsell')).toContainText(percent(stats.upsellRate));
  await expect(card.getByTestId('period-sale')).toContainText(percent(stats.saleRate));
  await expect(card.getByTestId('period-sale')).toContainText(`${String(stats.delivered)} / ${String((stats.delivered ?? 0) + (stats.refused ?? 0))}`);
  await expect(card.getByTestId('operator-stats-days').locator('tbody tr')).toHaveCount(7);
  await expect(card.getByTestId('operator-stats-days').locator('tfoot')).toContainText(String(stats.attempts));
});

test('TC3: upsell qo‘shilgan buyurtma — upsell % o‘zgaradi (polling)', async ({ page }) => {
  await signIn(page, OPERATOR, 'live');
  const first = statsResponse(page, TODAY, TODAY);
  await page.goto('/operator/stats');
  const before = await json<StatsJson>(first);
  const upsell = todayCard(page).getByTestId('kpi-upsell');
  await expect(upsell).toContainText(percent(before.upsellRate));
  await expect(upsell).toContainText(`bonus ${formatMoney(before.upsellBonus)} so‘m · ${before.upsellBonusCount.toString()} ta tovar`);

  addMockOperatorConfirmations(1, 1);
  const polled = statsResponse(page, TODAY, TODAY);
  await page.clock.fastForward('01:01');
  const after = await json<StatsJson>(polled);
  expect(after.upsellRate).not.toBe(before.upsellRate);
  expect(after.upsellBonusCount).toBe(before.upsellBonusCount + 1);
  await expect(upsell).toContainText(percent(after.upsellRate));
  await expect(upsell).toContainText(`bonus ${formatMoney(after.upsellBonus)} so‘m · ${after.upsellBonusCount.toString()} ta tovar`);
});

test('TC4: yangi operator — ikkala sahifada bo‘sh holat, uydirma son yo‘q', async ({ page }) => {
  clearMockOperatorCalls();
  await signIn(page);
  await page.goto('/operator/stats');
  await expect(page.getByTestId('operator-stats-empty')).toContainText('Statistika hali yo‘q');
  await expect(todayCard(page).getByTestId('kpi-attempts')).toContainText('0');
  await expect(todayCard(page).getByTestId('kpi-approve')).toContainText('—');
  await expect(todayCard(page).getByTestId('kpi-upsell')).toContainText('—');
  await expect(todayCard(page).getByTestId('kpi-bonus')).toContainText('—');
  await expect(periodCard(page)).toHaveCount(0);

  await page.goto('/operator/calls');
  await expect(page.getByTestId('operator-calls-empty')).toContainText('Bugun hali qo‘ng‘iroq yo‘q');
  await expect(callRows(page)).toHaveCount(0);
});

test('TC5: 2 ta qo‘ng‘iroq — ro‘yxatda 2 qator: sana, natija, davomiylik, lid', async ({ page }) => {
  keepMockOperatorCalls(2);
  await signIn(page);
  const list = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/operator/calls' && new URL(response.url()).searchParams.get('limit') !== '1');
  await page.goto('/operator/calls');
  const { items } = await json<{ items: Array<{ id: string; leadId: string; customerName: string; durationSeconds: number }> }>(list);
  expect(items).toHaveLength(2);
  await expect(page.getByTestId('operator-calls-title')).toHaveText('Bugun 2 ta qo‘ng‘iroq yozildi');
  await expect(callRows(page)).toHaveCount(2);
  for (const item of items) {
    const row = page.locator(`[data-testid="operator-call-row"][data-call="${item.id}"]`);
    await expect(row).toContainText(formatAudioTime(item.durationSeconds));
    await expect(row).toContainText(item.leadId);
    await expect(row).toContainText(item.customerName);
    await expect(row).not.toContainText('Natija kiritilmagan');
  }
  await expect(callRows(page).first()).toContainText('14:33');
  await expect(callRows(page).first()).toContainText('Rad etildi');
});

test('TC6: yozuv tinglandi — har tinglash yangi havola va server auditi (call.recording.listen)', async ({ page }) => {
  const posts = recordingLinks(page);
  await signIn(page);
  await page.goto('/operator/calls');
  const murod = callRows(page).filter({ hasText: 'Murod' });
  const kamron = callRows(page).filter({ hasText: 'Kamron' }).filter({ hasText: 'Tasdiqlandi' });
  const player = page.getByTestId('call-inline-player');

  await murod.getByTestId('operator-call-play').click();
  await expect(player).toHaveAttribute('data-state', /ready|idle/, { timeout: 15_000 });
  await kamron.getByTestId('operator-call-play').click();
  await expect.poll(() => posts.length).toBe(2);
  await murod.getByTestId('operator-call-play').click();
  await expect.poll(() => posts.length).toBe(3);
  await expect.poll(() => audits('call.recording.listen').length).toBe(3);
  expect(audits('call.recording.listen').map((entry) => entry.entityId)).toEqual([mockOperatorCallId('L-1262'), mockOperatorCallId('L-1232', 2), mockOperatorCallId('L-1262')]);
  await expect(page.getByTestId('call-audit-note').first()).toContainText('audit');
});

test('TC7: operator o‘z yozuvini tingladi — auditda o‘zi va o‘z qo‘ng‘irog‘i (tinglash)', async ({ page }) => {
  await signIn(page);
  await page.goto('/operator/calls');
  await callRows(page).filter({ hasText: 'Murod' }).getByTestId('operator-call-play').click();
  await expect(page.getByTestId('call-inline-player')).toHaveAttribute('data-state', /ready|idle/, { timeout: 15_000 });
  await expect.poll(() => audits('call.recording.listen').length).toBe(1);
  expect(audits('call.recording.listen')[0]).toMatchObject({
    actorId: 'U-0003',
    entityType: 'Call',
    entityId: mockOperatorCallId('L-1262'),
    meta: { leadId: 'L-1262', operatorId: 'U-0003', role: 'OPERATOR_LEAD' },
  });
  expect(audits('call.recording.denied')).toHaveLength(0);
});

test('TC8: boshqa operator qo‘ng‘irog‘i ID si bilan so‘rov — 403, server xabari, rad auditda; pleyer sababni ko‘rsatadi', async ({ page }) => {
  const authorized = page.waitForRequest((request) => /\/api\/v1\/operator\//.test(request.url()) && Boolean(request.headers().authorization));
  await signIn(page);
  const bearer = (await authorized).headers().authorization;
  await page.goto('/operator/calls');
  await expect(callRows(page).first()).toBeVisible();

  // Shohruh M. (U-1059) qo'ng'irog'i 9011 — yozuvi tayyor.
  const result = await page.evaluate(async ([token]) => {
    const response = await fetch('/api/v1/calls/9011/recording-link', {
      method: 'POST',
      headers: { Authorization: token, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({}),
    });
    return { status: response.status, body: (await response.json()) as { message: string; errorCode: string } };
  }, [bearer] as const);
  expect(result.status).toBe(403);
  expect(result.body).toMatchObject({ errorCode: 'FORBIDDEN', message: 'Faqat o‘z qo‘ng‘irog‘ingiz yozuvini tinglay olasiz' });
  expect(audits('call.recording.denied')).toHaveLength(1);
  expect(audits('call.recording.denied')[0]).toMatchObject({ actorId: 'U-0003', entityId: '9011', meta: { operatorId: 'U-1059', mode: 'LISTEN', reason: 'NOT_OWNER' } });
  expect(audits('call.recording.listen')).toHaveLength(0);

  // Server 403 qaytarsa pleyer «Yozuvni ochib bo‘lmadi» va sababni ko'rsatadi; qayta urinish foydasiz — tugma yo'q.
  await page.route('**/api/v1/calls/*/recording-link', (route) => route.fulfill({
    status: 403,
    contentType: 'application/json',
    body: JSON.stringify({ statusCode: 403, errorCode: 'FORBIDDEN', message: 'Faqat o‘z qo‘ng‘irog‘ingiz yozuvini tinglay olasiz' }),
  }));
  await callRows(page).filter({ hasText: 'Murod' }).getByTestId('operator-call-play').click();
  const player = page.getByTestId('call-inline-player');
  await expect(player).toHaveAttribute('data-state', 'failed');
  await expect(player).toContainText('Yozuvni ochib bo‘lmadi');
  await expect(player.getByTestId('call-player-reason')).toHaveText('Faqat o‘z qo‘ng‘irog‘ingiz yozuvini tinglay olasiz');
  await expect(player.getByRole('button', { name: 'Qayta urinish' })).toHaveCount(0);
});

test('mezon: yozuv tayyor emas (404) — pleyerda server sababi va «Qayta urinish»', async ({ page }) => {
  await signIn(page);
  await page.goto('/operator/calls');
  await page.route('**/api/v1/calls/*/recording-link', (route) => route.fulfill({
    status: 404,
    contentType: 'application/json',
    body: JSON.stringify({ statusCode: 404, errorCode: 'RECORDING_NOT_READY', message: 'Yozuv yo‘q yoki hali tayyor emas' }),
  }));
  await callRows(page).filter({ hasText: 'Murod' }).getByTestId('operator-call-play').click();
  const player = page.getByTestId('call-inline-player');
  await expect(player).toHaveAttribute('data-state', 'failed');
  await expect(player.getByTestId('call-player-reason')).toHaveText('Yozuv yo‘q yoki hali tayyor emas');
  await expect(player.getByRole('button', { name: 'Qayta urinish' })).toBeVisible();
});

test('mezon 2: faqat o‘z statistikasi — so‘rovlarda operator id yo‘q, boshqa operator id si berilsa ham o‘ziniki', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (/\/api\/v1\/operator\//.test(request.url())) urls.push(request.url());
  });
  const authorized = page.waitForRequest((request) => /\/api\/v1\/operator\//.test(request.url()) && Boolean(request.headers().authorization));
  await signIn(page);
  const bearer = (await authorized).headers().authorization;
  await page.goto('/operator/stats');
  await expect(todayCard(page).getByTestId('kpi-attempts')).toContainText('38');
  await page.goto('/operator/calls');
  await expect(callRows(page).first()).toBeVisible();
  expect(urls.some((url) => url.includes('/operator/stats'))).toBe(true);
  expect(urls.some((url) => url.includes('/operator/calls'))).toBe(true);
  expect(urls.filter((url) => /operatorId=/i.test(url))).toEqual([]);

  // Backend `operatorId` ni tokendan qo'yadi: boshqa operator id si berilsa ham faqat o'z qo'ng'iroqlari.
  const operators = await page.evaluate(async ([token, today]) => {
    const response = await fetch(`/api/v1/operator/calls?from=${today}&to=${today}&operatorId=U-1059&limit=100`, { headers: { Authorization: token, 'X-Requested-With': 'XMLHttpRequest' } });
    const body = (await response.json()) as { data: { items: Array<{ operatorId: string }> } };
    return [...new Set(body.data.items.map((item) => item.operatorId))];
  }, [bearer, TODAY] as const);
  expect(operators).toEqual(['U-0003']);
});

test('mezon 3: 360 px — ikkala sahifada gorizontal aylantirish yo‘q', async ({ page }) => {
  // Telefondan holat, bronlar va statistika — faqat masofadan ishlash ruxsati bilan (BE-78): ruxsatsiz operatorga server 403 beradi.
  setMockRemoteAllowed('U-0003', true);
  await page.setViewportSize({ width: 360, height: 800 });
  await signIn(page);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.body.scrollWidth <= document.documentElement.clientWidth);
  await page.goto('/operator/stats');
  await expect(page.getByTestId('operator-stats-phone')).toBeVisible();
  await expect(page.getByTestId('operator-stats-phone')).toContainText('38');
  expect(await fits()).toBe(true);
  await page.goto('/operator/calls');
  await expect(page.getByTestId('operator-calls-phone')).toBeVisible();
  expect(await fits()).toBe(true);
});

test('mezon 5: Bonus — davrda bonus yozilmagan bo‘lsa «— so‘m», upsell bonusi Upsell katagida', async ({ page }) => {
  await signIn(page);
  await page.goto('/operator/stats');
  const bonus = todayCard(page).getByTestId('kpi-bonus');
  await expect(bonus).toContainText('—');
  await expect(bonus).toContainText('so‘m');
  await expect(bonus).toContainText('mijoz buyurtmani olganda yoziladi');
  await expect(bonus.getByTestId('bonus-details')).toHaveCount(0);
  await expect(todayCard(page).getByTestId('kpi-upsell')).toContainText('bonus 20 000 so‘m · 2 ta tovar');
});

test('b0e9ab7: sotuv bonusi `salesBonus` (BE-51) va bekor qilingan bonuslar `bonusCancellations` — katak va «Batafsil» = javob', async ({ page }) => {
  setMockOperatorBonus({ salesEarned: 45_000, salesCount: 3, cancellations: mockBonusCancellations(NOW) });
  await signIn(page);
  const response = statsResponse(page, TODAY, TODAY);
  await page.goto('/operator/stats');
  const stats = await json<StatsJson & { salesBonus: number; salesBonusCount: number; salesBonusCancelled: number; upsellBonusCancelled: number; bonusCancellations: unknown[] }>(response);
  // Backend hisobi: yozilgan minus bekor qilingan (turlar bo'yicha), ro'yxat — har bonus alohida.
  expect(stats).toMatchObject({ salesBonus: 15_000, salesBonusCount: 1, salesBonusCancelled: 30_000, upsellBonus: 10_000, upsellBonusCount: 1, upsellBonusCancelled: 10_000 });
  expect(stats.bonusCancellations).toHaveLength(3);
  expect(stats).not.toHaveProperty('upsellBonusCancellations');

  const bonus = todayCard(page).getByTestId('kpi-bonus');
  await expect(bonus).toContainText(formatMoney(stats.salesBonus));
  await expect(bonus).toContainText('1 ta buyurtma uchun');
  await expect(bonus).toContainText('Qaytarib olindi: 2 ta buyurtma');
  await expect(todayCard(page).getByTestId('kpi-upsell')).toContainText(`bonus ${formatMoney(stats.upsellBonus)} so‘m · ${stats.upsellBonusCount.toString()} ta tovar`);

  await bonus.getByTestId('bonus-details').click();
  const dialog = page.getByTestId('bonus-dialog');
  await expect(dialog).toContainText('Bonus qaytarib olindi');
  await expect(dialog).toContainText('Bugun · 2 ta buyurtma bo‘yicha');
  const blocks = dialog.getByTestId('bonus-cancellation');
  await expect(blocks).toHaveCount(2);
  // L-1219: «Soxta tasdiq» qarori — sotuv va upsell bonusi bitta blokda, summa qo'shildi, qaror qilgan admin.
  await expect(blocks.nth(0)).toContainText('L-1219');
  await expect(blocks.nth(0)).toContainText('Soxta tasdiq — bonus qaytarib olinadi');
  await expect(blocks.nth(0)).toContainText('Nodira Karimova');
  await expect(blocks.nth(0)).toContainText('25 000 so‘m');
  await expect(blocks.nth(0)).toContainText('sotuv bonusi, upsell bonusi');
  // L-1204: yetkazilgan buyurtma qaytarildi — tizim.
  await expect(blocks.nth(1)).toContainText('L-1204');
  await expect(blocks.nth(1)).toContainText('Buyurtma qaytarildi — bonus bekor qilindi');
  await expect(blocks.nth(1)).toContainText('Tizim (avtomatik)');
  await expect(blocks.nth(1)).toContainText('15 000 so‘m');
  await expect(dialog).not.toContainText('FRAUD');
  await expect(dialog).not.toContainText('RETURNED');
  // Pastdagi «Yopish» (sarlavhadagi × ham «Yopish» deb o'qiladi).
  await dialog.getByRole('button', { name: 'Yopish' }).last().click();
  await expect(dialog).toHaveCount(0);

  // Telefon (390): «Bonus» qatori — o'sha `salesBonus` (telefondan statistika — masofadan ishlash ruxsati bilan, BE-78).
  setMockRemoteAllowed('U-0003', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByTestId('operator-stats-phone')).toContainText('15 000 so‘m');
});

test('b0e9ab7: boshqa qoidadagi firibgarlik qarori, qoidasiz qaror va manfiy sotuv bonusi', async ({ page }) => {
  const at = new Date(NOW - 30 * 60_000).toISOString();
  setMockOperatorBonus({
    salesEarned: 0,
    salesCount: 0,
    cancellations: [
      { kind: 'SALE', leadId: '1230', orderId: null, amount: 15_000, confirmedAt: null, cancelledAt: at, reason: 'FRAUD', rule: 'SELF_ORDER', decidedBy: 'Akbar Testov' },
      { kind: 'UPSELL', leadId: '1231', orderId: '90231', amount: 10_000, confirmedAt: at, cancelledAt: at, reason: 'FRAUD', rule: null, decidedBy: null },
    ],
  });
  await signIn(page);
  await page.goto('/operator/stats');
  const bonus = todayCard(page).getByTestId('kpi-bonus');
  // Bonus o'tgan davrda yozilib, bugun bekor qilingan — sof summa manfiy (backend: «manfiy bo‘lishi mumkin»).
  await expect(bonus).toContainText('-15 000');
  await expect(bonus).toContainText('tasdiqlangan buyurtmalar uchun');
  await bonus.getByTestId('bonus-details').click();
  const blocks = page.getByTestId('bonus-dialog').getByTestId('bonus-cancellation');
  await expect(blocks).toHaveCount(2);
  await expect(blocks.nth(0)).toContainText('Firibgarlik qarori: Sotuvchining o‘z buyurtmasi — bonus qaytarib olindi');
  await expect(blocks.nth(0)).toContainText('Akbar Testov');
  await expect(blocks.nth(0)).toContainText('sotuv bonusi');
  await expect(blocks.nth(1)).toContainText('Firibgarlik qarori — bonus qaytarib olindi');
  await expect(blocks.nth(1)).toContainText('upsell bonusi');
  await expect(page.getByTestId('bonus-dialog')).not.toContainText('SELF_ORDER');
});

test('b0e9ab7: urinishsiz kunda yozilgan / bekor qilingan bonus — bo‘sh holat emas, davr katagida bonus = javob', async ({ page }) => {
  // Bonus yetkazilganda yoziladi (tasdiqdan kunlar keyin) — operator bugun va 7 kunda qo'ng'iroq qilmagan bo'lishi mumkin.
  clearMockOperatorCalls();
  setMockOperatorBonus({ salesEarned: 15_000, salesCount: 1, cancellations: [] });
  await signIn(page);
  const response = statsResponse(page, WEEK_FROM, TODAY);
  await page.goto('/operator/stats');
  const week = await json<StatsJson & { salesBonus: number; salesBonusCount: number }>(response);
  expect(week).toMatchObject({ attempts: 0, confirmed: 0, salesBonus: 15_000, salesBonusCount: 1 });
  await expect(page.getByTestId('operator-stats-empty')).toHaveCount(0);
  await expect(todayCard(page).getByTestId('kpi-attempts')).toContainText('0');
  await expect(todayCard(page).getByTestId('kpi-bonus')).toContainText('15 000');
  await expect(periodCard(page).getByTestId('kpi-bonus')).toContainText(formatMoney(week.salesBonus));
  await expect(periodCard(page).getByTestId('kpi-bonus')).toContainText('1 ta buyurtma uchun');
});

test('mezon 6: FE-11 nazoratchi «Operatorlar» bilan bir xil — bugun va 7 kun (Dilnoza R.)', async ({ page, browser }) => {
  await signIn(page);
  const todayResponse = statsResponse(page, TODAY, TODAY);
  const weekResponse = statsResponse(page, WEEK_FROM, TODAY);
  await page.goto('/operator/stats');
  const [today, week] = await Promise.all([json<StatsJson>(todayResponse), json<StatsJson>(weekResponse)]);
  await expectToday(page, today);
  await expect(periodCard(page).getByTestId('period-attempts')).toContainText(String(week.attempts));

  const supervisor = await secondPage(browser);
  await signIn(supervisor, SUPERVISOR);
  const isOps = (response: Response, from: string) => {
    const url = new URL(response.url());
    return url.pathname === '/api/v1/supervisor/metrics' && url.searchParams.get('groupBy') === 'OPERATOR' && url.searchParams.get('from') === from;
  };
  const opsToday = supervisor.waitForResponse((response) => isOps(response, TODAY));
  await supervisor.goto('/supervisor/operators');
  const todayRows = (await json<OpsJson>(opsToday)).leads.rows;
  const todayRow = todayRows.find((row) => row.key === 'U-0003');
  expect(todayRow).toMatchObject({ attempts: today.attempts, confirmed: today.confirmed, worked: today.validLeads, firstCallMedianMinutes: today.firstCallMedianMinutes });
  const row = supervisor.getByTestId('ops-row').filter({ hasText: 'Dilnoza R.' });
  await expect(row.locator('td[data-col="attempts"]')).toHaveText(String(today.attempts));
  await expect(row).toContainText(`${percent(today.approveRate)}${String(today.confirmed)} / ${String(today.validLeads)}`);
  await expect(row.locator('td[data-col="firstCall"]')).toContainText(String(today.firstCallMedianMinutes));

  const opsWeek = supervisor.waitForResponse((response) => isOps(response, WEEK_FROM));
  await supervisor.goto('/supervisor/operators?period=week');
  const weekRow = (await json<OpsJson>(opsWeek)).leads.rows.find((item) => item.key === 'U-0003');
  expect(weekRow).toMatchObject({ attempts: week.attempts, confirmed: week.confirmed, worked: week.validLeads, firstCallMedianMinutes: week.firstCallMedianMinutes, delivered: week.delivered, refused: week.refused });
  await expect(row.locator('td[data-col="confirmed"]')).toHaveText(String(week.confirmed));
  await expect(row).toContainText(String(week.attempts));
  await expect(row).toContainText(`${percent(week.approveRate)}${String(week.confirmed)} / ${String(week.validLeads)}`);
  await expect(row).toContainText(`${percent(week.saleRate)}${String(week.delivered)} / ${String((week.delivered ?? 0) + (week.refused ?? 0))}`);
  await expect(row.locator('td[data-col="firstCall"]')).toContainText(String(week.firstCallMedianMinutes));
  await supervisor.context().close();
});

test('mezon 7: yuklab olish tugmasi yo‘q — pleyer ochiq, so‘rovlarda DOWNLOAD yo‘q', async ({ page }) => {
  const posts = recordingLinks(page);
  await signIn(page);
  await page.goto('/operator/calls');
  await callRows(page).filter({ hasText: 'Murod' }).getByTestId('operator-call-play').click();
  await expect(page.getByTestId('call-inline-player')).toHaveAttribute('data-state', /ready|idle/, { timeout: 15_000 });
  const main = page.getByTestId('operator-calls-page');
  await expect(main.getByRole('button', { name: /yuklab olish/i })).toHaveCount(0);
  await expect(main.getByRole('link', { name: /yuklab olish/i })).toHaveCount(0);
  await expect(main.locator('a[download]')).toHaveCount(0);
  expect(posts).toHaveLength(1);
  expect(posts.filter((post) => post.includes('DOWNLOAD'))).toEqual([]);
});

test('backend taklif filtrlarini rad etsa (400) — tablar ishlaydi, ro‘yxat bo‘sh emas', async ({ page }) => {
  await page.route('**/api/v1/operator/calls?*', async (route) => {
    const url = new URL(route.request().url());
    const extra = ['answered', 'result', 'productId', 'search'].find((name) => url.searchParams.has(name));
    if (!extra) return route.fallback();
    return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ statusCode: 400, errorCode: 'VALIDATION_ERROR', message: [`property ${extra} should not exist`] }) });
  });
  await signIn(page);
  await page.goto('/operator/calls');
  await expect(callRows(page).first()).toBeVisible();
  await page.getByTestId('operator-calls-tab-talked').click();
  await expect(callRows(page).first()).toBeVisible();
  await expect(callRows(page).first()).toHaveAttribute('data-state', 'READY');
});
