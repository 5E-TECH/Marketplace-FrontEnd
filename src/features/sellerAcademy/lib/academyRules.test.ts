import { describe, expect, it } from 'vitest';
import type { AcademyCourse, AcademyProgress } from '../model/academyTypes';
import {
  academySummary,
  answersBody,
  badgeMissing,
  canAttempt,
  courseState,
  defaultStep,
  durationText,
  lessonsPercent,
  nextStep,
  percentText,
  stepOf,
  unansweredCount,
  withProgress,
} from './academyRules';

/** FE-60: akademiya qoidalari — kurs holati, qadam, test tanasi, belgi uchun qolgan narsa. */
const progress = (patch: Partial<AcademyProgress> = {}): AcademyProgress => ({
  lessonsTotal: 3, lessonsViewed: 0, bestScorePercent: null, testPassed: false, passPercent: 80, attemptsLeftToday: 5, badge: null, ...patch,
});

const badge = { courseId: '1', courseTitle: 'Elchi’da birinchi savdo', scorePercent: 100, awardedAt: '2026-12-10T10:15:00.000Z' };

const course = (patch: Partial<AcademyCourse> = {}): AcademyCourse => ({
  id: '1',
  title: 'Elchi’da birinchi savdo',
  description: '',
  questionCount: 2,
  progress: progress(),
  lessons: [
    { id: '11', title: '1-dars', description: '', videoUrl: 'https://media.elchi.test/a.mp4', mimeType: 'video/mp4', durationSec: 440, position: 0, viewed: false },
    { id: '12', title: '2-dars', description: '', videoUrl: 'https://media.elchi.test/b.mp4', mimeType: 'video/mp4', durationSec: null, position: 1, viewed: false },
  ],
  questions: [
    { id: '101', text: 'Savol 1', options: ['A', 'B', 'C'] },
    { id: '102', text: 'Savol 2', options: ['A', 'B'] },
  ],
  ...patch,
});

describe('FE-60: kurs holati (№89)', () => {
  it('boshlanmagan → jarayonda (dars ko‘rildi yoki test topshirildi) → tugatilgan (belgi)', () => {
    expect(courseState(progress())).toBe('notStarted');
    expect(courseState(progress({ lessonsViewed: 1 }))).toBe('inProgress');
    expect(courseState(progress({ bestScorePercent: 50 }))).toBe('inProgress');
    // O'tgan test, lekin darslar qolgan — belgi yo'q, jarayonda.
    expect(courseState(progress({ bestScorePercent: 100, testPassed: true }))).toBe('inProgress');
    expect(courseState(progress({ lessonsViewed: 3, bestScorePercent: 100, testPassed: true, badge }))).toBe('done');
  });

  it('progress: ko‘rilgan darslar ulushi pastga yaxlitlanadi, darssiz — 0; belgi uchun qolganlar', () => {
    expect(lessonsPercent(progress({ lessonsViewed: 1 }))).toBe(33);
    expect(lessonsPercent(progress({ lessonsViewed: 3 }))).toBe(100);
    expect(lessonsPercent(progress({ lessonsTotal: 0 }))).toBe(0);
    expect(badgeMissing(progress({ lessonsViewed: 1 }))).toEqual({ lessonsLeft: 2, testNeeded: true });
    expect(badgeMissing(progress({ lessonsViewed: 3, testPassed: true }))).toEqual({ lessonsLeft: 0, testNeeded: false });
  });

  it('kunlik urinish: null — cheksiz, 0 — tugagan', () => {
    expect(canAttempt(progress({ attemptsLeftToday: null }))).toBe(true);
    expect(canAttempt(progress({ attemptsLeftToday: 1 }))).toBe(true);
    expect(canAttempt(progress({ attemptsLeftToday: 0 }))).toBe(false);
  });

  it('sanoq: holat bo‘yicha kurslar soni', () => {
    const list = [course(), course({ id: '2', progress: progress({ lessonsViewed: 1 }) }), course({ id: '3', progress: progress({ badge }) })];
    expect(academySummary(list)).toEqual({ total: 3, notStarted: 1, inProgress: 1, done: 1 });
    expect(academySummary([])).toEqual({ total: 0, notStarted: 0, inProgress: 0, done: 0 });
  });
});

describe('FE-60: dars va test qadami (№90)', () => {
  it('ochilganda — birinchi ko‘rilmagan dars; hammasi ko‘rilgan — test; test ham o‘tilgan — birinchi dars', () => {
    expect(defaultStep(course())).toEqual({ kind: 'lesson', lessonId: '11' });
    const halfViewed = course({ lessons: course().lessons.map((lesson, index) => ({ ...lesson, viewed: index === 0 })) });
    expect(defaultStep(halfViewed)).toEqual({ kind: 'lesson', lessonId: '12' });
    const allViewed = course({ lessons: course().lessons.map((lesson) => ({ ...lesson, viewed: true })) });
    expect(defaultStep(allViewed)).toEqual({ kind: 'test' });
    expect(defaultStep({ ...allViewed, progress: progress({ testPassed: true }) })).toEqual({ kind: 'lesson', lessonId: '11' });
    expect(defaultStep(course({ lessons: [], questions: [] }))).toBeNull();
  });

  it('URL qadami: `?step=test`, `?lesson=<id>`; kursda yo‘q dars — sukut qadam', () => {
    expect(stepOf(course(), null, 'test')).toEqual({ kind: 'test' });
    expect(stepOf(course(), '12', null)).toEqual({ kind: 'lesson', lessonId: '12' });
    expect(stepOf(course(), '99', null)).toEqual({ kind: 'lesson', lessonId: '11' });
    expect(stepOf(course({ questions: [] }), null, 'test')).toEqual({ kind: 'lesson', lessonId: '11' });
  });

  it('keyingi qadam: navbatdagi dars, oxirgisidan keyin — test', () => {
    expect(nextStep(course(), '11')).toEqual({ kind: 'lesson', lessonId: '12' });
    expect(nextStep(course(), '12')).toEqual({ kind: 'test' });
    expect(nextStep(course({ questions: [] }), '12')).toBeNull();
  });

  it('test tanasi: faqat javob berilgan savollar (savollar tartibida), noto‘g‘ri indeks tashlanadi; javobsizlar soni', () => {
    const questions = course().questions;
    expect(answersBody(questions, { '102': 1, '101': 2 })).toEqual({ answers: [{ questionId: '101', optionIndex: 2 }, { questionId: '102', optionIndex: 1 }] });
    expect(answersBody(questions, { '102': 5 })).toEqual({ answers: [] });
    expect(unansweredCount(questions, { '101': 0 })).toBe(1);
    expect(unansweredCount(questions, {})).toBe(2);
  });

  it('ball va davomiylik matni', () => {
    expect(percentText(66.66)).toBe('66.66');
    expect(percentText(80)).toBe('80');
    expect(percentText(87.5)).toBe('87.5');
    expect(durationText(440)).toBe('07:20');
    expect(durationText(3725)).toBe('1:02:05');
    expect(durationText(null)).toBeNull();
    expect(durationText(0)).toBeNull();
  });

  it('server javobi keshga: progress almashadi, ko‘rilgan dars belgilanadi', () => {
    const next = withProgress(course(), progress({ lessonsViewed: 1 }), '11');
    expect(next.progress.lessonsViewed).toBe(1);
    expect(next.lessons.map((lesson) => lesson.viewed)).toEqual([true, false]);
    expect(withProgress(course(), progress({ bestScorePercent: 50 })).lessons.every((lesson) => !lesson.viewed)).toBe(true);
  });
});
