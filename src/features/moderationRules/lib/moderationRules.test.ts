import { describe, expect, it } from 'vitest';
import type { BannedItem, CheckItem, ListAuditEntry } from '../model/moderationRulesTypes';
import {
  approvedChecklist,
  auditChange,
  auditReason,
  bannedAuthors,
  bannedChanges,
  bannedCreateBody,
  bannedDraftOf,
  bannedDraftValid,
  checkChanges,
  checkCreateBody,
  checkDraftOf,
  checklistProgress,
  emptyBannedDraft,
  extraSellerChecks,
  listStamp,
  moderationChecklist,
} from './moderationRules';

// Tarjima o'rnida — kalit va parametrlar (matn emas, mantiq tekshiriladi).
const t = (key: string, params?: Record<string, string | number>) => (params ? `${key}|${Object.values(params).join(',')}` : key);

const banned = (patch: Partial<BannedItem>): BannedItem => ({
  id: '1', name: 'Tamaki', reason: 'Reklamasi taqiqlangan', sourceDocument: 'Qonun', categoryId: null, categoryName: null,
  isDeleted: false, deletedAt: null, createdAt: '2026-12-01T04:00:00Z', updatedAt: '2026-12-01T04:00:00Z',
  ...patch,
});

const check = (patch: Partial<CheckItem>): CheckItem => ({
  id: '2', code: null, title: 'Davolash va’dasi yo‘q', description: 'Reklamada va sahifada', scope: 'ALL', sortOrder: 1,
  createdAt: '2026-12-01T04:00:00Z', updatedAt: '2026-12-01T04:00:00Z',
  ...patch,
});

const SYSTEM = check({ id: '1', code: 'NOT_MEDICINE', title: '«Dori vositasi emas» yozuvi bor', scope: 'BAD', sortOrder: 0 });
const CHECKS = [check({ id: '3', title: 'Sharhlar yo‘q', sortOrder: 2 }), SYSTEM, check({})];

describe('moderatsiya «Tekshiruv» bandlari (server ro‘yxati)', () => {
  it('tartib: taqiq → ALL bandlar (sortOrder) → sertifikat → BAD bandlar → muddat', () => {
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

  it('server ro‘yxati bo‘sh — faqat sahifa bandlari, tanada bo‘sh massiv', () => {
    const items = moderationChecklist({}, [], t);
    expect(items.map((item) => item.key)).toEqual(['banned', 'certificate', 'expiry']);
    expect(approvedChecklist(items, { banned: true, certificate: true })).toEqual([]);
  });
});

describe('forma: sababsiz saqlab bo‘lmaydi (TC6)', () => {
  it('nom, asos va sabab majburiy; bo‘shliqlar hisobga olinmaydi; chegaralar backenddagidek', () => {
    const draft = { ...emptyBannedDraft(), name: 'Tamaki', sourceDocument: 'Qonun' };
    expect(bannedDraftValid(draft)).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: '   ' })).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: 'Reklamasi taqiqlangan' })).toBe(true);
    expect(bannedDraftValid({ ...draft, reason: 'x'.repeat(1001) })).toBe(false);
    expect(bannedDraftValid({ ...draft, reason: 'x', sourceDocument: 'x'.repeat(501) })).toBe(false);
  });

  it('qo‘shish tanasi: «Qamrov va misollar» yuborilmaydi, toifa tanlanmasa — yo‘q', () => {
    const body = bannedCreateBody({ name: ' Tamaki ', examples: 'vape', sourceDocument: 'Qonun', categoryId: '', reason: ' Taqiq ' });
    expect(body).toEqual({ name: 'Tamaki', reason: 'Taqiq', sourceDocument: 'Qonun' });
    expect(bannedCreateBody({ ...emptyBannedDraft(), name: 'A', sourceDocument: 'B', reason: 'C', categoryId: '14' })).toHaveProperty('categoryId', '14');
  });

  it('tahrir: faqat o‘zgargan maydonlar; toifani olib tashlash — null', () => {
    const item = banned({ categoryId: '14' });
    expect(bannedChanges(item, bannedDraftOf(item))).toEqual({});
    expect(bannedChanges(item, { ...bannedDraftOf(item), categoryId: '' })).toEqual({ categoryId: null });
    expect(bannedChanges(item, { ...bannedDraftOf(item), reason: 'Yangi sabab' })).toEqual({ reason: 'Yangi sabab' });
  });

  it('tekshiruv bandi: tizim bandida doira yuborilmaydi; bo‘sh izoh — null', () => {
    expect(checkCreateBody({ title: ' A ', description: '  ', scope: 'BAD' })).toEqual({ title: 'A', scope: 'BAD' });
    expect(checkChanges(SYSTEM, { ...checkDraftOf(SYSTEM), scope: 'ALL' })).toEqual({});
    expect(checkChanges(check({}), { ...checkDraftOf(check({})), scope: 'BAD', description: '' })).toEqual({ scope: 'BAD', description: null });
  });
});

describe('audit qatori (kriteriy 2, kriteriy 3)', () => {
  const entry = (patch: Partial<ListAuditEntry>): ListAuditEntry => ({ id: '1', at: '2026-12-19T04:12:00Z', actorName: 'Nodira Karimova', action: 'moderation.banned.create', entityType: 'BannedItem', entityId: '5', meta: {}, ...patch });

  it('amal tarjimasi va nom; noma’lum amal — o‘zicha', () => {
    expect(auditChange(entry({ meta: { name: 'Tamaki', reason: 'Qonun' } }), t)).toBe('bn.audit.bannedCreate|Tamaki');
    expect(auditChange(entry({ action: 'moderation.checklist.delete', meta: { title: 'Sharhlar' } }), t)).toBe('bn.audit.ruleDelete|Sharhlar');
    expect(auditChange(entry({ action: 'x.y', meta: { name: 'A' } }), t)).toBe('x.y: A');
  });

  it('sabab: qo‘shishda `reason`, tahrirda o‘zgargan `changes.reason`, o‘chirishda yo‘q', () => {
    expect(auditReason(entry({ meta: { reason: 'Qonun' } }))).toBe('Qonun');
    expect(auditReason(entry({ action: 'moderation.banned.update', meta: { name: 'A', changes: { reason: 'Yangi' } } }))).toBe('Yangi');
    expect(auditReason(entry({ action: 'moderation.banned.delete', meta: { name: 'A' } }))).toBe('—');
  });

  it('qora ro‘yxatdan chiqarish — niqoblangan telefon (server `meta.phone`)', () => {
    const text = auditChange(entry({ action: 'lead.blacklist.release', entityType: 'Lead', meta: { phone: '****0123', reason: 'Xato' } }), t);
    expect(text).toBe('bn.audit.blacklistRelease|****0123');
  });

  it('«Qo‘shgan»: yozuv id → qo‘shgan admin (faqat `create` yozuvi)', () => {
    const authors = bannedAuthors([entry({}), entry({ id: '2', action: 'moderation.banned.update', actorName: 'Boshqa' })]);
    expect([...authors]).toEqual([['5', 'Nodira Karimova']]);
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
