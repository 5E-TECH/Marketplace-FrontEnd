import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { deviceBindingTranslations } from '../../../shared/i18n/deviceBindingTranslations';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { deviceTitle, parseDeviceInfo, readSessionReplaced } from './boundDevice';

const t = (key: TranslationKey, params: Record<string, string | number> = {}) => Object.entries(params)
  .reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), (deviceBindingTranslations.uz as Record<string, string>)[key] ?? key);

const httpError = (status: number, data: unknown) => {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('fail', 'ERR', config, null, { status, statusText: '', headers: {}, config, data });
};

/** FE-69 (TEL-10, taklif BE-94): 401 `SESSION_REPLACED` va qurilma nomi. */
describe('boundDevice', () => {
  it('401 SESSION_REPLACED — kim va qachon; boshqa 401 va 403 — null', () => {
    const at = '2026-12-23T09:41:00.000Z';
    expect(readSessionReplaced(httpError(401, { errorCode: 'SESSION_REPLACED', replacedBy: { client: 'WEB', browser: 'Chrome', os: 'Windows', model: null, at } })))
      .toEqual({ device: { client: 'WEB', model: null, browser: 'Chrome', os: 'Windows' }, at });
    // Qurilma ma'lum emas (bo'sh `replacedBy`) — qator ko'rsatilmaydi, sahifa baribir chiqadi.
    expect(readSessionReplaced(httpError(401, { errorCode: 'SESSION_REPLACED', replacedBy: { at: 'yaroqsiz' } }))).toEqual({ device: null, at: null });
    expect(readSessionReplaced(httpError(401, { errorCode: 'SESSION_REPLACED' }))).toEqual({ device: null, at: null });
    expect(readSessionReplaced(httpError(401, { message: 'Token bekor qilingan, qayta tizimga kiring' }))).toBeNull();
    expect(readSessionReplaced(httpError(403, { errorCode: 'SESSION_REPLACED' }))).toBeNull();
    expect(readSessionReplaced(new Error('tarmoq'))).toBeNull();
  });

  it('qurilma nomi: ilova modeli va tizimi, brauzer · tizim; hech narsa bo‘lmasa — umumiy nom', () => {
    expect(deviceTitle(parseDeviceInfo({ client: 'APP', model: 'Samsung Galaxy A54', os: 'Android' }), t)).toBe('Samsung Galaxy A54 · Android ilova');
    expect(deviceTitle(parseDeviceInfo({ client: 'APP', os: 'Android' }), t)).toBe('Android ilova');
    expect(deviceTitle(parseDeviceInfo({ client: 'APP', model: 'Redmi Note 12' }), t)).toBe('Redmi Note 12 · mobil ilova');
    expect(deviceTitle(parseDeviceInfo({ client: 'APP' }), t)).toBe('Mobil ilova');
    expect(deviceTitle(parseDeviceInfo({ client: 'WEB', browser: 'Chrome', os: 'Windows' }), t)).toBe('Chrome · Windows');
    expect(deviceTitle(parseDeviceInfo({ client: 'WEB', os: 'macOS' }), t)).toBe('macOS');
    // Tanilmagan `client` — brauzer; bo'sh qatorlar — yo'q.
    expect(deviceTitle(parseDeviceInfo({ client: 'TV', browser: '  ' }), t)).toBe('Brauzer');
    expect(deviceTitle(parseDeviceInfo(null), t)).toBe('Brauzer');
  });
});
