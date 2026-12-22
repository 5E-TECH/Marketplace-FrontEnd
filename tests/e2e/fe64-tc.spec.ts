import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { clearMockCallEvaluations } from '../../src/mocks/handlers/callEvaluations';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { findClippedBlocks } from './support/layout';
import { installMockApi } from './support/mockApi';

/**
 * FE-64 «Baholash: nazoratchi formasi va kvota, varaqa shabloni, operator «Sifat baholarim»» (TEL-12; sahifalar №112,
 * №129, №130). Taxtalar chizilmagan (DZ-19) — «Qo‘ng‘iroq yozuvlari», «Taqiqlangan tovarlar» va «Statistikam» naqshida.
 * Backend BE-89 yo'q — taklif API mocki (src/mocks/handlers/callEvaluations.ts).
 * Kartadagi TC: 1 — baho saqlandi → kvota soni oshdi; 2 — operator bahosini va izohni ko'rdi; 3 — baho saqlandi →
 * operator baholarida; 4 — haftalik kvota bajarilmagan operator belgilangan. Soat: 16.12.2026 (chorshanba) 12:00.
 * Nazoratchi — Rustam Q. (900000004), operator — Dilnoza R. (900000003), admin — Nodira K. (900000007).
 */
test.use({ viewport: { width: 1440, height: 1000 } });
fixClock();

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
});

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/**
 * Ikkinchi rol — boshqa brauzer konteksti (o'sha mock baza). Brauzer soati o'rnatilmaydi (Node soati siljigan — clock.md):
 * shu sahifalarda «bugun» va davr filtriga bog'liq tekshiruv yo'q.
 */
async function secondPage(browser: Browser, phone: string, width = 1440): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, phone);
  return page;
}

async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockCallEvaluations', value, url: test.info().project.use.baseURL }]);
}

const quotaCard = (page: Page) => page.getByTestId('evaluation-quota-card');
const quotaRow = (page: Page, name: string) => quotaCard(page).getByTestId('quota-row').filter({ hasText: name });
const evaluationCard = (page: Page) => page.getByTestId('call-evaluation');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Nazoratchi ro'yxatdan qo'ng'iroqni tanlab, baholaydi: hamma mezon to'liq, oxirgisi — `last`. */
async function evaluate(page: Page, lead: string, comment: string, last: string) {
  await page.getByTestId('call-row').filter({ hasText: lead }).first().click();
  const card = evaluationCard(page);
  await expect(card.getByTestId('evaluation-pending')).toContainText('Baholanmagan');
  await card.getByTestId('evaluation-start').click();
  const form = card.getByTestId('evaluation-form');
  for (const button of await form.getByRole('button', { name: /to‘liq ball/ }).all()) await button.click();
  await form.getByTestId('evaluation-score').last().fill(last);
  await form.getByTestId('evaluation-comment').fill(comment);
  await form.getByTestId('evaluation-save').click();
  return card;
}

async function expectRows(locator: Locator, count: number) {
  await expect(locator).toHaveCount(count);
}

test('TC1: baho saqlandi → kvota soni oshdi (pleyer yonidagi forma, tekshiruv, audit)', async ({ page }) => {
  await signIn(page, '900000004');
  await page.goto('/supervisor/recordings');
  await page.getByTestId('call-row').filter({ hasText: 'L-1281' }).click();
  const card = evaluationCard(page);
  await expect(card.getByTestId('evaluation-quota')).toContainText('Dilnoza R. · bu hafta 2 / 5 baholandi');
  await expect(card.getByTestId('evaluation-quota')).toContainText('yana 3 ta');

  await card.getByTestId('evaluation-start').click();
  const form = card.getByTestId('evaluation-form');
  await expectRows(form.getByTestId('evaluation-criterion'), 6);
  await expect(form).toContainText('Varaqa · 6 ta mezon');
  // Bo'sh forma saqlanmaydi: har mezonga ball va izoh majburiy.
  await form.getByTestId('evaluation-save').click();
  await expectRows(form.getByText('Ball kiriting'), 6);
  await expect(form.getByText('Izoh yozing (kamida 3 belgi)')).toBeVisible();
  // Maksimumdan katta ball — xato; «To‘liq» — eng katta ball.
  await form.getByTestId('evaluation-score').first().fill('11');
  await expect(form.getByText('0 dan 10 gacha butun son')).toBeVisible();
  for (const button of await form.getByRole('button', { name: /to‘liq ball/ }).all()) await button.click();
  await form.getByTestId('evaluation-score').nth(2).fill('18');
  await expect(form.getByTestId('evaluation-total')).toContainText('Jami: 93 / 100 ball');
  await expect(form.getByTestId('evaluation-total')).toContainText('Yaxshi');
  await form.getByTestId('evaluation-comment').fill('Tasdiqda yetkazish summasini aytmadingiz, qolgani joyida.');
  const before = db.userAudit.length;
  await form.getByTestId('evaluation-save').click();

  await expect(page.getByText('Baho saqlandi')).toBeVisible();
  await expect(page.getByText('L-1281 · 93 / 100 ball. Operator buni «Sifat baholarim» bo‘limida ko‘radi.')).toBeVisible();
  const result = card.getByTestId('evaluation-result');
  await expect(result.getByTestId('evaluation-score-total')).toHaveText('93 / 100');
  await expect(result).toContainText('Baholandi · Yaxshi');
  await expect(result.getByTestId('score-row').nth(2)).toContainText('Buyurtmani tasdiqlash');
  await expect(result.getByTestId('score-row').nth(2)).toContainText('18 / 25');
  await expect(result.getByTestId('score-comment')).toHaveText('Tasdiqda yetkazish summasini aytmadingiz, qolgani joyida.');
  await expect(result).toContainText('Rustam Q. · bugun 12:0');
  // Kvota: kartadagi qator va «Haftalik kvota» ro'yxati — 2 → 3.
  await expect(card.getByTestId('evaluation-quota')).toContainText('bu hafta 3 / 5 baholandi');
  await quotaCard(page).getByTestId('quota-more').click();
  await expect(quotaRow(page, 'Dilnoza R.').getByTestId('quota-count')).toHaveText('3 / 5');
  expect(db.userAudit.length).toBe(before + 1);
  expect(db.userAudit[0]).toMatchObject({ action: 'call.evaluation.create', actorId: 'U-0004', meta: { leadId: 'L-1281', operatorId: 'U-0003', total: 93 } });

  // Baholangan qo'ng'iroqni boshqa yozuvga o'tib qaytganda — baho ko'rinadi, qayta baholash tugmasi yo'q.
  await page.getByTestId('call-row').filter({ hasText: 'L-1262' }).click();
  await page.getByTestId('call-row').filter({ hasText: 'L-1281' }).click();
  await expect(card.getByTestId('evaluation-result')).toBeVisible();
  await expect(card.getByTestId('evaluation-start')).toHaveCount(0);
});

test('TC3 + TC2: baho saqlandi → operator «Sifat baholarim»da ball, izoh va mezonlarni ko‘rdi', async ({ page, browser }) => {
  await signIn(page, '900000004');
  await page.goto('/supervisor/recordings');
  const card = await evaluate(page, 'L-1230', 'Mijoz e’tirozida shoshildingiz, narxni yana bir bor ayting.', '8');
  await expect(card.getByTestId('evaluation-result')).toBeVisible();

  const operator = await secondPage(browser, '900000003');
  await operator.goto('/operator/stats');
  await expect(operator.getByTestId('stats-tabs').getByRole('link', { name: 'Ko‘rsatkichlar' })).toHaveAttribute('aria-current', 'page');
  await operator.getByTestId('stats-tabs').getByRole('link', { name: 'Sifat baholarim' }).click();
  await expect(operator).toHaveURL(/\/operator\/stats\/evaluations$/);
  await expect(operator.getByRole('heading', { level: 1, name: 'Statistikam' })).toBeVisible();
  await expect(operator.getByTestId('kpi-eval-week')).toContainText('3 / 5');
  await expect(operator.getByTestId('kpi-eval-last')).toContainText('88 / 100');
  await expect(operator.getByTestId('kpi-eval-last')).toContainText('L-1230 · ');

  const first = operator.getByTestId('operator-evaluation').first();
  await expect(first).toContainText('L-1230');
  await expect(first).toContainText('Simsiz quloqchinlar');
  await expect(first.getByTestId('operator-evaluation-score')).toHaveText('88 / 100');
  await expect(first.getByTestId('operator-evaluation-comment')).toHaveText('Mijoz e’tirozida shoshildingiz, narxni yana bir bor ayting.');
  await first.getByRole('button', { name: /^Batafsil/ }).click();
  const details = first.getByTestId('score-breakdown');
  await expectRows(details.getByTestId('score-row'), 6);
  await expect(details.getByTestId('score-row').last()).toContainText('Taqiqlangan va’da berilmadi');
  await expect(details.getByTestId('score-row').last()).toContainText('8 / 20');
  await expect(details).toContainText('Rustam Q. · ');
  // Ro'yxat: 17 ta baho, 10 tadan; faqat o'z baholari.
  await expect(operator.getByTestId('operator-evaluations')).toContainText('1–10 / 17 ta baho');
  await operator.getByRole('button', { name: '2-sahifa' }).click();
  await expectRows(operator.getByTestId('operator-evaluation'), 7);
  await operator.context().close();
});

test('TC2: operator — o‘z baholari, bo‘sh holat, telefonda haftalik son', async ({ page }) => {
  await signIn(page, '900000003');
  await page.goto('/operator/stats/evaluations');
  await expect(page.getByTestId('operator-evaluation')).toHaveCount(10);
  await expect(page.getByTestId('kpi-eval-average')).toContainText('oxirgi 30 kun · 16 ta baho');

  clearMockCallEvaluations();
  await page.reload();
  await expect(page.getByTestId('operator-evaluations-empty')).toContainText('Hali baho yo‘q');
  await expect(page.getByTestId('kpi-eval-week')).toContainText('0 / 5');
  await expect(page.getByTestId('kpi-eval-average')).toContainText('oxirgi 30 kunda baho yo‘q');

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByTestId('operator-evaluations-phone')).toContainText('Bu hafta baholandi');
  await expect(page.getByTestId('operator-evaluations-phone')).toContainText('0 / 5');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('TC4: haftalik kvota bajarilmagan operator belgilangan (yetmaganlar tepada, o‘tgan hafta — «Bajarilmadi»)', async ({ page }) => {
  await signIn(page, '900000004');
  await page.goto('/supervisor/recordings');
  const card = quotaCard(page);
  await expect(card).toContainText('Har operatordan haftasiga kamida 5 ta qo‘ng‘iroq baholanadi');
  await expect(card.getByTestId('quota-week')).toHaveText('Bu hafta · 14.12–20.12.2026');
  await expect(card.getByTestId('quota-next')).toBeDisabled();
  await expect(card.getByTestId('quota-summary')).toHaveText('12 operatordan 2 tasi bajardi');
  // Qisqa ro'yxat: 6 ta, hammasi yetmaganlar (kam baholangan tepada).
  await expectRows(card.getByTestId('quota-row'), 6);
  for (const row of await card.getByTestId('quota-row').all()) await expect(row).toHaveAttribute('data-state', 'behind');
  await card.getByTestId('quota-more').click();
  await expectRows(card.getByTestId('quota-row'), 12);
  await expectRows(card.locator('[data-testid="quota-row"][data-state="behind"]'), 10);
  await expect(quotaRow(page, 'Temur K.')).toContainText('4 / 5');
  await expect(quotaRow(page, 'Temur K.')).toContainText('yana 1 ta');
  await expect(quotaRow(page, 'Shohruh M.')).toHaveAttribute('data-state', 'met');
  await expect(quotaRow(page, 'Shohruh M.')).toContainText('Bajarildi');
  await expect(card.getByTestId('quota-row').last()).toContainText('Sabina X.');

  // O'tgan hafta: bajarmaganlar — «Bajarilmadi» (qizil).
  await card.getByTestId('quota-prev').click();
  await expect(card.getByTestId('quota-week')).toHaveText('07.12–13.12.2026');
  await expect(card.getByTestId('quota-summary')).toHaveText('12 operatordan 5 tasi bajardi');
  await expect(quotaRow(page, 'Sanjar B.')).toHaveAttribute('data-state', 'missed');
  await expect(quotaRow(page, 'Sanjar B.')).toContainText('2 / 5');
  await expect(quotaRow(page, 'Sanjar B.')).toContainText('Bajarilmadi');
  await expect(quotaRow(page, 'Dilnoza R.')).toHaveAttribute('data-state', 'met');

  // Qatorni bosish — shu operator qo'ng'iroqlari (ro'yxat filtri), qator belgilanadi.
  await quotaRow(page, 'Dilnoza R.').click();
  await expect(page).toHaveURL(/operator=U-0003/);
  await expect(quotaRow(page, 'Dilnoza R.')).toHaveAttribute('aria-pressed', 'true');
  // Operator filtrida qatorlarda operator nomi yo'q — Dilnoza R. ning bugungi 4 ta qo'ng'irog'i.
  await expectRows(page.getByTestId('call-row'), 4);
  await expect(page.getByTestId('call-row').filter({ hasText: 'L-1281' })).toBeVisible();
  await expect(page.getByTestId('call-row').filter({ hasText: 'L-1266' })).toBeVisible();
});

test('Varaqa: admin mezon qo‘shadi (yig‘indi 100), nazoratchi ko‘radi va yangi varaqa bilan baholaydi', async ({ page: supervisor, browser }) => {
  const page = await secondPage(browser, '900000007');
  await page.goto('/admin/recordings');
  await expect(quotaCard(page)).toBeVisible();
  await quotaCard(page).getByRole('link', { name: 'Baholash varaqasi' }).click();
  await expect(page).toHaveURL(/\/admin\/recordings\/scorecard$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Baholash varaqasi' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Qo‘ng‘iroq yozuvlari' }).first()).toBeVisible();
  await expect(page.getByTestId('scorecard-meta')).toHaveText('Jami 100 ball · 3-versiya');
  await expectRows(page.getByTestId('scorecard-row'), 6);

  await page.getByTestId('scorecard-edit').click();
  await page.getByTestId('scorecard-score').first().fill('5');
  await expect(page.getByTestId('scorecard-sum')).toContainText('Ballar yig‘indisi: 95 / 100');
  await expect(page.getByTestId('scorecard-sum')).toContainText('yana 5 ball taqsimlang');
  await page.getByTestId('scorecard-save').click();
  await expect(page.getByTestId('scorecard-error')).toHaveText('Ballar yig‘indisi 100 bo‘lishi kerak');

  await page.getByTestId('scorecard-add').click();
  const dialog = page.getByTestId('scorecard-add-dialog');
  await dialog.getByTestId('scorecard-add-title').fill('salomlashish va tanishtirish');
  await dialog.getByTestId('scorecard-add-score').fill('5');
  await dialog.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(dialog).toContainText('Bunday mezon bor');
  await dialog.getByTestId('scorecard-add-title').fill('Mijozni ism bilan chaqirish');
  await dialog.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(dialog).toHaveCount(0);
  await expectRows(page.getByTestId('scorecard-edit-row'), 7);
  await expect(page.getByTestId('scorecard-sum')).toContainText('to‘g‘ri');
  // Yangi mezonni yuqoriga — tartib saqlanadi.
  await page.getByRole('button', { name: '«Mijozni ism bilan chaqirish» — yuqoriga' }).click();
  const before = db.userAudit.length;
  await page.getByTestId('scorecard-save').click();
  await expect(page.getByText('Varaqa saqlandi')).toBeVisible();
  await expect(page.getByTestId('scorecard-meta')).toHaveText('Jami 100 ball · 4-versiya');
  await expectRows(page.getByTestId('scorecard-row'), 7);
  await expect(page.getByTestId('scorecard-row').nth(5)).toContainText('Mijozni ism bilan chaqirish');
  await expect(page.getByTestId('scorecard-row').nth(5)).toContainText('5 ball');
  expect(db.userAudit.length).toBe(before + 1);
  expect(db.userAudit[0]).toMatchObject({ action: 'call-evaluation.template.update', actorId: 'U-0007' });

  await page.context().close();

  // Nazoratchi: varaqa faqat ko'rish; baho formasi — 7 mezon.
  await signIn(supervisor, '900000004');
  await supervisor.goto('/supervisor/recordings/scorecard');
  await expect(supervisor.getByTestId('scorecard-meta')).toHaveText('Jami 100 ball · 4-versiya');
  await expect(supervisor.getByText('Mezon va ballarni admin o‘zgartiradi.')).toBeVisible();
  await expect(supervisor.getByTestId('scorecard-edit')).toHaveCount(0);
  await supervisor.getByRole('link', { name: 'Qo‘ng‘iroq yozuvlari' }).first().click();
  await supervisor.getByTestId('call-row').filter({ hasText: 'L-1281' }).click();
  await evaluationCard(supervisor).getByTestId('evaluation-start').click();
  await expectRows(evaluationCard(supervisor).getByTestId('evaluation-criterion'), 7);
});

test('Server bermasa (404): pleyer va ro‘yxat ishlaydi, baho, kvota, varaqa va baholarim — halol izoh', async ({ page, context, browser }) => {
  await scenario(context, 'missing');
  const errors: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400 && !/\/(call-evaluations|evaluation|operator\/evaluations)/.test(response.url())) errors.push(`${String(response.status())} ${response.url()}`);
  });
  await signIn(page, '900000004');
  await page.goto('/supervisor/recordings');
  await expect(page.getByTestId('call-player')).toBeVisible();
  await expect(page.getByTestId('call-row').first()).toBeVisible();
  await expect(evaluationCard(page).getByTestId('evaluation-missing')).toContainText('Baholashni server hali bermaydi');
  await expect(quotaCard(page).getByTestId('quota-missing')).toHaveText('Haftalik kvotani server hali bermaydi.');
  await page.getByTestId('call-row').filter({ hasText: 'L-1281' }).click();
  await expect(page.getByTestId('call-playback')).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  await expect(evaluationCard(page).getByTestId('evaluation-missing')).toBeVisible();
  await page.goto('/supervisor/recordings/scorecard');
  await expect(page.getByTestId('scorecard-missing')).toContainText('Baholash varaqasini server hali bermaydi');
  await expect(page.getByRole('heading', { name: 'Qoidalar' })).toBeVisible();
  await expect(page.locator('.ant-notification-notice')).toHaveCount(0);
  expect(errors).toEqual([]);

  const operator = await secondPage(browser, '900000003');
  await scenario(operator.context(), 'missing');
  await operator.goto('/operator/stats/evaluations');
  await expect(operator.getByTestId('operator-evaluations-missing')).toContainText('Baholarni server hali bermaydi');
  await expect(operator.getByTestId('stats-tabs')).toBeVisible();
  await operator.context().close();
});

test('Ruxsat: operator varaqani, nazoratchi «Sifat baholarim»ni ochmaydi (403); 360 px — siljish yo‘q', async ({ page, browser }) => {
  const operator = await secondPage(browser, '900000003');
  await operator.goto('/supervisor/recordings/scorecard');
  await expect(operator.getByTestId('forbidden-page')).toBeVisible();
  await operator.goto('/admin/recordings/scorecard');
  await expect(operator.getByTestId('forbidden-page')).toBeVisible();
  await operator.context().close();

  await signIn(page, '900000004');
  await page.goto('/operator/stats/evaluations');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await page.goto('/admin/recordings/scorecard');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();

  // 360 px: ro'yxat sahifasida kvota, pleyer sahifasida baho formasi, varaqa — gorizontal siljish yo'q.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/supervisor/recordings');
  await expect(quotaCard(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const quota = await quotaCard(page).boundingBox();
  expect(quota && quota.x >= 0 && quota.x + quota.width <= 360).toBe(true);
  await page.getByTestId('call-row').filter({ hasText: 'L-1281' }).click();
  await evaluationCard(page).getByTestId('evaluation-start').click();
  await expect(evaluationCard(page).getByTestId('evaluation-form')).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const save = await evaluationCard(page).getByTestId('evaluation-save').boundingBox();
  expect(save && save.x >= 0 && save.x + save.width <= 360).toBe(true);
  await page.goto('/supervisor/recordings/scorecard');
  await expectRows(page.getByTestId('scorecard-row'), 6);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  expect(await findClippedBlocks(page)).toEqual([]);
});
