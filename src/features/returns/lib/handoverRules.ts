import type { WholesalerLine } from '../model/returnTypes';

/**
 * Optovikka topshirish (FE-18, ombor-optovikka): vakilga berishdan oldin har tovar skanerlanadi va aktdagi son
 * bilan solishtiriladi. Aktda yo'q tovar — bloklanadi, aktdagidan ortig'i — yozilmaydi.
 */

const normalize = (raw: string) => raw.trim().replace(/\s+/g, '').toUpperCase();

/**
 * Skan kaliti — backend kabi (BE-57): shtrix-kod, bo'lmasa SKU, bo'shliqsiz va katta harf; ikkalasi ham bo'lmasa — qator
 * ID si (backend qatorda kod doim beradi).
 */
export const lineCode = (line: Pick<WholesalerLine, 'barcode' | 'id'> & Partial<Pick<WholesalerLine, 'sku'>>) => normalize(line.barcode || line.sku || line.id);

export function expectedByCode(lines: readonly WholesalerLine[]): Map<string, number> {
  const result = new Map<string, number>();
  lines.forEach((line) => result.set(lineCode(line), (result.get(lineCode(line)) ?? 0) + line.quantity));
  return result;
}

export type HandoverScan =
  | { kind: 'ACCEPTED'; code: string; productName: string; scanned: number; expected: number }
  | { kind: 'EXTRA'; code: string; productName: string; scanned: number; expected: number }
  | { kind: 'NOT_IN_ACT'; code: string };

/** Skanni aktga solishtiradi; `counts` — shu paytgacha skanerlangan (kod → dona). */
export function matchHandoverScan(raw: string, lines: readonly WholesalerLine[], counts: Readonly<Record<string, number>>): HandoverScan {
  const code = normalize(raw);
  const line = lines.find((item) => lineCode(item) === code);
  if (!line) return { kind: 'NOT_IN_ACT', code };
  const expected = expectedByCode(lines).get(code) ?? 0;
  const scanned = (counts[code] ?? 0) + 1;
  return { kind: scanned > expected ? 'EXTRA' : 'ACCEPTED', code, productName: line.productName, scanned, expected };
}

/** Har qatorga tushgan skan: bir xil kodli qatorlar tartib bilan to'ldiriladi. */
export function lineProgress(lines: readonly WholesalerLine[], counts: Readonly<Record<string, number>>): number[] {
  const left: Record<string, number> = { ...counts };
  return lines.map((line) => {
    const code = lineCode(line);
    const taken = Math.min(line.quantity, left[code] ?? 0);
    left[code] = (left[code] ?? 0) - taken;
    return taken;
  });
}

export function handoverTotals(lines: readonly WholesalerLine[], counts: Readonly<Record<string, number>>) {
  const expected = lines.reduce((sum, line) => sum + line.quantity, 0);
  const scanned = lineProgress(lines, counts).reduce((sum, value) => sum + value, 0);
  return { expected, scanned, complete: expected > 0 && scanned === expected };
}

/** Akt jami: dona va mahsulot soni. */
export function actTotals(lines: readonly WholesalerLine[]) {
  return { quantity: lines.reduce((sum, line) => sum + line.quantity, 0), products: new Set(lines.map((line) => line.productName)).size };
}

/** Server uchun skanlar ro'yxati (`POST …/handover`). */
export const scansPayload = (counts: Readonly<Record<string, number>>) =>
  Object.entries(counts).filter(([, quantity]) => quantity > 0).map(([barcode, quantity]) => ({ barcode, quantity }));
