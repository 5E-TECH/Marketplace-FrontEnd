import { describe, expect, it } from 'vitest';
import type { SellerMeasure, SellerQualityRow } from '../model/sellerQualityTypes';
import {
  bannerState,
  currentStage,
  DEFAULT_THRESHOLDS,
  feeCardState,
  isFinalWarning,
  ladderDone,
  maskPhones,
  previousWarning,
  qualityEvidence,
  rowQuality,
} from './sellerQualityLogic';

const measure = (patch: Partial<SellerMeasure>): SellerMeasure => ({
  id: '1', incidentId: '7', action: 'WARN', rule: 'QUALITY', streamId: '501', streamCode: 'm5t8kd', productName: 'Elektr choynak', leadId: null,
  creativeName: null, reason: '51 lid, yaroqli 55% (28 / 51) — chegara 60%', evidence: {}, status: 'ACTIVE', by: 'ADMIN',
  createdAt: '2027-01-11T11:05:00.000Z', endedAt: null, ...patch,
});

const row = (patch: Partial<SellerQualityRow>): SellerQualityRow => ({
  streamId: '501', code: 'm5t8kd', productName: 'Elektr choynak', status: 'ACTIVE', createdAt: '2026-12-01T00:00:00.000Z',
  from: '2027-01-07T19:00:00.000Z', since: 'WINDOW', leads: 64, valid: 34, confirmed: 7, delivered: 0, refused: 0, ...patch,
});

describe('jazo zinasi va banner', () => {
  it('chora yo‘q — 0-qadam, banner «Choralar yo‘q»', () => {
    expect(currentStage({ items: [] })).toBe(0);
    expect(bannerState([])).toEqual({ kind: 'none' });
  });

  it('zinadagi belgilar: haq tizim ushlagan — faqat 2-qadam; ogohlantirishdan keyin — 1 va 2; blok — hammasi', () => {
    const hold = measure({ id: '7', action: 'HOLD_FEE', rule: 'SELF_ORDER', leadId: '1242', by: 'SYSTEM' });
    expect(ladderDone(2, [hold])).toEqual([false, true, false]);
    expect(ladderDone(2, [hold, measure({ id: '4', status: 'DONE' })])).toEqual([true, true, false]);
    expect(ladderDone(1, [measure({})])).toEqual([true, false, false]);
    expect(ladderDone(3, [measure({ action: 'BLOCK_AFFILIATE' })])).toEqual([true, true, true]);
    expect(ladderDone(0, [measure({ action: 'RELEASE_FEE', status: 'ENDED' })])).toEqual([false, false, false]);
  });

  it('server `stage` bersa — o‘sha; bermasa faol choralarning eng yuqorisi', () => {
    const items = [measure({ id: '1' }), measure({ id: '2', action: 'HOLD_FEE', leadId: '1242' })];
    expect(currentStage({ items })).toBe(2);
    expect(currentStage({ items, stage: 3 })).toBe(3);
    expect(currentStage({ items: [measure({ status: 'DONE' })] })).toBe(0);
  });

  it('to‘xtatish ogohlantirishdan ustun; blok hammasidan', () => {
    const warn = measure({ id: '4', status: 'DONE' });
    const stop = measure({ id: '9', action: 'STOP_STREAM', createdAt: '2027-01-14T09:20:00.000Z' });
    expect(bannerState([warn, stop])).toEqual({ kind: 'measure', measure: stop });
    const block = measure({ id: '10', action: 'BLOCK_AFFILIATE', streamId: null, streamCode: null, createdAt: '2027-01-12T10:10:00.000Z' });
    expect(bannerState([stop, block])).toEqual({ kind: 'measure', measure: block });
  });

  it('faol chora yo‘q: eng yangisi qo‘yib yuborish — «Tekshiruv tugadi», aks holda umumiy', () => {
    const hold = measure({ id: '7', action: 'HOLD_FEE', status: 'ENDED', createdAt: '2027-01-14T05:41:00.000Z' });
    const release = measure({ id: '11', action: 'RELEASE_FEE', status: 'ENDED', createdAt: '2027-01-14T09:30:00.000Z' });
    expect(bannerState([hold, release])).toEqual({ kind: 'released', measure: release });
    expect(bannerState([measure({ status: 'DONE' })])).toEqual({ kind: 'clear' });
  });

  it('oxirgi ogohlantirish — faqat admin ushlagan haq', () => {
    expect(isFinalWarning(measure({ action: 'HOLD_FEE', by: 'ADMIN' }))).toBe(true);
    expect(isFinalWarning(measure({ action: 'HOLD_FEE', by: 'SYSTEM' }))).toBe(false);
    expect(isFinalWarning(measure({ action: 'HOLD_FEE', by: 'ADMIN', status: 'ENDED' }))).toBe(false);
  });

  it('to‘xtatishdan oldingi ogohlantirish — shu sahifa bo‘yicha', () => {
    const warn = measure({ id: '4' });
    const other = measure({ id: '5', streamId: '502', createdAt: '2027-01-13T10:00:00.000Z' });
    const stop = measure({ id: '9', action: 'STOP_STREAM', createdAt: '2027-01-14T09:20:00.000Z' });
    expect(previousWarning([warn, other, stop], stop)?.id).toBe('4');
  });
});

describe('sahifa sifati (backend detectQuality bilan bir xil)', () => {
  it('chegaradan past: yaroqli 53% va tasdiq 21%', () => {
    expect(rowQuality(row({}), DEFAULT_THRESHOLDS)).toMatchObject({ state: 'below', validPercent: 53, confirmPercent: 21, validBelow: true, confirmBelow: true, salesPercent: null });
  });

  it('50 lidga yetmagan, lid yo‘q, to‘xtatilgan, me’yorda', () => {
    expect(rowQuality(row({ leads: 40, valid: 34, confirmed: 17, delivered: 10, refused: 4 }), DEFAULT_THRESHOLDS)).toMatchObject({ state: 'notRated', salesPercent: 71, leadsToRate: 10 });
    expect(rowQuality(row({ leads: 0, valid: 0, confirmed: 0 }), DEFAULT_THRESHOLDS).state).toBe('noLeads');
    expect(rowQuality(row({ status: 'STOPPED' }), DEFAULT_THRESHOLDS).state).toBe('stopped');
    expect(rowQuality(row({ leads: 60, valid: 50, confirmed: 20 }), DEFAULT_THRESHOLDS).state).toBe('ok');
  });

  it('chegara qiymatida past emas (60% aniq — o‘tadi), yaroqli 0 — tasdiq past', () => {
    expect(rowQuality(row({ leads: 50, valid: 30, confirmed: 8 }), DEFAULT_THRESHOLDS)).toMatchObject({ validBelow: false, confirmBelow: false, state: 'ok' });
    expect(rowQuality(row({ leads: 50, valid: 0, confirmed: 0 }), DEFAULT_THRESHOLDS)).toMatchObject({ confirmBelow: true, state: 'below' });
  });

  it('dalil: backend maydonlari, lid yo‘q — null', () => {
    expect(qualityEvidence({ leads: 51, valid: 28, confirmed: 8, validRate: 55, confirmRate: 29 })).toEqual({ leads: 51, valid: 28, confirmed: 8, validRate: 55, confirmRate: 29 });
    expect(qualityEvidence({ leads: 51, validRate: 55 })).toEqual({ leads: 51, valid: null, confirmed: null, validRate: 55, confirmRate: null });
    expect(qualityEvidence({ note: 'x' })).toBeNull();
  });
});

describe('ushlab turilgan haq kartasi', () => {
  const hold = { leadId: '1242', streamCode: 'b6n3xs', productName: null, rule: null, amount: null, delivered: false, heldAt: '2027-01-14T05:41:00.000Z', decidedAt: null, decidedVia: null } as const;
  it('ushlanganlar → ro‘yxat; bo‘lmasa oxirgi qaror; bo‘lmasa 0', () => {
    expect(feeCardState({ items: [{ ...hold, status: 'HELD' }] }).kind).toBe('held');
    expect(feeCardState({ items: [{ ...hold, status: 'RELEASED', decidedAt: '2027-01-14T09:30:00.000Z', decidedVia: 'RELEASE_FEE' }] }).kind).toBe('decided');
    expect(feeCardState({ items: [] })).toEqual({ kind: 'none' });
  });
});

describe('telefon niqobi (mezon 3)', () => {
  it('raqamlar niqoblanadi', () => {
    expect(maskPhones('Mijoz +998 90 123 45 67 dan')).toBe('Mijoz ****4567 dan');
    expect(maskPhones('raqam 998901234567, 90-123-45-67, 901234567')).toBe('raqam ****4567, ****4567, ****4567');
  });

  it('sana, summa, ulush va niqoblangan raqamga tegmaydi', () => {
    const text = '11.01.2027, 16:05 · 51 lid, yaroqli 55% (28 / 51) — 245 000 so‘m, L-1242, ****4567';
    expect(maskPhones(text)).toBe(text);
  });
});
