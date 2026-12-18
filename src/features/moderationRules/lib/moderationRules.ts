import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { AdRule, AdRuleDraft, AdRulePlace, BannedGoods, BannedGoodsDraft, ListAuditEntry } from '../model/moderationRulesTypes';
import { LIST_LIMITS } from '../model/moderationRulesTypes';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Asosiy reklama qoidalari (admin-taqiqlangan «Reklama qoidalari», TZ 7, 8): backend ro'yxati hali yo'q (404) bo'lsa
 * moderatsiya shular bilan ishlaydi. Kod — taklif backend migratsiyasidagi kodlar bilan bir xil.
 */
export const BUILT_IN_AD_RULES: readonly AdRule[] = [
  { id: 'builtin-cure', code: 'CURE', title: '', description: null, places: ['PRODUCT', 'CREATIVE', 'LANDING'], badOnly: false, position: 1, createdAt: '', createdByName: null, updatedAt: null },
  { id: 'builtin-reviews', code: 'REVIEWS', title: '', description: null, places: ['PRODUCT', 'CREATIVE', 'LANDING'], badOnly: false, position: 2, createdAt: '', createdByName: null, updatedAt: null },
  { id: 'builtin-discount', code: 'DISCOUNT', title: '', description: null, places: ['PRODUCT', 'CREATIVE', 'LANDING'], badOnly: false, position: 3, createdAt: '', createdByName: null, updatedAt: null },
  { id: 'builtin-not-medicine', code: 'NOT_MEDICINE', title: '', description: null, places: ['PRODUCT', 'CREATIVE', 'LANDING'], badOnly: true, position: 4, createdAt: '', createdByName: null, updatedAt: null },
];

/** Asosiy qoida kodi → moderatsiya bandining kaliti va matni (admin-moderatsiya taxtasidagi so'zlar). */
const CODE_KEYS: Record<string, { key: string; title: TranslationKey; hint: TranslationKey; naHint?: TranslationKey; listTitle: TranslationKey; listText: TranslationKey }> = {
  CURE: { key: 'cure', title: 'moderation.rule.cure', hint: 'moderation.rule.cureHint', listTitle: 'bn.rule.CURE', listText: 'bn.rule.CURE.text' },
  REVIEWS: { key: 'reviews', title: 'moderation.rule.reviews', hint: 'moderation.rule.reviewsHint', listTitle: 'bn.rule.REVIEWS', listText: 'bn.rule.REVIEWS.text' },
  DISCOUNT: { key: 'discount', title: 'moderation.rule.discount', hint: 'moderation.rule.discountHint', listTitle: 'bn.rule.DISCOUNT', listText: 'bn.rule.DISCOUNT.text' },
  NOT_MEDICINE: { key: 'notMedicine', title: 'moderation.rule.notMedicine', hint: 'moderation.rule.notMedicineHint', naHint: 'moderation.rule.notMedicineNa', listTitle: 'bn.rule.NOT_MEDICINE', listText: 'bn.rule.NOT_MEDICINE.text' },
};

export const isBuiltIn = (rule: AdRule) => rule.id.startsWith('builtin-');

/** Ro'yxatdagi matn: server qoidasi — o'z matni; asosiy (404 da) — tarjima. */
export function adRuleText(rule: AdRule, t: Translate): { title: string; description: string | null } {
  const known = rule.code ? CODE_KEYS[rule.code] : undefined;
  if (isBuiltIn(rule) && known) return { title: t(known.listTitle), description: t(known.listText) };
  return { title: rule.title, description: rule.description };
}

/** Kategoriya va uning hamma ota toifalari (taqiq ota toifaga qo'yilsa ichki toifaga ham tegadi). */
export function categoryChain(categoryId: string | null | undefined, parents: ReadonlyMap<string, string | null>): string[] {
  const chain: string[] = [];
  let current = categoryId ?? null;
  while (current && !chain.includes(current)) {
    chain.push(current);
    current = parents.get(current) ?? null;
  }
  return chain;
}

/** TC4: mahsulot toifasi (yoki ota toifasi) taqiqlangan bo'lsa — mos bandlar. */
export function bannedMatches(categoryId: string | null | undefined, banned: readonly BannedGoods[], parents: ReadonlyMap<string, string | null>): BannedGoods[] {
  const chain = categoryChain(categoryId, parents);
  if (!chain.length) return [];
  return banned.filter((item) => item.categoryId !== null && chain.includes(item.categoryId));
}

export interface ChecklistProduct {
  isBad?: boolean | null;
  expiryTracked?: boolean | null;
}

/** Moderatsiyadagi «Tekshiruv» bandi. */
export interface ChecklistItem {
  key: string;
  title: string;
  hint: string;
  /** Qo'llanmasa — o'chiq qator va izoh. */
  applies: boolean;
  naHint: string | null;
  /** Taqiqlangan toifa: band belgilanmaydi, qizil qator (tasdiqlab bo'lmaydi). */
  blocked: string | null;
}

interface ChecklistInput {
  adRules: readonly AdRule[];
  /** Mahsulotga mos taqiqlar (bo'sh — mos yo'q). */
  bannedHits: readonly BannedGoods[];
}

/**
 * «Tekshiruv — mahsulot qoidalari» (admin-moderatsiya; «Moderatsiyada «Tekshiruv» bandlari shu ro‘yxatlardan olinadi»):
 * taqiqlangan tovarlar bandi, `PRODUCT` joyidagi reklama qoidalari, sertifikat, BAD qoidalari va yaroqlilik muddati —
 * taxtadagi tartibda (umumiy → sertifikat → faqat BAD → muddat).
 */
export function moderationChecklist(product: ChecklistProduct, { adRules, bannedHits }: ChecklistInput, t: Translate): ChecklistItem[] {
  const productRules = [...adRules].filter((rule) => rule.places.includes('PRODUCT')).sort((a, b) => a.position - b.position);
  const toItem = (rule: AdRule): ChecklistItem => {
    const known = rule.code ? CODE_KEYS[rule.code] : undefined;
    const applies = !rule.badOnly || Boolean(product.isBad);
    if (known) {
      return { key: known.key, title: t(known.title), hint: t(known.hint), applies, naHint: known.naHint ? t(known.naHint) : t('bn.check.badOnlyNa'), blocked: null };
    }
    return { key: `rule:${rule.id}`, title: rule.title, hint: rule.description ?? '', applies, naHint: t('bn.check.badOnlyNa'), blocked: null };
  };
  const banned: ChecklistItem = {
    key: 'banned',
    title: t('moderation.rule.banned'),
    hint: t('moderation.rule.bannedHint'),
    applies: true,
    naHint: null,
    blocked: bannedHits.length ? t('bn.check.bannedHit', { names: bannedHits.map((item) => `«${item.name}»`).join(', ') }) : null,
  };
  return [
    banned,
    ...productRules.filter((rule) => !rule.badOnly).map(toItem),
    { key: 'certificate', title: t('moderation.rule.certificate'), hint: t('moderation.rule.certificateHint'), applies: true, naHint: null, blocked: null },
    ...productRules.filter((rule) => rule.badOnly).map(toItem),
    { key: 'expiry', title: t('moderation.rule.expiry'), hint: t('moderation.rule.expiryHint'), applies: Boolean(product.expiryTracked), naHint: t('moderation.rule.expiryNa'), blocked: null },
  ];
}

/** Qo'llanadigan bandlar va nechtasi belgilangan: tasdiqlash faqat hammasi belgilansa va taqiq bo'lmasa (TC1, TC4). */
export function checklistProgress(items: readonly ChecklistItem[], checks: Readonly<Record<string, boolean>>) {
  const rules = items.filter((item) => item.applies);
  const done = rules.filter((item) => !item.blocked && checks[item.key]).length;
  const blocked = rules.some((item) => item.blocked);
  return { rules, done, total: rules.length, blocked, complete: !blocked && done === rules.length };
}

// ── Formalar ──

const trimmed = (value: string) => value.trim();

/** TC6: sababsiz (yoki nomsiz, asossiz) saqlab bo'lmaydi. */
export function bannedDraftValid(draft: BannedGoodsDraft): boolean {
  return Boolean(trimmed(draft.name) && trimmed(draft.basis) && trimmed(draft.reason))
    && draft.name.trim().length <= LIST_LIMITS.name && draft.basis.trim().length <= LIST_LIMITS.basis
    && draft.scope.trim().length <= LIST_LIMITS.scope && draft.reason.trim().length <= LIST_LIMITS.reason;
}

export function adRuleDraftValid(draft: AdRuleDraft): boolean {
  return Boolean(trimmed(draft.title) && trimmed(draft.reason) && draft.places.length)
    && draft.title.trim().length <= LIST_LIMITS.title && draft.description.trim().length <= LIST_LIMITS.description
    && draft.reason.trim().length <= LIST_LIMITS.reason;
}

/** O'zgartirishda hech narsa o'zgarmagan bo'lsa ham saqlanmaydi (bo'sh audit yozuvi chiqmasin). */
export function bannedDraftChanged(item: BannedGoods, draft: BannedGoodsDraft): boolean {
  return item.name !== draft.name.trim() || (item.scope ?? '') !== draft.scope.trim() || item.basis !== draft.basis.trim() || (item.categoryId ?? '') !== draft.categoryId;
}

export function adRuleDraftChanged(rule: AdRule, draft: AdRuleDraft): boolean {
  const samePlaces = rule.places.length === draft.places.length && rule.places.every((place) => draft.places.includes(place));
  return rule.title !== draft.title.trim() || (rule.description ?? '') !== draft.description.trim() || !samePlaces || rule.badOnly !== draft.badOnly;
}

export const emptyBannedDraft = (): BannedGoodsDraft => ({ name: '', scope: '', basis: '', categoryId: '', reason: '' });
export const bannedDraftOf = (item: BannedGoods): BannedGoodsDraft => ({ name: item.name, scope: item.scope ?? '', basis: item.basis, categoryId: item.categoryId ?? '', reason: '' });
export const emptyAdRuleDraft = (): AdRuleDraft => ({ title: '', description: '', places: ['PRODUCT', 'CREATIVE', 'LANDING'], badOnly: false, reason: '' });
export const adRuleDraftOf = (rule: AdRule): AdRuleDraft => ({ title: rule.title, description: rule.description ?? '', places: [...rule.places], badOnly: rule.badOnly, reason: '' });

/** «Ro‘yxatdan qidirish»: nom, qamrov, asos, toifa (taqiqlar) va qoida matni — katta-kichik harfsiz. */
export function matchesSearch(search: string, ...fields: readonly (string | null | undefined)[]): boolean {
  const query = search.trim().toLocaleLowerCase('uz');
  if (!query) return true;
  return fields.some((field) => (field ?? '').toLocaleLowerCase('uz').includes(query));
}

export const PLACE_ORDER: readonly AdRulePlace[] = ['PRODUCT', 'CREATIVE', 'LANDING'];

/** «28.12.2026 09:12» — Toshkent vaqti (taxtadagi «Qo‘shgan» va audit ustuni). */
export function listStamp(value: string | null | undefined): string {
  const ms = value ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(ms)) return '—';
  const [year, month, day] = tashkentDate(ms).split('-');
  return `${day}.${month}.${year} ${tashkentClock(ms)}`;
}

const AUDIT_TEXT: Record<string, TranslationKey> = {
  'moderation.banned.create': 'bn.audit.bannedCreate',
  'moderation.banned.update': 'bn.audit.bannedUpdate',
  'moderation.banned.delete': 'bn.audit.bannedDelete',
  'moderation.adRule.create': 'bn.audit.ruleCreate',
  'moderation.adRule.update': 'bn.audit.ruleUpdate',
  'moderation.adRule.delete': 'bn.audit.ruleDelete',
  'fraud.blacklist.add': 'bn.audit.blacklistAdd',
  'fraud.blacklist.remove': 'bn.audit.blacklistRemove',
};

const metaText = (meta: Record<string, unknown>, key: string) => {
  const value = meta[key];
  return typeof value === 'string' ? value : '';
};

/** Audit qatoridagi nom: telefon bo'lsa — faqat oxirgi 4 raqam (savol 25). */
function auditSubject(meta: Record<string, unknown>): string {
  const value = metaText(meta, 'name') || metaText(meta, 'title') || metaText(meta, 'value');
  if (metaText(meta, 'type') !== 'PHONE') return value;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 4 ? `****${digits.slice(-4)}` : value;
}

/** «O‘zgarish» ustuni: «Taqiqlangan tovar qo‘shildi: Tamaki mahsulotlari». */
export function auditChange(entry: ListAuditEntry, t: Translate): string {
  const key = AUDIT_TEXT[entry.action];
  const subject = auditSubject(entry.meta);
  return key ? t(key, { name: subject || '—' }) : [entry.action, subject].filter(Boolean).join(': ');
}

export const auditReason = (entry: ListAuditEntry) => metaText(entry.meta, 'reason') || '—';
