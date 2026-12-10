import { expect, test, type Page, type Request } from '@playwright/test';
import { MOCK_OTP_CODE } from '../../src/mocks/handlers/sellerAuth';
import { installMockApi } from './support/mockApi';

/**
 * FE-28 «Postback va API» (sotuvchi-postback-piksel, sotuvchi-yuborish-jurnali, sotuvchi-api-kalitlar,
 * sotuvchi-api-hujjat, sotuvchi-sahifa-sozlash): postback manzili va sir, Meta CAPI tokeni (faqat yoziladi),
 * yuborilganlar jurnali, lid API kalitlari va hujjat. Karta TC1–TC6 va qabul mezonlari.
 * Sotuvchi A — Jasur T. (900000001: k7m2qa sozlangan, p3v9tx — yo'q), sotuvchi B — Sevara Y. (900000010: s4n8yd).
 */
test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

async function loginSeller(page: Page, phone = '900000001') {
  await page.goto('/login');
  await page.getByLabel('Telefon raqami').fill(phone);
  await page.getByRole('button', { name: 'Kod olish' }).click();
  await page.getByLabel('SMS kod', { exact: true }).fill(MOCK_OTP_CODE);
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/affiliate$/);
}

/** Hamkor lid API (BE-43): sotuvchining sayti serveridan keladigan ariza — test brauzer ichidan yuboradi. */
async function partnerLead(page: Page, key: string, code: string, idem: string) {
  return page.evaluate(async ({ key, code, idem }) => {
    const response = await fetch('/api/v1/partner/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': key, 'Idempotency-Key': idem },
      body: JSON.stringify({ code, name: 'Aziza Karimova', phone: '+998901234567', sub1: 'fb-reels-1' }),
    });
    return { status: response.status, body: await response.json() as { data?: { leadId: string }; message?: string } };
  }, { key, code, idem });
}

/** Birinchi sotuvchining fixtura kaliti («Asosiy landing», faol). */
const FIXTURE_KEY = 'elk_7Qm2xK9pL3vN8rT1wY6zB4cD0fG5hJ2s';

async function openStream(page: Page, code: string) {
  await page.goto('/affiliate/postback');
  await page.getByTestId(`stream-${code}`).click();
  await expect(page.getByTestId(`stream-${code}`)).toHaveAttribute('aria-checked', 'true');
}

test('TC1: manzil va sir saqlandi → lid keldi → jurnalda «Yuborildi» va javob kodi', async ({ page }) => {
  await loginSeller(page);
  await openStream(page, 'p3v9tx');
  await page.getByLabel('Postback URL').fill('https://trk.example.uz/pb?status={status}&lead={lead_id}');
  const saved = page.waitForResponse((response) => response.url().endsWith('/affiliate/streams/332') && response.request().method() === 'PATCH');
  await page.getByTestId('postback-save').click();
  const patch = (await saved).request().postDataJSON() as { postbackUrl: string; postbackSecret: string };
  expect(patch.postbackUrl).toBe('https://trk.example.uz/pb?status={status}&lead={lead_id}');
  expect(patch.postbackSecret).toMatch(/^pbs_[A-Za-z0-9]{32}$/);

  // Sir bir marta: oynada to'liq, «Tayyor» belgisiz bosilmaydi; yopilgach — faqat «saqlangan».
  const dialog = page.getByTestId('secret-dialog');
  await expect(dialog.getByTestId('shown-once-value')).toHaveText(patch.postbackSecret);
  await expect(dialog.getByRole('button', { name: 'Tayyor' })).toBeDisabled();
  await dialog.getByText('Sirni trekerga qo‘ydim').click();
  await dialog.getByRole('button', { name: 'Tayyor' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('postback-secret')).toContainText('saqlangan');
  expect(await page.content()).not.toContain(patch.postbackSecret);

  const lead = await partnerLead(page, FIXTURE_KEY, 'p3v9tx', 'tc1-ariza-1');
  expect(lead.status).toBe(201);

  await page.goto('/affiliate/postback/log?stream=332');
  const row = page.getByTestId('journal-row').first();
  await expect(row).toHaveAttribute('data-status', 'SENT');
  await expect(row).toContainText(`L-${lead.body.data?.leadId}`);
  await expect(row).toContainText('Lid keldi');
  await expect(row).toContainText('Yuborildi');
  await expect(row).toContainText('200');
});

test('TC2: ichki manzil (127.0.0.1, 10.0.0.5) saqlanmaydi — backend matni maydon ostida', async ({ page }) => {
  await loginSeller(page);
  await openStream(page, 'p3v9tx');
  await page.getByLabel('Postback URL').fill('http://127.0.0.1/postback');
  const rejected = page.waitForResponse((response) => response.url().endsWith('/affiliate/streams/332') && response.request().method() === 'PATCH');
  await page.getByTestId('postback-save').click();
  expect((await rejected).status()).toBe(400);
  await expect(page.getByTestId('postback-url-error')).toHaveText('Ichki/xususiy manzilga so\'rov taqiqlangan (SSRF)');
  await expect(page.getByLabel('Postback URL')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('secret-dialog')).toHaveCount(0);

  // «Sahifani sozlash» → «Postback va piksellar»: xuddi shu qoida.
  await page.goto('/affiliate/pages/332');
  const section = page.getByTestId('settings-postback');
  await section.getByLabel('Postback URL').fill('http://10.0.0.5/postback');
  const again = page.waitForResponse((response) => response.url().endsWith('/affiliate/streams/332') && response.request().method() === 'PATCH');
  await page.getByTestId('changes-card').getByRole('button', { name: 'Saqlash' }).click();
  expect((await again).status()).toBe(400);
  await expect(section.getByTestId('postback-url-error')).toContainText('Ichki/xususiy manzilga so\'rov taqiqlangan (SSRF)');

  // Saqlanmagan: sahifa qayta ochilsa manzil bo'sh.
  await page.goto('/affiliate/postback?stream=332');
  await expect(page.getByLabel('Postback URL')).toHaveValue('');
});

test('TC3: CAPI tokeni saqlangach qayta ochilsa ko‘rinmaydi — faqat «saqlangan»', async ({ page }) => {
  await loginSeller(page);
  await openStream(page, 'p3v9tx');
  const pixels = page.getByTestId('pixels-card');
  await pixels.getByRole('button', { name: 'Token qo‘shish' }).click();
  await pixels.getByTestId('capi-token-input').fill('EAAGsotuvchiTokeni123');
  const saved = page.waitForResponse((response) => response.url().endsWith('/affiliate/streams/332') && response.request().method() === 'PATCH');
  await pixels.getByRole('button', { name: 'Tokenni saqlash' }).click();
  expect((await saved).request().postDataJSON()).toEqual({ capiToken: 'EAAGsotuvchiTokeni123' });
  await expect(pixels.getByTestId('capi-token')).toContainText('saqlangan');

  const reloaded = page.waitForResponse((response) => /\/affiliate\/streams(\?|$)/.test(response.url()) && response.request().method() === 'GET');
  await page.reload();
  const body = await (await reloaded).text();
  expect(body).not.toContain('EAAGsotuvchiTokeni123');
  await expect(page.getByTestId('capi-token')).toContainText('saqlangan');
  await expect(page.getByTestId('capi-token-input')).toHaveCount(0);
  expect(await page.content()).not.toContain('EAAGsotuvchiTokeni123');

  // «Sahifani sozlash» da ham: «••••••••» va «Yangi token», maydon yo'q.
  await page.goto('/affiliate/pages/332');
  const settings = page.getByTestId('settings-postback');
  await expect(settings.getByTestId('capi-token')).toContainText('saqlangan');
  await expect(settings.getByRole('button', { name: 'Yangi token' })).toBeVisible();
  expect(await page.content()).not.toContain('EAAGsotuvchiTokeni123');
});

test('TC4: noto‘g‘ri CAPI tokeni → jurnalda «Xato» va Meta sababi sotuvchiga ko‘rinadi', async ({ page }) => {
  await loginSeller(page);
  await page.goto('/affiliate/postback');
  const pixels = page.getByTestId('pixels-card');
  await expect(pixels.getByTestId('capi-last')).toContainText('Meta qabul qildi');
  await pixels.getByRole('button', { name: 'Yangi token' }).click();
  await pixels.getByTestId('capi-token-input').fill('EAAG-xato-eskirgan-token');
  await pixels.getByRole('button', { name: 'Tokenni saqlash' }).click();
  await expect(pixels.getByTestId('capi-token')).toContainText('saqlangan');

  expect((await partnerLead(page, FIXTURE_KEY, 'k7m2qa', 'tc4-ariza-1')).status).toBe(201);

  await page.goto('/affiliate/postback/log?kind=capi&stream=331');
  const row = page.getByTestId('journal-row').first();
  await expect(row).toHaveAttribute('data-status', 'FAILED');
  await expect(row).toContainText('Xato');
  await expect(row).toContainText('190: Invalid OAuth access token.');
  await row.getByRole('button').click();
  const dialog = page.getByTestId('delivery-dialog');
  await expect(dialog.getByTestId('delivery-last-error')).toContainText('190: Invalid OAuth access token.');
  await dialog.getByRole('button', { name: 'Yopish' }).first().click();

  // Sozlamada ham ogohlantirish.
  await page.goto('/affiliate/postback');
  await expect(page.getByTestId('capi-alert')).toContainText('Meta CAPI ishlamayapti');
  await page.goto('/affiliate/pages/331');
  await expect(page.getByTestId('settings-postback').getByTestId('capi-alert')).toContainText('Meta CAPI: token rad etildi');
});

test('TC5: kalit bir marta to‘liq, keyin niqoblangan; bekor qilingach — «Bekor qilingan» va 401', async ({ page }) => {
  await loginSeller(page);
  await page.goto('/affiliate/postback/keys');
  await expect(page.getByTestId('api-keys-limit')).toContainText('daqiqasiga 60 ta so‘rov');
  await page.getByTestId('api-key-new').click();
  const create = page.getByTestId('api-key-create');
  await create.getByLabel('Kalit nomi').fill('Yangi landing');
  const created = page.waitForResponse((response) => response.url().endsWith('/affiliate/api-keys') && response.request().method() === 'POST');
  await create.getByRole('button', { name: 'Kalit yaratish' }).click();
  const key = ((await (await created).json()) as { data: { key: string } }).data.key;
  expect(key).toMatch(/^elk_[A-Za-z0-9]{32}$/);

  const shown = page.getByTestId('api-key-created');
  await expect(shown.getByTestId('shown-once-value')).toHaveText(key);
  await expect(shown.getByRole('button', { name: 'Tayyor' })).toBeDisabled();
  await shown.getByText('Kalitni serverimga saqladim').click();
  await shown.getByRole('button', { name: 'Tayyor' }).click();
  await expect(shown).toBeHidden();

  const row = page.getByTestId('api-key-row').filter({ hasText: 'Yangi landing' });
  await expect(row.getByTestId('api-key-masked')).toHaveText(`••••${key.slice(-4)}`);
  expect(await page.content()).not.toContain(key);
  // Qayta ochilganda ham to'liq kalit yo'q.
  await page.reload();
  await expect(page.getByTestId('api-key-row').first()).toBeVisible();
  expect(await page.content()).not.toContain(key);

  expect((await partnerLead(page, key, 'k7m2qa', 'tc5-ariza-1')).status).toBe(201);

  await page.getByRole('button', { name: 'Yangi landing kalitini bekor qilish' }).click();
  const confirm = page.getByTestId('api-key-revoke');
  await expect(confirm).toBeVisible();
  const revoked = page.waitForResponse((response) => /\/affiliate\/api-keys\/\d+$/.test(response.url()) && response.request().method() === 'DELETE');
  await confirm.getByRole('button', { name: 'Kalitni bekor qilish' }).click();
  expect((await revoked).status()).toBe(200);
  const revokedRow = page.getByTestId('api-key-row').filter({ hasText: 'Yangi landing' });
  await expect(revokedRow).toHaveAttribute('data-revoked', 'true');
  await expect(revokedRow).toContainText('Bekor qilingan');

  const after = await partnerLead(page, key, 'k7m2qa', 'tc5-ariza-2');
  expect(after.status).toBe(401);
  expect(after.body.message).toBe('Kalit noto‘g‘ri yoki bekor qilingan');
});

test('TC6: sotuvchi A sotuvchi B ning jurnalini ocha olmaydi — so‘rovda sotuvchi ID si yo‘q, begona sahifa «topilmadi»', async ({ page }) => {
  const requests: Request[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/affiliate/')) requests.push(request);
  });
  await loginSeller(page);

  await page.goto('/affiliate/postback/log?stream=3391');
  await expect(page.getByTestId('journal-foreign')).toContainText('Sahifa topilmadi');
  await page.goto('/affiliate/postback?stream=3391');
  await expect(page.getByTestId('stream-not-found')).toBeVisible();
  await expect(page.getByTestId('stream-s4n8yd')).toHaveCount(0);

  await page.goto('/affiliate/postback/log');
  await expect(page.getByTestId('journal-row').first()).toBeVisible();
  await expect(page.getByTestId('journal')).not.toContainText('s4n8yd');

  const urls = requests.map((request) => request.url());
  expect(urls.some((url) => url.includes('streamId=3391'))).toBe(false);
  expect(urls.some((url) => /affiliateId|sellerId|ownerId|userId/i.test(url))).toBe(false);

  // Backend ham faqat o'zinikini beradi: begona `streamId` — bo'sh ro'yxat.
  const direct = await page.evaluate(async () => {
    const token = localStorage.getItem('elchi_access_token');
    const response = await fetch('/api/v1/affiliate/postbacks?streamId=3391', { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: 'include' });
    return (await response.json()) as { data: { items: unknown[] } };
  });
  expect(direct.data.items).toEqual([]);
});

test('TC6: sotuvchi B faqat o‘z sahifasi va jurnalini ko‘radi', async ({ page }) => {
  await loginSeller(page, '900000010');
  await page.goto('/affiliate/postback/log');
  await expect(page.getByTestId('journal-row').first()).toBeVisible();
  await expect(page.getByTestId('journal')).toContainText('s4n8yd');
  await expect(page.getByTestId('journal')).not.toContainText('k7m2qa');
  await page.goto('/affiliate/postback/log?stream=331');
  await expect(page.getByTestId('journal-foreign')).toBeVisible();
});

test('jurnal: holat filtri, tafsilot va «Qayta yuborish»; hujjat sahifasi', async ({ page }) => {
  await loginSeller(page);
  await page.goto('/affiliate/postback/log?stream=331&status=FAILED');
  const failed = page.getByTestId('journal-row');
  await expect(failed).toHaveCount(1);
  await expect(failed.first()).toContainText('Rad etildi');
  await failed.first().getByRole('button').click();
  const dialog = page.getByTestId('delivery-dialog');
  await expect(dialog).toContainText('5 / 5');
  await expect(dialog.getByTestId('delivery-request')).toContainText('X-Elchi-Signature: sha256=');
  const retried = page.waitForResponse((response) => response.url().endsWith('/retry') && response.request().method() === 'POST');
  await dialog.getByRole('button', { name: 'Qayta yuborish' }).click();
  expect((await retried).status()).toBe(200);
  await expect(page.getByText('Qayta yuborish navbatga qo‘shildi')).toBeVisible();

  await page.goto('/affiliate/postback/docs');
  await expect(page.getByRole('heading', { name: 'Lid API hujjati', level: 1 })).toBeVisible();
  await expect(page.locator('#limit')).toContainText('daqiqasiga 60 ta so‘rov');
  await expect(page.locator('#hmac')).toContainText('X-Elchi-Signature');
});
