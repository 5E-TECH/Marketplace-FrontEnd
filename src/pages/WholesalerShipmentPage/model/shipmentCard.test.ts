import { describe, expect, it } from 'vitest';
import type { ShipmentCardView } from '../../../features/wholesalerCabinet/api/shipmentCardApi';
import { readShipmentCard } from '../../../features/wholesalerCabinet/api/shipmentCardApi';
import { translations, type TranslationKey } from '../../../shared/i18n/translations';
import {
  acceptDisputeFiles,
  actCounts,
  arrivalText,
  becameDiscrepancy,
  cardSteps,
  differenceShort,
  differenceText,
  draftTotal,
  editDraftOf,
  editValid,
  shipmentPhase,
  summaryLine,
  validateEdit,
  weekdayOf,
} from './shipmentCard';

const t = (key: TranslationKey, params?: Record<string, string | number>) =>
  Object.entries(params ?? {}).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), translations.uz[key]);

const TODAY = '2027-01-14';
const at = (day: string, time: string) => `${day}T${time}:00+05:00`;

function card(extra: Partial<ShipmentCardView> = {}): ShipmentCardView {
  return {
    id: '111',
    number: 'P-0111',
    status: 'DECLARED',
    wholesaler: { id: '7', name: 'Namuna Savdo MChJ' },
    expectedAt: '2027-01-15',
    note: null,
    createdAt: at('2027-01-12', '17:05'),
    declaredBy: { id: 'U-0002', name: 'Namuna Savdo MChJ', role: 'WHOLESALER' },
    receivedBy: null,
    receivedAt: null,
    receiveComment: null,
    items: [{ id: '1111', productId: '502', productName: 'Oshxona tarozisi', variantId: '50201', sku: 'SKU-502', barcode: '4780012345684', declared: 50, accepted: 0, defect: 0, batch: null, expiryDate: null, cell: null, expiryTracked: false }],
    declared: 50,
    accepted: 0,
    defect: 0,
    cancelReason: null,
    cancelledAt: null,
    inTransitAt: null,
    inTransitBy: null,
    receivingStartedAt: null,
    receivingBy: null,
    actAt: null,
    defectReturn: null,
    dispute: null,
    ...extra,
  };
}

/** P-0098: admin kiritgan, 63 e'lon · 61 qabul · 2 brak (optovik-postavka-karta desktop). */
const p98 = card({
  id: '98',
  number: 'P-0098',
  status: 'DISCREPANCY',
  expectedAt: '2026-12-29',
  createdAt: at('2026-12-28', '11:20'),
  declaredBy: { id: 'U-0007', name: 'Nodira Karimova', role: 'ADMIN' },
  receivedBy: { id: 'U-0005', name: 'Otabek Nurmatov', role: null },
  receivedAt: at('2026-12-29', '16:20'),
  receiveComment: '2 ta shishaning qopqog‘i singan',
  inTransitAt: at('2026-12-29', '09:05'),
  inTransitBy: { id: 'U-0007', name: 'Nodira Karimova', role: 'ADMIN' },
  items: [{ id: '981', productId: '504', productName: 'Bolalar termos shishasi', variantId: '50401', sku: 'SKU-504', barcode: '4780012345707', declared: 63, accepted: 61, defect: 2, batch: null, expiryDate: null, cell: 'C-03-1', expiryTracked: false }],
  declared: 63,
  accepted: 61,
  defect: 2,
});

describe('shipmentPhase', () => {
  it('maps status and taklif receiving flag', () => {
    expect(shipmentPhase(card())).toBe('declared');
    expect(shipmentPhase(card({ receivingStartedAt: at(TODAY, '14:10') }))).toBe('receiving');
    expect(shipmentPhase(card({ status: 'IN_TRANSIT' }))).toBe('inTransit');
    expect(shipmentPhase(card({ status: 'CANCELLED' }))).toBe('cancelled');
    expect(shipmentPhase(card({ status: 'RECEIVED' }))).toBe('received');
    expect(shipmentPhase(p98)).toBe('discrepancy');
  });
});

describe('summaryLine', () => {
  it('matches the design lines for every state', () => {
    expect(summaryLine(t, card(), 'Oshxona tarozisi', TODAY)).toBe('Oshxona tarozisi · 50 dona e’lon · kelish 15.01.2027, ertaga · siz kiritdingiz');
    expect(summaryLine(t, card(), 'Oshxona tarozisi', TODAY, 60)).toBe('Oshxona tarozisi · 50 → 60 dona · kelish 15.01.2027, ertaga · siz kiritdingiz');
    expect(summaryLine(t, card({ status: 'IN_TRANSIT', expectedAt: TODAY }), 'Bolalar termos shishasi', TODAY))
      .toBe('Bolalar termos shishasi · 50 dona · kelish bugun, 14.01.2027 · siz kiritdingiz');
    expect(summaryLine(t, p98, 'Bolalar termos shishasi', TODAY)).toBe('Bolalar termos shishasi · 63 dona e’lon · kelish 29.12.2026 · admin kiritdi');
    expect(summaryLine(t, card({ status: 'RECEIVED', receivedAt: at(TODAY, '09:40') }), 'Elektr choynak', TODAY)).toBe('Elektr choynak · 50 dona · qabul 14.01.2027, 09:40 · farqsiz');
    expect(summaryLine(t, card({ status: 'CANCELLED', cancelledAt: at(TODAY, '14:37'), cancelReason: 'Xato kiritildi' }), 'Oshxona tarozisi', TODAY))
      .toBe('Oshxona tarozisi · 50 dona · bekor qilindi 14.01.2027, 14:37 · siz · sabab «Xato kiritildi»');
    expect(summaryLine(t, card({ receivingStartedAt: at(TODAY, '14:10') }), 'Simsiz quloqchinlar', TODAY)).toBe('Simsiz quloqchinlar · 50 dona · keldi 14.01.2027 · omborchi sanamoqda');
  });

  it('uses the shorter phone lines of the mobile frames', () => {
    expect(summaryLine(t, card(), 'Oshxona tarozisi', TODAY, null, true)).toBe('Oshxona tarozisi · 50 dona · kelish 15.01.2027, ertaga · siz kiritdingiz');
    expect(summaryLine(t, card({ status: 'IN_TRANSIT', expectedAt: TODAY }), 'Bolalar termos shishasi', TODAY, null, true)).toBe('Bolalar termos shishasi · 50 dona · kelish bugun');
    expect(summaryLine(t, card({ status: 'CANCELLED', cancelledAt: at(TODAY, '14:37'), cancelReason: 'Xato kiritildi' }), 'Oshxona tarozisi', TODAY, null, true))
      .toBe('Oshxona tarozisi · 50 dona · 14.01.2027, 14:37 · «Xato kiritildi»');
    expect(summaryLine(t, p98, 'Bolalar termos shishasi', TODAY, null, true)).toBe('Bolalar termos shishasi · 63 dona e’lon · kelish 29.12.2026 · admin kiritdi');
  });

  it('arrival text: today, tomorrow, other day', () => {
    expect(arrivalText(t, TODAY, TODAY)).toBe('bugun, 14.01.2027');
    expect(arrivalText(t, '2027-01-15', TODAY)).toBe('15.01.2027, ertaga');
    expect(arrivalText(t, '2027-01-20', TODAY)).toBe('20.01.2027');
    expect(weekdayOf('2027-01-15')).toBe(5);
  });
});

describe('cardSteps', () => {
  const view = (shipment: ShipmentCardView) => cardSteps(t, shipment, TODAY).map((step) => `${step.state}|${step.title}|${step.sub}`);

  it('declared: «Yo‘lda» is current until «Jo‘natdim»', () => {
    expect(view(card())).toEqual([
      'done|Ariza yuborildi|12.01.2027, 17:05 · siz',
      'current|Yo‘lda|«Jo‘natdim» bosilganda',
      'todo|Qabul|kelish: 15.01.2027, ertaga',
      'todo|Qabul akti|qabuldan keyin',
    ]);
  });

  it('in transit: sent by you, receiving is current', () => {
    const shipment = card({ status: 'IN_TRANSIT', expectedAt: TODAY, inTransitAt: at(TODAY, '08:10'), inTransitBy: { id: 'U-0002', name: null, role: 'WHOLESALER' } });
    expect(view(shipment)).toEqual([
      'done|Ariza yuborildi|12.01.2027, 17:05 · siz',
      'done|Yo‘lda|14.01.2027, 08:10 · siz jo‘natdingiz',
      'current|Qabul|kelish: bugun, 14.01.2027',
      'todo|Qabul akti|qabuldan keyin',
    ]);
  });

  it('receiving without «Jo‘natdim» (taklif)', () => {
    const shipment = card({ receivingStartedAt: at(TODAY, '14:10'), receivingBy: { id: 'U-0005', name: 'Otabek Nurmatov', role: 'WAREHOUSE' } });
    expect(view(shipment)).toEqual([
      'done|Ariza yuborildi|12.01.2027, 17:05 · siz',
      'done|Omborga keldi|14.01.2027 · «Jo‘natdim» bosilmagan',
      'current|Qabul — sanalmoqda|omborchi Otabek N.',
      'todo|Qabul akti|qabul yakunlanganda',
    ]);
  });

  it('discrepancy: admin request, act sent to the cabinet', () => {
    expect(view(p98)).toEqual([
      'done|Ariza yuborildi|28.12.2026, 11:20 · admin, nomingizdan',
      'done|Yo‘lda|29.12.2026, 09:05',
      'done|Qabul qilindi|29.12.2026, 16:20 · Otabek N.',
      'done|Farq akti yuborildi|29.12.2026, 16:20 · kabinetga',
    ]);
  });

  it('received without in-transit time: «Omborga keldi»', () => {
    const shipment = card({ status: 'RECEIVED', receivedAt: at(TODAY, '09:40'), receivedBy: { id: 'U-0005', name: 'Otabek Nurmatov', role: null } });
    expect(view(shipment).slice(1)).toEqual([
      'done|Omborga keldi|14.01.2027',
      'done|Qabul qilindi|14.01.2027, 09:40 · Otabek N.',
      'done|Qabul akti|14.01.2027, 09:40 · farqsiz',
    ]);
  });

  it('cancelled: step 2 red, receiving not expected', () => {
    const shipment = card({ status: 'CANCELLED', cancelledAt: at(TODAY, '14:37'), cancelReason: 'Xato kiritildi' });
    expect(view(shipment)).toEqual([
      'done|Ariza yuborildi|12.01.2027, 17:05 · siz',
      'cancelled|Bekor qilindi|14.01.2027, 14:37 · siz · «Xato kiritildi»',
      'todo|Qabul|ombor kutmaydi',
      'todo|Qabul akti|—',
    ]);
  });
});

describe('act difference', () => {
  it('P-0098: all of the difference is defect', () => {
    const counts = actCounts(p98);
    expect(counts).toMatchObject({ counted: 63, missing: 0, excess: 0, diff: -2 });
    const text = differenceText(t, counts);
    expect(`${text.title} ${text.text}`).toBe('Farq: −2 dona — hammasi brak · sanaldi 63 / 63, kam kelgan tovar yo‘q · 61 + 2 = 63');
    expect(text.tone).toBe('danger');
    expect(differenceShort(t, counts)).toBe('−2 — brak');
  });

  it('missing, mixed, excess and clean', () => {
    expect(differenceText(t, actCounts({ declared: 20, accepted: 20, defect: 0 }))).toEqual({ title: 'Farq yo‘q', text: '— sanaldi 20 / 20', tone: 'neutral' });
    expect(differenceShort(t, actCounts({ declared: 20, accepted: 20, defect: 0 }))).toBe('0');
    expect(differenceText(t, actCounts({ declared: 100, accepted: 97, defect: 0 })).text).toBe('— hammasi kam keldi · sanaldi 97 / 100');
    expect(differenceText(t, actCounts({ declared: 100, accepted: 96, defect: 2 })).text).toBe('— 2 brak, 2 kam keldi · sanaldi 98 / 100 · 96 + 2 + 2 = 100');
    expect(differenceShort(t, actCounts({ declared: 100, accepted: 96, defect: 2 }))).toBe('−4 — 2 brak, 2 kam');
    expect(differenceText(t, actCounts({ declared: 10, accepted: 11, defect: 0 })).title).toBe('Farq: +1 dona');
  });
});

describe('becameDiscrepancy', () => {
  it('fires only when an awaiting shipment turns into a discrepancy', () => {
    expect(becameDiscrepancy('declared', 'discrepancy')).toBe(true);
    expect(becameDiscrepancy('receiving', 'discrepancy')).toBe(true);
    expect(becameDiscrepancy('inTransit', 'received')).toBe(false);
    expect(becameDiscrepancy(null, 'discrepancy')).toBe(false);
    expect(becameDiscrepancy('discrepancy', 'discrepancy')).toBe(false);
  });
});

describe('edit form', () => {
  it('validates quantity, duplicates and date', () => {
    const draft = editDraftOf(card());
    expect(draft).toEqual({ lines: [{ productId: '502', quantity: '50' }], expectedAt: '2027-01-15', note: '' });
    expect(editValid(validateEdit(t, draft, TODAY))).toBe(true);
    expect(validateEdit(t, { ...draft, lines: [{ productId: '502', quantity: '0' }] }, TODAY).lines[0]).toBe(t('wc.shipCard.edit.qtyError'));
    expect(validateEdit(t, { ...draft, lines: [{ productId: '502', quantity: '5' }, { productId: '502', quantity: '6' }] }, TODAY).lines[1]).toBe(t('wc.shipCard.edit.duplicate'));
    expect(validateEdit(t, { ...draft, expectedAt: null }, TODAY).expectedAt).toBe(t('wc.shipCard.edit.dateError'));
    expect(validateEdit(t, { ...draft, expectedAt: '2027-01-10' }, TODAY).expectedAt).toBe(t('wc.shipCard.edit.datePast'));
    expect(draftTotal({ ...draft, lines: [{ productId: '502', quantity: '60' }] })).toBe(60);
    expect(draftTotal({ ...draft, lines: [{ productId: '502', quantity: '' }] })).toBeNull();
  });
});

describe('dispute files', () => {
  const file = (name: string, type: string, size = 1000) => new File([new Uint8Array(size)], name, { type });
  it('keeps JPG/PNG/PDF up to 10 MB and 5 files', () => {
    const ok = acceptDisputeFiles([], [file('a.jpg', 'image/jpeg'), file('b.pdf', 'application/pdf')]);
    expect(ok).toMatchObject({ rejected: false });
    expect(ok.files).toHaveLength(2);
    expect(acceptDisputeFiles([], [file('c.gif', 'image/gif')]).rejected).toBe(true);
    const five = Array.from({ length: 5 }, (_, index) => file(`${index}.png`, 'image/png'));
    expect(acceptDisputeFiles(five, [file('6.png', 'image/png')])).toMatchObject({ rejected: true });
  });
});

describe('readShipmentCard', () => {
  it('reads taklif fields and tolerates their absence', () => {
    const base = {
      id: '98', number: 'P-0098', status: 'DISCREPANCY', wholesalerId: '7', expectedAt: '2026-12-29', createdAt: at('2026-12-28', '11:20'),
      declaredBy: 'U-0007', declaredByName: 'Nodira Karimova', declaredByRole: 'ADMIN',
      items: [{ id: '981', variantId: '50401', productId: '504', productName: 'Bolalar termos shishasi', declaredQty: 63, receivedQty: 63, defectiveQty: 2 }],
    };
    const plain = readShipmentCard(base);
    expect(plain).toMatchObject({ declared: 63, accepted: 61, defect: 2, inTransitAt: null, defectReturn: null, dispute: null });
    const full = readShipmentCard({
      ...base,
      inTransitAt: at('2026-12-29', '09:05'), inTransitBy: { id: 'U-0002', name: 'Namuna', role: 'WHOLESALER' },
      defectReturn: { actNumber: 'OT-0001', actAt: at(TODAY, '14:30'), status: 'AWAITING_SIGNATURE', totalQuantity: 4, otherItems: [{ productName: 'Oshxona tarozisi', quantity: 1 }] },
      dispute: { id: 'E-98', text: 'Shishalar butun edi', createdAt: at('2027-01-15', '11:20'), attachments: [{ name: 'a.jpg' }], answer: { text: 'Rasm ilova', author: { id: 'U-0007', name: 'Nodira Karimova', role: 'ADMIN' }, at: at('2027-01-15', '16:05'), attachments: [{ name: '1.jpg' }, { name: '2.jpg' }] } },
    });
    expect(full.inTransitBy).toEqual({ id: 'U-0002', name: 'Namuna', role: 'WHOLESALER' });
    expect(full.defectReturn).toMatchObject({ actNumber: 'OT-0001', status: 'AWAITING_SIGNATURE', totalQuantity: 4 });
    expect(full.dispute).toMatchObject({ text: 'Shishalar butun edi', attachments: ['a.jpg'], answer: { attachments: 2, actChanged: false } });
  });
});
