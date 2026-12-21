import type {
  BroadcastChannel,
  BroadcastDraft,
  BroadcastInput,
  BroadcastStatus,
  SegmentForm,
  SellerQuality,
  SellerSegment,
} from '../model/broadcastTypes';

/**
 * Ommaviy xabar qoidalari — backenddagidek (BE-87 `admin-notification.dto.ts`, `seller-segment.service.ts`,
 * `broadcast.service.ts`): sarlavha 255, matn 2000 belgi, bo'sh emas; faollik 1..90 kun; sanalar YYYY-MM-DD,
 * «dan» «gacha» dan katta emas; kategoriya va offer — musbat son (bigint satr).
 */
export const BROADCAST_LIMITS = { title: 255, body: 2000, minActiveDays: 1, maxActiveDays: 90 } as const;

/** Sifat — admin «Sotuvchilar» dagi (BE-55 `sellerQuality`, oxirgi 30 kun) bilan bir xil qiymatlar. */
export const SELLER_QUALITIES: readonly SellerQuality[] = ['OK', 'LOW', 'NOT_RATED'];

/** Qo'shimcha kanallar (kabinet xabari doim): SMS pulli, e-pochta. Telegram — keyingi bosqichda. */
export const EXTRA_CHANNELS: readonly BroadcastChannel[] = ['sms', 'email'];

/** Faollik uchun tez tanlovlar (kun). Istalgan 1..90 son ham yoziladi. */
export const ACTIVE_DAY_PRESETS = [7, 30, 90] as const;

const BIGINT_ID = /^[1-9]\d{0,18}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const emptySegment = (): SegmentForm => ({ activeDays: '', categoryId: '', quality: '', registeredFrom: '', registeredTo: '' });
export const emptyDraft = (): BroadcastDraft => ({ segment: emptySegment(), offerId: '', channels: [], title: '', body: '' });

/** Haqiqiy kalendar sanasi (2026-02-30 — yo'q), backend `validDay` kabi. */
export function isCalendarDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

export type SegmentError = 'activeDays' | 'categoryId' | 'registeredFrom' | 'registeredTo' | 'range';

/** Segment oynasidagi xatolar (backend 400 ga yetmasin). Bo'sh maydon — shart yo'q, xato emas. */
export function segmentErrors(form: SegmentForm): SegmentError[] {
  const errors: SegmentError[] = [];
  const days = form.activeDays.trim();
  if (days && (!/^\d+$/.test(days) || Number(days) < BROADCAST_LIMITS.minActiveDays || Number(days) > BROADCAST_LIMITS.maxActiveDays)) errors.push('activeDays');
  if (form.categoryId && !BIGINT_ID.test(form.categoryId)) errors.push('categoryId');
  if (form.registeredFrom && !isCalendarDay(form.registeredFrom)) errors.push('registeredFrom');
  if (form.registeredTo && !isCalendarDay(form.registeredTo)) errors.push('registeredTo');
  if (!errors.length && form.registeredFrom && form.registeredTo && form.registeredFrom > form.registeredTo) errors.push('range');
  return errors;
}

/** Forma → backend segmenti: faqat berilgan shartlar, kalitlar tartibi backend `normalize` dagidek. */
export function segmentFromForm(form: SegmentForm): SellerSegment {
  const segment: SellerSegment = {};
  const days = form.activeDays.trim();
  if (days) segment.activeDays = Number(days);
  if (form.categoryId) segment.categoryId = form.categoryId;
  if (form.quality) segment.quality = form.quality;
  if (form.registeredFrom) segment.registeredFrom = form.registeredFrom;
  if (form.registeredTo) segment.registeredTo = form.registeredTo;
  return segment;
}

/** Backend segmenti → forma (tarixdagi xabarni qayta ochish va qoralama uchun). */
export function formFromSegment(segment: SellerSegment | null | undefined): SegmentForm {
  return {
    activeDays: segment?.activeDays !== undefined ? String(segment.activeDays) : '',
    categoryId: segment?.categoryId ?? '',
    quality: segment?.quality ?? '',
    registeredFrom: segment?.registeredFrom ?? '',
    registeredTo: segment?.registeredTo ?? '',
  };
}

/** Segmentda nechta shart bor (0 — hamma faol sotuvchi). */
export const segmentSize = (segment: SellerSegment | null | undefined): number =>
  segment ? ['activeDays', 'categoryId', 'quality', 'registeredFrom', 'registeredTo'].filter((key) => segment[key as keyof SellerSegment] !== undefined).length : 0;

export type DraftError = 'titleEmpty' | 'titleLong' | 'bodyEmpty' | 'bodyLong' | 'segment';

export function draftErrors(draft: BroadcastDraft): DraftError[] {
  const errors: DraftError[] = [];
  const title = draft.title.trim();
  const body = draft.body.trim();
  if (!title) errors.push('titleEmpty');
  else if (title.length > BROADCAST_LIMITS.title) errors.push('titleLong');
  if (!body) errors.push('bodyEmpty');
  else if (body.length > BROADCAST_LIMITS.body) errors.push('bodyLong');
  if (segmentErrors(draft.segment).length) errors.push('segment');
  return errors;
}

/**
 * Qoralama → `POST /admin/broadcast/preview` tanasi. Yuborishda aynan shu tana + `previewToken` ketadi: token
 * xabar, segment, offer, kanallar va sotuvchilar sonidan hisoblanadi — biror narsa o'zgarsa backend 409 beradi.
 */
export function toBroadcastInput(draft: BroadcastDraft): BroadcastInput {
  const input: BroadcastInput = {
    segment: segmentFromForm(draft.segment),
    channels: [...new Set(draft.channels)].filter((channel) => EXTRA_CHANNELS.includes(channel)).sort(),
    title: draft.title.trim(),
    body: draft.body.trim(),
  };
  if (draft.offerId) input.offerId = draft.offerId;
  return input;
}

/** Ko'rib chiqilgan tana bilan hozirgi qoralama bir xilmi (o'zgargan bo'lsa — qayta ko'rib chiqish kerak). */
export const sameInput = (a: BroadcastInput, b: BroadcastInput): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Yuborish hali tugamagan holatlar — tarix shu paytda tez-tez yangilanadi. */
export const isInProgress = (status: BroadcastStatus): boolean => status === 'QUEUED' || status === 'SENDING';

/** Yuborilgan ulush, %: 0..100 (qabul qiluvchi yo'q — 0). */
export const sentPercent = (sent: number, total: number): number => (total > 0 ? Math.min(100, Math.max(0, Math.round((sent / total) * 100))) : 0);

// ── Qoralama: shu brauzerda (backendda qoralama yo'q) ──────────────────────────────────────────────────────────────

const DRAFT_KEY = 'elchi.broadcastDraft';

const isText = (value: unknown): value is string => typeof value === 'string';

function readDraft(value: unknown): BroadcastDraft | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const segment = (typeof raw.segment === 'object' && raw.segment !== null ? raw.segment : {}) as Record<string, unknown>;
  if (!isText(raw.title) || !isText(raw.body) || !isText(raw.offerId) || !Array.isArray(raw.channels)) return null;
  const quality = SELLER_QUALITIES.find((item) => item === segment.quality) ?? '';
  return {
    segment: {
      activeDays: isText(segment.activeDays) ? segment.activeDays : '',
      categoryId: isText(segment.categoryId) ? segment.categoryId : '',
      quality,
      registeredFrom: isText(segment.registeredFrom) ? segment.registeredFrom : '',
      registeredTo: isText(segment.registeredTo) ? segment.registeredTo : '',
    },
    offerId: raw.offerId,
    channels: raw.channels.filter((channel): channel is BroadcastChannel => EXTRA_CHANNELS.includes(channel as BroadcastChannel)),
    title: raw.title,
    body: raw.body,
  };
}

/** Qoralama bo'sh emasmi (biror maydon to'ldirilgan). */
export const hasDraftContent = (draft: BroadcastDraft): boolean =>
  Boolean(draft.title.trim() || draft.body.trim() || draft.offerId || draft.channels.length || segmentSize(segmentFromForm(draft.segment)));

export function loadBroadcastDraft(): BroadcastDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    return raw ? readDraft(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveBroadcastDraft(draft: BroadcastDraft): void {
  try {
    if (hasDraftContent(draft)) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // saqlab bo'lmasa — qoralama faqat shu oynada qoladi
  }
}

export function removeBroadcastDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // saqlab bo'lmasa — o'chiradigan narsa ham yo'q
  }
}
