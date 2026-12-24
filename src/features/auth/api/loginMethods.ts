import axios from 'axios';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { httpClient } from '../../../shared/api/httpClient';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { SMS_LOGIN_ENV, SMS_LOGIN_OVERRIDE } from '../../../shared/config/features';
import { parseLoginMethods, resolveSmsLogin, type LoginMethods } from '../model/smsLogin';

const LOGIN_METHODS_KEY = ['auth', 'login-methods'] as const;

/**
 * Kirish rejimi (BE-140 `GET /auth/login-methods`, ochiq yo'l, token kerak emas) → `{smsLogin}`. Server bermasa (BE-140
 * gacha bo'lgan backend — 404, tarmoq xatosi) — `null`, shunda build bayrog'i amal qiladi; xato kirishni to'xtatmaydi.
 */
export async function getLoginMethods(signal?: AbortSignal): Promise<LoginMethods | null> {
  try {
    const response = await httpClient.get<unknown>('/auth/login-methods', { signal });
    return parseLoginMethods(unwrapApiData(response.data));
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    return null;
  }
}

/** Sotuvchi va optovik SMS kod bilan kiradimi (`true`) yoki telefon va parol bilan (`false`). */
export function useSmsLogin(): boolean {
  const query = useQuery({
    queryKey: LOGIN_METHODS_KEY,
    queryFn: ({ signal }) => getLoginMethods(signal),
    enabled: SMS_LOGIN_OVERRIDE === null,
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  return resolveSmsLogin({ override: SMS_LOGIN_OVERRIDE, server: query.data, env: SMS_LOGIN_ENV });
}

/**
 * Server rejimni xato bilan aytdi (sozlama sahifa ochilgandan keyin o'zgardi yoki `login-methods` javob bermagan): 409
 * `SMS_LOGIN_DISABLED` — SMS yo'li yopiq, sahifa darhol parol shakliga o'tadi; 409 `SMS_LOGIN_ENABLED` — parol bilan hisob
 * ochilmaydi, «Yangi hisob» xodim rollariga qaytadi.
 */
export function markSmsLogin(client: QueryClient, smsLogin: boolean): void {
  const methods: LoginMethods = { smsLogin };
  client.setQueryData(LOGIN_METHODS_KEY, methods);
}
