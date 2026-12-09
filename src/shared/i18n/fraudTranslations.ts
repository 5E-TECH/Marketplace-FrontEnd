/**
 * Admin «Firibgarlik markazi» (FE-21; admin-firibgarlik). Prefiks — `fr.*`.
 */
const uz = {
  'fr.title': 'Firibgarlik markazi',
};

const ru: Record<keyof typeof uz, string> = {
  'fr.title': 'Центр антифрода',
};

const en: Record<keyof typeof uz, string> = {
  'fr.title': 'Fraud center',
};

export const fraudTranslations = { uz, ru, en } as const;
