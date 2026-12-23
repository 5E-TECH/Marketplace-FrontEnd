import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import type {
  CampaignForm,
  CampaignStatus,
  RepeatCampaignInput,
  RepeatCampaignSegment,
  RepeatCampaignSettings,
  RepeatSharePeriod,
} from '../model/repeatPurchaseTypes';

/**
 * Takroriy xarid qoidalari (FE-83). Kampaniya chegaralari — taklif DTO (docs/api-taklif/fe-83-takroriy-xarid.md §2.1)
 * bilan bir xil: forma xatoda so'rov yubormaydi (server 400 ga yetmaydi). Ulush foizi bu yerda YO'Q — doim serverdan.
 */
export const CAMPAIGN_LIMITS = {
  nameMin: 3,
  nameMax: 80,
  ttlMin: 24,
  ttlMax: 168,
  idleMax: 365,
  /** Rejalashtirish ko'pi bilan 30 kun oldinga. */
  aheadDays: 30,
  /** Sukut: oxirgi 14 kunda buyurtmasi yo'qlar (chastota cheklovi bilan bir xil). */
  idleDefault: 14,
  /** Sozlama kelmaguncha taklif muddati (SF-14 taklifi bilan bir xil). */
  ttlDefault: 72,
} as const;

export const TTL_PRESETS = [24, 72, 168] as const;
export const IDLE_PRESETS = [14, 30, 60] as const;

export type CampaignFormError = 'name' | 'productId' | 'categoryId' | 'range' | 'idleDays' | 'channels' | 'offerTtlHours' | 'sendAt';

export function emptyCampaignForm(settings?: Pick<RepeatCampaignSettings, 'offerTtlHours'> | null): CampaignForm {
  return {
    name: '',
    productId: '',
    source: 'SAME_PRODUCT',
    categoryId: '',
    deliveredFrom: '',
    deliveredTo: '',
    idleDays: String(CAMPAIGN_LIMITS.idleDefault),
    channels: ['SMS'],
    offerTtlHours: String(settings?.offerTtlHours ?? CAMPAIGN_LIMITS.ttlDefault),
    when: 'now',
    sendDay: '',
    sendTime: '10:00',
  };
}

const intOf = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : null);

/** «2027-01-15» + «10:00» (Toshkent) → ISO; noto'g'ri bo'lsa `null`. */
export function tashkentInstant(day: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const ms = Date.parse(`${day}T${time}:00+05:00`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** Forma xatolari; `now` — rejalashtirilgan vaqtni tekshirish uchun (o'tmish yoki 30 kundan keyin). */
export function campaignFormErrors(form: CampaignForm, now: number): CampaignFormError[] {
  const errors: CampaignFormError[] = [];
  const name = form.name.trim();
  if (name.length < CAMPAIGN_LIMITS.nameMin || name.length > CAMPAIGN_LIMITS.nameMax) errors.push('name');
  if (!form.productId) errors.push('productId');
  if (form.source === 'CATEGORY' && !form.categoryId) errors.push('categoryId');
  if (form.deliveredFrom && form.deliveredTo && form.deliveredFrom > form.deliveredTo) errors.push('range');
  if (form.idleDays.trim()) {
    const idle = intOf(form.idleDays);
    if (idle === null || idle > CAMPAIGN_LIMITS.idleMax) errors.push('idleDays');
  }
  if (!form.channels.length) errors.push('channels');
  const ttl = intOf(form.offerTtlHours);
  if (ttl === null || ttl < CAMPAIGN_LIMITS.ttlMin || ttl > CAMPAIGN_LIMITS.ttlMax) errors.push('offerTtlHours');
  if (form.when === 'later') {
    const at = tashkentInstant(form.sendDay, form.sendTime);
    const ms = at ? Date.parse(at) : NaN;
    if (!at || ms <= now || ms > now + CAMPAIGN_LIMITS.aheadDays * 86_400_000) errors.push('sendAt');
  }
  return errors;
}

/** Forma → so'rov tanasi (`RepeatCampaignInputDto`): bo'sh shartlar yuborilmaydi. */
export function toCampaignInput(form: CampaignForm): RepeatCampaignInput {
  const segment: RepeatCampaignSegment = { source: form.source };
  if (form.source === 'CATEGORY' && form.categoryId) segment.categoryId = form.categoryId;
  if (form.deliveredFrom) segment.deliveredFrom = form.deliveredFrom;
  if (form.deliveredTo) segment.deliveredTo = form.deliveredTo;
  const idle = intOf(form.idleDays);
  if (idle !== null) segment.idleDays = idle;
  return {
    productId: form.productId,
    segment,
    channels: [...form.channels].sort(),
    offerTtlHours: intOf(form.offerTtlHours) ?? CAMPAIGN_LIMITS.ttlDefault,
    sendAt: form.when === 'later' ? tashkentInstant(form.sendDay, form.sendTime) : null,
  };
}

/** Ko'rib chiqilgan so'rov va joriy forma bir xilmi (namuna eskirmaganmi). */
export function sameCampaignInput(a: RepeatCampaignInput, b: RepeatCampaignInput): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Yuborish/holat yangilanadigan kampaniya: rejalashtirilgan yoki yuborilmoqda. */
export const isCampaignLive = (status: CampaignStatus) => status === 'SCHEDULED' || status === 'SENDING';

/** Konversiya foizi (butun): bo'luvchi 0 — `null` («—»). Faqat ko'rinish — sonlarning o'zi serverdan. */
export function rate(part: number, whole: number): number | null {
  if (!whole || whole < 0) return null;
  return Math.round((part / whole) * 100);
}

/** Sotuvchi davri: «Hamma vaqt», «Shu oy», «O‘tgan oy», «30 kun» (Toshkent kuni). */
export const SHARE_PERIODS = ['all', 'month', 'prevMonth', 'days30'] as const;
export type SharePeriod = (typeof SHARE_PERIODS)[number];

export function sharePeriodRange(period: SharePeriod, now: number): RepeatSharePeriod {
  const today = tashkentDate(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  if (period === 'month') return { from: monthStart, to: today };
  if (period === 'prevMonth') {
    const prevEnd = addDays(monthStart, -1);
    return { from: `${prevEnd.slice(0, 7)}-01`, to: prevEnd };
  }
  if (period === 'days30') return { from: addDays(today, -29), to: today };
  return {};
}

/** `?davr=` qiymati → davr (noma'lum — «Hamma vaqt»). */
export const sharePeriodOf = (value: string | null): SharePeriod =>
  (SHARE_PERIODS as readonly string[]).includes(value ?? '') ? (value as SharePeriod) : 'all';

/** Telefon maydoni → `+998XXXXXXXXX` (BE-108 `@Matches(/^\+998\d{9}$/)`); to'liq bo'lmasa `null`. */
export function consentPhone(local: string): string | null {
  const digits = local.replace(/\D/g, '');
  const rest = digits.length === 12 && digits.startsWith('998') ? digits.slice(3) : digits;
  return /^\d{9}$/.test(rest) ? `+998${rest}` : null;
}

/** BE-108 izohi ≤ 500 belgi. */
export const REVOKE_NOTE_MAX = 500;

/** Ulush foizi (`PATCH …/settings` qoidasi): 0 ≤ x ≤ 99,99, ko'pi bilan 2 xona kasr; vergul ham qabul qilinadi. */
export function parsePercent(text: string): number | null {
  const value = text.trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(value)) return null;
  const number = Number(value);
  return number >= 0 && number <= 99.99 ? number : null;
}
