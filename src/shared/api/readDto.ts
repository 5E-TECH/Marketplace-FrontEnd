import { unwrapApiData } from './apiResponse';

const FORMAT_ERROR = 'Server javobi kutilgan formatda emas';

const hasKeys = (data: unknown, keys: readonly string[]): data is object =>
  typeof data === 'object' && data !== null && keys.every((key) => key in data);

/**
 * Javobni generatsiya qilingan DTO tipiga o'tkazadi, majburiy maydonlar borligini
 * tekshirib: backend shaklni o'zgartirsa sahifa «undefined» bilan chizilmaydi —
 * tushunarli xato bo'lib, `LoadError` ko'rsatiladi. Maydon tiplarini `contract:check`,
 * `api:check` va generatsiya qilingan tiplar kafolatlaydi.
 */
export function readDto<T extends object>(value: unknown, requiredKeys: readonly (keyof T & string)[]): T {
  const data = unwrapApiData(value);
  if (!hasKeys(data, requiredKeys)) throw new Error(FORMAT_ERROR);
  return data as T;
}

export function readDtoList<T extends object>(value: unknown, requiredKeys: readonly (keyof T & string)[]): T[] {
  const data = unwrapApiData(value);
  if (!Array.isArray(data)) throw new Error(FORMAT_ERROR);
  return data.map((item) => readDto<T>(item, requiredKeys));
}

/**
 * Sahifali ro'yxat (`{ items, total, … }`): sahifa maydonlari bilan birga har qatorning majburiy maydonlari ham
 * tekshiriladi. Eski backend shakli (masalan, lidsiz eski buyurtma qatori) — tushunarli xato va sahifaning
 * `LoadError` holati, qatorlar «undefined» bilan chizilmaydi.
 */
export function readDtoPage<P extends { items: readonly object[] }>(
  value: unknown,
  requiredKeys: readonly (keyof P & string)[],
  itemKeys: readonly (keyof P['items'][number] & string)[],
): P {
  const page = readDto<P>(value, requiredKeys);
  if (!Array.isArray(page.items) || !page.items.every((item) => hasKeys(item, itemKeys))) throw new Error(FORMAT_ERROR);
  return page;
}
