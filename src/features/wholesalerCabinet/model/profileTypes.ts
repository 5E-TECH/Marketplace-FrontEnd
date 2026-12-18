import type { WholesalerProfile } from './cabinetTypes';

/**
 * Optovik profili (FE-23, optovik-profil): rekvizit va bank o'zgarishi so'rovi, kirish raqamini almashtirish
 * (BE-25, `/wholesaler/profile/*-change`). Optovik o'z rekvizitini o'zgartira olmaydi — kabinetdan so'rov yuboradi,
 * admin tasdiqlaydi; tasdiqlanguncha eskisi amal qiladi. Ko'rinish tiplari `profileModel.ts` dagi o'quvchilardan
 * (backend `WholesalerBankChangeViewDto` / `WholesalerRequisitesChangeViewDto`, `file.fileName` ham o'qiladi).
 */
export type ChangeRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** Bank rekviziti o'zgarishi so'rovi (taklif §10; admin tomoni — fe-25 §8). */
export interface BankChangeView {
  id: string;
  bankName: string;
  bankMfo: string;
  bankAccount: string;
  fileName: string | null;
  requestedAt: string;
  status: ChangeRequestStatus;
  note: string | null;
}

/** Kompaniya rekvizitlari o'zgarishi so'rovi: nom, rahbar, manzil va asos hujjat (STIR o'zgarmaydi). */
export interface RequisitesChangeView {
  id: string;
  name: string;
  directorName: string;
  address: string | null;
  fileName: string | null;
  requestedAt: string;
  status: ChangeRequestStatus;
  note: string | null;
}

/** Profil javobidagi taklif maydoni: shartnomaning qog'oz nusxasi (fe-25 §3 bilan bir xil) — backendda hali yo'q. */
export interface ProfileContractFile {
  fileName: string;
  uploadedAt: string;
  uploadedBy?: string | null;
}

export type CabinetProfileView = WholesalerProfile & {
  contractFile?: ProfileContractFile | null;
};

/** SMS kod so'raldi: so'rov ID si, kod yuborilgan raqam va muddat (bank o'zgarishi, kirish raqami). */
export interface CodeChallenge {
  requestId: string;
  sentTo: string;
  expiresAt: string;
}

export interface RequisitesChangeInput {
  name: string;
  directorName: string;
  address?: string;
  /** Asos hujjat — yopiq hujjat sifatida oldin yuklanadi (`POST /wholesaler/documents`). */
  documentId?: string;
}

export interface BankChangeInput {
  bankName: string;
  bankMfo: string;
  bankAccount: string;
  /** Bank xati — yopiq hujjat (`POST /wholesaler/documents`, KYC). */
  documentId: string;
}
