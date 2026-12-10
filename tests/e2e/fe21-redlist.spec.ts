import { expect, test, type Page, type Route } from '@playwright/test';
import { getResponse } from 'msw';
import { handlers } from '../../src/mocks/handlers';
import {
  addMockSupervisorQueueLead,
  closeMockSupervisorLead,
  setMockSupervisorOperatorState,
  takeMockSupervisorLead,
} from '../../src/mocks/handlers/supervisor';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-21 «Qizil ro‘yxat va qayta taqsimlash» (nazoratchi-qizil): mezon «har daqiqada yangilanadi (OPR-8)», TC1 «Lid
 * boshqa operatorga o‘tkazildi», TC3 «Muddati o‘tgan lid bir daqiqada qizil ro‘yxatda», 409 xatolar, aloqa uzilishi,
 * ommaviy o'tkazish, holatlar, planshet, telefon va navbat sahifasi. Nazoratchi — Rustam Q. (900000004).
 * Namuna: qizil ro'yxatda 7 ta lid (3 yangi, 4 vaqti o'tgan qo'ng'iroq), bugun 2 ta o'tkazish.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(90_000);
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

async function openRedList(page: Page) {
  await signIn(page);
  await page.goto('/supervisor/red-list');
  await expect(page.getByTestId('red-total')).toHaveText('7');
}

const toast = (page: Page) => page.locator('.ant-notification-notice').last();
const row = (page: Page, id: string) => page.getByTestId('red-row').filter({ hasText: id });
const panel = (page: Page) => page.getByTestId('red-transfer-panel');
const operator = (scope: Page | ReturnType<Page['getByTestId']>, name: string) => scope.getByRole('radio', { name: new RegExp(`^${name.replace('.', '\\.')}`) });

/** Mock javobi (support/mockApi naqshi) — `route.fallback()` kontekst marshrutiga o'tganda «already handled» beradi. */
async function fulfillFromMocks(route: Route) {
  const request = route.request();
  const body = request.postDataBuffer();
  const init = { method: request.method(), headers: await request.allHeaders(), body: body ? new Uint8Array(body) : undefined };
  const mocked = await getResponse(handlers, new Request(request.url(), init));
  if (!mocked) return route.abort();
  const headers: Record<string, string> = {};
  mocked.headers.forEach((value, key) => { headers[key] = value; });
  await route.fulfill({ status: mocked.status, headers, body: Buffer.from(await mocked.arrayBuffer()) });
}

/** O'tkazish so'rovi backendga yetguncha mock holatini o'zgartiradi (operator shu orada tanaffusga chiqdi va h.k.). */
async function beforeTransfer(page: Page, leadId: string, change: () => void, delay = 0) {
  await page.route(`**/api/v1/supervisor/leads/${leadId}/transfer`, async (route: Route) => {
    change();
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    await fulfillFromMocks(route);
  }, { times: 1 });
}

test('TC1: lid boshqa operatorga o‘tkazildi — toast, ro‘yxatdan chiqdi, «Bugun o‘tkazilgan» va operator broni +1', async ({ page }) => {
  await openRedList(page);
  // Eng uzoq kutgan lid avtomatik tanlangan.
  await expect(row(page, 'L-1277')).toHaveAttribute('data-selected', 'true');
  await expect(panel(page)).toContainText('L-1277 · Mohira');
  await expect(panel(page)).toContainText(/\d+ daq · navbatda, 14-o‘rin/);
  await expect(panel(page)).toContainText('Tanaffusdagi (Feruza Y., Jamshid E.)');
  await expect(page.getByTestId('red-transfers')).toContainText('Bugun boshqa operatorga o‘tkazilgan — 2 ta lid');

  await operator(panel(page), 'Sabina X.').check();
  await expect(panel(page)).toContainText('Sabina X. bronlari');
  await expect(panel(page)).toContainText('1/5 → 2/5');
  await expect(panel(page)).toContainText('14 → 13 ta lid');
  await panel(page).getByLabel('Sabab').fill('navbat oxirida qoldi');
  await panel(page).getByRole('button', { name: 'Sabina X.ga o‘tkazish' }).click();

  await expect(toast(page)).toContainText('L-1277 Sabina X.ga o‘tkazildi');
  await expect(toast(page)).toContainText('Sabina X. bronlari 2/5 · navbatda 13 ta lid. Lid tarixiga yozildi.');
  await expect(row(page, 'L-1277')).toHaveCount(0);
  await expect(page.getByTestId('red-total')).toHaveText('6');
  // O'zi o'tkazgan lid o'zgarish qatorida aytilmaydi (toast chiqdi).
  await expect(page.getByTestId('red-change')).toHaveCount(0);

  const transfers = page.getByTestId('red-transfers');
  await expect(transfers).toContainText('Bugun boshqa operatorga o‘tkazilgan — 3 ta lid');
  const first = page.getByTestId('red-transfer-row').first();
  await expect(first).toContainText('L-1277');
  await expect(first).toContainText('Navbat');
  await expect(first).toContainText('navbat oxirida qoldi');
  await expect(first).toContainText('Sabina X.');
  await expect(first).toContainText('Rustam Q.');
  await expect(first.getByRole('link', { name: 'L-1277' })).toHaveAttribute('href', '/supervisor/leads/L-1277');

  // Keyingi lid tanlandi; Sabina X. broni +1 (queue-summary).
  await expect(panel(page)).toContainText('L-1278 · Botir');
  await expect(operator(panel(page), 'Sabina X.')).toHaveAccessibleName(/2\/5/);
});

test('TC3: muddati o‘tgan lid bir daqiqa ichida qizil ro‘yxatda (yangi lid 10 daq, qo‘ng‘iroq vaqti o‘tdi)', async ({ page }) => {
  await openRedList(page);
  // 9 daq 57 s oldin kelgan lid va 3 soniyadan keyin vaqti o'tadigan qo'ng'iroq — hozircha qizil emas.
  addMockSupervisorQueueLead({ id: 'L-1291', name: 'Kamola', region: 'Toshkent shahri', product: 'kettle', status: 'NEW', at: -9.95 });
  addMockSupervisorQueueLead({ id: 'L-1292', name: 'Nodir', region: 'Buxoro viloyati', product: 'scale', status: 'CALLBACK', at: 0.05, operator: 'temur', attempts: 1 });
  await expect(row(page, 'L-1291')).toHaveCount(0);

  await expect(row(page, 'L-1291')).toBeVisible({ timeout: 60_000 });
  await expect(row(page, 'L-1291')).toContainText('Yangi lid');
  await expect(row(page, 'L-1292')).toBeVisible({ timeout: 60_000 });
  await expect(row(page, 'L-1292')).toContainText('Qo‘ng‘iroq vaqti o‘tdi');
  await expect(row(page, 'L-1292')).toContainText('Temur K.');
  await expect(page.getByTestId('red-total')).toHaveText('9');
  await expect(page.getByRole('tab', { name: /Yangi lidlar/ })).toContainText('4');
  await expect(page.getByRole('tab', { name: /Vaqti o‘tgan qo‘ng‘iroqlar/ })).toContainText('5');
});

test('har daqiqada yangilanadi (OPR-8): vaqt, o‘zgarish qatori; aloqa uzilsa — «Yangilanmayapti»', async ({ page }) => {
  await page.clock.install();
  await openRedList(page);
  await expect(page.getByText('Har daqiqada yangilanadi')).toBeVisible();

  // Operator navbatdan lidni oldi — keyingi so'rovda qatordan chiqadi va o'zgarish qatori chiqadi.
  takeMockSupervisorLead('L-1282', 'U-1061');
  const change = page.getByTestId('red-change');
  await expect(change).toContainText('L-1282 ro‘yxatdan chiqdi — Umida S. navbatdan oldi.', { timeout: 15_000 });
  await expect(row(page, 'L-1282')).toHaveCount(0);

  // Aloqa uzildi: 1 daqiqadan keyin — «Yangilanmayapti», ma'lumot joyida.
  await page.route('**/api/v1/supervisor/red-list', (route) => route.abort('internetdisconnected'));
  await page.clock.fastForward('01:05');
  await expect(page.getByText('Ro‘yxat 1 daqiqadan beri yangilanmadi')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Yangilanmayapti · oxirgi:/)).toBeVisible();
  await expect(page.getByTestId('red-total')).toHaveText('6');

  await page.unroute('**/api/v1/supervisor/red-list');
  await page.getByRole('button', { name: 'Hozir yangilash' }).click();
  await expect(page.getByText('Ro‘yxat 1 daqiqadan beri yangilanmadi')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByText('Har daqiqada yangilanadi')).toBeVisible();
});

test('409: operator tanaffusga chiqdi — xato panelda, lid joyida, tanlov saqlanadi; boshqasiga o‘tadi', async ({ page }) => {
  await openRedList(page);
  await operator(panel(page), 'Umida S.').check();
  await beforeTransfer(page, 'L-1277', () => setMockSupervisorOperatorState('U-1061', 'BREAK'));
  await panel(page).getByRole('button', { name: 'Umida S.ga o‘tkazish' }).click();

  const alert = panel(page).getByRole('alert');
  await expect(alert).toContainText('Umida S. tanaffusga chiqdi');
  await expect(alert).toContainText('Tanaffusdagi operatorga lid o‘tkazilmaydi. Boshqa onlayn operatorni tanlang.');
  await expect(row(page, 'L-1277')).toHaveAttribute('data-selected', 'true');
  await expect(panel(page)).toContainText('L-1277 · Mohira');
  // Operatorlar darhol qayta so'raldi: Umida S. tanaffusdagilar ichida.
  await expect(panel(page)).toContainText(/Tanaffusdagi \([^)]*Umida S\./);

  await operator(panel(page), 'Temur K.').check();
  await expect(alert).toHaveCount(0);
  await panel(page).getByRole('button', { name: 'Temur K.ga o‘tkazish' }).click();
  await expect(toast(page)).toContainText('L-1277 Temur K.ga o‘tkazildi');
});

test('409: oflayn bo‘ldi va bronlari to‘ldi — dizayn matnlari', async ({ page }) => {
  await openRedList(page);
  await operator(panel(page), 'Zarina H.').check();
  await beforeTransfer(page, 'L-1277', () => setMockSupervisorOperatorState('U-1060', 'OFFLINE'));
  await panel(page).getByRole('button', { name: 'Zarina H.ga o‘tkazish' }).click();
  await expect(panel(page).getByRole('alert')).toContainText('Zarina H. oflayn bo‘ldi');
  await expect(panel(page).getByRole('alert')).toContainText('Oflayn operatorga lid o‘tkazilmaydi.');

  // Shu orada Shohruh M. navbatdan 3 ta lid oldi — 5/5.
  await operator(panel(page), 'Shohruh M.').check();
  await beforeTransfer(page, 'L-1277', () => ['L-1288', 'L-1287', 'L-1286'].forEach((id) => takeMockSupervisorLead(id, 'U-1059')));
  await panel(page).getByRole('button', { name: 'Shohruh M.ga o‘tkazish' }).click();
  await expect(panel(page).getByRole('alert')).toContainText('Shohruh M.ning bronlari to‘ldi — 5/5');
  await expect(panel(page).getByRole('alert')).toContainText('Bir operatorda bir vaqtda 5 tadan ortiq yangi lid bo‘lmaydi.');
  await expect(row(page, 'L-1277')).toBeVisible();
});

test('409 LEAD_NOT_TRANSFERABLE: lidga shu orada natija kiritildi — kim va qachon', async ({ page }) => {
  await openRedList(page);
  await operator(panel(page), 'Umida S.').check();
  await beforeTransfer(page, 'L-1277', () => closeMockSupervisorLead('L-1277', 'U-0003'));
  await panel(page).getByRole('button', { name: 'Umida S.ga o‘tkazish' }).click();

  const alert = panel(page).getByRole('alert');
  await expect(alert).toContainText('L-1277 endi o‘tkazilmaydi');
  await expect(alert).toContainText(/Lidga natija kiritildi \(\d{2}:\d{2}, Dilnoza R\. — Tasdiqlandi\)\. Qizil ro‘yxat yangilandi\./);
  // Ro'yxat darhol yangilandi — lid chiqdi, lekin panel xatoni ko'rsatib turadi.
  await expect(row(page, 'L-1277')).toHaveCount(0);
  await expect(panel(page)).toContainText('L-1277 · Mohira');
});

test('aloqa uzildi — toast «Qayta urinish», lid joyida; qayta urinish o‘tkazadi', async ({ page }) => {
  await openRedList(page);
  await operator(panel(page), 'Umida S.').check();
  await page.route('**/api/v1/supervisor/leads/L-1277/transfer', (route) => route.abort('internetdisconnected'), { times: 1 });
  await panel(page).getByRole('button', { name: 'Umida S.ga o‘tkazish' }).click();

  await expect(toast(page)).toContainText('O‘tkazilmadi — aloqa uzildi');
  await expect(toast(page)).toContainText('Lid joyida qoldi. Internetni tekshirib, qayta urinib ko‘ring.');
  await expect(row(page, 'L-1277')).toBeVisible();
  await toast(page).getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(toast(page)).toContainText('L-1277 Umida S.ga o‘tkazildi');
  await expect(row(page, 'L-1277')).toHaveCount(0);
});

test('ommaviy o‘tkazish: 3 ta lid birin-ketin, biri o‘tkazilmadi — natija oynasi va qayta tanlash', async ({ page }) => {
  await openRedList(page);
  await row(page, 'L-1278').getByRole('checkbox').check();
  await row(page, 'L-1282').getByRole('checkbox').check();
  await expect(page.getByText('3 ta lid tanlandi')).toBeVisible();
  await expect(panel(page)).toContainText('3 ta lidni o‘tkazish');
  await expect(panel(page)).toContainText('Tanlangan: 3 ta lid · bitta operatorga');
  await expect(operator(panel(page), 'Sanjar B.')).toHaveAccessibleName(/3 ta joy/);

  await operator(panel(page), 'Sanjar B.').check();
  await expect(panel(page)).toContainText('2/5 → 5/5');
  // L-1282 yuborilguncha Sanjar B. navbatdan yana lid oldi (4/5 → 5/5).
  await beforeTransfer(page, 'L-1282', () => takeMockSupervisorLead('L-1288', 'U-1058'), 1_500);
  await panel(page).getByRole('button', { name: '3 ta lidni Sanjar B.ga o‘tkazish' }).click();

  const progress = page.getByTestId('bulk-progress');
  await expect(progress).toContainText('3 ta lid Sanjar B.ga o‘tkazilmoqda');
  await expect(progress).toContainText('2 / 3');
  await expect(progress.getByTestId('bulk-item').nth(2)).toContainText('yuborilmoqda…');

  const result = page.getByTestId('bulk-result');
  await expect(result).toContainText('O‘tkazish tugadi');
  await expect(result).toContainText('2 ta lid o‘tkazildi, 1 tasi o‘tkazilmadi');
  await expect(result.getByTestId('bulk-item').nth(0)).toContainText('Sanjar B.ga o‘tkazildi · bron 3/5');
  await expect(result.getByTestId('bulk-item').nth(2)).toContainText('Sanjar B.ning bronlari to‘ldi (5/5) — u shu orada navbatdan lid oldi');
  await result.getByRole('button', { name: 'L-1282 ni boshqa operatorga' }).click();

  await expect(result).toHaveCount(0);
  await expect(panel(page)).toContainText('L-1282 · Zuhra');
  await expect(row(page, 'L-1282')).toHaveAttribute('data-selected', 'true');
  await expect(page.getByTestId('red-total')).toHaveText('5');
  await expect(page.getByTestId('red-transfers')).toContainText('— 4 ta lid');
});

test('ommaviy o‘tkazish oynasi yopilsa ham davom etadi — natija toastda', async ({ page }) => {
  await openRedList(page);
  await page.getByRole('checkbox', { name: 'Hammasini tanlash' }).check();
  await expect(page.getByText('7 ta lid tanlandi')).toBeVisible();
  await page.getByRole('tab', { name: /Yangi lidlar/ }).click();
  await expect(page.getByText('3 ta lid tanlandi')).toBeVisible();
  await operator(panel(page), 'Umida S.').check();
  await beforeTransfer(page, 'L-1278', () => undefined, 1_500);
  await panel(page).getByRole('button', { name: '3 ta lidni Umida S.ga o‘tkazish' }).click();
  await page.getByTestId('bulk-progress').getByRole('button', { name: 'Yopish' }).first().click();
  await expect(page.getByTestId('bulk-progress')).toHaveCount(0);

  await expect(toast(page)).toContainText('3 ta lid Umida S.ga o‘tkazildi');
  await expect(toast(page)).toContainText('L-1277, L-1278, L-1282 · bronlari 4/5 · navbatda 11 ta lid.');
  await expect(page.getByTestId('red-total')).toHaveText('4');
});

test('holatlar: bo‘sh ro‘yxat, yuklanmadi, filtr bo‘yicha bo‘sh', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/supervisor/red-list', (route) => route.fulfill({
    json: { generatedAt: new Date().toISOString(), queueSize: 14, newWaiting: 0, callbackOverdue: 0, items: [] },
  }));
  await page.goto('/supervisor/red-list');
  await expect(page.getByText('Qizil ro‘yxat bo‘sh', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Navbatni ochish' })).toHaveAttribute('href', '/supervisor');
  await expect(page.getByTestId('red-transfers')).toContainText('— 2 ta lid');
  await expect(page.getByTestId('red-transfer-panel')).toHaveCount(0);

  await page.unroute('**/api/v1/supervisor/red-list');
  await page.route('**/api/v1/supervisor/red-list', (route) => route.fulfill({ status: 500, json: { statusCode: 500, message: 'Ichki xato' } }));
  await page.reload();
  await expect(page.getByText('Qizil ro‘yxat ochilmadi')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Tizim javob bermadi. 60 soniyadan keyin o‘zi qayta urinadi; lidlar navbatda joyida.')).toBeVisible();
  await page.unroute('**/api/v1/supervisor/red-list');
  await page.getByRole('button', { name: 'Qayta urinish' }).click();
  await expect(page.getByTestId('red-total')).toHaveText('7');

  // Mahsulot filtri: «Simsiz quloqchinlar» — faqat L-1239 (vaqti o'tgan); «Yangi lidlar» bo'limida — bo'sh.
  await page.goto('/supervisor/red-list?product=501&tab=new');
  await expect(page.getByText('Bu bo‘limda lid yo‘q')).toBeVisible();
  await page.getByRole('button', { name: 'Filtrni tozalash' }).click();
  await expect(page.getByTestId('red-row')).toHaveCount(7);
});

test.describe('planshet (768)', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('jadval «Hozir» ustunisiz, panel ro‘yxat ostida; vaqti o‘tgan qo‘ng‘iroqni o‘tkazish', async ({ page }) => {
    await openRedList(page);
    await expect(page.getByRole('columnheader', { name: 'Hozir' })).toBeHidden();
    // Qator bosilsa avtomatik tanlangan L-1277 o'rniga shu lid tanlanadi (qo'shilmaydi); keyingi bosish — qo'shadi.
    await row(page, 'L-1255').click();
    await expect(row(page, 'L-1277').getByRole('checkbox')).not.toBeChecked();
    await expect(panel(page)).toContainText('Tanlangan: 1 ta lid');
    await expect(panel(page)).toContainText('L-1255 · Muxlisa');
    await operator(panel(page), 'Temur K.').check();
    await panel(page).getByRole('button', { name: 'Temur K.ga o‘tkazish' }).click();
    await expect(toast(page)).toContainText('L-1255 Temur K.ga o‘tkazildi');
    await expect(row(page, 'L-1255')).toHaveCount(0);
    const first = page.getByTestId('red-transfer-row').first();
    await expect(first).toContainText('L-1255');
    await expect(first).toContainText('Feruza Y.');
    await expect(first).toContainText('Temur K.');
  });
});

test.describe('telefon (390)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('kartani bosish — varaq; «Tanlash» rejimi — 2 ta lid bitta operatorga', async ({ page }) => {
    await openRedList(page);
    await expect(page.getByTestId('red-card')).toHaveCount(7);
    await expect(page.getByText('7 / 7 ta lid — hammasi ko‘rsatildi')).toBeVisible();
    await page.getByRole('button', { name: 'L-1277, Mohira — operatorga o‘tkazish' }).click();

    const sheet = page.getByTestId('red-transfer-sheet');
    await expect(sheet).toContainText('L-1277 ni o‘tkazish');
    await operator(sheet, 'Umida S.').check();
    await sheet.getByRole('button', { name: 'Umida S.ga o‘tkazish' }).click();
    await expect(toast(page)).toContainText('L-1277 Umida S.ga o‘tkazildi');
    await expect(toast(page)).toContainText('Bronlari 2/5 · navbatda 13 ta lid.');
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('red-card')).toHaveCount(6);

    await page.getByRole('button', { name: 'Tanlash' }).click();
    await page.getByRole('checkbox', { name: 'L-1278 ni tanlash' }).check();
    await page.getByRole('checkbox', { name: 'L-1282 ni tanlash' }).check();
    await expect(page.getByText('2 ta lid tanlandi')).toBeVisible();
    await page.getByRole('button', { name: '2 ta lidni o‘tkazish' }).click();
    await expect(sheet).toContainText('2 ta lidni o‘tkazish');
    await operator(sheet, 'Sabina X.').check();
    await sheet.getByRole('button', { name: '2 ta lidni Sabina X.ga o‘tkazish' }).click();
    await expect(toast(page)).toContainText('2 ta lid Sabina X.ga o‘tkazildi');
    await expect(page.getByTestId('red-card')).toHaveCount(4);
    await expect(page.getByTestId('red-transfers')).toContainText('Bugun o‘tkazilgan — 5 ta lid');
  });
});

test('navbat sahifasi: «Qizil ro‘yxatni ochish» — sahifa; lid tafsilotidan o‘tkazish oynasi (M2 belgisisiz)', async ({ page }) => {
  await signIn(page);
  await page.goto('/supervisor');
  await page.getByRole('link', { name: 'Qizil ro‘yxatni ochish' }).click();
  await expect(page).toHaveURL(/\/supervisor\/red-list$/);
  await expect(page.getByTestId('red-total')).toHaveText('7');

  // Eski havola (`?red=1`) sahifaga yo'naltiradi.
  await page.goto('/supervisor?red=1');
  await expect(page).toHaveURL(/\/supervisor\/red-list$/);

  await page.goto('/supervisor?lead=L-1277');
  const detail = page.getByTestId('lead-detail');
  await expect(detail).toBeVisible();
  await expect(detail.getByText('M2', { exact: true })).toHaveCount(0);
  await detail.getByRole('button', { name: 'Operatorga o‘tkazish' }).click();

  const dialog = page.getByTestId('queue-transfer-dialog');
  await expect(dialog).toContainText('L-1277 ni operatorga o‘tkazish');
  await expect(dialog).toContainText('Lid tarixiga yoziladi: kim, qachon, kimga.');
  await expect(dialog).toContainText(/\d+ daq · navbatda 14-o‘rin/);
  await expect(dialog).toContainText('1/5 bron');
  await expect(dialog).toContainText('O‘tkazilgandan keyin');
  await operator(dialog, 'Umida S.').check();
  await expect(dialog).toContainText('Umida S. bronlari');
  await expect(dialog).toContainText('14 → 13 ta lid');
  await dialog.getByRole('button', { name: 'Umida S.ga o‘tkazish' }).click();
  await expect(toast(page)).toContainText('L-1277 Umida S.ga o‘tkazildi');
  await expect(toast(page)).toContainText('Navbatda 13 ta lid. O‘tkazish lid tarixiga yozildi.');
  await expect(dialog).toHaveCount(0);
});
