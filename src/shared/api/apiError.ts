import axios from 'axios';
import { activeLanguage } from '../i18n/activeLanguage';
import { translate } from '../i18n/useTranslation';

/**
 * Backend beradigan barqaror xato kodlari — API_CONTRACT.md §1.5.
 * Matn o'zgarishi mumkin, kod — yo'q; shuning uchun mantiq shu kodga tayanadi.
 */
type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'BUSINESS_RULE_VIOLATION'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_STATE'
  | 'INSUFFICIENT_STOCK'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'INTERNAL_ERROR'
  // Lid-sotuv (BE-25 shartnomasi): operator navbati, lid va landing.
  | 'LEAD_QUEUE_EMPTY'
  | 'OPERATOR_ON_BREAK'
  | 'OPERATOR_OFFLINE'
  | 'BOOKING_LIMIT_REACHED'
  | 'ADDRESS_NOT_CONFIRMED'
  | 'LANDING_NOT_OPEN'
  | 'OUT_OF_STOCK'
  // Admin va nazoratchi (BE-35, BE-42): lidni o'tkazish va qayta ochish.
  | 'LEAD_NOT_TRANSFERABLE'
  | 'LEAD_NOT_REJECTED'
  | 'ACTIVE_LEAD_EXISTS'
  // BE-141 (taklif, fe-108): lid «Takror» bilan yopilgan — mijoz bog'langan boshqa arizasini tasdiqlagan (409).
  | 'LINKED_LEAD_CONFIRMED'
  | 'FRAUD_INCIDENT_CLOSED'
  | 'FRAUD_ACTION_NOT_APPLICABLE'
  // Ombor (BE-19): yig'ishda buyurtmada yo'q tovar skanerlandi.
  | 'WRONG_ITEM'
  // Telefoniya (BE-15): server qo'ng'irog'i, natija tekshiruvi (TEL-4) va yozuv; softfon — taklif (FE-10).
  | 'TELEPHONY_NOT_CONFIGURED'
  | 'TELEPHONY_FAILED'
  | 'OPERATOR_PHONE_MISSING'
  | 'CALL_REQUEST_EXPIRED'
  | 'CALL_ACTIVE'
  | 'CALL_REQUIRED'
  | 'CALL_OUTCOME_MISMATCH'
  | 'RECORDING_NOT_READY'
  // BE-52: yozuv saqlash muddati tugagan (recording-link 404) va nizo belgisi yo'q (DELETE dispute 409).
  | 'RECORDING_EXPIRED'
  | 'CALL_DISPUTE_MISSING'
  | 'SOFTPHONE_NOT_AVAILABLE'
  // Masofadan ishlash (BE-78): ruxsatsiz operator telefon yoki planshetdan — 403; mobil raqamsiz — «Keyingi lid» va
  // qo'ng'iroq 409.
  | 'REMOTE_ACCESS_DENIED'
  | 'OPERATOR_MOBILE_MISSING'
  // Bitta hisob — bitta qurilma (FE-69, taklif BE-94): operator boshqa qurilmadan kirdi — bu qurilmadagi sessiya tugadi (401).
  | 'SESSION_REPLACED'
  // Mijoz shikoyatlari (BE-67): sotuvchisiz lid, holat mos emas, chora shikoyatga mos emas.
  | 'COMPLAINT_NO_AFFILIATE'
  | 'COMPLAINT_STATUS_CONFLICT'
  | 'COMPLAINT_MEASURE_NOT_APPLICABLE'
  // Chiquvchi raqamlar to‘plami (BE-93): raqam bor, almashtirilgan yoki almashtirilmoqda.
  | 'PHONE_NUMBER_EXISTS'
  | 'PHONE_NUMBER_REPLACED'
  | 'PHONE_NUMBER_REPLACING'
  // Akademiya (BE-85): bugungi test urinishlari tugadi — 429.
  | 'ACADEMY_ATTEMPTS_EXHAUSTED'
  // Telegram bot (BE-84): bot serverda yoqilmagan yoki Telegram javob bermadi (havola olishda 503).
  | 'TELEGRAM_NOT_CONFIGURED'
  | 'TELEGRAM_UNAVAILABLE'
  // Jonli qo'ng'iroqlar (FE-67 taklifi): tinglash, shivirlash, qo'shilish.
  | 'CALL_NOT_ACTIVE'
  | 'MONITOR_BUSY'
  | 'MONITOR_ACTIVE'
  | 'MONITOR_NOT_FOUND'
  | 'MONITOR_UNSUPPORTED'
  // BE-140 (FE-107): SMS kod o'chiq — SMS kod, ro'yxat, tiklash va optovik raqam/bank almashtirish yopiq (409); SMS yoqiq —
  // parol bilan hisob ochilmaydi (409); vaqtinchalik parol almashtirilmaguncha boshqa yo'llar yopiq (403).
  | 'SMS_LOGIN_DISABLED'
  | 'SMS_LOGIN_ENABLED'
  | 'PASSWORD_CHANGE_REQUIRED';

const API_ERROR_CODES: readonly ApiErrorCode[] = [
  'VALIDATION_ERROR',
  'BUSINESS_RULE_VIOLATION',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'INVALID_STATE',
  'INSUFFICIENT_STOCK',
  'RATE_LIMITED',
  'PAYLOAD_TOO_LARGE',
  'INTERNAL_ERROR',
  'LEAD_QUEUE_EMPTY',
  'OPERATOR_ON_BREAK',
  'OPERATOR_OFFLINE',
  'BOOKING_LIMIT_REACHED',
  'ADDRESS_NOT_CONFIRMED',
  'LANDING_NOT_OPEN',
  'OUT_OF_STOCK',
  'LEAD_NOT_TRANSFERABLE',
  'LEAD_NOT_REJECTED',
  'ACTIVE_LEAD_EXISTS',
  'LINKED_LEAD_CONFIRMED',
  'FRAUD_INCIDENT_CLOSED',
  'FRAUD_ACTION_NOT_APPLICABLE',
  'WRONG_ITEM',
  'TELEPHONY_NOT_CONFIGURED',
  'TELEPHONY_FAILED',
  'OPERATOR_PHONE_MISSING',
  'CALL_REQUEST_EXPIRED',
  'CALL_ACTIVE',
  'CALL_REQUIRED',
  'CALL_OUTCOME_MISMATCH',
  'RECORDING_NOT_READY',
  'RECORDING_EXPIRED',
  'CALL_DISPUTE_MISSING',
  'SOFTPHONE_NOT_AVAILABLE',
  'REMOTE_ACCESS_DENIED',
  'OPERATOR_MOBILE_MISSING',
  'SESSION_REPLACED',
  'COMPLAINT_NO_AFFILIATE',
  'COMPLAINT_STATUS_CONFLICT',
  'COMPLAINT_MEASURE_NOT_APPLICABLE',
  'PHONE_NUMBER_EXISTS',
  'PHONE_NUMBER_REPLACED',
  'PHONE_NUMBER_REPLACING',
  'ACADEMY_ATTEMPTS_EXHAUSTED',
  'TELEGRAM_NOT_CONFIGURED',
  'TELEGRAM_UNAVAILABLE',
  'CALL_NOT_ACTIVE',
  'MONITOR_BUSY',
  'MONITOR_ACTIVE',
  'MONITOR_NOT_FOUND',
  'MONITOR_UNSUPPORTED',
  'SMS_LOGIN_DISABLED',
  'SMS_LOGIN_ENABLED',
  'PASSWORD_CHANGE_REQUIRED',
];

const MAX_MESSAGE_LENGTH = 160;

/** axios javob tanasi `any` — mantiqqa `unknown` bo'lib kiradi. */
function getResponseData(error: unknown): unknown {
  return axios.isAxiosError(error) ? error.response?.data : undefined;
}

/** Server matni ishonchsiz uzunlikda bo'lsa ko'rsatmaymiz. */
function readServerMessage(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || !('message' in data)) {
    return null;
  }

  const message: unknown = data.message;
  const candidate: unknown = Array.isArray(message)
    ? message.find((item): item is string => typeof item === 'string')
    : message;

  if (typeof candidate !== 'string') {
    return null;
  }

  const trimmed = candidate.trim();
  // NestJS: yo'l backendda yo'q («Cannot POST /api/v1/…») — taklif endpointi hali qo'shilmagan. Inglizcha texnik matn emas.
  if (/^Cannot (GET|POST|PUT|PATCH|DELETE) \//.test(trimmed)) return missingRouteMessage();
  return trimmed && trimmed.length <= MAX_MESSAGE_LENGTH ? trimmed : null;
}

/** Javobdagi `errorCode` — tanilmagan kod bo'lsa null. Mantiq matnga emas, shu kodga tayanadi. */
/** Validatsiya xatosidagi maydonlar (`details[].field`, backend AllExceptionsFilter) — forma xatoni o'sha maydon ostida ko'rsatadi. */
export function getApiErrorFields(error: unknown): string[] {
  const data = getResponseData(error);
  if (typeof data !== 'object' || data === null || !('details' in data) || !Array.isArray(data.details)) return [];
  return (data.details as unknown[]).flatMap((item) => {
    const field: unknown = typeof item === 'object' && item !== null && 'field' in item ? item.field : null;
    return typeof field === 'string' && field ? [field] : [];
  });
}

/**
 * Backend tanimaydigan maydonlar: global `ValidationPipe` `forbidNonWhitelisted` → 400, `details[]` da
 * `{ field, error: 'property X should not exist' }`. Oddiy validatsiya xatosi (qiymat noto'g'ri) bu ro'yxatga kirmaydi.
 */
export function getApiUnknownFields(error: unknown): string[] {
  const data = getResponseData(error);
  if (typeof data !== 'object' || data === null || !('details' in data) || !Array.isArray(data.details)) return [];
  return (data.details as unknown[]).flatMap((item) => {
    if (typeof item !== 'object' || item === null) return [];
    const record = item as Record<string, unknown>;
    const text = [record.error, record.message].find((value): value is string => typeof value === 'string') ?? '';
    return typeof record.field === 'string' && record.field && /should not exist/i.test(text) ? [record.field] : [];
  });
}

export function getApiErrorCode(error: unknown): ApiErrorCode | null {
  const data = getResponseData(error);
  if (typeof data !== 'object' || data === null || !('errorCode' in data)) {
    return null;
  }

  const errorCode: unknown = data.errorCode;
  return API_ERROR_CODES.includes(errorCode as ApiErrorCode)
    ? (errorCode as ApiErrorCode)
    : null;
}


/** `errorCode` bo'yicha zaxira matn — interfeys tilida (FE-65). */
const codeMessage = (code: ApiErrorCode) => translate(activeLanguage(), `apiError.code.${code}`);

/**
 * Backend `message` i hozir faqat o'zbekcha (FE-65). Interfeys boshqa tilda bo'lsa, ma'nosi kodning o'zida turgan xatolar
 * (navbat bo'sh, tanaffus, qo'ng'iroq…) — kod matni shu tilda. Umumiy kodlarda sabab server matnida — u qoladi.
 */
const SERVER_TEXT_CODES: ReadonlySet<ApiErrorCode> = new Set(['VALIDATION_ERROR', 'BUSINESS_RULE_VIOLATION', 'CONFLICT', 'INVALID_STATE', 'NOT_FOUND']);

const missingRouteMessage = () => translate(activeLanguage(), 'apiError.missingRoute');

const connectionErrorMessage = () => translate(activeLanguage(), 'apiError.connection');

const timeoutMessage = () => translate(activeLanguage(), 'apiError.timeout');

/** HTTP holat kodi (javob kelgan bo'lsa). */
export function getApiErrorStatus(error: unknown): number | null {
  return axios.isAxiosError(error) ? error.response?.status ?? null : null;
}

/** So'rov `timeout` dan oshdi (axios `ECONNABORTED` / `ETIMEDOUT`). */
export function isTimeoutError(error: unknown): boolean {
  return axios.isAxiosError(error) && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
}

/**
 * Server so'rovni rad etdi (4xx: validatsiya, ruxsat, topilmadi) — qayta urinish yordam bermaydi, serverning sababi
 * ko'rsatiladi. 401 (sessiya), 408 (kutish) va 429 (cheklov) — bu yerga kirmaydi.
 */
export function isClientRejection(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return status !== undefined && status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429;
}

/**
 * Sessiya tugadi (401): tokenni yangilab bo'lmadi — «Sessiya tugadi» yoki «Hisobingiz bloklandi» oynasi buni o'zi
 * ko'rsatadi, shuning uchun amalning alohida xato xabari chiqarilmaydi (FE-15, real backend: rol yoki blok).
 */
export function isSessionEnded(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 401;
}

/**
 * Aloqa xatosi: javob kelmadi (internet yo'q, timeout) yoki server 5xx — so'rovni keyin qayta yuborish mumkin
 * (ombor skan navbati, umumiy-aloqa-uzildi). 4xx — qayta yuborilmaydi.
 */
export function isConnectionError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return !status || status >= 500 || isTimeoutError(error);
}

/**
 * «Xato raqami» (umumiy-xato-yuklanish): backend har xatoga `requestId` beradi —
 * foydalanuvchi uni yordamga aytadi, server logidan aynan shu so'rov topiladi.
 */
export function getApiRequestId(error: unknown): string | null {
  const data = getResponseData(error);
  if (typeof data !== 'object' || data === null || !('requestId' in data)) return null;
  const requestId: unknown = data.requestId;
  return typeof requestId === 'string' && /^[\w.:-]{1,80}$/.test(requestId) ? requestId : null;
}

/** 429 javobidagi `Retry-After` (soniya) — «[soniya] dan keyin qayta urinib ko‘ring» uchun. */
export function getRetryAfterSeconds(error: unknown): number | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 429) return null;
  const header: unknown = error.response.headers['retry-after'];
  const seconds = typeof header === 'string' ? Number(header) : typeof header === 'number' ? header : Number.NaN;
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.ceil(seconds), 3600) : null;
}

/**
 * Foydalanuvchiga ko'rsatiladigan xabar. Tartib: server matni (aniqroq) →
 * errorCode bo'yicha standart matn → ulanish xatosi.
 */
export function getApiErrorMessage(error: unknown): string {
  if (isTimeoutError(error)) return timeoutMessage();
  if (axios.isAxiosError(error)) {
    const code = getApiErrorCode(error);
    if (code && activeLanguage() !== 'uz' && !SERVER_TEXT_CODES.has(code)) return codeMessage(code);

    const serverMessage = readServerMessage(getResponseData(error));
    if (serverMessage) return serverMessage;

    if (code) return codeMessage(code);

    const status = error.response?.status;
    if (status && status >= 500) return codeMessage('INTERNAL_ERROR');

    return connectionErrorMessage();
  }

  return error instanceof Error ? error.message : connectionErrorMessage();
}
