/**
 * Nazoratchi «Operator profili» (FE-21; nazoratchi-operator-profili). Prefiks — `opr.*`.
 */
const uz = {
  'opr.title': 'Operator profili',
};

const ru: Record<keyof typeof uz, string> = {
  'opr.title': 'Профиль оператора',
};

const en: Record<keyof typeof uz, string> = {
  'opr.title': 'Operator profile',
};

export const operatorProfileTranslations = { uz, ru, en } as const;
