import { expect, test, type Page } from '@playwright/test';
import { receiveMockLead } from '../../src/mocks/handlers/leadOrders';
import { mockListAudit, mockListsMissing } from '../../src/mocks/handlers/moderationLists';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-45: «Taqiqlangan tovarlar va reklama qoidalari» (admin-taqiqlangan), moderatsiyadagi tekshiruv ro'yxati,
 * sotuvchi «Reklama qoidalari» sahifasi va firibgarlik markazidagi «Qora ro‘yxat». Mock — backend BE-64 (b0e9ab7):
 * `/admin/moderation/banned`, `/admin/moderation/checklist`, tasdiqda `checklist` ID lari, `/affiliate/ad-rules`,
 * `/admin/fraud/blacklist` + `…/{leadId}/release`; har o'zgarish auditda, telefon niqobli.
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
});

async function signInAdmin(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000007');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function signInSeller(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill('900000001');
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

const decision = (page: Page) => page.getByTestId('moderation-decision');
const approveButton = (page: Page) => decision(page).getByRole('button', { name: /Mahsulotni tasdiqlash/ });
const bannedTable = (page: Page) => page.getByTestId('banned-table');
const bannedRow = (page: Page, name: string) => bannedTable(page).getByRole('row').filter({ hasText: name });
const listAudit = (page: Page) => page.getByTestId('list-audit-lists');
const blacklistAudit = (page: Page) => page.getByTestId('list-audit-blacklist');

async function openBanned(page: Page) {
  await page.goto('/admin/moderation/banned');
  await expect(bannedRow(page, 'Tamaki va elektron sigaretlar')).toBeVisible();
}

async function addBanned(page: Page, { name, basis, category, reason }: { name: string; basis: string; category?: string; reason: string }) {
  await page.getByTestId('banned-add').click();
  const dialog = page.getByTestId('banned-add-dialog');
  await dialog.getByLabel('Tovar turi').fill(name);
  await dialog.getByLabel('Asos').fill(basis);
  if (category) await dialog.getByLabel('Toifa').selectOption(category);
  await dialog.getByLabel(/^Sabab/).fill(reason);
  const request = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith('/api/v1/admin/moderation/banned'));
  await dialog.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  return (await request).postDataJSON() as Record<string, unknown>;
}

/** Sahifa ichidan API (sessiya kukisi bilan) — UI chetlab o'tilganda server javobi. */
async function api(page: Page, method: string, path: string, body?: unknown) {
  return page.evaluate(async ({ method, path, body }) => {
    const response = await fetch(`/api/v1${path}`, { method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() as { message?: unknown; errorCode?: string } };
  }, { method, path, body });
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('Moderatsiya: tekshiruv ro‘yxati', () => {
  test('TC1 belgilanmagan band → «Tasdiqlash» yopiq; tanada belgilangan server bandlari, server ham to‘liqligini tekshiradi', async ({ page }) => {
    await signInAdmin(page);
    await page.goto('/admin/moderation?product=509');
    await expect(decision(page).getByRole('checkbox')).toHaveCount(5);
    // BAD bandi (tizim) bu mahsulotga qo'llanmaydi — belgilash yo'q.
    await expect(decision(page)).toContainText('Faqat BAD uchun majburiy. Bu mahsulot BAD emas — talab qilinmaydi.');
    await expect(approveButton(page)).toBeDisabled();
    const boxes = decision(page).getByRole('checkbox');
    for (let index = 0; index < 4; index += 1) await boxes.nth(index).check();
    await expect(decision(page).getByText('Qo‘llanadigan 5 bandning 4 tasi belgilandi')).toBeVisible();
    await expect(approveButton(page)).toBeDisabled();
    await boxes.nth(4).check();
    await expect(approveButton(page)).toBeEnabled();
    await boxes.nth(0).uncheck();
    await expect(approveButton(page)).toBeDisabled();

    // Server ham: tanasiz va to'liq bo'lmagan ro'yxat bilan tasdiqlamaydi (backend matnlari).
    const noBody = await api(page, 'POST', '/admin/products/509/approve', {});
    expect(noBody.status).toBe(400);
    expect(noBody.body.message).toContain('checklist tekshiruv ro‘yxati yuborilmagan (massiv bo‘lishi kerak)');
    const partial = await api(page, 'POST', '/admin/products/509/approve', { checklist: ['2'] });
    expect(partial.status).toBe(400);
    expect(partial.body.message).toBe('Tekshiruv ro‘yxati to‘liq emas: «Mijoz sharhlari ishlatilmagan», «Soxta chegirma yo‘q» belgilanmagan');
    const unknown = await api(page, 'POST', '/admin/products/509/approve', { checklist: ['2', '3', '4', '999'] });
    expect(unknown.body.message).toBe('Tekshiruv bandi topilmadi yoki o‘chirilgan — ro‘yxatni yangilang');

    // Ro'yxatga qo'shilgan band moderatsiyada yangi band bo'ladi.
    await page.goto('/admin/moderation/banned');
    await page.getByTestId('rule-add').click();
    const dialog = page.getByTestId('rule-add-dialog');
    await expect(dialog.getByRole('button', { name: 'Qo‘shish', exact: true })).toBeDisabled();
    await dialog.getByLabel('Qoida', { exact: true }).fill('«Oldin va keyin» rasmlari yo‘q');
    const created = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith('/admin/moderation/checklist'));
    await dialog.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
    expect((await created).postDataJSON()).toEqual({ title: '«Oldin va keyin» rasmlari yo‘q', scope: 'ALL' });
    await expect(page.getByTestId('rules-table')).toContainText('«Oldin va keyin» rasmlari yo‘q');

    await page.goto('/admin/moderation?product=509');
    await expect(decision(page).getByRole('checkbox')).toHaveCount(6);
    await expect(decision(page).getByText('Qo‘llanadigan 6 bandning 0 tasi belgilandi')).toBeVisible();
    for (const box of await decision(page).getByRole('checkbox').all()) await box.check();
    await approveButton(page).click();
    const approve = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith('/admin/products/509/approve'));
    await page.getByRole('dialog', { name: 'Mahsulotni tasdiqlaysizmi?' }).getByRole('button', { name: 'Tasdiqlash', exact: true }).click();
    const body = (await approve).postDataJSON() as { checklist: string[] };
    expect(Object.keys(body)).toEqual(['checklist']);
    expect([...body.checklist].sort()).toEqual(['101', '2', '3', '4']);
    await expect(page.getByText('Mahsulot tasdiqlandi', { exact: true })).toBeVisible();
  });

  test('TC4 toifa taqiqlangan → shu toifadagi yangi mahsulotda ogohlantirish, tasdiqlab bo‘lmaydi', async ({ page }) => {
    await signInAdmin(page);
    await openBanned(page);
    const body = await addBanned(page, { name: 'Go‘zallik apparatlari', basis: 'Yurist xulosasi, 19.12.2026', category: '14', reason: 'Sertifikatsiz apparatlar ko‘paydi' });
    expect(body).toEqual({ name: 'Go‘zallik apparatlari', reason: 'Sertifikatsiz apparatlar ko‘paydi', sourceDocument: 'Yurist xulosasi, 19.12.2026', categoryId: '14' });
    await expect(bannedRow(page, 'Go‘zallik apparatlari')).toContainText('Toifa: Go‘zallik va salomatlik');

    const product = page.waitForResponse((res) => /\/admin\/products\?/.test(res.url()) && res.request().method() === 'GET');
    await page.goto('/admin/moderation?product=509');
    const items = ((await (await product).json()) as { data: { items: Array<{ id: string; banned: unknown }> } }).data.items;
    expect(items.find((item) => item.id === '509')?.banned).toMatchObject({ name: 'Go‘zallik apparatlari', categoryId: '14' });
    const warning = page.getByTestId('moderation-banned-warning');
    await expect(warning).toContainText('Toifa taqiqlangan tovarlar ro‘yxatida');
    await expect(warning).toContainText('«Go‘zallik va salomatlik» toifasi «Go‘zallik apparatlari» bandiga tushadi.');
    await expect(warning).toContainText('Sabab: Sertifikatsiz apparatlar ko‘paydi');
    await expect(page.getByTestId('moderation-rule-banned')).toHaveAttribute('data-blocked');
    for (const box of await decision(page).getByRole('checkbox').all()) await box.check();
    await expect(approveButton(page)).toBeDisabled();
    await expect(decision(page).getByText('Toifa taqiqlangan — mahsulotni tasdiqlab bo‘lmaydi')).toBeVisible();

    // Boshqa toifadagi mahsulot (Bug‘li dazmol) — ogohlantirish yo'q.
    await page.goto('/admin/moderation?product=506');
    await expect(decision(page).getByRole('checkbox')).toHaveCount(5);
    await expect(page.getByTestId('moderation-banned-warning')).toHaveCount(0);
  });

  test('server tekshiruv ro‘yxatini bermasa (eski backend) — tasdiqlash yopiq, sababi yozilgan', async ({ page }) => {
    mockListsMissing.checklist = true;
    await signInAdmin(page);
    await page.goto('/admin/moderation?product=509');
    await expect(page.getByTestId('moderation-checks-error')).toContainText('Tekshiruv bandlari yuklanmadi — tasdiqlash yopiq.');
    for (const box of await decision(page).getByRole('checkbox').all()) await box.check();
    await expect(approveButton(page)).toBeDisabled();
  });
});

test.describe('Taqiqlangan tovarlar', () => {
  test('TC2 qo‘shilgan taqiq ro‘yxatda ko‘rinadi; kriteriy 2 — qo‘shish, tahrir, o‘chirish auditda', async ({ page }) => {
    await signInAdmin(page);
    await openBanned(page);
    const body = await addBanned(page, { name: 'Pirotexnika', basis: 'Yurist xulosasi, 19.12.2026', reason: 'Yong‘in xavfi' });
    expect(body).toEqual({ name: 'Pirotexnika', reason: 'Yong‘in xavfi', sourceDocument: 'Yurist xulosasi, 19.12.2026' });
    const row = bannedRow(page, 'Pirotexnika');
    await expect(row).toContainText('Yurist xulosasi, 19.12.2026');
    await expect(row).toContainText('Yong‘in xavfi');
    await expect(row).toContainText('Nodira K.');
    await expect(page.locator('.ant-notification-notice').last()).toContainText('Band qo‘shildi');

    // Qidiruv.
    await page.getByLabel('Ro‘yxatdan qidirish').fill('piro');
    await expect(bannedTable(page).getByRole('row')).toHaveCount(2);
    await page.getByLabel('Ro‘yxatdan qidirish').fill('');

    // Tahrir (sahifa ichida): sabab maydoni to'ldirilgan; tozalansa — saqlanmaydi; tanada faqat o'zgargan maydon.
    await row.getByRole('button', { name: /tahrirlash/ }).click();
    const edit = page.getByTestId('banned-edit-row');
    await expect(edit.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
    await edit.getByLabel('Asos').fill('Yong‘in xavfsizligi qoidalari');
    await edit.getByLabel(/^Sabab/).fill('');
    await expect(edit.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
    await edit.getByLabel(/^Sabab/).fill('Yong‘in xavfi');
    await expect(edit.getByLabel('Qamrov va misollar')).toBeDisabled();
    const patch = page.waitForRequest((req) => req.method() === 'PATCH' && /\/admin\/moderation\/banned\/\d+$/.test(req.url()));
    await edit.getByRole('button', { name: 'Saqlash' }).click();
    expect((await patch).postDataJSON()).toEqual({ sourceDocument: 'Yong‘in xavfsizligi qoidalari' });
    await expect(bannedRow(page, 'Pirotexnika')).toContainText('Yong‘in xavfsizligi qoidalari');

    // O'chirish — sabab majburiy (oynada), so'rov tanasiz.
    await bannedRow(page, 'Pirotexnika').getByRole('button', { name: /o‘chirish/ }).click();
    const remove = page.getByTestId('banned-delete-dialog');
    await expect(remove).toContainText('Sabab hozircha auditga yozilmaydi');
    await expect(remove.getByRole('button', { name: 'O‘chirish' })).toBeDisabled();
    await remove.getByLabel(/^Sabab/).fill('Ro‘yxatdan chiqarildi');
    const deleted = page.waitForRequest((req) => req.method() === 'DELETE' && /\/admin\/moderation\/banned\/\d+$/.test(req.url()));
    await remove.getByRole('button', { name: 'O‘chirish' }).click();
    expect((await deleted).postData()).toBeNull();
    await expect(bannedRow(page, 'Pirotexnika')).toHaveCount(0);

    await expect(listAudit(page)).toContainText('Taqiqlangan tovar qo‘shildi: Pirotexnika');
    await expect(listAudit(page)).toContainText('Taqiqlangan tovar o‘zgartirildi: Pirotexnika');
    await expect(listAudit(page)).toContainText('Taqiqlangan tovar o‘chirildi: Pirotexnika');
    await expect(listAudit(page)).toContainText('Yong‘in xavfi');
    const actions = mockListAudit().filter((entry) => entry.meta.name === 'Pirotexnika').map((entry) => [entry.action, entry.entityType, entry.actorName]);
    expect(actions).toEqual([
      ['moderation.banned.create', 'BannedItem', 'Nodira Karimova'],
      ['moderation.banned.update', 'BannedItem', 'Nodira Karimova'],
      ['moderation.banned.delete', 'BannedItem', 'Nodira Karimova'],
    ]);
  });

  test('TC6 sababsiz qo‘shish — «Qo‘shish» yopiq; server ham 400; takror nom — 409 matni', async ({ page }) => {
    await signInAdmin(page);
    await openBanned(page);
    await page.getByTestId('banned-add').click();
    const dialog = page.getByTestId('banned-add-dialog');
    await dialog.getByLabel('Tovar turi').fill('Pirotexnika');
    await dialog.getByLabel('Asos').fill('Yurist xulosasi');
    const submit = dialog.getByRole('button', { name: 'Qo‘shish', exact: true });
    await expect(submit).toBeDisabled();
    await dialog.getByLabel(/^Sabab/).fill('   ');
    await expect(submit).toBeDisabled();
    await dialog.getByLabel(/^Sabab/).fill('Yong‘in xavfi');
    await expect(submit).toBeEnabled();
    await dialog.getByLabel('Tovar turi').fill('tamaki va elektron sigaretlar');
    await submit.click();
    await expect(dialog).toContainText('«Tamaki va elektron sigaretlar» ro‘yxatda allaqachon bor');
    await dialog.getByRole('button', { name: 'Bekor qilish' }).click();

    // Backend: sababsiz so'rov — 400 VALIDATION_ERROR (UI chetlab o'tilsa ham saqlanmaydi), ortiqcha maydon ham.
    const noReason = await api(page, 'POST', '/admin/moderation/banned', { name: 'X', sourceDocument: 'Y' });
    expect(noReason.status).toBe(400);
    expect(noReason.body.errorCode).toBe('VALIDATION_ERROR');
    expect(noReason.body.message).toContain('reason sabab majburiy');
    const extra = await api(page, 'POST', '/admin/moderation/banned', { name: 'X', sourceDocument: 'Y', reason: 'Z', scope: 'misol' });
    expect(extra.body.message).toEqual(['property scope should not exist']);
  });

  test('tizim bandi («Dori vositasi emas») o‘chirilmaydi, doirasi o‘zgarmaydi', async ({ page }) => {
    await signInAdmin(page);
    await openBanned(page);
    const system = page.getByTestId('rule-row-1');
    await expect(system).toContainText('«Dori vositasi emas» yozuvi bor');
    await expect(system).toContainText('Tizim bandi');
    await expect(system.getByRole('button', { name: /o‘chirish/ })).toHaveCount(0);
    await system.getByRole('button', { name: /tahrirlash/ }).click();
    const dialog = page.getByTestId('rule-edit-dialog');
    await expect(dialog.getByRole('checkbox', { name: 'Faqat BAD toifasidagi mahsulotda' })).toBeDisabled();
    await expect(dialog).toContainText('Tizim bandi: o‘chirilmaydi va doirasi o‘zgarmaydi.');
    await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
    const response = await api(page, 'DELETE', '/admin/moderation/checklist/1');
    expect(response.status).toBe(409);
    expect(response.body.message).toBe('Tizim bandini o‘chirib bo‘lmaydi (BAD mahsulotda majburiy)');
  });

  test('server ro‘yxatni bermasa (404) — halol holat: qo‘shish yopiq', async ({ page }) => {
    mockListsMissing.banned = true;
    mockListsMissing.checklist = true;
    await signInAdmin(page);
    await page.goto('/admin/moderation/banned');
    await expect(page.getByTestId('banned-unavailable')).toContainText('Ro‘yxat serverda hali yo‘q');
    await expect(page.getByTestId('banned-add')).toBeDisabled();
    await expect(page.getByTestId('rules-unavailable')).toContainText('Qoidalar ro‘yxati serverda hali yo‘q');
    await expect(page.getByTestId('rule-add')).toBeDisabled();
    await expect(listAudit(page)).toBeVisible();
  });
});

test.describe('Sotuvchi: reklama qoidalari', () => {
  test('TC3 sotuvchi qoidalar sahifasini ochadi: taqiqlar va tekshiruv bandlari serverdan', async ({ page }) => {
    await signInSeller(page);
    await page.goto('/affiliate/offers');
    const rules = page.waitForResponse((res) => res.url().endsWith('/api/v1/affiliate/ad-rules') && res.status() === 200);
    await page.getByRole('button', { name: 'Reklama qoidalari' }).click();
    await rules;
    await expect(page).toHaveURL(/\/affiliate\/offers\/rules$/);
    await expect(page.getByRole('heading', { name: /Reklamani o‘zingiz tayyorlaysiz/ })).toBeVisible();
    await expect(page.getByTestId('rules-topics')).toContainText('Mumkin va taqiqlangan');
    await expect(page.getByTestId('rules-categories')).toContainText('Biologik faol qo‘shimchalar (BAD)');
    const banned = page.getByTestId('rules-banned-items');
    await expect(banned.getByRole('listitem')).toHaveCount(3);
    await expect(banned).toContainText('Tamaki va elektron sigaretlar — Sigaret, qizdiriladigan tamaki, vape va suyuqliklari reklamasi taqiqlangan');
    // Sahifada bor bandlar takrorlanmaydi; admin qo'shgan yangilari oxirida.
    await expect(page.getByTestId('rules-check-server')).toHaveText(['Mijoz sharhlari ishlatilmagan', 'Soxta chegirma yo‘q']);
    await expect(page.getByTestId('rules-penalties')).toBeVisible();
    await expect(page.getByTestId('rules-docs')).toBeVisible();

    // Toifa tanlansa — maxsus qoidalar.
    await page.goto('/affiliate/offers/rules?toifa=bad');
    await expect(page.getByTestId('rules-special')).toContainText('«Dori vositasi emas» yozuvi majburiy');

    // Offer sahifasidagi «Hammasi» havolasi.
    await page.goto('/affiliate/offers/501');
    await page.locator('section[data-rules]').getByRole('link', { name: /Hammasi/ }).click();
    await expect(page).toHaveURL(/\/affiliate\/offers\/rules$/);
  });
});

test.describe('Qora ro‘yxat', () => {
  test('kriteriy 3: telefon hamma joyda niqobli; qidiruv faqat to‘liq raqam bilan', async ({ page }) => {
    await signInAdmin(page);
    const first = page.waitForRequest((req) => req.url().includes('/admin/fraud/blacklist?') && req.url().includes('limit=100'));
    await page.goto('/admin/fraud/blacklist');
    expect([...new URL((await first).url()).searchParams.keys()].sort()).toEqual(['limit', 'page']);
    const list = page.getByTestId('blacklist-table');
    await expect(list.locator('tbody tr')).toHaveCount(2);
    await expect(list.getByTestId('blacklist-row-1250')).toContainText('+998 ** *** 01 23');
    await expect(list.getByTestId('blacklist-row-1250')).toContainText('Rustam');
    await expect(list.getByTestId('blacklist-row-1250')).toContainText('3 marta rad etgan');
    await expect(list.getByTestId('blacklist-row-1250')).toContainText('L-1201, L-1233, L-1250');
    await expect(list.getByTestId('blacklist-row-1092')).toContainText('+998 ** *** 45 67');
    await expect(page.getByRole('tab', { name: /Qora ro‘yxat/ })).toContainText('2');

    // Chala raqam — izoh, so'rov yo'q; to'liq raqam — `phone=+998…`.
    let partial = false;
    page.on('request', (req) => { if (req.url().includes('/admin/fraud/blacklist?') && req.url().includes('phone=')) partial = true; });
    await page.getByLabel('To‘liq telefon raqami').fill('0123');
    await expect(page.getByTestId('blacklist-search-hint')).toContainText('Raqamni to‘liq kiriting');
    await page.waitForTimeout(500);
    expect(partial).toBe(false);
    const search = page.waitForRequest((req) => req.url().includes('phone=%2B998935550123'));
    await page.getByLabel('To‘liq telefon raqami').fill('93 555 01 23');
    await search;
    await expect(list.locator('tbody tr')).toHaveCount(1);

    const text = await page.locator('main').innerText();
    for (const digits of ['935550123', '93 555 01', '901234567', '90 123 45']) expect(text).not.toContain(digits);
  });

  test('TC5 raqam qora ro‘yxatdan chiqarildi → shu raqamdan yangi lid belgisiz navbatda; kriteriy 2 — audit', async ({ page }) => {
    await signInAdmin(page);
    // Qora ro'yxatdagi raqamdan lid ham navbatga tushadi (backend), tarixida belgi bor.
    const marked = receiveMockLead({ name: 'Rustam', phone: '+998935550123' });
    expect(marked).toMatchObject({ status: 'NEW', inReview: false });
    await page.goto(`/admin/leads/${marked.id}`);
    await expect(page.getByText('Qora ro‘yxat belgisi', { exact: true })).toBeVisible();
    await expect(page.getByText('Tizim · Bu raqam 3 marta rad etgan', { exact: true })).toBeVisible();
    await expect(page.locator('main')).not.toContainText('EQ-04');

    await page.goto('/admin/fraud/blacklist');
    await page.getByTestId('blacklist-remove-1250').click();
    const remove = page.getByTestId('blacklist-remove-dialog');
    await expect(remove).toContainText('+998 ** *** 01 23');
    await expect(remove).toContainText('L-1201, L-1233, L-1250');
    const submit = remove.getByRole('button', { name: 'Chiqarish', exact: true });
    await expect(submit).toBeDisabled();
    await remove.getByLabel(/^Sabab/).fill('ab');
    await expect(remove).toContainText('Sabab kamida 3 belgi');
    await expect(submit).toBeDisabled();
    await remove.getByLabel(/^Sabab/).fill('Mijoz bilan gaplashildi — raqobatchi emas');
    const release = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith('/admin/fraud/blacklist/1250/release'));
    await submit.click();
    expect((await release).postDataJSON()).toEqual({ reason: 'Mijoz bilan gaplashildi — raqobatchi emas' });
    await expect(page.locator('.ant-notification-notice').last()).toContainText('+998 ** *** 01 23 qora ro‘yxatdan chiqarildi');
    await expect(page.getByTestId('blacklist-row-1250')).toHaveCount(0);
    await expect(blacklistAudit(page)).toContainText('Qora ro‘yxatdan chiqarildi: ****0123');
    await expect(blacklistAudit(page)).toContainText('Mijoz bilan gaplashildi — raqobatchi emas');
    expect(mockListAudit().filter((entry) => entry.action === 'lead.blacklist.release' && entry.entityId === '1250').map((entry) => [entry.entityType, entry.actorName, entry.meta.phone])).toEqual([
      ['Lead', 'Nodira Karimova', '****0123'],
    ]);
    // Takror chiqarish — backend 409 matni.
    const again = await api(page, 'POST', '/admin/fraud/blacklist/1250/release', { reason: 'Yana' });
    expect(again.status).toBe(409);
    expect(again.body.message).toBe('Raqam qora ro‘yxatda emas (hisobdagi rad etishlar: 0)');

    // Chiqarilgach — shu raqamdan yangi lid odatdagidek navbatda, belgisiz.
    const fresh = receiveMockLead({ name: 'Rustam', phone: '+998935550123' });
    expect(fresh.inReview).toBe(false);
    await page.goto(`/admin/leads/${fresh.id}`);
    await expect(page.getByText('navbatda 1-o‘rin').first()).toBeVisible();
    await expect(page.getByText('Qora ro‘yxat belgisi', { exact: true })).toHaveCount(0);
  });
});

test.describe('Telefon (360px)', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('gorizontal aylantirish yo‘q: taqiqlar, qora ro‘yxat', async ({ page }) => {
    await signInAdmin(page);
    await page.goto('/admin/moderation/banned');
    await expect(page.getByTestId('banned-list')).toBeVisible();
    await noHorizontalScroll(page);
    await page.getByRole('button', { name: '1-band: amallar' }).click();
    await expect(page.getByTestId('list-item-sheet')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/admin/fraud/blacklist');
    await expect(page.getByTestId('blacklist-cards')).toBeVisible();
    await noHorizontalScroll(page);
  });

  test('sotuvchi qoidalari telefonda', async ({ page }) => {
    await signInSeller(page);
    await page.goto('/affiliate/offers/rules');
    await expect(page.getByTestId('rules-topics')).toBeVisible();
    await noHorizontalScroll(page);
  });
});
