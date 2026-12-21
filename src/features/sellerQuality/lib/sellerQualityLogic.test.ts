import { describe, expect, it } from 'vitest';
import type { SellerMeasure, SellerOverview, SellerStreamQuality } from '../model/sellerQualityTypes';
import {
  bannerState,
  currentStage,
  DEFAULT_THRESHOLDS,
  feeCardState,
  isFinalWarning,
  ladderDone,
  maskPhones,
  measureStatus,
  measureViews,
  previousWarning,
  rowQuality,
  salesPercent,
  sinceDecision,
  thresholdsOf,
  type MeasureView,
} from './sellerQualityLogic';

const NOW = Date.parse('2027-01-14T09:37:00.000Z');

const measure = (patch: Partial<SellerMeasure>): SellerMeasure => ({
  id: '4', action: 'WARN', streamId: '501', streamCode: 'm5t8kd', leadId: null,
  reason: '51 lid, yaroqli 55% (28 / 51) — chegara 60%', createdAt: '2027-01-11T11:05:00.000Z', ...patch,
});
const view = (patch: Partial<MeasureView>): MeasureView => ({ ...measure(patch), status: 'ACTIVE', ...patch });

const stream = (patch: Partial<SellerStreamQuality>): SellerStreamQuality => ({
  streamId: '501', code: 'm5t8kd', productId: '11', status: 'ACTIVE', stoppedBy: null, from: '2027-01-07T09:37:00.000Z',
  leads: 64, validLeads: 34, confirmed: 7, validRate: 53, confirmRate: 21, quality: 'LOW', warnedAt: null, ...patch,
});

const overview = (patch: Partial<SellerOverview> = {}): SellerOverview => ({
  sanction: null, heldFees: { count: 0, amount: 0, items: [] }, streams: [stream({})],
  rules: { windowDays: 7, minLeads: 50, validPercent: 60, confirmPercent: 25 }, ...patch,
});

describe('chora holati (server bermaydi — tarixdan)', () => {
  it('ogohlantirish: 30 kun ichida «Amalda», keyingi qadam amalda bo‘lsa «Bajarildi», eski — «Tugadi»', () => {
    const warn = measure({});
    expect(measureStatus(warn, [warn], overview(), NOW)).toBe('ACTIVE');
    const stop = measure({ id: '9', action: 'STOP_STREAM', createdAt: '2027-01-14T09:20:00.000Z' });
    const stopped = overview({ streams: [stream({ status: 'STOPPED', stoppedBy: 'FRAUD' })] });
    expect(measureStatus(warn, [warn, stop], stopped, NOW)).toBe('DONE');
    // Sahifa qayta ochilgan yoki haq qo'yib yuborilgan — ogohlantirish yana amalda (server jazosi WARNING).
    expect(measureStatus(warn, [warn, stop], overview(), NOW)).toBe('ACTIVE');
    const hold = measure({ id: '10', action: 'HOLD_FEE', leadId: '1049' });
    expect(measureStatus(warn, [warn, hold], overview(), NOW)).toBe('DONE');
    const release = measure({ id: '11', action: 'RELEASE_FEE', leadId: '1049' });
    expect(measureStatus(warn, [warn, hold, release], overview(), NOW)).toBe('ACTIVE');
    const old = measure({ id: '1', createdAt: '2026-12-01T10:00:00.000Z' });
    expect(measureStatus(old, [old], overview(), NOW)).toBe('ENDED');
  });

  it('to‘xtatish: sahifa qayta ochilsa (RESUME_STREAM yoki sahifa ACTIVE) — «Tugadi»', () => {
    const stop = measure({ id: '9', action: 'STOP_STREAM' });
    const stopped = overview({ streams: [stream({ status: 'STOPPED', stoppedBy: 'FRAUD' })] });
    expect(measureStatus(stop, [stop], stopped, NOW)).toBe('ACTIVE');
    const resume = measure({ id: '12', action: 'RESUME_STREAM' });
    expect(measureStatus(stop, [stop, resume], stopped, NOW)).toBe('ENDED');
    expect(measureStatus(stop, [stop], overview(), NOW)).toBe('ENDED');
    expect(measureStatus(resume, [stop, resume], overview(), NOW)).toBe('ENDED');
  });

  it('haq ushlash — backend activeHolds: keyin shu lidda ushlash/qo‘yib yuborish yoki blok bo‘lsa «Tugadi»', () => {
    const hold = measure({ id: '7', action: 'HOLD_FEE', leadId: '1242', streamId: '503', streamCode: 'b6n3xs' });
    expect(measureStatus(hold, [hold], null, NOW)).toBe('ACTIVE');
    const other = measure({ id: '8', action: 'RELEASE_FEE', leadId: '9999' });
    expect(measureStatus(hold, [hold, other], null, NOW)).toBe('ACTIVE');
    const release = measure({ id: '11', action: 'RELEASE_FEE', leadId: '1242' });
    expect(measureStatus(hold, [hold, release], null, NOW)).toBe('ENDED');
    const block = measure({ id: '12', action: 'BLOCK_AFFILIATE', streamId: null, streamCode: null });
    expect(measureStatus(hold, [hold, block], null, NOW)).toBe('ENDED');
    expect(measureStatus(block, [hold, block], null, NOW)).toBe('ACTIVE');
  });

  it('measureViews — har qatorga holat', () => {
    const items = [measure({ id: '9', action: 'STOP_STREAM' }), measure({ id: '4' })];
    const views = measureViews(items, overview({ streams: [stream({ status: 'STOPPED' })] }), NOW);
    expect(views.map((item) => item.status)).toEqual(['ACTIVE', 'DONE']);
  });
});

describe('jazo zinasi va banner', () => {
  it('chora yo‘q — 0-qadam, banner «Choralar yo‘q»', () => {
    expect(currentStage([], overview())).toBe(0);
    expect(bannerState([])).toEqual({ kind: 'none' });
  });

  it('qadam: server jazosi (WARNING → 1, HOLD → 2), firibgarlik to‘xtatgan sahifa → 1, blok → 3', () => {
    expect(currentStage([], overview({ sanction: { kind: 'WARNING', since: '2027-01-11T11:05:00.000Z' } }))).toBe(1);
    expect(currentStage([], overview({ sanction: { kind: 'HOLD', since: '2027-01-14T05:41:00.000Z' } }))).toBe(2);
    expect(currentStage([], overview({ streams: [stream({ status: 'STOPPED', stoppedBy: 'FRAUD' })] }))).toBe(1);
    expect(currentStage([view({ action: 'BLOCK_AFFILIATE' })], overview())).toBe(3);
    expect(currentStage([view({ status: 'ENDED' })], overview())).toBe(0);
  });

  it('zinadagi belgilar: haq birinchi chora — faqat 2-qadam; ogohlantirishdan keyin — 1 va 2; blok — hammasi', () => {
    const hold = measure({ id: '7', action: 'HOLD_FEE', leadId: '1242' });
    expect(ladderDone(2, [hold])).toEqual([false, true, false]);
    expect(ladderDone(2, [hold, measure({ id: '4' })])).toEqual([true, true, false]);
    expect(ladderDone(1, [measure({})])).toEqual([true, false, false]);
    expect(ladderDone(3, [measure({ action: 'BLOCK_AFFILIATE' })])).toEqual([true, true, true]);
    expect(ladderDone(0, [measure({ action: 'RELEASE_FEE' })])).toEqual([false, false, false]);
  });

  it('to‘xtatish ogohlantirishdan ustun; blok hammasidan', () => {
    const warn = view({ id: '4', status: 'DONE' });
    const stop = view({ id: '9', action: 'STOP_STREAM', createdAt: '2027-01-14T09:20:00.000Z' });
    expect(bannerState([warn, stop])).toEqual({ kind: 'measure', measure: stop });
    const block = view({ id: '10', action: 'BLOCK_AFFILIATE', streamId: null, streamCode: null });
    expect(bannerState([stop, block])).toEqual({ kind: 'measure', measure: block });
  });

  it('faol chora yo‘q: eng yangisi qo‘yib yuborish — «Tekshiruv tugadi», aks holda umumiy', () => {
    const hold = view({ id: '7', action: 'HOLD_FEE', status: 'ENDED' });
    const release = view({ id: '11', action: 'RELEASE_FEE', status: 'ENDED' });
    expect(bannerState([release, hold])).toEqual({ kind: 'released', measure: release });
    expect(bannerState([view({ status: 'DONE' })])).toEqual({ kind: 'clear' });
  });

  it('oxirgi ogohlantirish — haq zina bo‘yicha (oldin ogohlantirish bor) ushlanganda', () => {
    const hold = view({ id: '7', action: 'HOLD_FEE', leadId: '1049' });
    expect(isFinalWarning(hold, [hold, measure({ id: '4' })])).toBe(true);
    expect(isFinalWarning(hold, [hold])).toBe(false);
    expect(isFinalWarning({ ...hold, status: 'ENDED' }, [hold, measure({ id: '4' })])).toBe(false);
  });

  it('to‘xtatishdan oldingi ogohlantirish — shu sahifa bo‘yicha', () => {
    const warn = measure({ id: '4' });
    const other = measure({ id: '5', streamId: '502', createdAt: '2027-01-13T10:00:00.000Z' });
    const stop = measure({ id: '9', action: 'STOP_STREAM', createdAt: '2027-01-14T09:20:00.000Z' });
    expect(previousWarning([warn, other, stop], stop)?.id).toBe('4');
  });
});

describe('sahifa sifati (server bahosi va foizlari)', () => {
  const rules = DEFAULT_THRESHOLDS;
  it('LOW — chegaradan past: qaysi ko‘rsatkich past (backend sellerQuality ta’rifi)', () => {
    expect(rowQuality(stream({}), rules)).toMatchObject({ state: 'below', validPercent: 53, confirmPercent: 21, validBelow: true, confirmBelow: true });
  });

  it('NOT_RATED, lid yo‘q, to‘xtatilgan, OK', () => {
    const notRated = stream({ leads: 40, validLeads: 34, confirmed: 17, validRate: 85, confirmRate: 50, quality: 'NOT_RATED' });
    expect(rowQuality(notRated, rules)).toMatchObject({ state: 'notRated', leadsToRate: 10, validBelow: false });
    const empty = stream({ leads: 0, validLeads: 0, confirmed: 0, validRate: null, confirmRate: null, quality: 'NOT_RATED' });
    expect(rowQuality(empty, rules).state).toBe('noLeads');
    expect(rowQuality(stream({ status: 'STOPPED', stoppedBy: 'FRAUD' }), rules).state).toBe('stopped');
    expect(rowQuality(stream({ leads: 60, validLeads: 50, confirmed: 20, validRate: 83, confirmRate: 40, quality: 'OK' }), rules).state).toBe('ok');
  });

  it('chegara qiymatida past emas (60% aniq — o‘tadi), yaroqli 0 — tasdiq past', () => {
    const edge = stream({ leads: 50, validLeads: 30, confirmed: 8, validRate: 60, confirmRate: 27, quality: 'OK' });
    expect(rowQuality(edge, rules)).toMatchObject({ validBelow: false, confirmBelow: false, state: 'ok' });
    const zero = stream({ leads: 50, validLeads: 0, confirmed: 0, validRate: 0, confirmRate: null, quality: 'LOW' });
    expect(rowQuality(zero, rules)).toMatchObject({ confirmBelow: true, state: 'below' });
  });

  it('sotilish %, qarordan keyingi davr, chegaralar', () => {
    expect(salesPercent(10, 4)).toBe(71);
    expect(salesPercent(0, 0)).toBeNull();
    expect(sinceDecision('2027-01-07T09:37:00.000Z', 7, NOW)).toBe(false);
    expect(sinceDecision('2027-01-11T11:05:00.000Z', 7, NOW)).toBe(true);
    expect(thresholdsOf({ windowDays: 5, minLeads: 40, validPercent: 65, confirmPercent: 30 }))
      .toEqual({ windowDays: 5, minLeads: 40, validPercent: 65, confirmPercent: 30, feeHoldMaxDays: 30 });
    expect(thresholdsOf(null)).toEqual(DEFAULT_THRESHOLDS);
  });
});

describe('ushlab turilgan haq kartasi', () => {
  const none = { count: 0, amount: 0, items: [] };
  it('faol ushlash → server ro‘yxati; bo‘lmasa tarixdagi oxirgi qaror; bo‘lmasa 0', () => {
    const held = { count: 1, amount: 32_500, items: [{ leadId: '1242', streamCode: 'b6n3xs', amount: 32_500, since: '2027-01-14T05:41:00.000Z', reason: 'O‘z buyurtmasi' }] };
    expect(feeCardState(held, [])).toMatchObject({ kind: 'held', count: 1, amount: 32_500 });
    const hold = view({ id: '7', action: 'HOLD_FEE', leadId: '1242', status: 'ENDED' });
    const release = view({ id: '11', action: 'RELEASE_FEE', leadId: '1242', status: 'ENDED' });
    expect(feeCardState(none, [release, hold])).toMatchObject({ kind: 'decided', via: 'RELEASE' });
    const block = view({ id: '12', action: 'BLOCK_AFFILIATE' });
    expect(feeCardState(none, [block, hold])).toMatchObject({ kind: 'decided', via: 'BLOCK' });
    expect(feeCardState(none, [block])).toEqual({ kind: 'none' });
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
