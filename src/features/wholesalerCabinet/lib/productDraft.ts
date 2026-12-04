/**
 * Mahsulot taklifi qoralamasi (optovik-taklif «Qoralamani saqlash», optovik-mahsulotlar «Qoralama · faqat sizda»).
 * Backendda optovik qoralamasi yo'q (BE-30: taklif darhol PENDING_REVIEW) — qoralama shu qurilmada, foydalanuvchi
 * bo'yicha alohida saqlanadi (taklif §4 `draft`). Rasm — yuklangan URL (fayl qayta yuklanmaydi), sertifikat saqlanmaydi.
 */
export interface ProductDraftImage {
  url: string;
  fileName: string;
}

export interface ProductDraft {
  id: string;
  savedAt: number;
  name: string;
  categoryId: string | null;
  description: string;
  basePrice: number | null;
  /** Forma qiymatlari — kg va sm (kiritilgandek, vergul bilan ham). */
  weightKg: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  images: ProductDraftImage[];
  /** Rad etilgan mahsulotdan «Yangi taklif sifatida tuzatish». */
  sourceId?: string | null;
}

const KEY = 'elchi.wholesaler.productDrafts';
const keyFor = (userId: string) => `${KEY}.${userId}`;

function isDraft(value: unknown): value is ProductDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<ProductDraft>;
  return typeof draft.id === 'string' && typeof draft.savedAt === 'number' && typeof draft.name === 'string' && Array.isArray(draft.images);
}

export function readProductDrafts(userId: string | undefined): ProductDraft[] {
  if (!userId) return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyFor(userId)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isDraft).sort((a, b) => b.savedAt - a.savedAt) : [];
  } catch {
    return [];
  }
}

export function readProductDraft(userId: string | undefined, id: string | null): ProductDraft | null {
  return id ? readProductDrafts(userId).find((draft) => draft.id === id) ?? null : null;
}

/** Saqlaydi (bir xil `id` almashtiriladi) va saqlangan vaqtni qaytaradi. */
export function saveProductDraft(userId: string | undefined, draft: Omit<ProductDraft, 'savedAt'>): number {
  const savedAt = Date.now();
  if (!userId) return savedAt;
  const rest = readProductDrafts(userId).filter((item) => item.id !== draft.id);
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify([{ ...draft, savedAt }, ...rest]));
  } catch {
    // Xotira to'la yoki yopiq rejim — qoralama saqlanmaydi, forma ishlashda davom etadi.
  }
  return savedAt;
}

export function deleteProductDraft(userId: string | undefined, id: string): void {
  if (!userId) return;
  const rest = readProductDrafts(userId).filter((item) => item.id !== id);
  try {
    if (rest.length) localStorage.setItem(keyFor(userId), JSON.stringify(rest));
    else localStorage.removeItem(keyFor(userId));
  } catch {
    // e'tiborsiz
  }
}

export const newDraftId = () => `draft-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Bo'sh qoralama — hech narsa kiritilmagan (saqlashga arzimaydi). */
export const isEmptyDraft = (draft: Pick<ProductDraft, 'name' | 'description' | 'basePrice' | 'images' | 'weightKg'>) =>
  !draft.name.trim() && !draft.description.trim() && draft.basePrice === null && !draft.images.length && !draft.weightKg.trim();
