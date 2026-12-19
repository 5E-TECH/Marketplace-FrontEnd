import { escapeHtml } from '../../../shared/lib/printText';
import { encodeBarcode, encodeCode128 } from './barcode';
import { barcodeSvgMarkup } from './barcodeLayout';

/**
 * Yorliq hujjatlari (hujjat-shtrix-kod): SKU yorliqlari — A4 stiker varag'i 63.5 × 38.1 mm, varaqda 21 ta (3 × 7);
 * yacheyka yorliqlari — A4 qog'oz, har yorliq 180 × 50 mm, uzuq chiziq bo'yicha qirqiladi. Matnlar tarjima qilingan
 * holda keladi; hujjat shu yerda yig'iladi va `printHtmlDocument` bilan chop etiladi.
 */
export interface PrintableDocument {
  title: string;
  body: string;
  css: string;
}

export const SKU_LABELS_PER_SHEET = 21;
export const CELL_LABELS_PER_PAGE = 4;

export interface SkuLabelInput {
  name: string;
  wholesaler: string | null;
  /** Shtrix-kod qiymati: zavod kodi (EAN-13) yoki SKU kodi (Code 128). */
  code: string;
  /** «Partiya P-0110 · 14.01.2027»; partiyasiz — `null`. */
  batchLine: string | null;
  count: number;
  /** Varaq sarlavhasi: (varaq, jami) → «SKU yorliqlari · P-0110 · Elektr choynak · 20 ta · varaq 1 / 1». */
  sheetTitle: (sheet: number, total: number) => string;
  /** «Chop etildi 14.01.2027, 09:42 · Otabek N.» */
  printedLine: string;
  title: string;
}

const FONT = "Manrope, 'Segoe UI', Arial, sans-serif";

const SKU_CSS = `@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:${FONT};color:#111628;-webkit-print-color-adjust:exact;print-color-adjust:exact}`
  + '.sheet{position:relative;width:210mm;height:297mm;padding:15.1mm 7.2mm 0;page-break-after:always;break-after:page}'
  + '.sheet:last-child{page-break-after:auto;break-after:auto}'
  + '.head{position:absolute;top:6mm;left:7.2mm;right:7.2mm;display:flex;justify-content:space-between;font-size:7pt;color:#4b5575}'
  + '.grid{display:grid;grid-template-columns:repeat(3,63.5mm);grid-auto-rows:38.1mm;column-gap:2.5mm}'
  + '.label{padding:3mm 3.5mm;border:0.2mm dashed #c9d1e0;border-radius:2mm;display:flex;flex-direction:column;overflow:hidden}'
  + '.name{font-size:9pt;font-weight:700;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
  + '.who{font-size:7pt;color:#4b5575;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
  + '.barcode{display:block;width:100%;height:17mm;margin:1mm 0}'
  + '.batch{font-size:7pt;font-weight:600;margin-top:auto}';

/** SKU yorliqlari varag'i (varaq to'lmasa, qolgan stikerlar bo'sh qoladi). */
export function skuLabelDocument(input: SkuLabelInput): PrintableDocument {
  const barcode = encodeBarcode(input.code);
  // Yorliq kengligi bo'ylab (hujjat-shtrix-kod): 63.5 mm stikerda EAN-13 moduli ≈ 0.5 mm, chiziq ≈ 11 mm — dialogdagi
  // ko'rinish bilan bir xil nisbat.
  const svg = barcodeSvgMarkup(barcode, { barHeight: 22 });
  const label = '<div class="label">'
    + `<div class="name">${escapeHtml(input.name)}</div>`
    + (input.wholesaler ? `<div class="who">${escapeHtml(input.wholesaler)}</div>` : '')
    + svg
    + (input.batchLine ? `<div class="batch">${escapeHtml(input.batchLine)}</div>` : '')
    + '</div>';
  const count = Math.max(1, input.count);
  const sheets = Math.ceil(count / SKU_LABELS_PER_SHEET);
  const body = Array.from({ length: sheets }, (_, sheet) => {
    const onSheet = Math.min(SKU_LABELS_PER_SHEET, count - sheet * SKU_LABELS_PER_SHEET);
    return `<section class="sheet"><div class="head"><span>${escapeHtml(input.sheetTitle(sheet + 1, sheets))}</span>`
      + `<span>${escapeHtml(input.printedLine)}</span></div><div class="grid">${label.repeat(onSheet)}</div></section>`;
  }).join('');
  return { title: input.title, body, css: SKU_CSS };
}

export interface CellLabelInput {
  cells: readonly { code: string; description: string | null }[];
  title: string;
  kicker: string;
  docKicker: string;
  countLine: string;
  date: string;
  heading: string;
  subtitle: string;
  tag: string;
  cutNote: string;
  footer: (page: number, total: number) => string;
  printedLine: string;
}

const CELL_CSS = `@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:${FONT};color:#111628;-webkit-print-color-adjust:exact;print-color-adjust:exact}`
  + '.page{width:210mm;min-height:297mm;padding:14mm 15mm 12mm;display:flex;flex-direction:column;page-break-after:always;break-after:page}'
  + '.page:last-child{page-break-after:auto;break-after:auto}'
  + '.top{display:flex;justify-content:flex-end;padding-bottom:4mm;border-bottom:0.6mm solid #111628;text-align:right}'
  + '.kick{font-size:7pt;font-weight:700;letter-spacing:.08em;color:#4b5575}.count{font-size:14pt;font-weight:800}.date{font-size:8pt}'
  + '.title{display:flex;align-items:flex-end;justify-content:space-between;margin-top:5mm}'
  + 'h1{margin:0;font-size:16pt}.sub{font-size:8pt;color:#4b5575}.tag{border:0.3mm solid #111628;border-radius:4mm;padding:1mm 3mm;font-size:7pt;font-weight:700}'
  + '.cut{margin:3mm 0 2mm;font-size:7pt;color:#4b5575}'
  + '.labels{border:0.3mm dashed #7c859f}'
  + '.cell{height:50mm;width:100%;display:flex;align-items:center;justify-content:space-between;gap:6mm;padding:0 7mm;border-top:0.3mm dashed #7c859f}'
  + '.cell:first-child{border-top:0}'
  + '.cell .kick{color:#111628}.code{font-size:34pt;font-weight:800;line-height:1.05;letter-spacing:.02em;white-space:nowrap}.desc{font-size:10pt;margin-top:1mm}'
  + '.barcode{width:82mm;height:36mm;flex:none}'
  + '.foot{margin-top:auto;padding-top:3mm;border-top:0.2mm solid #c9d1e0;display:flex;justify-content:space-between;font-size:7pt;color:#4b5575}';

/** Yacheyka yorliqlari: har yorliqda manzil, zona/javon/qavat va Code 128 (ichida manzil). */
export function cellLabelDocument(input: CellLabelInput): PrintableDocument {
  const pages: (typeof input.cells)[] = [];
  for (let index = 0; index < input.cells.length; index += CELL_LABELS_PER_PAGE) pages.push(input.cells.slice(index, index + CELL_LABELS_PER_PAGE));
  const body = pages.map((cells, page) => {
    const labels = cells.map((cell) => '<div class="cell"><div>'
      + `<div class="kick">${escapeHtml(input.kicker)}</div><div class="code">${escapeHtml(cell.code)}</div>`
      + (cell.description ? `<div class="desc">${escapeHtml(cell.description)}</div>` : '')
      + `</div>${barcodeSvgMarkup(encodeCode128(cell.code), { barHeight: 40 })}</div>`).join('');
    return '<section class="page">'
      + `<div class="top"><div><div class="kick">${escapeHtml(input.docKicker)}</div><div class="count">${escapeHtml(input.countLine)}</div>`
      + `<div class="date">${escapeHtml(input.date)}</div></div></div>`
      + `<div class="title"><div><h1>${escapeHtml(input.heading)}</h1><div class="sub">${escapeHtml(input.subtitle)}</div></div>`
      + `<span class="tag">${escapeHtml(input.tag)}</span></div>`
      + `<div class="cut">✂ ${escapeHtml(input.cutNote)}</div><div class="labels">${labels}</div>`
      + `<div class="foot"><span>${escapeHtml(input.footer(page + 1, pages.length))}</span><span>${escapeHtml(input.printedLine)}</span></div>`
      + '</section>';
  }).join('');
  return { title: input.title, body, css: CELL_CSS };
}
