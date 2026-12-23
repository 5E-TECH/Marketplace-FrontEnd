import type { TranslationKey } from '../../../shared/i18n/translations';
import { TELEGRAM_TOPIC_KEYS, type TelegramConnection, type TelegramLink, type TelegramTopicKey } from '../model/telegramTypes';

/**
 * Telegram ulash qoidalari (FE-59, BE-84). Sof funksiyalar — vaqt chaqiruvchidan (`now`), soatga bog'liq test yo'q.
 */

/** Havola ochiq turganda holat shu oraliqda so'raladi: botda «Start» bosilgach kabinet bir necha soniyada «Ulangan». */
export const TELEGRAM_LINK_POLL_MS = 3_000;

/** Kartadagi holat: `unavailable` — bot serverda o'chiq va ulanish yo'q (ulash tugmasi chiqmaydi). */
export type TelegramView = 'unavailable' | 'notLinked' | 'active' | 'disconnected';

export function telegramView(connection: TelegramConnection): TelegramView {
  if (connection.status === 'ACTIVE') return 'active';
  if (!connection.available) return 'unavailable';
  return connection.status === 'DISCONNECTED' ? 'disconnected' : 'notLinked';
}

/** Holat belgisi: so'z va rang (komponentlar-E §2). Bot o'chiq bo'lsa ham ulanish holati yoziladi. */
export function telegramStatusChip(connection: TelegramConnection): { key: TranslationKey; tone: 'success' | 'warning' | 'neutral' } {
  if (connection.status === 'ACTIVE') return { key: 'tg.status.ACTIVE', tone: 'success' };
  if (connection.status === 'DISCONNECTED') return { key: 'tg.status.DISCONNECTED', tone: 'warning' };
  return { key: 'tg.status.NOT_LINKED', tone: 'neutral' };
}

/** Havolaning qolgan soniyalari (0 dan kam emas). */
export function linkSecondsLeft(link: TelegramLink, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(link.expiresAt) - now) / 1000));
}

export const isLinkExpired = (link: TelegramLink, now: number) => linkSecondsLeft(link, now) === 0;

/** «9:05» — qolgan vaqt daqiqa:soniya. */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/**
 * Holatni tez-tez so'rash kerakmi: havola oynasi ochiq, havola eskirmagan va hali ulanmagan. Ulangach yoki havola
 * eskirgach so'rash to'xtaydi (TC3, TC5).
 */
export function shouldPollLink(link: TelegramLink | null, connection: TelegramConnection | undefined, now: number): boolean {
  return Boolean(link) && !isLinkExpired(link as TelegramLink, now) && connection?.status !== 'ACTIVE';
}

const KNOWN = new Set<string>(TELEGRAM_TOPIC_KEYS);
export const isKnownTopic = (key: string): key is TelegramTopicKey => KNOWN.has(key);

/** Tur nomi va izohi tarjimada; noma'lum (yangi) tur — server nomi, izohsiz. */
export function topicTexts(topic: { key: string; title: string }, t: (key: TranslationKey) => string): { title: string; description: string | null } {
  if (!isKnownTopic(topic.key)) return { title: topic.title || topic.key, description: null };
  return { title: t(`tg.topic.${topic.key}.title`), description: t(`tg.topic.${topic.key}.text`) };
}

/** Kartadagi Telegram nomi: `@ali_savdo`; nomi yo'q (Telegram’da username qo'yilmagan) — null. */
export const telegramHandle = (username: string | null) => (username ? `@${username}` : null);

/** Optimistik yangilash: bitta turning belgisi almashadi, qolgani o'sha. */
export function withTopic(connection: TelegramConnection, key: string, enabled: boolean): TelegramConnection {
  return { ...connection, topics: connection.topics.map((topic) => (topic.key === key ? { ...topic, enabled } : topic)) };
}
