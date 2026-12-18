import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { readBankChange, readRequisitesChange } from '../model/profileModel';
import type { BankChangeInput, BankChangeView, CodeChallenge, RequisitesChangeInput, RequisitesChangeView } from '../model/profileTypes';

/**
 * Optovik profili — BE-25 endpointlari (FE-23 §10): rekvizit va bank o'zgarishi so'rovi (admin tasdiqlaydi), kirish
 * raqamini almashtirish. Kabinetdan rekvizit so'rovi backend sozlamasida o'chiq bo'lsa 501 (eski backendda 404/405) —
 * sahifa «admin orqali» deb tushuntiradi, eski ma'lumot o'zgarmaydi.
 */
const CHALLENGE_KEYS = ['requestId', 'sentTo', 'expiresAt'] as const;
const path = (id: string) => encodeURIComponent(id);

function changeOrThrow<T>(value: T | null): T {
  if (!value) throw new Error('Server javobi kutilgan formatda emas');
  return value;
}

/** Rekvizit o'zgarishi so'rovi: nom, rahbar, manzil va ixtiyoriy asos hujjat (STIR o'zgarmaydi). */
export async function requestRequisitesChange(input: RequisitesChangeInput): Promise<RequisitesChangeView> {
  const { data } = await httpClient.post<unknown>('/wholesaler/profile/requisites-change', input, { timeout: REQUEST_TIMEOUT.action });
  return changeOrThrow(readRequisitesChange(unwrapApiData(data)));
}

export async function cancelRequisitesChange(id: string): Promise<void> {
  await httpClient.delete(`/wholesaler/profile/requisites-change/${path(id)}`, { timeout: REQUEST_TIMEOUT.action });
}

/** Bank o'zgarishi, 1-qadam: yangi hisob va bank xati — kirish raqamiga SMS kod yuboriladi. */
export async function requestBankChange(input: BankChangeInput): Promise<CodeChallenge> {
  const { data } = await httpClient.post<unknown>('/wholesaler/profile/bank-change', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CodeChallenge>(data, CHALLENGE_KEYS);
}

/** 2-qadam: SMS kod — so'rov adminga tushadi (PENDING); tasdiqlanguncha o'tkazma eski hisobga. */
export async function confirmBankChange({ requestId, code }: { requestId: string; code: string }): Promise<BankChangeView> {
  const { data } = await httpClient.post<unknown>(`/wholesaler/profile/bank-change/${path(requestId)}/confirm`, { code }, { timeout: REQUEST_TIMEOUT.action });
  return changeOrThrow(readBankChange(unwrapApiData(data)));
}

export async function cancelBankChange(id: string): Promise<void> {
  await httpClient.delete(`/wholesaler/profile/bank-change/${path(id)}`, { timeout: REQUEST_TIMEOUT.action });
}

/** Kirish raqamini almashtirish, 1-qadam: yangi raqamga SMS kod (5 daqiqa). */
export async function requestPhoneChange(input: { phone: string }): Promise<CodeChallenge> {
  const { data } = await httpClient.post<unknown>('/wholesaler/profile/phone-change', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<CodeChallenge>(data, CHALLENGE_KEYS);
}

/** 2-qadam: kod to'g'ri — raqam almashadi, hamma sessiyalar yopiladi (qayta kirish kerak). */
export async function confirmPhoneChange({ requestId, code }: { requestId: string; code: string }): Promise<{ phone: string }> {
  const { data } = await httpClient.post<unknown>(`/wholesaler/profile/phone-change/${path(requestId)}/confirm`, { code }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<{ phone: string }>(data, ['phone']);
}
