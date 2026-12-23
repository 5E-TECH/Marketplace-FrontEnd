/**
 * Telegram bot (FE-59; backend BE-84, SOT-10, TZ 6.12): sotuvchi va optovik kabinet xabarlarini Telegram’da oladi.
 * Shakllar backend `TelegramConnectionDto`, `TelegramTopicDto`, `TelegramLinkDto` bilan bir xil (contractAssertions).
 */

/** `NOT_LINKED` — hali ulanmagan, `ACTIVE` — ulangan, `DISCONNECTED` — uzilgan (`disconnectReason` ga qarang). */
export type TelegramStatus = 'NOT_LINKED' | 'ACTIVE' | 'DISCONNECTED';

/** CABINET — kabinetdan uzildi, BOT — botda `/stop`, BLOCKED — bot Telegram’da bloklangan yoki chat topilmadi. */
export type TelegramDisconnectReason = 'CABINET' | 'BOT' | 'BLOCKED';

/** Backend hozir biladigan xabar turlari (`TelegramTopic`); yangi tur kelsa — server nomi bilan ko'rsatiladi. */
export const TELEGRAM_TOPIC_KEYS = ['new_sale', 'delivered', 'refused', 'payout', 'offer', 'measure', 'inbound', 'stock', 'lot_return', 'product', 'account'] as const;
export type TelegramTopicKey = (typeof TELEGRAM_TOPIC_KEYS)[number];

/** Xabar turi: `enabled: false` — Telegram’ga yuborilmaydi (kabinetda qoladi). */
export interface TelegramTopic {
  key: string;
  /** Server nomi (o'zbekcha) — tarjimasi yo'q yangi tur uchun. */
  title: string;
  enabled: boolean;
}

export interface TelegramConnection {
  /** false — bot serverda hali yoqilmagan: «Telegramni ulash» ko'rsatilmaydi. */
  available: boolean;
  status: TelegramStatus;
  /** Ulangan Telegram foydalanuvchi nomi (`@` siz); yo'q — null. */
  username: string | null;
  linkedAt: string | null;
  disconnectedAt: string | null;
  disconnectReason: TelegramDisconnectReason | null;
  /** Shu rolga tegishli turlar (sotuvchi va optovikniki har xil). */
  topics: TelegramTopic[];
}

/** Bir martalik havola: 10 daqiqa, bir marta ishlaydi; yangisi eskisini bekor qiladi. */
export interface TelegramLink {
  url: string;
  expiresAt: string;
}

/** `PATCH /notifications/telegram/topics/{topic}` tanasi. */
export interface UpdateTelegramTopicBody {
  enabled: boolean;
}
