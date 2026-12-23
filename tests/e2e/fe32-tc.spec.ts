import { expect, test, type Browser, type Page } from '@playwright/test';
import { ACCESS_TOKEN_KEY, openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { mainNav, pageTitle } from './support/shell';

/**
 * FE-32 «Nazoratchi operator ish joyidan foydalanadi: lid bron qiladi va natija kiritadi» — kartadagi TC1–TC5 va qabul
 * mezonlari 1–3. Mock backend kabi: operator yo'llari OPERATOR_LEAD, SUPERVISOR, SUPERADMIN ga ochiq, holat qatori
 * bo'lmasa — «Oflayn», tanaffus / oflayn / bron chegarasi rolga qaramaydi, urinish va tarix egasi — so'rov egasi.
 * Nazoratchi — Rustam Q. (900000004), operator — Dilnoza R. (900000003), admin — Nodira K. (900000007).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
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

/** Mock token bilan to'g'ridan-to'g'ri API so'rovi (backend javobi — status va tana). */
async function apiAs(page: Page, phone: string, path: string, init: { method?: string; body?: unknown } = {}) {
  return page.evaluate(async ({ token, url, method, body }) => {
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json().catch(() => null) as { data?: Record<string, unknown>; errorCode?: string } | null };
  }, { token: `mock.${phone}`, url: `/api/v1${path}`, method: init.method ?? 'GET', body: init.body });
}

const nextButton = (page: Page) => page.getByRole('button', { name: /Keyingi lid/ });
const card = (page: Page) => page.getByTestId('lead-card');
const dialog = (page: Page) => page.getByRole('dialog');
const strip = (page: Page) => page.getByTestId('supervisor-strip');
const todayList = (page: Page) => page.locator('dl').filter({ hasText: 'Tasdiq foizi' }).first();
const todayValue = (page: Page, label: string) => todayList(page).locator('div', { hasText: label }).locator('dd');

async function openWorkspace(page: Page) {
  await signIn(page, '900000004');
  await expect(page).toHaveURL(/\/supervisor$/);
  await mainNav(page).getByRole('link', { name: 'Ish joyi', exact: true }).click();
  await expect(page).toHaveURL(/\/operator$/);
}

async function goOnline(page: Page) {
  const online = page.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
}

/** Nazoratchi «Keyingi lid» → Sarvar (navbat boshida — vaqti kelgan qayta qo'ng'iroq), «Keyinroq qiling» ertaga 11:00. */
async function takeAndCallLater(page: Page) {
  await nextButton(page).click();
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Sarvar');
  await page.keyboard.press('Alt+3');
  await dialog(page).getByRole('radio', { name: 'Ertaga' }).click();
  await dialog(page).getByLabel(/^Vaqt/).fill('11:00');
  await dialog(page).getByLabel(/Izoh/).fill('Nazoratchi qo‘ng‘iroq qildi');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText(/L-1275 · Sarvar → «Qayta qo‘ng‘iroq», \d{2}\.\d{2}\.\d{4}, 11:00/)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
}

async function adminBrowser(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await installMockApi(context, { reset: false });
  const page = await context.newPage();
  await signIn(page, '900000007');
  return page;
}

test('TC1: SUPERVISOR /operator → ish joyi ochildi; menyuda «Ish joyi», «Nazorat» qatori va panelga qaytish', async ({ page }) => {
  await openWorkspace(page);
  await expect(pageTitle(page)).toHaveText('Ish joyi');
  await expect(mainNav(page).locator('[aria-current="page"]')).toHaveText('Ish joyi');
  // Yuqori qator — operatornikidek: holat, bronlar, soat.
  await expect(page.getByRole('radiogroup', { name: 'Holat' })).toBeVisible();
  await expect(page.getByTestId('operator-bookings')).toHaveText('0/5');
  // Holat qatori yo'q — backend kabi «Oflayn»: kuzatish rejimi.
  await expect(page.getByRole('heading', { name: 'Kuzatish rejimi — lid olmaysiz' })).toBeVisible();
  await expect(nextButton(page)).toBeDisabled();
  await expect(page.getByTestId('next-reason')).toHaveText('Oflaynsiz — lid olish uchun «Onlayn» ni tanlang');
  // «Nazorat» qatoridagi navbat — «Keyingi lid» ustunidagi son bilan bir manba (queue-summary).
  await expect(strip(page)).toContainText(/^NazoratNavbatda \d+ ta lid/);
  const queued = (await strip(page).innerText()).match(/Navbatda\s+(\d+) ta lid/)?.[1];
  await expect(page.getByText(`Navbatda: ${queued} ta lid`)).toBeVisible();
  await expect(strip(page)).toContainText('Operatorlar');
  await expect(page.getByRole('heading', { name: 'Bugun — siz' })).toBeVisible();
  await expect(page.getByText('real vaqtda')).toBeVisible();
  await expect(todayList(page)).not.toContainText('Bonus');
  await expect(page.getByRole('heading', { name: 'Ish qoidalari — qisqa' })).toBeVisible();
  await expect(page.getByText('Bugun hali qo‘ng‘iroq qilmadingiz')).toBeVisible();

  // Sahifa yangilansa ham ochiladi (to'g'ridan-to'g'ri manzil).
  await page.reload();
  await expect(pageTitle(page)).toHaveText('Ish joyi');
  await expect(page.getByTestId('forbidden-page')).toHaveCount(0);

  // Panelga qaytish: «Nazorat» qatoridagi «Navbat» va menyu.
  await strip(page).getByRole('link', { name: 'Navbat' }).click();
  await expect(page).toHaveURL(/\/supervisor$/);
  await expect(pageTitle(page)).toHaveText('Navbat');
  await mainNav(page).getByRole('link', { name: 'Ish joyi', exact: true }).click();
  await expect(page).toHaveURL(/\/operator$/);
  await strip(page).getByRole('link', { name: /Qizil ro‘yxat/ }).click();
  await expect(page).toHaveURL(/\/supervisor\/red-list$/);
});

test('TC4 + mezon 1: nazoratchi «Keyingi lid» → lid unga bron qilinadi (umumiy navbat tartibi, chegara va tanaffus qoidasi bir xil)', async ({ page }) => {
  await openWorkspace(page);
  await goOnline(page);
  await expect(page.getByText(/^Onlayn · \d{2}:\d{2}$/)).toBeVisible();
  await expect(nextButton(page)).toBeEnabled();

  await nextButton(page).click();
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Sarvar');
  await expect(card(page).getByTestId('booking-left')).toHaveText(/Bron: (10:00|09:5\d) qoldi/);
  await expect(page.getByTestId('operator-bookings')).toHaveText('1/5');
  await expect(page.getByRole('heading', { name: 'Bronlarim (1/5)' })).toBeVisible();
  // Faol lid ochiq — «Nazorat» qatori yashirin.
  await expect(strip(page)).toHaveCount(0);

  // Bron serverda nazoratchiniki: operator (Dilnoza R.) bronlari o'zgarmadi, nazoratchining ro'yxatida — L-1275.
  const mine = await apiAs(page, '900000004', '/operator/leads');
  expect((mine.body?.data as unknown as Array<{ id: string; status: string }>).map((lead) => `${lead.id}:${lead.status}`)).toEqual(['L-1275:BOOKED']);
  const operatorLeads = await apiAs(page, '900000003', '/operator/leads');
  expect((operatorLeads.body?.data as unknown as Array<{ id: string }>).map((lead) => lead.id)).not.toContain('L-1275');

  // Tanaffus qoidasi nazoratchiga ham: tanaffusda «Keyingi lid» — 409 OPERATOR_ON_BREAK.
  await apiAs(page, '900000004', '/operator/state', { method: 'PUT', body: { state: 'BREAK' } });
  const onBreak = await apiAs(page, '900000004', '/operator/leads/next', { method: 'POST' });
  expect(onBreak.status).toBe(409);
  expect(onBreak.body?.errorCode).toBe('OPERATOR_ON_BREAK');
  // Bron chegarasi (5) ham: 5 ta bron — 6-si 409 BOOKING_LIMIT_REACHED.
  await apiAs(page, '900000004', '/operator/state', { method: 'PUT', body: { state: 'ONLINE' } });
  for (let index = 0; index < 5; index += 1) expect((await apiAs(page, '900000004', '/operator/leads/next', { method: 'POST' })).status).toBe(200);
  const limit = await apiAs(page, '900000004', '/operator/leads/next', { method: 'POST' });
  expect(limit.status).toBe(409);
  expect(limit.body?.errorCode).toBe('BOOKING_LIMIT_REACHED');
});

test('TC2 + mezon 1: nazoratchi lid oldi va «Keyinroq» kiritdi → lid tarixida nazoratchi', async ({ page }) => {
  await openWorkspace(page);
  await goOnline(page);
  await takeAndCallLater(page);
  // Urinish nazoratchining o'zida: «Bugungi urinishlarim · 1» va «Rejalashtirilgan qo'ng'iroqlar — bugun» emas (ertaga).
  await expect(page.getByRole('heading', { name: /Bugungi urinishlarim · 1/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /L-1275/ })).toContainText('Sarvar');

  await page.goto('/supervisor/leads/L-1275');
  const history = page.getByRole('region', { name: 'Lid tarixi' }).getByRole('list');
  await expect(history).toBeVisible();
  // Bron («Bron qilindi · Rustam Q.») va natija («Qayta qo'ng'iroq · Rustam Q. · izoh») — ikkalasi ham nazoratchi nomidan;
  // keyingi qo'ng'iroq ham unda qoladi.
  await expect(history.getByRole('listitem').filter({ hasText: 'Bron qilindi' })).toContainText('Rustam Q.');
  await expect(history.getByRole('listitem').filter({ hasText: 'Rustam Q. · Nazoratchi qo‘ng‘iroq qildi' })).toContainText('Qayta qo‘ng‘iroq');
  await expect(history.getByRole('listitem').filter({ hasText: 'Keyingi qo‘ng‘iroq' })).toContainText('Rustam Q.');
});

test('TC3: AFFILIATE /operator → 403 sahifa; server ham 403', async ({ page }) => {
  await page.addInitScript(({ key, token }) => sessionStorage.setItem(key, token), { key: ACCESS_TOKEN_KEY, token: 'mock.900000001' });
  await page.goto('/operator');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(page.getByTestId('forbidden-page')).toContainText('/operator');
  const state = await apiAs(page, '900000001', '/operator/state');
  expect(state.status).toBe(403);
  const next = await apiAs(page, '900000001', '/operator/leads/next', { method: 'POST' });
  expect(next.status).toBe(403);
});

test('TC5: qaror «yo‘q» (VITE_SUPERVISOR_WORKSPACE=false) — menyu bandi yo‘q, /operator yopiq', async ({ page }) => {
  // Dev'dagi almashtirgich — build'dagi `VITE_SUPERVISOR_WORKSPACE=false` bilan bir xil natija (features.ts).
  await page.addInitScript(() => localStorage.setItem('elchi.dev.supervisorWorkspace', 'off'));
  await signIn(page, '900000004');
  await expect(page).toHaveURL(/\/supervisor$/);
  await expect(mainNav(page).getByRole('link')).toHaveText(['Boshqaruv paneli', /^Navbat/, 'Lidlar', 'Buyurtmalar', 'Operatorlar', 'Qo‘ng‘iroq yozuvlari', 'Telefoniya hisoboti', 'Qizil ro‘yxat']);
  // Yopiq ish joyida operator holati, bronlar va softfon so'rovlari ham yuborilmaydi (real tekshiruvda topilgan).
  const operatorCalls: string[] = [];
  page.on('request', (request) => {
    if (/\/api\/v1\/operator\//.test(request.url())) operatorCalls.push(`${request.method()} ${request.url()}`);
  });
  await page.goto('/operator');
  await expect(page.getByTestId('forbidden-page')).toBeVisible();
  await expect(page.getByRole('button', { name: /Oflayn/ })).toHaveCount(0);
  expect(operatorCalls).toEqual([]);
});

test('qurilma: nazoratchi telefonda «Faqat kompyuterda» (ruxsat qatorisiz), sensorli planshetda ish joyi ochiq', async ({ browser }) => {
  // FE-50 masofaviy ruxsati faqat operatorga (taklif §1, §3): nazoratchi-ish-joyi.mobil — telefonda ochilmaydi,
  // nazoratchi-ish-joyi.planshet — planshetda kompyuterdagidek.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await installMockApi(phone);
  const onPhone = await phone.newPage();
  await signIn(onPhone, '900000004');
  await onPhone.goto('/operator');
  const stub = onPhone.getByTestId('desktop-only');
  await expect(stub).toContainText('Ish joyi faqat kompyuterda');
  await expect(stub).toContainText('Kompyuter yoki planshetda oching');
  await expect(stub).not.toContainText('Admin ruxsat bersa');
  await expect(onPhone.getByTestId('operator-phone')).toContainText('Lid kompyuterdagi «Keyingi lid» orqali olinadi');
  await expect(strip(onPhone)).toContainText('Nazorat');
  await expect(onPhone.getByRole('heading', { name: 'Bugun — siz' })).toBeVisible();
  await expect(nextButton(onPhone)).toHaveCount(0);
  await phone.close();

  const tablet = await browser.newContext({ viewport: { width: 900, height: 1200 }, hasTouch: true });
  await installMockApi(tablet, { reset: false });
  const onTablet = await tablet.newPage();
  await signIn(onTablet, '900000004');
  await onTablet.goto('/operator');
  await expect(pageTitle(onTablet)).toHaveText('Ish joyi');
  await expect(nextButton(onTablet)).toBeVisible();
  await expect(onTablet.getByTestId('desktop-only')).toHaveCount(0);
  await expect(onTablet.getByTestId('operator-state-readonly')).toHaveCount(0);
  await expect(strip(onTablet)).toBeVisible();
  // Sensorli planshetdan ham holat o'zgaradi va lid olinadi (`X-Client-Platform: mobile`; masofadan ishlash cheklovi faqat operatorga).
  await onTablet.getByRole('button', { name: /Oflayn/ }).first().click();
  await onTablet.getByRole('menuitemradio', { name: /Onlayn/ }).click();
  await expect(onTablet.getByRole('button', { name: /Onlayn/ }).first()).toBeVisible();
  await nextButton(onTablet).click();
  await expect(card(onTablet).getByRole('heading', { level: 2 })).toHaveText('Sarvar');
  await tablet.close();
});

test('mezon 2: operator menyusi va ish joyi o‘zgarmaydi', async ({ page }) => {
  await signIn(page, '900000003');
  await expect(page).toHaveURL(/\/operator$/);
  await expect(mainNav(page).getByRole('link')).toHaveText(['Ish joyi', 'Rejalashtirilgan qo‘ng‘iroqlar', 'Mening qo‘ng‘iroqlarim', 'Mening buyurtmalarim', 'Smenam', 'Statistikam']);
  await expect(strip(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ish kunini boshlang' })).toBeVisible();
  await expect(page.getByTestId('next-reason')).toHaveText('Oflaynsiz — lid berilmaydi');
  await expect(page.getByRole('heading', { name: 'Bugun', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Statistikam' }).last()).toBeVisible();
  await expect(todayList(page)).toContainText('Bonus');
  await expect(page.getByRole('heading', { name: 'Ish qoidalari — qisqa' })).toHaveCount(0);
});

test('mezon 3: nazoratchi natijalari operator statistikasida alohida', async ({ page, browser }) => {
  const operatorBefore = await (async () => {
    await page.goto('/login');
    return apiAs(page, '900000003', `/operator/stats?from=${today()}&to=${today()}`);
  })();
  await openWorkspace(page);
  await expect(todayValue(page, 'Urinishlar')).toHaveText('0');
  await goOnline(page);
  await takeAndCallLater(page);

  // Nazoratchining o'z «Bugun — siz» i: 1 urinish.
  await expect(todayValue(page, 'Urinishlar')).toHaveText('1');
  await expect(todayValue(page, 'Tasdiqlangan')).toHaveText('0');
  // Operator statistikasi o'zgarmadi — urinish operatorga yozilmadi.
  const operatorAfter = await apiAs(page, '900000003', `/operator/stats?from=${today()}&to=${today()}`);
  expect(operatorAfter.body?.data?.attempts).toBe(operatorBefore.body?.data?.attempts);
  expect(operatorAfter.body?.data?.confirmed).toBe(operatorBefore.body?.data?.confirmed);

  // «Operatorlar» — backend nazoratchini ham queue-summary ga qo'shadi, ro'yxat va jamoa jamisida u yo'q.
  const summary = await apiAs(page, '900000004', '/operator/queue-summary');
  expect((summary.body?.data?.operators as Array<{ operatorId: string }>).map((item) => item.operatorId)).toContain('U-0004');
  await page.goto('/supervisor/operators');
  await expect(page.getByRole('table').first()).toContainText('Dilnoza R.');
  await expect(page.getByRole('table').first()).not.toContainText('Rustam Q.');

  // Admin hisoboti: nazoratchi qatori operatorlar orasida emas — «Nazoratchilar — ish joyida» guruhida, belgi bilan.
  const admin = await adminBrowser(browser);
  await admin.goto('/admin/reports/operators?davr=today');
  const table = admin.getByTestId('operators-table');
  await expect(table.getByTestId('operator-row').first()).toBeVisible();
  await expect(table.getByTestId('operator-row').filter({ hasText: 'Rustam Q.' })).toHaveCount(0);
  const desk = table.getByTestId('supervisor-row');
  await expect(desk).toHaveCount(1);
  await expect(desk).toContainText('Rustam Q.');
  await expect(desk).toContainText('Nazoratchi');
  await expect(table.getByTestId('supervisor-rows')).toContainText('Nazoratchilar — ish joyida');
  // Operatorlar jamisi va KPI — nazoratchisiz: backend jamisidan (nazoratchi urinishi bilan) 1 ayirilgan.
  const total = table.getByTestId('operators-total');
  await expect(total).toContainText('1 nazoratchi urinishlari jamiga qo‘shilmagan');
  await expect(desk.locator('td').nth(1)).toHaveText('1');
  const teamAttempts = (await total.locator('td').nth(1).innerText()).trim();
  const backend = await apiAs(page, '900000007', `/admin/metrics?from=${today()}&to=${today()}&groupBy=OPERATOR`);
  const backendTotal = (backend.body?.data?.leads as { totals: { attempts: number } }).totals.attempts;
  expect(Number(teamAttempts.replace(/\s/g, ''))).toBe(backendTotal - 1);
  await expect(admin.getByTestId('kpi-attempts')).toContainText(teamAttempts);
  await admin.context().close();
});

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());
}
