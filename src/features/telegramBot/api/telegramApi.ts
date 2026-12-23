import { activeLanguage } from '../../../shared/i18n/activeLanguage';
import { translate } from '../../../shared/i18n/useTranslation';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import type { TelegramConnection, TelegramDisconnectReason, TelegramLink, TelegramStatus, TelegramTopic, UpdateTelegramTopicBody } from '../model/telegramTypes';

/**
 * Telegram bot API si (FE-59) — backend BE-84 `telegram-notifications.controller.ts`, faqat AFFILIATE va WHOLESALER
 * (boshqa rol — 403). Foydalanuvchi tokendan, so'rovda ID yo'q:
 * - `GET /notifications/telegram` — ulanish va shu rolning xabar turlari;
 * - `POST /notifications/telegram/link` — bir martalik havola (10 daqiqa; bot yoqilmagan — 503 `TELEGRAM_NOT_CONFIGURED`,
 *   Telegram javob bermadi — 503 `TELEGRAM_UNAVAILABLE`; daqiqasiga 5 tadan ko'p — 429);
 * - `DELETE /notifications/telegram` — uzish (kutayotgan havola ham bekor);
 * - `PATCH /notifications/telegram/topics/{topic}` `{ enabled }` — tur faqat Telegram’da yoqiladi yoki o'chadi; rolga
 *   tegishli bo'lmagan tur — 404.
 */

const formatError = () => new Error(translate(activeLanguage(), 'apiError.format'));
const STATUSES: readonly TelegramStatus[] = ['NOT_LINKED', 'ACTIVE', 'DISCONNECTED'];
const REASONS: readonly TelegramDisconnectReason[] = ['CABINET', 'BOT', 'BLOCKED'];
const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
const date = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);

function readTopic(value: unknown): TelegramTopic {
  const topic = readDto<TelegramTopic>(value, ['key', 'title', 'enabled']);
  if (typeof topic.key !== 'string' || !topic.key || typeof topic.enabled !== 'boolean') throw formatError();
  return { key: topic.key, title: typeof topic.title === 'string' ? topic.title : topic.key, enabled: topic.enabled };
}

/** `TelegramConnectionDto`: noma'lum holat yoki turlar ro'yxati yo'q — tushunarli xato (sahifa «undefined» chizmaydi). */
export function readTelegramConnection(value: unknown): TelegramConnection {
  const data = readDto<TelegramConnection>(value, ['available', 'status', 'topics']);
  if (!STATUSES.includes(data.status) || !Array.isArray(data.topics)) throw formatError();
  return {
    available: data.available === true,
    status: data.status,
    username: text(data.username),
    linkedAt: date(data.linkedAt),
    disconnectedAt: date(data.disconnectedAt),
    disconnectReason: REASONS.includes(data.disconnectReason as TelegramDisconnectReason) ? data.disconnectReason : null,
    topics: data.topics.map(readTopic),
  };
}

/**
 * Havola faqat `https://t.me/…` bo'lsa olinadi: u `href` ga va QR kodga tushadi — boshqa sxema (javascript:, http:)
 * ko'rsatilmaydi.
 */
export function readTelegramLink(value: unknown): TelegramLink {
  const link = readDto<TelegramLink>(value, ['url', 'expiresAt']);
  if (typeof link.url !== 'string' || !/^https:\/\/t\.me\/[A-Za-z0-9_]+\?start=[A-Za-z0-9_-]+$/.test(link.url) || !date(link.expiresAt)) throw formatError();
  return { url: link.url, expiresAt: link.expiresAt };
}

export async function getTelegramConnection(signal?: AbortSignal): Promise<TelegramConnection> {
  const { data } = await httpClient.get<unknown>('/notifications/telegram', { signal });
  return readTelegramConnection(data);
}

export async function createTelegramLink(): Promise<TelegramLink> {
  const { data } = await httpClient.post<unknown>('/notifications/telegram/link');
  return readTelegramLink(data);
}

export async function disconnectTelegram(): Promise<TelegramConnection> {
  const { data } = await httpClient.delete<unknown>('/notifications/telegram');
  return readTelegramConnection(data);
}

export async function setTelegramTopic(topic: string, enabled: boolean): Promise<TelegramConnection> {
  const body: UpdateTelegramTopicBody = { enabled };
  const { data } = await httpClient.patch<unknown>(`/notifications/telegram/topics/${encodeURIComponent(topic)}`, body);
  return readTelegramConnection(data);
}
