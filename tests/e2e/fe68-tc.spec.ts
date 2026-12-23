import { expect, test, type Page, type Response } from '@playwright/test';
import { num } from '../../src/features/adminMetrics/lib/format';
import { durationParts, numberView, rateText } from '../../src/features/telephony/lib/telephonyRules';
import type { CallReport, CallReportGroup, PhoneNumber, PhoneNumberList } from '../../src/features/telephony/model/telephonyTypes';
import { db } from '../../src/mocks/db';
import { mockRecordingRetention } from '../../src/mocks/handlers/supervisor';
import { mockCallReport, mockPhoneNumberRows, mockPhoneNumberSetting, setMockPhoneNumberReplacement } from '../../src/mocks/handlers/telephonyNumbers';
import { formatUzPhone } from '../../src/shared/lib/phone';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav } from './support/shell';

/**
 * FE-68 «Nazoratchi «Telefoniya hisoboti» va admin «Telefoniya: raqamlar va yozuv sozlamalari»» (TZ TEL-15, TEL-6):
 * TC1 (davr → javob foizi), TC2 (spam raqam → belgi), TC3 (saqlash muddati → auditda), mezon «Raqamlar API bilan bir
 * xil», rollar, bo'sh/xato holatlar, 360 px. Mock = backend BE-93/BE-52 (dev 5b740fc → 22a9115, yo'llar o'zgarmagan):
 * e2e da MSW handler'lar test jarayonida ishlaydi — `mockPhoneNumberRows()`, `mockCallReport()` va `db.userAudit` —
 * «baza». Nazoratchi — Rustam Q. (900000004), admin — Nodira K. (900000007), superadmin — Akmal S. (900000008),
 * operator — Dilnoza R. (900000003).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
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

/** Davr pilli → tayyor davr → «Qo‘llash». */
async function choosePeriod(page: Page, label: string) {
  await page.getByTestId('period-pill').click();
  await page.getByTestId('period-dialog').getByRole('menuitemradio', { name: label }).click();
  await page.getByTestId('period-dialog').getByRole('button', { name: 'Qo‘llash' }).click();
}

const reportResponse = (page: Page, from: string, to: string, groupBy: CallReportGroup) => page.waitForResponse((response) => {
  const url = new URL(response.url());
  return url.pathname.endsWith('/api/v1/calls/report') && url.searchParams.get('from') === from && url.searchParams.get('to') === to
    && url.searchParams.get('groupBy') === groupBy && response.status() === 200;
});
const dataOf = async <T,>(response: Response): Promise<T> => ((await response.json()) as { data: T }).data;
const durationText = (seconds: number | null) => {
  if (seconds === null) return '—';
  const { minutes, seconds: rest } = durationParts(seconds);
  return minutes > 0 ? `${String(minutes)} daq ${String(rest)} s` : `${String(rest)} s`;
};
const rowLabel = (groupBy: CallReportGroup, row: CallReport['rows'][number]) => {
  if (groupBy === 'NUMBER') return row.key ? formatUzPhone(row.key) : 'Raqamni provayder tanlagan';
  if (groupBy === 'DAY') return `${row.key!.slice(8, 10)}.${row.key!.slice(5, 7)}.${row.key!.slice(0, 4)}`;
  if (groupBy === 'CHANNEL') return ({ OFFICE: 'Ofis', APP_VOIP: 'Ilova orqali', APP_BRIDGE: 'Ilova · ko‘prik' } as Record<string, string>)[row.key!] ?? row.label;
  return row.label;
};
/** Taklif maydonlarisiz (hozirgi real server shakli). */
const plain = (report: CallReport) => ({ ...report, numberCheck: undefined, rows: report.rows.map((row) => ({ ...row, numberState: undefined })) });

/** Ekrandagi KPI va jadval — javob bilan bir xil. */
async function expectReport(page: Page, report: CallReport) {
  const totals = report.totals;
  await expect(page.getByTestId('tlf-kpi-calls')).toHaveText(`Qo‘ng‘iroqlar${num(totals.calls)}Mijozgacha yetgan: ${num(totals.reached)}`);
  await expect(page.getByTestId('tlf-kpi-rate')).toHaveText(`Javob foizi${rateText(totals.answerRate)}${num(totals.answered)} / ${num(totals.reached)} javob berdi`);
  await expect(page.getByTestId('tlf-kpi-duration')).toHaveText(`O‘rtacha suhbat${durationText(totals.averageDurationSeconds)}Javob berilgan qo‘ng‘iroqlar`);
  await expect(page.getByTestId('tlf-kpi-missed')).toHaveText(
    `Javobsiz${num(totals.noAnswer + totals.busy + totals.unreachable)}javob bermadi ${num(totals.noAnswer)} · band ${num(totals.busy)} · o‘chiq ${num(totals.unreachable)}`,
  );
  const rows = page.getByTestId('tlf-row');
  await expect(rows).toHaveCount(report.rows.length);
  await expect(rows.getByTestId('tlf-row-rate')).toHaveText(report.rows.map((row) => rateText(row.answerRate)));
  await expect(rows.locator('td:first-child')).toHaveText(report.rows.map((row) => rowLabel(report.groupBy, row)));
  await expect(page.getByTestId('tlf-total')).toContainText(rateText(totals.answerRate));
}

test('TC1: davr tanlandi → javob foizi: KPI va raqamlar = hisobot javobi = «baza», kesimlar', async ({ page }) => {
  const today = tashkentDate();
  await signIn(page, SUPERVISOR);
  await expect(mainNav(page).getByRole('link', { name: 'Telefoniya hisoboti' })).toBeVisible();
  const first = reportResponse(page, addDays(today, -6), today, 'NUMBER');
  await mainNav(page).getByRole('link', { name: 'Telefoniya hisoboti' }).click();
  await expect(page).toHaveURL(/\/supervisor\/telephony$/);
  const week = await dataOf<CallReport>(await first);
  expect(week.totals).toEqual(mockCallReport(addDays(today, -6), today).totals);
  await expectReport(page, week);
  await expect(page.getByTestId('period-pill')).toContainText('Oxirgi 7 kun');

  // Davr: «Oxirgi 30 kun» — so'rov yangi davr bilan, KPI va qatorlar yangi javobdan.
  const next = reportResponse(page, addDays(today, -29), today, 'NUMBER');
  await choosePeriod(page, 'Oxirgi 30 kun');
  const month = await dataOf<CallReport>(await next);
  const base = mockCallReport(addDays(today, -29), today);
  expect(month.totals).toEqual(base.totals);
  expect(month.rows.map((row) => [row.key, row.answerRate, row.calls])).toEqual(base.rows.map((row) => [row.key, row.answerRate, row.calls]));
  expect(month.totals.answerRate).not.toBe(week.totals.answerRate);
  await expectReport(page, month);
  await expect(page).toHaveURL(/davr=last30/);

  // Javob foizi chegaradan past raqam — belgi va qizil; almashtirilgan raqam — yangisi bilan.
  const low = month.rows.filter((row) => row.key && row.reached >= base.numberCheck!.minCalls && row.answered * 100 < base.numberCheck!.minAnswerPercent * row.reached);
  expect(low.length).toBeGreaterThan(0);
  for (const row of low) await expect(page.locator(`[data-testid="tlf-row"][data-key="${row.key!}"]`).getByTestId('tlf-state-low')).toBeVisible();
  await expect(page.getByTestId('tlf-state-low')).toHaveCount(low.length);
  await expect(page.getByTestId('tlf-low-legend')).toHaveText(/javob foizi 30% dan past va kamida 50 ta qo‘ng‘iroq/);
  const replaced = page.locator('[data-testid="tlf-row"][data-key="+998712000004"]');
  await expect(replaced.getByTestId('tlf-state-replaced')).toHaveText('Almashtirilgan');
  await expect(replaced).toContainText('→ +998 71 200 00 05');
  await expect(page.locator('[data-testid="tlf-row"][data-key="+998712000003"]').getByTestId('tlf-state-inactive')).toBeVisible();
  await expect(page.locator('[data-testid="tlf-row"][data-key=""]')).toContainText('Raqamni provayder tanlagan');

  // Kesimlar: kun, operator, kanal — har biri o'z javobi bilan.
  for (const [group, title] of [['DAY', 'Kunlar bo‘yicha'], ['OPERATOR', 'Operatorlar bo‘yicha'], ['CHANNEL', 'Kanallar bo‘yicha']] as const) {
    const answer = reportResponse(page, addDays(today, -29), today, group);
    await page.getByTestId(`tlf-group-${group}`).click();
    const report = await dataOf<CallReport>(await answer);
    expect(report.totals).toEqual(base.totals);
    await expect(page.getByTestId('tlf-report').getByRole('heading', { level: 2 })).toHaveText(title);
    await expectReport(page, report);
    await expect(page.getByTestId('tlf-state-missing')).toHaveCount(0);
  }
  await expect(page).toHaveURL(/kesim=kanal/);
});

test('TC1: real server shakli (taklif maydonlarisiz) — holat ustuni o‘rnida izoh, sonlar o‘sha', async ({ page }) => {
  await page.route('**/api/v1/calls/report**', async (route) => {
    const url = new URL(route.request().url());
    const report = mockCallReport(url.searchParams.get('from')!, url.searchParams.get('to')!, (url.searchParams.get('groupBy') ?? 'NUMBER') as CallReportGroup);
    await route.fulfill({ json: { statusCode: 200, message: 'OK', data: plain(report) } });
  });
  const today = tashkentDate();
  await signIn(page, SUPERVISOR);
  await page.goto('/supervisor/telephony?davr=last30');
  await expectReport(page, mockCallReport(addDays(today, -29), today));
  await expect(page.getByTestId('tlf-state-missing')).toContainText('server bu ma’lumotni hali bermaydi');
  await expect(page.getByTestId('tlf-table').getByRole('columnheader', { name: 'Holat' })).toHaveCount(0);
  await expect(page.getByTestId('tlf-state-low')).toHaveCount(0);
  await expect(page.getByTestId('tlf-low-legend')).toHaveCount(0);
});

test('Bo‘sh va xato holatlar: qo‘ng‘iroqsiz davr, server xatosi → qayta urinish', async ({ page }) => {
  const today = tashkentDate();
  await signIn(page, SUPERVISOR);
  const from = addDays(today, -200);
  const to = addDays(today, -194);
  await page.goto(`/supervisor/telephony?davr=custom&dan=${from}&gacha=${to}`);
  await expect(page.getByTestId('tlf-empty')).toContainText('Bu davrda qo‘ng‘iroq yo‘q');
  await expect(page.getByTestId('tlf-kpi-calls')).toContainText('Qo‘ng‘iroqlar0');
  await expect(page.getByTestId('tlf-kpi-rate')).toContainText('Javob foizi—');

  let failing = true;
  await page.route('**/api/v1/calls/report**', async (route) => {
    if (!failing) return route.fallback();
    return route.fulfill({ status: 500, json: { statusCode: 500, message: 'Ichki xato', errorCode: 'INTERNAL_ERROR', requestId: 'e2e-500' } });
  });
  await page.goto('/supervisor/telephony?davr=last7');
  const error = page.getByTestId('metrics-error');
  await expect(error).toBeVisible({ timeout: 20_000 });
  await expect(error).toContainText('e2e-500');
  failing = false;
  await error.getByRole('button').click();
  await expect(page.getByTestId('tlf-table')).toBeVisible();
  await expectReport(page, mockCallReport(addDays(today, -6), today));
});

/** Admin ekranidagi raqam qatorlari (tartib, javob foizi, holat). */
async function screenNumbers(page: Page) {
  const rows = page.getByTestId('tlf-number');
  return rows.evaluateAll((items) => items.map((item) => ({
    number: item.getAttribute('data-number'),
    rate: item.querySelector('[data-testid="tlf-number-rate"]')?.textContent ?? null,
    state: item.querySelector('[data-testid^="tlf-number-state-"]')?.getAttribute('data-testid')?.replace('tlf-number-state-', '') ?? null,
  })));
}
const numbersResponse = (page: Page, replaced: boolean) => page.waitForResponse((response) => {
  const url = new URL(response.url());
  return url.pathname.endsWith('/api/v1/admin/phone-numbers') && response.request().method() === 'GET' && (url.searchParams.get('replaced') === 'true') === replaced && response.status() === 200;
});

test('Mezon: raqamlar API bilan bir xil — ekran = GET /admin/phone-numbers = «baza»; almashtirilganlar ham', async ({ page }) => {
  await signIn(page, ADMIN);
  const answer = numbersResponse(page, false);
  await page.goto('/admin/settings/telephony');
  const list = await dataOf<PhoneNumberList>(await answer);
  const setting = mockPhoneNumberSetting();
  const stored = mockPhoneNumberRows().filter((row) => row.deletedAt === null && row.status !== 'REPLACED');
  expect(list.items.map((item) => [item.id, item.number, item.status, item.spam?.source ?? null])).toEqual(stored.map((row) => [row.id, row.number, row.status, row.spam?.source ?? null]));
  expect(list.usable).toBe(stored.filter((row) => row.status === 'ACTIVE' && !row.spam).length);
  const expected = (items: PhoneNumber[]) => items.map((item) => ({ number: item.number, rate: rateText(item.stats.answerRate), state: numberView(item, setting) }));
  await expect.poll(() => screenNumbers(page)).toEqual(expected(list.items));
  await expect(page.getByTestId('tlf-usable')).toHaveText(`Ishlatiladi: ${String(list.usable)} ta raqam`);
  // Holatlar: avtomatik spam (almashtirish xatosi bilan), o'chiq, chegaradan past.
  const spam = page.locator('[data-testid="tlf-number"][data-number="+998712000002"]');
  await expect(spam.getByTestId('tlf-number-state-spam')).toHaveText('Spam');
  await expect(spam).toContainText('Avtomatik: Javob foizi');
  await expect(spam).toContainText('Almashtirilmadi: Provayder javob bermadi (kutish vaqti tugadi)');
  await expect(page.locator('[data-testid="tlf-number"][data-number="+998712000003"]').getByTestId('tlf-number-state-inactive')).toHaveText('O‘chiq');
  expect(expected(list.items).some((item) => item.state === 'low')).toBe(true);
  await expect(page.getByTestId('tlf-number-state-low').first()).toHaveText('Chegaradan past');
  await expect(page.getByTestId('tlf-check-values')).toHaveText('Javob foizi chegarasi30%Davr7 kunEng kam qo‘ng‘iroq50 ta');

  // «Almashtirilganlari ham»: REPLACED qatori (menyusiz) yangi raqami bilan.
  const withReplaced = numbersResponse(page, true);
  await page.getByTestId('tlf-show-replaced').check();
  const all = await dataOf<PhoneNumberList>(await withReplaced);
  expect(all.items.map((item) => item.number)).toEqual(mockPhoneNumberRows().filter((row) => row.deletedAt === null).map((row) => row.number));
  await expect.poll(() => screenNumbers(page)).toEqual(expected(all.items));
  const replaced = page.locator('[data-testid="tlf-number"][data-number="+998712000004"]');
  await expect(replaced.getByTestId('tlf-number-state-replaced')).toHaveText('Almashtirilgan');
  await expect(replaced).toContainText('→ +998 71 200 00 05');
  await expect(replaced.getByTestId('tlf-row-menu')).toHaveCount(0);

  // Tarix: kunlik tekshiruv (tizim) va admin amallari audit jurnalidan.
  const history = page.getByTestId('tlf-history');
  await expect(history).toContainText('Raqam almashtirildi · +998 71 200 00 04 → +998 71 200 00 05');
  await expect(history).toContainText('Almashtirilmadi · +998 71 200 00 02');
  await expect(history).toContainText('Raqam o‘chirib qo‘yildi · +998 71 200 00 03');
  await expect(history).toContainText('Nodira K. · Provayder shartnomasi tugadi');
});

test('TC2: spam raqam → belgi: admin belgiladi → ekran, API, «baza», audit, nazoratchi hisoboti', async ({ page, browser }) => {
  await signIn(page, ADMIN);
  await page.goto('/admin/settings/telephony');
  const row = page.locator('[data-testid="tlf-number"][data-number="+998712000001"]');
  await expect(row.getByTestId('tlf-number-state-active')).toBeVisible();
  await row.getByTestId('tlf-row-menu').click();
  await page.getByRole('menuitem', { name: 'Spam deb belgilash' }).click();
  const dialog = page.getByTestId('tlf-spam-dialog');
  await expect(dialog).toContainText('+998 71 200 00 01 yangi qo‘ng‘iroqlarda ishlatilmaydi.');
  await expect(dialog).toContainText('Kunlik tekshiruv uni provayderda almashtiradi.');
  // Sabab 3 belgidan kam — yuborilmaydi.
  await dialog.getByLabel('Sabab (ixtiyoriy)').fill('ab');
  await dialog.getByRole('button', { name: 'Spam deb belgilash' }).click();
  await expect(dialog).toContainText('Sabab kamida 3 belgi');
  expect(mockPhoneNumberRows().find((item) => item.id === '2')?.spam).toBeNull();

  await dialog.getByLabel('Sabab (ixtiyoriy)').fill('Mijozlar spam deb shikoyat qildi');
  const patch = page.waitForResponse((response) => response.url().endsWith('/api/v1/admin/phone-numbers/2') && response.request().method() === 'PATCH');
  await dialog.getByRole('button', { name: 'Spam deb belgilash' }).click();
  const saved = await patch;
  expect(saved.request().postDataJSON()).toEqual({ spam: true, reason: 'Mijozlar spam deb shikoyat qildi' });
  const dto = await dataOf<PhoneNumber>(saved);
  expect(dto).toMatchObject({ id: '2', usable: false, spam: { source: 'ADMIN', reason: 'Mijozlar spam deb shikoyat qildi' } });
  await expect(dialog).toBeHidden();
  await expect(page.getByText('+998 71 200 00 01 spam deb belgilandi.')).toBeVisible();
  // Ekran: belgi va sabab; «baza»: spam_at, manba ADMIN; audit: kim, oldin/keyin, sabab.
  await expect(row.getByTestId('tlf-number-state-spam')).toHaveText('Spam');
  await expect(row).toContainText('Admin: Mijozlar spam deb shikoyat qildi');
  const stored = mockPhoneNumberRows().find((item) => item.id === '2')!;
  expect(stored.spam).toMatchObject({ source: 'ADMIN', reason: 'Mijozlar spam deb shikoyat qildi' });
  expect(new Date(stored.spam!.at).toISOString()).toBe(dto.spam!.at);
  const audit = db.userAudit.find((entry) => entry.action === 'telephony.number.update' && entry.entityId === '2');
  expect(audit).toMatchObject({
    actorId: 'U-0007', entityType: 'PhoneNumber',
    meta: { before: { number: '+998712000001', spam: null }, after: { number: '+998712000001', spam: { source: 'ADMIN', reason: 'Mijozlar spam deb shikoyat qildi' } }, reason: 'Mijozlar spam deb shikoyat qildi' },
  });
  await expect(page.getByTestId('tlf-history-item').first()).toContainText('Spam deb belgilandi · +998 71 200 00 01');
  await expect(page.getByTestId('tlf-history-item').first()).toContainText('Nodira K. · Mijozlar spam deb shikoyat qildi');

  // Nazoratchi hisobotida ham shu raqam — «Spam».
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const supervisor = await context.newPage();
  try {
    await signIn(supervisor, SUPERVISOR);
    await supervisor.goto('/supervisor/telephony');
    await expect(supervisor.locator('[data-testid="tlf-row"][data-key="+998712000001"]').getByTestId('tlf-state-spam')).toHaveText('Spam');
  } finally {
    await context.close();
  }

  // Belgini olish — yana navbatda.
  await row.getByTestId('tlf-row-menu').click();
  await page.getByRole('menuitem', { name: 'Spam belgisini olish' }).click();
  await page.getByTestId('tlf-unspam-dialog').getByRole('button', { name: 'Belgini olish' }).click();
  await expect(row.getByTestId('tlf-number-state-active')).toBeVisible();
  expect(mockPhoneNumberRows().find((item) => item.id === '2')?.spam).toBeNull();
  await expect(page.getByTestId('tlf-history-item').first()).toContainText('Spam belgisi olindi · +998 71 200 00 01');
});

test('Raqam qo‘shish, takror (409), almashtirish, o‘chirib qo‘yish va olib tashlash; almashtirish ulanmagan izohi', async ({ page }) => {
  setMockPhoneNumberReplacement(false);
  await signIn(page, ADMIN);
  await page.goto('/admin/settings/telephony');
  await expect(page.getByTestId('tlf-no-replacement')).toContainText('Avtomatik almashtirish hali ulanmagan');

  // Qo'shish: to'liq bo'lmagan raqam — xato; keyin to'g'risi.
  await page.getByTestId('tlf-add').click();
  const add = page.getByTestId('tlf-add-dialog');
  await add.getByLabel('Raqam', { exact: true }).fill('71200');
  await add.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(add).toContainText('Raqamni to‘liq kiriting: 9 ta raqam');
  await add.getByLabel('Raqam', { exact: true }).fill('712000009');
  await add.getByLabel('Provayder (ixtiyoriy)').fill('UMS');
  const posted = page.waitForResponse((response) => response.url().endsWith('/api/v1/admin/phone-numbers') && response.request().method() === 'POST');
  await add.getByRole('button', { name: 'Qo‘shish' }).click();
  expect((await posted).request().postDataJSON()).toEqual({ number: '+998712000009', provider: 'UMS' });
  await expect(add).toBeHidden();
  const added = page.locator('[data-testid="tlf-number"][data-number="+998712000009"]');
  await expect(added).toContainText('UMS');
  await expect(added.getByTestId('tlf-number-state-active')).toBeVisible();
  expect(mockPhoneNumberRows().find((row) => row.number === '+998712000009')).toMatchObject({ status: 'ACTIVE', provider: 'UMS', deletedAt: null });
  expect(db.userAudit.find((entry) => entry.action === 'telephony.number.add' && entry.actorId === 'U-0007' && (entry.meta.after as { number?: string }).number === '+998712000009')).toBeTruthy();

  // Takror — 409, oyna ochiq qoladi.
  await page.getByTestId('tlf-add').click();
  await add.getByLabel('Raqam', { exact: true }).fill('712000009');
  await add.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(add.getByTestId('tlf-dialog-error')).toHaveText('Bu raqam to‘plamda bor');
  await add.getByRole('button', { name: 'Bekor qilish' }).click();

  // Almashtirish: yangi raqam qo'shiladi, eskisi olib tashlanadi.
  const old = page.locator('[data-testid="tlf-number"][data-number="+998712000006"]');
  await old.getByTestId('tlf-row-menu').click();
  await page.getByRole('menuitem', { name: 'Almashtirish' }).click();
  const replace = page.getByTestId('tlf-replace-dialog');
  await replace.getByLabel('Yangi raqam').fill('712000008');
  await replace.getByRole('button', { name: 'Almashtirish' }).click();
  await expect(page.getByText('+998 71 200 00 06 → +998 71 200 00 08. Eski raqam to‘plamdan olib tashlandi.')).toBeVisible();
  await expect(old).toHaveCount(0);
  await expect(page.locator('[data-testid="tlf-number"][data-number="+998712000008"]')).toBeVisible();
  expect(mockPhoneNumberRows().find((row) => row.number === '+998712000006')?.deletedAt).not.toBeNull();
  expect(db.userAudit.filter((entry) => entry.action === 'telephony.number.delete' && entry.entityId === '7')).toHaveLength(1);

  // O'chirib qo'yish va olib tashlash.
  const off = page.locator('[data-testid="tlf-number"][data-number="+998712000001"]');
  await off.getByTestId('tlf-row-menu').click();
  await page.getByRole('menuitem', { name: 'O‘chirib qo‘yish' }).click();
  await page.getByTestId('tlf-disable-dialog').getByRole('button', { name: 'O‘chirib qo‘yish' }).click();
  await expect(off.getByTestId('tlf-number-state-inactive')).toBeVisible();
  expect(mockPhoneNumberRows().find((row) => row.id === '2')?.status).toBe('INACTIVE');
  await off.getByTestId('tlf-row-menu').click();
  await page.getByRole('menuitem', { name: 'To‘plamdan olib tashlash' }).click();
  await page.getByTestId('tlf-delete-dialog').getByRole('button', { name: 'Olib tashlash' }).click();
  await expect(off).toHaveCount(0);
  expect(mockPhoneNumberRows().find((row) => row.id === '2')?.deletedAt).not.toBeNull();
  await expect(page.getByTestId('tlf-history-item').first()).toContainText('Raqam olib tashlandi · +998 71 200 00 01');
});

test('TC3: superadmin saqlash muddatini o‘zgartirdi → ekran, API, «baza» va auditda; tekshiruv chegarasi ham', async ({ page }) => {
  const before = mockRecordingRetention().retentionDays;
  const after = before + 30;
  await signIn(page, SUPERADMIN);
  await page.goto('/admin/settings/telephony');
  await expect(page.getByTestId('tlf-retention-days')).toHaveText(`${String(before)} kun`);
  await page.getByTestId('tlf-retention-edit').click();
  const field = page.getByTestId('tlf-retention-card').getByLabel('Saqlash muddati');
  await field.fill('0');
  await expect(page.getByTestId('tlf-retention-card')).toContainText('1–3650 oralig‘ida butun son');
  await expect(page.getByTestId('tlf-retention-save')).toBeDisabled();
  await field.fill(String(after));
  await page.getByTestId('tlf-retention-save').click();
  const confirm = page.getByTestId('tlf-retention-confirm');
  await expect(confirm).toContainText(`${String(before)} kun → ${String(after)} kun`);
  const put = page.waitForResponse((response) => response.url().endsWith('/api/v1/calls/recording-retention') && response.request().method() === 'PUT');
  await confirm.getByRole('button', { name: 'Saqlash' }).click();
  const saved = await put;
  expect(saved.request().postDataJSON()).toEqual({ retentionDays: after });
  expect(await dataOf<{ retentionDays: number }>(saved)).toMatchObject({ retentionDays: after, disputeKeepDays: 365 });
  await expect(page.getByText(`Yangi yozuvlar ${String(after)} kun saqlanadi.`)).toBeVisible();
  await expect(page.getByTestId('tlf-retention-days')).toHaveText(`${String(after)} kun`);
  expect(mockRecordingRetention()).toMatchObject({ retentionDays: after, updatedBy: 'U-0008' });
  const audit = db.userAudit.filter((entry) => entry.action === 'call.recording.retention.update');
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ actorId: 'U-0008', entityType: 'Call', entityId: 'retention', meta: { before, after } });
  const latest = page.getByTestId('tlf-history-item').first();
  await expect(latest).toContainText('Saqlash muddati o‘zgardi');
  await expect(latest).toContainText(`Akmal S. · Saqlash muddati: ${String(before)} kun → ${String(after)} kun`);
  await expect(page.getByTestId('settings-nav')).toContainText('Saqlash muddati o‘zgardi');

  // Javob foizi tekshiruvi: 95% — chegaradan tashqari; 35% — saqlanadi va auditga yoziladi.
  await page.getByTestId('tlf-check-edit').click();
  const percent = page.getByTestId('tlf-check-card').getByLabel('Javob foizi chegarasi');
  await percent.fill('95');
  await expect(page.getByTestId('tlf-check-card')).toContainText('0–90 oralig‘ida butun son');
  await expect(page.getByTestId('tlf-check-save')).toBeDisabled();
  await percent.fill('35');
  await page.getByTestId('tlf-check-save').click();
  await expect(page.getByTestId('tlf-check-confirm')).toContainText('30% → 35%');
  await page.getByTestId('tlf-check-confirm').getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByTestId('tlf-check-minAnswerPercent')).toHaveText('35%');
  expect(mockPhoneNumberSetting()).toMatchObject({ minAnswerPercent: 35, windowDays: 7, minCalls: 50, updatedBy: 'U-0008' });
  expect(db.userAudit.find((entry) => entry.action === 'telephony.number.settings.update')).toMatchObject({
    actorId: 'U-0008', entityId: 'settings', meta: { before: { minAnswerPercent: 30 }, after: { minAnswerPercent: 35 } },
  });
  await expect(page.getByTestId('tlf-history-item').first()).toContainText('Javob foizi chegarasi: 30% → 35%');
});

test('Rollar: admin — tekshiruv va muddat faqat ko‘radi (server ham 403); nazoratchi va operator — yopiq', async ({ page, browser }) => {
  await signIn(page, ADMIN);
  await page.goto('/admin/settings/telephony');
  await expect(page.getByTestId('tlf-check-read-only')).toHaveText('Faqat superadmin o‘zgartiradi');
  await expect(page.getByTestId('tlf-retention-read-only')).toHaveText('Faqat superadmin o‘zgartiradi');
  await expect(page.getByTestId('tlf-check-edit')).toHaveCount(0);
  await expect(page.getByTestId('tlf-retention-edit')).toHaveCount(0);
  await expect(page.getByTestId('tlf-add')).toBeVisible();
  const status = (path: string, method: string, body?: unknown) => page.evaluate(async ({ path: url, method: verb, body: data }) => (await fetch(`/api/v1${url}`, {
    method: verb, credentials: 'include', headers: { 'content-type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data),
  })).status, { path, method, body });
  expect(await status('/calls/recording-retention', 'PUT', { retentionDays: 120 })).toBe(403);
  expect(await status('/admin/settings/phone-numbers', 'PUT', { minAnswerPercent: 35, windowDays: 7, minCalls: 50 })).toBe(403);
  expect(mockRecordingRetention().updatedBy).toBeNull();
  await page.goto('/supervisor/telephony');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();

  for (const [phone, path] of [[SUPERVISOR, '/admin/settings/telephony'], [OPERATOR, '/supervisor/telephony']] as const) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await installMockApi(context, { reset: false });
    const other = await context.newPage();
    try {
      await signIn(other, phone);
      await other.goto(path);
      await expect(other.getByTestId('forbidden-page')).toBeVisible();
      const code = await other.evaluate(async () => (await fetch('/api/v1/admin/phone-numbers', { credentials: 'include' })).status);
      expect(code).toBe(403);
      if (phone === OPERATOR) expect(await other.evaluate(async () => (await fetch('/api/v1/calls/report', { credentials: 'include' })).status)).toBe(403);
    } finally {
      await context.close();
    }
  }
});

test.describe('360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  const overflow = (page: Page) => page.evaluate(() => {
    const root = document.documentElement;
    const wide = [...document.querySelectorAll('main *')].filter((node) => node.getBoundingClientRect().right > window.innerWidth + 1 && !node.closest('[class*="tableWrap"]'));
    return { page: root.scrollWidth - window.innerWidth, wide: wide.length };
  });

  test('nazoratchi hisoboti va admin sozlamasi — gorizontal aylanish yo‘q, kartalar', async ({ page }) => {
    const today = tashkentDate();
    await signIn(page, SUPERVISOR);
    await page.goto('/supervisor/telephony?davr=last30');
    await expect(page.getByTestId('tlf-rows')).toBeVisible();
    await expect(page.getByTestId('tlf-row')).toHaveCount(mockCallReport(addDays(today, -29), today).rows.length);
    await expect(page.getByTestId('tlf-row').first().getByTestId('tlf-row-rate')).toBeVisible();
    expect(await overflow(page)).toEqual({ page: 0, wide: 0 });

    await page.context().clearCookies();
    await page.evaluate(() => sessionStorage.clear());
    await signIn(page, SUPERADMIN);
    await page.goto('/admin/settings/telephony');
    await expect(page.getByTestId('tlf-numbers').getByTestId('tlf-number')).toHaveCount(mockPhoneNumberRows().filter((row) => row.deletedAt === null && row.status !== 'REPLACED').length);
    await page.getByTestId('tlf-retention-edit').click();
    await expect(page.getByTestId('tlf-retention-card').getByLabel('Saqlash muddati')).toBeVisible();
    expect(await overflow(page)).toEqual({ page: 0, wide: 0 });
  });
});
