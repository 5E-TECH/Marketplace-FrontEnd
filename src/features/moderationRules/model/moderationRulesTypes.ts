/**
 * «Taqiqlangan tovarlar va reklama qoidalari» (FE-45, admin-taqiqlangan №145) — backend BE-64 shakllari
 * (`libs/common/src/dto/moderation-rules.dto.ts`): `/admin/moderation/banned`, `/admin/moderation/checklist`,
 * sotuvchi uchun `GET /affiliate/ad-rules`. Eski backendda yo'l yo'q (404 «Cannot GET») — sahifa «server hali bermaydi».
 */

/** Tekshiruv bandi doirasi: `ALL` — har mahsulot tasdig'ida, `BAD` — faqat BAD mahsulotda (o'z belgisi yoki toifasi). */
export const CHECK_SCOPES = ['ALL', 'BAD'] as const;
export type CheckScope = (typeof CHECK_SCOPES)[number];

/** Tizim bandi kodi (o'chirilmaydi, doirasi o'zgarmaydi). */
export type CheckCode = 'NOT_MEDICINE';

/** Taqiqlangan tovar turi (`BannedItemDto`). */
export interface BannedItem {
  id: string;
  /** «Tovar turi». */
  name: string;
  /** Nega taqiqlangan (qo'shishdagi «Sabab»; auditga ham yoziladi). */
  reason: string;
  /** «Asos» — manba hujjati (yurist xulosasi, qonun moddasi). */
  sourceDocument: string;
  /** Shu toifa va ichki toifalaridagi mahsulot moderatsiyada `banned` belgisi bilan chiqadi (TC4). */
  categoryId: string | null;
  categoryName: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Tekshiruv bandi — «Reklama qoidalari» (`ModerationCheckItemDto`): mahsulot tasdig'ida belgilanadi. */
export interface CheckItem {
  id: string;
  code: CheckCode | null;
  title: string;
  description: string | null;
  scope: CheckScope;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** Qo'shish va tahrir oynasi. `examples` («Qamrov va misollar») — taxtada bor, backend saqlamaydi (yuborilmaydi). */
export interface BannedDraft {
  name: string;
  examples: string;
  sourceDocument: string;
  categoryId: string;
  reason: string;
}

export interface CheckDraft {
  title: string;
  description: string;
  scope: CheckScope;
}

/** `POST /admin/moderation/banned` tanasi (`CreateBannedItemDto`). */
export interface BannedCreateBody {
  name: string;
  reason: string;
  sourceDocument: string;
  categoryId?: string | null;
}

/** `PATCH /admin/moderation/banned/{id}` — faqat o'zgargan maydonlar (`UpdateBannedItemDto`). */
export type BannedUpdateBody = Partial<BannedCreateBody>;

/** `POST /admin/moderation/checklist` tanasi (`CreateModerationCheckItemDto`). */
export interface CheckCreateBody {
  title: string;
  description?: string | null;
  scope: CheckScope;
  sortOrder?: number;
}

export type CheckUpdateBody = Partial<CheckCreateBody>;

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
 * Audit manbalari: taqiqlar va tekshiruv bandlari — `entityType` bo'yicha (`BannedItem`, `ModerationCheckItem`), qora
 * ro'yxat — `action=lead.blacklist.release` (`entityType` — `Lead`, boshqa lid amallari bilan aralashmasin).
 */
export type ListAuditSource = 'lists' | 'blacklist';

/** Matn chegaralari — backend DTO dagidek (`@MaxLength`). */
export const LIST_LIMITS = { name: 255, reason: 1000, sourceDocument: 500, title: 255, description: 2000, examples: 500, deleteReason: 500 } as const;
