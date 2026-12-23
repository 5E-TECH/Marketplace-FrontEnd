import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test';
import type { ShiftDay, ShiftReport } from '../../src/features/shifts/model/shiftTypes';
import { hoursText } from '../../src/features/shifts/lib/shiftWeek';
import { shortPersonName } from '../../src/shared/lib/personName';
import { translate } from '../../src/shared/i18n/useTranslation';
import { setMockRemoteAllowed } from '../../src/mocks/remoteWork';
import { setMockOperatorPhone } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';
import { logoutViaUserMenu, mainNav } from './support/shell';

/**
 * FE-63 (OPR-9; sahifalar №111 `operator-smenam`, №131 `nazoratchi-smena`): nazoratchi «Operatorlar → Smena» — haftalik
 * jadval va davomat (kechikish, tanaffus, CSV), operator «Smenam». Backend BE-88 mocki: `POST/PATCH/DELETE
 * /supervisor/shifts`, `GET /supervisor/shifts/report(/csv)`, `GET /operator/shifts/report`. Soat — 16.12.2026
 * (chorshanba) 12:00 Toshkent (`fixClock`). Mock jamoasi T-1: nazoratchi Rustam Q. (U-0004), operator Dilnoza R.
 * (U-0003, smenasi 12:00–21:00). Kechikish chegarasi — lid sozlamasi `late_threshold_minutes` (sukut 10).
 */
fixClock();
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
});

const SUPERVISOR = '900000004';
const OPERATOR = '900000003';
const SUPERADMIN = '900000008';
const TODAY = '2026-12-16';
const mins = (value: number) => hoursText((key, params) => translate('uz', key, params), value);

async function signIn(page: Page, phone: string) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockShifts', value, url: test.info().project.use.baseURL }]);
}

/** Javob tanasi (`{ statusCode, data }` konverti ochiladi). */
async function json<T>(response: Promise<Response>): Promise<T> {
  const body = (await (await response).json()) as { data?: T };
  return body.data as T;
}
const reportResponse = (page: Page) => page.waitForResponse((response) => response.url().includes('/api/v1/supervisor/shifts/report?') && response.request().method() === 'GET');
const ownResponse = (page: Page, from: string) => page.waitForResponse((response) => response.url().includes(`/api/v1/operator/shifts/report?from=${from}`) && response.request().method() === 'GET');
const cell = (page: Page, operatorId: string, date: string) => page.getByTestId(`shift-cell-${operatorId}-${date}`);
const dialog = (page: Page) => page.getByTestId('shift-dialog');
const items = (report: ShiftReport): ShiftDay[] => report.operators.flatMap((summary) => summary.items);
const sum = (report: ShiftReport, key: 'lateCount' | 'shifts' | 'breakCount' | 'absentCount') => report.operators.reduce((total, item) => total + item[key], 0);

const clockMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

/** Vaqt tanlagichi (antd Select, 15 daqiqa qadam, ro'yxat virtual): ochiladi, joriy qiymatdan strelkalar bilan, Enter. */
async function pickTime(page: Page, label: string, from: string, to: string) {
  await dialog(page).getByLabel(label).click();
  const steps = (clockMinutes(to) - clockMinutes(from)) / 15;
  for (let index = 0; index < Math.abs(steps); index += 1) await page.keyboard.press(steps > 0 ? 'ArrowDown' : 'ArrowUp');
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByLabel(label).locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " ant-select ")][1]')).toContainText(to);
}

async function openSchedule(page: Page, search = '') {
  await signIn(page, SUPERVISOR);
  await page.goto(`/supervisor/operators?tab=shift${search}`);
  await expect(page.getByTestId('shift-schedule')).toBeVisible();
}

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('TC1 Nazoratchi haftalik jadval tuzdi → operator «Smenam» da ko‘rdi', async ({ page }) => {
  await openSchedule(page);
  const tabs = page.getByRole('tablist', { name: 'Operatorlar bo‘limi' });
  await expect(tabs.getByRole('tab', { name: 'Smena' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('shift-view').getByRole('radio', { name: 'Haftalik jadval' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('shift-week')).toHaveText('14.12–20.12.2026');
  // Jamoa — real `GET /supervisor/team` dan (12 faol, bloklangan Kamron D. jadvalda yo'q).
  await expect(page.getByTestId('shift-schedule').locator('tbody tr')).toHaveCount(12);
  await expect(page.getByTestId('shift-row-U-1078')).toHaveCount(0);
  await expect(cell(page, 'U-0003', TODAY)).toHaveText('12:00–21:009 soat');
  // O'tgan kun ham tahrirlanadi (backend ruxsat beradi) — oynada ogohlantirish.
  await expect(cell(page, 'U-0003', '2026-12-15')).toBeEnabled();
  await expect(cell(page, 'U-0003', '2026-12-15')).toHaveAttribute('data-past', 'true');

  // Keyingi hafta — hali bo'sh; dushanbadan «du–ju ga ham» bilan 09:00–18:00 va izoh.
  await page.getByTestId('shift-week-next').click();
  await expect(page).toHaveURL(/hafta=2026-12-21/);
  await expect(page.getByTestId('shift-week')).toHaveText('21.12–27.12.2026');
  await expect(cell(page, 'U-0003', '2026-12-21')).toHaveText('Dam olish');
  await cell(page, 'U-0003', '2026-12-21').click();
  await expect(dialog(page)).toContainText('Smena: Dilnoza R.');
  await expect(dialog(page)).toContainText('Dushanba, 21.12.2026');
  // Noto'g'ri smena (30 daqiqa) — saqlanmaydi; tugash boshlanishdan oldin — tungi smena (ertasi kuni).
  await pickTime(page, 'Tugash', '18:00', '09:30');
  await expect(dialog(page).getByTestId('shift-dialog-problem')).toHaveText('Smena 1 soatdan 16 soatgacha bo‘ladi.');
  await expect(dialog(page).getByRole('button', { name: /Saqlash/ })).toBeDisabled();
  await pickTime(page, 'Tugash', '09:30', '06:00');
  await pickTime(page, 'Boshlanish', '09:00', '22:00');
  await expect(dialog(page).getByTestId('shift-dialog-summary')).toHaveText('Smena uzunligi: 8 soat · tungi smena, ertasi kuni 06:00 da tugaydi');
  await dialog(page).getByRole('button', { name: '09:00–18:00' }).click();
  await expect(dialog(page).getByTestId('shift-dialog-summary')).toHaveText('Smena uzunligi: 9 soat');
  await dialog(page).getByTestId('shift-dialog-comment').fill('Yangi jadval');
  await dialog(page).getByTestId('shift-dialog-weekdays').check();
  const posts: string[] = [];
  page.on('request', (request) => { if (request.method() === 'POST' && request.url().endsWith('/api/v1/supervisor/shifts')) posts.push(request.postData() ?? ''); });
  await dialog(page).getByRole('button', { name: /Saqlash/ }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('shift-saved')).toHaveText('Jadval saqlandi: 5 ta yangi, 0 ta o‘zgardi, 0 ta olib tashlandi.');
  expect(posts.map((body) => JSON.parse(body) as Record<string, string>)).toEqual(
    ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((date) => ({ operatorId: 'U-0003', date, start: '09:00', end: '18:00', comment: 'Yangi jadval' })),
  );
  for (const date of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']) {
    await expect(cell(page, 'U-0003', date)).toHaveText('09:00–18:009 soat');
    await expect(cell(page, 'U-0003', date)).toHaveAttribute('title', 'Yangi jadval');
  }
  await expect(cell(page, 'U-0003', '2026-12-26')).toHaveText('Dam olish');
  await expect(page.getByTestId('shift-row-U-0003').locator('td').last()).toHaveText('45 soat');

  // Operator: menyuda «Smenam» — «Statistikam» dan oldin; keyingi hafta jadvali — o'sha smenalar (UI = API).
  await logoutViaUserMenu(page);
  await signIn(page, OPERATOR);
  await expect(mainNav(page).getByRole('link')).toHaveText(['Ish joyi', 'Rejalashtirilgan qo‘ng‘iroqlar', 'Mening qo‘ng‘iroqlarim', 'Mening buyurtmalarim', 'Smenam', 'Statistikam']);
  await mainNav(page).getByRole('link', { name: 'Smenam' }).click();
  await expect(page).toHaveURL(/\/operator\/shift$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Smenam');
  const next = ownResponse(page, '2026-12-21');
  await page.getByTestId('my-week-next').click();
  const week = await json<ShiftReport>(next);
  const own = items(week);
  expect(own.map((item) => [item.date, item.start, item.end, item.status, item.comment])).toEqual(
    ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((date) => [date, '09:00', '18:00', 'PLANNED', 'Yangi jadval']),
  );
  await expect(page.getByTestId('operator-week-table').locator('tbody tr')).toHaveCount(7);
  for (const item of own) {
    const row = page.getByTestId(`my-day-${item.date}`);
    await expect(row).toContainText(`${item.start}–${item.end}Yangi jadval`);
    await expect(row).toContainText('Boshlanmagan');
  }
  await expect(page.getByTestId('my-day-2026-12-26')).toContainText('Dam olish');
  await expect(page.getByTestId('operator-week-total')).toHaveText(`Jami5 smena0 keldi——${mins(0)} / ${mins(5 * 540)}`);
});

test('TC2 Kechikkanlar ro‘yxati (davomat, bugun 12:00) — sonlar server javobi bilan bir xil; hafta va CSV', async ({ page }) => {
  await signIn(page, SUPERVISOR);
  const response = reportResponse(page);
  await page.goto('/supervisor/operators?tab=shift&view=attendance');
  const data = await json<ShiftReport>(response);
  await expect(page.getByTestId('shift-view').getByRole('radio', { name: 'Davomat' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('attendance-threshold')).toHaveText(`kechikish chegarasi — ${data.lateThresholdMinutes} daqiqa`);
  expect(data.lateThresholdMinutes).toBe(10);
  await expect(page.getByTestId('kpi-late')).toContainText(`Kechikdi${sum(data, 'lateCount')}`);
  await expect(page.getByTestId('kpi-shifts')).toContainText(`Smenalar${sum(data, 'shifts')}`);
  await expect(page.getByTestId('kpi-break')).toContainText(`Tanaffuslar${sum(data, 'breakCount')}`);

  const late = items(data).filter((item) => item.late).sort((a, b) => b.lateMinutes - a.lateMinutes);
  // Mock namunasi: Zarina H. 26, Jamshid E. 17, Umida S. 12 daqiqa; Lola A. aynan 10 va Feruza Y. 3 — chegara ichida.
  expect(late.map((item) => [item.operatorId, item.lateMinutes])).toEqual([['U-1060', 26], ['U-1053', 17], ['U-1061', 12]]);
  await expect(page.getByTestId('attendance-row-U-1054-2026-12-16').getByTestId('attendance-status')).toHaveText('O‘z vaqtida');
  await expect(page.getByTestId('attendance-row-U-0003-2026-12-16').getByTestId('attendance-status')).toHaveText('Hali kelmadi');
  await expect(page.getByTestId('attendance-filter-late')).toContainText(`Kechikkanlar${late.length}`);
  await page.getByTestId('attendance-filter-late').click();
  await expect(page).toHaveURL(/holat=late/);
  const rows = page.getByTestId('attendance-table').locator('tbody tr');
  await expect(rows).toHaveCount(late.length);
  for (const [index, item] of late.entries()) {
    await expect(rows.nth(index)).toContainText(shortPersonName(item.operatorName ?? ''));
    await expect(rows.nth(index).getByTestId('attendance-late')).toHaveText(`${mins(item.lateMinutes)}chegara ${item.lateThresholdMinutes} daq`);
    await expect(rows.nth(index).getByTestId('attendance-status')).toHaveText('Kechikdi');
  }
  await expect(rows.first()).toContainText('Zarina H.');
  await expect(rows.first().getByTestId('attendance-arrived')).toHaveText('09:26');

  // Hafta: operatorlar jami (serverning `operators`), tanaffus filtri, CSV — server fayli (BOM, «;», CRLF).
  const weekResponse = reportResponse(page);
  await page.goto('/supervisor/operators?tab=shift&view=attendance&davr=last7');
  const week = await json<ShiftReport>(weekResponse);
  expect(week.from).toBe('2026-12-10');
  const summary = page.getByTestId('attendance-summary');
  await expect(summary.locator('tbody tr')).toHaveCount(week.operators.length + 1);
  const arrived = items(week).filter((item) => item.arrivedAt).length;
  await expect(page.getByTestId('attendance-summary-total')).toContainText(`Jami${sum(week, 'shifts')}${arrived}`);
  const zarinaWeek = week.operators.find((item) => item.operatorId === 'U-1060');
  await expect(page.getByTestId('attendance-summary-U-1060')).toContainText(`${zarinaWeek?.shifts}`);
  await page.getByTestId('attendance-filter-breaks').click();
  const withBreaks = items(week).filter((item) => item.breakCount > 0);
  await expect(page.getByTestId('attendance-table').locator('tbody tr')).toHaveCount(withBreaks.length);
  const top = [...withBreaks].sort((a, b) => b.breakMinutes - a.breakMinutes)[0];
  await expect(page.getByTestId('attendance-table').locator('tbody tr').first().getByTestId('attendance-break')).toHaveText(`${mins(top.breakMinutes)}${top.breakCount} marta`);
  await page.getByTestId('attendance-filter-absent').click();
  await expect(page.getByTestId('attendance-filter-absent')).toContainText(`Kelmadi${sum(week, 'absentCount')}`);

  await page.getByTestId('attendance-export').click();
  const exportDialog = page.getByTestId('attendance-export-dialog');
  await expect(exportDialog.getByTestId('attendance-export-rows')).toHaveText(`Smenalar bo‘yicha: ${items(week).length} qator va har operatorga «Jami» qatori`);
  const download = page.waitForEvent('download');
  const csvRequest = page.waitForRequest((request) => request.url().includes('/api/v1/supervisor/shifts/report/csv?from=2026-12-10&to=2026-12-16'));
  await exportDialog.getByRole('button', { name: 'Yuklab olish' }).click();
  expect((await csvRequest).headers()['x-requested-with']).toBe('XMLHttpRequest');
  const file = await download;
  expect(file.suggestedFilename()).toBe('operator-shifts_2026-12-10_2026-12-16.csv');
  await expect(exportDialog).toHaveCount(0);
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv.startsWith('\uFEFF')).toBe(true);
  const lines = csv.slice(1).split('\r\n');
  expect(lines[0]).toBe('Operator ID;Operator;Sana;Smena boshi;Smena oxiri;Holat;Kelish;Chegara, daq;Kechikish, daq;Kelmadi;Tanaffuslar;Tanaffus, daq;Ishda, daq');
  expect(lines).toHaveLength(items(week).length + week.operators.length + 2);
  expect(lines.at(-1)).toBe('');
  const zarina = items(week).find((item) => item.operatorId === 'U-1060' && item.date === TODAY) as ShiftDay;
  expect(lines).toContain(`U-1060;Zarina Hamidova;${TODAY};09:00;18:00;Davom etmoqda;09:26;10;26;;${zarina.breakCount};${zarina.breakMinutes};${zarina.onlineMinutes}`);
  expect(lines).toContain(`U-1060;Jami;${zarinaWeek?.shifts} smena;;;;;;${zarinaWeek?.lateMinutes};${zarinaWeek?.absentCount};${zarinaWeek?.breakCount};${zarinaWeek?.breakMinutes};${zarinaWeek?.onlineMinutes}`);
});

test('TC3 Operator smenadan kech kirdi → davomatda kechikish', async ({ page }) => {
  // Nazoratchi Dilnozaning bugungi smenasini 11:30 ga qo'ydi — 12:00 da hali kelmagan: «Hali kelmadi».
  await openSchedule(page);
  await cell(page, 'U-0003', TODAY).click();
  await pickTime(page, 'Boshlanish', '12:00', '11:30');
  await pickTime(page, 'Tugash', '21:00', '20:30');
  const patch = page.waitForRequest((request) => request.method() === 'PATCH' && request.url().includes('/api/v1/supervisor/shifts/'));
  await dialog(page).getByRole('button', { name: /Saqlash/ }).click();
  expect(JSON.parse((await patch).postData() ?? '{}')).toEqual({ start: '11:30', end: '20:30' });
  await expect(cell(page, 'U-0003', TODAY)).toHaveText('11:30–20:309 soat');
  await expect(page.getByTestId('shift-saved')).toHaveText('Jadval saqlandi: 0 ta yangi, 1 ta o‘zgardi, 0 ta olib tashlandi.');
  const before = reportResponse(page);
  await page.getByTestId('shift-view').getByRole('radio', { name: 'Davomat' }).click();
  const missing = items(await json<ShiftReport>(before)).find((item) => item.operatorId === 'U-0003') as ShiftDay;
  expect(missing).toMatchObject({ status: 'ACTIVE', arrivedAt: null, late: false });
  const row = page.getByTestId(`attendance-row-U-0003-${TODAY}`);
  await expect(row.getByTestId('attendance-status')).toHaveText('Hali kelmadi');
  await expect(row.getByTestId('attendance-late')).toHaveText('—');

  // Operator «Smenam»: hali kelmagan; ish joyida «Onlayn» → keldi, kechikish qayd etildi.
  await logoutViaUserMenu(page);
  await signIn(page, OPERATOR);
  const first = ownResponse(page, '2026-12-15');
  await page.goto('/operator/shift');
  await json<ShiftReport>(first);
  await expect(page.getByTestId('operator-shift-status')).toContainText('Hali kelmadi');
  await expect(page.getByTestId('operator-shift-status')).toContainText('Smena 11:30 da boshlangan — siz hali «Onlayn» bo‘lmadingiz.');
  await expect(page.getByTestId('my-shift')).toContainText('11:30–20:30');
  await expect(page.getByTestId('my-late')).toContainText('10 daqiqagacha hisoblanmaydi');
  const after = page.waitForResponse((response) => response.url().includes('/api/v1/operator/shifts/report?from=2026-12-15&to=2026-12-16') && response.request().method() === 'GET');
  await page.getByRole('radio', { name: 'Onlayn' }).click();
  await expect(page.getByRole('radio', { name: 'Onlayn' })).toHaveAttribute('aria-checked', 'true');
  const late = items(await json<ShiftReport>(after)).find((item) => item.date === TODAY) as ShiftDay;
  expect(late).toMatchObject({ late: true, lateMinutes: 30, lateThresholdMinutes: 10 });
  await expect(page.getByTestId('operator-shift-status')).toContainText(`— ${mins(late.lateMinutes)} kechikdingiz.`);
  await expect(page.getByTestId('my-late')).toContainText(mins(late.lateMinutes));
  await expect(page.getByTestId('my-in')).toContainText(/12:0\d/);

  // Nazoratchi davomatida — «Kechikdi», «Kechikkanlar» ro'yxatida.
  await logoutViaUserMenu(page);
  await signIn(page, SUPERVISOR);
  const result = reportResponse(page);
  await page.goto('/supervisor/operators?tab=shift&view=attendance&holat=late');
  const day = items(await json<ShiftReport>(result)).find((item) => item.operatorId === 'U-0003') as ShiftDay;
  expect(day).toMatchObject({ late: true, lateMinutes: late.lateMinutes });
  const lateRow = page.getByTestId(`attendance-row-U-0003-${TODAY}`);
  await expect(lateRow.getByTestId('attendance-status')).toHaveText('Kechikdi');
  await expect(lateRow.getByTestId('attendance-late')).toHaveText(`${mins(day.lateMinutes)}chegara 10 daq`);
  await expect(lateRow.getByTestId('attendance-arrived')).toHaveText(/^12:0\d$/);
});

test('backend rad etdi (409): vaqt kesishsa oynada server sababi; o‘tgan kun — ogohlantirish', async ({ page }) => {
  await openSchedule(page);
  // 15.12 (o'tgan kun) 12:00–21:00 → 22:00–13:00 (tungi): 16.12 dagi 12:00 smenasi bilan kesishadi.
  await cell(page, 'U-0003', '2026-12-15').click();
  await expect(dialog(page).getByTestId('shift-dialog-past')).toHaveText('Bu kun o‘tib ketgan — o‘zgarish shu kun davomatini qayta hisoblaydi.');
  await pickTime(page, 'Boshlanish', '12:00', '22:00');
  await pickTime(page, 'Tugash', '21:00', '13:00');
  await dialog(page).getByRole('button', { name: /Saqlash/ }).click();
  await expect(dialog(page).getByTestId('shift-dialog-error')).toHaveText('Smena shu operatorning 2026-12-16 kungi smenasi bilan vaqt bo‘yicha kesishadi');
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(cell(page, 'U-0003', '2026-12-15')).toHaveText('12:00–21:009 soat');
});

test('kechikish chegarasi: superadmin «Lid qoidalari» da 15 qildi → nazoratchi davomatida yangi chegara', async ({ page }) => {
  await signIn(page, SUPERADMIN);
  await page.goto('/admin/settings/lead-rules');
  const rule = page.getByTestId('lead-rule-late');
  await expect(rule).toContainText('Operator smenaga kechikdi');
  await expect(rule).toContainText('smena boshidan 10 daqiqadan ortiq kechiksa; yangi qiymat keyin boshlanadigan smenalarga qo‘llanadi');
  await page.getByTestId('lead-settings-edit').click();
  await page.getByTestId('pst-field-late_threshold_minutes').fill('121');
  await expect(rule).toContainText('Smenaga kechikish chegarasi:');
  await page.getByTestId('pst-field-late_threshold_minutes').fill('15');
  await page.getByTestId('lead-settings-save').click();
  const save = page.getByTestId('settings-save-dialog');
  await expect(save).toContainText('Smenaga kechikish chegarasiOldin:10 daqKeyin:15 daq');
  await save.getByLabel('Izoh').fill('Smena kechikishi 15 daqiqa');
  await save.getByRole('button', { name: 'Saqlash' }).click();
  await expect(save).toBeHidden();
  await expect(rule).toContainText('smena boshidan 15 daqiqadan ortiq kechiksa');

  await logoutViaUserMenu(page);
  await signIn(page, SUPERVISOR);
  const response = reportResponse(page);
  await page.goto('/supervisor/operators?tab=shift&view=attendance');
  const data = await json<ShiftReport>(response);
  expect(data.lateThresholdMinutes).toBe(15);
  await expect(page.getByTestId('attendance-threshold')).toHaveText('kechikish chegarasi — 15 daqiqa');
  // Bugungi smenalar 09:00 da boshlangan — chegara o'sha paytdagi 10 daqiqa (backend smena boshidagi qiymatni oladi).
  await expect(page.getByTestId('attendance-row-U-1061-2026-12-16').getByTestId('attendance-late')).toHaveText(`${mins(12)}chegara 10 daq`);
});

test('«O‘tgan haftadan nusxa»: keyingi hafta shu hafta jadvali bilan to‘ladi', async ({ page }) => {
  await openSchedule(page, '&hafta=2026-12-21');
  await expect(cell(page, 'U-1059', '2026-12-21')).toHaveText('Dam olish');
  await page.getByTestId('shift-copy').click();
  const copy = page.getByTestId('shift-copy-dialog');
  await expect(copy).toContainText('14.12–20.12.2026 jadvali 21.12–27.12.2026 haftasiga ko‘chiriladi.');
  await expect(copy.getByTestId('shift-copy-count')).toContainText(/O‘zgaradigan kataklar: \d+/);
  await copy.getByRole('button', { name: /Nusxa olish/ }).click();
  await expect(copy).toHaveCount(0);
  await expect(page.getByTestId('shift-saved')).toContainText(/Jadval saqlandi: \d+ ta yangi, 0 ta o‘zgardi, 0 ta olib tashlandi\./);
  await expect(cell(page, 'U-1059', '2026-12-21')).toHaveText('09:00–18:009 soat');
  await expect(cell(page, 'U-0003', '2026-12-23')).toHaveText('12:00–21:009 soat');
  await expect(cell(page, 'U-1059', '2026-12-27')).toHaveText('Dam olish');
  await page.getByTestId('shift-copy').click();
  await expect(page.getByTestId('shift-copy-count')).toHaveText('O‘tgan hafta bilan farq yo‘q — o‘zgaradigan katak yo‘q.');
});

test('server hali bermaydi (404): jadval kataklari «—», davomat va «Smenam» — halol izoh; jamoa va holat real', async ({ page, context }) => {
  await scenario(context, 'missing');
  await openSchedule(page);
  await expect(page.getByTestId('shift-schedule-pending')).toContainText('Server smena jadvalini hali bermaydi');
  await expect(page.getByTestId('shift-schedule').locator('tbody tr')).toHaveCount(12);
  await expect(cell(page, 'U-0003', TODAY)).toHaveText('—');
  await expect(cell(page, 'U-0003', TODAY)).toBeDisabled();
  await expect(page.getByTestId('shift-copy')).toBeDisabled();
  await page.getByTestId('shift-view').getByRole('radio', { name: 'Davomat' }).click();
  await expect(page.getByTestId('attendance-pending')).toContainText('Davomat hali mavjud emas');
  await expect(page.getByTestId('attendance-pending')).toContainText('Server davomat hisobini hali bermaydi');
  await expect(page.getByTestId('attendance-export')).toBeDisabled();
  await expect(page.getByTestId('attendance-kpis')).toHaveCount(0);

  await logoutViaUserMenu(page);
  await signIn(page, OPERATOR);
  await page.goto('/operator/shift');
  await expect(page.getByTestId('operator-shift-pending')).toContainText('Server smena jadvalini hali bermaydi');
  await expect(page.getByTestId('operator-shift-state')).toContainText('Hozirgi holatingiz: Oflayn');
  await expect(page.getByTestId('operator-week-pending')).toBeVisible();
  await expect(page.getByTestId('operator-shift-today').getByTestId('my-late')).toHaveCount(0);
});

test('rollar: operator nazoratchi «Smena» ga, nazoratchi «Smenam» ga kirmaydi (403); boshqa operator hisoboti — 403', async ({ page }) => {
  await signIn(page, OPERATOR);
  const other = await page.evaluate(async () => {
    // Ilova qanday kirgan bo'lsa (bearer yoki cookie) — shunday so'raladi.
    const token = sessionStorage.getItem('elchi_access_token');
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    const response = await fetch('/api/v1/operator/shifts/report?from=2026-12-16&to=2026-12-16&operatorId=U-1060', { credentials: 'include', headers });
    return { status: response.status, body: (await response.json()) as { message?: string } };
  });
  expect(other).toMatchObject({ status: 403, body: { message: 'Operator faqat o‘z smenasi va hisobotini ko‘radi (operator ID tokendan)' } });
  await page.goto('/supervisor/operators?tab=shift');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await logoutViaUserMenu(page);
  await signIn(page, SUPERVISOR);
  await page.goto('/operator/shift');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(mainNav(page).getByRole('link', { name: 'Smenam' })).toHaveCount(0);
});

test.describe('telefon 360 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('nazoratchi jadval (kun tanlagichi) va davomat kartalari — gorizontal aylanish yo‘q', async ({ page }) => {
    await openSchedule(page);
    await expect(page.getByTestId(`shift-day-${TODAY}`)).toHaveAttribute('aria-selected', 'true');
    await expect(cell(page, 'U-0003', TODAY)).toHaveText('12:00–21:009 soat');
    await page.getByTestId('shift-day-2026-12-19').click();
    await expect(cell(page, 'U-1059', '2026-12-19')).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByTestId('shift-view').getByRole('radio', { name: 'Davomat' }).click();
    await expect(page.getByTestId('attendance-cards')).toBeVisible();
    await expect(page.getByTestId('attendance-row-U-1060-2026-12-16')).toContainText('Kechikdi');
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test('operator «Smenam» — ish joyi qopqog‘i, bugungi smena va hafta, gorizontal aylanish yo‘q', async ({ page }) => {
    // FE-50 (BE-78): telefondan operatorning har so'rovi masofadan ishlash ruxsatini talab qiladi — ruxsatsizga 403 va
    // «Ish joyi faqat kompyuterda». «Smenam» telefonda ruxsat berilgan operatorga ko'rinadi: admin ruxsat bergan holat.
    setMockOperatorPhone('U-0003', 'MOBILE', '+998904123715', 'U-0007');
    setMockRemoteAllowed('U-0003', true);
    await signIn(page, OPERATOR);
    await page.goto('/operator/shift');
    await expect(page.getByTestId('operator-shift-phone')).toContainText('12:00–21:00');
    expect(await noHorizontalScroll(page)).toBe(true);
  });
});
