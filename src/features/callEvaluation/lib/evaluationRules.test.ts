import { describe, expect, it } from 'vitest';
import type { QuotaRow, ReviewTemplate, TemplateDraftCriterion } from '../model/evaluationTypes';
import {
  commentValid,
  criterionError,
  criterionKey,
  currentWeek,
  draftFromTemplate,
  emptyQuotaRow,
  operatorLabel,
  quotaStateOf,
  reviewBody,
  reviewTotal,
  scoreErrors,
  scoreText,
  scoreTone,
  sortQuotaRows,
  templateBody,
  templateError,
  weekEndOf,
  weekStart,
  weightShare,
} from './evaluationRules';

/** FE-64 (TEL-12): kvota haftasi, umumiy ball (backend BE-89 formulasi), kvota holati, baho formasi va varaqa tekshiruvi. */

const template: ReviewTemplate = {
  id: '7',
  version: 2,
  criteria: [
    { key: 'greeting', title: 'Salomlashish', weight: 20, maxScore: 5 },
    { key: 'confirm', title: 'Tasdiqlash', weight: 50, maxScore: 10 },
    { key: 'address', title: 'Manzil', weight: 30, maxScore: 5 },
  ],
  totalWeight: 100,
  current: true,
  createdBy: '18',
  createdAt: '2026-12-10T09:00:00.000Z',
};

const row = (operatorId: string, reviews: number, done = reviews >= 5, warning = false): QuotaRow => ({
  operatorId, reviews, required: 5, done, missing: Math.max(0, 5 - reviews), averageScore: null, answeredCalls: 10, warning,
});

const draft = (title: string, weight: number | null = 10, maxScore: number | null = 5, key: string | null = null): TemplateDraftCriterion => ({ uid: title, key, title, weight, maxScore });

describe('FE-64: kvota haftasi (Toshkent, dushanba–yakshanba)', () => {
  it('istalgan kun — o‘sha haftaning dushanbasi; yakshanba oldingi haftada', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekEndOf('2026-12-14')).toBe('2026-12-20');
  });

  it('joriy hafta Toshkent vaqtida: yakshanba 23:30 (UTC 18:30) va dushanba 00:10 (UTC yakshanba 19:10)', () => {
    expect(currentWeek(Date.parse('2026-12-20T18:30:00Z'))).toBe('2026-12-14');
    expect(currentWeek(Date.parse('2026-12-20T19:10:00Z'))).toBe('2026-12-21');
  });
});

describe('FE-64: umumiy ball — Σ(ball / max × og‘irlik) / Σ og‘irlik × 100', () => {
  it('backend misoli: 4/5·20 + 7/10·50 + 5/5·30 = 81; bo‘sh — 0 deb hisoblanadi', () => {
    expect(reviewTotal(template.criteria, { greeting: 4, confirm: 7, address: 5 })).toBe(81);
    expect(reviewTotal(template.criteria, { greeting: 5, confirm: 10, address: 5 })).toBe(100);
    expect(reviewTotal(template.criteria, { greeting: null, confirm: 10, address: 5 })).toBe(80);
  });

  it('og‘irliklar yig‘indisi 100 emas — ulush bo‘yicha, 2 xonagacha', () => {
    const criteria = [{ key: 'a', title: 'A', weight: 1, maxScore: 3 }, { key: 'b', title: 'B', weight: 2, maxScore: 3 }];
    expect(reviewTotal(criteria, { a: 1, b: 3 })).toBe(77.78);
    expect(weightShare(1, 3)).toBe(33.3);
    expect(weightShare(25, 100)).toBe(25);
    expect(scoreText(85.5)).toBe('85.5');
    expect(scoreText(66.666)).toBe('66.67');
  });

  it('rang: 85+ yaxshi, 60–84 o‘rtacha, < 60 past', () => {
    expect(scoreTone(85)).toBe('success');
    expect(scoreTone(84.99)).toBe('warning');
    expect(scoreTone(60)).toBe('warning');
    expect(scoreTone(59.5)).toBe('danger');
  });
});

describe('FE-64: kvota holati va tartib (TC4)', () => {
  it('bajarildi / yetmaydi / hafta tugadi — «Bajarilmadi»', () => {
    expect(quotaStateOf(row('1', 5))).toBe('met');
    expect(quotaStateOf(row('1', 3))).toBe('behind');
    expect(quotaStateOf(row('1', 3, false, true))).toBe('missed');
    expect(emptyQuotaRow('9', 5, true)).toMatchObject({ reviews: 0, missing: 5, done: false, warning: true });
  });

  it('yetmaganlar tepada (kam baholangan oldin), keyin bajarganlar; teng — ism bo‘yicha; ismsiz — #ID', () => {
    const names = new Map([['1', 'Shohruh M.'], ['2', 'Dilnoza R.'], ['3', 'Temur K.'], ['4', 'Aziz B.']]);
    const sorted = sortQuotaRows([row('1', 6), row('2', 2), row('3', 4), row('4', 2)], (id) => operatorLabel(names, id));
    expect(sorted.map((item) => item.operatorId)).toEqual(['4', '2', '3', '1']);
    expect(operatorLabel(names, '99')).toBe('#99');
  });
});

describe('FE-64: baho formasi', () => {
  it('har mezonga 0–max butun son; izoh ixtiyoriy, ≤ 1000', () => {
    expect(scoreErrors(template.criteria, { greeting: null, confirm: 11, address: 2.5 })).toEqual({ greeting: 'required', confirm: 'range', address: 'range' });
    expect(scoreErrors(template.criteria, { greeting: 0, confirm: 10, address: 5 })).toEqual({});
    expect(commentValid('')).toBe(true);
    expect(commentValid('x'.repeat(1000))).toBe(true);
    expect(commentValid('x'.repeat(1001))).toBe(false);
  });

  it('tana: varaqa id si, ballar varaqa tartibida; bo‘sh izoh yuborilmaydi', () => {
    expect(reviewBody(template, { address: 5, greeting: 4, confirm: 7 }, '  ')).toEqual({
      templateId: '7', scores: [{ key: 'greeting', score: 4 }, { key: 'confirm', score: 7 }, { key: 'address', score: 5 }],
    });
    expect(reviewBody(template, { greeting: 4, confirm: 7, address: 5 }, ' Yaxshi ').comment).toBe('Yaxshi');
  });
});

describe('FE-64: varaqa muharriri (admin)', () => {
  it('mezon xatolari: nom 2–120, takror nom, og‘irlik 1–100, eng yuqori ball 1–10', () => {
    expect(criterionError([draft(' ')], 0)).toBe('titleRequired');
    expect(criterionError([draft('A')], 0)).toBe('titleLength');
    expect(criterionError([draft('Salom'), draft('salom ')], 1)).toBe('titleDuplicate');
    expect(criterionError([draft('Salom', 0)], 0)).toBe('weightRange');
    expect(criterionError([draft('Salom', 101)], 0)).toBe('weightRange');
    expect(criterionError([draft('Salom', 10, 11)], 0)).toBe('maxScoreRange');
    expect(criterionError([draft('Salom', 10, null)], 0)).toBe('maxScoreRange');
    expect(criterionError([draft('Salom', 100, 10)], 0)).toBeNull();
  });

  it('varaqa: 1–20 mezon; og‘irliklar yig‘indisi istalgan', () => {
    expect(templateError([])).toBe('count');
    expect(templateError(Array.from({ length: 21 }, (_, index) => draft(`Mezon ${index.toString()}`)))).toBe('count');
    expect(templateError([draft('Salom', 7, 3), draft('Manzil', 1, 1)])).toBeNull();
    expect(templateError([draft('Salom'), draft('M')])).toBe('criteria');
  });

  it('kalit nomdan: lotin, apostrofsiz, kirill → lotin, takror — _2; mavjud kalit saqlanadi', () => {
    expect(criterionKey('Manzil va telefonni tekshirish', new Set())).toBe('manzil_va_telefonni_tekshirish');
    expect(criterionKey('Qo‘shimcha tovar taklifi', new Set())).toBe('qoshimcha_tovar_taklifi');
    expect(criterionKey('Приветствие клиента', new Set())).toBe('privetstvie_klienta');
    expect(criterionKey('5 daqiqada javob', new Set())).toBe('m_5_daqiqada_javob');
    expect(criterionKey('!!!', new Set())).toBe('mezon');
    expect(criterionKey('Salom', new Set(['salom', 'salom_2']))).toBe('salom_3');
    const long = criterionKey('a'.repeat(60), new Set(['a'.repeat(40)]));
    expect(long).toHaveLength(40);
    expect(long.endsWith('_2')).toBe(true);
    expect(/^[a-z][a-z0-9_]{0,39}$/.test(criterionKey('Ёлка ўйин', new Set()))).toBe(true);

    const body = templateBody([...draftFromTemplate(template), draft(' Salomlashish va xayrlashish ', 15, 5)]);
    expect(body.criteria.map((item) => item.key)).toEqual(['greeting', 'confirm', 'address', 'salomlashish_va_xayrlashish']);
    expect(body.criteria[3]).toEqual({ key: 'salomlashish_va_xayrlashish', title: 'Salomlashish va xayrlashish', weight: 15, maxScore: 5 });
  });
});
