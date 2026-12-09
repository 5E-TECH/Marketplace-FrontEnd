import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import type {
  BonusRequest,
  BonusRevoked,
  BonusRevokeInput,
  OpenIncident,
  OperatorDayStats,
  OperatorPeriodStats,
  OperatorProfile,
  OperatorTodayStats,
  ProfileWorkspace,
  TeamTodayStats,
} from '../model/operatorProfileTypes';

/**
 * Operator profili — taklif endpointlar (docs/api-taklif/fe-21-operator-profili.md). Backendda hali yo'q (404) —
 * `null`: sahifa queue-summary, jamoa va qo'ng'iroqlar bilan ishlayveradi, ko'rsatkichlar o'rnida «—».
 */
const WORKSPACES: readonly ProfileWorkspace[] = ['BROWSER', 'SIP', 'APP'];
const numberOrNull = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const dateOrNull = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);
const ids = (value: unknown) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string' || typeof item === 'number').map(String) : []);
const recordOrNull = (value: unknown): UnknownRecord | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : null);

/** Taklif endpointi (yoki operator) topilmadi — xato emas, `null`. */
async function unlessMissing<T>(request: () => Promise<T>): Promise<T | null> {
  try {
    return await request();
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

function parseToday(value: unknown): OperatorTodayStats | null {
  const row = recordOrNull(value);
  if (!row) return null;
  return {
    attempts: readNumber(row, ['attempts']),
    answered: numberOrNull(row.answered),
    confirmed: readNumber(row, ['confirmed']),
    valid: readNumber(row, ['valid']),
    firstCallMedianMinutes: numberOrNull(row.firstCallMedianMinutes),
    upsellRate: numberOrNull(row.upsellRate),
    bonusAmount: numberOrNull(row.bonusAmount),
  };
}

function parseTeam(value: unknown): TeamTodayStats | null {
  const row = recordOrNull(value);
  if (!row) return null;
  return { confirmed: readNumber(row, ['confirmed']), valid: readNumber(row, ['valid']), firstCallMedianMinutes: numberOrNull(row.firstCallMedianMinutes) };
}

function parseIncident(value: unknown): OpenIncident | null {
  const row = recordOrNull(value);
  const id = row ? readText(row, 'id') : '';
  const openedAt = row ? dateOrNull(row.openedAt) : null;
  if (!row || !id || !openedAt) return null;
  return { id, rule: 'FAKE_CONFIRM', status: row.status === 'OPEN' ? 'OPEN' : 'IN_REVIEW', openedAt, orderIds: ids(row.orderIds) };
}

function parseRevoked(value: unknown): BonusRevoked | null {
  const row = recordOrNull(value);
  if (!row) return null;
  return {
    at: dateOrNull(row.at),
    decidedBy: readText(row, 'decidedBy'),
    rule: row.rule === 'FAKE_CONFIRM' ? 'FAKE_CONFIRM' : null,
    reason: readText(row, 'reason') || null,
    orderIds: ids(row.orderIds),
    amount: numberOrNull(row.amount),
  };
}

function parseRequest(value: unknown): BonusRequest | null {
  const row = recordOrNull(value);
  const id = row ? readText(row, 'id') : '';
  if (!row || !id) return null;
  const status = row.status === 'ACCEPTED' || row.status === 'REJECTED' ? row.status : 'PENDING';
  return { id, at: readText(row, 'at'), status };
}

export function parseOperatorProfile(value: unknown): OperatorProfile {
  const row = asRecord(unwrapApiData(value));
  const operatorId = readText(row, 'operatorId', 'id');
  if (!operatorId) throw new Error('Server javobi kutilgan formatda emas');
  const softphone = recordOrNull(row.softphone);
  const bonus = asRecord(row.bonus);
  return {
    operatorId,
    name: readText(row, 'name'),
    code: readText(row, 'code'),
    createdAt: dateOrNull(row.createdAt),
    lastLoginAt: dateOrNull(row.lastLoginAt),
    softphone: softphone
      ? { account: readText(softphone, 'account'), workspace: WORKSPACES.includes(softphone.workspace as ProfileWorkspace) ? softphone.workspace as ProfileWorkspace : 'BROWSER' }
      : null,
    generatedAt: dateOrNull(row.generatedAt),
    today: parseToday(row.today),
    team: parseTeam(row.team),
    openIncident: parseIncident(row.openIncident),
    bonus: { revoked: parseRevoked(bonus.revoked), request: parseRequest(bonus.request) },
  };
}

function parseDay(value: unknown): OperatorDayStats | null {
  const row = asRecord(value);
  const date = readText(row, 'date');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return {
    date,
    workday: row.workday !== false,
    attempts: readNumber(row, ['attempts']),
    confirmed: readNumber(row, ['confirmed']),
    valid: readNumber(row, ['valid']),
    firstCallMedianMinutes: numberOrNull(row.firstCallMedianMinutes),
    received: readNumber(row, ['received']),
    refused: readNumber(row, ['refused']),
  };
}

export function parseOperatorPeriodStats(value: unknown, range: { from: string; to: string }): OperatorPeriodStats {
  const row = asRecord(unwrapApiData(value));
  const days = (readItems(row.days) ?? []).map(parseDay).filter((day): day is OperatorDayStats => day !== null);
  const total = recordOrNull(row.total);
  const team = recordOrNull(row.team);
  // Jami kelmasa — kunlardan yig'iladi (median — faqat backenddan).
  const sum = (key: 'attempts' | 'confirmed' | 'valid' | 'received' | 'refused') => days.reduce((acc, day) => acc + day[key], 0);
  const confirmed = total ? readNumber(total, ['confirmed']) : sum('confirmed');
  const received = total ? readNumber(total, ['received']) : sum('received');
  const refused = total ? readNumber(total, ['refused']) : sum('refused');
  return {
    from: readText(row, 'from') || range.from,
    to: readText(row, 'to') || range.to,
    days,
    total: {
      attempts: total ? readNumber(total, ['attempts']) : sum('attempts'),
      confirmed,
      valid: total ? readNumber(total, ['valid']) : sum('valid'),
      firstCallMedianMinutes: total ? numberOrNull(total.firstCallMedianMinutes) : null,
      received,
      refused,
      open: total && typeof total.open === 'number' ? total.open : Math.max(0, confirmed - received - refused),
    },
    team: team ? { received: readNumber(team, ['received']), refused: readNumber(team, ['refused']) } : null,
  };
}

/** Taklif: profil — hisob, «Bugun» ko'rsatkichlari, jamoa o'rtachasi, ochiq hodisa va bonus. 404 — `null`. */
export function getOperatorProfile(operatorId: string, signal?: AbortSignal): Promise<OperatorProfile | null> {
  return unlessMissing(async () => {
    const { data } = await httpClient.get<unknown>(`/supervisor/operators/${encodeURIComponent(operatorId)}/profile`, { signal });
    return parseOperatorProfile(data);
  });
}

/** Taklif: davr bo'yicha kunlar (tasdiq, yakunlangan buyurtmalar) va jamoa rad foizi. 404 — `null`. */
export function getOperatorPeriodStats(operatorId: string, range: { from: string; to: string }, signal?: AbortSignal): Promise<OperatorPeriodStats | null> {
  return unlessMissing(async () => {
    const { data } = await httpClient.get<unknown>(`/supervisor/operators/${encodeURIComponent(operatorId)}/stats`, { params: range, signal });
    return parseOperatorPeriodStats(data, range);
  });
}

/**
 * Taklif ([savol] p-n3 §9.6): nazoratchi bonusni o'zi qaytarmaydi — so'rov ochiq hodisaga qo'shiladi, qarorni admin
 * qiladi (Firibgarlik markazi). Sabab va dalil majburiy; audit `operator.bonus.revoke-request`.
 */
export async function requestBonusRevoke({ operatorId, incidentId, orderIds, reason }: BonusRevokeInput): Promise<BonusRequest> {
  const { data } = await httpClient.post<unknown>(
    `/supervisor/operators/${encodeURIComponent(operatorId)}/bonus-revoke-requests`,
    { incidentId, orderIds, reason },
    { timeout: REQUEST_TIMEOUT.action },
  );
  const request = parseRequest(unwrapApiData(data));
  if (!request) throw new Error('Server javobi kutilgan formatda emas');
  return request;
}
