import type { DistributionMode, OperatorAvailability, StreamDistributionSummary } from '../features/leadDistribution/model/distributionTypes';
import { DISTRIBUTION_PAGE_SEEDS, MOCK_FALLBACK_MINUTES, OPERATOR_GROUP_SEEDS, OWN_OPERATOR_SEEDS } from './fixtures/leadDistribution';
import { findMockUserById } from './fixtures/users';
import { mockMarketAvailability } from './handlers/operatorMarket';
import { mockNow } from './mockClock';

/**
 * Lid taqsimoti holati (FE-56, taklif docs/api-taklif/fe-56-lid-taqsimoti.md): sahifa rejimi va operatorlari, sotuvchining
 * o'z operatorlari, bozordan chiqqan operatorlar va nazoratchi guruhlari. Navbat qoidasi (`mockMayTakeLead`) operator
 * «Keyingi lid» mockida ishlatiladi — backend BE-82 taklifidagidek.
 */

export interface MockDistributionRow {
  streamId: string;
  code: string;
  mode: Exclude<DistributionMode, 'ALL'>;
  operatorIds: string[];
  updatedAt: string;
  /** Boshqa sotuvchining namuna sahifasi (`db.streams` da yo'q) — nazoratchi ro'yxati uchun. */
  extra: { productName: string; sellerId: string; sellerName: string; waitingLeads: number; oldestAt: string } | null;
}

export interface MockOwnLink {
  sellerId: string;
  operatorId: string;
  addedAt: string;
}

export interface MockGroupRow {
  id: string;
  name: string;
  note: string | null;
  operatorIds: string[];
  createdAt: string;
  createdBy: string;
}

interface MockDistributionState {
  rows: Map<string, MockDistributionRow>;
  own: MockOwnLink[];
  left: Set<string>;
  groups: MockGroupRow[];
  sequence: number;
}

let state: MockDistributionState | null = null;

export function resetMockLeadDistribution(): void {
  state = null;
}

const MINUTE = 60_000;
const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString();

/** Namuna vaqtlari birinchi so'rovda «hozir» dan (e2e `setMockNow` dan keyin ham to'g'ri). */
export function mockDistribution(): MockDistributionState {
  if (state) return state;
  const now = mockNow();
  const next: MockDistributionState = { rows: new Map(), own: [], left: new Set(), groups: [], sequence: 0 };
  for (const seed of DISTRIBUTION_PAGE_SEEDS) {
    next.rows.set(seed.streamId, {
      streamId: seed.streamId, code: seed.code, mode: seed.mode, operatorIds: [...seed.operatorIds], updatedAt: iso(now - seed.updatedDaysAgo * DAY),
      extra: { productName: seed.productName, sellerId: seed.sellerId, sellerName: seed.sellerName, waitingLeads: seed.waitingLeads, oldestAt: iso(now - seed.oldestMinutes * MINUTE) },
    });
  }
  next.own = OWN_OPERATOR_SEEDS.map((seed) => ({ sellerId: seed.sellerId, operatorId: seed.operatorId, addedAt: iso(now - seed.addedDaysAgo * DAY) }));
  next.groups = OPERATOR_GROUP_SEEDS.map((seed) => ({ ...seed, operatorIds: [...seed.operatorIds], createdAt: iso(now - seed.createdDaysAgo * DAY) }));
  state = next;
  return next;
}

/**
 * E2E va unit test uchun: operator bozordan chiqdi (shartnoma bekor qilindi — BE-80). Uning tanlangan sahifalari
 * ogohlantirish ko'rsatadi (TC2), lidlar boshqa tanlanganlarga yoki — hech kim qolmasa — umumiy navbatga tushadi.
 */
export function leaveMockMarket(operatorId: string): void {
  mockDistribution().left.add(operatorId);
}

/** Operator holati: bozordan chiqqan → FE-57 ariza holati → shtatdagi (bloklangan yoki faol). */
export function mockOperatorAvailability(operatorId: string): OperatorAvailability {
  if (mockDistribution().left.has(operatorId)) return 'LEFT_MARKET';
  const market = mockMarketAvailability(operatorId);
  if (market) return market;
  return findMockUserById(operatorId)?.isBlocked ? 'BLOCKED' : 'ACTIVE';
}

export const mockOwnerOf = (operatorId: string) => mockDistribution().own.find((link) => link.operatorId === operatorId)?.sellerId ?? null;

export const mockRowByCode = (code: string) => [...mockDistribution().rows.values()].find((row) => row.code === code) ?? null;

/** `AffiliateStreamDto.distribution` (taklif §1): rejim tanlanmagan — umumiy navbat. */
export function mockDistributionSummary(streamId: string): StreamDistributionSummary {
  const row = mockDistribution().rows.get(streamId);
  if (!row) return { mode: 'ALL', operatorCount: 0, operatorNames: [], unavailable: 0 };
  return {
    mode: row.mode,
    operatorCount: row.operatorIds.length,
    operatorNames: row.operatorIds.map((id) => findMockUserById(id)?.name ?? id),
    unavailable: row.operatorIds.filter((id) => mockOperatorAvailability(id) !== 'ACTIVE').length,
  };
}

/**
 * Navbat qoidasi (taklif §5, BE-82): umumiy navbatdagi sahifa lidini har qanday operator oladi. Cheklangan sahifa lidini
 * faqat biriktirilgan faol operator oladi; biriktirilganlarning hech biri lid ololmasa — darhol hamma (lid yo'qolmaydi).
 * Tanlangan operatorlar lidni `MOCK_FALLBACK_MINUTES` ichida olmasa — umumiy navbatga o'tadi; o'z operatori rejimida
 * kutish muddati yo'q (sotuvchi shuni tanlagan).
 */
export function mockMayTakeLead(streamCode: string, waitingSince: string, operatorId: string | undefined, now = mockNow()): boolean {
  const row = mockRowByCode(streamCode);
  if (!row) return true;
  const active = row.operatorIds.filter((id) => mockOperatorAvailability(id) === 'ACTIVE');
  if (!active.length) return true;
  if (operatorId && active.includes(operatorId)) return true;
  if (row.mode === 'OWN') return false;
  const since = Math.max(Date.parse(waitingSince) || 0, Date.parse(row.updatedAt) || 0);
  return now - since >= MOCK_FALLBACK_MINUTES * MINUTE;
}

export function nextMockSequence(): number {
  const current = mockDistribution();
  current.sequence += 1;
  return current.sequence;
}
