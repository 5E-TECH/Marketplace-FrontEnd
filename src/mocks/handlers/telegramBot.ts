import { delay, http } from 'msw';
import { db } from '../db';
import { mockNow } from '../mockClock';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * Telegram bot (FE-59) — backend BE-84 (22a9115) kabi:
 * - `telegram-notifications.controller.ts`: faqat AFFILIATE va WHOLESALER (boshqa rol — 403 «Bu amal uchun ruxsat yetarli
 *   emas»); `POST …/link` — `@Throttle` daqiqasiga 5 ta (6-si — 429 `ThrottlerException: Too Many Requests`);
 *   `PATCH …/topics/:topic` — global ValidationPipe (`whitelist`, `forbidNonWhitelisted`): `enabled` boolean emas — 400
 *   «enabled must be a boolean value», ortiqcha maydon — 400 «property X should not exist»; keyin rolga tegishli
 *   bo'lmagan tur — 404 «Xabar turi topilmadi»;
 * - `telegram-bot.service.ts` + `telegram-connection.service.ts`: holat (`ACTIVE` — chat bor, `DISCONNECTED` — uzilgan
 *   vaqti bor, aks holda `NOT_LINKED`), havola 32 bayt base64url token, 10 daqiqa, bir martalik, yangisi eskisini bekor
 *   qiladi; `/start <token>`, `/stop`, bot bloklandi; uzishda chat va nom o'chadi, turlar sozlamasi qoladi;
 * - `telegram-topics.ts`: rolga tegishli turlar va ularning kabinet xabari turlari;
 * - `telegram-dispatch.service.ts`: ulangandan keyingi (oxirgi 1 soat) kabinet xabari navbatga, o'chirilgan tur —
 *   SKIPPED, uzilgan chatga yuborilmaydi; xodim yozgan sabab Telegram’ga ketmaydi («Sabab — kabinetda.»).
 * 5xx javob matni backend `sendRpc` dagidek yashiriladi: «Ichki xato. Birozdan so‘ng qayta urinib ko‘ring».
 *
 * Telegram tomoni (webhook) brauzerdan chaqirilmaydi: e2e `mockTelegramUpdate` / `mockTelegramStart` bilan botda
 * «Start», `/stop` yoki bloklashni o'ynaydi, `runMockTelegramDispatch` — 5 soniyalik navbat ishchisi, `mockTelegramSent` —
 * botdan ketgan xabarlar.
 *
 * Cookie `mockTelegram`: `off` — bot serverda yoqilmagan (`available: false`, havola 503 `TELEGRAM_NOT_CONFIGURED`),
 * `down` — Telegram javob bermadi (havola 503 `TELEGRAM_UNAVAILABLE`), `error` — holat 500, `slow` — holat javobi kelmaydi.
 */

type Role = 'AFFILIATE' | 'WHOLESALER';
type Reason = 'CABINET' | 'BOT' | 'BLOCKED';

interface TopicDefinition {
  title: string;
  roles: readonly Role[];
  types: readonly string[];
}

const SELLER: readonly Role[] = ['AFFILIATE'];
const WHOLESALER: readonly Role[] = ['WHOLESALER'];

/** Backend `TELEGRAM_TOPICS` — tartibi ham shu (javobdagi `topics` tartibi). */
const TOPICS: Readonly<Record<string, TopicDefinition>> = {
  new_sale: { title: 'Yangi sotuv', roles: SELLER, types: ['seller_new_sale'] },
  delivered: { title: 'Buyurtma yetkazildi', roles: SELLER, types: ['seller_delivered'] },
  refused: { title: 'Buyurtma rad etildi', roles: SELLER, types: ['seller_refused'] },
  payout: { title: 'To‘lovlar', roles: ['AFFILIATE', 'WHOLESALER'], types: ['withdrawal_paid', 'withdrawal_failed', 'wholesaler_paid'] },
  offer: { title: 'Offer tugashi va narxi', roles: SELLER, types: ['offer_out_of_stock', 'offer_price_changed'] },
  measure: { title: 'Ogohlantirish va choralar', roles: SELLER, types: ['fraud_measure'] },
  inbound: { title: 'Postavka qabuli', roles: WHOLESALER, types: ['inbound_received', 'inbound_defect', 'inbound_dispute_answered'] },
  stock: { title: 'Partiya muddati va sotilmayotgan tovar', roles: WHOLESALER, types: ['lot_blocked_wholesaler', 'lot_expiry_warning', 'lot_stale_weekly'] },
  lot_return: { title: 'Tovarni qaytarib olish', roles: WHOLESALER, types: ['lot_return_scheduled', 'lot_return_rejected', 'wholesaler_return_ready', 'wholesaler_return_handed', 'wholesaler_return_cancelled'] },
  product: { title: 'Bazaviy narx va mahsulot qarori', roles: WHOLESALER, types: ['base_price_approved', 'base_price_rejected', 'product_hidden'] },
  account: { title: 'Rekvizit va kirish raqami', roles: WHOLESALER, types: ['wholesaler_change_reviewed', 'account_phone_changed'] },
};

const TOPIC_OF_TYPE = new Map(Object.entries(TOPICS).flatMap(([topic, definition]) => definition.types.map((type) => [type, topic] as const)));
const ROLES: readonly string[] = ['AFFILIATE', 'WHOLESALER'];
const LINK_TTL_MS = 10 * 60_000;
const LINK_LIMIT = 5;
const WINDOW_MS = 60 * 60_000;
export const MOCK_TELEGRAM_BOT = 'elchi_market_bot';
const TOKEN = /^[A-Za-z0-9_-]{1,64}$/;
const FORBIDDEN = 'Bu amal uchun ruxsat yetarli emas';
const INTERNAL = 'Ichki xato. Birozdan so‘ng qayta urinib ko‘ring';

/** Bot javoblari — backend `BOT_TEXT`. */
export const MOCK_TELEGRAM_BOT_TEXT = {
  linked: 'Ulandi. Endi kabinet xabarlari shu yerga keladi. Turlarini kabinetda tanlaysiz, uzish — /stop.',
  alreadyLinked: 'Bu chat kabinetingizga allaqachon ulangan.',
  invalidLink: 'Havola eskirgan yoki ishlatilgan. Kabinetda «Telegramni ulash» ni bosib, yangi havola oling.',
  chatTaken: 'Bu Telegram boshqa kabinetga ulangan. Avval shu yerda /stop yuboring, keyin havolani qayta oching.',
  stopped: 'Uzildi — bu chatga boshqa xabar yuborilmaydi. Qayta ulash uchun kabinetdan yangi havola oling.',
  notLinked: 'Bu chat hech qaysi kabinetga ulanmagan.',
  help: 'Bu bot Elchi Market kabineti xabarlarini yuboradi. Ulash uchun kabinetda «Telegramni ulash» ni bosing. Uzish — /stop.',
} as const;

interface Connection {
  userId: string;
  chatId: string | null;
  username: string | null;
  linkedAt: number | null;
  disconnectedAt: number | null;
  disconnectReason: Reason | null;
  mutedTopics: string[];
  token: string | null;
  tokenExpiresAt: number | null;
  tokenUsedAt: number | null;
}

export interface MockTelegramMessage {
  chatId: string;
  notificationId: string;
  /** Backend `TelegramAdapter`: `<b>sarlavha</b>\nmatn` (HTML). */
  text: string;
  at: number;
}

type DeliveryStatus = 'PENDING' | 'SENT' | 'SKIPPED';

const connections = new Map<string, Connection>();
const deliveries = new Map<string, { userId: string; status: DeliveryStatus }>();
const sent: MockTelegramMessage[] = [];
const linkCalls = new Map<string, number[]>();

export function resetMockTelegram(): void {
  connections.clear();
  deliveries.clear();
  sent.length = 0;
  linkCalls.clear();
}

const iso = (value: number | null) => (value === null ? null : new Date(value).toISOString());

function topicsFor(role: Role, muted: readonly string[]) {
  return Object.entries(TOPICS)
    .filter(([, definition]) => definition.roles.includes(role))
    .map(([key, definition]) => ({ key, title: definition.title, enabled: !muted.includes(key) }));
}

/** Backend `TelegramBotService.status`. */
function statusOf(userId: string, role: Role, available: boolean) {
  const row = connections.get(userId);
  return {
    available,
    status: row?.chatId ? 'ACTIVE' : row?.disconnectedAt ? 'DISCONNECTED' : 'NOT_LINKED',
    username: row?.username ?? null,
    linkedAt: iso(row?.linkedAt ?? null),
    disconnectedAt: iso(row?.disconnectedAt ?? null),
    disconnectReason: row?.disconnectReason ?? null,
    topics: topicsFor(role, row?.mutedTopics ?? []),
  };
}

function rowOf(userId: string): Connection {
  const existing = connections.get(userId);
  if (existing) return existing;
  const created: Connection = { userId, chatId: null, username: null, linkedAt: null, disconnectedAt: null, disconnectReason: null, mutedTopics: [], token: null, tokenExpiresAt: null, tokenUsedAt: null };
  connections.set(userId, created);
  return created;
}

/** 32 bayt tasodifiy → base64url (43 belgi), backend `randomBytes(32).toString('base64url')`. */
function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Kabinetdan uzish (`disconnectUser`): ulanmagan bo'lsa holat o'zgarmaydi, kutayotgan havola baribir bekor. */
function disconnectUser(userId: string): void {
  const row = connections.get(userId);
  if (!row) return;
  if (row.chatId) {
    row.disconnectedAt = mockNow();
    row.disconnectReason = 'CABINET';
  }
  Object.assign(row, { chatId: null, username: null, token: null, tokenExpiresAt: null, tokenUsedAt: null });
}

/** Chat bo'yicha uzish (`/stop`, bot bloklandi); true — ulangan edi. */
function disconnectChat(chatId: string, reason: Reason): boolean {
  const row = [...connections.values()].find((item) => item.chatId === chatId);
  if (!row) return false;
  Object.assign(row, { chatId: null, username: null, disconnectedAt: mockNow(), disconnectReason: reason });
  return true;
}

/** Backend `TelegramConnectionService.link`. */
function link(token: string, chatId: string, username: string | null): keyof typeof MOCK_TELEGRAM_BOT_TEXT {
  const row = [...connections.values()].find((item) => item.token === token);
  if (!row) return 'invalidLink';
  if (row.tokenUsedAt !== null) return row.chatId === chatId ? 'alreadyLinked' : 'invalidLink';
  if ((row.tokenExpiresAt ?? 0) <= mockNow()) return 'invalidLink';
  if ([...connections.values()].some((item) => item.chatId === chatId && item.userId !== row.userId)) return 'chatTaken';
  if (row.chatId !== chatId) row.linkedAt = mockNow();
  Object.assign(row, { chatId, username, disconnectedAt: null, disconnectReason: null, tokenUsedAt: mockNow() });
  return 'linked';
}

export interface MockTelegramUpdate {
  kind: 'START' | 'STOP' | 'BLOCKED' | 'OTHER';
  chatId: string;
  token?: string | null;
  username?: string | null;
}

/** Bot yangilanishi (webhook → `TelegramBotService.onUpdate`): bot javobi matni yoki null. */
export function mockTelegramUpdate(update: MockTelegramUpdate): string | null {
  const username = update.username ?? null;
  switch (update.kind) {
    case 'START':
      if (!update.token || !TOKEN.test(update.token)) return MOCK_TELEGRAM_BOT_TEXT.help;
      return MOCK_TELEGRAM_BOT_TEXT[link(update.token, update.chatId, username)];
    case 'STOP':
      return disconnectChat(update.chatId, 'BOT') ? MOCK_TELEGRAM_BOT_TEXT.stopped : MOCK_TELEGRAM_BOT_TEXT.notLinked;
    case 'BLOCKED':
      disconnectChat(update.chatId, 'BLOCKED');
      return null;
    default:
      return MOCK_TELEGRAM_BOT_TEXT.help;
  }
}

/** Havolani ochib «Start» bosish: `https://t.me/<bot>?start=<token>` → `/start <token>`. */
export function mockTelegramStart(url: string, chat: { chatId: string; username?: string | null }): string | null {
  const token = new URL(url).searchParams.get('start');
  return mockTelegramUpdate({ kind: 'START', chatId: chat.chatId, token, username: chat.username ?? null });
}

/** Xodim qo'lda yozgan sabab yoki izoh Telegram’ga ketmaydi — backend `withoutFreeText`. */
export function withoutFreeText(body: string, reason: string | null): string {
  const marker = body.search(/\s*(?:Sabab|Izoh): /);
  const quoted = reason?.trim() ? body.indexOf(reason.trim()) : -1;
  const cuts = [marker, quoted].filter((index) => index >= 0);
  if (!cuts.length) return body;
  return `${body.slice(0, Math.min(...cuts)).trimEnd()} Sabab — kabinetda.`.trim();
}

const escapeHtml = (value: string) => value.replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char] ?? char);

/**
 * Navbat ishchisi (backend har 5 soniyada): ulangandan keyin yozilgan oxirgi 1 soatdagi kabinet xabari navbatga —
 * o'chirilgan tur SKIPPED; keyin uzilgan chat yoki o'chirilgan tur — SKIPPED, qolgani yuboriladi. Bot o'chiq — hech narsa.
 */
export function runMockTelegramDispatch({ available = true }: { available?: boolean } = {}): MockTelegramMessage[] {
  if (!available) return [];
  const now = mockNow();
  const out: MockTelegramMessage[] = [];
  for (const row of connections.values()) {
    if (!row.chatId || row.linkedAt === null) continue;
    for (const item of db.notifications) {
      const topic = TOPIC_OF_TYPE.get(item.type);
      const created = Date.parse(item.createdAt);
      if (item.userId !== row.userId || !topic || deliveries.has(item.id) || created < row.linkedAt || created < now - WINDOW_MS) continue;
      deliveries.set(item.id, { userId: row.userId, status: row.mutedTopics.includes(topic) ? 'SKIPPED' : 'PENDING' });
    }
  }
  for (const [notificationId, delivery] of deliveries) {
    if (delivery.status !== 'PENDING') continue;
    const row = connections.get(delivery.userId);
    const item = db.notifications.find((entry) => entry.id === notificationId);
    const topic = item ? TOPIC_OF_TYPE.get(item.type) : undefined;
    if (!row?.chatId || !item || !topic || Date.parse(item.createdAt) < (row.linkedAt ?? Infinity) || row.mutedTopics.includes(topic)) {
      delivery.status = 'SKIPPED';
      continue;
    }
    const reason = typeof item.data.reason === 'string' ? item.data.reason : null;
    const message = { chatId: row.chatId, notificationId, text: `<b>${escapeHtml(item.title)}</b>\n${escapeHtml(withoutFreeText(item.body, reason))}`, at: now };
    sent.push(message);
    out.push(message);
    delivery.status = 'SENT';
  }
  return out;
}

/** Botdan shu chatga ketgan xabarlar (e2e). */
export const mockTelegramSent = (chatId?: string) => sent.filter((item) => !chatId || item.chatId === chatId);

/** Navbat holati (`telegram_delivery.status`) — kabinet xabari ID si bo'yicha. */
export const mockTelegramDelivery = (notificationId: string) => deliveries.get(notificationId)?.status ?? null;

type Cookies = Record<string, string>;
const isRole = (role: string): role is Role => ROLES.includes(role);

function allowed(request: Request, cookies: Cookies): { user: { id: string; role: Role } } | { response: Response } {
  const user = currentMockUser(request, cookies);
  if (!user) return { response: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan') };
  if (!isRole(user.role)) return { response: fail(403, 'FORBIDDEN', FORBIDDEN) };
  return { user: { id: user.id, role: user.role } };
}

const isAvailable = (cookies: Cookies) => cookies.mockTelegram !== 'off';

export const telegramBotHandlers = [
  http.get(`${API}/notifications/telegram`, async ({ request, cookies }) => {
    const auth = allowed(request, cookies);
    if ('response' in auth) return auth.response;
    if (cookies.mockTelegram === 'slow') await delay('infinite');
    if (cookies.mockTelegram === 'error') return fail(500, 'INTERNAL_ERROR', INTERNAL);
    return ok(statusOf(auth.user.id, auth.user.role, isAvailable(cookies)));
  }),

  http.post(`${API}/notifications/telegram/link`, ({ request, cookies }) => {
    const auth = allowed(request, cookies);
    if ('response' in auth) return auth.response;
    // @Throttle({ limit: 5, ttl: 60 s }) — rol tekshiruvidan keyin, servisdan oldin
    const now = mockNow();
    const calls = (linkCalls.get(auth.user.id) ?? []).filter((at) => at > now - 60_000);
    if (calls.length >= LINK_LIMIT) return fail(429, 'RATE_LIMITED', 'ThrottlerException: Too Many Requests', { 'Retry-After': '60' });
    linkCalls.set(auth.user.id, [...calls, now]);
    if (!isAvailable(cookies)) return fail(503, 'TELEGRAM_NOT_CONFIGURED', INTERNAL);
    if (cookies.mockTelegram === 'down') return fail(503, 'TELEGRAM_UNAVAILABLE', INTERNAL);
    const row = rowOf(auth.user.id);
    const token = randomToken();
    Object.assign(row, { token, tokenExpiresAt: now + LINK_TTL_MS, tokenUsedAt: null });
    return ok({ url: `https://t.me/${MOCK_TELEGRAM_BOT}?start=${token}`, expiresAt: new Date(now + LINK_TTL_MS).toISOString() });
  }),

  http.delete(`${API}/notifications/telegram`, ({ request, cookies }) => {
    const auth = allowed(request, cookies);
    if ('response' in auth) return auth.response;
    disconnectUser(auth.user.id);
    return ok(statusOf(auth.user.id, auth.user.role, isAvailable(cookies)));
  }),

  http.patch(`${API}/notifications/telegram/topics/:topic`, async ({ request, cookies, params }) => {
    const auth = allowed(request, cookies);
    if ('response' in auth) return auth.response;
    const body = (await request.json().catch(() => ({}))) as unknown;
    const record = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    const problems = [
      ...(typeof record.enabled === 'boolean' ? [] : [{ field: 'enabled', error: 'enabled must be a boolean value' }]),
      ...Object.keys(record).filter((key) => key !== 'enabled').map((key) => ({ field: key, error: `property ${key} should not exist` })),
    ];
    if (problems.length) return fail(400, 'VALIDATION_ERROR', problems.map((item) => item.error), undefined, { details: problems });
    const topic = String(params.topic);
    if (!Object.hasOwn(TOPICS, topic) || !TOPICS[topic].roles.includes(auth.user.role)) return fail(404, 'NOT_FOUND', 'Xabar turi topilmadi');
    const row = rowOf(auth.user.id);
    row.mutedTopics = [...row.mutedTopics.filter((key) => key !== topic), ...(record.enabled ? [] : [topic])];
    return ok(statusOf(auth.user.id, auth.user.role, isAvailable(cookies)));
  }),
];
