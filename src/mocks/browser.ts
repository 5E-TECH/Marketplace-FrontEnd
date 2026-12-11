import { setupWorker } from 'msw/browser';
import { handlers, unmockedApiHandler } from './handlers';
import { seedMockSiteCartLead, setMockStock, setMockUpsellWindow } from './handlers/operator';
import { advanceMockCall, configureMockTelephony, mockTelephony } from './telephony';

declare global {
  interface Window {
    /** Dev namoyishi: qo'ng'iroq stsenariysini konsoldan almashtirish (QA, dizayn holatlari). */
    __elchiTelephony?: {
      configure: typeof configureMockTelephony;
      config: typeof mockTelephony;
      advance: typeof advanceMockCall;
    };
    /** FE-29 namoyishi: 12-qoida oynasi (`upsellWindow({ from: '09:00', to: '18:00', open: false })`) va qoldiq. */
    __elchiOperator?: {
      upsellWindow: typeof setMockUpsellWindow;
      stock: typeof setMockStock;
    };
  }
}

/** Dev rejimi: backendsiz ishlash (FE-02). Faqat `VITE_API_MOCKS=true` da yuklanadi. */
export async function startMockApi(): Promise<void> {
  // Dev namoyishi: telefoniya ulangan (FE-10 softfon). Testlarda (`resetMockDb`) — o'chiq, natija qo'lda (FE-08).
  configureMockTelephony({ configured: true });
  // Masalan: `__elchiTelephony.configure({ scenario: 'NO_ANSWER' })` — keyingi qo'ng'iroq javobsiz tugaydi.
  window.__elchiTelephony = { configure: configureMockTelephony, config: mockTelephony, advance: advanceMockCall };
  // FE-29: saytdagi savatdan 2 ta mahsulotli lid (L-1292 Laylo) — «Keyingi lid» birinchi beradi. Testlarda yo'q (navbat soni o'zgarmasin).
  seedMockSiteCartLead();
  window.__elchiOperator = { upsellWindow: setMockUpsellWindow, stock: setMockStock };
  const worker = setupWorker(...handlers, unmockedApiHandler);
  await worker.start({
    // Rasm, shrift, Vite modullari — mock emas, o'tib ketadi.
    onUnhandledRequest: 'bypass',
    quiet: true,
  });
  console.info('[mock] API mock rejimida: telefon 900000001…900000008 (8 rol), parol — istalgan; sotuvchi SMS kodi — 123456 (900000010 — eski oferta, JShShIR rad etilgan).');
}
