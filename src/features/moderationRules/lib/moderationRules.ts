import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import type {
  BannedChanges,
  BannedCreateBody,
  BannedDraft,
  BannedItem,
  BannedUpdateBody,
  CheckChanges,
  CheckCreateBody,
  CheckDraft,
  CheckItem,
  CheckUpdateBody,
  ListAuditEntry,
  RulePlace,
} from '../model/moderationRulesTypes';
import { LIST_LIMITS, RULE_PLACES } from '../model/moderationRulesTypes';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Tizim qoidasi (`code` bor — «Dori vositasi emas»): backend o'chirishga, `badOnly` ni o'zgartirishga va `places` dan
 * `PRODUCT` ni olishga 409 beradi.
 */
export const isSystemCheck = (item: Pick<CheckItem, 'code'>) => item.code !== null;

/** Mahsulotning taqiq belgisi (`ProductBannedMarkDto`): toifasi yoki ota toifasi taqiqlangan ro'yxatda. */
export interface ProductBannedMark {
  id: string;
  name: string;
  reason: string;
  categoryId: string;
}

export interface ChecklistProduct {
  isBad?: boolean | null;
  /** BE-25: toifasi BAD (o'z belgisi bo'lmasa ham) — `badOnly` qoidalar shunda ham majburiy. */
  badByCategory?: boolean | null;
  expiryTracked?: boolean | null;
  banned?: ProductBannedMark | null;
}

/** BAD bandlari qo'llanadimi — backend `assertChecklist` dagidek (o'z belgisi yoki toifasi). */
export const isBadProduct = (product: ChecklistProduct) => Boolean(product.isBad || product.badByCategory);

/** Moderatsiyadagi «Tekshiruv» bandi. */
export interface ChecklistItem {
  key: string;
  /** Server bandi: tasdiqlashda ID si `checklist` ga yuboriladi. `null` — sahifadagi band (taqiq, sertifikat, muddat), yuborilmaydi. */
  serverId: string | null;
  title: string;
  hint: string;
  /** Qo'llanmasa — o'chiq qator va izoh. */
  applies: boolean;
  naHint: string | null;
  /** Taqiqlangan toifa: band belgilanmaydi, qizil qator (tasdiqlab bo'lmaydi). */
  blocked: string | null;
}

const byOrder = (a: CheckItem, b: CheckItem) => a.position - b.position || Number(a.id) - Number(b.id);

/**
 * «Tekshiruv — mahsulot qoidalari» (admin-moderatsiya; «Moderatsiyada «Tekshiruv» bandlari shu ro‘yxatlardan olinadi»):
 * taqiq bandi (server `banned` belgisi), umumiy qoidalar, sertifikat, faqat BAD qoidalar va yaroqlilik muddati — taxtadagi
 * tartibda. Server qoidalari `GET /admin/moderation/ad-rules` dan, faqat «Mahsulot» da tekshiriladiganlari (`places` da
 * `PRODUCT`) — backend tasdiqda faqat ularni talab qiladi; kreativ va landing qoidalari bu ro'yxatga tushmaydi.
 */
export function moderationChecklist(product: ChecklistProduct, checks: readonly CheckItem[], t: Translate): ChecklistItem[] {
  const bad = isBadProduct(product);
  const sorted = checks.filter((item) => item.places.includes('PRODUCT')).sort(byOrder);
  const toItem = (item: CheckItem): ChecklistItem => ({
    key: `check-${item.id}`,
    serverId: item.id,
    title: item.title,
    hint: item.description ?? '',
    applies: !item.badOnly || bad,
    naHint: t('moderation.rule.notMedicineNa'),
    blocked: null,
  });
  const banned: ChecklistItem = {
    key: 'banned',
    serverId: null,
    title: t('moderation.rule.banned'),
    hint: t('moderation.rule.bannedHint'),
    applies: true,
    naHint: null,
    blocked: product.banned ? t('bn.check.bannedHit', { names: `«${product.banned.name}»` }) : null,
  };
  return [
    banned,
    ...sorted.filter((item) => !item.badOnly).map(toItem),
    { key: 'certificate', serverId: null, title: t('moderation.rule.certificate'), hint: t('moderation.rule.certificateHint'), applies: true, naHint: null, blocked: null },
    ...sorted.filter((item) => item.badOnly).map(toItem),
    { key: 'expiry', serverId: null, title: t('moderation.rule.expiry'), hint: t('moderation.rule.expiryHint'), applies: Boolean(product.expiryTracked), naHint: t('moderation.rule.expiryNa'), blocked: null },
  ];
}

/** Qo'llanadigan bandlar va nechtasi belgilangan: tasdiqlash faqat hammasi belgilansa va taqiq bo'lmasa (TC1, TC4). */
export function checklistProgress(items: readonly ChecklistItem[], checks: Readonly<Record<string, boolean>>) {
  const rules = items.filter((item) => item.applies);
  const done = rules.filter((item) => !item.blocked && checks[item.key]).length;
  const blocked = rules.some((item) => item.blocked);
  return { rules, done, total: rules.length, blocked, complete: !blocked && done === rules.length };
}

/** `POST /admin/products/{id}/approve` tanasidagi `checklist`: belgilangan, qo'llanadigan server bandlari ID lari. */
export const approvedChecklist = (items: readonly ChecklistItem[], checks: Readonly<Record<string, boolean>>): string[] =>
  items.flatMap((item) => (item.applies && item.serverId && checks[item.key] ? [item.serverId] : []));

// ── Formalar ──

const fits = (value: string, max: number) => value.trim().length <= max;

/**
 * Maydon chegaradan uzunmi. Tahrirda (`before` — yozuvning hozirgi qiymati) o'zgarmagan maydon tekshirilmaydi: `PATCH`
 * faqat o'zgarganini yuboradi, eski BE-64 yo'li esa uzunroq matnni qabul qilgan (nom 255, asos 500, tavsif 2000) —
 * shunday yozuvning boshqa maydonini tahrirlash to'silmasin.
 */
export const tooLong = (value: string, max: number, before?: string): boolean => !fits(value, max) && value.trim() !== before?.trim();

/** TC6: sababsiz (yoki nomsiz, asossiz) saqlab bo'lmaydi — backend `@IsNotEmpty` va `@MaxLength` dagidek. */
export function bannedDraftValid(draft: BannedDraft, original?: BannedDraft): boolean {
  return Boolean(draft.name.trim() && draft.basis.trim() && draft.reason.trim())
    && !tooLong(draft.name, LIST_LIMITS.name, original?.name) && !tooLong(draft.basis, LIST_LIMITS.basis, original?.basis)
    && !tooLong(draft.scope, LIST_LIMITS.scope, original?.scope) && fits(draft.reason, LIST_LIMITS.reason);
}

/** Qo'shish: «Qamrov va misollar» va toifa — bo'sh bo'lsa yuborilmaydi; `reason` — nega taqiqlangan. */
export function bannedCreateBody(draft: BannedDraft): BannedCreateBody {
  const scope = draft.scope.trim();
  return {
    name: draft.name.trim(),
    ...(scope ? { scope } : {}),
    basis: draft.basis.trim(),
    ...(draft.categoryId ? { categoryId: draft.categoryId } : {}),
    reason: draft.reason.trim(),
  };
}

/** Tahrir: faqat o'zgargan maydonlar (`PATCH` qisman). Bo'sh obyekt — o'zgarish yo'q, saqlanmaydi. */
export function bannedChanges(item: BannedItem, draft: BannedDraft): BannedChanges {
  const body: BannedChanges = {};
  if (draft.name.trim() !== item.name) body.name = draft.name.trim();
  if ((draft.scope.trim() || null) !== item.scope) body.scope = draft.scope.trim() || null;
  if (draft.basis.trim() !== item.basis) body.basis = draft.basis.trim();
  if ((draft.categoryId || null) !== item.categoryId) body.categoryId = draft.categoryId || null;
  return body;
}

/** `PATCH` tanasi: o'zgargan maydonlar va «O‘zgartirish sababi» (faqat auditga — yozuvning taqiq sababi o'zgarmaydi). */
export const bannedUpdateBody = (item: BannedItem, draft: BannedDraft): BannedUpdateBody => ({ ...bannedChanges(item, draft), reason: draft.reason.trim() });

export function checkDraftValid(draft: CheckDraft, original?: CheckDraft): boolean {
  return Boolean(draft.title.trim() && draft.reason.trim()) && draft.places.length > 0
    && !tooLong(draft.title, LIST_LIMITS.title, original?.title) && !tooLong(draft.description, LIST_LIMITS.description, original?.description)
    && fits(draft.reason, LIST_LIMITS.reason);
}

/** Joylar taxtadagi tartibda (Mahsulot → Kreativ → Landing), takrorsiz. */
export const orderedPlaces = (places: readonly RulePlace[]): RulePlace[] => RULE_PLACES.filter((place) => places.includes(place));

export function checkCreateBody(draft: CheckDraft): CheckCreateBody {
  const description = draft.description.trim();
  return { title: draft.title.trim(), ...(description ? { description } : {}), places: orderedPlaces(draft.places), badOnly: draft.badOnly, reason: draft.reason.trim() };
}

/** Tizim qoidasida `badOnly` yuborilmaydi (backend 409); «Mahsulot» ni olib tashlashni oyna bermaydi. */
export function checkChanges(item: CheckItem, draft: CheckDraft): CheckChanges {
  const body: CheckChanges = {};
  if (draft.title.trim() !== item.title) body.title = draft.title.trim();
  if ((draft.description.trim() || null) !== item.description) body.description = draft.description.trim() || null;
  const places = orderedPlaces(draft.places);
  if (places.join() !== orderedPlaces(item.places).join()) body.places = places;
  if (!isSystemCheck(item) && draft.badOnly !== item.badOnly) body.badOnly = draft.badOnly;
  return body;
}

export const checkUpdateBody = (item: CheckItem, draft: CheckDraft): CheckUpdateBody => ({ ...checkChanges(item, draft), reason: draft.reason.trim() });

export const emptyBannedDraft = (): BannedDraft => ({ name: '', scope: '', basis: '', categoryId: '', reason: '' });
/** Tahrirda sabab bo'sh — «O‘zgartirish sababi» har safar yangidan yoziladi. */
export const bannedDraftOf = (item: BannedItem): BannedDraft => ({ name: item.name, scope: item.scope ?? '', basis: item.basis, categoryId: item.categoryId ?? '', reason: '' });
/** Yangi qoida sukutda «Mahsulot» da (backend sukuti ham `[PRODUCT]`). */
export const emptyCheckDraft = (): CheckDraft => ({ title: '', description: '', places: ['PRODUCT'], badOnly: false, reason: '' });
export const checkDraftOf = (item: CheckItem): CheckDraft => ({ title: item.title, description: item.description ?? '', places: orderedPlaces(item.places), badOnly: item.badOnly, reason: '' });

/** «Ro‘yxatdan qidirish»: nom, qamrov, asos, toifa (taqiqlar) va qoida matni — katta-kichik harfsiz. */
export function matchesSearch(search: string, ...fields: readonly (string | null | undefined)[]): boolean {
  const query = search.trim().toLocaleLowerCase('uz');
  if (!query) return true;
  return fields.some((field) => (field ?? '').toLocaleLowerCase('uz').includes(query));
}

/** «28.12.2026 09:12» — Toshkent vaqti (taxtadagi «Qo‘shgan» va audit ustuni). */
export function listStamp(value: string | null | undefined): string {
  const ms = value ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(ms)) return '—';
  const [year, month, day] = tashkentDate(ms).split('-');
  return `${day}.${month}.${year} ${tashkentClock(ms)}`;
}

const normalize = (value: string) => value.toLocaleLowerCase('uz').replace(/[«»"“”„.,:;!?()—–-]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Sotuvchi «Reklamani joylashdan oldin» ro'yxati: sahifadagi bandlar + server tekshiruv bandlaridan sahifada hali yo'qlari
 * (matni bir-birini o'z ichiga olsa — bir xil band deb hisoblanadi, takror chiqmaydi).
 */
export function extraSellerChecks<T extends { title: string }>(server: readonly T[], staticTexts: readonly string[]): T[] {
  const known = staticTexts.map(normalize);
  return server.filter((item) => {
    const title = normalize(item.title);
    return title && !known.some((text) => text.includes(title) || title.includes(text));
  });
}

const AUDIT_TEXT: Record<string, TranslationKey> = {
  'moderation.banned.create': 'bn.audit.bannedCreate',
  'moderation.banned.update': 'bn.audit.bannedUpdate',
  'moderation.banned.delete': 'bn.audit.bannedDelete',
  'moderation.checklist.create': 'bn.audit.ruleCreate',
  'moderation.checklist.update': 'bn.audit.ruleUpdate',
  'moderation.checklist.delete': 'bn.audit.ruleDelete',
  'moderation.adRule.create': 'bn.audit.ruleCreate',
  'moderation.adRule.update': 'bn.audit.ruleUpdate',
  'moderation.adRule.delete': 'bn.audit.ruleDelete',
  'lead.blacklist.release': 'bn.audit.blacklistRelease',
};

const metaText = (meta: Record<string, unknown>, key: string) => {
  const value = meta[key];
  return typeof value === 'string' ? value : '';
};

/** Audit qatoridagi nom: taqiq — `name`, band — `title`, qora ro'yxat — niqoblangan telefon (`****4567`). */
function auditSubject(meta: Record<string, unknown>): string {
  return metaText(meta, 'name') || metaText(meta, 'title') || metaText(meta, 'phone');
}

/** «O‘zgarish» ustuni: «Taqiqlangan tovar qo‘shildi: Tamaki mahsulotlari». */
export function auditChange(entry: ListAuditEntry, t: Translate): string {
  const key = AUDIT_TEXT[entry.action];
  const subject = auditSubject(entry.meta);
  return key ? t(key, { name: subject || '—' }) : [entry.action, subject].filter(Boolean).join(': ');
}

/**
 * «Sabab»: BE-25 yo'llarida har amalda — `meta.reason` (qo'shish, tahrir, o'chirish), qora ro'yxatdan chiqarishda ham;
 * oldingi BE-64 tahririda — o'zgargan `reason` (`meta.changes.reason`), o'chirishida sabab yo'q.
 */
export function auditReason(entry: ListAuditEntry): string {
  const changes = entry.meta.changes;
  const changed = changes && typeof changes === 'object' ? metaText(changes as Record<string, unknown>, 'reason') : '';
  return metaText(entry.meta, 'reason') || changed || '—';
}
