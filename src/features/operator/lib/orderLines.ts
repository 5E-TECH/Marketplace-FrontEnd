import type { LeadCard, LeadItem, LeadProductInfo, LeadUpsell, LeadUpsellOffer, LeadUpsellReason } from '../model/operatorTypes';
import { kgLabel } from './orderRules';

/**
 * Ko'p tovarli buyurtma (FE-29, OPR-4, SAYT-1): formadagi qatorlar va qo'shimcha taklif bloki holati. Summa —
 * faqat serverdan (`price`); bu yerda faqat ko'rsatish: qator nomi, narxi, soni, og'irligi va qoldig'i.
 */

/** Formadagi tovar qatori. Birinchisi — lidning o'z tovari (soni formada, `quote`/`result` `quantity`). */
export interface OrderLine {
  key: string;
  /** Server qatori (ko'p tovarli lidda); bitta tovarli lidda — `null`. */
  itemId: string | null;
  productId: string;
  name: string;
  /** Bir dona narxi — server bergan (sayt narxi, sahifa narxi yoki tasdiqlangan narx). */
  unitPrice: number;
  quantity: number;
  first: boolean;
  /** Operator qo'shgan qo'shimcha tovar (BE-45) — olib tashlash mumkin. */
  upsell: boolean;
  /** Bir dona og'irligi, gramm; noma'lum — `null`. */
  weightGrams: number | null;
  /** Omborda sotuvga bor dona; noma'lum — `null`. */
  available: number | null;
}

/** Saytdagi savatdan yoki qo'shimcha tovar bilan — lidda bir nechta qator (BE-34: bitta tovarli lidda `items` bo'sh). */
export const isMultiItem = (card: Pick<LeadCard, 'items'>) => card.items.length > 1;

/** Qatorlar imzosi (id:son) — qator qo'shilsa, olinsa yoki soni o'zgarsa summa qayta so'raladi. */
export const linesKey = (card: Pick<LeadCard, 'items'>) => (isMultiItem(card) ? card.items.slice(1).map((item) => `${item.itemId}:${item.quantity}`).join(',') : '');

const gramsOf = (kg: number | null | undefined) => (kg == null ? null : Math.round(kg * 1000));

/**
 * Formadagi qatorlar: birinchisi — formadagi son (`draftQuantity`) va «Mahsulot ma'lumoti» qoldig'i bilan; qolganlari —
 * server soni. Og'irlik va qoldiq: qatordagi taklif maydonlari, bo'lmasa (qo'shimcha tovar uchun) juftlik ma'lumoti.
 */
export function orderLines(card: LeadCard, draftQuantity: number, product?: LeadProductInfo | null, pair?: LeadUpsellOffer | null): OrderLine[] {
  const firstWeight = gramsOf(product?.weightKg);
  if (!isMultiItem(card)) {
    return [{
      key: card.product.id,
      itemId: null,
      productId: card.product.id,
      name: card.product.name,
      unitPrice: card.price?.unitPrice ?? product?.salePrice ?? card.product.salePrice,
      quantity: draftQuantity,
      first: true,
      upsell: false,
      weightGrams: firstWeight,
      available: product?.available ?? null,
    }];
  }
  return card.items.map((item: LeadItem, index) => {
    const first = index === 0;
    const fromPair = item.upsell && pair && pair.productId === item.productId ? pair : null;
    return {
      key: item.itemId,
      itemId: item.itemId,
      productId: item.productId,
      name: item.name,
      unitPrice: item.unitPrice,
      quantity: first ? draftQuantity : item.quantity,
      first,
      upsell: item.upsell,
      weightGrams: item.weightGrams ?? (first ? firstWeight : fromPair?.weightGrams ?? null),
      available: first ? product?.available ?? item.available ?? null : item.available ?? fromPair?.stock ?? null,
    };
  });
}

/** Qatorlar og'irligi (gramm, dona × og'irlik) — hammasi ma'lum bo'lsa; aks holda `null` (izohda faqat jami). */
export function weightParts(lines: readonly OrderLine[]): number[] | null {
  if (lines.some((line) => line.weightGrams === null)) return null;
  return lines.map((line) => (line.weightGrams ?? 0) * line.quantity);
}

/** BUY-4: 3 kg gacha — bitta tarif; og'irroq posilkada yetkazish Elchi tarifi bo'yicha qayta hisoblanadi. */
export const BASE_WEIGHT_GRAMS = 3_000;

/** «0.3 kg + 1.2 kg = 1.5 kg» — qatorlar og'irligi ma'lum bo'lsa; aks holda faqat jami (server `weightGrams`). */
export function parcelKg(
  lines: readonly OrderLine[],
  serverGrams: number | null | undefined,
  t: (key: 'opm.weightParts', params: { parts: string; total: string }) => string,
): { text: string; grams: number } | null {
  const parts = weightParts(lines);
  const grams = parts ? parts.reduce((total, part) => total + part, 0) : serverGrams ?? null;
  if (grams === null) return null;
  if (!parts || parts.length < 2) return { text: kgLabel(grams), grams };
  return { text: t('opm.weightParts', { parts: parts.map(kgLabel).join(' + '), total: kgLabel(grams) }), grams };
}

/** Miqdor qoldiqdan ko'p bo'lgan birinchi qator (birinchisidan boshqa — tasdiqlashni yopadi). */
export const overStock = (lines: readonly OrderLine[]) => lines.find((line) => !line.first && line.available !== null && line.quantity > line.available) ?? null;

/**
 * «Qo'shimcha taklif» bloki (operator-upsell.holatlar 2–6):
 * - `none` — mahsulotga juftlik tanlanmagan («Bu mahsulotga qo'shimcha taklif yo'q»);
 * - `added` — juftlik qo'shimcha qator bo'lib qo'shilgan (qator «Qo'shimcha taklif» ostida, alohida blok yo'q);
 * - `closed` — 12-qoida oynasidan tashqari («Hozir 18:05 — … 18:00 gacha»);
 * - `unavailable` — qoldiq tugagan, narx tasdiqlanmagan yoki sotuvda emas (taklif qilinmaydi);
 * - `inLead` — juftlik saytdagi savatda bor (qayta taklif qilinmaydi);
 * - `declined` — shu bronda «Mijoz olmadi» («Qayta taklif»);
 * - `offer` — «Taklif qilish».
 */
export type UpsellView =
  | { kind: 'none' }
  | { kind: 'closed'; from: string; to: string }
  | { kind: 'unavailable'; pair: LeadUpsellOffer; reason: Exclude<LeadUpsellReason, 'IN_LEAD'> }
  | { kind: 'added'; pair: LeadUpsellOffer }
  | { kind: 'inLead'; pair: LeadUpsellOffer }
  | { kind: 'declined'; pair: LeadUpsellOffer }
  | { kind: 'offer'; pair: LeadUpsellOffer };

export function upsellView(upsell: LeadUpsell, items: readonly Pick<LeadItem, 'productId' | 'upsell'>[]): UpsellView {
  const { pair, window } = upsell;
  if (!pair) return { kind: 'none' };
  const line = items.find((item) => item.productId === pair.productId);
  // Qo'shilgan qator oyna yopilgach ham ko'rinadi va olib tashlanadi (backend olib tashlashni oynaga bog'lamaydi).
  if (line?.upsell) return { kind: 'added', pair };
  if (window && !window.open) return { kind: 'closed', from: window.from, to: window.to };
  const reason = pair.unavailableReason;
  if (reason && reason !== 'IN_LEAD') return { kind: 'unavailable', pair, reason };
  if (reason === 'IN_LEAD' || line) return { kind: 'inLead', pair };
  if (upsell.declinedAt) return { kind: 'declined', pair };
  return { kind: 'offer', pair };
}
