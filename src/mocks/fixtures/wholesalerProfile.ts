import type { components } from '../../generated/api-types';
import { mockBankChangeView, type MockBankChange, type MockInboundWholesaler } from './inbound';

/**
 * Optovik profili mocki (FE-23, optovik-profil): rekvizit so'rovlari va SMS kod so'rovlari (bank o'zgarishi, kirish
 * raqami). Bank so'rovi optovik yozuvining o'zida (`bankChangeRequest`) — admin kartasi (fe-25 §8) bilan bitta manba.
 * Mock SMS kodi — 123456; kod 5 daqiqa amal qiladi.
 */
export const MOCK_PROFILE_CODE = '123456';
export const PROFILE_CODE_TTL_MS = 5 * 60_000;

/** Rekvizit so'rovi — backend `WholesalerRequisitesChangeViewDto` shaklida saqlanadi (kabinetda PENDING yoki REJECTED). */
export type MockRequisitesChange = components['schemas']['WholesalerRequisitesChangeViewDto'];

export type MockCodeChallenge =
  | { kind: 'bank'; requestId: string; wholesalerId: string; sentTo: string; expiresAt: string; bankName: string; bankMfo: string; bankAccount: string; documentId: string; fileName: string }
  | { kind: 'phone'; requestId: string; wholesalerId: string; userId: string; sentTo: string; expiresAt: string };

/** Rad etilgan bank so'rovi (admin «Rad etish», fe-25 §8): optovik kabinetida «rad etildi» va sabab ko'rinadi. */
export interface MockBankRejection {
  change: MockBankChange;
  note: string | null;
  decidedAt: string;
}

/**
 * So'rovlar optovik yozuviga bog'langan (WeakMap) — `resetMockDb()` yozuvlarni qayta yaratganda o'zi tozalanadi;
 * SMS kod so'rovlari ID bo'yicha (har biri yangi ID).
 */
export const profileStore = {
  requisites: new WeakMap<MockInboundWholesaler, MockRequisitesChange>(),
  bankRejections: new WeakMap<MockInboundWholesaler, MockBankRejection>(),
  challenges: new Map<string, MockCodeChallenge>(),
  seq: 0,
};

export function nextProfileId(prefix: string): string {
  profileStore.seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${profileStore.seq.toString()}`;
}

/**
 * Profil javobining so'rov maydonlari: shartnomaning qog'oz nusxasi (taklif fe-25 §3, backendda yo'q), rekvizit
 * so'rovi va bank so'rovi — kabinetda tekshiruvdagi yoki rad etilgani (backend kabi). `cabinetProfile` shuni qo'shadi.
 */
export function profileExtras(item: MockInboundWholesaler) {
  // Ochiq bank so'rovi bo'lmasa — oxirgi rad etilgani (`REJECTED`, izoh va vaqt bilan).
  const rejected = item.bankChangeRequest ? null : profileStore.bankRejections.get(item);
  return {
    contractFile: item.contractFile ? { fileName: item.contractFile.fileName, uploadedAt: item.contractFile.uploadedAt, uploadedBy: item.contractFile.uploadedBy } : null,
    requisitesChangeRequest: profileStore.requisites.get(item) ?? null,
    bankChangeRequest: item.bankChangeRequest ? mockBankChangeView(item.bankChangeRequest) : rejected ? mockBankChangeView(rejected.change, rejected) : null,
  };
}
