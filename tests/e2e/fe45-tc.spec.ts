import { expect, test, type Page } from '@playwright/test';
import { receiveMockLead } from '../../src/mocks/handlers/leadOrders';
import { mockListAudit, mockListsMissing } from '../../src/mocks/handlers/moderationLists';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-45: «Taqiqlangan tovarlar va reklama qoidalari» (admin-taqiqlangan), moderatsiyadagi tekshiruv ro'yxati,
 * sotuvchi «Reklama qoidalari» sahifasi va firibgarlik markazidagi «Qora ro‘yxat». Mock — taklif API
 * (docs/api-taklif/fe-45-taqiqlangan.md): sababsiz 400, har o'zgarish auditda, telefon niqobli.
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
const leadRows = (page: Page) => page.getByTestId('lead-row');
const leadTab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Lid holatlari' }).getByRole('tab', { name: new RegExp(`^${name}`) });

async function openBanned(page: Page) {
  await page.goto('/admin/moderation/banned');
  await expect(bannedTable(page).getByRole('row').filter({ hasText: 'Tamaki va elektron sigaretlar' })).toBeVisible();
}

async function addBanned(page: Page, { name, basis, category, reason }: { name: string; basis: string; category?: string; reason: string }) {
  await page.getByTestId('banned-add').click();
  const dialog = page.getByTestId('banned-add-dialog');
  await dialog.getByLabel('Tovar turi').fill(name);
  await dialog.getByLabel('Asos').fill(basis);
  if (category) await dialog.getByLabel('Toifa').selectOption(category);
  await dialog.getByLabel(/^Sabab/).fill(reason);
  await dialog.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('Moderatsiya: tekshiruv ro‘yxati', () => {
  test('TC1 belgilanmagan band → «Tasdiqlash» yopiq; bandlar ro‘yxatlardan (qo‘shilgan qoida ham)', async ({ page }) => {
    await signInAdmin(page);
    await page.goto('/admin/moderation?product=509');
    await expect(decision(page).getByRole('checkbox')).toHaveCount(5);
    await expect(approveButton(page)).toBeDisabled();
    const boxes = decision(page).getByRole('checkbox');
    for (let index = 0; index < 4; index += 1) await boxes.nth(index).check();
    await expect(decision(page).getByText('Qo‘llanadigan 5 bandning 4 tasi belgilandi')).toBeVisible();
    await expect(approveButton(page)).toBeDisabled();
    await boxes.nth(4).check();
    await expect(approveButton(page)).toBeEnabled();
    await boxes.nth(0).uncheck();
    await expect(approveButton(page)).toBeDisabled();

    // Ro'yxatga qo'shilgan mahsulot qoidasi moderatsiyada yangi band bo'ladi.
    await page.goto('/admin/moderation/banned');
    await page.getByTestId('rule-add').click();
    const dialog = page.getByTestId('rule-add-dialog');
    await dialog.getByLabel('Qoida', { exact: true }).fill('«Oldin va keyin» rasmlari yo‘q');
    await expect(dialog.getByRole('button', { name: 'Qo‘shish', exact: true })).toBeDisabled();
    await dialog.getByLabel(/^Sabab/).fill('Yurist xulosasi, 19.12.2026');
    await dialog.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
    await expect(page.getByTestId('rules-table')).toContainText('«Oldin va keyin» rasmlari yo‘q');

    await page.goto('/admin/moderation?product=509');
    await expect(decision(page).getByRole('checkbox')).toHaveCount(6);
    await expect(decision(page).getByRole('checkbox', { name: /«Oldin va keyin» rasmlari yo‘q/ })).toBeVisible();
    await expect(decision(page).getByText('Qo‘llanadigan 6 bandning 0 tasi belgilandi')).toBeVisible();
    await expect(approveButton(page)).toBeDisabled();
  });

  test('TC4 toifa taqiqlangan → shu toifadagi yangi mahsulotda ogohlantirish, tasdiqlab bo‘lmaydi', async ({ page }) => {
    await signInAdmin(page);
    await openBanned(page);
    await addBanned(page, { name: 'Go‘zallik apparatlari', basis: 'Yurist xulosasi, 19.12.2026', category: '14', reason: 'Sertifikatsiz apparatlar ko‘paydi' });
    await expect(bannedTable(page)).toContainText('Toifa: Go‘zallik va salomatlik');

    await page.goto('/admin/moderation?product=509');
    const warning = page.getByTestId('moderation-banned-warning');
    await expect(warning).toContainText('Toifa taqiqlangan tovarlar ro‘yxatida');
    await expect(warning).toContainText('«Go‘zallik va salomatlik» toifasi «Go‘zallik apparatlari» bandiga tushadi.');
    await expect(warning).toContainText('Asos: Yurist xulosasi, 19.12.2026');
    await expect(page.getByTestId('moderation-rule-banned')).toHaveAttribute('data-blocked');
    for (const box of await decision(page).getByRole('checkbox').all()) await box.check();
    await expect(approveButton(page)).toBeDisabled();
    await expect(decision(page).getByText('Toifa taqiqlangan — mahsulotni tasdiqlab bo‘lmaydi')).toBeVisible();

    // Boshqa toifadagi mahsulot (Bug‘li dazmol) — ogohlantirish yo'q.
    await page.goto('/admin/moderation?product=506');
    await expect(decision(page).getByRole('checkbox')).toHaveCount(5);
    await expect(page.getByTestId('moderation-banned-warning')).toHaveCount(0);
  });
});

test.describe('Taqiqlangan tovarlar', () => {
  test('TC2 qo‘shilgan taqiq ro‘yxatda ko‘rinadi; kriteriy 2 — qo‘shish, tahrir, o‘chirish auditda', async ({ page }) => {
    await signInAdmin(page);
    await openBanned(page);
    await addBanned(page, { name: 'Pirotexnika', basis: 'Yurist xulosasi, 19.12.2026', reason: 'Yong‘in xavfi' });
    const row = bannedTable(page).getByRole('row').filter({ hasText: 'Pirotexnika' });
    await expect(row).toContainText('Yurist xulosasi, 19.12.2026');
    await expect(row).toContainText('Nodira K.');
    await expect(page.locator('.ant-notification-notice').last()).toContainText('Band qo‘shildi');

    // Qidiruv.
    await page.getByLabel('Ro‘yxatdan qidirish').fill('piro');
    await expect(bannedTable(page).getByRole('row')).toHaveCount(2);
    await page.getByLabel('Ro‘yxatdan qidirish').fill('');

    // Tahrir (sahifa ichida) — sababsiz saqlanmaydi.
    await bannedTable(page).getByRole('button', { name: '4-band: tahrirlash' }).click();
    const edit = page.getByTestId('banned-edit-row');
    await edit.getByLabel('Asos').fill('Yong‘in xavfsizligi qoidalari');
    await expect(edit.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
    await edit.getByLabel(/^O‘zgartirish sababi/).fill('Asos aniqlashtirildi');
    await edit.getByRole('button', { name: 'Saqlash' }).click();
    await expect(row).toContainText('Yong‘in xavfsizligi qoidalari');

    // O'chirish — sabab majburiy.
    await bannedTable(page).getByRole('button', { name: '4-band: o‘chirish' }).click();
    const remove = page.getByTestId('banned-delete-dialog');
    await expect(remove.getByRole('button', { name: 'O‘chirish' })).toBeDisabled();
    await remove.getByLabel(/^Sabab/).fill('Ro‘yxatdan chiqarildi');
    await remove.getByRole('button', { name: 'O‘chirish' }).click();
    await expect(bannedTable(page).getByRole('row').filter({ hasText: 'Pirotexnika' })).toHaveCount(0);

    const audit = page.getByTestId('list-audit-ModerationList');
    await expect(audit).toContainText('Taqiqlangan tovar qo‘shildi: Pirotexnika');
    await expect(audit).toContainText('Taqiqlangan tovar o‘zgartirildi: Pirotexnika');
    await expect(audit).toContainText('Taqiqlangan tovar o‘chirildi: Pirotexnika');
    await expect(audit).toContainText('Asos aniqlashtirildi');
    const actions = mockListAudit().filter((entry) => entry.meta.name === 'Pirotexnika').map((entry) => [entry.action, entry.actorName, entry.meta.reason]);
    expect(actions).toEqual([
      ['moderation.banned.create', 'Nodira Karimova', 'Yong‘in xavfi'],
      ['moderation.banned.update', 'Nodira Karimova', 'Asos aniqlashtirildi'],
      ['moderation.banned.delete', 'Nodira Karimova', 'Ro‘yxatdan chiqarildi'],
    ]);
  });

  test('TC6 sababsiz qo‘shish — «Qo‘shish» yopiq (taqiq, qoida, qora ro‘yxat); server ham 400 qaytaradi', async ({ page }) => {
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
    await dialog.getByRole('button', { name: 'Bekor qilish' }).click();

    await page.getByTestId('rule-add').click();
    const rule = page.getByTestId('rule-add-dialog');
    await rule.getByLabel('Qoida', { exact: true }).fill('Yangi qoida');
    await expect(rule.getByRole('button', { name: 'Qo‘shish', exact: true })).toBeDisabled();
    await rule.getByRole('button', { name: 'Bekor qilish' }).click();

    await page.goto('/admin/fraud/blacklist');
    await page.getByTestId('blacklist-add').click();
    const add = page.getByTestId('blacklist-add-dialog');
    await add.getByLabel('Telefon raqami').fill('901112233');
    await expect(add.getByRole('button', { name: 'Qo‘shish', exact: true })).toBeDisabled();
    await add.getByLabel(/^Sabab/).fill('Spam');
    await expect(add.getByRole('button', { name: 'Qo‘shish', exact: true })).toBeEnabled();

    // Taklif API: sababsiz so'rov — 400 VALIDATION_ERROR (UI chetlab o'tilsa ham saqlanmaydi).
    const status = await page.evaluate(async () => {
      const response = await fetch('/api/v1/admin/moderation/banned-goods', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'X', basis: 'Y' }) });
      return { code: response.status, body: await response.json() as { errorCode?: string } };
    });
    expect(status.code).toBe(400);
    expect(status.body.errorCode).toBe('VALIDATION_ERROR');
  });

  test('server ro‘yxatni bermasa (404) — halol holat: band qo‘shish yopiq, asosiy qoidalar faqat o‘qish uchun', async ({ page }) => {
    mockListsMissing.banned = true;
    mockListsMissing.rules = true;
    await signInAdmin(page);
    await page.goto('/admin/moderation/banned');
    await expect(page.getByTestId('banned-unavailable')).toContainText('Ro‘yxat serverda hali yo‘q');
    await expect(page.getByTestId('banned-add')).toBeDisabled();
    await expect(page.getByTestId('rules-unavailable')).toContainText('Qoidalar ro‘yxati serverda hali yo‘q');
    await expect(page.getByTestId('rules-table')).toContainText('Kasallikni davolash va’dasi yo‘q');
    await expect(page.getByTestId('rule-add')).toBeDisabled();
    await expect(page.getByTestId('list-audit-ModerationList')).toBeVisible();

    // Moderatsiya asosiy bandlar bilan ishlaydi — belgilanmaguncha yopiq.
    await page.goto('/admin/moderation?product=509');
    await expect(decision(page).getByRole('checkbox')).toHaveCount(5);
    await expect(approveButton(page)).toBeDisabled();
  });
});

test.describe('Sotuvchi: reklama qoidalari', () => {
  test('TC3 sotuvchi qoidalar sahifasini ochadi (offerlar va offer sahifasidan)', async ({ page }) => {
    await signInSeller(page);
    await page.goto('/affiliate/offers');
    await page.getByRole('button', { name: 'Reklama qoidalari' }).click();
    await expect(page).toHaveURL(/\/affiliate\/offers\/rules$/);
    await expect(page.getByRole('heading', { name: /Reklamani o‘zingiz tayyorlaysiz/ })).toBeVisible();
    await expect(page.getByTestId('rules-topics')).toContainText('Mumkin va taqiqlangan');
    await expect(page.getByTestId('rules-categories')).toContainText('Biologik faol qo‘shimchalar (BAD)');
    await expect(page.getByTestId('rules-penalties')).toBeVisible();
    await expect(page.getByTestId('rules-checklist')).toBeVisible();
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
  test('kriteriy 3: telefon hamma joyda niqobli — ro‘yxat, oyna, toast, audit', async ({ page }) => {
    await signInAdmin(page);
    await page.goto('/admin/fraud/blacklist');
    const list = page.getByTestId('blacklist-table');
    await expect(list.getByTestId('blacklist-row-2')).toContainText('****0123');
    await expect(list.getByTestId('blacklist-row-1')).toContainText('****4567');
    await expect(list.getByTestId('blacklist-row-1')).toContainText('2 marta rad etgan');
    await expect(list.getByTestId('blacklist-row-3')).toContainText('185.12.40.7');

    await page.getByTestId('blacklist-add').click();
    const add = page.getByTestId('blacklist-add-dialog');
    await add.getByLabel('Telefon raqami').fill('901112233');
    await add.getByLabel(/^Sabab/).fill('Bir kunda 6 ta soxta ariza');
    await add.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
    await expect(page.locator('.ant-notification-notice').last()).toContainText('****2233 qora ro‘yxatga qo‘shildi');
    await expect(list).toContainText('****2233');
    await expect(page.getByTestId('list-audit-Blacklist')).toContainText('Qora ro‘yxatga qo‘shildi: ****2233');

    const text = await page.locator('main').innerText();
    for (const digits of ['901112233', '90 111 22 33', '935550123', '93 555 01 23', '901234567']) expect(text).not.toContain(digits);
    // Audit yozuvida ham to'liq raqam yo'q.
    expect(JSON.stringify(mockListAudit())).not.toContain('901112233');
  });

  test('TC5 raqam qora ro‘yxatdan chiqarildi → shu raqamdan yangi lid navbatga tushdi; kriteriy 2 — audit', async ({ page }) => {
    await signInAdmin(page);
    // Qo'lda qo'shilgan raqamdan lid — navbatga emas, «Tekshiruvda».
    const held = receiveMockLead({ name: 'Rustam', phone: '+998935550123' });
    expect(held.inReview).toBe(true);
    await page.goto('/admin/leads?tab=REVIEW');
    await expect(leadTab(page, 'Tekshiruvda')).toContainText('8');
    await expect(leadRows(page).filter({ hasText: held.id })).toHaveCount(1);

    await page.goto('/admin/fraud/blacklist');
    await page.getByTestId('blacklist-remove-2').click();
    const remove = page.getByTestId('blacklist-remove-dialog');
    await expect(remove).toContainText('****0123');
    await expect(remove).toContainText('Shu raqamdan yangi lid odatdagidek navbatga tushadi.');
    const submit = remove.getByRole('button', { name: 'Chiqarish', exact: true });
    await expect(submit).toBeDisabled();
    await remove.getByLabel(/^Sabab/).fill('Mijoz bilan gaplashildi — raqobatchi emas');
    await submit.click();
    await expect(page.getByTestId('blacklist-row-2')).toHaveCount(0);
    await expect(page.getByTestId('list-audit-Blacklist')).toContainText('Qora ro‘yxatdan chiqarildi: ****0123');
    await expect(page.getByTestId('list-audit-Blacklist')).toContainText('Mijoz bilan gaplashildi — raqobatchi emas');
    expect(mockListAudit().filter((entry) => entry.entityType === 'Blacklist' && entry.entityId === '2').map((entry) => [entry.action, entry.actorName])).toEqual([
      ['fraud.blacklist.add', 'Nodira Karimova'],
      ['fraud.blacklist.remove', 'Nodira Karimova'],
    ]);

    // Chiqarilgach — shu raqamdan yangi lid odatdagidek navbatda (birinchi o'rinda).
    const fresh = receiveMockLead({ name: 'Rustam', phone: '+998935550123' });
    expect(fresh.inReview).toBe(false);
    await page.goto('/admin/leads');
    const row = leadRows(page).filter({ hasText: fresh.id });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Yangi');
    await expect(leadTab(page, 'Tekshiruvda')).toContainText('8');
    await page.goto(`/admin/leads/${fresh.id}`);
    await expect(page.getByText('navbatda 1-o‘rin').first()).toBeVisible();
  });

  test('turlar, filtr va muddati tugagan yozuv; server bermasa — avtomatik choralardan, faqat o‘qish', async ({ page }) => {
    await signInAdmin(page);
    await page.goto('/admin/fraud/blacklist');
    await expect(page.getByTestId('blacklist-type-PHONE')).toContainText('2');
    await page.getByTestId('blacklist-type-IP').click();
    await expect(page.getByTestId('blacklist-table').locator('tbody tr')).toHaveCount(1);
    await page.getByTestId('blacklist-type-ALL').click();
    await expect(page.getByTestId('blacklist-row-5')).toContainText('Muddati tugagan');

    mockListsMissing.blacklist = true;
    await page.reload();
    await expect(page.getByTestId('blacklist-from-actions')).toContainText('Server qora ro‘yxatni hali to‘liq bermaydi');
    await expect(page.getByTestId('blacklist-add')).toBeDisabled();
    await expect(page.getByTestId('list-audit-Blacklist')).toBeVisible();
  });
});

test.describe('Telefon (360px)', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('gorizontal aylantirish yo‘q: taqiqlar, qora ro‘yxat, sotuvchi qoidalari', async ({ page }) => {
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
