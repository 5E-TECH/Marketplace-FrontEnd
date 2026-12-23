import axios from 'axios';
import { CLIENT_PLATFORM_HEADER, currentClientDevice, REMOTE_PLATFORM } from '../lib/clientDevice';
import { currentDeviceId, DEVICE_ID_HEADER } from '../lib/deviceId';

const DEFAULT_API_URL = '/api';

/**
 * Production'da HTTPS majburiy: aks holda token va parollar ochiq ketadi.
 *
 * CHETLASHUV YO'Q (C5.3). Ilgari `VITE_ALLOW_INSECURE_API=true` bilan HTTP'ga
 * ruxsat berish mumkin edi — u domen olinmagan paytdagi vaqtinchalik yechim
 * edi. Domen (elchimarket.uz) 2026-09 dan beri ishlaydi, shuning uchun bayroq
 * butunlay olib tashlandi: qolsa, kimdir uni yoqib qo'yishi va production
 * jimgina HTTPS'siz qolishi mumkin edi.
 */
function resolveApiUrl(value: string | undefined): string {
  const apiUrl = value?.trim() || DEFAULT_API_URL;

  if (import.meta.env.PROD && /^http:\/\//i.test(apiUrl)) {
    throw new Error(
      'Production API manzili HTTPS bo‘lishi kerak: ' + apiUrl,
    );
  }

  return apiUrl.replace(/\/$/, '');
}

export const httpClient = axios.create({
  baseURL: resolveApiUrl(import.meta.env.VITE_API_URL),
  timeout: 10_000,
  // Access token Bearer sarlavhasida ketadi. Refresh token esa backend
  // tomonidan HttpOnly cookie'da beriladi (path: /api/v1/auth) — brauzer uni
  // faqat shu bayroq bilan saqlaydi va qaytaradi. JS cookie'ni o'qiy olmaydi.
  withCredentials: true,
  headers: {
    Accept: 'application/json',
    // CSRF: backend cookie bilan kelgan POST/PUT/PATCH/DELETE ni shu sarlavhasiz
    // 403 bilan rad etadi (`AUTH_TOKENS_IN_BODY=false`). Boshqa sayt oddiy
    // `<form>` bilan maxsus sarlavha yubora olmaydi — qiymati muhim emas.
    'X-Requested-With': 'XMLHttpRequest',
  },
});

// FE-50 (BE-78): telefon yoki planshetdagi ish joyi so'rovlari — `X-Client-Platform: mobile`. Server ruxsatsiz
// operatorni 403 `REMOTE_ACCESS_DENIED` bilan, mobil raqamsizni «Keyingi lid» va qo'ng'iroqda 409
// `OPERATOR_MOBILE_MISSING` bilan rad etadi — ish joyi qaysi rejimda ochilishini server hal qiladi. Faqat `/operator/*`:
// tor oynada kirish va boshqa bo'limlar o'zgarmaydi (telefon brauzerini server User-Agent dan baribir taniydi). YaTT
// ariza va kabineti (FE-57) ish joyi emas, telefon uchun chizilgan — ularga sarlavha qo'yilmaydi.
// CORS so'rov sarlavhalarini qaytaradi (`allowedHeaders` berilmagan), bir domenda — proxy.
const REMOTE_EXEMPT_PATHS = ['/operator/independent/', '/operator/earnings', '/operator/withdrawals'];
const isRemoteChecked = (url: string | undefined) => Boolean(url?.startsWith('/operator/') && !REMOTE_EXEMPT_PATHS.some((path) => url.startsWith(path)));
httpClient.interceptors.request.use((config) => {
  if (isRemoteChecked(config.url) && currentClientDevice() !== 'DESKTOP') config.headers.set(CLIENT_PLATFORM_HEADER, REMOTE_PLATFORM);
  // FE-69 (TEL-10, taklif BE-94): shu brauzerning qurilma ID si — har so'rovda (kirish va refresh ham). Server operatorni
  // bitta qurilmaga bog'laydi; sarlavhani bilmagan server uni e'tiborsiz qoldiradi.
  config.headers.set(DEVICE_ID_HEADER, currentDeviceId());
  return config;
});
