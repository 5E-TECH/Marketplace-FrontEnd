import { describe, expect, it } from 'vitest';
import {
  code128Values,
  decodeBarcode,
  decodeCode128,
  decodeEan13,
  ean13CheckDigit,
  encodeBarcode,
  encodeCode128,
  encodeEan13,
  isEan13,
  widthsFromScanline,
} from './barcode';
import { barcodeLayout } from './barcodeLayout';

/**
 * FE-39 TC7: yorliqdagi shtrix-kod skaner bilan o'qiladi. Kutubxona yo'q — kodlash va qayta o'qish shu yerda; testlar
 * standart vektorlar (ISO/IEC 15417 jadvali xossalari, EAN-13 nazorat raqami) va «chizish → skaner nuri → o'qish»
 * aylanishini tekshiradi.
 */

/** Chizma (modul) → piksel qatori: har modul `scale` piksel, atrofida bo'sh joy — skaner nuri o'tadigan qator. */
function scanline(widths: readonly number[], scale: number, quiet = 10): boolean[] {
  const line: boolean[] = Array.from({ length: quiet * scale }, () => false);
  widths.forEach((width, index) => line.push(...Array.from({ length: width * scale }, () => index % 2 === 0)));
  line.push(...Array.from({ length: quiet * scale }, () => false));
  return line;
}

describe('Code 128', () => {
  it('jadval to‘g‘ri: har belgi 11 modul, chiziqlar yig‘indisi juft (ISO/IEC 15417 paritet), stop 13 modul', () => {
    const all = encodeCode128('A').widths;
    // start B + «A» + nazorat — 3 belgi × 6 kenglik, stop — 7.
    expect(all).toHaveLength(3 * 6 + 7);
    for (let index = 0; index < 3 * 6; index += 6) {
      const symbol = all.slice(index, index + 6);
      expect(symbol.reduce((sum, width) => sum + width, 0)).toBe(11);
      expect((symbol[0] + symbol[2] + symbol[4]) % 2).toBe(0);
    }
    expect(all.slice(-7).reduce((sum, width) => sum + width, 0)).toBe(13);
  });

  it('nazorat belgisi standart formula bo‘yicha (104 + Σ i·qiymat) mod 103: «Wikipedia» → 88, «PJJ123C» → 55', () => {
    expect(code128Values('Wikipedia').at(-2)).toBe(88);
    expect(code128Values('PJJ123C').at(-2)).toBe(55);
  });

  it('juft uzunlikdagi raqamlar C to‘plamida (yorliq qisqaroq), qolgani B', () => {
    expect(code128Values('123456')[0]).toBe(105);
    expect(code128Values('12345')[0]).toBe(104);
    expect(code128Values('B-02-1')[0]).toBe(104);
    expect(encodeCode128('123456').modules).toBeLessThan(encodeCode128('12345').modules + 11);
  });

  it('yacheyka manzili, SKU kodi va raqamlar qayta o‘qiladi (kodlash → kengliklar → o‘qish)', () => {
    for (const text of ['B-02-1', 'C-03-2', 'Z-99-20', 'PRODUCT-1-DEFAULT', 'SKU-501', '4780000000021', '123456', 'a b~{}|']) {
      expect(decodeCode128(encodeCode128(text).widths)).toBe(text);
      expect(decodeBarcode(encodeCode128(text).widths)).toBe(text);
    }
  });

  it('buzilgan kod o‘qilmaydi (nazorat belgisi mos emas)', () => {
    const widths = [...encodeCode128('B-02-1').widths];
    // «B» belgisi o'rniga «C» (bir xil uzunlik, boshqa naqsh) — nazorat buziladi.
    widths.splice(6, 6, ...encodeCode128('C').widths.slice(6, 12));
    expect(decodeCode128(widths)).toBeNull();
    expect(decodeCode128([1, 2, 3])).toBeNull();
  });

  it('faqat ASCII 32–126 kodlanadi', () => {
    expect(() => encodeCode128('Яч-1')).toThrow();
    expect(() => encodeCode128('')).toThrow();
  });
});

describe('EAN-13', () => {
  it('nazorat raqami: standart vektorlar', () => {
    expect(ean13CheckDigit('400638133393')).toBe(1);
    expect(ean13CheckDigit('590123412345')).toBe(7);
    expect(ean13CheckDigit('478001234567')).toBe(7);
    expect(isEan13('4006381333931')).toBe(true);
    expect(isEan13('4006381333932')).toBe(false);
    expect(isEan13('400638133393')).toBe(false);
  });

  it('tuzilishi: 95 modul, 59 kenglik, chegara 1-1-1 / 1-1-1-1-1 / 1-1-1', () => {
    const { widths, modules, format } = encodeEan13('5901234123457');
    expect(format).toBe('EAN13');
    expect(modules).toBe(95);
    expect(widths).toHaveLength(59);
    expect(widths.slice(0, 3)).toEqual([1, 1, 1]);
    expect(widths.slice(27, 32)).toEqual([1, 1, 1, 1, 1]);
    expect(widths.slice(56)).toEqual([1, 1, 1]);
  });

  it('zavod kodi qayta o‘qiladi; nazorat raqami noto‘g‘ri kod EAN emas — Code 128 bo‘lib kodlanadi', () => {
    for (const code of ['4780012345677', '4780000000021', '4006381333931', '5901234123457', '0000000000000']) {
      expect(encodeBarcode(code).format).toBe('EAN13');
      expect(decodeEan13(encodeBarcode(code).widths)).toBe(code);
    }
    expect(encodeBarcode('4780012345670').format).toBe('CODE128');
    expect(decodeBarcode(encodeBarcode('4780012345670').widths)).toBe('4780012345670');
  });
});

describe('skaner nuri (rasm qatori) → kod', () => {
  it('chizilgan yorliq piksel qatoridan o‘qiladi: 2–5 piksel/modul, EAN-13 va Code 128', () => {
    for (const scale of [2, 3, 5]) {
      for (const value of ['4780012345677', 'B-02-1', 'C-03-2', 'PRODUCT-1-DEFAULT']) {
        const barcode = encodeBarcode(value);
        expect(decodeBarcode(widthsFromScanline(scanline(barcode.widths, scale)))).toBe(value);
      }
    }
  });

  it('kasr masshtab (2.5 px/modul, ±1 piksel yaxlitlash shovqini) ham o‘qiladi', () => {
    const barcode = encodeCode128('B-02-3');
    const line: boolean[] = [];
    let position = 0;
    barcode.widths.forEach((width, index) => {
      const start = Math.round(position * 2.5);
      position += width;
      const end = Math.round(position * 2.5);
      line.push(...Array.from({ length: end - start }, () => index % 2 === 0));
    });
    expect(decodeBarcode(widthsFromScanline([false, false, ...line, false]))).toBe('B-02-3');
  });

  it('chizma (BarcodeSvg / yorliq) kengliklari kod bilan bir xil: chiziqlar ketma-ket, oraliqlar to‘g‘ri', () => {
    const barcode = encodeBarcode('4780012345677');
    const layout = barcodeLayout(barcode, { barHeight: 20 });
    // Chiziqlar orasidagi masofa — oq kengliklar: chizmadan kengliklarni qayta yig'ib, o'qiymiz.
    const widths: number[] = [];
    layout.bars.forEach((bar, index) => {
      if (index > 0) {
        const previous = layout.bars[index - 1];
        widths.push(bar.x - (previous.x + previous.width));
      }
      widths.push(bar.width);
    });
    expect(decodeBarcode(widths)).toBe('4780012345677');
    expect(layout.texts.map((text) => text.text).join('')).toBe('4780012345677');
  });
});
