import type { TranslationKey } from '../../shared/i18n/translations';

/**
 * Sozlamalar bo'limlari (P-SA1 karkasi, «Bo‘limlar»): 4 guruh, 16 bo'lim. `external` — dizaynda alohida sahifa
 * (↗). Qurilganlari: `price`, `money`, `delivery`, `lead-rules`, `call-hours` (FE-14), `fraud` (FE-21), `price-levels`
 * (FE-48: kategoriya va mahsulot darajasi), `offers` (FE-49: ofertalar va shartnomalar versiyalari); qolgani — o'ng ustunda «Bo‘lim tayyorlanmoqda».
 */
export interface SettingsSection {
  slug: string;
  name: TranslationKey;
  desc: TranslationKey;
  external?: boolean;
}

export interface SettingsGroup {
  id: string;
  title: TranslationKey;
  sections: SettingsSection[];
}

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  {
    id: 'money',
    title: 'fs.sg.money',
    sections: [
      { slug: 'price', name: 'fs.s.price', desc: 'fs.s.priceDesc' },
      { slug: 'money', name: 'fs.s.money', desc: 'fs.s.moneyDesc' },
      { slug: 'delivery', name: 'fs.s.delivery', desc: 'fs.s.deliveryDesc', external: true },
      { slug: 'price-levels', name: 'plv.section', desc: 'plv.sectionDesc', external: true },
    ],
  },
  {
    id: 'leads',
    title: 'fs.sg.leads',
    sections: [
      { slug: 'lead-rules', name: 'fs.s.leadRules', desc: 'fs.s.leadRulesDesc' },
      { slug: 'call-hours', name: 'fs.s.callHours', desc: 'fs.s.callHoursDesc' },
      { slug: 'fraud', name: 'fs.s.fraud', desc: 'fs.s.fraudDesc' },
      { slug: 'telephony', name: 'fs.s.telephony', desc: 'fs.s.telephonyDesc' },
    ],
  },
  {
    id: 'partners',
    title: 'fs.sg.partners',
    sections: [
      { slug: 'warehouse', name: 'fs.s.warehouse', desc: 'fs.s.warehouseDesc' },
      { slug: 'offers', name: 'fs.s.offers', desc: 'fs.s.offersDesc', external: true },
    ],
  },
  {
    id: 'system',
    title: 'fs.sg.system',
    sections: [
      { slug: 'general', name: 'fs.s.general', desc: 'fs.s.generalDesc' },
      { slug: 'modules', name: 'fs.s.modules', desc: 'fs.s.modulesDesc' },
      { slug: 'domains', name: 'fs.s.domains', desc: 'fs.s.domainsDesc', external: true },
      { slug: 'regions', name: 'fs.s.regions', desc: 'fs.s.regionsDesc' },
      { slug: 'references', name: 'fs.s.references', desc: 'fs.s.referencesDesc', external: true },
      { slug: 'templates', name: 'fs.s.templates', desc: 'fs.s.templatesDesc' },
    ],
  },
];

export const SECTION_COUNT = SETTINGS_GROUPS.reduce((sum, group) => sum + group.sections.length, 0);

/** `/admin/settings` — «Narx kalkulyatori» (ro'yxatda birinchi bo'lim, FE-14). */
export const DEFAULT_SECTION = 'price';

export const sectionPath = (slug: string) => `/admin/settings/${slug}`;

export function findSection(slug: string): { group: SettingsGroup; section: SettingsSection } | null {
  for (const group of SETTINGS_GROUPS) {
    const section = group.sections.find((item) => item.slug === slug);
    if (section) return { group, section };
  }
  return null;
}
