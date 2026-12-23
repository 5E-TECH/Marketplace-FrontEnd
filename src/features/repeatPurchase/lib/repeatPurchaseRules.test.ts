import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_LIMITS,
  campaignFormErrors,
  consentPhone,
  emptyCampaignForm,
  parsePercent,
  rate,
  sameCampaignInput,
  sharePeriodOf,
  sharePeriodRange,
  tashkentInstant,
  toCampaignInput,
} from './repeatPurchaseRules';
import { channelsText, percentNumber, percentText, segmentParts } from './repeatText';
import type { CampaignForm } from '../model/repeatPurchaseTypes';

/** FE-83: takroriy xarid qoidalari — taklif DTO chegaralari (docs/api-taklif/fe-83-takroriy-xarid.md §2.1) va davr. */
const NOW = Date.parse('2026-12-23T10:00:00+05:00');
const t = (key: string, params?: Record<string, string | number>) => (params ? `${key}:${JSON.stringify(params)}` : key);

const valid = (patch: Partial<CampaignForm> = {}): CampaignForm => ({ ...emptyCampaignForm(), name: 'Quloqchin — qishki', productId: '4', ...patch });

describe('kampaniya formasi', () => {
  it('sukut: shu tovar, 14 kun buyurtmasiz, SMS, muddat — sozlamadan (yo‘q bo‘lsa 72 soat), hozir', () => {
    expect(emptyCampaignForm()).toMatchObject({ source: 'SAME_PRODUCT', idleDays: '14', channels: ['SMS'], offerTtlHours: '72', when: 'now' });
    expect(emptyCampaignForm({ offerTtlHours: 48 }).offerTtlHours).toBe('48');
  });

  it('xatolar: nom 3–80, tovar, kategoriya (faqat CATEGORY), sana oralig‘i, kunlar ≤ 365, kanal, muddat 24–168', () => {
    expect(campaignFormErrors(valid(), NOW)).toEqual([]);
    expect(campaignFormErrors(valid({ name: ' ab ' }), NOW)).toEqual(['name']);
    expect(campaignFormErrors(valid({ name: 'x'.repeat(CAMPAIGN_LIMITS.nameMax + 1) }), NOW)).toEqual(['name']);
    expect(campaignFormErrors(valid({ productId: '' }), NOW)).toEqual(['productId']);
    expect(campaignFormErrors(valid({ source: 'CATEGORY' }), NOW)).toEqual(['categoryId']);
    expect(campaignFormErrors(valid({ source: 'CATEGORY', categoryId: '12' }), NOW)).toEqual([]);
    expect(campaignFormErrors(valid({ deliveredFrom: '2026-12-10', deliveredTo: '2026-12-01' }), NOW)).toEqual(['range']);
    expect(campaignFormErrors(valid({ idleDays: '366' }), NOW)).toEqual(['idleDays']);
    expect(campaignFormErrors(valid({ idleDays: '' }), NOW)).toEqual([]);
    expect(campaignFormErrors(valid({ channels: [] }), NOW)).toEqual(['channels']);
    expect(campaignFormErrors(valid({ offerTtlHours: '23' }), NOW)).toEqual(['offerTtlHours']);
    expect(campaignFormErrors(valid({ offerTtlHours: '169' }), NOW)).toEqual(['offerTtlHours']);
  });

  it('rejalashtirish: o‘tmish va 30 kundan keyingi vaqt — xato; Toshkent vaqti ISO ga', () => {
    expect(tashkentInstant('2027-01-15', '10:00')).toBe('2027-01-15T05:00:00.000Z');
    expect(tashkentInstant('2027-01-15', '25:00')).toBeNull();
    expect(campaignFormErrors(valid({ when: 'later', sendDay: '2026-12-23', sendTime: '09:30' }), NOW)).toEqual(['sendAt']);
    expect(campaignFormErrors(valid({ when: 'later', sendDay: '2026-12-24', sendTime: '10:00' }), NOW)).toEqual([]);
    expect(campaignFormErrors(valid({ when: 'later', sendDay: '2027-01-23', sendTime: '10:00' }), NOW)).toEqual(['sendAt']);
    expect(campaignFormErrors(valid({ when: 'later', sendDay: '', sendTime: '10:00' }), NOW)).toEqual(['sendAt']);
  });

  it('so‘rov tanasi: bo‘sh shartlar yuborilmaydi, kanallar tartiblangan, hozir — sendAt null', () => {
    expect(toCampaignInput(valid({ channels: ['TELEGRAM', 'SMS'] }))).toEqual({
      productId: '4', segment: { source: 'SAME_PRODUCT', idleDays: 14 }, channels: ['SMS', 'TELEGRAM'], offerTtlHours: 72, sendAt: null,
    });
    const input = toCampaignInput(valid({
      source: 'CATEGORY', categoryId: '12', deliveredFrom: '2026-10-01', deliveredTo: '2026-12-01', idleDays: '0', offerTtlHours: '168',
      when: 'later', sendDay: '2026-12-24', sendTime: '10:00',
    }));
    expect(input).toEqual({
      productId: '4', segment: { source: 'CATEGORY', categoryId: '12', deliveredFrom: '2026-10-01', deliveredTo: '2026-12-01', idleDays: 0 },
      channels: ['SMS'], offerTtlHours: 168, sendAt: '2026-12-24T05:00:00.000Z',
    });
    // Kategoriya tanlangan, keyin «shu tovar» ga qaytilgan — kategoriya yuborilmaydi (backend 400 beradi).
    expect(toCampaignInput(valid({ categoryId: '12', idleDays: '' })).segment).toEqual({ source: 'SAME_PRODUCT' });
    expect(sameCampaignInput(toCampaignInput(valid()), toCampaignInput(valid({ name: 'boshqa nom' })))).toBe(true);
    expect(sameCampaignInput(toCampaignInput(valid()), toCampaignInput(valid({ idleDays: '30' })))).toBe(false);
  });
});

describe('ko‘rinish yordamchilari', () => {
  it('konversiya foizi: bo‘luvchi 0 — null', () => {
    expect(rate(97, 268)).toBe(36);
    expect(rate(0, 0)).toBeNull();
  });

  it('foiz: vergul (uz, ru) va nuqta (en), ko‘pi bilan 2 xona', () => {
    expect(percentText(3, 'uz')).toBe('3%');
    expect(percentText(2.5, 'ru')).toBe('2,5%');
    expect(percentNumber(2.25, 'en')).toBe('2.25');
  });

  it('ulush foizi kiritish: 0..99,99, 2 xona, vergul ham', () => {
    expect(parsePercent('3')).toBe(3);
    expect(parsePercent(' 2,5 ')).toBe(2.5);
    expect(parsePercent('0')).toBe(0);
    expect(parsePercent('99.99')).toBe(99.99);
    expect(parsePercent('100')).toBeNull();
    expect(parsePercent('1.234')).toBeNull();
    expect(parsePercent('-1')).toBeNull();
    expect(parsePercent('')).toBeNull();
  });

  it('segment matni va kanallar', () => {
    expect(segmentParts({ source: 'SAME_PRODUCT', idleDays: 14 }, () => undefined, t)).toEqual(['rp.seg.SAME_PRODUCT', 'rp.seg.idle:{"days":14}']);
    expect(segmentParts({ source: 'CATEGORY', categoryId: '12', deliveredFrom: '2026-10-01' }, () => 'Elektronika', t))
      .toEqual(['rp.seg.category:{"name":"Elektronika"}', 'rp.seg.from:{"from":"01.10.2026"}']);
    expect(channelsText(['SMS', 'TELEGRAM'], t)).toBe('rp.channel.SMS, rp.channel.TELEGRAM');
  });

  it('mijoz telefoni → +998XXXXXXXXX (BE-108 formati)', () => {
    expect(consentPhone('90 123 45 67')).toBe('+998901234567');
    expect(consentPhone('998901234567')).toBe('+998901234567');
    expect(consentPhone('9012345')).toBeNull();
  });
});

describe('sotuvchi davri (Toshkent kuni, ikkala chegara kiradi)', () => {
  it('hamma vaqt — chegarasiz; shu oy, o‘tgan oy, 30 kun', () => {
    expect(sharePeriodRange('all', NOW)).toEqual({});
    expect(sharePeriodRange('month', NOW)).toEqual({ from: '2026-12-01', to: '2026-12-23' });
    expect(sharePeriodRange('prevMonth', NOW)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(sharePeriodRange('days30', NOW)).toEqual({ from: '2026-11-24', to: '2026-12-23' });
    expect(sharePeriodRange('prevMonth', Date.parse('2027-01-05T09:00:00+05:00'))).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    // Toshkentda yangi kun 19:00 UTC da boshlanadi.
    expect(sharePeriodRange('month', Date.parse('2026-12-31T19:30:00Z'))).toEqual({ from: '2027-01-01', to: '2027-01-01' });
  });

  it('?davr= qiymati: noma‘lum — hamma vaqt', () => {
    expect(sharePeriodOf('month')).toBe('month');
    expect(sharePeriodOf('year')).toBe('all');
    expect(sharePeriodOf(null)).toBe('all');
  });
});
