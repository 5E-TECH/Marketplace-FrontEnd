import type { GradedReturn } from './returnTypes';

/**
 * Taklif `GET /warehouse/returns/graded` backendda yo'q bo'lsa: saralangan posilka (BE-17 ro'yxatidan chiqib ketadi)
 * shu qurilmada kun bo'yicha saqlanadi — jadvalda «Sotuvga yaroqli» / «Brak» qatori va brak akti PDF qoladi.
 */
const KEY = (day: string) => `elchi.returns.graded.${day}`;

export function loadGraded(day: string): GradedReturn[] {
  try {
    const raw = window.localStorage.getItem(KEY(day));
    const value = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(value) ? value.filter((row): row is GradedReturn => Boolean(row && typeof row === 'object' && typeof (row as GradedReturn).orderId === 'string')) : [];
  } catch {
    return [];
  }
}

export function saveGraded(day: string, row: GradedReturn): void {
  try {
    const rows = loadGraded(day).filter((item) => item.orderId !== row.orderId);
    window.localStorage.setItem(KEY(day), JSON.stringify([...rows, row]));
  } catch {
    // Xususiy rejim — faqat xotirada (keyingi yangilashgacha).
  }
}
