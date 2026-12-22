import { describe, expect, it } from 'vitest';
import { readLookup, readSkuDetail } from '../api/skuCellsApi';
import type { CellSku, SkuBatch, SkuDetail, SkuRow, WarehouseCell } from '../model/skuCellsTypes';
import { cellRange, compareCells, groupByRack, normalizeCell, parseCell } from './cellAddress';
import { cellLabelDocument, skuLabelDocument } from './labelDocument';
import {
  batchesFromLots,
  cellsFromStock,
  cellsNeedingItems,
  findSkuByCode,
  freeLabelledCells,
  isBatchBlocked,
  mergeScan,
  movementsCsv,
  receivingCellOptions,
  resolveScan,
  signedQuantity,
  skuChip,
  stockedCells,
  withCellItems,
  withStockSkus,
} from './skuView';

function row(extra: Partial<SkuRow> = {}): SkuRow {
  return {
    variantId: '50101', productId: '501', name: 'Simsiz quloqchinlar', wholesalerId: '7', wholesalerName: 'Namuna Savdo MChJ',
    sku: 'SKU-501', barcode: '4780012345677', cell: 'B-02-1', onHand: 128, reserved: 8, available: 120, blocked: 0, defect: 0,
    reservedToday: 0, reservedTomorrow: 0, categoryName: null, weightKg: null, expiryTracked: null, ...extra,
  };
}

const cell = (code: string, extra: Partial<WarehouseCell> = {}): WarehouseCell => ({
  id: '7', code, zone: code.split('-')[0], isActive: true, quantity: 0, skuCount: 0, createdAt: null, labelPrintedAt: null, skus: [], ...extra,
});
const cellSku = (extra: Partial<CellSku> = {}): CellSku => ({
  variantId: '50101', productName: 'Simsiz quloqchinlar', barcode: '4780012345677', sku: 'SKU-501', onHand: 128, batches: [], ...extra,
});
const server = (items: WarehouseCell[], labels = false) => ({ source: 'server' as const, items, labels });

function detail(extra: Partial<SkuDetail> = {}): SkuDetail {
  return {
    variantId: '50101', productId: '501', name: 'Simsiz quloqchinlar', sku: 'SKU-501', barcode: '4780012345677', scanCode: '4780012345677',
    onHand: 128, reserved: 8, blocked: 0, available: 120, cell: 'B-02-1',
    cells: [{ code: 'B-02-1', zone: 'B', quantity: 100, primary: true }, { code: 'B-02-3', zone: 'B', quantity: 28, primary: false }], lots: [], ...extra,
  };
}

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
  const directory = server([cell('B-02-1', { quantity: 128, skuCount: 1, skus: [cellSku()] }), cell('B-02-3', { id: '9' })]);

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
    expect(fromStock.map((item) => [item.code, item.skus.length, item.quantity])).toEqual([['B-02-1', 2, 177], ['C-03-1', 1, 1]]);
    expect(fromStock.every((item) => item.labelPrintedAt === null && item.id === null)).toBe(true);
    expect(cellsFromStock([row({ cell: 'C-09-1', onHand: 0, reserved: 0, available: 0 })])).toEqual([
      { id: null, code: 'C-09-1', zone: 'C', isActive: true, quantity: 0, skuCount: 0, createdAt: null, labelPrintedAt: null, skus: [] },
    ]);
    const stock = { source: 'stock' as const, items: fromStock, labels: false };
    expect(resolveScan('B-02-3', rows, stock).kind).toBe('unknown');
    expect(freeLabelledCells(stock)).toEqual([]);
    expect(receivingCellOptions(stock)).toEqual([]);
  });

  it('ko‘chirish va qabul ro‘yxati: faol va bo‘sh yacheyka, hozirgisi emas; yorliq belgisi bo‘lsa — faqat chop etilgani', () => {
    const items = [cell('A-01-1'), cell('C-03-2', { isActive: false }), cell('B-02-1', { quantity: 1, skuCount: 1 }), cell('C-09-1')];
    expect(freeLabelledCells(server(items)).map((item) => item.code)).toEqual(['A-01-1', 'C-09-1']);
    expect(freeLabelledCells(server(items), 'A-01-1').map((item) => item.code)).toEqual(['C-09-1']);
    expect(receivingCellOptions(server(items))).toEqual(['A-01-1', 'C-09-1']);
    // Yorliq belgisi (taklif) server javobida bo'lsa — chop etilmagani tanlanmaydi.
    const labelled = [cell('A-01-1', { labelPrintedAt: '2026-12-11T05:00:00.000Z' }), cell('C-09-1')];
    expect(freeLabelledCells(server(labelled, true)).map((item) => item.code)).toEqual(['A-01-1']);
    expect(receivingCellOptions(server(labelled, true))).toEqual(['A-01-1']);
  });

  it('server skani (BE-59): SKU — qoldiq qatori yoki kartochkadan; yacheyka — server tovarlari; noma’lum va bir nechta tovar', () => {
    const local = resolveScan('4780012345677', rows, directory);
    expect(mergeScan(local, undefined, rows, directory)).toBe(local);
    expect(mergeScan(resolveScan('X-1', rows, directory), undefined, rows, directory)).toBeNull();
    expect(mergeScan(local, null, rows, directory)).toBe(local);
    expect(mergeScan(local, { kind: 'sku', code: '4780012345677', sku: detail() }, rows, directory)).toMatchObject({ kind: 'sku', row: { variantId: '50101', cell: 'B-02-1' } });
    expect(mergeScan(null, { kind: 'sku', code: 'SKU-900', sku: detail({ variantId: '900', sku: 'SKU-900', barcode: null, cell: null, cells: [] }) }, rows, directory))
      .toMatchObject({ kind: 'sku', row: { variantId: '900', sku: 'SKU-900', barcode: null, cell: null, onHand: 128 } });
    const scanned = mergeScan(null, { kind: 'cell', code: 'b-02-1', cell: cell('B-02-1', { quantity: 128, skuCount: 1, skus: [cellSku({ barcode: null })] }) }, rows, directory);
    expect(scanned).toMatchObject({ kind: 'cell', code: 'B-02-1', cell: { skus: [{ variantId: '50101', barcode: '4780012345677', onHand: 128 }] } });
    expect(mergeScan(local, { kind: 'unknown', code: '4780012345677' }, rows, directory)).toEqual({ kind: 'unknown', code: '4780012345677' });
    expect(mergeScan(null, { kind: 'ambiguous', code: '478', message: 'bir nechta tovarda' }, rows, directory)).toMatchObject({ kind: 'ambiguous' });
  });

  it('ma’lumotnoma tovarlari: sonlar mos bo‘lsa — qoldiqdagi asosiy yacheykadan; ko‘chirilgan bo‘lsa — yacheyka skanidan', () => {
    const cells = withStockSkus([cell('B-02-1', { quantity: 128, skuCount: 1 }), cell('C-03-1')], rows);
    expect(cells.map((item) => item.skus.map((sku) => sku.variantId))).toEqual([['50101'], []]);
    // 28 dona B-02-3 ga ko'chirilgan: qoldiq qatori hali B-02-1 (asosiy) — ikkala yacheykada ham nom skandan.
    const moved = withStockSkus([cell('B-02-1', { quantity: 100, skuCount: 1 }), cell('B-02-3', { id: '9', quantity: 28, skuCount: 1 }), cell('C-03-2')], rows);
    expect(moved.map((item) => item.skus.length)).toEqual([0, 0, 0]);
    expect(cellsNeedingItems(moved)).toEqual(['B-02-1', 'B-02-3']);
    expect(cellsNeedingItems(moved, 1)).toEqual(['B-02-1']);
    const filled = withCellItems(moved, new Map([['B-02-3', [cellSku({ barcode: null, onHand: 28 })]]]), rows);
    expect(filled[1].skus).toEqual([cellSku({ onHand: 28 })]);
    expect(filled[0].skus).toEqual([]);
  });
});

describe('ko‘chirish va partiyalar (BE-59)', () => {
  it('qaysi yacheykadan: donasi bor yacheykalar, asosiysi birinchi; kartochka bo‘lmasa — qoldiq qatori', () => {
    expect(stockedCells(detail(), row())).toEqual([{ code: 'B-02-1', quantity: 100 }, { code: 'B-02-3', quantity: 28 }]);
    expect(stockedCells(detail({ cell: 'B-02-3', cells: [{ code: 'B-02-1', zone: 'B', quantity: 0, primary: true }, { code: 'B-02-3', zone: 'B', quantity: 128, primary: false }] }), row()))
      .toEqual([{ code: 'B-02-3', quantity: 128 }]);
    expect(stockedCells(undefined, row())).toEqual([{ code: 'B-02-1', quantity: 128 }]);
    expect(stockedCells(undefined, row({ onHand: 0 }))).toEqual([]);
  });

  it('partiyalar endpointi bo‘lmasa — SKU skanidagi muddatli partiyalar', () => {
    const lots = [
      { id: '12', batch: null, expiryDate: '2027-03-01', sellableUntil: '2026-12-31', quantity: 5, cell: 'B-02-1', blocked: false },
      { id: '9', batch: 'L-1', expiryDate: '2027-01-01', sellableUntil: '2026-11-02', quantity: 3, cell: 'B-02-3', blocked: true },
    ];
    expect(batchesFromLots(lots).map((item) => [item.lotId, item.batch, item.blocked, item.state])).toEqual([['9', 'L-1', true, 'IN_STOCK'], ['12', '', false, 'IN_STOCK']]);
  });

  it('server javobini o‘qish: SKU kartochkasi va yacheyka (tovarlari, partiyalari)', () => {
    const sku = readSkuDetail({
      variantId: '2', productId: '2', productName: 'Aqlli soat', variantName: null, sku: 'PRODUCT-2-DEFAULT', barcode: '4780000000021', scanCode: '4780000000021',
      onHand: 380, reserved: 1, blocked: 0, available: 379, cell: 'C-01-1', cells: [{ code: 'C-01-1', zone: 'C', quantity: 380, primary: true }], lots: [], movements: [],
    });
    expect(sku).toMatchObject({ variantId: '2', name: 'Aqlli soat', cell: 'C-01-1', onHand: 380, available: 379, cells: [{ code: 'C-01-1', primary: true }] });
    const found = readLookup({
      type: 'CELL', code: 'c-01-1',
      cell: { id: '2', code: 'C-01-1', zone: 'C', isActive: true, quantity: 433, skuCount: 2, createdAt: '2026-12-22T05:00:00.000Z', updatedAt: '2026-12-22T05:00:00.000Z' },
      items: [
        { variantId: '2', productName: 'Aqlli soat', sku: 'PRODUCT-2-DEFAULT', quantity: 380, primary: true, lots: [] },
        { variantId: '4', productName: 'Fen', sku: 'PRODUCT-4-DEFAULT', quantity: 53, primary: true, lots: [{ id: '3', batch: 'B-7', expiryDate: '2027-05-01', sellableUntil: '2027-03-02', quantity: 53, cell: 'C-01-1', blocked: false }] },
      ],
    }, 'c-01-1');
    expect(found).toMatchObject({ kind: 'cell', code: 'c-01-1', cell: { id: '2', code: 'C-01-1', quantity: 433, skuCount: 2, labelPrintedAt: null } });
    if (found.kind === 'cell') expect(found.cell.skus.map((item) => [item.variantId, item.onHand, item.batches])).toEqual([['2', 380, []], ['4', 53, ['B-7']]]);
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
