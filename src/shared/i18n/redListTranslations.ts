/**
 * Nazoratchi «Qizil ro‘yxat va qayta taqsimlash» (FE-21; nazoratchi-qizil). Prefiks — `rl.*`.
 */
const uz = {
  'rl.title': 'Qizil ro‘yxat',
};

const ru: Record<keyof typeof uz, string> = {
  'rl.title': 'Красный список',
};

const en: Record<keyof typeof uz, string> = {
  'rl.title': 'Red list',
};

export const redListTranslations = { uz, ru, en } as const;
