import { useCallback } from 'react';
import { useAppSelector } from '../../app/store/hooks';
import { selectLanguage, type Language } from '../../features/preferences/model/preferencesSlice';
import { translations, type TranslationKey } from './translations';

const dictionary = (language: Language) => translations[language] as Partial<Record<string, string>>;

/** Faqat lug'atning o'z kaliti: `toString`, `constructor` kabi prototip nomlari tarjima deb olinmaydi. */
function lookup(language: Language, key: unknown): string | undefined {
  const words = dictionary(language);
  return typeof key === 'string' && Object.hasOwn(words, key) ? words[key] : undefined;
}

/** Kalit lug'atda bormi (server kodidan yasalgan dinamik kalitlar uchun: `status.order.${kod}`). */
export function hasTranslation(key: string): boolean {
  return lookup('uz', key) !== undefined;
}

/**
 * Tarjima. Kalit lug'atda yo'q bo'lsa — odatda server kodidan yasalgan dinamik kalit (eski yoki yangi backend
 * holati: `status.order.PAID`): sahifa qulamaydi va ekranda xom kalit chiqmaydi. Holat kalitlari — «Noma’lum
 * holat», qolganlari — bo'sh satr (chaqiruvchi o'z zaxirasini `||` bilan beradi).
 */
export function translate(language: Language, key: TranslationKey, params?: Record<string, string | number>): string {
  const template = lookup(language, key) ?? lookup('uz', key) ?? missingTranslation(language, key);
  if (!params) return template;
  let result: string = template;
  for (const [name, value] of Object.entries(params)) {
    result = result.replaceAll(`{${name}}`, String(value));
  }
  return result;
}

function missingTranslation(language: Language, key: unknown): string {
  return typeof key === 'string' && key.startsWith('status.') ? (lookup(language, 'status.unknown') ?? lookup('uz', 'status.unknown') ?? '') : '';
}

export function useTranslation() {
  const language = useAppSelector(selectLanguage);
  const t = useCallback((key: TranslationKey, params?: Record<string, string | number>): string => translate(language, key, params), [language]);
  const locale = language === 'ru' ? 'ru-RU' : language === 'en' ? 'en-US' : 'uz-UZ';
  return { language, locale, t };
}
