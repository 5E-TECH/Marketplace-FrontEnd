import { db } from './db';
import { FRAUD_STREAMS } from './fixtures/fraud';
import { SECOND_SELLER_ID } from './fixtures/integrations';
import { DISTRIBUTION_PAGE_SEEDS, MOCK_FALLBACK_MINUTES, OPERATOR_GROUP_SEEDS, OWN_OPERATOR_SEEDS } from './fixtures/leadDistribution';
import { allMockAccounts, findMockUserById, type MockAccount } from './fixtures/users';
import { mockNow } from './mockClock';
import { MOCK_AFFILIATES } from './orderStore';

/**
 * Lid taqsimoti holati (FE-56, backend BE-82): sahifa rejimi (`lead.stream.distribution_mode`) va SELECTED operatorlari
 * (`lead.stream_operator`), administrator biriktirgan o'z operatorlari (`lead.seller_operator`), superadmin sozlamasi
 * (`lead.lead_distribution_setting`) va nazoratchi guruhlari (taklif). Navbat qoidasi (`mockMayTakeLead`) — backend
 * `lead-distribution.ts` dagidek; operator «Keyingi lid» mockida ishlatiladi.
 */

export interface MockDistributionRow {
  streamId: string;
  code: string;
  sellerId: string;
  mode: 'SELECTED' | 'OWN';
  /** SELECTED operatorlari; OWN da bo'sh. */
  operatorIds: string[];
  updatedAt: string;
  /** Boshqa sotuvchining namuna sahifasi (`db.streams` da yo'q) — nazoratchi ro'yxati uchun. */
  extra: { productName: string; sellerName: string; waitingLeads: number; oldestAt: string } | null;
}

export interface MockOwnLink {
  operatorId: string;
  sellerId: string;
  createdAt: string;
}

export interface MockDistributionSettings {
  selectedFallbackMinutes: number;
  ownModeEnabled: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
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
  settings: MockDistributionSettings;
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
  const next: MockDistributionState = {
    rows: new Map(),
    own: OWN_OPERATOR_SEEDS.map((seed) => ({ operatorId: seed.operatorId, sellerId: seed.sellerId, createdAt: iso(now - seed.createdDaysAgo * DAY) })),
    settings: { selectedFallbackMinutes: MOCK_FALLBACK_MINUTES, ownModeEnabled: false, updatedBy: null, updatedAt: null },
    groups: OPERATOR_GROUP_SEEDS.map((seed) => ({ ...seed, operatorIds: [...seed.operatorIds], createdAt: iso(now - seed.createdDaysAgo * DAY) })),
    sequence: 0,
  };
  for (const seed of DISTRIBUTION_PAGE_SEEDS) {
    next.rows.set(seed.streamId, {
      streamId: seed.streamId, code: seed.code, sellerId: seed.sellerId, mode: seed.mode, operatorIds: [...seed.operatorIds], updatedAt: iso(now - seed.updatedDaysAgo * DAY),
      extra: { productName: seed.productName, sellerName: seed.sellerName, waitingLeads: seed.waitingLeads, oldestAt: iso(now - seed.oldestMinutes * MINUTE) },
    });
  }
  state = next;
  return next;
}

/** Superadmin sozlamasi (`PUT /admin/settings/lead-distribution`) — e2e va unit test uchun. */
export function setMockDistributionSettings(patch: Partial<Pick<MockDistributionSettings, 'selectedFallbackMinutes' | 'ownModeEnabled'>>, by: string | null = null): void {
  const current = mockDistribution();
  current.settings = { ...current.settings, ...patch, updatedBy: by, updatedAt: iso(mockNow()) };
}

/**
 * Administrator o'z operatorini biriktiradi (`PUT /admin/lead-distribution/own-operators/{operatorId}`): operator boshqa
 * sotuvchilarning SELECTED ro'yxatidan chiqariladi (backenddagidek). Boshqa sotuvchiga biriktirilgan — `false` (409).
 */
export function attachMockOwnOperator(operatorId: string, sellerId: string): boolean {
  const current = mockDistribution();
  const link = current.own.find((item) => item.operatorId === operatorId);
  if (link) return link.sellerId === sellerId;
  current.own.push({ operatorId, sellerId, createdAt: iso(mockNow()) });
  for (const row of current.rows.values()) {
    if (row.sellerId !== sellerId && row.mode === 'SELECTED') row.operatorIds = row.operatorIds.filter((id) => id !== operatorId);
  }
  return true;
}

/** Faol operator: `OPERATOR_LEAD`, faol, bloklanmagan, o'chirilmagan (backend `distribution-operators` sharti). */
export const isActiveMockOperator = (account: MockAccount | null): account is MockAccount =>
  Boolean(account && account.role === 'OPERATOR_LEAD' && account.isActive && !account.isBlocked && !account.isDeleted);

/** O'z operatorining egasi (sozlama o'chiq bo'lsa ham bog'lanish saqlanadi). */
export const mockOwnerOf = (operatorId: string) => mockDistribution().own.find((link) => link.operatorId === operatorId)?.sellerId ?? null;

const idNumber = (id: string) => Number(id.replace(/\D/g, '')) || 0;

/**
 * `GET /affiliate/distribution-operators`: faol operatorlar (ko'pi bilan 100, ID bo'yicha), boshqa sotuvchining o'z
 * operatori yo'q; `own` — shu sotuvchiga biriktirilgan. Telefon yo'q.
 */
export function mockDistributionCandidates(sellerId: string): Array<{ id: string; name: string | null; own: boolean }> {
  return allMockAccounts()
    .filter(isActiveMockOperator)
    .filter((account) => {
      const owner = mockOwnerOf(account.id);
      return owner === null || owner === sellerId;
    })
    .sort((a, b) => idNumber(a.id) - idNumber(b.id))
    .slice(0, 100)
    .map((account) => ({ id: account.id, name: account.name || null, own: mockOwnerOf(account.id) === sellerId }));
}

export const mockRowByCode = (code: string) => [...mockDistribution().rows.values()].find((row) => row.code === code) ?? null;

/** Sahifa kodi → sotuvchi ID (taqsimot qatori, Jasur T. va Sevara Y. sahifalari, firibgarlik namunasi, lidlar ro'yxati). */
export function mockStreamOwner(code: string): string | null {
  const row = mockRowByCode(code);
  if (row) return row.sellerId;
  if (db.streams.some((stream) => stream.code === code)) return 'U-0001';
  if (db.otherStreams.some((stream) => stream.code === code)) return SECOND_SELLER_ID;
  const fraud = Object.values(FRAUD_STREAMS).find((stream) => stream.code === code);
  if (fraud) return fraud.affiliateId;
  return MOCK_AFFILIATES.find((seller) => (seller.streams as readonly string[]).includes(code))?.id ?? null;
}

/**
 * Navbat qoidasi (backend `lead-distribution.ts`). «Kutdi» — lid `waitingSince` dan beri `selectedFallbackMinutes` o'tdi.
 * - O'z operatori (rejim yoqilgan va biriktirilgan): faqat o'z sotuvchisi sahifalari; SELECTED da — faqat tanlangan bo'lsa.
 * - Platforma operatori: ALL — ha; SELECTED — tanlangan yoki kutdi; OWN — rejim o'chiq, kutdi yoki sotuvchida o'z
 *   operatori yo'q. Tanlangan operator bloklansa ham tanlovda qoladi — lid muddatdan keyin umumiy navbatga o'tadi.
 * Qayta qo'ng'iroq egasi lidni har doim oladi (operator mockida alohida).
 */
export function mockMayTakeLead(streamCode: string, waitingSince: string, operatorId: string | undefined, now = mockNow()): boolean {
  const current = mockDistribution();
  const { ownModeEnabled, selectedFallbackMinutes } = current.settings;
  const row = mockRowByCode(streamCode);
  const seller = mockStreamOwner(streamCode);
  const ownSeller = operatorId && ownModeEnabled ? mockOwnerOf(operatorId) : null;
  if (ownSeller) {
    if (seller !== ownSeller) return false;
    return row?.mode === 'SELECTED' ? row.operatorIds.includes(operatorId ?? '') : true;
  }
  if (!row) return true;
  const waited = now - (Date.parse(waitingSince) || 0) >= selectedFallbackMinutes * MINUTE;
  if (row.mode === 'SELECTED') return (operatorId !== undefined && row.operatorIds.includes(operatorId)) || waited;
  const sellerHasOwn = seller !== null && current.own.some((link) => link.sellerId === seller);
  return !ownModeEnabled || waited || !sellerHasOwn;
}

export function nextMockSequence(): number {
  const current = mockDistribution();
  current.sequence += 1;
  return current.sequence;
}

export const mockOperatorName = (id: string) => findMockUserById(id)?.name ?? null;
