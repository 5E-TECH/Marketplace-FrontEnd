import { afterEach, describe, expect, it } from 'vitest';
import type { BroadcastDraft } from '../model/broadcastTypes';
import {
  draftErrors,
  emptyDraft,
  emptySegment,
  formFromSegment,
  hasDraftContent,
  isCalendarDay,
  loadBroadcastDraft,
  removeBroadcastDraft,
  sameInput,
  saveBroadcastDraft,
  segmentErrors,
  segmentFromForm,
  segmentSize,
  sentPercent,
  toBroadcastInput,
} from './broadcastRules';

const draft = (patch: Partial<BroadcastDraft> = {}): BroadcastDraft => ({ ...emptyDraft(), title: 'Yangi offer', body: 'Bugundan ochiq', ...patch });

describe('segment (BE-87 SellerSegmentDto)', () => {
  it('bo‘sh forma — shartsiz segment, xato yo‘q', () => {
    expect(segmentErrors(emptySegment())).toEqual([]);
    expect(segmentFromForm(emptySegment())).toEqual({});
    expect(segmentSize({})).toBe(0);
  });

  it('faollik 1..90 butun son', () => {
    const at = (activeDays: string) => segmentErrors({ ...emptySegment(), activeDays });
    expect(at('1')).toEqual([]);
    expect(at('90')).toEqual([]);
    expect(at('0')).toEqual(['activeDays']);
    expect(at('91')).toEqual(['activeDays']);
    expect(at('7.5')).toEqual(['activeDays']);
    expect(at('-3')).toEqual(['activeDays']);
  });

  it('sanalar — haqiqiy kun; «dan» «gacha» dan keyin emas', () => {
    expect(isCalendarDay('2026-02-28')).toBe(true);
    expect(isCalendarDay('2026-02-30')).toBe(false);
    expect(isCalendarDay('28.02.2026')).toBe(false);
    expect(segmentErrors({ ...emptySegment(), registeredFrom: '2026-12-18', registeredTo: '2026-11-01' })).toEqual(['range']);
    expect(segmentErrors({ ...emptySegment(), registeredFrom: '2026-11-01', registeredTo: '2026-11-01' })).toEqual([]);
    expect(segmentErrors({ ...emptySegment(), registeredTo: '2026-13-01' })).toEqual(['registeredTo']);
  });

  it('kategoriya — musbat son (bigint satr)', () => {
    expect(segmentErrors({ ...emptySegment(), categoryId: '12' })).toEqual([]);
    expect(segmentErrors({ ...emptySegment(), categoryId: '0' })).toEqual(['categoryId']);
    expect(segmentErrors({ ...emptySegment(), categoryId: 'abc' })).toEqual(['categoryId']);
  });

  it('forma ↔ segment: faqat berilgan shartlar, backend kalitlari tartibida', () => {
    const form = { activeDays: ' 7 ', categoryId: '12', quality: 'OK' as const, registeredFrom: '2026-11-01', registeredTo: '' };
    const segment = segmentFromForm(form);
    expect(segment).toEqual({ activeDays: 7, categoryId: '12', quality: 'OK', registeredFrom: '2026-11-01' });
    expect(Object.keys(segment)).toEqual(['activeDays', 'categoryId', 'quality', 'registeredFrom']);
    expect(segmentSize(segment)).toBe(4);
    expect(formFromSegment(segment)).toEqual({ ...form, activeDays: '7' });
    expect(formFromSegment(null)).toEqual(emptySegment());
  });
});

describe('xabar qoralamasi → preview tanasi', () => {
  it('sarlavha va matn majburiy, 255 / 2000 belgigacha (bo‘shliqlar hisobga olinmaydi)', () => {
    expect(draftErrors(draft())).toEqual([]);
    expect(draftErrors(draft({ title: '   ', body: '' }))).toEqual(['titleEmpty', 'bodyEmpty']);
    expect(draftErrors(draft({ title: 'x'.repeat(256), body: 'y'.repeat(2001) }))).toEqual(['titleLong', 'bodyLong']);
    expect(draftErrors(draft({ title: ` ${'x'.repeat(255)} ` }))).toEqual([]);
    expect(draftErrors(draft({ segment: { ...emptySegment(), activeDays: '200' } }))).toEqual(['segment']);
  });

  it('tana: trim, kanallar takrorsiz va tartibli, offer — faqat tanlansa', () => {
    expect(toBroadcastInput(draft({ title: '  Salom ', body: ' Matn  ', channels: ['sms', 'email', 'sms'] }))).toEqual({
      segment: {}, channels: ['email', 'sms'], title: 'Salom', body: 'Matn',
    });
    const withOffer = toBroadcastInput(draft({ offerId: '501', segment: { ...emptySegment(), quality: 'LOW' } }));
    expect(withOffer).toEqual({ segment: { quality: 'LOW' }, channels: [], title: 'Yangi offer', body: 'Bugundan ochiq', offerId: '501' });
  });

  it('o‘zgarish — qayta ko‘rib chiqish kerak (token bo‘yicha 409 ga yetmasin)', () => {
    const before = toBroadcastInput(draft());
    expect(sameInput(before, toBroadcastInput(draft({ title: 'Yangi offer ' })))).toBe(true);
    expect(sameInput(before, toBroadcastInput(draft({ body: 'Boshqa matn' })))).toBe(false);
    expect(sameInput(before, toBroadcastInput(draft({ segment: { ...emptySegment(), activeDays: '7' } })))).toBe(false);
  });

  it('yuborilgan ulush', () => {
    expect(sentPercent(0, 0)).toBe(0);
    expect(sentPercent(25, 50)).toBe(50);
    expect(sentPercent(60, 50)).toBe(100);
  });
});

describe('qoralama shu brauzerda', () => {
  afterEach(() => window.localStorage.clear());

  it('bo‘sh qoralama saqlanmaydi; to‘ldirilgani qaytadi', () => {
    expect(hasDraftContent(emptyDraft())).toBe(false);
    saveBroadcastDraft(emptyDraft());
    expect(loadBroadcastDraft()).toBeNull();
    const value = draft({ channels: ['email'], segment: { ...emptySegment(), activeDays: '30' } });
    saveBroadcastDraft(value);
    expect(loadBroadcastDraft()).toEqual(value);
    removeBroadcastDraft();
    expect(loadBroadcastDraft()).toBeNull();
  });

  it('buzilgan yoki eski qoralama — e’tiborsiz, notanish kanal va sifat tushiriladi', () => {
    window.localStorage.setItem('elchi.broadcastDraft', '{not json');
    expect(loadBroadcastDraft()).toBeNull();
    window.localStorage.setItem('elchi.broadcastDraft', JSON.stringify({ title: 1 }));
    expect(loadBroadcastDraft()).toBeNull();
    window.localStorage.setItem('elchi.broadcastDraft', JSON.stringify({ title: 'A', body: 'B', offerId: '', channels: ['telegram', 'sms'], segment: { quality: 'GREAT', activeDays: 5 } }));
    expect(loadBroadcastDraft()).toEqual({ ...emptyDraft(), title: 'A', body: 'B', channels: ['sms'] });
  });
});
