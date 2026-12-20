import { describe, expect, it } from 'vitest';
import type { LegalDocument } from '../../sellerAuth/api/sellerAuthApi';
import type { LegalPublishEntry } from '../model/legalTypes';
import {
  buildVersionRows,
  compareVersions,
  diffSections,
  draftErrorCount,
  draftFromDocument,
  nextVersion,
  parseLegalEntityId,
  scheduledRow,
  summaryKind,
  tashkentInstant,
  toPublishInput,
  validateDraft,
  VERSION_RE,
  type LegalDraft,
} from './legalRules';

const NOW = Date.parse('2026-12-20T10:00:00+05:00');

const offer = (version: string, effectiveAt: string | null, sections = 1): LegalDocument => ({
  type: 'affiliate-offer',
  version,
  effectiveAt,
  summary: [{ term: 'Haq', text: 'Faqat mijoz to‘lagan buyurtma uchun.' }],
  sections: Array.from({ length: sections }, (_, index) => ({ id: `s${index + 1}`, title: `${index + 1}. Bo‘lim`, body: 'Matn' })),
});

const entry = (version: string, publishedAt: string, effectiveAt: string | null = null, fromVersion: string | null = null): LegalPublishEntry => ({
  id: version,
  type: 'affiliate-offer',
  version,
  publishedAt,
  actorId: '1',
  actorName: 'Akmal Sobirov',
  effectiveAt,
  fromVersion,
});

function draft(patch: Partial<LegalDraft> = {}): LegalDraft {
  return {
    ...draftFromDocument('affiliate-offer', offer('1.0', null), ['1.0'], NOW),
    ...patch,
  };
}

describe('versiya raqami', () => {
  it('backend formati: 1.0, 1.1, 2.0.1 — ha; 1.0.0.1, v1, 1. — yo‘q', () => {
    expect(['1', '1.0', '1.10', '2.0.1', '999.999.999'].every((value) => VERSION_RE.test(value))).toBe(true);
    expect(['1.0.0.1', 'v1', '1.', '', '1000.0'].some((value) => VERSION_RE.test(value))).toBe(false);
  });

  it('solishtirish raqam bo‘yicha: 1.10 > 1.9, 1 = 1.0', () => {
    expect(compareVersions('1.10', '1.9')).toBeGreaterThan(0);
    expect(compareVersions('1', '1.0')).toBe(0);
    expect(compareVersions('2.0.1', '2.1')).toBeLessThan(0);
  });

  it('keyingi versiya: yo‘q → 1.0, 1.0 → 1.1, 1.9 → 1.10, 1.999 → 2.0', () => {
    expect(nextVersion([])).toBe('1.0');
    expect(nextVersion(['1.0'])).toBe('1.1');
    expect(nextVersion(['1.2', '1.9', '1.10'])).toBe('1.11');
    expect(nextVersion(['1.999'])).toBe('2.0');
  });

  it('audit entityId: «affiliate-offer@1.1»', () => {
    expect(parseLegalEntityId('affiliate-offer@1.1')).toEqual({ type: 'affiliate-offer', version: '1.1' });
    expect(parseLegalEntityId('affiliate-offer')).toBeNull();
    expect(parseLegalEntityId('@1.1')).toBeNull();
  });
});

describe('qoralama tekshiruvi', () => {
  it('joriy matndan nusxa: keyingi versiya, xulosa va bo‘limlar ko‘chadi — xato yo‘q', () => {
    const value = draft();
    expect(value.version).toBe('1.1');
    expect(draftErrorCount(validateDraft(value, ['1.0'], NOW))).toBe(0);
  });

  it('versiya: bo‘sh, format, takror (server 409), kichik', () => {
    expect(validateDraft(draft({ version: '' }), ['1.0'], NOW).version).toBe('required');
    expect(validateDraft(draft({ version: '1.0.0.1' }), ['1.0'], NOW).version).toBe('format');
    expect(validateDraft(draft({ version: '1.0' }), ['1.0'], NOW).version).toBe('taken');
    expect(validateDraft(draft({ version: '0.9' }), ['1.0'], NOW).version).toBe('lower');
  });

  it('belgilangan vaqt: sanasiz — xato, o‘tgan vaqt — xato, kelajak — to‘g‘ri', () => {
    expect(validateDraft(draft({ later: true }), ['1.0'], NOW).when).toBe('required');
    expect(validateDraft(draft({ later: true, date: '2026-12-20', time: '09:00' }), ['1.0'], NOW).when).toBe('past');
    expect(validateDraft(draft({ later: true, date: '2026-12-21', time: '09:00' }), ['1.0'], NOW).when).toBeUndefined();
  });

  it('matnsiz va xulosasiz versiya e’lon qilinmaydi; bo‘sh qatorlar sanaladi', () => {
    const errors = validateDraft(draft({ summary: [], sections: [{ key: 'b1', id: null, title: '', body: 'x'.repeat(50_001) }] }), ['1.0'], NOW);
    expect(errors.summary).toBe('empty');
    expect(errors.sectionRows.b1).toEqual({ title: 'required', body: 'long' });
    expect(draftErrorCount(errors)).toBe(3);
  });

  it('e’lon tanasi: darhol — effectiveAt yo‘q; belgilangan — Toshkent vaqti ISO da; yangi bo‘limga bo‘sh id beriladi', () => {
    const now = toPublishInput(draft({ version: ' 1.1 ' }));
    expect(now).not.toHaveProperty('effectiveAt');
    expect(now.version).toBe('1.1');
    const later = toPublishInput(draft({
      later: true,
      date: '2026-12-21',
      time: '09:00',
      sections: [
        { key: 'b1', id: 's1', title: ' 1. Umumiy ', body: ' Matn ' },
        { key: 'b2', id: null, title: '2. Yangi', body: 'Matn' },
        { key: 'b3', id: 's1', title: '3. Nusxa', body: 'Matn' },
      ],
    }));
    expect(later.effectiveAt).toBe('2026-12-21T04:00:00.000Z');
    expect(later.sections).toEqual([
      { id: 's1', title: '1. Umumiy', body: 'Matn' },
      { id: 's2', title: '2. Yangi', body: 'Matn' },
      { id: 's3', title: '3. Nusxa', body: 'Matn' },
    ]);
    expect(Object.keys(later).sort()).toEqual(['effectiveAt', 'sections', 'summary', 'version']);
  });

  it('Toshkent vaqti UTC+5', () => {
    expect(tashkentInstant('2027-01-14', '00:00')).toBe('2027-01-13T19:00:00.000Z');
  });
});

describe('farqlar', () => {
  it('xulosa bandi: yangi atama, o‘zgargan matn, bir xil (bo‘shliq va katta harf hisobga olinmaydi)', () => {
    const previous = [{ term: 'Haq', text: 'Faqat to‘langan buyurtma uchun.' }];
    expect(summaryKind({ term: 'Jazolar', text: 'x' }, previous)).toBe('NEW');
    expect(summaryKind({ term: 'haq', text: 'Boshqa matn' }, previous)).toBe('CHANGED');
    expect(summaryKind({ term: ' Haq ', text: 'faqat  to‘langan buyurtma uchun.' }, previous)).toBe('SAME');
  });

  it('bo‘limlar: o‘ng tartibida, olib tashlangani oxirida', () => {
    const left = [{ id: 'a', title: '1. A', body: 'eski' }, { id: 'b', title: '2. B', body: 'b' }];
    const right = [{ id: 'a', title: '1. A', body: 'yangi' }, { id: 'c', title: '3. C', body: 'c' }];
    expect(diffSections(left, right).map((row) => [row.title, row.kind])).toEqual([['1. A', 'CHANGED'], ['3. C', 'NEW'], ['2. B', 'REMOVED']]);
  });
});

describe('versiyalar jadvali (backend: joriy hujjat + audit)', () => {
  it('e’londan keyin: joriy 1.1 «Amalda», seed 1.0 auditda yo‘q — jadvalda faqat 1.1', () => {
    const rows = buildVersionRows({ current: offer('1.1', '2026-12-20T04:00:00.000Z'), entries: [entry('1.1', '2026-12-20T04:00:00.000Z')], versions: null, now: NOW });
    expect(rows.map((row) => [row.version, row.status])).toEqual([['1.1', 'CURRENT']]);
    expect(rows[0].publishedBy).toBe('Akmal Sobirov');
  });

  it('kelajak sana: 1.2 «E’lon qilinadi», joriy 1.1 o‘zgarmaydi; oldingi versiya — 1.1', () => {
    const rows = buildVersionRows({
      current: offer('1.1', '2026-12-20T04:00:00.000Z'),
      entries: [entry('1.2', '2026-12-20T05:00:00.000Z', '2026-12-25T04:00:00.000Z'), entry('1.1', '2026-12-20T04:00:00.000Z')],
      versions: null,
      now: NOW,
    });
    expect(rows.map((row) => [row.version, row.status, row.previous])).toEqual([['1.2', 'SCHEDULED', '1.1'], ['1.1', 'CURRENT', null]]);
    expect(scheduledRow(rows)?.version).toBe('1.2');
  });

  it('bir vaqtga ikki rejalashtirilgan e’lon: yuqorida eng so‘nggi e’lon qilingani (1.4), eng yaqin sana ustun', () => {
    const rows = buildVersionRows({
      current: offer('1.3', '2026-12-20T04:00:00.000Z'),
      entries: [
        entry('1.5', '2026-12-20T07:00:00.000Z', '2026-12-28T04:00:00.000Z'),
        entry('1.4', '2026-12-20T06:00:00.000Z', '2026-12-25T04:00:00.000Z'),
        entry('1.3', '2026-12-20T04:00:00.000Z'),
        entry('1.2', '2026-12-19T05:00:00.000Z', '2026-12-25T04:00:00.000Z'),
      ],
      versions: null,
      now: NOW,
    });
    expect(scheduledRow(rows)?.version).toBe('1.4');
  });

  it('eskirgan versiya: «gacha» — keyingisi kuchga kirgan vaqt; auditdagi fromVersion ustun', () => {
    const rows = buildVersionRows({
      current: offer('1.2', '2026-12-19T04:00:00.000Z'),
      entries: [entry('1.2', '2026-12-19T04:00:00.000Z', null, '1.1'), entry('1.1', '2026-12-18T04:00:00.000Z')],
      versions: null,
      now: NOW,
    });
    expect(rows.map((row) => [row.version, row.status, row.to, row.previous])).toEqual([
      ['1.2', 'CURRENT', null, '1.1'],
      ['1.1', 'OUTDATED', '2026-12-19T04:00:00.000Z', null],
    ]);
  });

  it('matnsiz joriy versiya — «Matn e’lon qilinmagan»', () => {
    const rows = buildVersionRows({ current: offer('1.0', null, 0), entries: [], versions: null, now: NOW });
    expect(rows[0].status).toBe('NO_TEXT');
  });
});
