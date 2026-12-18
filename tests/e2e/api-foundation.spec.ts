import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';
import { pageTitle } from './support/shell';

/**
 * FE-02: API klient, sessiya va umumiy mock'lar. Barcha javoblar `src/mocks` dagi MSW
 * handler'laridan — `npm run dev` (backendsiz) bilan bir xil.
 */
async function signIn(page: Page, phone: string, password = 'Secure123') {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill(password);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

test('TC1: operator ish joyi mock ma’lumot bilan ochiladi — bronlar, rejalashtirilgan qo‘ng‘iroqlar, statistika, holat', async ({ page }) => {
  await signIn(page, '900000003');
  await expect(page).toHaveURL(/\/operator$/);
  await expect(pageTitle(page)).toHaveText('Ish joyi');

  await expect(page.getByRole('heading', { name: 'Bronlarim (1/5)' })).toBeVisible();
  await expect(page.getByText('Aziza', { exact: true })).toBeVisible();
  // Qo'ng'iroqlar vaqti «hozir»ga nisbatan — yarim tunda ertangi kunga o'tadi, shuning uchun faqat blok.
  await expect(page.getByRole('heading', { name: 'Rejalashtirilgan qo‘ng‘iroqlar — bugun' })).toBeVisible();
  await expect(page.getByTestId('operator-bookings')).toHaveText('1/5');
  await expect(page.locator('dd').first()).toHaveText('38');

  const online = page.getByRole('radio', { name: 'Onlayn' });
  await expect(page.getByRole('radio', { name: 'Oflayn' })).toHaveAttribute('aria-checked', 'true');
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
});

test('TC1: sotuvchi bosh sahifasi mock ma’lumot bilan — bugungi ko‘rsatkichlar va 7 kun', async ({ page }) => {
  await signIn(page, '900000001');
  await expect(page).toHaveURL(/\/affiliate$/);
  await expect(page.getByRole('heading', { name: 'Bugun', exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Bugun' }).getByRole('listitem')).toHaveCount(5);
  // Sukut — grafik (7 ustun); «Jadval»da 7 kun + «Jami» qatori (FE-04: sotuvchi-bosh).
  const revenue = page.getByRole('region', { name: 'Daromad kunlar bo‘yicha' });
  await expect(revenue.getByTestId('income-bar')).toHaveCount(7);
  await revenue.getByRole('radio', { name: 'Jadval' }).click();
  await expect(revenue.locator('tbody tr.ant-table-row')).toHaveCount(7);
  await expect(revenue.locator('.ant-table-summary')).toContainText('Jami');
});

test('TC2: ikkinchi tab ochildi → qayta login so‘ralmaydi; chiqish hamma tabda', async ({ context, page }) => {
  await signIn(page, '900000003');
  await expect(page).toHaveURL(/\/operator$/);

  // Birinchi tab ochiq: sessiya undan olinadi, refresh ham kerak emas.
  const refreshCalls: string[] = [];
  context.on('request', (request) => { if (request.url().endsWith('/auth/refresh')) refreshCalls.push(request.url()); });
  const second = await context.newPage();
  await second.goto('/operator/calls');
  await expect(pageTitle(second)).toHaveText('Mening qo‘ng‘iroqlarim');
  expect(refreshCalls).toEqual([]);

  // Ochiq tab qolmasa — refresh cookie orqali jim tiklanadi.
  await page.close();
  await second.close();
  const third = await context.newPage();
  await third.goto('/operator');
  await expect(pageTitle(third)).toHaveText('Ish joyi');
  expect(refreshCalls.length).toBe(1);

  // Bir tabda «Chiqish» — ikkinchisi ham login'ga.
  const fourth = await context.newPage();
  await fourth.goto('/operator');
  await expect(pageTitle(fourth)).toHaveText('Ish joyi');
  await third.getByTestId('user-menu-button').click();
  await third.getByRole('menuitem', { name: 'Chiqish' }).click();
  await expect(third).toHaveURL(/\/login$/);
  await expect(fourth).toHaveURL(/\/login$/);
});

test('TC3: CSV yuklab olish — fayl nomi, UTF-8 BOM, «;» ajratgich va toast', async ({ page }) => {
  await signIn(page, '900000001');
  // CSV — «Statistika» eksport oynasidan (bosh sahifada eksport yo'q — sotuvchi-bosh).
  await page.goto('/affiliate/stats');
  await page.getByTestId('stats-funnel').waitFor();

  await page.getByRole('button', { name: 'Eksport', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /Eksport — Statistika/ });
  // «Eksport ▾» menyu bo'lsa (FE-06, sotuvchi-statistika) — avval «CSV».
  const csv = page.getByRole('menuitem', { name: /^CSV/ });
  await expect(dialog.or(csv)).toBeVisible();
  if (await csv.isVisible()) await csv.click();
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Eksport qilish' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^statistika_\d{2}\.\d{2}-\d{2}\.\d{2}\.\d{4}\.csv$/);

  const bytes = await readFile(await download.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.subarray(3).toString('utf8').trimEnd().split('\r\n');
  expect(lines[0]).toBe('Sana;Kliklar;Lidlar;Yaroqli;Tasdiqlangan;Yetkazilgan;Rad etilgan;Daromad;Ushlab turilgan;Mavjud');
  expect(lines).toHaveLength(9);
  expect(lines[1]).toMatch(/^\d{2}\.\d{2}\.\d{4};\d+;/);
  expect(lines[8]).toMatch(/^Jami;\d+;/);
  await expect(page.getByText(`Fayl yuklab olindi: ${download.suggestedFilename()} · 8 ta qator`)).toBeVisible();
});

test('sessiya tugadi → sahifa joyida, oynada parol bilan qayta kirish', async ({ page }) => {
  await signIn(page, '900000003');
  await expect(page).toHaveURL(/\/operator$/);

  // Server sessiyani bekor qildi: har so'rov va refresh 401.
  const expire = (route: import('@playwright/test').Route) => route.fulfill({ status: 401, json: { statusCode: 401, errorCode: 'UNAUTHENTICATED', message: 'Sessiya tugagan' } });
  await page.route('**/api/v1/operator/**', expire);
  await page.route('**/api/v1/auth/refresh', expire);
  const dialog = page.getByTestId('session-expired');
  // Har qanday keyingi so'rov (holatni almashtirish yoki jonli yangilanish) 401 → oyna.
  // Jonli so'rov bizdan oldin yetib kelsa, oyna tugmani yopib qo'yadi — bu ham to'g'ri.
  await page.getByRole('radio', { name: 'Onlayn' }).click({ timeout: 3_000 }).catch(() => undefined);
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog).toContainText('Dilnoza R. · Operator');
  await expect(dialog).toContainText('Panel: Ish joyi');
  await expect(pageTitle(page)).toHaveText('Ish joyi');

  await page.unroute('**/api/v1/operator/**', expire);
  await page.unroute('**/api/v1/auth/refresh', expire);
  await dialog.getByLabel('Parol').fill('xato');
  await dialog.getByRole('button', { name: 'Kirish' }).click();
  await expect(dialog).toContainText('Telefon raqami yoki parol noto‘g‘ri');
  await dialog.getByLabel('Parol').fill('Secure123');
  await dialog.getByRole('button', { name: 'Kirish' }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText('Qayta kirdingiz. Sahifa va kiritganlaringiz joyida.')).toBeVisible();
  await expect(page).toHaveURL(/\/operator$/);
});

test('aloqa uzildi → banner «… dan beri», tiklanganda «Aloqa tiklandi» va 4 s da yopiladi', async ({ context, page }) => {
  await signIn(page, '900000001');
  await expect(pageTitle(page)).toHaveText('Bosh sahifa');
  // Sarlavha karkasda sahifa modulidan oldin chiqadi: modullar yuklanib bo'lmasdan aloqa uzilsa, ilova sahifani qayta
  // yuklaydi va banner yo'qoladi. Sahifa bloki chizilgach — hamma modul yuklangan.
  await expect(page.getByRole('region', { name: 'Bugungi xabarlar' })).toBeVisible();

  await context.setOffline(true);
  const banner = page.getByTestId('connection-banner');
  await expect(banner).toHaveAttribute('data-state', 'offline');
  await expect(banner).toContainText('Internet aloqasi yo‘q');
  await expect(banner).toContainText('dan beri');

  await context.setOffline(false);
  await expect(banner).toHaveAttribute('data-state', 'restored');
  await expect(banner).toContainText('Aloqa tiklandi');
  await expect(banner).toBeHidden({ timeout: 6_000 });
});

test('blok yuklanmadi → «Xato raqami» va 429 da kutish sanog‘i', async ({ page }) => {
  let status = 500;
  await page.route('**/api/v1/affiliate/stats**', (route) => route.fulfill({
    status,
    headers: status === 429 ? { 'Retry-After': '30' } : {},
    json: { statusCode: status, errorCode: status === 429 ? 'RATE_LIMITED' : 'INTERNAL_ERROR', message: 'xato', requestId: 'req-7f3a' },
  }));
  await signIn(page, '900000001');

  // Bloklar alohida yuklanadi (sotuvchi-bosh 1-bo'lim): statistika ochilmasa ham xabarlar ko'rinadi.
  await expect(page.getByRole('region', { name: 'Bugungi xabarlar' })).toBeVisible();
  const error = page.getByRole('region', { name: 'Bugun', exact: true }).getByTestId('load-error');
  await expect(error).toContainText('Ma’lumotni yuklab bo‘lmadi');
  await expect(error).toContainText('Xato raqami: req-7f3a');
  await expect(error).toContainText('60 soniyadan keyin o‘zi qayta urinadi');

  status = 429;
  await page.reload();
  await expect(error).toContainText('So‘rovlar juda tez yuborildi');
  await expect(error.getByRole('button', { name: /^Qayta urinish · \d+$/ })).toBeDisabled();
});

// ── QA 12-16: kontrakt backend dev (be908a7) bilan sinxron — mock javoblari haqiqiy DTO shaklida ──

interface OpenApiSchema {
  $ref?: string;
  allOf?: OpenApiSchema[];
  oneOf?: OpenApiSchema[];
  anyOf?: OpenApiSchema[];
  nullable?: boolean;
  type?: string;
  format?: string;
  enum?: unknown[];
  items?: OpenApiSchema;
  properties?: Record<string, OpenApiSchema>;
  required?: string[];
}
interface OpenApiSpec {
  paths: Record<string, Record<string, { responses: Record<string, { content?: Record<string, { schema?: OpenApiSchema }> }> }>>;
  components: { schemas: Record<string, OpenApiSchema> };
}

/** Qiymat sxemaga mosmi: majburiy kalitlar, turlar, null faqat `nullable` da, enum, sana. Ortiqcha kalit xato emas (taklif maydonlari). */
function schemaProblems(spec: OpenApiSpec, schema: OpenApiSchema, value: unknown, path: string): string[] {
  if (value === null && schema.nullable) return [];
  if (schema.$ref) return schemaProblems(spec, spec.components.schemas[schema.$ref.split('/').at(-1) ?? ''] ?? {}, value, path);
  if (value === null) return [`${path}: null — sxemada nullable emas`];
  const problems: string[] = [];
  for (const part of schema.allOf ?? []) problems.push(...schemaProblems(spec, part, value, path));
  const variants = schema.oneOf ?? schema.anyOf;
  if (variants && !variants.some((part) => schemaProblems(spec, part, value, path).length === 0)) problems.push(`${path}: hech bir variantga mos emas`);
  if (schema.enum && !schema.enum.includes(value)) problems.push(`${path}: ${JSON.stringify(value)} — ruxsat etilganlar ichida yo'q`);
  if (schema.type === 'array') {
    if (!Array.isArray(value)) return [...problems, `${path}: massiv emas`];
    value.forEach((item, index) => problems.push(...schemaProblems(spec, schema.items ?? {}, item, `${path}[${index}]`)));
  }
  if (schema.type === 'string' && typeof value !== 'string') problems.push(`${path}: satr emas`);
  if (schema.type === 'string' && schema.format === 'date-time' && typeof value === 'string' && Number.isNaN(Date.parse(value))) problems.push(`${path}: sana emas («${value}»)`);
  if (schema.type === 'number' && typeof value !== 'number') problems.push(`${path}: son emas`);
  if (schema.type === 'integer' && !Number.isInteger(value)) problems.push(`${path}: butun son emas`);
  if (schema.type === 'boolean' && typeof value !== 'boolean') problems.push(`${path}: boolean emas`);
  if (schema.properties || schema.type === 'object') {
    if (typeof value !== 'object' || Array.isArray(value)) return [...problems, `${path}: obyekt emas`];
    const record = value as Record<string, unknown>;
    for (const key of schema.required ?? []) if (!(key in record)) problems.push(`${path}.${key}: majburiy, lekin yo'q`);
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      if (key in record) problems.push(...schemaProblems(spec, child, record[key], `${path}.${key}`));
    }
  }
  return problems;
}

/** Sessiya cookie'si bilan GET (brauzer orqali — mock ushlaydi): holat va `data`. */
async function getData(page: Page, url: string): Promise<{ status: number; data: unknown }> {
  return page.evaluate(async (target) => {
    const response = await fetch(target);
    const json = (await response.json()) as { data?: unknown };
    return { status: response.status, data: json.data };
  }, url);
}

/** GET javobi 200 va kontraktdagi 200 sxemasiga mos; `data` qaytadi. */
async function expectContract(page: Page, spec: OpenApiSpec, contractPath: string, url: string): Promise<unknown> {
  const schema = spec.paths[contractPath]?.get?.responses['200']?.content?.['application/json']?.schema;
  expect(schema, `${contractPath}: kontraktda GET 200 sxemasi`).toBeTruthy();
  const { status, data } = await getData(page, url);
  expect(status, url).toBe(200);
  expect(schemaProblems(spec, schema ?? {}, data, url)).toEqual([]);
  return data;
}

const readContract = async () => JSON.parse(await readFile('contract/openapi.json', 'utf8')) as OpenApiSpec;
const tashkentDay = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(Date.now() + offset * 86_400_000));

async function smsSignIn(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
}

/** Sahifada yiqilish izlari: «null», «undefined», «Invalid Date», «NaN» matn bo'lib chiqmasin. */
async function expectNoRawValues(page: Page) {
  await expect(page.locator('body')).not.toContainText(/\bnull\b|\bundefined\b|Invalid Date|\bNaN\b/);
}

test('QA 12-16: optovik — backendga qo‘shilgan GET endpointlar mock javobi kontrakt DTO siga mos', async ({ page }) => {
  const spec = await readContract();
  await smsSignIn(page, '900000002');
  await expect(page).toHaveURL(/\/wholesaler$/);
  const period = `from=${tashkentDay(-29)}&to=${tashkentDay()}`;
  const base = '/api/v1/wholesaler';
  await expectContract(page, spec, `${base}/profile`, `${base}/profile`);
  await expectContract(page, spec, `${base}/documents`, `${base}/documents`);
  await expectContract(page, spec, `${base}/stock/lots`, `${base}/stock/lots`);
  await expectContract(page, spec, `${base}/stock/movements`, `${base}/stock/movements?${period}`);
  await expectContract(page, spec, `${base}/stock/defects`, `${base}/stock/defects`);
  await expectContract(page, spec, `${base}/stock/in-progress`, `${base}/stock/in-progress`);
  await expectContract(page, spec, `${base}/products/{id}/sales`, `${base}/products/501/sales?${period}`);
  await expectContract(page, spec, `${base}/products/{id}/returns`, `${base}/products/501/returns`);
});

test('QA 12-16: moliya va admin — sverka (kutilayotgan, kechikkan) va optovik kartasi mock javobi kontraktga mos', async ({ page, browser }) => {
  const spec = await readContract();
  await signIn(page, '900000006');
  await expect(page).toHaveURL(/\/finance/);
  const base = '/api/v1/admin/finance/reconciliation';
  const period = `from=${tashkentDay(-29)}&to=${tashkentDay()}`;
  const days = (await expectContract(page, spec, `${base}/days`, `${base}/days?${period}`)) as Array<{ day: string }>;
  expect(days.length).toBeGreaterThan(0);
  await expectContract(page, spec, `${base}/items`, `${base}/items?day=${days[0].day}`);
  const awaiting = (await expectContract(page, spec, `${base}/awaiting`, `${base}/awaiting?${period}`)) as Array<{ day: string }>;
  expect(awaiting.length).toBeGreaterThan(0);
  const items = (await expectContract(page, spec, `${base}/awaiting/items`, `${base}/awaiting/items?day=${awaiting[0].day}`)) as { items: Array<{ elchiStatus: unknown; receivedAt: unknown }> };
  // Kutilayotgan posilkada Elchi hali hech narsa yubormagan — holat va vaqt null (backend kabi).
  expect(items.items.length).toBeGreaterThan(0);
  expect(items.items.every((item) => item.elchiStatus === null && item.receivedAt === null)).toBe(true);
  await expectContract(page, spec, `${base}/late`, `${base}/late`);

  // Admin — o'sha mock bazasi, alohida kontekstda yangi sessiya.
  const adminContext = await browser.newContext();
  await installMockApi(adminContext, { reset: false });
  const admin = await adminContext.newPage();
  await signIn(admin, '900000007');
  await expect(admin).not.toHaveURL(/\/login/);
  await expectContract(admin, spec, '/api/v1/admin/wholesalers', '/api/v1/admin/wholesalers');
  await expectContract(admin, spec, '/api/v1/admin/wholesalers/{id}', '/api/v1/admin/wholesalers/7');
  await adminContext.close();
});

test('QA 12-16: o‘tkazmasi kelmagan kun va o‘tkazmaga kirmagan posilka — bo‘sh qiymatlar «null»/«Invalid Date» bo‘lib chiqmaydi', async ({ page, context }) => {
  await signIn(page, '900000006');
  await expect(page).toHaveURL(/\/finance/);
  // Kutilayotgan kun: hamma posilkada `elchiStatus`, `receivedAt` — null.
  await page.getByRole('button', { name: /Elchi o‘tkazmasi hali kelmagan/ }).first().click();
  await expect(page.getByRole('heading', { name: /o‘tkazmasi hali kelmagan/ })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Posilkalar sverkasi' }).getByRole('row').nth(1)).toBeVisible();
  await expectNoRawValues(page);

  // Qisman o'tkazilgan kun: L-1110 o'tkazmaga kirmagan — Elchi holati va kelgan vaqti null.
  await context.addCookies([{ name: 'mockReconScenario', value: 'partial', url: test.info().project.use.baseURL }]);
  await page.goto('/finance');
  await expect(page.getByRole('heading', { name: /keyingi o‘tkazmada kutilmoqda/ })).toBeVisible();
  const tabs = page.getByRole('tablist', { name: 'Sverka holati' });
  await tabs.getByRole('tab', { name: /Kutilmoqda/ }).click();
  const row = page.getByRole('table', { name: 'Posilkalar sverkasi' }).getByRole('row').filter({ hasText: /^L-1110 ·/ });
  await expect(row).toBeVisible();
  await expectNoRawValues(page);
});

test('QA 12-16: o‘zi ro‘yxatdan o‘tgan optovik (`invitedAt` null) — «Kabinetga kirish» qatori yiqilmaydi', async ({ page }) => {
  const own = db.inbound.wholesalers.find((item) => item.ownerUserId === 'U-0002');
  expect(own?.cabinet).toBeTruthy();
  if (own?.cabinet) own.cabinet = { ...own.cabinet, invitedAt: null };
  await smsSignIn(page, '900000002');
  await expect(page).toHaveURL(/\/wholesaler$/);
  await page.goto('/wholesaler/profile');
  const access = page.getByRole('region', { name: 'Kabinetga kirish', exact: true });
  await expect(access).toBeVisible({ timeout: 15_000 });
  await expect(access).toContainText(/o‘zi ro‘yxatdan o‘tgan · \d/);
  await expect(access).not.toContainText('admin taklifi');
  await expectNoRawValues(page);
});
