/**
 * Mock «hozir»i: e2e sahifa soati (`page.clock.setFixedTime`) bilan Node soati farqi. Handlerlar test jarayonida
 * (Node) ishlaydi — namuna vaqtlari (bugun 14:36, kecha 13.01 …) sahifa soatiga tenglashishi uchun. Odatda farq 0.
 */
let offset = 0;

export const mockNow = () => Date.now() + offset;

/** e2e: mock vaqtini sahifa soatiga tenglash (`resetMockDb` 0 ga qaytaradi). */
export function setMockNow(now: number): void {
  offset = now - Date.now();
}

export function resetMockClock(): void {
  offset = 0;
}
