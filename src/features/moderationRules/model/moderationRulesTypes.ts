/**
 * «Taqiqlangan tovarlar va reklama qoidalari» (FE-45, admin-taqiqlangan №145) — taklif API shakllari
 * (docs/api-taklif/fe-45-taqiqlangan.md). Backendda hali yo'q: endpoint 404 bersa sahifa «server hali bermaydi»
 * holatini ko'rsatadi, moderatsiya esa asosiy (TZ 7, 8) qoidalar bilan ishlaydi.
 */

/** Qoida qayerda tekshiriladi: mahsulot moderatsiyasi, kreativ, sotuvchi sahifasi (landing). */
export const AD_RULE_PLACES = ['PRODUCT', 'CREATIVE', 'LANDING'] as const;
export type AdRulePlace = (typeof AD_RULE_PLACES)[number];

/** Taqiqlangan tovar turi — yurist ro'yxatidagi bitta band. */
export interface BannedGoods {
  id: string;
  /** «Tovar turi» — ro'yxatdagi nomi. */
  name: string;
  /** «Qamrov va misollar» — ixtiyoriy. */
  scope: string | null;
  /** «Asos» — yurist xulosasi yoki qonun moddasi. */
  basis: string;
  /** Toifa (karta: «nomi, toifa, sabab, kim qo‘shgan»): shu toifa va uning ichki toifalaridagi yangi mahsulot moderatsiyada ogohlantiriladi. */
  categoryId: string | null;
  categoryName: string | null;
  createdAt: string;
  createdBy: string | null;
  createdByName: string | null;
  updatedAt: string | null;
}

/** Reklama qoidasi — moderatsiyadagi «Tekshiruv» bandi (`PRODUCT` bo'lsa mahsulot moderatsiyasida). */
export interface AdRule {
  id: string;
  /** Tizim qo'shgan asosiy qoida kodi (`CURE`, `REVIEWS`, `DISCOUNT`, `NOT_MEDICINE`); admin qo'shgani — `null`. */
  code: string | null;
  title: string;
  description: string | null;
  places: AdRulePlace[];
  /** Faqat BAD toifasidagi mahsulotda qo'llanadi («Dori vositasi emas» yozuvi). */
  badOnly: boolean;
  position: number;
  createdAt: string;
  createdByName: string | null;
  updatedAt: string | null;
}

export interface BannedGoodsDraft {
  name: string;
  scope: string;
  basis: string;
  categoryId: string;
  reason: string;
}

export interface AdRuleDraft {
  title: string;
  description: string;
  places: AdRulePlace[];
  badOnly: boolean;
  reason: string;
}

/**
 * Ro'yxat javobi. `available: false` — backend endpointi hali yo'q (404): ro'yxat o'zgartirilmaydi, ekranda
 * «server hali bermaydi»; reklama qoidalarida — asosiy qoidalar (`builtIn`), bannedda — bo'sh.
 */
export interface ListResult<T> {
  items: T[];
  available: boolean;
}

/** «Audit — ro‘yxat o‘zgarishlari»: mavjud `GET /admin/audit` (`entityType=ModerationList` yoki `Blacklist`). */
export interface ListAuditEntry {
  id: string;
  at: string;
  actorName: string | null;
  action: string;
  meta: Record<string, unknown>;
}

/** Taklif audit amallari (backend `identity.audit.log` ga yozadi). */
export const LIST_AUDIT_ACTIONS = [
  'moderation.banned.create',
  'moderation.banned.update',
  'moderation.banned.delete',
  'moderation.adRule.create',
  'moderation.adRule.update',
  'moderation.adRule.delete',
  'fraud.blacklist.add',
  'fraud.blacklist.remove',
] as const;
export type ListAuditAction = (typeof LIST_AUDIT_ACTIONS)[number];

/** Matn chegaralari (taklif DTO: `@MaxLength`). */
export const LIST_LIMITS = { name: 200, scope: 500, basis: 300, title: 200, description: 500, reason: 500 } as const;
