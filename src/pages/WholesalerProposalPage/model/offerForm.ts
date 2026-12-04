import type { ProductProposal } from '../../../features/wholesalerCabinet/api/cabinetApi';
import type { ProductDraft, ProductDraftImage } from '../../../features/wholesalerCabinet/lib/productDraft';
import type { CabinetProduct } from '../../../features/wholesalerCabinet/model/cabinetTypes';

/**
 * Mahsulot taklifi formasi (optovik-taklif, OPT-2): qiymatlar kiritilgandek (kg va sm — vergul bilan ham), rasmlar —
 * yuklangan URL lar. Backendga — gramm va millimetr (`CreateProductDto`).
 */
export interface OfferValues {
  name: string;
  categoryId: string;
  description: string;
  basePrice: number | null;
  weightKg: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  images: ProductDraftImage[];
}

export type OfferField = 'name' | 'categoryId' | 'description' | 'images' | 'weightKg' | 'lengthCm' | 'widthCm' | 'heightCm' | 'basePrice';

/** Xatolar ro'yxati tartibi — forma tartibida (tepadagi ro'yxat va birinchi xatoga surish). */
export const OFFER_FIELDS: readonly OfferField[] = ['name', 'categoryId', 'description', 'images', 'weightKg', 'lengthCm', 'widthCm', 'heightCm', 'basePrice'];

export type OfferErrors = Partial<Record<OfferField, 'required' | 'invalid'>>;

export const EMPTY_OFFER: OfferValues = { name: '', categoryId: '', description: '', basePrice: null, weightKg: '', lengthCm: '', widthCm: '', heightCm: '', images: [] };

/** «2,4» → 2.4; bo'sh, nol yoki manfiy — null. */
export function parseDecimal(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(value) && value > 0 ? value : null;
}

/** 2400 g → «2.4»; 300 mm → «30». */
const toUnit = (value: number | null, divisor: number) => (value && value > 0 ? String(Math.round((value / divisor) * 1000) / 1000) : '');

const fileNameOf = (url: string) => {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '') || url;
  } catch {
    return url.split('/').pop() || url;
  }
};

export function offerFromDraft(draft: ProductDraft): OfferValues {
  return {
    name: draft.name, categoryId: draft.categoryId ?? '', description: draft.description, basePrice: draft.basePrice,
    weightKg: draft.weightKg, lengthCm: draft.lengthCm, widthCm: draft.widthCm, heightCm: draft.heightCm, images: draft.images,
  };
}

/** Rad etilgan (yoki boshqa) mahsulotdan nusxa: rasmlar — o'sha URL lar (qayta yuklanmaydi). */
export function offerFromProduct(product: CabinetProduct): OfferValues {
  const urls = product.images.length ? product.images : product.imageUrl ? [product.imageUrl] : [];
  return {
    name: product.name, categoryId: product.categoryId ?? '', description: product.description ?? '', basePrice: product.basePrice,
    weightKg: toUnit(product.weightGrams, 1000), lengthCm: toUnit(product.lengthMm, 10), widthCm: toUnit(product.widthMm, 10), heightCm: toUnit(product.heightMm, 10),
    images: urls.map((url) => ({ url, fileName: fileNameOf(url) })),
  };
}

export function validateOffer(values: OfferValues): OfferErrors {
  const errors: OfferErrors = {};
  if (!values.name.trim()) errors.name = 'required';
  if (!values.categoryId) errors.categoryId = 'required';
  if (!values.description.trim()) errors.description = 'required';
  if (!values.images.length) errors.images = 'required';
  for (const field of ['weightKg', 'lengthCm', 'widthCm', 'heightCm'] as const) {
    if (!values[field].trim()) errors[field] = 'required';
    else if (parseDecimal(values[field]) === null) errors[field] = 'invalid';
  }
  if (values.basePrice === null || values.basePrice <= 0) errors.basePrice = 'required';
  return errors;
}

export const weightGramsOf = (values: Pick<OfferValues, 'weightKg'>) => {
  const kg = parseDecimal(values.weightKg);
  return kg === null ? null : Math.max(1, Math.round(kg * 1000));
};

const mmOf = (cm: string) => Math.max(1, Math.round((parseDecimal(cm) ?? 0) * 10));

/** Backend tanasi: birinchi rasm — asosiy (`imageUrl`). Faqat `validateOffer` o'tgach chaqiriladi. */
export function offerProposal(values: OfferValues): ProductProposal {
  const images = values.images.map((image) => image.url);
  return {
    name: values.name.trim(),
    categoryId: values.categoryId,
    description: values.description.trim(),
    basePrice: values.basePrice ?? 0,
    weightGrams: weightGramsOf(values) ?? 0,
    lengthMm: mmOf(values.lengthCm),
    widthMm: mmOf(values.widthCm),
    heightMm: mmOf(values.heightCm),
    imageUrl: images[0],
    images,
  };
}

/** Qoralama bilan solishtirish uchun barqaror ko'rinish (rasm — faqat URL tartibi). */
export const offerSnapshot = (values: OfferValues) => JSON.stringify({ ...values, name: values.name.trim(), description: values.description.trim(), images: values.images.map((image) => image.url) });

export type OfferChange = 'name' | 'categoryId' | 'description' | 'basePrice' | 'size' | 'images';

/** Oxirgi saqlashdan keyin nima o'zgardi («bazaviy narx va 1 ta rasm»): rasmlar — qo'shilgan/olingan soni. */
export function offerChanges(values: OfferValues, saved: OfferValues): { fields: OfferChange[]; images: number } {
  const fields: OfferChange[] = [];
  if (values.name.trim() !== saved.name.trim()) fields.push('name');
  if (values.categoryId !== saved.categoryId) fields.push('categoryId');
  if (values.description.trim() !== saved.description.trim()) fields.push('description');
  if (values.basePrice !== saved.basePrice) fields.push('basePrice');
  if ((['weightKg', 'lengthCm', 'widthCm', 'heightCm'] as const).some((field) => values[field].trim() !== saved[field].trim())) fields.push('size');
  const before = new Set(saved.images.map((image) => image.url));
  const after = new Set(values.images.map((image) => image.url));
  const images = [...after].filter((url) => !before.has(url)).length + [...before].filter((url) => !after.has(url)).length;
  if (images) fields.push('images');
  return { fields, images };
}

/**
 * Davolash va'dasi (optovik-taklif 1.5, TZ: reklamada taqiqlangan): tavsifda shunday so'z bo'lsa — ogohlantirish,
 * yuborish yopilmaydi (yakuniy qarorni admin moderatsiyada qiladi). Topilgan jumla qaytadi.
 */
const CLAIM_PATTERNS = [
  /[^.!?\n]*\b(davola\p{L}*|shifo\s+be\p{L}*|tuzat(adi|ib\s+yuboradi)\s+kasallik\p{L}*|kasallik\p{L}*\s+(yo['‘’]q\s+qil|ketkaz)\p{L}*)[^.!?\n]*/iu,
  /[^.!?\n]*(лечит|лечение|излеч\p{L}*|исцел\p{L}*|вылеч\p{L}*)[^.!?\n]*/iu,
  /[^.!?\n]*\b(cures?|heals?|treats?\s+(disease|illness)\p{L}*)\b[^.!?\n]*/iu,
];

export function medicalClaim(text: string): string | null {
  for (const pattern of CLAIM_PATTERNS) {
    const match = pattern.exec(text);
    if (match) return match[0].trim();
  }
  return null;
}

/** Yetkazish rejimi — umumiy qoida (kabinet narx hisobi bilan bir xil). */
export { deliveryModeOf } from '../../../features/wholesalerCabinet/lib/deliveryMode';
