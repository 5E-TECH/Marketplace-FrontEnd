import { escapeHtml } from '../../../shared/lib/printText';
import type { Barcode } from './barcode';

/**
 * Shtrix-kod chizmasi (SVG, birlik — modul): sahifadagi ko'rinish (`BarcodeSvg`) va chop etiladigan yorliq bir xil
 * joylashuvdan chiziladi. EAN-13: chegara chiziqlari uzunroq, raqamlar ostida (birinchisi chapda); Code 128: kod
 * matni ostida o'rtada. Atrofida skaner uchun bo'sh joy (quiet zone) qoldiriladi.
 */
export interface BarcodeLayout {
  width: number;
  height: number;
  bars: { x: number; width: number; height: number }[];
  texts: { x: number; text: string }[];
  /** Matn asosi (baseline) va o'lchami, modulda. */
  textY: number;
  fontSize: number;
}

export interface LayoutOptions {
  /** Chiziq balandligi, modulda. */
  barHeight?: number;
  /** Matn ostida chiqadimi. */
  showText?: boolean;
}

const EAN_GUARDS = new Set([0, 2, 28, 30, 56, 58]);

export function barcodeLayout(barcode: Barcode, { barHeight = 50, showText = true }: LayoutOptions = {}): BarcodeLayout {
  const ean = barcode.format === 'EAN13';
  const quietLeft = ean ? 11 : 10;
  const quietRight = ean ? 7 : 10;
  const fontSize = ean ? 9 : 8;
  const guardExtra = ean && showText ? 5 : 0;
  const bars: BarcodeLayout['bars'] = [];
  let x = quietLeft;
  barcode.widths.forEach((width, index) => {
    if (index % 2 === 0) bars.push({ x, width, height: barHeight + (ean && EAN_GUARDS.has(index) ? guardExtra : 0) });
    x += width;
  });
  const texts: BarcodeLayout['texts'] = [];
  if (showText && ean) {
    texts.push({ x: quietLeft - 5, text: barcode.value[0] ?? '' });
    [...barcode.value.slice(1, 7)].forEach((char, index) => texts.push({ x: quietLeft + 3 + index * 7 + 3.5, text: char }));
    [...barcode.value.slice(7)].forEach((char, index) => texts.push({ x: quietLeft + 50 + index * 7 + 3.5, text: char }));
  } else if (showText) {
    texts.push({ x: quietLeft + barcode.modules / 2, text: barcode.value });
  }
  const textY = barHeight + (showText ? fontSize + (ean ? 0 : 3) : 0);
  return {
    width: quietLeft + barcode.modules + quietRight,
    height: showText ? textY + 2 : barHeight,
    bars,
    texts,
    textY,
    fontSize,
  };
}

/** Chop etiladigan hujjat uchun SVG belgilash (qiymat escape qilinadi). */
export function barcodeSvgMarkup(barcode: Barcode, options: LayoutOptions & { className?: string } = {}): string {
  const layout = barcodeLayout(barcode, options);
  const bars = layout.bars.map((bar) => `<rect x="${bar.x}" y="0" width="${bar.width}" height="${bar.height}"/>`).join('');
  const letter = barcode.format === 'EAN13' ? '0' : '1';
  const texts = layout.texts
    .map((text) => `<text x="${text.x}" y="${layout.textY}" text-anchor="middle" letter-spacing="${letter}">${escapeHtml(text.text)}</text>`)
    .join('');
  return `<svg class="${escapeHtml(options.className ?? 'barcode')}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}"`
    + ` preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" data-barcode="${escapeHtml(barcode.value)}" data-format="${barcode.format}"`
    + ` role="img" aria-label="${escapeHtml(barcode.value)}"><g fill="#111628">${bars}</g>`
    + `<g fill="#111628" font-family="Manrope, Arial, sans-serif" font-size="${layout.fontSize}" font-weight="600">${texts}</g></svg>`;
}
