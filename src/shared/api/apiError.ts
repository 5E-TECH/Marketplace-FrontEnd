import axios from 'axios';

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
  | 'SOFTPHONE_NOT_AVAILABLE'
  // Masofadan ishlash (FE-50 taklifi): telefon/planshetdan ish joyi faqat admin ruxsati bilan.
  | 'REMOTE_WORK_REQUIRED'
  | 'REMOTE_WORK_ENDING'
  | 'REMOTE_WORK_NOT_OPERATOR'
  | 'REMOTE_WORK_USER_BLOCKED'
  // Mijoz shikoyatlari (BE-67): sotuvchisiz lid, holat mos emas, chora shikoyatga mos emas.
  | 'COMPLAINT_NO_AFFILIATE'
  | 'COMPLAINT_STATUS_CONFLICT'
  | 'COMPLAINT_MEASURE_NOT_APPLICABLE';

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
  'SOFTPHONE_NOT_AVAILABLE',
  'REMOTE_WORK_REQUIRED',
  'REMOTE_WORK_ENDING',
  'REMOTE_WORK_NOT_OPERATOR',
  'REMOTE_WORK_USER_BLOCKED',
  'COMPLAINT_NO_AFFILIATE',
  'COMPLAINT_STATUS_CONFLICT',
  'COMPLAINT_MEASURE_NOT_APPLICABLE',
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
  if (/^Cannot (GET|POST|PUT|PATCH|DELETE) \//.test(trimmed)) return MISSING_ROUTE_MESSAGE;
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


const CODE_MESSAGES: Record<ApiErrorCode, string> = {
  VALIDATION_ERROR: 'Kiritilgan ma’lumotda xato bor. Tekshirib qayta yuboring.',
  BUSINESS_RULE_VIOLATION: 'Bu amalni bajarib bo‘lmaydi.',
  UNAUTHENTICATED: 'Sessiya tugadi. Qayta tizimga kiring.',
  FORBIDDEN: 'Bu amal uchun ruxsatingiz yo‘q.',
  NOT_FOUND: 'So‘ralgan ma’lumot topilmadi.',
  CONFLICT: 'Bu ma’lumot allaqachon mavjud.',
  INVALID_STATE: 'Joriy holatda bu amalni bajarib bo‘lmaydi.',
  INSUFFICIENT_STOCK: 'Omborda yetarli qoldiq yo‘q.',
  RATE_LIMITED: 'Juda ko‘p urinish bo‘ldi. Biroz kutib, qayta urinib ko‘ring.',
  PAYLOAD_TOO_LARGE: 'Yuborilgan fayl juda katta.',
  INTERNAL_ERROR:
    'Serverda vaqtinchalik xato yuz berdi. Birozdan keyin qayta urinib ko‘ring.',
  LEAD_QUEUE_EMPTY: 'Navbatda lid yo‘q. Yangi lid kelganda «Keyingi lid» yana ishlaydi.',
  OPERATOR_ON_BREAK: 'Siz tanaffusdasiz. Lid olish uchun holatni «Onlayn» qiling.',
  OPERATOR_OFFLINE: 'Siz oflaynsiz. Lid olish uchun holatni «Onlayn» qiling.',
  BOOKING_LIMIT_REACHED: 'Bronlaringiz to‘la. Avval bron qilingan lidlarga natija kiriting.',
  ADDRESS_NOT_CONFIRMED: 'Manzil tasdiqlanmagan. Avval mijoz manzilini tasdiqlang.',
  LANDING_NOT_OPEN: 'Sahifa hozir ariza qabul qilmaydi.',
  OUT_OF_STOCK: 'Omborda bu tovar qolmagan.',
  LEAD_NOT_TRANSFERABLE: 'Bu lidni o‘tkazib bo‘lmaydi: u navbatda yoki operatorda emas.',
  LEAD_NOT_REJECTED: 'Faqat «Rad etildi» holatidagi lid qayta ochiladi.',
  ACTIVE_LEAD_EXISTS: 'Shu raqam va mahsulotda faol lid bor — qayta ochib bo‘lmaydi.',
  FRAUD_INCIDENT_CLOSED: 'Hodisa yopilgan — qaror allaqachon qabul qilingan.',
  FRAUD_ACTION_NOT_APPLICABLE: 'Bu chora shu hodisaga mos emas.',
  WRONG_ITEM: 'Boshqa tovar skanerlandi — bu posilkada yo‘q.',
  TELEPHONY_NOT_CONFIGURED: 'Telefoniya ulanmagan. Natijani qo‘lda kiriting.',
  TELEPHONY_FAILED: 'Telefoniya qo‘ng‘iroqni boshlamadi. Qayta urinib ko‘ring.',
  OPERATOR_PHONE_MISSING: 'Sizga telefon biriktirilmagan. Admin ichki raqam yoki mobil raqam kiritadi.',
  CALL_REQUEST_EXPIRED: 'Qo‘ng‘iroq so‘rovi eskirdi. Tugmani qayta bosing.',
  CALL_ACTIVE: 'Tugamagan qo‘ng‘iroq bor. Avval uni tugating.',
  CALL_REQUIRED: 'Avval qo‘ng‘iroq qiling: bu natijani tizim qo‘ng‘iroqdan aniqlaydi.',
  CALL_OUTCOME_MISMATCH: 'Natija qo‘ng‘iroq holatiga mos emas. Tizim aniqlagan natijani tasdiqlang.',
  RECORDING_NOT_READY: 'Yozuv hali tayyor emas. Birozdan keyin qayta oching.',
  SOFTPHONE_NOT_AVAILABLE: 'Brauzer softfoni berilmagan. Qo‘ng‘iroq stol telefoniga keladi.',
  REMOTE_WORK_REQUIRED: 'Ish joyi telefon va planshetda faqat admin ruxsati bilan ochiladi.',
  REMOTE_WORK_ENDING: 'Masofadan ishlash o‘chirildi — yangi lid berilmaydi.',
  REMOTE_WORK_NOT_OPERATOR: 'Masofadan ishlash faqat operatorga beriladi.',
  REMOTE_WORK_USER_BLOCKED: 'Bloklangan xodimga ruxsat berib bo‘lmaydi.',
  COMPLAINT_NO_AFFILIATE: 'Lid sotuvchi sahifasidan emas — shikoyat sotuvchiga bog‘lanmaydi.',
  COMPLAINT_STATUS_CONFLICT: 'Shikoyat holati o‘zgargan — boshqa admin ko‘rib chiqmoqda yoki yopgan.',
  COMPLAINT_MEASURE_NOT_APPLICABLE: 'Shikoyatda kreativ yo‘q — «Kreativni o‘chirish» mumkin emas.',
};

const MISSING_ROUTE_MESSAGE = 'Bu amal serverda hali yoqilmagan. Keyinroq qayta urinib ko‘ring.';

const CONNECTION_ERROR_MESSAGE =
  'Server bilan bog‘lanib bo‘lmadi. Qayta urinib ko‘ring.';

const TIMEOUT_MESSAGE = 'Tizim javob bermadi. Internet aloqasini tekshirib, qayta urinib ko‘ring.';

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
  if (isTimeoutError(error)) return TIMEOUT_MESSAGE;
  if (axios.isAxiosError(error)) {
    const serverMessage = readServerMessage(getResponseData(error));
    if (serverMessage) return serverMessage;

    const code = getApiErrorCode(error);
    if (code) return CODE_MESSAGES[code];

    const status = error.response?.status;
    if (status && status >= 500) return CODE_MESSAGES.INTERNAL_ERROR;

    return CONNECTION_ERROR_MESSAGE;
  }

  return error instanceof Error ? error.message : CONNECTION_ERROR_MESSAGE;
}
