import axios from 'axios';
import type { TranslationKey } from '../../../shared/i18n/translations';

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Operator qurilmasi (FE-69, TEL-10; taklif BE-94 — docs/api-taklif/fe-69-qurilma-boglash.md): mobil ilova (`APP`,
 * modeli bilan) yoki brauzer (`WEB`). Brauzer va tizim nomini server User-Agent dan chiqaradi (BE-25 sessiyalaridagidek:
 * aniqlanmasa — bo'sh), ilova modelini o'zi yuboradi.
 */
export type DeviceClient = 'APP' | 'WEB';

export interface DeviceInfo {
  client: DeviceClient;
  model: string | null;
  browser: string | null;
  os: string | null;
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : null);
const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});
const isoDate = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);

/** Server qurilma qatori; tanilmagan `client` — brauzer (eng ehtiyotkor ko'rinish). */
export function parseDeviceInfo(value: unknown): DeviceInfo {
  const row = record(value);
  return { client: row.client === 'APP' ? 'APP' : 'WEB', model: text(row.model), browser: text(row.browser), os: text(row.os) };
}

/** «Samsung Galaxy A54 · Android ilova» (dizayn) yoki «Chrome · Windows»; hech narsa ma'lum bo'lmasa — «Mobil ilova» / «Brauzer». */
export function deviceTitle(device: DeviceInfo, t: T): string {
  if (device.client === 'APP') {
    if (device.model && device.os) return t('dvb.device.app', { model: device.model, os: device.os });
    if (device.os) return t('dvb.device.appOs', { os: device.os });
    return device.model ? t('dvb.device.appModel', { model: device.model }) : t('dvb.device.appUnknown');
  }
  const name = [device.browser, device.os].filter(Boolean).join(' · ');
  return name || t('dvb.device.webUnknown');
}

/** 401 `SESSION_REPLACED`: kim (qaysi qurilma) va qachon kirgani — server bermasa `null`, qator ko'rsatilmaydi. */
export interface SessionReplaced {
  device: DeviceInfo | null;
  at: string | null;
}

/**
 * Taklif BE-94: operator boshqa qurilmadan kirdi — bu qurilmadagi so'rov va refresh 401 `errorCode: SESSION_REPLACED`,
 * `replacedBy: {client, model, browser, os, at}`. Hozirgi backendda bu kod yo'q — oddiy «Sessiya tugadi» qoladi.
 */
export function readSessionReplaced(error: unknown): SessionReplaced | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 401) return null;
  const body = record(error.response.data);
  if (body.errorCode !== 'SESSION_REPLACED') return null;
  const by = record(body.replacedBy);
  const known = ['client', 'model', 'browser', 'os'].some((key) => text(by[key]));
  return { device: known ? parseDeviceInfo(by) : null, at: isoDate(by.at) };
}
