import type { InboundShipment } from '../model/inboundTypes';

/**
 * Skaner qoidalari (FE-16 TC3). Klaviatura emulyatsiyali skaner kodni yozib Enter bosadi; ba'zan bitta
 * tovarni ketma-ket ikki marta o'qiydi. Oldingi o'qishdan shu oraliqda kelgan bir xil kod — takror,
 * hisobga kirmaydi. Oraliq TZ'da yo'q (ombor-qabul.holatlar: «[soniya — TZ'da yo'q]») — taklif: 1 s.
 */
export const DUPLICATE_WINDOW_MS = 1_000;

export interface ScanRead {
  code: string;
  /** `Date.now()` — o'qilgan vaqt. */
  at: number;
}

/** Bo'sh joy va qator oxiri olib tashlanadi; kod o'zgarmaydi (harf ham bo'lishi mumkin). */
export const normalizeBarcode = (raw: string) => raw.replace(/\s+/g, '');

/** Takrormi: oldingi o'qish (takror bo'lsa ham) bilan bir xil kod va oraliq ichida — zanjir bitta hisoblanadi. */
export const isDuplicateRead = (previous: ScanRead | null, next: ScanRead) =>
  previous !== null && previous.code === next.code && next.at - previous.at < DUPLICATE_WINDOW_MS;

export interface ShipmentTally {
  /** Sanaldi: qabul + brak. */
  counted: number;
  /** Farq = qabul − e'lon (aktdagi «Farq»). */
  diff: number;
  /** E'londan kam sanalgan: hali topilmagan. */
  shortage: number;
  /** E'londan ortiq sanalgan. */
  surplus: number;
}

type Counts = Pick<InboundShipment, 'declared' | 'accepted' | 'defect'>;

/**
 * Postavka sanog'i. Kam va ortiq — har qator bo'yicha (backend akt PDF i kabi): A 10→12, B 10→8 — «2 kam, 2 ortiq»,
 * jamidan hisoblansa ikkalasi bir-birini yopib yuborardi. `lines` berilmasa — bitta qator (jami).
 */
export function shipmentTally(total: Counts, lines: readonly Counts[] = [total]): ShipmentTally {
  const counted = total.accepted + total.defect;
  const shortage = lines.reduce((sum, line) => sum + Math.max(0, line.declared - (line.accepted + line.defect)), 0);
  const surplus = lines.reduce((sum, line) => sum + Math.max(0, line.accepted + line.defect - line.declared), 0);
  return { counted, diff: total.accepted - total.declared, shortage, surplus };
}

/** BE-17 yacheyka manzili: harf, raqam va «-», 32 belgigacha («B-02-1»). */
export const isValidCell = (value: string) => /^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/.test(value.trim());

type CodedLine = { barcode: string | null; sku: string };

/**
 * Skan kodi postavka qatoriga mos: tovar shtrix-kodi yoki ichki SKU yorlig'i. Backendda shtrix-kodni ro'yxatdan
 * o'tkazadigan API hali yo'q (BE-07: yangi variant `barcode: null`) — omborchi SKU yorlig'ini skanerlaydi.
 */
export const matchesScanCode = (line: CodedLine, code: string) =>
  (line.barcode !== null && line.barcode === code) || line.sku.toUpperCase() === code.toUpperCase();

/** Ekrandagi kod: shtrix-kod, bo'lmasa SKU — omborchi aynan shuni skanerlaydi. */
export const scanCodeOf = (line: CodedLine) => line.barcode ?? line.sku;

