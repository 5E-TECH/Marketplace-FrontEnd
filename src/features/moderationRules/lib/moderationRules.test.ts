import { describe, expect, it } from 'vitest';
import type { BannedItem, CheckItem, ListAuditEntry } from '../model/moderationRulesTypes';
import {
  approvedChecklist,
  auditChange,
  auditReason,
  bannedChanges,
  bannedCreateBody,
  bannedDraftOf,
  bannedDraftValid,
  bannedUpdateBody,
  checkChanges,
  checkCreateBody,
  checkDraftOf,
  checkDraftValid,
  checklistProgress,
  checkUpdateBody,
  emptyBannedDraft,
  emptyCheckDraft,
  extraSellerChecks,
  listStamp,
  moderationChecklist,
} from './moderationRules';

// Tarjima o'rnida — kalit va parametrlar (matn emas, mantiq tekshiriladi).
const t = (key: string, params?: Record<string, string | number>) => (params ? `${key}|${Object.values(params).join(',')}` : key);

const banned = (patch: Partial<BannedItem>): BannedItem => ({
  id: '1', name: 'Tamaki', scope: 'Sigaret, vape', basis: 'Qonun', categoryId: null, categoryName: null,
  createdAt: '2026-12-01T04:00:00Z', createdBy: '7', createdByName: 'Nodira K.', updatedAt: '2026-12-01T04:00:00Z',
  ...patch,
});

const check = (patch: Partial<CheckItem>): CheckItem => ({
  id: '2', code: null, title: 'Davolash va’dasi yo‘q', description: 'Reklamada va sahifada', places: ['PRODUCT', 'CREATIVE', 'LANDING'],
  badOnly: false, position: 1, createdAt: '2026-12-01T04:00:00Z', createdByName: 'Nodira K.', updatedAt: '2026-12-01T04:00:00Z',
  ...patch,
});

const SYSTEM = check({ id: '1', code: 'NOT_MEDICINE', title: '«Dori vositasi emas» yozuvi bor', places: ['PRODUCT'], badOnly: true, position: 0 });
const CHECKS = [check({ id: '3', title: 'Sharhlar yo‘q', position: 2 }), SYSTEM, check({})];

describe('moderatsiya «Tekshiruv» bandlari (server ro‘yxati)', () => {
  it('tartib: taqiq → umumiy qoidalar (position) → sertifikat → faqat BAD → muddat', () => {
    const items = moderationChecklist({ isBad: true, expiryTracked: true }, CHECKS, t);
    expect(items.map((item) => item.key)).toEqual(['banned', 'check-2', 'check-3', 'certificate', 'check-1', 'expiry']);
    expect(items.filter((item) => item.serverId).map((item) => item.serverId)).toEqual(['2', '3', '1']);
  });

  it('BAD bandi faqat BAD mahsulotda (o‘z belgisi yoki toifasi) qo‘llanadi', () => {
    const plain = moderationChecklist({ isBad: false }, CHECKS, t);
    expect(plain.find((item) => item.key === 'check-1')).toMatchObject({ applies: false, naHint: 'moderation.rule.notMedicineNa' });
    const byCategory = moderationChecklist({ isBad: false, badByCategory: true }, CHECKS, t);
    expect(byCategory.find((item) => item.key === 'check-1')?.applies).toBe(true);
  });

  it('TC1: hammasi belgilanmaguncha tasdiqlash yopiq; tanaga faqat qo‘llanadigan server bandlari', () => {
    const items = moderationChecklist({ isBad: false }, CHECKS, t);
    const some = { banned: true, 'check-2': true };
    expect(checklistProgress(items, some)).toMatchObject({ complete: false, done: 2, total: 4 });
    const all = { banned: true, 'check-2': true, 'check-3': true, certificate: true, 'check-1': true };
    expect(checklistProgress(items, all)).toMatchObject({ complete: true, done: 4, total: 4 });
    // BAD bandi bu mahsulotga qo'llanmaydi — belgilangan bo'lsa ham yuborilmaydi; sahifa bandlari ham yuborilmaydi.
    expect(approvedChecklist(items, all)).toEqual(['2', '3']);
  });

  it('TC4: server `banned` belgisi — taqiq bandi qizil, tasdiqlash yopiq', () => {
    const items = moderationChecklist({ isBad: false, banned: { id: '7', name: 'Tamaki', reason: 'Qonun', categoryId: '14' } }, CHECKS, t);
    expect(items[0]).toMatchObject({ key: 'banned', blocked: 'bn.check.bannedHit|«Tamaki»' });
    const all = Object.fromEntries(items.map((item) => [item.key, true]));
    expect(checklistProgress(items, all)).toMatchObject({ blocked: true, complete: false });
  });

  it('faqat «Mahsulot» da tekshiriladigan qoidalar (BE-25 `places`) — kreativ va landing qoidalari tushmaydi', () => {
    const items = moderationChecklist({ isBad: false }, [...CHECKS, check({ id: '9', title: 'Kreativda «oldin/keyin» yo‘q', places: ['CREATIVE', 'LANDING'] })], t);
    expect(items.map((item) => item.key)).not.toContain('check-9');
    expect(approvedChecklist(items, Object.fromEntries(items.map((item) => [item.key, true])))).toEqual(['2', '3']);
  });

  it('server ro‘yxati bo‘sh — faqat sahifa bandlari, tanada bo‘sh massiv', () => {
    const items = moderationChecklist({}, [], t);
    expect(items.map((item) => item.key)).toEqual(['banned', 'certificate', 'expiry']);
    expect(approvedChecklist(items, { banned: true, certificate: true })).toEqual([]);
  });
});

describe('forma: sababsiz saqlab bo‘lmaydi (TC6)', () => {
  it('nom, asos va sabab majburiy; bo‘shliqlar hisobga olinmaydi; chegaralar backenddagidek (BE-25)', () => {
    const draft = { ...emptyBannedDraft(), name: 'Tamaki', basis: 'Qonun' };
    expect(bannedDraftValid(draft)).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: '   ' })).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: 'Reklamasi taqiqlangan' })).toBe(true);
    expect(bannedDraftValid({ ...draft, reason: 'x'.repeat(501) })).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: 'x', basis: 'x'.repeat(301) })).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: 'x', scope: 'x'.repeat(501) })).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: 'x', name: 'x'.repeat(201) })).toBe(false);
  });

  it('qo‘shish tanasi: «Qamrov va misollar» (`scope`) va toifa bo‘sh bo‘lsa — yo‘q', () => {
    const body = bannedCreateBody({ name: ' Tamaki ', scope: ' vape ', basis: 'Qonun', categoryId: '', reason: ' Taqiq ' });
    expect(body).toEqual({ name: 'Tamaki', scope: 'vape', basis: 'Qonun', reason: 'Taqiq' });
    expect(bannedCreateBody({ ...emptyBannedDraft(), name: 'A', basis: 'B', reason: 'C', categoryId: '14' })).toEqual({ name: 'A', basis: 'B', categoryId: '14', reason: 'C' });
  });

  it('tahrir: faqat o‘zgargan maydonlar + «O‘zgartirish sababi»; toifa yoki qamrovni olib tashlash — null', () => {
    const item = banned({ categoryId: '14' });
    expect(bannedDraftOf(item).reason).toBe('');
    expect(bannedChanges(item, bannedDraftOf(item))).toEqual({});
    expect(bannedChanges(item, { ...bannedDraftOf(item), categoryId: '', scope: ' ' })).toEqual({ categoryId: null, scope: null });
    // Sabab o'zgarish emas — faqat auditga.
    expect(bannedChanges(item, { ...bannedDraftOf(item), reason: 'Yurist xulosasi' })).toEqual({});
    expect(bannedUpdateBody(item, { ...bannedDraftOf(item), basis: 'Yangi asos', reason: ' Yurist xulosasi ' })).toEqual({ basis: 'Yangi asos', reason: 'Yurist xulosasi' });
  });

  it('qoida: joylar tartibda, kamida bittasi; sabab majburiy; bo‘sh izoh — yo‘q', () => {
    expect(emptyCheckDraft()).toMatchObject({ places: ['PRODUCT'], badOnly: false });
    const draft = { ...emptyCheckDraft(), title: ' A ', description: '  ', places: ['LANDING', 'PRODUCT'] as CheckItem['places'], badOnly: true };
    expect(checkDraftValid(draft)).toBe(false);
    expect(checkDraftValid({ ...draft, reason: 'EQ-10' })).toBe(true);
    expect(checkDraftValid({ ...draft, reason: 'EQ-10', places: [] })).toBe(false);
    expect(checkCreateBody({ ...draft, reason: ' EQ-10 ' })).toEqual({ title: 'A', places: ['PRODUCT', 'LANDING'], badOnly: true, reason: 'EQ-10' });
  });

  it('qoida tahriri: tizim qoidasida `badOnly` yuborilmaydi; joylar o‘zgarsa — tartibda; bo‘sh izoh — null', () => {
    expect(checkChanges(SYSTEM, { ...checkDraftOf(SYSTEM), badOnly: false })).toEqual({});
    expect(checkChanges(SYSTEM, { ...checkDraftOf(SYSTEM), places: ['CREATIVE', 'PRODUCT'] })).toEqual({ places: ['PRODUCT', 'CREATIVE'] });
    const plain = check({});
    expect(checkChanges(plain, { ...checkDraftOf(plain), places: ['LANDING', 'CREATIVE', 'PRODUCT'] })).toEqual({});
    expect(checkChanges(plain, { ...checkDraftOf(plain), badOnly: true, description: '' })).toEqual({ badOnly: true, description: null });
    expect(checkUpdateBody(plain, { ...checkDraftOf(plain), title: 'B', reason: 'Yurist' })).toEqual({ title: 'B', reason: 'Yurist' });
  });

  it('eski BE-64 yozuvi (chegaradan uzun): o‘zgarmagan maydon tahrirni to‘smaydi, o‘zgartirilgani — chegarada', () => {
    // BE-64 nom 255, asos 500, tavsif 2000 belgigacha qabul qilgan; BE-25 PATCH faqat yuborilgan maydonni tekshiradi.
    const item = banned({ name: 'n'.repeat(250), basis: 'b'.repeat(450) });
    const original = bannedDraftOf(item);
    const onlyCategory = { ...original, categoryId: '14', reason: 'Toifa aniqlandi' };
    expect(bannedDraftValid(onlyCategory)).toBe(false);
    expect(bannedDraftValid(onlyCategory, original)).toBe(true);
    expect(bannedUpdateBody(item, onlyCategory)).toEqual({ categoryId: '14', reason: 'Toifa aniqlandi' });
    // Uzun maydonni o'zgartirsa — yangi qiymat chegaraga sig'ishi shart.
    expect(bannedDraftValid({ ...onlyCategory, basis: 'b'.repeat(449) }, original)).toBe(false);
    expect(bannedDraftValid({ ...onlyCategory, basis: 'Qonun' }, original)).toBe(true);
    // Qo'shishda (original yo'q) chegara har doim.
    expect(bannedDraftValid({ ...onlyCategory, basis: 'Qonun' })).toBe(false);

    const rule = check({ description: 'd'.repeat(1500) });
    const ruleOriginal = checkDraftOf(rule);
    const onlyPlaces = { ...ruleOriginal, places: ['PRODUCT'] as CheckItem['places'], reason: 'Faqat mahsulotda' };
    expect(checkDraftValid(onlyPlaces)).toBe(false);
    expect(checkDraftValid(onlyPlaces, ruleOriginal)).toBe(true);
    expect(checkDraftValid({ ...onlyPlaces, description: 'd'.repeat(1499) }, ruleOriginal)).toBe(false);
  });
});

describe('audit qatori (kriteriy 2, kriteriy 3)', () => {
  const entry = (patch: Partial<ListAuditEntry>): ListAuditEntry => ({ id: '1', at: '2026-12-19T04:12:00Z', actorName: 'Nodira Karimova', action: 'moderation.banned.create', entityType: 'BannedItem', entityId: '5', meta: {}, ...patch });

  it('amal tarjimasi va nom (BE-25 `ModerationList` va eski BE-64 yozuvlari); noma’lum amal — o‘zicha', () => {
    expect(auditChange(entry({ meta: { name: 'Tamaki', reason: 'Qonun' } }), t)).toBe('bn.audit.bannedCreate|Tamaki');
    expect(auditChange(entry({ action: 'moderation.checklist.delete', meta: { title: 'Sharhlar' } }), t)).toBe('bn.audit.ruleDelete|Sharhlar');
    expect(auditChange(entry({ action: 'moderation.adRule.update', entityType: 'ModerationList', meta: { title: 'Sharhlar', reason: 'Yurist' } }), t)).toBe('bn.audit.ruleUpdate|Sharhlar');
    expect(auditChange(entry({ action: 'x.y', meta: { name: 'A' } }), t)).toBe('x.y: A');
  });

  it('sabab: BE-25 da har amalda `reason`; eski tahrirda `changes.reason`, eski o‘chirishda yo‘q', () => {
    expect(auditReason(entry({ meta: { reason: 'Qonun' } }))).toBe('Qonun');
    expect(auditReason(entry({ action: 'moderation.banned.delete', entityType: 'ModerationList', meta: { name: 'A', reason: 'Ro‘yxatdan chiqdi' } }))).toBe('Ro‘yxatdan chiqdi');
    expect(auditReason(entry({ action: 'moderation.banned.update', meta: { name: 'A', changes: { reason: 'Yangi' } } }))).toBe('Yangi');
    expect(auditReason(entry({ action: 'moderation.banned.delete', meta: { name: 'A' } }))).toBe('—');
  });

  it('qora ro‘yxatdan chiqarish — niqoblangan telefon (server `meta.phone`)', () => {
    const text = auditChange(entry({ action: 'lead.blacklist.release', entityType: 'Lead', meta: { phone: '****0123', reason: 'Xato' } }), t);
    expect(text).toBe('bn.audit.blacklistRelease|****0123');
  });

  it('vaqt Toshkent bo‘yicha', () => {
    expect(listStamp('2026-12-19T04:12:00Z')).toBe('19.12.2026 09:12');
    expect(listStamp(null)).toBe('—');
  });
});

describe('sotuvchi qoidalari (TC3)', () => {
  it('sahifada bor band takrorlanmaydi, yangisi qo‘shiladi', () => {
    const statics = ['Davolash va’dasi yo‘q', 'BAD bo‘lsa — «Dori vositasi emas» yozuvi bor'];
    const server = [{ title: '«Dori vositasi emas» yozuvi bor' }, { title: 'Kasallikni davolash va’dasi yo‘q' }, { title: 'Oldin/keyin rasmlari yo‘q' }];
    expect(extraSellerChecks(server, statics).map((item) => item.title)).toEqual(['Oldin/keyin rasmlari yo‘q']);
  });
});
