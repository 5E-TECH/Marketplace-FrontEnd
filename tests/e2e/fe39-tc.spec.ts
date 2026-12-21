import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { seedLot } from '../../src/mocks/handlers/warehouse';
import { decodeBarcode, widthsFromScanline } from '../../src/features/skuCells/lib/barcode';
import { addDays, tashkentDate } from '../../src/shared/lib/tashkentTime';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-39 (ombor-sku №210, ombor-yacheykalar №211, hujjat-shtrix-kod №268): «SKU va yacheykalar» — skan, qoldiq,
 * ko'chirish, yorliq. Mock taklif BE-59 (docs/api-taklif/fe-39-ombor-sku.md) bilan bir xil ishlaydi.
 * TC1 — SKU skan → karta 1 s ichida; TC2 — noma'lum kod → ogohlantirish; TC3 — ko'chirish → jurnalda yangi qator;
 * TC4 — 360 px da gorizontal aylantirish yo'q; TC5 — shtrix-kod → tovar, yacheyka, qoldiq; TC6 — yangi yacheyka qabulda
 * (FE-16) tanlanadi; TC7 — yorliq shtrix-kodi skanerda o'qiladi (ekrandagi va chop etiladigan chizma qayta dekodlanadi).
 */
const HEADPHONES = '4780012345677';
const SCALE = '4780012345684';
const THERMOS = '4780012345707';
const UNKNOWN = '4600000017822';

async function login(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000005');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/warehouse/);
}

async function openSku(page: Page, path = '/warehouse/sku') {
  await login(page);
  await page.goto(path);
  await expect(page.getByTestId('sku-page')).toBeVisible();
}

async function scan(page: Page, code: string, testId = 'sku-scan') {
  const field = page.getByTestId(testId);
  await field.fill(code);
  await field.press('Enter');
}

/** Chop etish oynasi o'rniga hisoblagich: yorliq hujjati yashirin iframe'da qoladi (`data-print-frame`). */
async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    window.print = () => {
      const top = window.top as unknown as { printed?: number } | null;
      if (top) top.printed = (top.printed ?? 0) + 1;
    };
  });
}

const printed = (page: Page) => page.evaluate(() => (window as Window & { printed?: number }).printed ?? 0);

/** Sahifa gorizontal aylanmaydi (TC4): hujjat va ochiq dialog kengligi ekrandan oshmaydi. */
async function overflowX(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].map((node) => node.scrollWidth - node.clientWidth);
    return Math.max(root.scrollWidth - root.clientWidth, document.body.scrollWidth - root.clientWidth, ...dialogs, 0);
  });
}

/** Rasm (PNG yoki SVG) dan bitta gorizontal chiziq: piksel qorami (luminans < 128). Skaner nuri shunday o'qiydi. */
async function scanline(page: Page, src: string, at: number, scale = 1): Promise<boolean[]> {
  return page.evaluate(async ({ src: url, at: row, scale: zoom }) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * zoom);
    canvas.height = Math.round(image.naturalHeight * zoom);
    const context = canvas.getContext('2d');
    if (!context) return [];
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, Math.floor(canvas.height * row), canvas.width, 1);
    const dark: boolean[] = [];
    for (let index = 0; index < data.length; index += 4) dark.push(0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2] < 128);
    return dark;
  }, { src, at, scale });
}

const pngSource = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`;
/** Chop etiladigan SVG — mustaqil rasm sifatida (xmlns va viewBox o'lchami bilan). */
function svgSource(svg: string) {
  const size = /viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/.exec(svg);
  let out = svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  if (size) out = out.replace('<svg', `<svg width="${size[1]}" height="${size[2]}"`);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(out)}`;
}

test.beforeEach(async ({ context }) => {
  await installMockApi(context);
});

test('TC1 SKU skanerlandi → karta 1 soniya ichida ochiladi', async ({ page }) => {
  await openSku(page);
  await expect(page.getByTestId('sku-table')).toBeVisible();
  const field = page.getByTestId('sku-scan');
  await field.fill(HEADPHONES);
  const started = Date.now();
  await field.press('Enter');
  const card = page.getByTestId('sku-card');
  await expect(card).toBeVisible({ timeout: 1_000 });
  await expect(card.getByRole('heading', { name: 'Simsiz quloqchinlar' })).toBeVisible({ timeout: 1_000 });
  const elapsed = Date.now() - started;
  expect(elapsed).toBeLessThan(1_000);
  await expect(page.getByTestId('sku-cell')).toHaveText('B-02-1');
  await expect(page).toHaveURL(/code=4780012345677/);
  await expect(page.getByTestId('sku-last-scan')).toContainText(`${HEADPHONES} → Simsiz quloqchinlar`);
  // Skan maydoni keyingi skanga tayyor (skaner Enter bilan yuboradi).
  await expect(field).toHaveValue('');
  await expect(field).toBeEnabled();
});

test('TC2 noma’lum kod → ogohlantirish, karta ochilmaydi, ma’lumot o‘zgarmaydi', async ({ page }) => {
  await openSku(page);
  await expect(page.getByTestId('sku-table')).toBeVisible();
  const before = JSON.stringify({ skus: db.inbound.skus, cells: db.inbound.cells, movements: db.inbound.movements });
  await scan(page, UNKNOWN);
  const warning = page.getByTestId('sku-unknown');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('Noma’lum kod');
  await expect(warning).toContainText(`${UNKNOWN} hech bir SKU yoki yacheykada yo‘q. Ma’lumot o‘zgarmadi.`);
  await expect(page.getByTestId('sku-scan')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('sku-card')).toHaveCount(0);
  await expect(page.getByTestId('sku-last-scan')).toContainText(`${UNKNOWN} → noma’lum kod`);
  expect(JSON.stringify({ skus: db.inbound.skus, cells: db.inbound.cells, movements: db.inbound.movements })).toBe(before);

  // Kod o'qilmasa — nom bo'yicha qidiruv (ombor-sku 1-bo'lim).
  await expect(page.getByText('Kod o‘qilmasa — nom bo‘yicha toping')).toBeVisible();
  await page.locator('#skc-unknown-search').fill('tarozi');
  await page.getByTestId('sku-scan-card').getByRole('button', { name: /Oshxona tarozisi/ }).click();
  await expect(page.getByTestId('sku-unknown')).toHaveCount(0);
  await expect(page.getByTestId('sku-card').getByRole('heading', { name: 'Oshxona tarozisi' })).toBeVisible();

  // Yacheyka bo'lmagan manzil ham noma'lum.
  await scan(page, 'Z-99-9');
  await expect(page.getByTestId('sku-unknown')).toContainText('Z-99-9 hech bir SKU yoki yacheykada yo‘q.');
});

test('TC3 ko‘chirish → SKU yangi yacheykada, jurnalda yangi «Ko‘chirish» qatori', async ({ page }) => {
  // Fiksturadagi bugungi harakatlar vaqti (14:24 va h.k.) hozirgidan keyin bo'lsa olib tashlanadi — test soatga bog'liq emas.
  db.inbound.movements = db.inbound.movements.filter((item) => Date.parse(item.createdAt) <= Date.now());
  await openSku(page, `/warehouse/sku?code=${HEADPHONES}`);
  const card = page.getByTestId('sku-card');
  await expect(card.getByTestId('sku-cell')).toHaveText('B-02-1');
  await card.getByRole('button', { name: 'Yacheykani o‘zgartirish' }).click();
  const dialog = page.getByTestId('move-dialog');
  await expect(dialog).toContainText('Simsiz quloqchinlar · 4780012345677');
  await expect(dialog).toContainText('128 dona');
  // Faqat bo'sh va yorlig'i chop etilgan yacheykalar taklif qilinadi; yorliqsizlar izohda.
  await expect(dialog.getByRole('radio')).toHaveCount(3);
  await expect(dialog).toContainText('C-03-2, C-03-3');
  await dialog.getByLabel(/B-02-3/).check();
  await dialog.getByLabel('Izoh').fill('Javon ta’miri');
  await dialog.getByRole('button', { name: 'B-02-3 ga ko‘chirish' }).click();
  await expect(page.getByText('Simsiz quloqchinlar B-02-3 ga ko‘chirildi')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(card.getByTestId('sku-cell')).toHaveText('B-02-3');

  // Server: SKU yacheykasi va jurnal yozuvi.
  expect(db.inbound.skus.find((item) => item.variantId === '50101')?.cell).toBe('B-02-3');
  const entry = db.inbound.movements.at(-1);
  expect(entry).toMatchObject({ variantId: '50101', type: 'TRANSFER', fromCell: 'B-02-1', toCell: 'B-02-3', reason: 'Javon ta’miri', actorName: 'Otabek Nurmatov' });

  // Bugungi harakatlar va «Hamma harakatlar» — eng yangisi tepada.
  const today = page.getByTestId('sku-today-moves');
  await expect(today.locator('tbody tr').first()).toContainText('Ko‘chirish · B-02-1 → B-02-3');
  await expect(today.locator('tbody tr').first()).toContainText('Javon ta’miri');
  await card.getByRole('button', { name: 'Hamma harakatlar' }).click();
  const journal = page.getByTestId('movements-table');
  const first = journal.locator('tbody tr').first();
  await expect(first).toHaveAttribute('data-type', 'TRANSFER');
  await expect(first).toContainText('Ko‘chirish');
  await expect(first).toContainText('B-02-1 → B-02-3');
  await expect(first).toContainText('Otabek Nurmatov');
  await expect(first).toContainText('128');

  // Yacheykalar: B-02-1 bo'shadi, B-02-3 da tovar.
  await page.getByRole('tab', { name: /Yacheykalar/ }).click();
  const table = page.getByTestId('cells-table');
  await expect(table.locator('tr', { hasText: 'B-02-3' })).toContainText('Simsiz quloqchinlar');
  await expect(table.locator('tr', { hasText: 'B-02-1' })).toContainText('Bo‘sh');
});

test('TC4 360 px: SKU kartasi, harakatlar, noma’lum kod, yacheykalar va dialoglarda gorizontal aylantirish yo‘q', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await openSku(page, `/warehouse/sku?code=${HEADPHONES}`);
  await expect(page.getByTestId('sku-card')).toBeVisible();
  expect(await overflowX(page)).toBe(0);
  await page.getByTestId('sku-card').getByRole('button', { name: 'Hamma harakatlar' }).click();
  await expect(page.getByTestId('movements-card')).toBeVisible();
  expect(await overflowX(page)).toBe(0);

  await page.getByTestId('sku-card').getByRole('button', { name: 'Yacheykani o‘zgartirish' }).click();
  await expect(page.getByTestId('move-dialog')).toBeVisible();
  expect(await overflowX(page)).toBe(0);
  await page.getByTestId('move-dialog').getByRole('button', { name: 'Bekor qilish' }).click();
  await page.getByTestId('sku-card').getByRole('button', { name: 'Yorliq chop etish' }).click();
  await expect(page.getByTestId('sku-label-dialog')).toBeVisible();
  expect(await overflowX(page)).toBe(0);
  await page.getByTestId('sku-label-dialog').getByRole('button', { name: 'Bekor qilish' }).click();

  await scan(page, UNKNOWN);
  await expect(page.getByTestId('sku-unknown')).toBeVisible();
  expect(await overflowX(page)).toBe(0);

  await page.getByRole('tab', { name: /Yacheykalar/ }).click();
  await expect(page.getByTestId('cells-list')).toBeVisible();
  expect(await overflowX(page)).toBe(0);
  await page.getByRole('button', { name: 'Yacheyka qo‘shish' }).last().click();
  await expect(page.getByTestId('add-cell-dialog')).toBeVisible();
  expect(await overflowX(page)).toBe(0);
});

test('TC5 shtrix-kod skanerlandi → tovar, yacheyka va qoldiq (server sonlari)', async ({ page }) => {
  await openSku(page);
  await expect(page.getByTestId('sku-table')).toBeVisible();
  await scan(page, SCALE);
  const card = page.getByTestId('sku-card');
  await expect(card.getByRole('heading', { name: 'Oshxona tarozisi' })).toBeVisible();
  await expect(card).toContainText('Namuna Savdo MChJ');
  await expect(card.getByTestId('sku-barcode')).toHaveAttribute('data-barcode', SCALE);
  await expect(card.getByTestId('sku-cell')).toHaveText('A-01-3');
  await expect(card).toContainText('A zona · 1-javon · 3-qavat');
  const server = await page.evaluate(async () => {
    const response = await fetch('/api/v1/admin/inventory/stock?variantId=50201', { credentials: 'include' });
    const body = (await response.json()) as { data: { items: Array<{ variantId: string; onHand: number; reserved: number; available: number }> } };
    return body.data;
  });
  expect(server.items).toHaveLength(1);
  const stock = server.items[0];
  expect(stock.variantId).toBe('50201');
  expect(stock).toBeTruthy();
  await expect(card.getByTestId('sku-onhand')).toContainText(String(stock.onHand));
  await expect(card.getByTestId('sku-reserved')).toContainText(`Band ${stock.reserved}`);
  await expect(card.getByTestId('sku-available')).toContainText(`Mavjud ${stock.available}`);
});

test('TC6 yangi yacheyka (yorlig‘i chop etilgan) qabulda tanlanadi va tovar shu yerga yoziladi', async ({ page }) => {
  test.setTimeout(120_000);
  await stubPrint(page);
  // Termos (P-0113) qoldiqda yacheykasiz — qabul yakunida yacheyka so'raladi.
  const thermos = db.inbound.skus.find((item) => item.productId === '504');
  if (thermos) thermos.cell = null;
  await openSku(page, '/warehouse/sku?tab=cells');
  await expect(page.getByTestId('cells-table')).toBeVisible();
  await page.getByRole('button', { name: 'Yacheyka qo‘shish' }).first().click();
  const add = page.getByTestId('add-cell-dialog');
  await add.getByLabel(/^Zona/).selectOption('D');
  await add.getByLabel(/^Javon/).fill('04');
  await add.getByLabel(/^Qavat/).fill('1');
  await expect(add.getByTestId('add-cell-preview')).toContainText('D-04-1');
  await expect(add.getByTestId('add-cell-preview')).toContainText('D zona · 4-javon · 1-qavat');
  await add.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  await expect(page.getByText('1 ta yacheyka qo‘shildi')).toBeVisible();
  // «Yorlig'ini darhol chop etish» — yorliq oynasi, chop etilgach server belgisi.
  const labels = page.getByTestId('cell-labels-dialog');
  await expect(labels).toContainText('D-04-1');
  await labels.getByRole('button', { name: 'Chop etish (1)' }).click();
  await expect.poll(() => printed(page)).toBe(1);
  await expect.poll(() => db.inbound.cells.find((cell) => cell.code === 'D-04-1')?.labelPrintedAt ?? null).not.toBeNull();
  await expect(page.getByTestId('cells-table').locator('tr', { hasText: 'D-04-1' })).toContainText('Bo‘sh');

  // FE-16 qabul: P-0113 → 1 dona skan → yakunlash → yacheyka tanlovida D-04-1.
  await page.goto('/warehouse');
  await page.getByTestId('awaiting-list').getByRole('button', { name: 'P-0113 qabulini boshlash' }).click();
  await expect(page.getByTestId('inbound-page')).toHaveAttribute('data-shipment-id', '113');
  await scan(page, THERMOS, 'scan-field');
  await expect(page.locator('[data-count="accepted"] dd')).toHaveText('1');
  await page.getByTestId('act-card').getByRole('button', { name: 'Qabulni yakunlash' }).click();
  const finish = page.getByTestId('finish-dialog');
  const options = finish.getByTestId('finish-cell-options').locator('option');
  const optionValues = () => options.evaluateAll((nodes) => nodes.map((node) => (node as HTMLOptionElement).value));
  await expect.poll(optionValues).toContain('D-04-1');
  const values = await optionValues();
  // Yorlig'i yo'q (C-03-2, C-03-3) va tovar bor yacheykalar taklif qilinmaydi.
  expect(values).not.toContain('C-03-2');
  expect(values).not.toContain('B-02-1');
  const cellInput = finish.getByLabel('Bolalar termos shishasi — yacheyka');
  await expect(cellInput).toHaveAttribute('list', /cells$/);
  await cellInput.fill('D-04-1');
  await finish.getByRole('button', { name: 'Kam deb yakunlash' }).click();
  await expect(page.getByText('P-0113 yakunlandi')).toBeVisible();
  expect(db.inbound.shipments.find((item) => item.id === '113')?.items[0].cell).toBe('D-04-1');
  expect(db.inbound.skus.find((item) => item.productId === '504')?.cell).toBe('D-04-1');

  // SKU va yacheykalar: D-04-1 endi band.
  await page.goto('/warehouse/sku?code=D-04-1');
  await expect(page.getByTestId('cell-card')).toContainText('Bolalar termos shishasi');
});

test.describe('TC7 yorliq shtrix-kodi skanerda o‘qiladi', () => {
  test.use({ deviceScaleFactor: 2 });

  test('TC7 SKU va yacheyka yorlig‘i: ekrandagi va chop etiladigan shtrix-kod qayta dekodlanadi', async ({ page }) => {
    await stubPrint(page);
    await openSku(page, `/warehouse/sku?code=${HEADPHONES}`);
    await page.getByTestId('sku-card').getByRole('button', { name: 'Yorliq chop etish' }).click();
    const dialog = page.getByTestId('sku-label-dialog');
    const preview = dialog.getByTestId('sku-label-barcode');
    await expect(preview).toHaveAttribute('data-format', 'EAN13');
    // Ekrandagi ko'rinish (skrinshot pikselidan) — EAN-13.
    const screen = await scanline(page, pngSource(await preview.screenshot()), 0.3);
    expect(decodeBarcode(widthsFromScanline(screen))).toBe(HEADPHONES);

    await dialog.getByLabel('Soni').fill('3');
    await dialog.getByRole('button', { name: 'Chop etish', exact: true }).click();
    await expect.poll(() => printed(page)).toBe(1);
    const doc = page.frameLocator('iframe[data-print-frame]');
    const svgs = doc.locator('svg[data-barcode]');
    await expect(svgs).toHaveCount(3);
    await expect(svgs.first()).toHaveAttribute('data-barcode', HEADPHONES);
    const markup = await svgs.first().evaluate((node) => node.outerHTML);
    const paper = await scanline(page, svgSource(markup), 0.3, 6);
    expect(decodeBarcode(widthsFromScanline(paper))).toBe(HEADPHONES);

    // Yacheyka yorlig'i — Code 128, ichida manzil.
    await page.goto('/warehouse/sku?code=B-02-3');
    await page.getByTestId('cell-card').getByRole('button', { name: /Yorliqni qayta chop etish|Yorliq chop etish/ }).click();
    const cellDialog = page.getByTestId('cell-labels-dialog');
    const cellPreview = cellDialog.getByTestId('cell-label-barcode');
    await expect(cellPreview).toHaveAttribute('data-format', 'CODE128');
    const cellScreen = await scanline(page, pngSource(await cellPreview.screenshot()), 0.3);
    expect(decodeBarcode(widthsFromScanline(cellScreen))).toBe('B-02-3');
    await cellDialog.getByRole('button', { name: 'Chop etish (1)' }).click();
    await expect.poll(() => printed(page)).toBe(1);
    const cellSvg = page.frameLocator('iframe[data-print-frame]').locator('svg[data-barcode]');
    await expect(cellSvg).toHaveCount(1);
    const cellPaper = await scanline(page, svgSource(await cellSvg.evaluate((node) => node.outerHTML)), 0.3, 6);
    expect(decodeBarcode(widthsFromScanline(cellPaper))).toBe('B-02-3');

    // Skanerdan qaytgan kod sahifada o'sha yacheykani ochadi.
    await scan(page, 'B-02-3');
    await expect(page.getByTestId('cell-card')).toContainText('Yacheyka B-02-3');
  });
});

test('mezon 1: dizayn holatlari — yacheyka skani, «Mavjud 0», muddati yaqin, bo‘sh, xato', async ({ page }) => {
  const today = tashkentDate();
  seedLot('511', 140, addDays(today, 259), 'P-0120-1');
  seedLot('511', 60, addDays(today, 50), 'P-0120-2');
  const vitamin = db.inbound.skus.find((item) => item.productId === '511');
  if (vitamin) vitamin.cell = 'C-03-2';
  await openSku(page);
  await expect(page.getByTestId('sku-table')).toBeVisible();

  // Yacheyka yorlig'i skanerlandi → undagi tovar.
  await scan(page, 'C-03-1');
  const cell = page.getByTestId('cell-card');
  await expect(cell).toContainText('Yacheyka C-03-1');
  await expect(cell).toContainText('C zona · 3-javon · 1-qavat');
  await expect(cell).toContainText('Bolalar termos shishasi');
  await cell.getByRole('button', { name: 'SKU ni ochish' }).click();
  await expect(page.getByTestId('sku-card').getByRole('heading', { name: 'Bolalar termos shishasi' })).toBeVisible();

  // «Mavjud 0»: hammasi band, yo'ldagi postavka P-0113.
  await expect(page.getByTestId('sku-chip')).toHaveText('Mavjud 0');
  await expect(page.getByTestId('sku-zero')).toContainText('Mavjudi tugagan');
  await expect(page.getByTestId('sku-card')).toContainText('P-0113');

  // Muddati yaqin: 50 kunlik partiya sotuvdan chiqarilgan.
  await scan(page, '4780012345714');
  await expect(page.getByTestId('sku-chip')).toHaveText('Muddati yaqin');
  await expect(page.getByTestId('sku-expiry')).toContainText('P-0120-2: muddatiga 60 kundan kam');
  await expect(page.getByTestId('sku-batches')).toContainText('Sotuvdan chiqarilgan');
  await expect(page.getByTestId('sku-batches')).toContainText('P-0120-1');

  // Bo'sh yacheyka (C-03-3): yorliqsiz.
  await scan(page, 'C-03-3');
  await expect(page.getByTestId('cell-card')).toContainText('Bu yacheykada tovar yo‘q');

  // Bo'sh ombor: ro'yxat va yacheykalar bo'sh holati.
  db.inbound.skus.forEach((item) => { item.onHand = 0; item.defect = 0; item.cell = null; });
  db.inbound.lots = [];
  db.inbound.cells = [];
  await page.goto('/warehouse/sku');
  await expect(page.getByTestId('sku-list-empty')).toBeVisible();
  await page.getByRole('tab', { name: /Yacheykalar/ }).click();
  await expect(page.getByTestId('cells-empty')).toContainText('Hali yacheyka yo‘q');
});

test('mezon 1: server xatosi — sahifa yiqilmaydi, skan bloki qoladi, qayta urinish ishlaydi', async ({ page }) => {
  let fail = true;
  await page.route((url) => url.pathname === '/api/v1/admin/inventory/stock', async (route) => {
    if (!fail) return route.fallback();
    return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, message: 'Internal server error', errorCode: 'INTERNAL' }) });
  });
  await openSku(page);
  await expect(page.getByTestId('load-error').first()).toBeVisible();
  await expect(page.getByTestId('sku-scan-card')).toBeVisible();
  await expect(page.getByText(/undefined|NaN/)).toHaveCount(0);
  fail = false;
  await page.getByTestId('load-error').first().getByRole('button').first().click();
  await expect(page.getByTestId('sku-table')).toBeVisible();
});

test('mezon 1: backend hali bermagan yo‘llar (404) — «server hali bermaydi», soxta qator yo‘q, bloklar joyida', async ({ page }) => {
  const missing = (method: string, path: string) => JSON.stringify({ statusCode: 404, message: `Cannot ${method} ${path}`, errorCode: 'NOT_FOUND', requestId: 'e2e' });
  await stubPrint(page);
  await page.route((url) => ['/api/v1/warehouse/cells', '/api/v1/warehouse/cells/labels'].includes(url.pathname) || /^\/api\/v1\/warehouse\/skus\/[^/]+\/(batches|move)$/.test(url.pathname), (route) => {
    const url = new URL(route.request().url());
    return route.fulfill({ status: 404, contentType: 'application/json', body: missing(route.request().method(), url.pathname) });
  });
  await openSku(page, `/warehouse/sku?code=${HEADPHONES}`);
  const card = page.getByTestId('sku-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('batches-unavailable')).toHaveText('Partiyalar ro‘yxatini server hali bermaydi.');
  await expect(page.getByTestId('sku-today-moves')).toBeVisible();

  await card.getByRole('button', { name: 'Yacheykani o‘zgartirish' }).click();
  const dialog = page.getByTestId('move-dialog');
  await dialog.getByPlaceholder(/skanerlang|Skanerlang/).fill('A-01-1');
  await dialog.getByRole('button', { name: 'A-01-1 ga ko‘chirish' }).click();
  await expect(dialog.getByTestId('move-error')).toContainText('Server hali bermaydi');
  expect(db.inbound.skus.find((item) => item.variantId === '50101')?.cell).toBe('B-02-1');
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();

  await page.getByRole('tab', { name: /Yacheykalar/ }).click();
  await expect(page.getByTestId('cells-server-missing')).toContainText('Server hali bermaydi: yacheykalar ma’lumotnomasi');
  // Faqat qoldiqda yozilgan yacheykalar — ma'lumotnomadagi bo'sh A-01-1 kabi soxta qator yo'q.
  const table = page.getByTestId('cells-table');
  await expect(table.locator('tbody tr')).toHaveCount(4);
  await expect(table).not.toContainText('A-01-1');
  await expect(page.getByTestId('cells-map')).toBeVisible();

  // Yacheyka yorlig'i baribir chop etiladi; «chop etildi» belgisi saqlanmasa — rostini aytadi.
  await scan(page, 'B-02-1');
  await page.getByTestId('cell-card').getByRole('button', { name: /Yorliq/ }).first().click();
  await page.getByTestId('cell-labels-dialog').getByRole('button', { name: 'Chop etish (1)' }).click();
  await expect.poll(() => printed(page)).toBe(1);
  await expect(page.getByText('Yorliq chop etildi; «chop etildi» belgisini server hali saqlamaydi.')).toBeVisible();
});

test('mezon 2: sonlar serverdan — qoldiq o‘zgarsa «Yangilash» dan keyin karta va ro‘yxat yangi son ko‘rsatadi', async ({ page }) => {
  await openSku(page, `/warehouse/sku?code=${HEADPHONES}`);
  const card = page.getByTestId('sku-card');
  await expect(card.getByTestId('sku-onhand')).toContainText('128');
  await expect(card.getByTestId('sku-reserved')).toContainText('Band 8');
  await expect(card.getByTestId('sku-available')).toContainText('Mavjud 120');
  const headphones = db.inbound.skus.find((item) => item.variantId === '50101');
  if (headphones) { headphones.onHand = 140; headphones.reserved = 11; }
  await page.getByRole('button', { name: 'Yangilash' }).first().click();
  await expect(card.getByTestId('sku-onhand')).toContainText('140');
  await expect(card.getByTestId('sku-reserved')).toContainText('Band 11');
  await expect(card.getByTestId('sku-available')).toContainText('Mavjud 129');
  await expect(page.getByTestId('sku-table').locator('tr', { hasText: 'Simsiz quloqchinlar' })).toContainText('140');
  // Tab sanog'i — server ro'yxatlari uzunligi.
  await expect(page.getByRole('tab', { name: /Yacheykalar/ })).toContainText(String(db.inbound.cells.length));
});

test('mezon 3: yig‘ishda noto‘g‘ri SKU bloki — tovar nomi va yacheykasi «SKU va yacheykalar» ma’lumotidan', async ({ page }) => {
  // Termos hech bir posilkada yo'q; avval SKU sahifasida A-01-1 ga ko'chiriladi.
  await openSku(page, `/warehouse/sku?code=${THERMOS}`);
  const card = page.getByTestId('sku-card');
  await card.getByRole('button', { name: 'Yacheykani o‘zgartirish' }).click();
  const dialog = page.getByTestId('move-dialog');
  await dialog.getByLabel(/A-01-1/).check();
  await dialog.getByRole('button', { name: 'A-01-1 ga ko‘chirish' }).click();
  await expect(card.getByTestId('sku-cell')).toHaveText('A-01-1');

  await page.goto('/warehouse/picking');
  await expect(page.getByTestId('pick-parcel')).toContainText('L-1240');
  await scan(page, THERMOS, 'scan-field');
  const wrong = page.getByTestId('wrong-item');
  await expect(wrong).toContainText('Boshqa tovar skanerlandi — bu posilkada yo‘q');
  await expect(wrong).toContainText('Bolalar termos shishasi');
  await expect(wrong).toContainText('A-01-1');
  await expect(wrong).toContainText('Bolalar termos shishasini A-01-1 ga qaytaring va B-02-1 dan Simsiz quloqchinlarni oling.');
  await expect(page.getByRole('button', { name: 'Qadoqqa o‘tish' })).toBeDisabled();
});
