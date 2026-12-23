import { describe, expect, it } from 'vitest';
import type { AdminAcademyCourseSummary, AdminAcademyLesson, AdminAcademyQuestion } from '../model/adminAcademyTypes';
import {
  addOption,
  courseCounts,
  courseFormErrors,
  createCourseBody,
  createLessonFields,
  createQuestionBody,
  formatDuration,
  formatSize,
  hasQuestionErrors,
  isLastProtected,
  lessonFormErrors,
  lessonFormOf,
  parseDuration,
  parsePosition,
  publishReadiness,
  questionFormErrors,
  questionFormOf,
  removeOption,
  updateCourseBody,
  updateLessonBody,
  updateQuestionBody,
  videoFileProblem,
} from './adminAcademyRules';

const summary = (patch: Partial<AdminAcademyCourseSummary> = {}): AdminAcademyCourseSummary => ({
  id: '1',
  title: 'Kurs',
  description: 'Tavsif',
  status: 'DRAFT',
  position: 1,
  publishedAt: null,
  lessonCount: 0,
  questionCount: 0,
  badgeCount: 0,
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...patch,
});

const lesson: AdminAcademyLesson = {
  id: '11',
  title: '1-dars',
  description: '',
  videoUrl: 'https://media.elchi.test/a.mp4',
  mimeType: 'video/mp4',
  size: 1000,
  durationSec: 440,
  position: 1,
};

const question: AdminAcademyQuestion = { id: '101', text: 'Savol?', options: ['A', 'B', 'C'], correctIndex: 1, position: 2 };

describe('davomiylik va tartib', () => {
  it('«m:ss» va «h:mm:ss» ni soniyaga aylantiradi', () => {
    expect(parseDuration('7:20')).toBe(440);
    expect(parseDuration(' 0:05 ')).toBe(5);
    expect(parseDuration('1:02:03')).toBe(3723);
    expect(parseDuration('125:00')).toBe(7500);
    expect(parseDuration('')).toBeNull();
  });

  it('noto‘g‘ri yoki chegaradan tashqari qiymat — invalid', () => {
    for (const text of ['7', '7:6', '7:60', 'abc', '0:00', '1:60:00', '25:00:00', '-1:00']) expect(parseDuration(text)).toBe('invalid');
    expect(parseDuration('24:00:00')).toBe(86400);
  });

  it('soniyani qaytarib formatlaydi', () => {
    expect(formatDuration(440)).toBe('7:20');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(3723)).toBe('1:02:03');
    expect(parseDuration(formatDuration(3723))).toBe(3723);
  });

  it('hajm — MB (bir xona); 1 MB dan kichigi — KB', () => {
    expect(formatSize(48.2 * 1024 * 1024)).toBe('48.2 MB');
    expect(formatSize(1024 * 1024)).toBe('1.0 MB');
    expect(formatSize(256 * 1024)).toBe('256 KB');
    expect(formatSize(25)).toBe('1 KB');
    expect(formatSize(0)).toBe('0 KB');
  });

  it('tartib raqami 0–10000', () => {
    expect(parsePosition('')).toBeUndefined();
    expect(parsePosition('0')).toBe(0);
    expect(parsePosition('10000')).toBe(10000);
    expect(parsePosition('10001')).toBe('invalid');
    expect(parsePosition('1.5')).toBe('invalid');
    expect(parsePosition('-1')).toBe('invalid');
  });
});

describe('video fayl', () => {
  const MB = 1024 * 1024;
  it('faqat mp4/webm, bo‘sh emas, 500 MB gacha', () => {
    expect(videoFileProblem({ type: 'video/mp4', size: 10 * MB })).toBeNull();
    expect(videoFileProblem({ type: 'video/webm', size: 500 * MB })).toBeNull();
    expect(videoFileProblem({ type: 'video/quicktime', size: MB })).toBe('type');
    expect(videoFileProblem({ type: '', size: MB })).toBe('type');
    expect(videoFileProblem({ type: 'video/mp4', size: 0 })).toBe('empty');
    expect(videoFileProblem({ type: 'video/mp4', size: 500 * MB + 1 })).toBe('size');
  });
});

describe('e’lon va himoya', () => {
  it('e’lon uchun kamida bitta dars va bitta savol kerak', () => {
    expect(publishReadiness({ lessonCount: 0, questionCount: 0 })).toEqual({ lessons: false, questions: false, ready: false });
    expect(publishReadiness({ lessonCount: 1, questionCount: 0 }).ready).toBe(false);
    expect(publishReadiness({ lessonCount: 2, questionCount: 3 }).ready).toBe(true);
  });

  it('faqat e’lon qilingan kursning oxirgisi himoyalangan', () => {
    expect(isLastProtected({ status: 'PUBLISHED' }, 1)).toBe(true);
    expect(isLastProtected({ status: 'PUBLISHED' }, 2)).toBe(false);
    expect(isLastProtected({ status: 'DRAFT' }, 1)).toBe(false);
  });

  it('holat kartalari sanog‘i', () => {
    const counts = courseCounts([summary({ status: 'PUBLISHED', badgeCount: 3 }), summary({ id: '2' }), summary({ id: '3', status: 'PUBLISHED', badgeCount: 1 })]);
    expect(counts).toEqual({ ALL: 3, PUBLISHED: 2, DRAFT: 1, badges: 4 });
  });
});

describe('kurs formasi', () => {
  it('nom majburiy, chegaralar backend bilan bir xil', () => {
    expect(courseFormErrors({ title: '  ', description: '', position: '' })).toEqual({ title: 'required' });
    expect(courseFormErrors({ title: 'x'.repeat(201), description: 'y'.repeat(5001), position: 'a' })).toEqual({
      title: 'tooLong',
      description: 'tooLong',
      position: 'invalid',
    });
    expect(courseFormErrors({ title: 'x'.repeat(200), description: '', position: '3' })).toEqual({});
  });

  it('yangi kurs tanasida bo‘sh maydon yuborilmaydi', () => {
    expect(createCourseBody({ title: ' Kurs ', description: ' ', position: '' })).toEqual({ title: 'Kurs' });
    expect(createCourseBody({ title: 'Kurs', description: 'T', position: '4' })).toEqual({ title: 'Kurs', description: 'T', position: 4 });
  });

  it('tahrirda faqat o‘zgargan maydonlar', () => {
    const course = summary();
    expect(updateCourseBody(course, { title: 'Kurs', description: 'Tavsif', position: '1' })).toEqual({});
    expect(updateCourseBody(course, { title: 'Yangi', description: '', position: '' })).toEqual({ title: 'Yangi', description: '' });
    expect(updateCourseBody(course, { title: 'Kurs', description: 'Tavsif', position: '7' })).toEqual({ position: 7 });
  });
});

describe('dars formasi', () => {
  it('mavjud darsdan forma', () => {
    expect(lessonFormOf(lesson)).toEqual({ title: '1-dars', description: '', duration: '7:20', position: '1' });
    expect(lessonFormOf()).toEqual({ title: '', description: '', duration: '', position: '' });
  });

  it('yangi darsda davomiylik va tartib ixtiyoriy', () => {
    expect(lessonFormErrors({ title: 'D', description: '', duration: '', position: '' })).toEqual({});
    expect(lessonFormErrors({ title: '', description: '', duration: '7', position: 'x' })).toEqual({ title: 'required', duration: 'invalid', position: 'invalid' });
  });

  it('tahrirda davomiylik va tartibni bo‘shatib bo‘lmaydi (server bo‘shni e’tiborsiz qoldiradi)', () => {
    expect(lessonFormErrors({ title: 'D', description: '', duration: '', position: '' }, lesson)).toEqual({ duration: 'required', position: 'required' });
    expect(lessonFormErrors({ title: 'D', description: '', duration: '', position: '1' }, { ...lesson, durationSec: null })).toEqual({});
  });

  it('dars tanalari', () => {
    expect(createLessonFields({ title: ' D ', description: '', duration: '1:00', position: '' })).toEqual({ title: 'D', durationSec: 60 });
    expect(updateLessonBody(lesson, lessonFormOf(lesson))).toEqual({});
    expect(updateLessonBody(lesson, { title: '2-dars', description: 'T', duration: '8:00', position: '3' })).toEqual({
      title: '2-dars',
      description: 'T',
      durationSec: 480,
      position: 3,
    });
  });
});

describe('savol formasi', () => {
  it('yangi savol — ikki bo‘sh variant, to‘g‘ri javob tanlanmagan', () => {
    const form = questionFormOf();
    expect(form).toEqual({ text: '', options: ['', ''], correctIndex: null, position: '' });
    const errors = questionFormErrors(form);
    expect(errors).toEqual({ text: 'required', options: { 0: 'required', 1: 'required' }, correct: 'required' });
    expect(hasQuestionErrors(errors)).toBe(true);
  });

  it('chegaralar: savol 1000, variant 300; tahrirda tartib majburiy', () => {
    const errors = questionFormErrors({ text: 'q'.repeat(1001), options: ['a', 'o'.repeat(301)], correctIndex: 0, position: '' }, true);
    expect(errors).toEqual({ text: 'tooLong', options: { 1: 'tooLong' }, position: 'required' });
    expect(hasQuestionErrors(questionFormErrors({ text: 'Q', options: ['a', 'b'], correctIndex: 1, position: '' }))).toBe(false);
  });

  it('variant olib tashlansa to‘g‘ri javob indeksi siljiydi', () => {
    const form = { text: 'Q', options: ['a', 'b', 'c'], correctIndex: 2, position: '' };
    expect(removeOption(form, 0)).toMatchObject({ options: ['b', 'c'], correctIndex: 1 });
    expect(removeOption(form, 2)).toMatchObject({ options: ['a', 'b'], correctIndex: null });
    expect(removeOption(form, 1)).toMatchObject({ options: ['a', 'c'], correctIndex: 1 });
    const two = { ...form, options: ['a', 'b'], correctIndex: 0 };
    expect(removeOption(two, 1)).toBe(two);
  });

  it('variant qo‘shish 6 tagacha', () => {
    let form = questionFormOf();
    for (let index = 0; index < 10; index += 1) form = addOption(form);
    expect(form.options).toHaveLength(6);
  });

  it('savol tanalari', () => {
    expect(createQuestionBody({ text: ' Q ', options: [' a ', 'b'], correctIndex: 1, position: '5' })).toEqual({ text: 'Q', options: ['a', 'b'], correctIndex: 1, position: 5 });
    expect(updateQuestionBody(question, questionFormOf(question))).toEqual({});
    expect(updateQuestionBody(question, { text: 'Savol?', options: ['A', 'B'], correctIndex: 0, position: '2' })).toEqual({ options: ['A', 'B'], correctIndex: 0 });
  });
});
