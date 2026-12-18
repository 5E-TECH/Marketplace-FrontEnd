import { describe, expect, it } from 'vitest';
import type { AdRule, BannedGoods, ListAuditEntry } from '../model/moderationRulesTypes';
import {
  auditChange,
  auditReason,
  bannedDraftChanged,
  bannedDraftOf,
  bannedDraftValid,
  bannedMatches,
  BUILT_IN_AD_RULES,
  categoryChain,
  checklistProgress,
  emptyBannedDraft,
  listStamp,
  moderationChecklist,
} from './moderationRules';

// Tarjima o'rnida — kalit va parametrlar (matn emas, mantiq tekshiriladi).
const t = (key: string, params?: Record<string, string | number>) => (params ? `${key}|${Object.values(params).join(',')}` : key);

const banned = (patch: Partial<BannedGoods>): BannedGoods => ({
  id: '1', name: 'Tamaki', scope: null, basis: 'Qonun', categoryId: null, categoryName: null, createdAt: '2026-12-01T04:00:00Z',
  createdBy: 'U-0007', createdByName: 'Nodira Karimova', updatedAt: null,
  ...patch,
});

const rule = (patch: Partial<AdRule>): AdRule => ({
  id: '9', code: null, title: 'Oldin/keyin rasmlari yo‘q', description: 'Tana o‘zgarishi rasmlari', places: ['PRODUCT'], badOnly: false, position: 5,
  createdAt: '2026-12-01T04:00:00Z', createdByName: 'Nodira Karimova', updatedAt: null,
  ...patch,
});

// 14 «Go‘zallik va salomatlik» → 15 BAD, 16 Kosmetika.
const parents = new Map<string, string | null>([['14', null], ['15', '14'], ['16', '14'], ['12', null]]);

describe('taqiqlangan toifa (TC4)', () => {
  it('toifa zanjiri ota toifagacha boradi, aylanada to‘xtaydi', () => {
    expect(categoryChain('15', parents)).toEqual(['15', '14']);
    expect(categoryChain(null, parents)).toEqual([]);
    expect(categoryChain('a', new Map([['a', 'b'], ['b', 'a']]))).toEqual(['a', 'b']);
  });

  it('ota toifa taqiqlansa ichki toifadagi tovar ham mos keladi; toifasiz band mos kelmaydi', () => {
    const list = [banned({ id: '1', categoryId: '14' }), banned({ id: '2', categoryId: null }), banned({ id: '3', categoryId: '12' })];
    expect(bannedMatches('15', list, parents).map((item) => item.id)).toEqual(['1']);
    expect(bannedMatches('14', list, parents).map((item) => item.id)).toEqual(['1']);
    expect(bannedMatches('99', list, parents)).toEqual([]);
    expect(bannedMatches(null, list, parents)).toEqual([]);
  });
});

describe('moderatsiya tekshiruv ro‘yxati (TC1)', () => {
  it('tartib: taqiq → umumiy qoidalar → sertifikat → faqat BAD → muddat; qo‘shilgan qoida ham band bo‘ladi', () => {
    const items = moderationChecklist({ isBad: true, expiryTracked: true }, { adRules: [...BUILT_IN_AD_RULES, rule({})], bannedHits: [] }, t);
    expect(items.map((item) => item.key)).toEqual(['banned', 'cure', 'reviews', 'discount', 'rule:9', 'certificate', 'notMedicine', 'expiry']);
    expect(items.find((item) => item.key === 'rule:9')?.title).toBe('Oldin/keyin rasmlari yo‘q');
  });

  it('faqat kreativ/sahifa qoidasi mahsulot bandiga kirmaydi; BAD emas — BAD bandi qo‘llanmaydi', () => {
    const items = moderationChecklist({ isBad: false, expiryTracked: false }, { adRules: [...BUILT_IN_AD_RULES, rule({ places: ['CREATIVE'] })], bannedHits: [] }, t);
    expect(items.some((item) => item.key === 'rule:9')).toBe(false);
    expect(items.find((item) => item.key === 'notMedicine')?.applies).toBe(false);
    expect(items.find((item) => item.key === 'expiry')?.applies).toBe(false);
  });

  it('hamma qo‘llanadigan band belgilanmaguncha tasdiqlash yopiq', () => {
    const items = moderationChecklist({ isBad: false }, { adRules: BUILT_IN_AD_RULES, bannedHits: [] }, t);
    const keys = items.filter((item) => item.applies).map((item) => item.key);
    expect(checklistProgress(items, {}).complete).toBe(false);
    const most = Object.fromEntries(keys.slice(1).map((key) => [key, true]));
    expect(checklistProgress(items, most)).toMatchObject({ done: keys.length - 1, total: keys.length, complete: false });
    const all = Object.fromEntries(keys.map((key) => [key, true]));
    expect(checklistProgress(items, all)).toMatchObject({ done: keys.length, complete: true, blocked: false });
  });

  it('taqiqlangan toifa: band bloklanadi, hamma belgilansa ham tasdiqlab bo‘lmaydi (TC4)', () => {
    const items = moderationChecklist({ isBad: false }, { adRules: BUILT_IN_AD_RULES, bannedHits: [banned({ name: 'BAD', categoryId: '14' })] }, t);
    expect(items[0].blocked).toBe('bn.check.bannedHit|«BAD»');
    const all = Object.fromEntries(items.map((item) => [item.key, true]));
    expect(checklistProgress(items, all)).toMatchObject({ blocked: true, complete: false, done: items.filter((item) => item.applies).length - 1 });
  });
});

describe('forma: sababsiz saqlab bo‘lmaydi (TC6)', () => {
  it('nom, asos va sabab majburiy; bo‘shliqlar hisobga olinmaydi', () => {
    const draft = { ...emptyBannedDraft(), name: 'Tamaki', basis: 'Qonun' };
    expect(bannedDraftValid(draft)).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: '   ' })).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: 'Yurist xulosasi' })).toBe(true);
    expect(bannedDraftValid({ ...draft, reason: 'x'.repeat(501) })).toBe(false);
  });

  it('o‘zgarmagan tahrir — saqlanmaydi; toifa o‘zgarishi — o‘zgarish', () => {
    const item = banned({ categoryId: '14' });
    expect(bannedDraftChanged(item, { ...bannedDraftOf(item), reason: 'x' })).toBe(false);
    expect(bannedDraftChanged(item, { ...bannedDraftOf(item), categoryId: '' })).toBe(true);
  });
});

describe('audit qatori (kriteriy 2, savol 25)', () => {
  const entry = (patch: Partial<ListAuditEntry>): ListAuditEntry => ({ id: '1', at: '2026-12-19T04:12:00Z', actorName: 'Nodira Karimova', action: 'moderation.banned.create', meta: {}, ...patch });

  it('amal tarjimasi va nom; noma’lum amal — o‘zicha', () => {
    expect(auditChange(entry({ meta: { name: 'Tamaki', reason: 'Qonun' } }), t)).toBe('bn.audit.bannedCreate|Tamaki');
    expect(auditChange(entry({ action: 'moderation.adRule.delete', meta: { title: 'Sharhlar' } }), t)).toBe('bn.audit.ruleDelete|Sharhlar');
    expect(auditChange(entry({ action: 'x.y', meta: { name: 'A' } }), t)).toBe('x.y: A');
    expect(auditReason(entry({ meta: { reason: 'Qonun' } }))).toBe('Qonun');
    expect(auditReason(entry({}))).toBe('—');
  });

  it('telefon auditda ham faqat oxirgi 4 raqam', () => {
    const text = auditChange(entry({ action: 'fraud.blacklist.add', meta: { type: 'PHONE', value: '+998935550123' } }), t);
    expect(text).toBe('bn.audit.blacklistAdd|****0123');
    expect(text).not.toContain('93555');
    expect(auditChange(entry({ action: 'fraud.blacklist.add', meta: { type: 'IP', value: '185.12.40.7' } }), t)).toBe('bn.audit.blacklistAdd|185.12.40.7');
  });

  it('vaqt Toshkent bo‘yicha', () => {
    expect(listStamp('2026-12-19T04:12:00Z')).toBe('19.12.2026 09:12');
    expect(listStamp(null)).toBe('—');
  });
});
