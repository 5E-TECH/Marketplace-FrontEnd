import { describe, expect, it } from 'vitest';
import type { EvaluationTemplate, QuotaRow, TemplateDraftCriterion } from '../model/evaluationTypes';
import {
  commentValid,
  criterionError,
  currentWeek,
  draftChanged,
  draftFromTemplate,
  formTotal,
  isMonday,
  percentOf,
  quotaState,
  scoreErrors,
  scoreTone,
  sortQuotaRows,
  templateBody,
  templateError,
  weekEndOf,
  weekStart,
} from './evaluationRules';

/** FE-64 (TEL-12): kvota haftasi, ball va foiz, kvota holati, baho formasi va varaqa tekshiruvi. */

const template: EvaluationTemplate = {
  version: 3,
  criteria: [
    { id: 'c1', title: 'Salomlashish', description: null, maxScore: 40 },
    { id: 'c2', title: 'Tasdiqlash', description: 'Narx va manzil', maxScore: 60 },
  ],
  maxTotal: 100,
  weeklyQuota: 5,
  updatedAt: null,
  updatedByName: null,
};

const row = (operatorId: string, operatorName: string, evaluated: number): QuotaRow => ({ operatorId, operatorName, evaluated, averagePercent: null, lastEvaluatedAt: null });
const item = (title: string, maxScore: number | null, id: string | null = null): TemplateDraftCriterion => ({ key: title, id, title, description: '', maxScore });

describe('FE-64: kvota haftasi (dushanba–yakshanba, Toshkent)', () => {
  it('hafta dushanbasi va oxiri', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
    expect(weekEndOf('2026-12-28')).toBe('2027-01-03');
    expect(isMonday('2026-12-14')).toBe(true);
    expect(isMonday('2026-12-15')).toBe(false);
    expect(isMonday('14.12.2026')).toBe(false);
  });

  it('joriy hafta Toshkent vaqti bo‘yicha: yakshanba 23:30 — o‘sha hafta, dushanba 00:10 — yangisi', () => {
    expect(currentWeek(Date.parse('2026-12-20T23:30:00+05:00'))).toBe('2026-12-14');
    expect(currentWeek(Date.parse('2026-12-21T00:10:00+05:00'))).toBe('2026-12-21');
  });

  it('TC4: kvota holati — bajarildi, yana N ta (joriy hafta), bajarilmadi (o‘tgan hafta)', () => {
    const now = Date.parse('2026-12-16T12:00:00+05:00');
    expect(quotaState(5, 5, '2026-12-14', now)).toBe('met');
    expect(quotaState(6, 5, '2026-12-07', now)).toBe('met');
    expect(quotaState(4, 5, '2026-12-14', now)).toBe('behind');
    expect(quotaState(4, 5, '2026-12-07', now)).toBe('missed');
  });

  it('kvota ro‘yxati: yetmaganlar tepada (kami oldin), keyin bajarganlar; teng — ism bo‘yicha', () => {
    const sorted = sortQuotaRows([row('1', 'Sabina X.', 6), row('2', 'Umida S.', 1), row('3', 'Lola A.', 0), row('4', 'Dilnoza R.', 2), row('5', 'Azamat B.', 5), row('6', 'Feruza Y.', 0)], 5);
    expect(sorted.map((entry) => entry.operatorName)).toEqual(['Feruza Y.', 'Lola A.', 'Umida S.', 'Dilnoza R.', 'Azamat B.', 'Sabina X.']);
  });
});

describe('FE-64: ball, foiz va baho formasi', () => {
  it('foiz va rang: 85+ yaxshi, 60–84 o‘rtacha, past', () => {
    expect(percentOf(86, 100)).toBe(86);
    expect(percentOf(17, 20)).toBe(85);
    expect(percentOf(5, 0)).toBe(0);
    expect(scoreTone(85)).toBe('success');
    expect(scoreTone(84)).toBe('warning');
    expect(scoreTone(60)).toBe('warning');
    expect(scoreTone(59)).toBe('danger');
  });

  it('har mezonga ball: kiritilmagan, kasr, manfiy va maksimumdan katta — xato', () => {
    expect(scoreErrors(template.criteria, { c1: null, c2: 30 })).toEqual({ c1: 'required' });
    expect(scoreErrors(template.criteria, { c1: 41, c2: 2.5 })).toEqual({ c1: 'range', c2: 'range' });
    expect(scoreErrors(template.criteria, { c1: -1, c2: 60 })).toEqual({ c1: 'range' });
    expect(scoreErrors(template.criteria, { c1: 0, c2: 60 })).toEqual({});
    expect(formTotal(template.criteria, { c1: 35, c2: null })).toBe(35);
  });

  it('izoh majburiy: 3–1000 belgi (bo‘shliqsiz)', () => {
    expect(commentValid('  ok ')).toBe(false);
    expect(commentValid('Yaxshi')).toBe(true);
    expect(commentValid('x'.repeat(1001))).toBe(false);
  });
});

describe('FE-64: varaqa muharriri', () => {
  it('mezon xatolari: nom bo‘sh, qisqa, takror (katta-kichik harfsiz), ball 1–100 butun', () => {
    expect(criterionError([item('', 10)], 0)).toBe('titleRequired');
    expect(criterionError([item('A', 10)], 0)).toBe('titleLength');
    expect(criterionError([item('Manzil', 10), item('manzil ', 10)], 1)).toBe('titleDuplicate');
    expect(criterionError([item('Manzil', 10), item('manzil', 10)], 0)).toBeNull();
    expect(criterionError([item('Manzil', 0)], 0)).toBe('scoreRange');
    expect(criterionError([item('Manzil', 12.5)], 0)).toBe('scoreRange');
    expect(criterionError([item('Manzil', null)], 0)).toBe('scoreRange');
  });

  it('varaqa: 1–15 mezon, yig‘indi 100', () => {
    expect(templateError([])).toBe('count');
    expect(templateError([item('Salomlashish', 40), item('Tasdiqlash', 55)])).toBe('total');
    expect(templateError([item('Salomlashish', 40), item('', 60)])).toBe('criteria');
    expect(templateError([item('Salomlashish', 40), item('Tasdiqlash', 60)])).toBeNull();
    expect(templateError(Array.from({ length: 16 }, (_, index) => item(`Mezon ${index.toString()}`, 5)))).toBe('count');
  });

  it('PUT tanasi: yangi mezonda id yo‘q, bo‘sh izoh yuborilmaydi; o‘zgarish tartibni ham sezadi', () => {
    const draft = draftFromTemplate(template);
    expect(draftChanged(template, draft)).toBe(false);
    expect(draftChanged(template, [draft[1], draft[0]])).toBe(true);
    const body = templateBody(3, [{ ...draft[0], maxScore: 30 }, draft[1], item('  Yangi mezon ', 10)]);
    expect(body).toEqual({
      version: 3,
      criteria: [
        { id: 'c1', title: 'Salomlashish', maxScore: 30 },
        { id: 'c2', title: 'Tasdiqlash', description: 'Narx va manzil', maxScore: 60 },
        { title: 'Yangi mezon', maxScore: 10 },
      ],
    });
  });
});
