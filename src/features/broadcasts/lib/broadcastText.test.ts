import { describe, expect, it } from 'vitest';
import { translations, type TranslationKey } from '../../../shared/i18n/translations';
import { audienceText, channelsText, segmentParts, segmentText } from './broadcastText';

const t = (key: TranslationKey, params?: Record<string, string | number>) =>
  Object.entries(params ?? {}).reduce<string>((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), translations.uz[key]);
const names = new Map([['12', 'Uy-ro‘zg‘or']]);
const categoryName = (id: string) => names.get(id);

describe('segment matni', () => {
  it('bo‘sh segment — barcha sotuvchilar', () => {
    expect(segmentParts({}, categoryName, t)).toEqual([]);
    expect(segmentText({}, categoryName, t)).toBe('Barcha sotuvchilar');
  });

  it('shartlar tartibda, sanalar kun.oy.yil', () => {
    expect(segmentText({ activeDays: 7, categoryId: '12', quality: 'LOW', registeredFrom: '2026-11-01', registeredTo: '2026-12-18' }, categoryName, t))
      .toBe('Oxirgi 7 kunda faol · Kategoriya: Uy-ro‘zg‘or · Sifat: Past · Ro‘yxatdan: 01.11.2026 – 18.12.2026');
    expect(segmentParts({ registeredFrom: '2026-11-01' }, categoryName, t)).toEqual(['Ro‘yxatdan: 01.11.2026 dan']);
    expect(segmentParts({ registeredTo: '2026-12-18' }, categoryName, t)).toEqual(['Ro‘yxatdan: 18.12.2026 gacha']);
  });

  it('nomi topilmagan kategoriya — #id', () => {
    expect(segmentParts({ categoryId: '99' }, categoryName, t)).toEqual(['Kategoriya: #99']);
  });

  it('eski xabar (segmentsiz) — auditoriya nomi', () => {
    expect(audienceText({ segment: null, audience: 'all' }, categoryName, t)).toBe('Barcha foydalanuvchilar');
    expect(audienceText({ segment: { quality: 'OK' }, audience: 'sellers' }, categoryName, t)).toBe('Sifat: Yaxshi');
  });
});

describe('kanallar', () => {
  it('kabinet doim birinchi', () => {
    expect(channelsText([], t)).toBe('Kabinet');
    expect(channelsText(['email', 'sms'], t)).toBe('Kabinet, Email, SMS');
  });
});

describe('lug‘at', () => {
  it('bc.* va ann.* matnlarida ichki belgilar yo‘q', () => {
    for (const language of ['uz', 'ru', 'en'] as const) {
      const entries = Object.entries(translations[language]).filter(([key]) => key.startsWith('bc.') || key.startsWith('ann.'));
      expect(entries.length).toBeGreaterThan(100);
      for (const [key, value] of entries) {
        expect(value, `${language} ${key}`).not.toMatch(/\[taklif\]|\bBE-\d|\bFE-\d|\bTZ\b|API da yo/);
        expect(value.trim(), `${language} ${key}`).not.toBe('');
      }
    }
  });
});
