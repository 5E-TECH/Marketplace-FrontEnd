import { describe, expect, it } from 'vitest';
import type { SkuBatch, SkuRow, WarehouseCell } from '../model/skuCellsTypes';
import { cellRange, compareCells, groupByRack, normalizeCell, parseCell } from './cellAddress';
import { cellLabelDocument, skuLabelDocument } from './labelDocument';
import {
  cellsFromStock,
  findSkuByCode,
  freeLabelledCells,
  isBatchBlocked,
  movementsCsv,
  resolveScan,
  signedQuantity,
  skuChip,
} from './skuView';

function row(extra: Partial<SkuRow> = {}): SkuRow {
  return {
    variantId: '50101', productId: '501', name: 'Simsiz quloqchinlar', wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ',
    sku: 'SKU-501', barcode: '4780012345677', cell: 'B-02-1', onHand: 128, reserved: 8, available: 120, blocked: 0, defect: 0,
    reservedToday: 0, reservedTomorrow: 0, categoryName: null, weightKg: null, expiryTracked: null, ...extra,
  };
}

const cell = (code: string, extra: Partial<WarehouseCell> = {}): WarehouseCell => ({ code, createdAt: null, labelPrintedAt: '2026-12-11T05:00:00.000Z', skus: [], ...extra });

const batch = (extra: Partial<SkuBatch> = {}): SkuBatch => ({
  batch: 'P-0120-2', receivedAt: null, quantity: 60, expiryDate: '2027-02-07', sellableUntil: '2026-12-09', blocked: false, state: 'IN_STOCK', lotId: '9', ...extra,
});

describe('yacheyka manzili', () => {
  it('zona — javon — qavat: «b 02 1» → B-02-1; shakldan tashqari — null', () => {
    expect(normalizeCell(' b-02-1 ')).toBe('B-02-1');
    expect(parseCell('B-02-1')).toEqual({ zone: 'B', rack: 2, level: 1 });
    expect(parseCell('C-03-12')).toEqual({ zone: 'C', rack: 3, level: 12 });
    expect(parseCell('B-2-1')).toBeNull();
    expect(parseCell('B-00-1')).toBeNull();
    expect(parseCell('4780012345677')).toBeNull();
  });

  it('bir nechta qavat: C-04-1 … C-04-3; noto‘g‘ri oraliq — bo‘sh', () => {
    expect(cellRange('C', 4, 1, 3)).toEqual(['C-04-1', 'C-04-2', 'C-04-3']);
    expect(cellRange('C', 3, 4)).toEqual(['C-03-4']);
    expect(cellRange('C', 4, 3, 1)).toEqual([]);
    expect(cellRange('CC', 4, 1)).toEqual([]);
    expect(cellRange('C', 100, 1)).toEqual([]);
  });

  it('xarita: javonlar zona va raqam bo‘yicha, qavatlar yuqoridan pastga (yuqori qavat tepada)', () => {
    const racks = groupByRack([cell('B-02-1'), cell('A-01-3'), cell('B-02-3'), cell('A-01-1'), cell('B-02-2')]);
    expect(racks.map((rack) => `${rack.zone}${rack.rack}`)).toEqual(['A1', 'B2']);
    expect(racks[1].cells.map((item) => item.code)).toEqual(['B-02-3', 'B-02-2', 'B-02-1']);
    expect(['C-03-1', 'A-01-2', 'A-01-10'].sort(compareCells)).toEqual(['A-01-2', 'A-01-10', 'C-03-1']);
  });
});

describe('skan natijasi (TC1, TC2, TC5)', () => {
  const rows = [row(), row({ variantId: '50401', sku: 'SKU-504', barcode: '4780012345707', cell: 'C-03-1', onHand: 1, reserved: 1, available: 0 })];
  const directory = { source: 'server' as const, items: [cell('B-02-1', { skus: [{ variantId: '50101', productName: 'Simsiz quloqchinlar', barcode: '4780012345677', sku: 'SKU-501', onHand: 128 }] }), cell('B-02-3')] };

  it('shtrix-kod yoki SKU kodi → SKU (mahsulot, yacheyka, qoldiq)', () => {
    const result = resolveScan('4780012345677', rows, directory);
    expect(result.kind).toBe('sku');
    if (result.kind === 'sku') expect([result.row.name, result.row.cell, result.row.onHand]).toEqual(['Simsiz quloqchinlar', 'B-02-1', 128]);
    expect(findSkuByCode(rows, 'sku-504')?.variantId).toBe('50401');
  });

  it('yacheyka yorlig‘i → yacheyka (bo‘sh ham); noma’lum kod → ogohlantirish', () => {
    expect(resolveScan('b-02-3', rows, directory)).toMatchObject({ kind: 'cell', code: 'B-02-3' });
    expect(resolveScan('4600000017822', rows, directory)).toEqual({ kind: 'unknown', code: '4600000017822' });
  });

  it('ma’lumotnoma yo‘q (404): yacheykalar qoldiqdan — faqat tovar turganlari, bo‘sh yacheyka o‘ylab topilmaydi', () => {
    const fromStock = cellsFromStock([...rows, row({ variantId: '50201', sku: 'SKU-502', barcode: '4780012345684', cell: 'b-02-1', onHand: 49 })]);
    expect(fromStock.map((item) => [item.code, item.skus.length])).toEqual([['B-02-1', 2], ['C-03-1', 1]]);
    expect(fromStock.every((item) => item.labelPrintedAt === null)).toBe(true);
    expect(cellsFromStock([row({ cell: 'C-09-1', onHand: 0, reserved: 0, available: 0 })])).toEqual([{ code: 'C-09-1', createdAt: null, labelPrintedAt: null, skus: [] }]);
    expect(resolveScan('B-02-3', rows, { source: 'stock', items: fromStock }).kind).toBe('unknown');
    expect(freeLabelledCells({ source: 'stock', items: fromStock })).toEqual([]);
  });

  it('ko‘chirish ro‘yxati: faqat bo‘sh va yorlig‘i chop etilgan, hozirgisi emas', () => {
    const items = [cell('A-01-1'), cell('C-03-2', { labelPrintedAt: null }), cell('B-02-1', { skus: [{ variantId: '1', productName: 'x', barcode: null, sku: null, onHand: 1 }] })];
    expect(freeLabelledCells({ source: 'server', items }).map((item) => item.code)).toEqual(['A-01-1']);
    expect(freeLabelledCells({ source: 'server', items }, 'A-01-1')).toEqual([]);
  });
});

describe('belgilar va partiyalar', () => {
  it('sotuv oxiri bugundan oldin — sotuvdan chiqqan (BE-17: sellable_until < bugun)', () => {
    expect(isBatchBlocked(batch({ sellableUntil: '2026-12-18' }), '2026-12-19')).toBe(true);
    expect(isBatchBlocked(batch({ sellableUntil: '2026-12-19' }), '2026-12-19')).toBe(false);
    expect(isBatchBlocked(batch({ sellableUntil: null, blocked: true }), '2026-12-19')).toBe(true);
  });

  it('karta belgisi: mavjud 0 → muddati yaqin → muddat kuzatilmaydi (faqat server aytsa)', () => {
    expect(skuChip(row({ available: 0 }), [], '2026-12-19')).toBe('zero');
    expect(skuChip(row(), [batch()], '2026-12-19')).toBe('expirySoon');
    expect(skuChip(row({ expiryTracked: false }), [], '2026-12-19')).toBe('noExpiry');
    expect(skuChip(row(), [batch({ expiryDate: null, sellableUntil: null })], '2026-12-19')).toBeNull();
  });

  it('harakat soni va CSV: «+1», «−3»; Excel uchun ; va BOM, qo‘shtirnoq qochiriladi', () => {
    expect([signedQuantity(1), signedQuantity(-3), signedQuantity(0)]).toEqual(['+1', '−3', '0']);
    expect(movementsCsv(['Vaqt', 'Izoh'], [['14:24', 'ertangi "to‘lqin"; 2']])).toBe('\uFEFFVaqt;Izoh\r\n14:24;"ertangi ""to‘lqin""; 2"\r\n');
  });
});

describe('yorliq hujjatlari (hujjat-shtrix-kod)', () => {
  it('SKU: varaqda 21 ta, 22 ta — 2 varaq; matn qochiriladi; shtrix-kod qiymati yorliqda', () => {
    const doc = skuLabelDocument({
      name: 'Choynak <b>', wholesaler: 'Namuna', code: '4780012345691', batchLine: 'Partiya P-0110', count: 22,
      sheetTitle: (sheet, total) => `varaq ${sheet} / ${total}`, printedLine: 'Chop etildi', title: 'SKU yorliqlari',
    });
    expect(doc.body.match(/class="label"/g)).toHaveLength(22);
    expect(doc.body.match(/class="sheet"/g)).toHaveLength(2);
    expect(doc.body).toContain('varaq 2 / 2');
    expect(doc.body).toContain('Choynak &lt;b&gt;');
    expect(doc.body).toContain('data-barcode="4780012345691" data-format="EAN13"');
  });

  it('yacheyka: sahifada 4 ta, Code 128 ichida manzil', () => {
    const codes = ['A-01-1', 'A-01-2', 'B-02-3', 'C-03-2', 'C-03-3'];
    const doc = cellLabelDocument({
      cells: codes.map((code) => ({ code, description: null })), title: 't', kicker: 'YACHEYKA', docKicker: 'YORLIQLAR', countLine: '5 ta',
      date: '19.12.2026', heading: 'Yacheyka yorliqlari', subtitle: 's', tag: 'YACHEYKA', cutNote: 'c', footer: (page, total) => `${page} / ${total} bet`, printedLine: 'p',
    });
    expect(doc.body.match(/class="page"/g)).toHaveLength(2);
    expect(doc.body.match(/class="cell"/g)).toHaveLength(5);
    codes.forEach((code) => expect(doc.body).toContain(`data-barcode="${code}" data-format="CODE128"`));
    expect(doc.body).toContain('2 / 2 bet');
  });
});
