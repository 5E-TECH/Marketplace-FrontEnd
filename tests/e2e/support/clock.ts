import { test } from '@playwright/test';

/**
 * Soatga bog'liq e2e testlar uchun qat'iy vaqt — 16.12.2026 (chorshanba), 12:00 Toshkent.
 *
 * Mock vaqtlari (`src/mocks`) «hozirdan N daqiqa/soat oldin (keyin)» quriladi. Kun o'rtasida ular shu kun ichida
 * qoladi; yarim tunga yaqin esa (Toshkent 00:00–05:00 — CI uchun UTC 19:00–24:00) «bugun» «kecha»ga aylanib,
 * «bugun HH:MM» va «bugun» filtri testlari yiqilardi. Shuning uchun ikkala soat ham shu bir vaqtdan boshlanadi:
 *  - brauzer — `context.clock.install({ time })`: `Date`/`Intl` shu vaqtdan oqadi, taymerlar real vaqtda ishlaydi;
 *  - Node (mock handler'lar, `resetMockDb()`, spec ichidagi `tashkentDate()`) — global `Date` test davomida shu
 *    vaqtdan oqadigan qilib siljitiladi va test tugagach qaytariladi.
 * Vaqt ikkala tomonda ham oqadi (muzlatilmaydi): mock'dagi «hozir» bilan brauzerdagi «hozir» bir xil yuradi,
 * `Date.now()` dan yasalgan ID lar takrorlanmaydi.
 */
export const E2E_NOON = Date.parse('2026-12-16T12:00:00+05:00');

const RealDate = Date;

/** Node `Date` i: `Date.now()`, `new Date()` va `Date()` — `at` dan boshlab oqadi; argumentli `new Date(x)` o'zgarmaydi. */
function shiftNodeClock(at: number): void {
  const shift = at - RealDate.now();
  const now = () => RealDate.now() + shift;
  const Shifted: DateConstructor = new Proxy(RealDate, {
    construct: (target, args: unknown[], newTarget: unknown) =>
      Reflect.construct(target, args.length ? args : [now()], newTarget === Shifted ? target : (newTarget as typeof RealDate)) as Date,
    apply: () => new RealDate(now()).toString(),
    get: (target, prop, receiver: unknown) => (prop === 'now' ? now : Reflect.get(target, prop, receiver)) as unknown,
  });
  globalThis.Date = Shifted;
}

function restoreNodeClock(): void {
  globalThis.Date = RealDate;
}

/**
 * Spec boshida, `installMockApi` li `beforeEach` dan OLDIN chaqiring — mock baza siljigan vaqt bilan qurilsin.
 * Shu spec ichida `page.clock.*` chaqirilmasin: Playwright clock jurnaliga Node vaqti yoziladi, siljigan vaqt
 * yangi sahifada brauzer soatini sakratadi.
 */
export function fixClock(at: number = E2E_NOON): void {
  test.beforeEach(async ({ context }) => {
    // Avval brauzer (jurnalga haqiqiy Node vaqti yozilsin), keyin Node.
    await context.clock.install({ time: at });
    shiftNodeClock(at);
  });
  test.afterEach(() => {
    restoreNodeClock();
  });
}
