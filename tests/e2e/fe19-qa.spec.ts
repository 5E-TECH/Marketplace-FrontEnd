import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { addDays, tashkentDate } from '../../src/mocks/utils';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-19 — QA 2026-12-16 qaytargan bandlar (BE-25 14-tur: kun tarkibi o'zgardi). Mock `mixed` — backend shakli:
 * kechagi o'tkazma kunida (a) L-1123 o'tkazmaga kirmagan (`awaiting-1123`), (b) L-1121 — MISMATCH (Elchi 4 000
 * ortiqcha haq), (c) L-1122 — 4 kun oldin yetkazilgan, qisman to'langan — kechikkan; qolgan 4 tasi mos (bittasi rad).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

const FINANCE = '900000006';
const SUPERADMIN = '900000008';

async function scenario(context: BrowserContext, value: string) {
  await context.addCookies([{ name: 'mockReconScenario', value, url: test.info().project.use.baseURL }]);
}

async function signIn(page: Page, phone = FINANCE) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** «1 316 000», «−84 000», «+4 000», «—» → son (yoki null). */
function amount(text: string): number | null {
  const clean = text.replace(/\s/g, '').replace('−', '-').replace('+', '');
  return clean === '—' ? null : Number(clean);
}

async function rowCells(table: Locator, name: RegExp): Promise<Array<number | null>> {
  return (await table.getByRole('row', { name }).getByRole('cell').allInnerTexts()).map((text) => amount(text.split('\n')[0]));
}

const adds = (cells: ReadonlyArray<number | null>) => (cells[0] ?? 0) - (cells[1] ?? 0) - (cells[2] ?? 0) === cells[3];
/** Fixture kunlari — mock bilan bir xil soat (Node, Toshkent). */
const label = (offset: number) => {
  const [, month, day] = addDays(tashkentDate(), -offset).split('-');
  return `${day}.${month}`;
};

test.describe('aralash kun (kompyuter)', () => {
  test.beforeEach(async ({ context }) => {
    await scenario(context, 'mixed');
  });

  test('QA 12-16: «Kun jami» — har qator yig‘iladi, o‘tkazmaga kirmaganlar alohida, Farq = Elchi − o‘tkazmadagi tizim', async ({ page }) => {
    await signIn(page);
    const totals = page.getByRole('table', { name: 'Kun jami, so‘m' });
    await expect(totals.getByRole('rowheader')).toHaveText([/^Tizim hisobi/, /^O‘tkazmaga kirmagan \(1 ta\)/, /^Elchi hisobi/, /^Farq/]);

    const system = await rowCells(totals, /^Tizim hisobi/);
    const notIncluded = await rowCells(totals, /^O‘tkazmaga kirmagan/);
    const elchi = await rowCells(totals, /^Elchi hisobi/);
    const diff = await rowCells(totals, /^Farq/);
    expect(system).toEqual([1_316_000, 220_000, 20_000, 1_076_000]);
    expect(notIncluded).toEqual([292_000, 40_000, 0, 252_000]);
    expect(elchi).toEqual([1_316_000, 224_000, 20_000, 992_000]);
    expect(diff).toEqual([0, 4_000, 0, -84_000]);

    // Yig‘ilgan − Elchi haqi − Rad to‘lovi = O‘tkazma (tizim qatorlari); ikkalasi birga — kunning butun tizim hisobi.
    expect(adds(system)).toBe(true);
    expect(adds(notIncluded)).toBe(true);
    expect(system[3]! + notIncluded[3]!).toBe(1_328_000);
    // Farq — Elchi minus FAQAT o‘tkazmadagi tizim (kirmagan 252 000 farq emas).
    expect(diff).toEqual(elchi.map((value, index) => value! - system[index]!));
    // Elchi qatori qisman o‘tkazilgan L-1122 qoldig‘i (80 000) qadar kam — u «Kechikkan» ogohlantirishida.
    expect(elchi[0]! - elchi[1]! - elchi[2]! - elchi[3]!).toBe(80_000);
  });

  test('QA 12-16: «Ochiq farq» formulasi faqat MISMATCH qatorlaridan va summaga teng', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('heading', { name: `${label(1)} o‘tkazmasida 1 ta farq ochiq: Elchi 4 000 so‘m ortiqcha haq ushlagan` })).toBeVisible();
    const box = page.getByText('Ochiq farq', { exact: true }).locator('xpath=..');
    await expect(box).toContainText('−4 000');
    await expect(box).toContainText('248 000 − 252 000');
    await expect(page.getByText('1 posilka · L-1121')).toBeVisible();
    const [left, right] = (await box.getByText(/ − /).innerText()).split(' − ').map(amount);
    expect(left! - right!).toBe(-4_000);
    // Eski formula (kun jami: Elchi − tizim) endi yo‘q — u kirmagan va qisman posilkalarni ham olardi.
    await expect(page.getByText('992 000 − 1 328 000')).toHaveCount(0);
  });

  test('QA 12-16: kechikkan ogohlantirishi bilan birga «Kun jami», «Ochiq farq» va kompyuterda «Kun eksporti» (yuklab olinadi)', async ({ page }) => {
    await signIn(page);
    const selected = page.locator('button[aria-current="true"]');
    await expect(selected).toContainText('Kechikkan');
    await expect(page.getByRole('alert').filter({ hasText: '1 posilka puli 4 kundan beri kelmagan — 80 000 so‘m' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Kun jami, so‘m' })).toBeVisible();
    await expect(page.getByText('Ochiq farq', { exact: true })).toBeVisible();

    const exportButton = page.getByRole('button', { name: 'Kun eksporti' });
    await expect(exportButton).toBeVisible();
    await exportButton.click();
    const dialog = page.getByTestId('frc-export');
    await expect(dialog.getByRole('checkbox', { name: /Posilkalar — 7 qator/ })).toBeChecked();
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Yuklab olish' }).click();
    expect((await download).suggestedFilename()).toBe(`sverka_${addDays(tashkentDate(), -1)}.csv`);
    await expect(page.getByText('Fayl yuklab olindi')).toBeVisible();
  });

  test('QA 12-16: tablar — kechikmagan qisman/kutilayotgan bor: «Qisman» va «Kutilmoqda» ham ko‘rinadi; farq qatori ochiq', async ({ page }) => {
    await signIn(page);
    const tabs = page.getByRole('tablist', { name: 'Sverka holati' });
    await expect(tabs.getByRole('tab')).toHaveText([/Hammasi\s*7/, /Farq bor\s*1/, /Hal qilindi\s*0/, /Kechikkan\s*1/, /Qisman\s*1/, /Kutilmoqda\s*1/, /Mos\s*4/]);
    await expect(tabs.getByRole('tab', { name: /Hammasi/ })).toHaveAttribute('aria-selected', 'true');
    const parcels = page.getByRole('table', { name: 'Posilkalar sverkasi' });
    await expect(parcels.getByRole('row').nth(1)).toContainText('L-1121');
    await expect(page.getByRole('group', { name: 'L-1121 farqini hal qilish' })).toBeVisible();
    // O‘tkazmaga kirmagan qator: tizim kutgani, «o‘tkazmaga kirmadi — keyingisida».
    const awaiting = parcels.getByRole('row').filter({ hasText: /^L-1123 ·/ });
    await expect(awaiting).toContainText('292 000');
    await expect(awaiting).toContainText('kutilgan 252 000');
    await expect(awaiting).toContainText('o‘tkazmaga kirmadi — keyingisida');

    await tabs.getByRole('tab', { name: /Kechikkan/ }).click();
    await expect(parcels.getByRole('row').filter({ hasText: /^L-1122 ·/ })).toContainText('Kechikkan · 4 kun');
    await tabs.getByRole('tab', { name: /Kutilmoqda/ }).click();
    await expect(parcels.getByRole('row').filter({ hasText: /^L-1123 ·/ })).toBeVisible();
  });
});

test('QA 12-16: hamma ochiq posilka kechikkan kun — avvalgidek faqat ogohlantirish va «Kechikkan» tabi', async ({ page, context }) => {
  await scenario(context, 'late');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Kechikkan posilkalar — 299 000 so‘m' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: '2 posilka puli 3 kundan beri kelmagan — 299 000 so‘m' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Kun jami, so‘m' })).toHaveCount(0);
  await expect(page.getByText('Ochiq farq', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('tablist', { name: 'Sverka holati' }).getByRole('tab')).toHaveText([/Hammasi\s*11/, /Kechikkan\s*2/, /Mos\s*9/]);
});

test('QA 12-16: kutilayotgan kunda fakt yo‘q (collected/elchiFee null) — «—», «0» emas', async ({ page }) => {
  const parcel = db.reconciliation.awaiting[0].items.find((item) => item.kind === 'DELIVERED');
  if (!parcel) throw new Error('fixture: kutilayotgan yetkazilgan posilka yo‘q');
  Object.assign(parcel, { sysCollected: null, sysFee: null });
  await signIn(page);
  await page.goto(`/finance?kun=${tashkentDate()}`);
  await expect(page.getByText(/^— − — − 60\s000$/)).toBeVisible();
  const totals = page.getByRole('table', { name: 'Kun jami, so‘m' });
  expect(await rowCells(totals, /^Tizim hisobi/)).toEqual([null, null, 60_000, 1_899_000]);
});

test('QA 12-16: superadmin /finance ni ochadi (menyuda — faqat moliyada), farqni yopa oladi; «Hisob-kitob» tabi ham ochiladi', async ({ page }) => {
  await signIn(page, SUPERADMIN);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Elchi sverkasi' })).toHaveCount(0);
  await page.goto('/finance');
  await expect(page).toHaveURL(/\/finance$|\/finance\?/);
  await expect(page.getByRole('heading', { name: /o‘tkazmasida 1 ta farq ochiq/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'L-1049 farqini hal qilish' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Kun jami, so‘m' })).toBeVisible();
  await page.getByRole('tab', { name: 'Hisob-kitob' }).click();
  await expect(page).toHaveURL(/\/finance\/elchi-account$/);
  await expect(page.getByText(/ruxsat yo‘q|Kirish taqiqlangan|403/i)).toHaveCount(0);
});

test.describe('telefon (390)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('QA 12-16: 125 posilkali kunda «Yana 10 ta posilka» — so‘rovda limit hech qachon 100 dan oshmaydi, hammasi yuklanadi', async ({ page, context }) => {
    await scenario(context, 'many');
    const limits: number[] = [];
    const pages: number[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (!url.pathname.endsWith('/admin/finance/reconciliation/items') || !url.searchParams.get('day')) return;
      if (url.searchParams.get('state')) return; // kun qutisi (DIFF/LATE…) — alohida, 20 ta
      limits.push(Number(url.searchParams.get('limit')));
      pages.push(Number(url.searchParams.get('page')));
    });
    await signIn(page);
    const more = page.getByRole('button', { name: /Yana 10 ta posilka/ });
    const status = page.getByRole('status');
    await expect(status.filter({ hasText: '10 / 125 ta posilka ko‘rsatildi' })).toBeVisible();
    // 10 → 120: 11 marta «Yana 10 ta», har bosishdan keyin sahifa kelguncha kutiladi (bosish yo‘qolmasin).
    for (let click = 0; click < 11; click += 1) {
      await expect(more).toBeEnabled();
      await more.click();
      await expect(status.filter({ hasText: `${10 * (click + 2)} / 125 ta posilka ko‘rsatildi` })).toBeVisible();
    }
    await expect(page.getByRole('button', { name: /Yana 5 ta posilka/ })).toBeVisible();
    await page.getByRole('button', { name: /Yana 5 ta posilka/ }).click();
    await expect(page.getByRole('status').filter({ hasText: '125 / 125 ta posilka ko‘rsatildi' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Yana \d+ ta posilka/ })).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Posilkalar sverkasi' }).getByRole('listitem')).toHaveCount(125);
    expect(Math.max(...limits)).toBeLessThanOrEqual(100);
    expect(new Set(limits)).toEqual(new Set([10]));
    expect(Math.max(...pages)).toBe(13);
  });

  test('QA 12-16: aralash kun — telefonda ham ogohlantirish, «Kun jami» kartalari (kirmaganlar alohida) va ⋮ da «Kun eksporti»', async ({ page, context }) => {
    await scenario(context, 'mixed');
    await signIn(page);
    await expect(page.getByRole('alert').filter({ hasText: '1 posilka puli 4 kundan beri kelmagan' })).toBeVisible();
    const cards = page.getByRole('list', { name: 'Kun jami' }).getByRole('listitem');
    await expect(cards).toHaveCount(4);
    await expect(cards.nth(1)).toContainText('O‘tkazmaga kirmagan (1 ta)');
    await expect(cards.nth(1)).toContainText('252 000');
    await page.getByRole('button', { name: /Kun amallari/ }).click();
    await page.getByTestId('frc-actions').getByRole('menuitem', { name: /Kun eksporti/ }).click();
    await expect(page.getByTestId('frc-export')).toBeVisible();
  });
});
