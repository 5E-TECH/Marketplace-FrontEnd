/**
 * «Taqiqlangan tovarlar va reklama qoidalari» (FE-45, admin-taqiqlangan №145) — backend BE-25 shakllari
 * (`libs/common/src/dto/moderation-lists.dto.ts`): `/admin/moderation/banned-goods`, `/admin/moderation/ad-rules`
 * (BE-64 jadvallari frontend nomlari bilan, har o'zgarish sabab bilan), sotuvchi uchun `GET /affiliate/ad-rules`.
 * Eski backendda yo'l yo'q (404 «Cannot GET») — sahifa «server hali bermaydi».
 */

/** Sotuvchi qoidalaridagi band doirasi (`AdRuleCheckDto.scope`): `ALL` — har mahsulotda, `BAD` — faqat BAD mahsulotda. */
export const CHECK_SCOPES = ['ALL', 'BAD'] as const;
export type CheckScope = (typeof CHECK_SCOPES)[number];

/** Tizim qoidasi kodi (o'chirilmaydi, `badOnly` o'zgarmaydi, `places` da `PRODUCT` qoladi). */
export type CheckCode = 'NOT_MEDICINE';

/** «Qayerda tekshiriladi»: mahsulot tasdig'i, kreativ, sotuvchi sahifasi (taxtadagi tartibda). */
export const RULE_PLACES = ['PRODUCT', 'CREATIVE', 'LANDING'] as const;
export type RulePlace = (typeof RULE_PLACES)[number];

/** Taqiqlangan tovar turi (`BannedGoodsDto`). Yozuvning «nega taqiqlangan» sababi javobda yo'q (auditda va sotuvchi qoidalarida). */
export interface BannedItem {
  id: string;
  /** «Tovar turi». */
  name: string;
  /** «Qamrov va misollar» («Nimalar kiradi»). */
  scope: string | null;
  /** «Asos» — yurist xulosasi, qonun moddasi. */
  basis: string;
  /** Shu toifa va ichki toifalaridagi mahsulot moderatsiyada `banned` belgisi bilan chiqadi (TC4). */
  categoryId: string | null;
  categoryName: string | null;
  createdAt: string;
  /** «Qo‘shgan»: admin ID si va qisqa ismi («Nodira K.»); eski yozuvda — `null`. */
  createdBy: string | null;
  createdByName: string | null;
  updatedAt: string | null;
}

/** Reklama qoidasi (`AdRuleDto`): mahsulot tasdig'idagi «Tekshiruv» bandi ham shu (ID lar bir xil). */
export interface CheckItem {
  id: string;
  code: CheckCode | null;
  title: string;
  description: string | null;
  places: RulePlace[];
  /** Faqat BAD mahsulotda (o'z belgisi yoki toifasi). */
  badOnly: boolean;
  /** Tartib (kichigi oldin). */
  position: number;
  createdAt: string;
  createdByName: string | null;
  updatedAt: string | null;
}

/**
 * Qo'shish va tahrir oynasi. `reason`: qo'shishda — nega taqiqlangan (yozuvga va auditga), tahrirda — «O‘zgartirish
 * sababi» (faqat auditga, yozuv sababi o'zgarmaydi).
 */
export interface BannedDraft {
  name: string;
  scope: string;
  basis: string;
  categoryId: string;
  reason: string;
}

/** Qoida oynasi; `reason` — qo'shish yoki o'zgartirish sababi (auditga). */
export interface CheckDraft {
  title: string;
  description: string;
  places: RulePlace[];
  badOnly: boolean;
  reason: string;
}

/** `POST /admin/moderation/banned-goods` tanasi (`CreateBannedGoodsDto`). */
export interface BannedCreateBody {
  name: string;
  scope?: string | null;
  basis: string;
  categoryId?: string | null;
  reason: string;
}

/** O'zgargan maydonlar (`PATCH` qisman) — sababsiz. */
export type BannedChanges = Partial<Omit<BannedCreateBody, 'reason'>>;

/** `PATCH /admin/moderation/banned-goods/{id}` — o'zgargan maydonlar va sabab (`UpdateBannedGoodsDto`). */
export type BannedUpdateBody = BannedChanges & { reason: string };

/** `POST /admin/moderation/ad-rules` tanasi (`CreateAdRuleDto`). */
export interface CheckCreateBody {
  title: string;
  description?: string | null;
  places: RulePlace[];
  badOnly?: boolean;
  reason: string;
}

export type CheckChanges = Partial<Omit<CheckCreateBody, 'reason'>>;

/** `PATCH /admin/moderation/ad-rules/{id}` (`UpdateAdRuleDto`). */
export type CheckUpdateBody = CheckChanges & { reason: string };

/** `DELETE …/banned-goods/{id}` va `…/ad-rules/{id}` tanasi (`ModerationChangeReasonDto`); javob `{ deleted: true }`. */
export interface ListDeleteBody {
  reason: string;
}

export interface ListDeleted {
  deleted: boolean;
}

/** Ro'yxat javobi. `available: false` — backendda yo'l yo'q (eski backend): ro'yxat o'zgartirilmaydi, ekranda izoh. */
export interface ListResult<T> {
  items: T[];
  available: boolean;
}

/** Sotuvchi o'qiydigan qoidalar (`AdRulesDto`). */
export interface SellerAdRules {
  checklist: Array<{ title: string; description: string | null; scope: CheckScope }>;
  banned: Array<{ name: string; reason: string; sourceDocument: string; categoryName: string | null }>;
  updatedAt: string | null;
}

/** «Audit — ro‘yxat o‘zgarishlari»: `GET /admin/audit` (BE-27) yozuvi. */
export interface ListAuditEntry {
  id: string;
  at: string;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  meta: Record<string, unknown>;
}

/**
 * Audit manbalari: taqiqlar va qoidalar — `entityType` bo'yicha (BE-25 `ModerationList`; oldingi BE-64 yozuvlari
 * `BannedItem`, `ModerationCheckItem`), qora ro'yxat — `action=lead.blacklist.release` (`entityType` — `Lead`, boshqa lid
 * amallari bilan aralashmasin).
 */
export type ListAuditSource = 'lists' | 'blacklist';

/** Matn chegaralari — backend DTO dagidek (`@MaxLength`, `moderation-lists.dto.ts`). */
export const LIST_LIMITS = { name: 200, scope: 500, basis: 300, reason: 500, title: 200, description: 500 } as const;
