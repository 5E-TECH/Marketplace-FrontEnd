import axios from 'axios';

/** HTTP holat kodi (404 — yozuv yoki hujjat yo'q, 409 — band, 410 — token eskirgan); tarmoq xatosida null. */
export function httpStatus(error: unknown): number | null {
  return axios.isAxiosError(error) ? error.response?.status ?? null : null;
}

/** Backend `errorCode` (masalan `PHONE_ALREADY_REGISTERED`, `OFFER_NOT_ACCEPTED`) — ro'yxatdagi kodlardan tashqari ham. */
export function errorCodeOf(error: unknown): string | null {
  if (!axios.isAxiosError(error)) return null;
  const data: unknown = error.response?.data;
  if (typeof data !== 'object' || data === null) return null;
  const record = data as { errorCode?: unknown; error?: { code?: unknown } };
  const code = record.errorCode ?? record.error?.code;
  return typeof code === 'string' ? code : null;
}
