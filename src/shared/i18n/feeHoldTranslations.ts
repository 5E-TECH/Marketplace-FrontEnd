/**
 * Admin «Ushlab turilgan haqlar» (FE-21; admin-ushlangan-haqlar). Prefiks — `fh.*`.
 */
const uz = {
  'fh.title': 'Ushlab turilgan haqlar',
};

const ru: Record<keyof typeof uz, string> = {
  'fh.title': 'Удержанные вознаграждения',
};

const en: Record<keyof typeof uz, string> = {
  'fh.title': 'Held fees',
};

export const feeHoldTranslations = { uz, ru, en } as const;
