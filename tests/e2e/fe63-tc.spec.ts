import { readFile } from 'node:fs/promises';
import { expect, test, type BrowserContext, type Page, type Response } from '@playwright/test';
import type { AttendanceDay, OwnShifts, TeamAttendance } from '../../src/features/shifts/model/shiftTypes';
import { hoursText } from '../../src/features/shifts/lib/shiftWeek';
import { shortPersonName } from '../../src/shared/lib/personName';
import { translate } from '../../src/shared/i18n/useTranslation';
import type { TranslationKey } from '../../src/shared/i18n/translations';
import { openStaffLogin } from './support/auth';
import { fixClock } from './support/clock';
import { installMockApi } from './support/mockApi';
import { logoutViaUserMenu, mainNav } from './support/shell';

/**
 * FE-63 (OPR-9; sahifalar №111 `operator-smenam`, №131 `nazoratchi-smena`): nazoratchi «Operatorlar → Smena» — haftalik
 * jadval va davomat (kechikish, tanaffus, CSV), operator «Smenam». Taxta chizilmagan — «Hozir»/«Hisobot» va «Statistikam»
 * naqshida. Soat — 16.12.2026 (chorshanba) 12:00 Toshkent (`fixClock`). Mock jamoasi T-1: nazoratchi Rustam Q. (U-0004),
 * operator Dilnoza R. (U-0003, smenasi 12:00–21:00).
 */
fixClock();
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
  await installMockApi(context);
});

const SUPERVISOR = '900000004';
const OPERATOR = '900000003';
const TODAY = '2026-12-16';
const t = (key: TranslationKey) => translate('uz', key);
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
const attendanceResponse = (page: Page) => page.waitForResponse((response) => response.url().includes('/api/v1/supervisor/attendance?') && response.request().method() === 'GET');
const ownResponse = (page: Page, from: string) => page.waitForResponse((response) => response.url().includes(`/api/v1/operator/shifts?from=${from}`) && response.request().method() === 'GET');
const cell = (page: Page, operatorId: string, date: string) => page.getByTestId(`shift-cell-${operatorId}-${date}`);
const dialog = (page: Page) => page.getByTestId('shift-dialog');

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
  await expect(cell(page, 'U-0003', TODAY)).toHaveText('12:00–21:0060 daq tanaffus');
  await expect(cell(page, 'U-0003', '2026-12-15')).toBeDisabled();

  // Keyingi hafta — hali bo'sh; dushanbadan «du–ju ga ham» bilan 09:00–18:00.
  await page.getByTestId('shift-week-next').click();
  await expect(page).toHaveURL(/hafta=2026-12-21/);
  await expect(page.getByTestId('shift-week')).toHaveText('21.12–27.12.2026');
  await expect(cell(page, 'U-0003', '2026-12-21')).toHaveText('Dam olish');
  await cell(page, 'U-0003', '2026-12-21').click();
  await expect(dialog(page)).toContainText('Smena: Dilnoza R.');
  await expect(dialog(page)).toContainText('Dushanba, 21.12.2026');
  // Noto'g'ri smena — saqlanmaydi (tugash boshlanishdan oldin).
  await pickTime(page, 'Tugash', '18:00', '08:00');
  await expect(dialog(page).getByTestId('shift-dialog-problem')).toHaveText('Tugash vaqti boshlanishdan keyin bo‘lsin (tungi smena yo‘q).');
  await expect(dialog(page).getByRole('button', { name: /Saqlash/ })).toBeDisabled();
  await dialog(page).getByRole('button', { name: '09:00–18:00' }).click();
  await expect(dialog(page).getByTestId('shift-dialog-summary')).toHaveText('Ish vaqti (tanaffussiz): 8 soat · tanaffus 1 soat');
  await dialog(page).getByTestId('shift-dialog-weekdays').check();
  await dialog(page).getByRole('button', { name: /Saqlash/ }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('shift-saved')).toHaveText('Jadval saqlandi: 5 ta smena, 0 ta dam olish.');
  for (const date of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']) {
    await expect(cell(page, 'U-0003', date)).toHaveText('09:00–18:0060 daq tanaffus');
  }
  await expect(cell(page, 'U-0003', '2026-12-26')).toHaveText('Dam olish');
  await expect(page.getByTestId('shift-row-U-0003').locator('td').last()).toHaveText('40 soat');

  // Operator: menyuda «Smenam» — «Statistikam» dan oldin; keyingi hafta jadvali — o'sha smenalar.
  await logoutViaUserMenu(page);
  await signIn(page, OPERATOR);
  await expect(mainNav(page).getByRole('link')).toHaveText(['Ish joyi', 'Rejalashtirilgan qo‘ng‘iroqlar', 'Mening qo‘ng‘iroqlarim', 'Mening buyurtmalarim', 'Smenam', 'Statistikam']);
  await mainNav(page).getByRole('link', { name: 'Smenam' }).click();
  await expect(page).toHaveURL(/\/operator\/shift$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Smenam');
  const next = ownResponse(page, '2026-12-21');
  await page.getByTestId('my-week-next').click();
  const week = await json<OwnShifts>(next);
  await expect(page.getByTestId('operator-week-table').locator('tbody tr')).toHaveCount(7);
  for (const item of week.items) {
    const row = page.getByTestId(`my-day-${item.date}`);
    await expect(row).toContainText(item.shift ? `${item.shift.start}–${item.shift.end}` : 'Dam olish');
    await expect(row).toContainText(t(`smn.status.${item.status}` as TranslationKey));
  }
  expect(week.items.filter((item) => item.shift?.start === '09:00' && item.shift.end === '18:00').map((item) => item.date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
  await expect(page.getByTestId('operator-week-total')).toContainText(`5 smena0 kirdi—0 daq—${mins(0)} / ${mins(week.totals.plannedMinutes)}`);
});

test('TC2 Kechikkanlar ro‘yxati (davomat, bugun 12:00) — sonlar server javobi bilan bir xil', async ({ page }) => {
  await signIn(page, SUPERVISOR);
  const response = attendanceResponse(page);
  await page.goto('/supervisor/operators?tab=shift&view=attendance');
  const data = await json<TeamAttendance>(response);
  await expect(page.getByTestId('shift-view').getByRole('radio', { name: 'Davomat' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('kpi-late')).toContainText(`Kechikdi${data.totals.late}`);
  await expect(page.getByTestId('kpi-shifts')).toContainText(`Smenalar${data.totals.shifts}${data.totals.present} kirdi · ${data.totals.pending} kutilmoqda`);
  await expect(page.getByTestId('kpi-worked')).toContainText(mins(data.totals.workedMinutes));

  const late = data.items.filter((item) => item.status === 'LATE' || item.status === 'MISSING').sort((a, b) => b.lateMinutes - a.lateMinutes);
  // Mock namunasi: Zarina H. 26, Jamshid E. 17, Umida S. 14, Lola A. 9 daqiqa; Feruza Y. 3 daqiqa — chegara (5) ichida.
  expect(late.map((item) => [item.operatorId, item.lateMinutes])).toEqual([['U-1060', 26], ['U-1053', 17], ['U-1061', 14], ['U-1054', 9]]);
  await expect(page.getByTestId('attendance-filter-late')).toContainText(`Kechikkanlar${late.length}`);
  await page.getByTestId('attendance-filter-late').click();
  await expect(page).toHaveURL(/holat=late/);
  const rows = page.getByTestId('attendance-table').locator('tbody tr');
  await expect(rows).toHaveCount(late.length);
  for (const [index, item] of late.entries()) {
    await expect(rows.nth(index)).toContainText(shortPersonName(item.name));
    await expect(rows.nth(index).getByTestId('attendance-late')).toHaveText(mins(item.lateMinutes));
    await expect(rows.nth(index).getByTestId('attendance-status')).toHaveText('Kechikdi');
  }
  await expect(rows.first()).toContainText('Zarina H.');
  await expect(rows.first().getByTestId('attendance-checkin')).toHaveText('09:26');
  await expect(page.getByTestId('attendance-row-U-1066-2026-12-16')).toHaveCount(0);

  // Hafta: operatorlar jami (serverning `operators` va `totals`), CSV — BOM, «;», CRLF.
  const weekResponse = attendanceResponse(page);
  await page.goto('/supervisor/operators?tab=shift&view=attendance&davr=last7');
  const week = await json<TeamAttendance>(weekResponse);
  expect(week.from).toBe('2026-12-10');
  const summary = page.getByTestId('attendance-summary');
  await expect(summary.locator('tbody tr')).toHaveCount(week.operators.length + 1);
  await expect(page.getByTestId('attendance-summary-total')).toContainText(`Jami${week.totals.shifts}${week.totals.present}`);
  await page.getByTestId('attendance-filter-breaks').click();
  const over = week.items.filter((item) => item.breakOverMinutes > 0);
  await expect(page.getByTestId('attendance-table').locator('tbody tr')).toHaveCount(over.length);
  const top = [...over].sort((a, b) => b.breakOverMinutes - a.breakOverMinutes)[0];
  await expect(page.getByTestId('attendance-table').locator('tbody tr').first().getByTestId('attendance-break')).toContainText(`(+${mins(top.breakOverMinutes)})`);

  await page.getByTestId('attendance-export').click();
  const exportDialog = page.getByTestId('attendance-export-dialog');
  await expect(exportDialog).toContainText(`${week.operators.length} qator`);
  await exportDialog.getByText('Kunlar bo‘yicha (operator × kun)').click();
  const download = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Yuklab olish' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('davomat-kunlar_10.12-16.12.2026.csv');
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv.startsWith('\uFEFF')).toBe(true);
  const lines = csv.slice(1).split('\r\n');
  expect(lines[0]).toBe('Sana;Operator ID;Operator;Smena boshlanishi;Smena tugashi;Ruxsat etilgan tanaffus (daq);Holat;Kirdi;Ketdi;Kechikish (daq);Tanaffus (daq);Tanaffuslar soni;Tanaffus oshgani (daq);Erta ketish (daq);Ishlagan (daq)');
  expect(lines).toHaveLength(week.items.length + 2);
  expect(lines.at(-1)).toBe('');
  const zarina = week.items.find((item) => item.operatorId === 'U-1060' && item.date === TODAY) as AttendanceDay;
  expect(lines).toContain(`16.12.2026;U-1060;${zarina.name};09:00;18:00;60;Kechikdi;09:26;;26;${zarina.breakMinutes};${zarina.breakCount};${zarina.breakOverMinutes};0;${zarina.workedMinutes}`);
});

test('TC3 Operator smenadan kech kirdi → davomatda kechikish', async ({ page }) => {
  // Nazoratchi Dilnozaning bugungi smenasini 11:30 ga qo'ydi — 12:00 da hali kirmagan: «Kechikmoqda».
  await openSchedule(page);
  await cell(page, 'U-0003', TODAY).click();
  await pickTime(page, 'Boshlanish', '12:00', '11:30');
  await pickTime(page, 'Tugash', '21:00', '20:30');
  await dialog(page).getByRole('button', { name: /Saqlash/ }).click();
  await expect(cell(page, 'U-0003', TODAY)).toHaveText('11:30–20:3060 daq tanaffus');
  const before = attendanceResponse(page);
  await page.getByTestId('shift-view').getByRole('radio', { name: 'Davomat' }).click();
  const missing = (await json<TeamAttendance>(before)).items.find((item) => item.operatorId === 'U-0003') as AttendanceDay;
  expect(missing.status).toBe('MISSING');
  expect(missing.lateMinutes).toBeGreaterThanOrEqual(30);
  const row = page.getByTestId(`attendance-row-U-0003-${TODAY}`);
  await expect(row.getByTestId('attendance-status')).toHaveText('Kechikmoqda');
  await expect(row.getByTestId('attendance-late')).toHaveText(`${mins(missing.lateMinutes)}hali kirmagan`);

  // Operator «Smenam»: kechikmoqda; ish joyida «Onlayn» → kirdi, kechikish qayd etildi.
  await logoutViaUserMenu(page);
  await signIn(page, OPERATOR);
  const first = ownResponse(page, TODAY);
  await page.goto('/operator/shift');
  const own = (await json<OwnShifts>(first)).items[0];
  await expect(page.getByTestId('operator-shift-status')).toContainText('Kechikmoqda');
  await expect(page.getByTestId('operator-shift-status')).toContainText(`Smena 11:30 da boshlangan — siz hali kirmadingiz. Kechikish: ${mins(own.lateMinutes)}.`);
  await expect(page.getByTestId('my-shift')).toContainText('11:30–20:30');
  const after = page.waitForResponse((response) => response.url().includes(`/api/v1/operator/shifts?from=${TODAY}&to=${TODAY}`) && response.request().method() === 'GET');
  await page.getByRole('radio', { name: 'Onlayn' }).click();
  await expect(page.getByRole('radio', { name: 'Onlayn' })).toHaveAttribute('aria-checked', 'true');
  const late = (await json<OwnShifts>(after)).items[0];
  expect(late.status).toBe('LATE');
  await expect(page.getByTestId('operator-shift-status')).toContainText(`— ${mins(late.lateMinutes)} kechikdingiz.`);
  await expect(page.getByTestId('my-late')).toContainText(mins(late.lateMinutes));
  expect(late.lateMinutes).toBeGreaterThanOrEqual(30);

  // Nazoratchi davomatida — «Kechikdi», «Kechikkanlar» ro'yxatida.
  await logoutViaUserMenu(page);
  await signIn(page, SUPERVISOR);
  const result = attendanceResponse(page);
  await page.goto('/supervisor/operators?tab=shift&view=attendance&holat=late');
  const day = (await json<TeamAttendance>(result)).items.find((item) => item.operatorId === 'U-0003') as AttendanceDay;
  expect(day).toMatchObject({ status: 'LATE', lateMinutes: late.lateMinutes });
  const lateRow = page.getByTestId(`attendance-row-U-0003-${TODAY}`);
  await expect(lateRow.getByTestId('attendance-status')).toHaveText('Kechikdi');
  await expect(lateRow.getByTestId('attendance-late')).toHaveText(mins(day.lateMinutes));
  await expect(lateRow.getByTestId('attendance-checkin')).toHaveText(/^12:0\d$/);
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
  await expect(page.getByTestId('shift-saved')).toContainText('Jadval saqlandi:');
  await expect(cell(page, 'U-1059', '2026-12-21')).toHaveText('09:00–18:0060 daq tanaffus');
  await expect(cell(page, 'U-0003', '2026-12-23')).toHaveText('12:00–21:0060 daq tanaffus');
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

test('rollar: operator nazoratchi «Smena» ga, nazoratchi «Smenam» ga kirmaydi (403)', async ({ page }) => {
  await signIn(page, OPERATOR);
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
    await expect(cell(page, 'U-0003', TODAY)).toHaveText('12:00–21:0060 daq tanaffus');
    await page.getByTestId('shift-day-2026-12-19').click();
    await expect(cell(page, 'U-1059', '2026-12-19')).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.getByTestId('shift-view').getByRole('radio', { name: 'Davomat' }).click();
    await expect(page.getByTestId('attendance-cards')).toBeVisible();
    await expect(page.getByTestId('attendance-row-U-1060-2026-12-16')).toContainText('Kechikdi');
    expect(await noHorizontalScroll(page)).toBe(true);
  });

  test('operator «Smenam» — ish joyi qopqog‘i, bugungi smena va hafta, gorizontal aylanish yo‘q', async ({ page }) => {
    await signIn(page, OPERATOR);
    await page.goto('/operator/shift');
    await expect(page.getByTestId('operator-shift-phone')).toContainText('12:00–21:00');
    expect(await noHorizontalScroll(page)).toBe(true);
  });
});
