import { HttpResponse } from 'msw';

export { addDays, tashkentDate } from '../shared/lib/tashkentTime';

/**
 * MSW yordamchilari. Javob backend'dagidek o'raladi: `{ statusCode, message, data }`;
 * xato — `{ statusCode, message, errorCode, requestId }` (all-exceptions.filter).
 * Yo'l `*` bilan boshlanadi: dev (bir xil origin), Vitest (jsdom) va Playwright
 * (to'liq URL) uchun bir xil ishlaydi.
 */
export const API = '*/api/v1';

/** `headers` javob yaratilayotganda beriladi: MSW `Set-Cookie` ni faqat shunda brauzer cookie'siga yozadi. */
export function ok<T>(data: T, status = 200, headers?: Record<string, string>) {
  return HttpResponse.json({ statusCode: status, message: 'OK', data }, { status, headers });
}

let requestCounter = 0;

/** `extra` — xatoning qo'shimcha maydonlari (masalan, `attemptsLeft`, `blockedUntil`). */
/** `message` — massiv: NestJS `ValidationPipe` xatolari (`["property sort should not exist"]`). */
export function fail(status: number, errorCode: string, message: string | string[], headers?: Record<string, string>, extra: Record<string, unknown> = {}) {
  requestCounter += 1;
  return HttpResponse.json(
    { statusCode: status, message, errorCode, requestId: `mock-${requestCounter.toString().padStart(4, '0')}`, ...extra },
    { status, headers },
  );
}

/** Sana bo'yicha barqaror «tasodifiy» son: bir kun uchun har safar bir xil statistika. */
export function seeded(key: string, min: number, max: number): number {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return min + (Math.abs(hash) % (max - min + 1));
}

/**
 * Davr tekshiruvi (backend `wholesalerSalesPeriod`): `from`, `to` — haqiqiy YYYY-MM-DD sana, `from ≤ to`, ko'pi bilan
 * `maxDays` kun (ikkalasi ham kiradi); aks holda 400 `details[field]`. Xato bo'lmasa — null.
 */
export function periodError(from: string | null, to: string | null, maxDays: number): Response | null {
  const problem = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, message }] });
  const valid = (value: string | null) => {
    const time = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
    return Number.isFinite(time) && new Date(time).toISOString().startsWith(String(value));
  };
  if (!valid(from)) return problem('from', 'from — YYYY-MM-DD sana bo‘lishi kerak');
  if (!valid(to)) return problem('to', 'to — YYYY-MM-DD sana bo‘lishi kerak');
  if (String(from) > String(to)) return problem('from', 'from to dan keyin bo‘lmasin');
  const days = (Date.parse(`${String(to)}T00:00:00Z`) - Date.parse(`${String(from)}T00:00:00Z`)) / 86_400_000 + 1;
  return days > maxDays ? problem('to', `Davr ${maxDays} kundan oshmasin`) : null;
}

export function pageOf<T>(items: readonly T[], url: URL, defaultLimit = 20) {
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || defaultLimit));
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    total: items.length,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(items.length / limit)),
  };
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}
