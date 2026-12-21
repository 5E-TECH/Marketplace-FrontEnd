/**
 * Shtrix-kod (hujjat-shtrix-kod): tovar yorlig'ida — zavod kodi EAN-13 (13 raqam, nazorat raqami to'g'ri bo'lsa),
 * aks holda Code 128; yacheyka yorlig'ida — Code 128, ichida manzil («B-02-1»). Kutubxonasiz: ikkala format ham
 * ochiq standart (ISO/IEC 15417, 15420). `decode*` — skaner kabi chiziq kengliklaridan qayta o'qish (testlar va
 * yorliqni tekshirish uchun).
 */

/** Code 128 belgilari: har biri 6 ta kenglik (chiziq, oraliq, …) — jami 11 modul; 106 — STOP (7 ta, 13 modul). */
const CODE128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
] as const;

const START_B = 104;
const START_C = 105;
const CODE_B = 100;
const CODE_C = 99;
const STOP = 106;

export type BarcodeFormat = 'EAN13' | 'CODE128';

export interface Barcode {
  format: BarcodeFormat;
  /** Kodlangan qiymat (skaner shuni o'qiydi). */
  value: string;
  /** Kengliklar modulda: birinchisi — qora chiziq, keyin navbat bilan oq va qora. Atrofidagi bo'sh joy kirmaydi. */
  widths: number[];
  /** Jami modul soni. */
  modules: number;
}

/** Code 128 B: ASCII 32–126 (manzil, SKU kodi). */
export const isCode128Text = (value: string) => value.length > 0 && value.length <= 80 && /^[\x20-\x7e]+$/.test(value);

const digits = (value: string) => /^\d+$/.test(value);

/**
 * Code 128 qiymatlari (start, ma'lumot, nazorat, stop): faqat raqamdan iborat juft uzunlikdagi kod — C to'plami
 * (ikki raqam — bitta belgi, yorliq qisqaroq), qolgani — B to'plami. Nazorat: (start + Σ i·qiymat) mod 103.
 */
export function code128Values(text: string): number[] {
  if (!isCode128Text(text)) throw new Error('Code 128: faqat ASCII 32–126');
  const values = digits(text) && text.length % 2 === 0 && text.length >= 4
    ? [START_C, ...Array.from({ length: text.length / 2 }, (_, index) => Number(text.slice(index * 2, index * 2 + 2)))]
    : [START_B, ...[...text].map((char) => char.charCodeAt(0) - 32)];
  const checksum = values.reduce((sum, value, position) => sum + value * Math.max(1, position), 0) % 103;
  return [...values, checksum, STOP];
}

export function encodeCode128(text: string): Barcode {
  const widths = code128Values(text).flatMap((value) => [...CODE128[value]].map(Number));
  return { format: 'CODE128', value: text, widths, modules: widths.reduce((sum, width) => sum + width, 0) };
}

/** EAN-13 nazorat raqami: o'ngdan toq o'rinlar ×3. */
export function ean13CheckDigit(first12: string): number {
  const sum = [...first12].reduce((total, char, position) => total + Number(char) * (position % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10;
}

export const isEan13 = (value: string) => value.length === 13 && digits(value) && ean13CheckDigit(value.slice(0, 12)) === Number(value[12]);

/** L (toq) kodlari; G — L ning teskarisi (oq/qora almashgan va teskari tartib), R — L ning inversi. */
const EAN_L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'];
const EAN_G = EAN_L.map((code) => [...code].reverse().join(''));
/** Birinchi raqam → chap 6 raqamning L/G tartibi. */
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export function encodeEan13(value: string): Barcode {
  if (!isEan13(value)) throw new Error('EAN-13: 13 raqam va to‘g‘ri nazorat raqami kerak');
  const parity = EAN_PARITY[Number(value[0])];
  // Chap qism raqamlari oq bilan boshlanadi: [oq, qora, oq, qora]; o'ng qism — [qora, oq, qora, oq].
  const left = [...value.slice(1, 7)].map((char, position) => (parity[position] === 'L' ? EAN_L : EAN_G)[Number(char)]);
  const right = [...value.slice(7)].map((char) => EAN_L[Number(char)]);
  // Kengliklar navbati qora bilan boshlanadi: chegara 1,1,1 (qora, oq, qora).
  const widths = [1, 1, 1, ...left.flatMap((code) => [...code].map(Number)), 1, 1, 1, 1, 1, ...right.flatMap((code) => [...code].map(Number)), 1, 1, 1];
  return { format: 'EAN13', value, widths, modules: widths.reduce((sum, width) => sum + width, 0) };
}

/** Tovar kodi: to'g'ri EAN-13 — EAN-13, aks holda Code 128 (SKU kodi, ichki kod). */
export function encodeBarcode(value: string): Barcode {
  return isEan13(value) ? encodeEan13(value) : encodeCode128(value);
}

/**
 * Qayta o'qish (skaner kabi): kengliklar ketma-ketligi → qiymat. Format avtomatik: 95 modul va 59 kenglik — EAN-13,
 * aks holda Code 128 (nazorat raqami tekshiriladi). O'qib bo'lmasa — `null`.
 */
export function decodeBarcode(widths: readonly number[]): string | null {
  if (widths.length === 59 && widths.reduce((sum, width) => sum + width, 0) === 95) return decodeEan13(widths);
  return decodeCode128(widths);
}

export function decodeCode128(widths: readonly number[]): string | null {
  if (widths.length < 6 * 3 + 7 || (widths.length - 7) % 6 !== 0) return null;
  const symbols: number[] = [];
  for (let index = 0; index < widths.length - 7; index += 6) {
    const value = CODE128.indexOf(widths.slice(index, index + 6).join('') as (typeof CODE128)[number]);
    if (value < 0 || value === STOP) return null;
    symbols.push(value);
  }
  if (widths.slice(-7).join('') !== CODE128[STOP]) return null;
  const checksum = symbols.pop();
  const expected = symbols.reduce((sum, value, position) => sum + value * Math.max(1, position), 0) % 103;
  if (checksum !== expected) return null;
  let set: 'B' | 'C';
  if (symbols[0] === START_B) set = 'B';
  else if (symbols[0] === START_C) set = 'C';
  else return null;
  let text = '';
  for (const value of symbols.slice(1)) {
    if (value === CODE_B) { set = 'B'; continue; }
    if (value === CODE_C) { set = 'C'; continue; }
    if (set === 'C') {
      if (value > 99) return null;
      text += String(value).padStart(2, '0');
    } else {
      if (value > 94) return null;
      text += String.fromCharCode(value + 32);
    }
  }
  return text;
}

export function decodeEan13(widths: readonly number[]): string | null {
  const join = (from: number) => widths.slice(from, from + 4).join('');
  if (widths.slice(0, 3).join('') !== '111' || widths.slice(27, 32).join('') !== '11111' || widths.slice(56).join('') !== '111') return null;
  let parity = '';
  let text = '';
  for (let digit = 0; digit < 6; digit += 1) {
    const code = join(3 + digit * 4);
    const l = EAN_L.indexOf(code);
    const g = EAN_G.indexOf(code);
    if (l < 0 && g < 0) return null;
    parity += l >= 0 ? 'L' : 'G';
    text += String(l >= 0 ? l : g);
  }
  for (let digit = 0; digit < 6; digit += 1) {
    const r = EAN_L.indexOf(join(32 + digit * 4));
    if (r < 0) return null;
    text += String(r);
  }
  const first = EAN_PARITY.indexOf(parity);
  if (first < 0) return null;
  const value = `${first}${text}`;
  return isEan13(value) ? value : null;
}

/**
 * Rasm qatoridan kengliklar (skaner nuri kabi): `dark[i]` — piksel qora. Birinchi va oxirgi qora oralig'i olinadi,
 * kengliklar eng tor chiziqqa (1 modul) bo'linib yaxlitlanadi.
 */
export function widthsFromScanline(dark: readonly boolean[]): number[] {
  const first = dark.indexOf(true);
  const last = dark.lastIndexOf(true);
  if (first < 0) return [];
  const runs: number[] = [];
  let current = dark[first];
  let length = 0;
  for (let index = first; index <= last; index += 1) {
    if (dark[index] === current) length += 1;
    else {
      runs.push(length);
      current = dark[index];
      length = 1;
    }
  }
  runs.push(length);
  const total = runs.reduce((sum, run) => sum + run, 0);
  // Modul kengligi: EAN-13 — 95, Code 128 — kengliklar sonidan (har belgi 11 modul, stop 13).
  const modules = runs.length === 59 ? 95 : ((runs.length - 7) / 6) * 11 + 13;
  const unit = total / modules;
  return runs.map((run) => Math.max(1, Math.round(run / unit)));
}
