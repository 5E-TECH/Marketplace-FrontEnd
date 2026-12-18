import { expect, test, type Page } from '@playwright/test';
import { db } from '../../src/mocks/db';
import { updateMockOperatorLead } from '../../src/mocks/handlers/operator';
import { advanceMockCall, configureMockTelephony, hangupMockCall, setMockOperatorPhone, startMockCall } from '../../src/mocks/telephony';
import { openStaffLogin } from './support/auth';
import { installMockApi } from './support/mockApi';

/**
 * FE-10 «Operator: bir tugma bilan qo‘ng‘iroq va brauzer softfoni» — kartadagi TC1–TC4 va qabul mezonlari: raqam qo‘lda
 * terilmaydi, qo‘ng‘iroq tugmadan 3 s ichida boshlanadi (TEL-2), «Javob bermadi»ni faqat tizim aniqlaydi (TEL-4), mikrofon
 * ruxsatisiz lid berilmaydi, operator o‘z yozuvini tinglaydi va bu auditga yoziladi (TEL-7). TC5 (Permissions-Policy, CSP) —
 * infratuzilma sarlavhalari (backend `deploy/Caddyfile`), e2e da tekshirilmaydi.
 * Mock telefoniya (src/mocks/telephony.ts) testda yoqiladi; softfon — `mock://softphone` (ovozsiz mock dvigatel).
 */
test.use({
  viewport: { width: 1600, height: 1000 },
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

test.beforeEach(async ({ context }) => {
  test.setTimeout(60_000);
  await installMockApi(context);
  configureMockTelephony({ configured: true, scale: 0.2, recordingReadyMs: 0 });
});

async function signInOperator(page: Page) {
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000003');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/operator$/);
}

async function goOnline(page: Page) {
  const online = page.getByRole('radio', { name: 'Onlayn' });
  await online.click();
  await expect(online).toHaveAttribute('aria-checked', 'true');
}

const nextButton = (page: Page) => page.getByRole('button', { name: /Keyingi lid/ });
const card = (page: Page) => page.getByTestId('lead-card');
const softphone = (page: Page) => page.getByTestId('softphone');
const topStatus = (page: Page) => page.getByTestId('softphone-status');
const tile = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Natija' }).getByRole('radio', { name });

async function takeSarvar(page: Page) {
  await nextButton(page).click();
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Sarvar');
}

/**
 * Mikrofon ruxsati brauzer oynasisiz: `window.__mic` — 'granted' | 'prompt' | 'denied'. `__setMic` ruxsat o‘zgarganini
 * (brauzer sozlamasidan) bildiradi; `prompt` da getUserMedia «Ruxsat berish» bosilgandek ishlaydi.
 */
async function stubMicPermission(page: Page, initial: 'granted' | 'prompt' | 'denied') {
  await page.addInitScript((start) => {
    const w = window as unknown as { __mic: string; __setMic: (state: string, notify?: boolean) => void };
    w.__mic = start;
    const listeners = new Set<() => void>();
    const status = {
      get state() { return w.__mic; },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    };
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = ((descriptor: PermissionDescriptor) =>
      descriptor.name === ('microphone' as PermissionName) ? Promise.resolve(status) : query(descriptor)) as typeof navigator.permissions.query;
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (constraints) => {
      if (w.__mic === 'prompt') w.__mic = 'granted';
      return w.__mic === 'granted' ? original(constraints) : Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    };
    w.__setMic = (state, notify = true) => {
      w.__mic = state;
      if (notify) listeners.forEach((listener) => listener());
    };
  }, initial);
}

const setMic = (page: Page, state: 'granted' | 'denied', notify = true) =>
  page.evaluate(([value, flag]) => (window as unknown as { __setMic: (state: string, notify: boolean) => void }).__setMic(value, flag), [state, notify] as const);

test('TC1: F3 → qo‘ng‘iroq tizim orqali 3 s ichida boshlanadi, raqam ko‘rinmaydi va terilmaydi', async ({ page }) => {
  configureMockTelephony({ scale: 1 });
  await signInOperator(page);
  await goOnline(page);
  await expect(topStatus(page)).toHaveText('Softfon: ulangan');
  await takeSarvar(page);

  // Raqam yashirin: kartada ham, qo‘ng‘iroq so‘rovida ham yo‘q.
  await expect(card(page)).toContainText('Raqam yashirin — qo‘ng‘iroq tizim orqali');
  await expect(card(page)).not.toContainText(/\+998 \d{2} \d{3}/);
  await expect(softphone(page)).toContainText('Qo‘ng‘iroq qilinmagan');
  await expect(softphone(page)).toContainText('Raqamni tizim teradi');

  const requested = page.waitForRequest((request) => request.method() === 'POST' && /\/operator\/leads\/L-1275\/call$/.test(request.url()));
  const started = Date.now();
  await page.keyboard.press('F3');
  const request = await requested;
  expect(request.postData() ?? '').not.toMatch(/998|phone/i);
  await expect(softphone(page)).toContainText('Jiringlamoqda', { timeout: 3_000 });
  expect(Date.now() - started).toBeLessThan(3_000);

  await expect(softphone(page)).toContainText('Suhbat', { timeout: 5_000 });
  await expect(softphone(page).getByRole('timer')).toHaveAccessibleName(/Suhbat davomiyligi 00:0\d/);
  await expect(card(page).getByTestId('live-attempt')).toContainText('suhbat boshlandi · yozilmoqda');
  await expect(card(page).getByTestId('live-history')).toContainText('Qo‘ng‘iroq — tizim orqali, mijoz javob berdi');

  const hangup = page.waitForRequest((request) => request.method() === 'POST' && /\/operator\/calls\/\d+\/hangup$/.test(request.url()));
  await page.keyboard.press('F3');
  await hangup;
  await expect(softphone(page)).toContainText('Tugadi');
  await expect(softphone(page)).toContainText('Yozuv lidga bog‘landi. Natijani tanlang');
});

test('TC2: mijoz javob bermadi → tizim aniqlaydi, operator faqat tasdiqlaydi (TEL-4)', async ({ page }) => {
  configureMockTelephony({ scenario: 'NO_ANSWER' });
  await signInOperator(page);
  await goOnline(page);
  await takeSarvar(page);
  // Qo‘ng‘iroqsiz «Javob bermadi» tanlanmaydi — faqat tizim aniqlaydi.
  await expect(tile(page, /Javob bermadi/)).toContainText('faqat tizim aniqlaydi');

  await page.keyboard.press('F3');
  const system = page.getByTestId('system-result');
  await expect(system).toContainText('Tizim aniqladi: Javob bermadi', { timeout: 6_000 });
  await expect(system).toContainText('Lid «Qayta qo‘ng‘iroq» bo‘ladi. Keyingi urinish —');
  await expect(tile(page, /Javob bermadi/)).toHaveAttribute('aria-checked', 'true');
  await expect(tile(page, /Javob bermadi/)).toContainText('tizim aniqladi: Javob bermadi');
  await expect(card(page).getByTestId('live-attempt')).toContainText('tizim aniqladi');

  const confirm = page.getByTestId('footer-action');
  await expect(confirm).toHaveText(/Natijani tasdiqlash/);
  const result = page.waitForRequest((request) => request.method() === 'POST' && /\/operator\/leads\/L-1275\/result$/.test(request.url()));
  await confirm.click();
  expect((await result).postDataJSON()).toMatchObject({ outcome: 'NO_ANSWER' });
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText(/L-1275 · Sarvar → keyingi urinish \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/);
  await expect(page.getByRole('row', { name: /L-1275 Sarvar/ })).toContainText('Javob bermadi');
});

test('TC3: mikrofonga ruxsat yo‘q → tushunarli xabar, lid berilmaydi; «Qayta tekshirish» bilan tiklanadi', async ({ page }) => {
  await stubMicPermission(page, 'denied');
  await signInOperator(page);
  await goOnline(page);

  await expect(topStatus(page)).toHaveText('Softfon: xato');
  await expect(nextButton(page)).toBeDisabled();
  await expect(page.getByTestId('next-reason')).toHaveText('Mikrofon ruxsatisiz lid olinmaydi');
  const micCard = page.getByTestId('mic-card');
  await expect(micCard).toContainText('Mikrofonga ruxsat yo‘q — qo‘ng‘iroq qilib bo‘lmaydi');
  await expect(micCard).toContainText('«Mikrofon» qatorida «Ruxsat berish»ni tanlang.');

  // Brauzer sozlamasida ruxsat berildi — sahifa yangilanmaydi, «Qayta tekshirish» yetarli.
  await setMic(page, 'granted', false);
  await micCard.getByRole('button', { name: 'Qayta tekshirish' }).click();
  await expect(micCard).toHaveCount(0);
  await expect(nextButton(page)).toBeEnabled();
  await expect(topStatus(page)).toHaveText('Softfon: ulangan');
  await takeSarvar(page);

  // Suhbatdan oldin ruxsat olib qo‘yildi — «Qo‘ng‘iroq qilish» yopiq, sozlama tugmasi yo‘riqnomani ochadi.
  await setMic(page, 'denied');
  await expect(page.getByTestId('call-start')).toBeDisabled();
  await expect(page.getByTestId('call-start')).toHaveAttribute('title', 'Mikrofonga ruxsat yo‘q');
  await expect(softphone(page)).toContainText('Ruxsatsiz qo‘ng‘iroq qilib bo‘lmaydi');
  await page.getByTestId('audio-settings').click();
  const guide = page.getByTestId('mic-guide-dialog');
  await expect(guide.getByRole('heading', { name: 'Mikrofonga ruxsat bering' })).toBeVisible();
  await expect(guide).toContainText(new URL(page.url()).host);
  await expect(guide).toContainText('Bo‘lmasa — nazoratchiga ayting:');
  await guide.getByRole('button', { name: 'Qayta tekshirish' }).click();
  await expect(guide).toContainText('Ruxsat hali berilmagan — 1–2-qadamni takrorlang.');
  await setMic(page, 'granted', false);
  await guide.getByRole('button', { name: 'Qayta tekshirish' }).click();
  await expect(guide).toHaveCount(0);
  await expect(page.getByTestId('call-start')).toBeEnabled();
  // Bron va karta joyida qoldi.
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Sarvar');
});

test('TC3: ruxsat hali so‘ralmagan → oldin tushuntirish, «Davom etish»dan keyin lid beriladi', async ({ page }) => {
  await stubMicPermission(page, 'prompt');
  await signInOperator(page);
  await goOnline(page);
  await expect(topStatus(page)).toHaveText('Softfon: ulanmagan');

  await nextButton(page).click();
  const ask = page.getByTestId('mic-ask-dialog');
  await expect(ask.getByRole('heading', { name: 'Mikrofonga ruxsat kerak' })).toBeVisible();
  await expect(ask).toContainText('Ruxsatsiz lid berilmaydi — aks holda 10 daqiqalik bron bekorga ketadi.');
  await ask.getByRole('button', { name: 'Keyinroq' }).click();
  await expect(ask).toHaveCount(0);
  await expect(card(page)).toHaveCount(0);

  await nextButton(page).click();
  await ask.getByRole('button', { name: 'Davom etish' }).click();
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText('Sarvar');
  await expect(topStatus(page)).toHaveText('Softfon: ulangan');
});

test('TC4: operator o‘z yozuvini tinglaydi — lid kartasida va «Bugungi urinishlarim»da, har ochilish auditda (TEL-7)', async ({ page }) => {
  const opened = () => page.waitForResponse((response) => response.request().method() === 'POST' && /\/calls\/\d+\/recording-link$/.test(response.url()));
  const listens = () => db.userAudit.filter((entry) => entry.action === 'call.recording.listen' && entry.actorId === 'U-0003');
  const dialog = page.getByTestId('recording-dialog');
  await signInOperator(page);
  await goOnline(page);
  await takeSarvar(page);
  // Boshqa operatorning (Feruza Y.) va qo‘ng‘iroqsiz urinishlarda yozuv tugmasi yo‘q.
  await expect(card(page).getByRole('button', { name: /^Yozuvni tinglash/ })).toHaveCount(0);

  await page.keyboard.press('F3');
  await expect(softphone(page)).toContainText('Suhbat', { timeout: 5_000 });
  await page.keyboard.press('F3');
  await expect(softphone(page)).toContainText('Tugadi');
  // Natija hali saqlanmagan: joriy urinish «suhbat 00:0x» va ▶ (operator-natija).
  const live = card(page).getByTestId('live-attempt');
  await expect(live).toContainText(/suhbat 00:0\d/);
  const first = opened();
  await live.getByRole('button', { name: /^Yozuvni tinglash: L-1275, 3-urinish/ }).click();
  expect((await first).status()).toBe(200);
  await expect(dialog.getByRole('heading', { name: 'Qo‘ng‘iroq yozuvi' })).toBeVisible();
  await expect(dialog).toContainText(/3-urinish · \d{2}:\d{2}/);
  await expect(dialog.getByRole('group', { name: 'L-1275 · Sarvar' })).toBeVisible();
  await expect(dialog).toContainText('Tinglash audit jurnaliga yoziladi');
  await expect(dialog).toContainText(/\d{2}\.\d{2}\.\d{4} gacha saqlanadi \(90 kun\)/);
  await expect(dialog).toContainText('Faqat o‘z qo‘ng‘iroqlaringizni tinglaysiz. Suhbat paytida yozuv ijro etilmaydi.');
  expect(listens()).toHaveLength(1);
  expect(listens()[0].meta).toMatchObject({ leadId: 'L-1275', role: 'OPERATOR_LEAD' });
  await dialog.getByRole('button', { name: 'Yopish' }).last().click();
  await expect(dialog).toHaveCount(0);

  await page.keyboard.press('Alt+4');
  await page.getByRole('dialog').getByRole('button', { name: /Rejalashtirish/ }).click();
  await expect(card(page)).toHaveCount(0);

  // «Bugungi urinishlarim»: ▶ → o‘sha oyna.
  const second = opened();
  await page.getByRole('button', { name: 'L-1275 yozuvini tinglash' }).click();
  expect((await second).status()).toBe(200);
  await expect(dialog.getByRole('group', { name: 'L-1275 · Sarvar' })).toBeVisible();
  await expect(dialog).toContainText(/\d{2}:\d{2} · «O‘ylab ko‘radi»/);
  expect(listens()).toHaveLength(2);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // Lid qayta navbatga keldi — kartadagi 3-urinishda yozuv bor; suhbat paytida ▶ yopiq.
  updateMockOperatorLead('L-1275', (lead) => ({ ...lead, nextAttemptAt: new Date(Date.now() - 60_000).toISOString() }));
  await takeSarvar(page);
  const play = card(page).getByRole('button', { name: /^Yozuvni tinglash: L-1275, 3-urinish, 00:0\d$/ });
  await expect(play).toBeEnabled();
  await expect(card(page).getByRole('button', { name: /^Yozuvni tinglash: L-1275, [12]-urinish/ })).toHaveCount(0);
  await page.keyboard.press('F3');
  await expect(softphone(page)).toContainText('Suhbat', { timeout: 5_000 });
  await expect(play).toBeDisabled();
  await expect(play).toHaveAttribute('title', 'Suhbat paytida yozuv ijro etilmaydi');
  await page.keyboard.press('F3');
  await expect(softphone(page)).toContainText('Tugadi');
  const third = opened();
  await play.click();
  expect((await third).status()).toBe(200);
  await expect(dialog).toContainText('3-urinish');
  await expect(dialog).toContainText('«O‘ylab ko‘radi»');
  expect(listens()).toHaveLength(3);
});

test('TEL-7: boshqa operatorning yozuvi operatorga ochilmaydi — kartada ▶ yo‘q, API 403, rad auditda', async ({ page }) => {
  // Feruza Y. (boshqa operator) qo‘ng‘irog‘i: mijoz javob bergan, yozuv tayyor. Telefon har operatorniki (FE-105).
  setMockOperatorPhone('U-0042', 'EXTENSION', '1042', 'U-0007');
  const other = startMockCall({ leadId: 'L-1275', operatorId: 'U-0042', operatorName: 'Feruza Y.', customerName: 'Sarvar' });
  if (!('id' in other)) throw new Error(other.message);
  advanceMockCall('CONNECTED');
  hangupMockCall('U-0042', other.id);
  const audits = (action: string) => db.userAudit.filter((entry) => entry.action === action && entry.actorId === 'U-0003');

  const authorized = page.waitForRequest((request) => /\/api\/v1\/operator\//.test(request.url()) && Boolean(request.headers().authorization));
  await signInOperator(page);
  const bearer = (await authorized).headers().authorization;
  await goOnline(page);
  await takeSarvar(page);
  // Kartada Feruza Y. urinishlarida yozuv tugmasi yo‘q (faqat o‘z urinishlarida bo‘ladi).
  await expect(card(page)).toContainText('Feruza Y.');
  await expect(card(page).getByRole('button', { name: /^Yozuvni tinglash/ })).toHaveCount(0);

  // To‘g‘ridan-to‘g‘ri so‘rov ham rad etiladi (BE-15 `recordingAccess`) va rad audit jurnaliga yoziladi.
  const status = await page.evaluate(async ([id, token]) => {
    const response = await fetch(`/api/v1/calls/${id}/recording-link`, {
      method: 'POST',
      headers: { Authorization: token, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ mode: 'LISTEN' }),
    });
    return response.status;
  }, [other.id, bearer] as const);
  expect(status).toBe(403);
  expect(audits('call.recording.denied')).toHaveLength(1);
  expect(audits('call.recording.denied')[0].meta).toMatchObject({ leadId: 'L-1275', mode: 'LISTEN', reason: 'NOT_OWNER' });
  expect(audits('call.recording.listen')).toHaveLength(0);
});

test('telefoniya so‘rovga javob bermadi (REQUESTED dan siljimadi) → 15 s da «Qo‘ng‘iroq ulanmadi», so‘rov serverda tugatiladi; F3 qayta chaqiradi', async ({ page }) => {
  configureMockTelephony({ scenario: 'STALLED', scale: 1 });
  await signInOperator(page);
  await goOnline(page);
  await takeSarvar(page);

  const first = page.waitForResponse((response) => response.request().method() === 'POST' && /\/operator\/leads\/L-1275\/call$/.test(response.url()));
  await page.keyboard.press('F3');
  const stale = ((await (await first).json()) as { data: { id: string } }).data.id;
  await expect(softphone(page)).toContainText('Ulanmoqda');
  // Osilgan so‘rov serverda o‘zi tugatiladi — aks holda backend uni 1 kun «faol» deb, keyingi qo‘ng‘iroqlarni 409 qiladi.
  const hangup = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith(`/operator/calls/${stale}/hangup`), { timeout: 20_000 });
  await expect(softphone(page)).toContainText('Qo‘ng‘iroq ulanmadi', { timeout: 20_000 });
  await expect(softphone(page)).toContainText('Telefoniya liniyasi javob bermadi');
  await expect(card(page).getByTestId('live-attempt')).toContainText('ulanmadi — urinish hisoblanmaydi');
  // Toast (18-kadr) — yopilguncha turadi.
  await expect(page.getByText('F3 bilan qayta urinib ko‘ring; takrorlansa, nazoratchiga ayting.')).toBeVisible();

  await hangup;

  // F3 — yangi qo‘ng‘iroq (eski so‘rov tugatilgan, 409 yo‘q).
  configureMockTelephony({ scenario: 'ANSWERED' });
  const again = page.waitForResponse((response) => response.request().method() === 'POST' && /\/operator\/leads\/L-1275\/call$/.test(response.url()));
  await page.keyboard.press('F3');
  const retried = await again;
  expect(retried.status()).toBe(201);
  expect(((await retried.json()) as { data: { id: string } }).data.id).not.toBe(stale);
  await expect(softphone(page)).toContainText('Suhbat', { timeout: 10_000 });
  await expect(page.getByText('F3 bilan qayta urinib ko‘ring; takrorlansa, nazoratchiga ayting.')).toHaveCount(0);
});

test('softfon serveri javob bermaydi → «Telefoniya bilan aloqa yo‘q», lid berilmaydi; «Qayta ulanish» bilan tiklanadi', async ({ page }) => {
  let down = true;
  await page.route('**/api/v1/operator/softphone', (route) => (down
    ? route.fulfill({ status: 503, json: { statusCode: 503, errorCode: 'SERVICE_UNAVAILABLE', message: 'Telefoniya serveri javob bermadi', requestId: 'req-sf-503' } })
    : route.fallback()));
  await signInOperator(page);
  await goOnline(page);

  const failed = page.getByTestId('link-failed');
  await expect(failed).toContainText('Telefoniya bilan aloqa yo‘q — qo‘ng‘iroq qilib bo‘lmaydi', { timeout: 15_000 });
  await expect(failed).toContainText('Internet aloqasini tekshiring.');
  await expect(failed).toContainText(/Oxirgi urinish: \d{2}:\d{2} · Xato raqami: req-sf-503/);
  await expect(topStatus(page)).toHaveText('Softfon: xato');
  await expect(nextButton(page)).toBeDisabled();
  await expect(page.getByTestId('next-reason')).toHaveText('Telefoniya ulanmagan — lid olinmaydi');

  down = false;
  await failed.getByRole('button', { name: 'Qayta ulanish' }).click();
  await expect(failed).toHaveCount(0);
  await expect(topStatus(page)).toHaveText('Softfon: ulangan');
  await expect(nextButton(page)).toBeEnabled();
});

test('planshet 768: holat menyusi, «Softfon · Bronlarim · soat» alohida qatorda, pastki panel ikki qatorli (29–33-kadrlar)', async ({ page }) => {
  configureMockTelephony({ scale: 1 });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/login');
  await openStaffLogin(page);
  await page.getByLabel('Telefon raqami').fill('900000003');
  await page.getByLabel('Parol').fill('Secure123');
  await page.getByRole('button', { name: 'Kirish', exact: true }).click();
  await expect(page).toHaveURL(/\/operator$/);

  // Holat — «● Oflayn ⌄» tugmasi va menyu (karkas-E 5.4); segmentlar yo'q.
  await expect(page.getByRole('radio', { name: 'Onlayn' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Holat: Oflayn — o‘zgartirish' }).click();
  const menu = page.getByRole('menu', { name: 'Holat' });
  await expect(menu.getByRole('menuitemradio', { name: 'Oflayn' })).toHaveAttribute('aria-checked', 'true');
  await menu.getByRole('menuitemradio', { name: 'Onlayn' }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Holat: Onlayn — o‘zgartirish' })).toBeVisible();

  // Sarlavha ostidagi qator: softfon, bronlar, soat — sarlavhadan pastda.
  const header = await page.locator('header').first().boundingBox();
  const status = await topStatus(page).boundingBox();
  await expect(topStatus(page)).toHaveText('Softfon: ulangan');
  expect(status?.y ?? 0).toBeGreaterThanOrEqual((header?.y ?? 0) + (header?.height ?? 0) - 1);

  await takeSarvar(page);
  // Natija tanlanmaguncha tasdiqlash o'chiq — qisqa sabab tugma ostida (29-kadr).
  await expect(page.getByTestId('footer-reason')).toBeVisible();
  await expect(page.getByTestId('footer-reason')).toHaveText('Faqat «Buyurtma tasdiqlandi» uchun');

  await page.keyboard.press('F3');
  await expect(softphone(page)).toContainText('Jiringlamoqda', { timeout: 3_000 });
  // «Ovozsiz» — faqat belgi (52), nomi ekran o'qigich uchun qoladi (30-kadr).
  const mute = page.getByTestId('call-mute');
  await expect(mute).toHaveAccessibleName('Ovozsiz');
  expect((await mute.boundingBox())?.width ?? 0).toBeLessThanOrEqual(53);
  // 2-qator: softfon guruhi va tasdiqlash tugmasi yonma-yon, summa tepada.
  const hangup = await page.getByTestId('call-hangup').boundingBox();
  const action = await page.getByTestId('footer-action').boundingBox();
  const sum = await page.getByTestId('order-sum').boundingBox();
  expect(Math.abs((hangup?.y ?? 0) - (action?.y ?? 100))).toBeLessThan(12);
  expect((sum?.y ?? 0) + (sum?.height ?? 0)).toBeLessThanOrEqual((hangup?.y ?? 0) + 1);
});
