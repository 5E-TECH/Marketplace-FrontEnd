/**
 * Sozlamalar → «Firibgarlik qoidalari» (FE-21; superadmin-sozlama-firibgarlik). Prefiks — `fs.*`.
 */
const uz = {
  'fs.title': 'Firibgarlik qoidalari',
};

const ru: Record<keyof typeof uz, string> = {
  'fs.title': 'Правила антифрода',
};

const en: Record<keyof typeof uz, string> = {
  'fs.title': 'Fraud rules',
};

export const fraudSettingsTranslations = { uz, ru, en } as const;
