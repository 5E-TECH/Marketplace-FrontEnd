import type { TranslationKey } from '../../../shared/i18n/translations';
import { tashkentClock, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import type { Creative, ProductAuditEntry } from '../model/adminProductTypes';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** «1.6» — kilogramm, nuqta bilan (admin-moderatsiya «1.6 kg»). */
export const formatKg = (grams: number) => String(Math.round(grams / 10) / 100);

/** mm → sm: «32 × 14 × 17». */
export const formatCm = (mm: number) => String(Math.round(mm) / 10);

/** «13.01.2027 17:20» — Toshkent vaqti. */
export const formatStamp = (iso: string) => `${tashkentDay(iso)} ${tashkentClock(Date.parse(iso))}`;

const STATUS_KEYS = ['DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'ARCHIVED', 'OUT_OF_STOCK'];
const statusName = (t: Translate, code: unknown) =>
  typeof code !== 'string' ? '—' : STATUS_KEYS.includes(code) ? t(`status.product.${code}` as TranslationKey) : code;

const PRICE_STATUSES = ['GREEN', 'YELLOW', 'ORANGE', 'RED'];
const priceStatusName = (t: Translate, code: unknown) =>
  typeof code === 'string' && PRICE_STATUSES.includes(code) ? t(`status.price.${code}` as TranslationKey) : '—';

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const money = (value: unknown) => (typeof value === 'number' ? formatMoney(value) : '—');

/** Audit yozuvi → «O'zgarish» matni (`identity.audit.log`: action + meta). Noma'lum amal — kodi bilan. */
export function auditChange(entry: ProductAuditEntry, t: Translate): string {
  const { meta } = entry;
  switch (entry.action) {
    case 'product.certificate': return t('audit.product.certificate', { file: text(meta.fileName) });
    case 'product.certificate.delete': return t('audit.product.certificateDelete');
    case 'product.archive': return t('audit.product.archive');
    case 'product.submit': return t('audit.product.submit', { from: statusName(t, meta.from), to: statusName(t, meta.to) });
    case 'product.approve': return t('audit.product.approve', { from: statusName(t, meta.from ?? 'PENDING_REVIEW'), to: statusName(t, 'ACTIVE') });
    case 'product.reject': return t('audit.product.reject', { reason: text(meta.reason) });
    case 'product.hide': return t('audit.product.hide', { reason: text(meta.reason) });
    case 'product.reactivate': return t('audit.product.reactivate');
    case 'product.update': return t('audit.product.update');
    case 'product.create': return meta.status ? t('audit.product.createStatus', { status: statusName(t, meta.status) }) : t('audit.product.create');
    case 'product.basePrice': return t('audit.product.basePrice', { from: money(meta.from), to: money(meta.to) });
    case 'price.recommended': return t('audit.price.recommended', { base: money(meta.recommendedBase), customer: money(meta.recommended) });
    case 'price.decision': return t('audit.price.decision', { status: priceStatusName(t, meta.status), price: money(meta.price), fee: money(meta.affiliateFee) });
    case 'price.market': return t('audit.price.market', { total: money(meta.competitorTotal), verdict: meta.verdict === 'MOS' || meta.verdict === 'QIMMAT' ? t(`audit.price.market${meta.verdict}`) : '—' });
    case 'pricing.policy.update': {
      const after = (meta.after as Record<string, unknown> | undefined) ?? {};
      const before = (meta.before as Record<string, unknown> | undefined) ?? {};
      const mode = after.deliveryMode;
      const modeText = mode === 'SEPARATE' || mode === 'PARTIAL' || mode === 'FREE' ? t('audit.price.mode', { mode: t(`anarx.modeName.${mode}`) }) : t('audit.price.modeInherit');
      // FE-48: mahsulot darajasidagi ko'rinadigan summalar ham (bo'sh — yuqoridan; merosga qaytarilganda ham ko'rinadi).
      const amounts = [after.visibleCenter, after.visibleAddress, before.visibleCenter, before.visibleAddress];
      const amount = (value: unknown) => (typeof value === 'number' ? t('audit.price.sum', { value: money(value) }) : t('audit.price.inherit'));
      const line = amounts.some((value) => typeof value === 'number')
        ? `${modeText} · ${t('audit.price.amounts', { center: amount(after.visibleCenter), address: amount(after.visibleAddress) })}`
        : modeText;
      // Izoh majburiy (backend `ProductPricePolicyDto.comment`) va audit `meta.comment` da — kim so'radi va nega ko'rinsin.
      const comment = typeof meta.comment === 'string' ? meta.comment.trim() : '';
      return comment ? `${line} · ${t('plv.audit.comment', { comment })}` : line;
    }
    case 'creative.create':
    case 'creative.delete': {
      const type = meta.type === 'VIDEO' || meta.type === 'IMAGE' ? t(`audit.creative.${meta.type}`) : '—';
      if (entry.action === 'creative.create') return t('audit.creative.create', { type });
      // O'chirish sababi majburiy (backend PR 169: `meta.reason`) — audit jadvalida ko'rinadi.
      const reason = text(meta.reason).trim();
      return reason ? t('audit.creative.deleteReason', { type, reason }) : t('audit.creative.delete', { type });
    }
    case 'offer.content': return t('audit.offer.content');
    // BE-45: `meta.pairProductId` — juftlik mahsuloti, `null` — olib tashlangan.
    case 'product.upsell-pair': {
      const pair = meta.pairProductId;
      return typeof pair === 'string' || typeof pair === 'number' ? t('aup.audit.set', { id: String(pair) }) : t('aup.audit.removed');
    }
    default: return entry.action;
  }
}

/** «Video» yoki «Rasm 2/4» — kutubxonadagi tartib bo'yicha. */
export function creativeLabel(creative: Creative, creatives: readonly Creative[], t: Translate): string {
  if (creative.type === 'VIDEO') return t('aoffer.creativeVideo');
  const images = creatives.filter((item) => item.type === 'IMAGE');
  return t('aoffer.creativeImage', { index: images.indexOf(creative) + 1, total: images.length });
}
