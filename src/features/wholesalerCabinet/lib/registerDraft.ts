import type { WholesalerLegalType } from '../model/cabinetTypes';

/** Ro'yxat 2-qadami maydonlari (OPT-1, BE-30): rahbar — taklif §1; manzil va «Nima sotasiz» — ixtiyoriy. */
export type LegalType = NonNullable<WholesalerLegalType>;

export interface CompanyValues {
  legalType?: LegalType;
  name: string;
  tin: string;
  directorName: string;
  address: string;
  description: string;
  bankName: string;
  bankMfo: string;
  /** Ko'rinishda 4 tadan guruhlangan («2020 8000 …»), yuborishda faqat raqamlar. */
  bankAccount: string;
}

export const EMPTY_COMPANY: CompanyValues = {
  name: '',
  tin: '',
  directorName: '',
  address: '',
  description: '',
  bankName: '',
  bankMfo: '',
  bankAccount: '',
};

/**
 * Qoralama — faqat shu qurilmada (taklif: serverda qoralama yo'q). Telefon, kompaniya va bank saqlanadi; shartnoma
 * belgilari saqlanmaydi (optovik-royxat «Ro‘yxatdan chiqasizmi?»).
 */
export interface RegisterDraft {
  phone: string | null;
  company: CompanyValues;
  savedAt: number;
}

const DRAFT_KEY = 'elchi.wholesaler.registerDraft';

export function readRegisterDraft(): RegisterDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<RegisterDraft>;
    if (!value.company || typeof value.savedAt !== 'number') return null;
    return { phone: typeof value.phone === 'string' ? value.phone : null, company: { ...EMPTY_COMPANY, ...value.company }, savedAt: value.savedAt };
  } catch {
    return null;
  }
}

export function saveRegisterDraft(draft: Omit<RegisterDraft, 'savedAt'>): number {
  const savedAt = Date.now();
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedAt }));
  } catch {
    // Saqlash joyi yopiq (maxfiy rejim) — qoralamasiz davom etadi.
  }
  return savedAt;
}

export function clearRegisterDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // e'tiborsiz
  }
}

export const digitsOnly = (value: string | undefined, max: number) => (value ?? '').replace(/\D/g, '').slice(0, max);

/** «20208000405128739001» → «2020 8000 4051 2873 9001». */
export const groupAccount = (value: string | undefined) => digitsOnly(value, 20).replace(/(\d{4})(?=\d)/g, '$1 ');

const trimmed = (value: string) => value.trim();

/** API so'rovi: raqamlar tozalanadi, bo'sh ixtiyoriy maydonlar yuborilmaydi. YaTT da rahbar yo'q. */
export function companyPayload(values: CompanyValues) {
  const legalType = values.legalType ?? 'LEGAL_ENTITY';
  return {
    name: trimmed(values.name),
    legalType,
    tin: digitsOnly(values.tin, 9),
    bankName: trimmed(values.bankName),
    bankMfo: digitsOnly(values.bankMfo, 5),
    bankAccount: digitsOnly(values.bankAccount, 20),
    ...(trimmed(values.address) ? { address: trimmed(values.address) } : {}),
    ...(trimmed(values.description) ? { description: trimmed(values.description) } : {}),
    ...(legalType === 'LEGAL_ENTITY' && trimmed(values.directorName) ? { directorName: trimmed(values.directorName) } : {}),
  };
}

/** Profil → forma (rad etilgan arizani tuzatish). */
export function companyFromProfile(profile: {
  legalType: WholesalerLegalType;
  name: string;
  tin: string | null;
  directorName?: string | null;
  address?: string | null;
  description?: string | null;
  bankName?: string | null;
  bankMfo?: string | null;
  bankAccount?: string | null;
}): CompanyValues {
  return {
    legalType: profile.legalType ?? undefined,
    name: profile.name,
    tin: profile.tin ?? '',
    directorName: profile.directorName ?? '',
    address: profile.address ?? '',
    description: profile.description ?? '',
    bankName: profile.bankName ?? '',
    bankMfo: profile.bankMfo ?? '',
    bankAccount: groupAccount(profile.bankAccount ?? ''),
  };
}
