import { setupWorker } from 'msw/browser';
import { handlers, unmockedApiHandler } from './handlers';
import { advanceMockCall, configureMockTelephony, mockTelephony } from './telephony';

declare global {
  interface Window {
    /** Dev namoyishi: qo'ng'iroq stsenariysini konsoldan almashtirish (QA, dizayn holatlari). */
    __elchiTelephony?: {
      configure: typeof configureMockTelephony;
      config: typeof mockTelephony;
      advance: typeof advanceMockCall;
    };
  }
}

/** Dev rejimi: backendsiz ishlash (FE-02). Faqat `VITE_API_MOCKS=true` da yuklanadi. */
export async function startMockApi(): Promise<void> {
  // Dev namoyishi: telefoniya ulangan (FE-10 softfon). Testlarda (`resetMockDb`) — o'chiq, natija qo'lda (FE-08).
  configureMockTelephony({ configured: true });
  // Masalan: `__elchiTelephony.configure({ scenario: 'NO_ANSWER' })` — keyingi qo'ng'iroq javobsiz tugaydi.
  window.__elchiTelephony = { configure: configureMockTelephony, config: mockTelephony, advance: advanceMockCall };
  const worker = setupWorker(...handlers, unmockedApiHandler);
  await worker.start({
    // Rasm, shrift, Vite modullari — mock emas, o'tib ketadi.
    onUnhandledRequest: 'bypass',
    quiet: true,
  });
  console.info('[mock] API mock rejimida: telefon 900000001…900000008 (8 rol), parol — istalgan; sotuvchi SMS kodi — 123456 (900000010 — eski oferta, JShShIR rad etilgan).');
}
