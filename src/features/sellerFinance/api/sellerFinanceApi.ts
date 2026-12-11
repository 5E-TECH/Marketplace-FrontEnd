import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { readDto } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { httpStatus } from '../../wholesalerCabinet/lib/httpStatus';
import type {
  BalanceMovementPage,
  BalanceMovementQuery,
  PayoutCardInfo,
  PayoutCardSession,
  SellerBalance,
  Withdrawal,
  WithdrawalPage,
  WithdrawalQuery,
} from '../model/sellerFinanceTypes';

/**
 * Sotuvchi moliyasi (FE-07): BE-23 `affiliate/balance`, `affiliate/withdrawals`; BE-32 `affiliate/payout-card`;
 * taklif — balans harakatlari va kvitansiya (docs/api-taklif/fe-07-sotuvchi-balans.md). Taklif endpointi 404 qaytarsa
 * `null`: ekran o'sha qismni «hali ulanmagan» holatida ko'rsatadi, qolgani ishlayveradi.
 */

const notFound = (error: unknown) => httpStatus(error) === 404;

async function orNull<T>(request: () => Promise<T>): Promise<T | null> {
  try {
    return await request();
  } catch (error) {
    if (notFound(error)) return null;
    throw error;
  }
}

const clean = (params: Record<string, string | number | undefined>) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));

function readPage<T extends { items: unknown[]; total: number; page: number; limit: number; totalPages: number }>(data: unknown): T {
  const page = readDto<T>(data, ['items', 'total']);
  return { ...page, page: page.page ?? 1, limit: page.limit ?? page.items.length, totalPages: page.totalPages ?? 1 };
}

/** `GET /affiliate/balance` — ushlab turilgan, mavjud, band, yechish mumkin va qoidalar (eng kam, soliq, blok sababi). */
export async function getSellerBalance(signal?: AbortSignal): Promise<SellerBalance> {
  const { data } = await httpClient.get<unknown>('/affiliate/balance', { signal });
  return readDto<SellerBalance>(data, ['hold', 'available', 'withdrawable', 'minAmount', 'taxPercent', 'blockReason']);
}

/** `GET /affiliate/withdrawals?page&limit&status` — o'z so'rovlari, yangisi birinchi (`limit` ≤ 100). */
export async function getMyWithdrawals(query: WithdrawalQuery, signal?: AbortSignal): Promise<WithdrawalPage> {
  const { data } = await httpClient.get<unknown>('/affiliate/withdrawals', { params: clean({ ...query }), signal });
  return readPage<WithdrawalPage>(data);
}

/** To'langan so'rovlarning hammasi (100 tadan, ko'pi bilan 20 sahifa) — «kartaga yechilgan» jami uchun. */
export async function getAllPaidWithdrawals(signal?: AbortSignal): Promise<Withdrawal[]> {
  const items: Withdrawal[] = [];
  let page = 1;
  let totalPages: number;
  do {
    const result = await getMyWithdrawals({ page, limit: 100, status: 'PAID' }, signal);
    items.push(...result.items);
    totalPages = result.totalPages;
    page += 1;
  } while (page <= totalPages && page <= 20);
  return items;
}

/** `POST /affiliate/withdrawals {amount}` — 400 `BUSINESS_RULE_VIOLATION` sababi `withdrawalRejectReason` da. */
export async function createWithdrawal(amount: number): Promise<Withdrawal> {
  const { data } = await httpClient.post<unknown>('/affiliate/withdrawals', { amount }, { timeout: REQUEST_TIMEOUT.action });
  return readDto<Withdrawal>(data, ['id', 'amount', 'status', 'createdAt']);
}

/** BE-32 `GET /affiliate/payout-card` — eski backendda yo'l yo'q (404): pilot deb olinadi (`enabled: false`). */
export async function getPayoutCard(signal?: AbortSignal): Promise<PayoutCardInfo> {
  const info = await orNull(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/payout-card', { signal });
    return readDto<PayoutCardInfo>(data, ['enabled', 'card']);
  });
  return info ?? { enabled: false, card: null };
}

/** BE-32 `POST /affiliate/payout-card/session` — provayder sahifasi (15 daqiqa). 503 — pilot, 502 — provayder bermadi. */
export async function createPayoutCardSession(): Promise<PayoutCardSession> {
  const { data } = await httpClient.post<unknown>('/affiliate/payout-card/session', undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<PayoutCardSession>(data, ['url', 'expiresAt']);
}

// ── Taklif §2, §5 ──

/** Taklif §2: `GET /affiliate/balance/movements?page&limit&state&streamCode&from&to` — 404 bo'lsa `null`. */
export function getBalanceMovements(query: BalanceMovementQuery, signal?: AbortSignal): Promise<BalanceMovementPage | null> {
  return orNull(async () => {
    const { data } = await httpClient.get<unknown>('/affiliate/balance/movements', { params: clean({ ...query }), signal });
    return readPage<BalanceMovementPage>(data);
  });
}

/** Taklif §5: `GET /affiliate/withdrawals/{id}/receipt` — to'langan so'rov kvitansiyasi (PDF). */
export function downloadWithdrawalReceipt(id: string): Promise<DownloadedFile> {
  return downloadFile(`/affiliate/withdrawals/${encodeURIComponent(id)}/receipt`, `kvitansiya_${id}.pdf`);
}
