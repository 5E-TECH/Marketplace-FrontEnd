import { describe, expect, it } from 'vitest';
import type { LeadLinked } from '../model/operatorTypes';
import { applicationRows, duplicateTargets, isOpenLead, linkedOf, needsChoice, opensAfterDuplicate, previousWithoutLinked, withClosedDuplicates } from './linkedLeads';

/** BE-141 (taklif fe-108): Nodira — k7m2qa sahifasidan 14:32 (shu lid), p3v9tx sahifasidan 14:34 (bog'langan). */
const linked: LeadLinked = {
  id: 'L-1302', createdAt: '2027-01-14T09:34:00.000Z', status: 'BOOKED', streamCode: 'p3v9tx',
  productName: 'Simsiz quloqchinlar', quantity: 1, salePrice: 269_000,
};
const card = {
  id: 'L-1301',
  status: 'BOOKED' as const,
  createdAt: '2027-01-14T09:32:00.000Z',
  product: { id: '501', name: 'Simsiz quloqchinlar', salePrice: 262_000 },
  quantity: 1,
  streamCode: 'k7m2qa',
  linkedLeads: [linked],
  previousLeads: [
    // BE-141 da bog'langan ariza ham shu raqamning boshqa lidi — «Oldingi lidlar» da takrorlanmaydi.
    { id: 'L-1302', createdAt: linked.createdAt, productName: linked.productName, status: 'BOOKED' as const, orderId: null, orderStatus: null, rejectReason: null },
    { id: 'L-0736', createdAt: '2027-01-05T06:00:00.000Z', productName: 'Elektr choynak', status: 'REJECTED' as const, orderId: null, orderStatus: null, rejectReason: 'TOO_EXPENSIVE' as const },
  ],
};

describe('bog‘langan arizalar va «Takror» (BE-141, FE-108)', () => {
  it('server bermasa (BE-141 hali yo‘q) — blok yo‘q, «Oldingi lidlar» o‘zgarmaydi', () => {
    const plain = { ...card, linkedLeads: undefined };
    expect(linkedOf(plain)).toEqual([]);
    expect(applicationRows(plain)).toEqual([]);
    expect(needsChoice(plain)).toBe(false);
    expect(previousWithoutLinked(plain)).toBe(plain.previousLeads);
    expect(applicationRows({ ...card, linkedLeads: null })).toEqual([]);
  });

  it('TC1: shu lid va bog‘langan ariza — vaqt bo‘yicha, sahifa kodi, narx va «shu lid» belgisi bilan', () => {
    const rows = applicationRows(card);
    expect(rows.map((row) => [row.id, row.self, row.streamCode, row.salePrice])).toEqual([
      ['L-1301', true, 'k7m2qa', 262_000],
      ['L-1302', false, 'p3v9tx', 269_000],
    ]);
    // Bog'langan ariza avval kelgan bo'lsa — u tepada.
    const earlier = { ...linked, createdAt: '2027-01-14T09:20:00.000Z' };
    expect(applicationRows({ ...card, linkedLeads: [earlier] }).map((row) => row.id)).toEqual(['L-1302', 'L-1301']);
    // Ro'yxatda shu lidning o'zi kelsa — chiqariladi.
    expect(linkedOf({ ...card, linkedLeads: [linked, { ...linked, id: 'L-1301' }] }).map((lead) => lead.id)).toEqual(['L-1302']);
  });

  it('mijoz tanlashi kerak — faqat shu lid ham, bog‘langan ham ochiq bo‘lsa', () => {
    expect(needsChoice(card)).toBe(true);
    expect(needsChoice({ ...card, status: 'CONFIRMED' })).toBe(false);
    expect(needsChoice({ ...card, linkedLeads: [{ ...linked, status: 'MERGED' }] })).toBe(false);
    expect(needsChoice({ ...card, status: 'CALLBACK', linkedLeads: [{ ...linked, status: 'NEW' }] })).toBe(true);
    expect(['NEW', 'BOOKED', 'CALLBACK'].every((status) => isOpenLead(status as 'NEW'))).toBe(true);
    expect(isOpenLead('CONFIRMED')).toBe(false);
  });

  it('TC3: «Oldingi lidlar» — bog‘langan arizasiz, rad etilgan lid sababi bilan qoladi', () => {
    expect(previousWithoutLinked(card)).toEqual([card.previousLeads[1]]);
    expect(previousWithoutLinked(card)[0]).toMatchObject({ status: 'REJECTED', rejectReason: 'TOO_EXPENSIVE' });
  });

  it('TC2: «Takror» nomzodlari — ochiq yoki tasdiqlangan bog‘langan ariza, keyin shu mahsulotdagi avvalgi lid', () => {
    expect(duplicateTargets(card)).toEqual([{ id: 'L-1302', createdAt: linked.createdAt, productName: linked.productName, status: 'BOOKED', streamCode: 'p3v9tx', linked: true }]);
    expect(duplicateTargets({ ...card, linkedLeads: [{ ...linked, status: 'CONFIRMED' }] })[0]).toMatchObject({ id: 'L-1302', linked: true });
    // «Takror» bo'lgan yoki rad etilgan bog'langan ariza tanlanmaydi.
    expect(duplicateTargets({ ...card, linkedLeads: [{ ...linked, status: 'MERGED' }] })).toEqual([]);
    expect(duplicateTargets({ ...card, linkedLeads: [{ ...linked, status: 'REJECTED' }] })).toEqual([]);
    // Bog'lanmagan avvalgi lid (shu mahsulot, 30 kun) — avvalgidek nomzod, bog'langandan keyin.
    const earlier = { id: 'L-1203', createdAt: '2027-01-12T06:00:00.000Z', productName: 'Simsiz quloqchinlar', status: 'CALLBACK' as const, orderId: null, orderStatus: null, rejectReason: null };
    const both = duplicateTargets({ ...card, previousLeads: [...card.previousLeads, earlier] });
    expect(both.map((target) => [target.id, target.linked])).toEqual([['L-1302', true], ['L-1203', false]]);
    expect(duplicateTargets({ ...card, linkedLeads: [], previousLeads: [earlier] }).map((target) => target.id)).toEqual(['L-1203']);
  });

  it('«Takror» dan keyin bronda turgan bog‘langan ariza ochiladi; boshqasi — karta yopiladi', () => {
    expect(opensAfterDuplicate(card, 'L-1302')).toBe('L-1302');
    expect(opensAfterDuplicate({ ...card, linkedLeads: [{ ...linked, status: 'CONFIRMED' }] }, 'L-1302')).toBeNull();
    expect(opensAfterDuplicate(card, 'L-1203')).toBeNull();
    expect(opensAfterDuplicate(card, null)).toBeNull();
  });

  it('tasdiqdan keyin server yopganlari kartada «Dublikat» (MERGED); javobda yo‘q bo‘lsa — o‘zgarmaydi', () => {
    expect(withClosedDuplicates(card, ['L-1302']).linkedLeads?.[0].status).toBe('MERGED');
    expect(withClosedDuplicates(card, undefined)).toBe(card);
    expect(withClosedDuplicates(card, [])).toBe(card);
  });
});
