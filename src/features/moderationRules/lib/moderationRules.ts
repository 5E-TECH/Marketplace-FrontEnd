import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import type {
  BannedCreateBody,
  BannedDraft,
  BannedItem,
  BannedUpdateBody,
  CheckCreateBody,
  CheckDraft,
  CheckItem,
  CheckUpdateBody,
  ListAuditEntry,
} from '../model/moderationRulesTypes';
import { LIST_LIMITS } from '../model/moderationRulesTypes';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Tizim bandi (`code` bor — «Dori vositasi emas»): backend o'chirishga va doirasini o'zgartirishga 409 beradi. */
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
  /** BE-25: toifasi BAD (o'z belgisi bo'lmasa ham) — `scope=BAD` bandlar shunda ham majburiy. */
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

const byOrder = (a: CheckItem, b: CheckItem) => a.sortOrder - b.sortOrder || Number(a.id) - Number(b.id);

/**
 * «Tekshiruv — mahsulot qoidalari» (admin-moderatsiya; «Moderatsiyada «Tekshiruv» bandlari shu ro‘yxatlardan olinadi»):
 * taqiq bandi (server `banned` belgisi), `ALL` bandlar, sertifikat, `BAD` bandlar va yaroqlilik muddati — taxtadagi
 * tartibda (umumiy → sertifikat → faqat BAD → muddat). Server bandlari `GET /admin/moderation/checklist` dan.
 */
export function moderationChecklist(product: ChecklistProduct, checks: readonly CheckItem[], t: Translate): ChecklistItem[] {
  const bad = isBadProduct(product);
  const sorted = [...checks].sort(byOrder);
  const toItem = (item: CheckItem): ChecklistItem => ({
    key: `check-${item.id}`,
    serverId: item.id,
    title: item.title,
    hint: item.description ?? '',
    applies: item.scope === 'ALL' || bad,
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
    ...sorted.filter((item) => item.scope === 'ALL').map(toItem),
    { key: 'certificate', serverId: null, title: t('moderation.rule.certificate'), hint: t('moderation.rule.certificateHint'), applies: true, naHint: null, blocked: null },
    ...sorted.filter((item) => item.scope === 'BAD').map(toItem),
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

/** TC6: sababsiz (yoki nomsiz, asossiz) saqlab bo'lmaydi — backend `@IsNotEmpty` va `@MaxLength` dagidek. */
export function bannedDraftValid(draft: BannedDraft): boolean {
  return Boolean(draft.name.trim() && draft.sourceDocument.trim() && draft.reason.trim())
    && fits(draft.name, LIST_LIMITS.name) && fits(draft.sourceDocument, LIST_LIMITS.sourceDocument)
    && fits(draft.reason, LIST_LIMITS.reason) && fits(draft.examples, LIST_LIMITS.examples);
}

export function bannedCreateBody(draft: BannedDraft): BannedCreateBody {
  return {
    name: draft.name.trim(),
    reason: draft.reason.trim(),
    sourceDocument: draft.sourceDocument.trim(),
    ...(draft.categoryId ? { categoryId: draft.categoryId } : {}),
  };
}

/** Tahrir: faqat o'zgargan maydonlar (`PATCH` qisman). Bo'sh obyekt — o'zgarish yo'q, saqlanmaydi. */
export function bannedChanges(item: BannedItem, draft: BannedDraft): BannedUpdateBody {
  const body: BannedUpdateBody = {};
  if (draft.name.trim() !== item.name) body.name = draft.name.trim();
  if (draft.reason.trim() !== item.reason) body.reason = draft.reason.trim();
  if (draft.sourceDocument.trim() !== item.sourceDocument) body.sourceDocument = draft.sourceDocument.trim();
  if ((draft.categoryId || null) !== item.categoryId) body.categoryId = draft.categoryId || null;
  return body;
}

export function checkDraftValid(draft: CheckDraft): boolean {
  return Boolean(draft.title.trim()) && fits(draft.title, LIST_LIMITS.title) && fits(draft.description, LIST_LIMITS.description);
}

export function checkCreateBody(draft: CheckDraft): CheckCreateBody {
  const description = draft.description.trim();
  return { title: draft.title.trim(), ...(description ? { description } : {}), scope: draft.scope };
}

/** Tizim bandida doira yuborilmaydi (backend 409). */
export function checkChanges(item: CheckItem, draft: CheckDraft): CheckUpdateBody {
  const body: CheckUpdateBody = {};
  if (draft.title.trim() !== item.title) body.title = draft.title.trim();
  if ((draft.description.trim() || null) !== item.description) body.description = draft.description.trim() || null;
  if (!isSystemCheck(item) && draft.scope !== item.scope) body.scope = draft.scope;
  return body;
}

export const emptyBannedDraft = (): BannedDraft => ({ name: '', examples: '', sourceDocument: '', categoryId: '', reason: '' });
export const bannedDraftOf = (item: BannedItem): BannedDraft => ({ name: item.name, examples: '', sourceDocument: item.sourceDocument, categoryId: item.categoryId ?? '', reason: item.reason });
export const emptyCheckDraft = (): CheckDraft => ({ title: '', description: '', scope: 'ALL' });
export const checkDraftOf = (item: CheckItem): CheckDraft => ({ title: item.title, description: item.description ?? '', scope: item.scope });

/** «Ro‘yxatdan qidirish»: nom, sabab, asos, toifa (taqiqlar) va band matni — katta-kichik harfsiz. */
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

/** «Qo‘shgan» ustuni: taqiq yozuvini kim qo'shgan — audit `moderation.banned.create` yozuvidan (`entityId`). */
export function bannedAuthors(entries: readonly ListAuditEntry[]): Map<string, string | null> {
  return new Map(entries.filter((entry) => entry.action === 'moderation.banned.create').map((entry) => [entry.entityId, entry.actorName]));
}

const AUDIT_TEXT: Record<string, TranslationKey> = {
  'moderation.banned.create': 'bn.audit.bannedCreate',
  'moderation.banned.update': 'bn.audit.bannedUpdate',
  'moderation.banned.delete': 'bn.audit.bannedDelete',
  'moderation.checklist.create': 'bn.audit.ruleCreate',
  'moderation.checklist.update': 'bn.audit.ruleUpdate',
  'moderation.checklist.delete': 'bn.audit.ruleDelete',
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

/** «Sabab»: qo'shish va chiqarishda — `meta.reason`, tahrirda — o'zgargan `reason` (`meta.changes.reason`). */
export function auditReason(entry: ListAuditEntry): string {
  const changes = entry.meta.changes;
  const changed = changes && typeof changes === 'object' ? metaText(changes as Record<string, unknown>, 'reason') : '';
  return metaText(entry.meta, 'reason') || changed || '—';
}
