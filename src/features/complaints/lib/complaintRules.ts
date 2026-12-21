import {
  AD_CHANNELS,
  COMPLAINT_LIMITS,
  COMPLAINT_REASONS,
  type AdChannel,
  type CloseComplaintBody,
  type CloseDraft,
  type Complaint,
  type ComplaintDraft,
  type ComplaintMeasure,
  type ComplaintReason,
  type CreateComplaintBody,
} from '../model/complaintTypes';

/**
 * Shikoyat qoidalari (FE-47): matnni yig'ish, oyna va yopish shakli tekshiruvi, yuboriladigan tana. Backend shikoyatda
 * faqat bitta `text` saqlaydi — sabab va reklama joyi shu matn qatorlariga yoziladi. Matn adminga boradi va bazada
 * qoladi, shuning uchun interfeys tilidan qat'i nazar o'zbekcha yoziladi (admin ro'yxati sababni shu qatordan taniydi).
 */

/** Bazaga yoziladigan sabab nomlari (o'zbekcha, operator-shikoyat taxtasidagi matn). */
export const REASON_TEXT: Record<ComplaintReason, string> = {
  FAKE_DISCOUNT: 'Soxta chegirma yoki «faqat bugun»',
  CURE_PROMISE: 'Davolash va’dasi',
  PRICE_DELIVERY: 'Narx yoki yetkazish boshqacha aytilgan',
  PREVIOUS_ORDER: 'Oldingi buyurtma bo‘yicha muammo',
  OTHER: 'Boshqa',
};

const CHANNEL_TEXT: Record<AdChannel, string> = {
  INSTAGRAM: 'Instagram',
  TELEGRAM: 'Telegram',
  FACEBOOK: 'Facebook',
  TIKTOK: 'TikTok',
  YOUTUBE: 'YouTube',
  OTHER: 'boshqa joyda',
};

const CHANNEL_PREFIX = 'Reklama: ';
const WORDS_PREFIX = 'Mijoz so‘zlari: ';

/** Mijoz so'zlari chegarasi: sabab va reklama qatorlari bilan birga matn 2000 belgidan oshmaydi. */
export const WORDS_MAX = 1800;

/** Shikoyat matni: 1-qator — sabab, 2 — reklama joyi (tanlansa), 3 — mijoz so'zlari (yozilsa). */
export function composeComplaintText(draft: Pick<ComplaintDraft, 'reason' | 'channel' | 'words'>): string {
  const lines = [draft.reason ? REASON_TEXT[draft.reason] : ''];
  if (draft.channel) lines.push(`${CHANNEL_PREFIX}${CHANNEL_TEXT[draft.channel]}`);
  const words = draft.words.trim();
  if (words) lines.push(`${WORDS_PREFIX}${words}`);
  return lines.filter(Boolean).join('\n');
}

export interface ParsedComplaintText {
  /** Oynadan yozilgan shikoyat — sabab taniladi; boshqa yo'l bilan yozilgan matnda `null`. */
  reason: ComplaintReason | null;
  channel: string | null;
  /** Mijoz so'zlari yoki (sabab tanilmasa) butun matn. */
  words: string;
}

/** Admin ko'rinishi: matndan sabab, reklama joyi va mijoz so'zlari (oynadan yozilmagan matn — o'zgarishsiz). */
export function parseComplaintText(text: string): ParsedComplaintText {
  const [first = '', ...rest] = text.split('\n');
  const reason = COMPLAINT_REASONS.find((key) => REASON_TEXT[key] === first.trim()) ?? null;
  if (!reason) return { reason: null, channel: null, words: text.trim() };
  let channel: string | null = null;
  const words: string[] = [];
  for (const line of rest) {
    if (!channel && !words.length && line.startsWith(CHANNEL_PREFIX)) channel = line.slice(CHANNEL_PREFIX.length).trim();
    else words.push(line.startsWith(WORDS_PREFIX) && !words.length ? line.slice(WORDS_PREFIX.length) : line);
  }
  return { reason, channel, words: words.join('\n').trim() };
}

export type DraftError = 'reasonRequired' | 'wordsRequired' | 'wordsTooLong';

/** Oyna xatolari: sabab majburiy; «Boshqa» — mijoz so'zlari majburiy (operator-shikoyat holatlari 2-kadr). */
export function complaintDraftErrors(draft: ComplaintDraft): { reason?: DraftError; words?: DraftError } {
  const errors: { reason?: DraftError; words?: DraftError } = {};
  if (!draft.reason) errors.reason = 'reasonRequired';
  const words = draft.words.trim();
  if (draft.reason === 'OTHER' && !words) errors.words = 'wordsRequired';
  else if (words.length > WORDS_MAX) errors.words = 'wordsTooLong';
  return errors;
}

export type ComplaintTarget = { leadId: string } | { orderId: string };

/**
 * `POST /admin/complaints` tanasi — backend `CreateComplaintDto` dagi maydonlargina (`forbidNonWhitelisted`): lid YOKI
 * buyurtma, matn; admin — manba va (tanlasa) kreativ. Operator manba yubormaydi — backend uni o'zi qo'yadi.
 */
export function createComplaintBody(target: ComplaintTarget, draft: ComplaintDraft, admin: boolean): CreateComplaintBody {
  const body: CreateComplaintBody = { ...target, text: composeComplaintText(draft) };
  if (admin && draft.source) body.source = draft.source;
  if (admin && draft.creativeId) body.creativeId = draft.creativeId;
  return body;
}

export type CloseError = 'choiceRequired' | 'commentRequired' | 'commentTooLong' | 'creativeMissing';

/**
 * Yopish tekshiruvi (TC2, TC4): admin chorani ongli tanlaydi — kamida bitta chora yoki aniq «Chorasiz yopish»; izoh
 * majburiy (backend: bo'shliqsiz, ≤ 1000); «Kreativni o'chirish» — faqat kreativ bog'langan shikoyatda.
 */
export function closeDraftErrors(draft: CloseDraft, complaint: Pick<Complaint, 'creativeId'>): CloseError[] {
  const errors: CloseError[] = [];
  if (!draft.measures.length && !draft.noMeasure) errors.push('choiceRequired');
  if (draft.measures.includes('REMOVE_CREATIVE') && !complaint.creativeId) errors.push('creativeMissing');
  const comment = draft.comment.trim();
  if (!comment) errors.push('commentRequired');
  else if (comment.length > COMPLAINT_LIMITS.comment) errors.push('commentTooLong');
  return errors;
}

/** Chora belgisi: chora tanlansa «Chorasiz» olinadi (ikkalasi birga bo'lmaydi). */
export function toggleMeasure(draft: CloseDraft, measure: ComplaintMeasure): CloseDraft {
  const measures = draft.measures.includes(measure) ? draft.measures.filter((item) => item !== measure) : [...draft.measures, measure];
  return { ...draft, measures, noMeasure: measures.length ? false : draft.noMeasure };
}

/** «Chorasiz yopish»: belgilansa choralar tozalanadi. */
export function setNoMeasure(draft: CloseDraft, value: boolean): CloseDraft {
  return { ...draft, noMeasure: value, measures: value ? [] : draft.measures };
}

/** `POST /admin/complaints/{id}/close` tanasi: izoh (qirqilgan) va choralar; «Chorasiz» — bo'sh ro'yxat. */
export function closeComplaintBody(draft: CloseDraft): CloseComplaintBody {
  return { comment: draft.comment.trim(), measures: draft.noMeasure ? [] : [...draft.measures] };
}

/**
 * Lid va buyurtma kartasidagi shikoyatlar: backend ro'yxati lid/buyurtma bo'yicha filtrlamaydi (taklif) — sotuvchi
 * bo'yicha olingan sahifadan shu lid yoki shu buyurtmaniki ajratiladi. Buyurtma kartasida lid bo'yicha yozilgani ham
 * (buyurtma keyin yaratilgan bo'lsa `orderId` bo'sh) ko'rinadi.
 */
export function relatedComplaints(items: readonly Complaint[], target: { leadId?: string | null; orderId?: string | null }): Complaint[] {
  return items.filter((item) => (target.leadId ? item.leadId === target.leadId : false) || (target.orderId ? item.orderId === target.orderId : false));
}

export const isChannel = (value: string): value is AdChannel => (AD_CHANNELS as readonly string[]).includes(value);
