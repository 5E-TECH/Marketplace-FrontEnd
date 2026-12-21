import { describe, expect, it } from 'vitest';
import type { CloseDraft, Complaint, ComplaintDraft } from '../model/complaintTypes';
import {
  closeComplaintBody,
  closeDraftErrors,
  complaintDraftErrors,
  composeComplaintText,
  createComplaintBody,
  parseComplaintText,
  relatedComplaints,
  setNoMeasure,
  toggleMeasure,
  WORDS_MAX,
} from './complaintRules';

const draft = (patch: Partial<ComplaintDraft> = {}): ComplaintDraft => ({ reason: 'FAKE_DISCOUNT', channel: 'INSTAGRAM', words: 'Videoda «faqat bugun» deyilgan', ...patch });
const close = (patch: Partial<CloseDraft> = {}): CloseDraft => ({ measures: [], noMeasure: false, comment: '', ...patch });

describe('shikoyat matni', () => {
  it('sabab, reklama joyi va mijoz so‘zlari qatorlarga yoziladi va qayta o‘qiladi', () => {
    const text = composeComplaintText(draft());
    expect(text).toBe('Soxta chegirma yoki «faqat bugun»\nReklama: Instagram\nMijoz so‘zlari: Videoda «faqat bugun» deyilgan');
    expect(parseComplaintText(text)).toEqual({ reason: 'FAKE_DISCOUNT', channel: 'Instagram', words: 'Videoda «faqat bugun» deyilgan' });
  });

  it('ixtiyoriy maydonlar bo‘sh bo‘lsa — faqat sabab qatori', () => {
    expect(composeComplaintText(draft({ channel: '', words: '   ' }))).toBe('Soxta chegirma yoki «faqat bugun»');
    expect(parseComplaintText('Davolash va’dasi')).toEqual({ reason: 'CURE_PROMISE', channel: null, words: '' });
  });

  it('oynadan yozilmagan erkin matn o‘zgarishsiz qoladi', () => {
    expect(parseComplaintText('Mijoz sayt formasidan yozdi.\nIkkinchi qator')).toEqual({ reason: null, channel: null, words: 'Mijoz sayt formasidan yozdi.\nIkkinchi qator' });
  });

  it('ko‘p qatorli mijoz so‘zlari to‘liq qaytadi', () => {
    const text = composeComplaintText(draft({ channel: '', words: 'birinchi\nikkinchi' }));
    expect(parseComplaintText(text).words).toBe('birinchi\nikkinchi');
  });
});

describe('oyna tekshiruvi', () => {
  it('sabab majburiy', () => {
    expect(complaintDraftErrors(draft({ reason: null })).reason).toBe('reasonRequired');
  });

  it('«Boshqa» — mijoz so‘zlari majburiy (holatlar 2-kadr)', () => {
    expect(complaintDraftErrors(draft({ reason: 'OTHER', words: '  ' })).words).toBe('wordsRequired');
    expect(complaintDraftErrors(draft({ reason: 'OTHER', words: 'izoh' }))).toEqual({});
  });

  it('so‘zlar chegarasi — backend 2000 belgi ichida', () => {
    expect(complaintDraftErrors(draft({ words: 'a'.repeat(WORDS_MAX + 1) })).words).toBe('wordsTooLong');
    const longest = composeComplaintText(draft({ reason: 'PRICE_DELIVERY', channel: 'OTHER', words: 'a'.repeat(WORDS_MAX) }));
    expect(longest.length).toBeLessThanOrEqual(2000);
  });
});

describe('yuboriladigan tana (forbidNonWhitelisted)', () => {
  it('operator — faqat lid va matn: manba va kreativ yuborilmaydi', () => {
    expect(createComplaintBody({ leadId: '42' }, draft({ source: 'SITE_FORM', creativeId: '7' }), false)).toEqual({ leadId: '42', text: composeComplaintText(draft()) });
  });

  it('admin — buyurtma bo‘yicha, manba va tanlangan kreativ bilan', () => {
    expect(createComplaintBody({ orderId: '9' }, draft({ source: 'SUPERVISOR', creativeId: '7' }), true)).toEqual({ orderId: '9', text: composeComplaintText(draft()), source: 'SUPERVISOR', creativeId: '7' });
    expect(createComplaintBody({ orderId: '9' }, draft({ source: 'SITE_FORM', creativeId: '' }), true)).not.toHaveProperty('creativeId');
  });
});

describe('yopish (TC2, TC4)', () => {
  const withCreative = { creativeId: '5010' };
  const noCreative = { creativeId: null };

  it('chora ham, «Chorasiz» ham tanlanmasa — yopilmaydi; izoh majburiy', () => {
    expect(closeDraftErrors(close(), withCreative)).toEqual(['choiceRequired', 'commentRequired']);
    expect(closeDraftErrors(close({ comment: '   ', noMeasure: true }), withCreative)).toEqual(['commentRequired']);
  });

  it('izoh bilan va ongli tanlov bilan — xatosiz', () => {
    expect(closeDraftErrors(close({ noMeasure: true, comment: 'Asossiz' }), noCreative)).toEqual([]);
    expect(closeDraftErrors(close({ measures: ['MISLEADING_AD'], comment: 'Tasdiqlandi' }), noCreative)).toEqual([]);
  });

  it('izoh 1000 belgidan oshmaydi', () => {
    expect(closeDraftErrors(close({ noMeasure: true, comment: 'a'.repeat(1001) }), noCreative)).toEqual(['commentTooLong']);
    expect(closeDraftErrors(close({ noMeasure: true, comment: ` ${'a'.repeat(1000)} ` }), noCreative)).toEqual([]);
  });

  it('kreativsiz shikoyatda «Kreativni o‘chirish» bo‘lmaydi', () => {
    expect(closeDraftErrors(close({ measures: ['REMOVE_CREATIVE'], comment: 'x' }), noCreative)).toEqual(['creativeMissing']);
    expect(closeDraftErrors(close({ measures: ['REMOVE_CREATIVE'], comment: 'x' }), withCreative)).toEqual([]);
  });

  it('chora va «Chorasiz» bir-birini almashtiradi', () => {
    const none = setNoMeasure(close({ measures: ['MISLEADING_AD'] }), true);
    expect(none).toMatchObject({ measures: [], noMeasure: true });
    const measured = toggleMeasure(none, 'BLOCK_AFFILIATE');
    expect(measured).toMatchObject({ measures: ['BLOCK_AFFILIATE'], noMeasure: false });
    expect(toggleMeasure(measured, 'BLOCK_AFFILIATE').measures).toEqual([]);
  });

  it('tana: izoh qirqiladi, «Chorasiz» — bo‘sh choralar', () => {
    expect(closeComplaintBody(close({ noMeasure: true, comment: '  Asossiz  ' }))).toEqual({ comment: 'Asossiz', measures: [] });
    expect(closeComplaintBody(close({ measures: ['REMOVE_CREATIVE', 'MISLEADING_AD'], comment: 'Ok' }))).toEqual({ comment: 'Ok', measures: ['REMOVE_CREATIVE', 'MISLEADING_AD'] });
  });
});

describe('lid va buyurtma kartasidagi shikoyatlar', () => {
  const item = (id: string, leadId: string, orderId: string | null) => ({ id, leadId, orderId }) as Complaint;
  const items = [item('1', '10', null), item('2', '11', '501'), item('3', '12', '502'), item('4', '10', '500')];

  it('lid kartasi — shu lidniki', () => {
    expect(relatedComplaints(items, { leadId: '10' }).map((c) => c.id)).toEqual(['1', '4']);
  });

  it('buyurtma kartasi — shu buyurtmaniki va uning lidi bo‘yicha yozilgani', () => {
    expect(relatedComplaints(items, { leadId: '11', orderId: '501' }).map((c) => c.id)).toEqual(['2']);
    expect(relatedComplaints(items, { leadId: '10', orderId: '500' }).map((c) => c.id)).toEqual(['1', '4']);
  });
});
