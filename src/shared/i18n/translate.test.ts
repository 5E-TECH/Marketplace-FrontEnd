import { describe, expect, it } from 'vitest';
import { translate } from './useTranslation';
import type { TranslationKey } from './translations';

const key = (value: string) => value as TranslationKey;

describe('translate — lug‘atda yo‘q kalit (audit N1)', () => {
  it('server kodidan yasalgan holat kaliti — «Noma’lum holat», parametr bilan ham yiqilmaydi', () => {
    expect(translate('uz', key('status.order.PAID'))).toBe('Noma’lum holat');
    expect(translate('ru', key('status.order.FULFILLED'), { count: 2 })).toBe('Неизвестный статус');
  });

  it('boshqa kalit — bo‘sh satr; prototip nomlari tarjima emas', () => {
    expect(translate('uz', key('nope.key'), { a: 1 })).toBe('');
    expect(translate('uz', key('toString'))).toBe('');
    expect(translate('en', undefined as unknown as TranslationKey)).toBe('');
  });

  it('mavjud kalit — o‘z matni va parametrlari', () => {
    expect(translate('uz', 'dur.hm', { h: 5, m: 12 })).toBe('5 soat 12 daq');
  });
});
