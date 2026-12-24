import type { LegalDocument } from '../features/sellerAuth/model/legalDocument';
import type { AgreementAcceptance } from '../features/sellerProfile/model/sellerProfileTypes';
import type { AcceptanceSource } from '../features/legalDocuments/model/legalTypes';
import { allMockAccounts, type MockAccount } from './fixtures/users';
import { seeded } from './utils';

/**
 * Huquqiy hujjatlar (FE-49) — backend `identity.legal_document` va `identity.user_agreement` ning mock nusxasi
 * (affiliate-auth.service, be908a7):
 * - joriy versiya — `effective_at` bo'sh yoki o'tgan qatorlardan `COALESCE(effective_at, created_at)` eng kattasi;
 *   javobda `effectiveAt` — `effective_at`, bo'lmasa (matn bor) — `created_at`, matnsiz — null;
 * - e'lon — yangi qator (`(type, version)` takror — 409); kelajakdagi vaqt bilan — shu vaqtgacha joriy o'zgarmaydi;
 * - qabul — `(user, type, version)` bitta qator; `pendingAgreements` — joriy (matnli) versiyasi qabul qilinmagan
 *   sotuvchi hujjatlari (oferta va rozilik).
 * Boshlang'ich matnlar — namuna (EQ-10 yurist matni kelgach superadmin e'lon qiladi).
 */
export type MockLegalType = LegalDocument['type'];

export interface MockLegalRow {
  id: number;
  type: MockLegalType;
  version: string;
  effectiveAt: string | null;
  summary: LegalDocument['summary'];
  sections: LegalDocument['sections'];
  createdBy: { id: string; name: string } | null;
  createdAt: string;
}

export interface MockAcceptanceRow {
  id: number;
  userId: string;
  type: MockLegalType;
  version: string;
  acceptedAt: string;
  source: AcceptanceSource;
}

/** Boshlang'ich (seed) versiyalar e'lon qilingan payt — 01.11.2026, 09:20 (Toshkent). */
const SEED_AT = '2026-11-01T04:20:00.000Z';
const DAY = 24 * 60 * 60_000;

const OFFER_SECTIONS = [
  'Atamalar va taraflar', 'Sotuvchi sahifasi va lid', 'Haq va uni hisoblash', 'Ushlab turish va pul yechish', 'Soliq maqomi',
  'Reklama qoidalari', 'Mijoz ma’lumoti', 'Choralar va bloklash', 'O‘zgartirish va yangi versiya',
];
const CONTRACT_SECTIONS = [
  'Atamalar va taraflar', 'Tovarni topshirish va saqlash', 'Sotish va narx', 'Hisob-kitob va akt-sverka', 'Qaytarish va brak',
  'Fiskal chek', 'Javobgarlik', 'O‘zgartirish va yangi versiya',
];

function seedRows(): MockLegalRow[] {
  return [
    {
      id: 1, type: 'affiliate-offer', version: '1.0', effectiveAt: null, createdBy: null, createdAt: SEED_AT,
      summary: [
        { term: 'Haq', text: 'faqat mijoz to‘lagan buyurtma uchun, so‘mda yoziladi.' },
        { term: 'Pul yechish', text: 'kuniga 1 marta, kamida 50 000 so‘m, 24 soat ichida; 1% soliq ushlab qolinadi.' },
        { term: 'Soliq maqomi', text: 'pul yechishdan oldin o‘zini o‘zi band qilganlik (JShShIR) tekshiriladi.' },
        { term: 'Qoidabuzarlik', text: 'ogohlantirish → haqni 30 kungacha ushlab turish → bloklash.' },
      ],
      sections: OFFER_SECTIONS.map((title, index) => ({ id: `s${index + 1}`, title: `${index + 1}. ${title}`, body: '[oferta matni — EQ-10, yurist tayyorlaydi]' })),
    },
    {
      id: 2, type: 'personal-data-consent', version: '1.0', effectiveAt: null, createdBy: null, createdAt: SEED_AT,
      summary: [],
      sections: [
        { id: 'what', title: 'Qaysi ma’lumot', body: 'telefon raqami; JShShIR va maqom (tekshirilgan vaqti bilan); karta — faqat provayder belgisi va oxirgi 4 raqam' },
        { id: 'why', title: 'Nima uchun', body: 'kabinetga kirish; soliq agenti sifatida 1% ni ushlab qolish va hisobot berish; pulni kartaga o‘tkazish' },
        { id: 'where', title: 'Qayerda saqlanadi', body: 'serverlar O‘zbekistonda' },
        { id: 'revoke', title: 'Rozilikni qaytarish', body: '[tartib — EQ-10]' },
      ],
    },
    {
      id: 3, type: 'wholesaler-contract', version: '1.0', effectiveAt: null, createdBy: null, createdAt: SEED_AT,
      summary: [
        { term: 'Tovar', text: 'omborimizda turadi, lekin sizniki: platforma tovarga egalik qilmaydi.' },
        { term: 'Haq', text: 'optovikdan alohida haq olinmaydi; har sotilgan dona uchun bazaviy narxingizni olasiz.' },
        { term: 'To‘lov', text: 'har hafta, akt-sverka bilan — sotilgan va qaytarish muddati o‘tgan tovar uchun.' },
        { term: 'Mijoz olmasa', text: 'sizga hech narsa yozilmaydi va sizdan pul olinmaydi; braki akt bilan qaytariladi.' },
        { term: 'Chek', text: 'fiskal chekda sizning STIR va komissioner belgisi turadi.' },
      ],
      sections: CONTRACT_SECTIONS.map((title, index) => ({ id: `w${index + 1}`, title: `${index + 1}. ${title}`, body: '[shartnoma matni — EQ-10, yurist tayyorlaydi]' })),
    },
  ];
}

interface LegalState {
  rows: MockLegalRow[];
  acceptances: MockAcceptanceRow[];
  nextId: number;
}

export const legalState: LegalState = { rows: seedRows(), acceptances: [], nextId: 1 };

export function resetMockLegal(): void {
  legalState.rows = seedRows();
  legalState.acceptances = [];
  legalState.nextId = 1;
  unsignedAccounts.clear();
}

/**
 * Superadmin ochgan hisob (FE-107): ro'yxatdan o'tmagan — oferta va rozilik hali qabul qilinmagan, birinchi kirishda
 * so'raladi (`pendingAgreements`). Tayyor mock hisoblardek o'tmishdagi qabul qatorlari yozilmaydi.
 */
const unsignedAccounts = new Set<string>();

export function markMockUnsignedAccount(userId: string): void {
  unsignedAccounts.add(userId);
}

/** E2E server soati: `mockNow` cookie (ISO) — bo'lmasa haqiqiy soat. */
export function mockNowOf(cookies: Record<string, string | undefined>): number {
  const parsed = cookies.mockNow ? Date.parse(cookies.mockNow) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : Date.now();
}

const start = (row: MockLegalRow) => Date.parse(row.effectiveAt ?? row.createdAt);

const toDto = (row: MockLegalRow): LegalDocument => ({
  type: row.type,
  version: row.version,
  // backend: matnli hujjat sanasiz e'lon qilingan bo'lsa — e'lon vaqti; matnsiz — null («e’lon qilinadi»)
  effectiveAt: row.effectiveAt ?? (row.sections.length ? row.createdAt : null),
  summary: row.summary,
  sections: row.sections,
});

/**
 * Joriy versiya `at` paytida (backend `currentDocument`: `effective_at IS NULL OR <= now()`). Backendda `now()` dan
 * keyin yaratilgan qator bo'lmaydi; mock `at` o'tmishda bo'lishi mumkin (ro'yxat paytidagi qabul) — shuning uchun
 * `at` dan keyin e'lon qilinganlar ham hisobga olinmaydi.
 */
export function currentLegalRow(type: MockLegalType, at = Date.now()): MockLegalRow | null {
  return legalState.rows
    .filter((row) => row.type === type && Date.parse(row.createdAt) <= at && (row.effectiveAt === null || Date.parse(row.effectiveAt) <= at))
    .sort((a, b) => start(b) - start(a) || b.id - a.id)[0] ?? null;
}

export function currentMockLegal(type: MockLegalType, at = Date.now()): LegalDocument | null {
  const row = currentLegalRow(type, at);
  return row ? toDto(row) : null;
}

/** Joriy versiya raqami (matnsiz bo'lsa ham) — ro'yxat va imzo tekshiruvi shu bilan solishtiradi. */
export const mockLegalVersion = (type: MockLegalType, at = Date.now()): string => currentLegalRow(type, at)?.version ?? '';

export const legalRowsOf = (type: MockLegalType) => legalState.rows.filter((row) => row.type === type);

/** E'lon: `(type, version)` bor — `null` (409). */
export function insertMockLegal(input: { type: MockLegalType; version: string; effectiveAt: string | null; summary: MockLegalRow['summary']; sections: MockLegalRow['sections']; actor: { id: string; name: string }; at: number }): MockLegalRow | null {
  if (legalState.rows.some((row) => row.type === input.type && row.version === input.version)) return null;
  const row: MockLegalRow = {
    id: Math.max(...legalState.rows.map((item) => item.id)) + 1,
    type: input.type, version: input.version, effectiveAt: input.effectiveAt, summary: input.summary, sections: input.sections,
    createdBy: input.actor, createdAt: new Date(input.at).toISOString(),
  };
  legalState.rows.push(row);
  return row;
}

// ── Qabul (user_agreement) ──────────────────────────────────────────────────

const SELLER_TYPES: readonly MockLegalType[] = ['affiliate-offer', 'personal-data-consent'];

/** Tayyor hisoblar qachon ro'yxatdan o'tgan: Jasur — 10, Sevara — 40 kun oldin (profil ham shunday), qolgani — 5–45. */
export function mockRegisteredAt(account: Pick<MockAccount, 'id'>): string {
  const days = account.id === 'U-0001' ? 10 : account.id === 'U-0010' ? 40 : seeded(`legal:${account.id}`, 5, 45);
  return new Date(Date.now() - days * DAY).toISOString();
}

/** Qabul qatori (ON CONFLICT DO NOTHING). */
export function recordMockAcceptance(userId: string, type: MockLegalType, version: string, source: AcceptanceSource, at = new Date().toISOString()): void {
  if (legalState.acceptances.some((row) => row.userId === userId && row.type === type && row.version === version)) return;
  legalState.acceptances.push({ id: legalState.nextId, userId, type, version, acceptedAt: at, source });
  legalState.nextId += 1;
}

/**
 * Tayyor hisob (mock ro'yxatidagi sotuvchi) ro'yxatdan o'tganda o'sha paytdagi joriy versiyalarni qabul qilgan —
 * birinchi murojaatda yoziladi. Ro'yxat seed hujjatdan oldin bo'lsa — eng birinchi versiya.
 */
export function ensureMockAcceptances(account: Pick<MockAccount, 'id' | 'role'>): void {
  if (account.role !== 'AFFILIATE' || unsignedAccounts.has(account.id) || legalState.acceptances.some((row) => row.userId === account.id)) return;
  const at = mockRegisteredAt(account);
  for (const type of SELLER_TYPES) {
    const row = currentLegalRow(type, Date.parse(at)) ?? legalRowsOf(type).sort((a, b) => a.id - b.id)[0];
    if (row) recordMockAcceptance(account.id, type, row.version, 'REGISTRATION', at);
  }
}

/** Profil `agreements`: yangisi birinchi, har turning eng so'nggisi — `current`. */
export function mockAgreementsOf(account: Pick<MockAccount, 'id' | 'role'>): AgreementAcceptance[] {
  ensureMockAcceptances(account);
  const rows = legalState.acceptances
    .filter((row) => row.userId === account.id && (SELLER_TYPES as readonly string[]).includes(row.type))
    .sort((a, b) => Date.parse(b.acceptedAt) - Date.parse(a.acceptedAt) || b.id - a.id);
  const seen = new Set<string>();
  return rows.map((row) => {
    const current = !seen.has(row.type);
    seen.add(row.type);
    return { type: row.type as AgreementAcceptance['type'], version: row.version, acceptedAt: row.acceptedAt, current };
  });
}

/** Profil `pendingAgreements` (backend `profile`): joriy matnli versiyasi qabul qilinmagan oferta va rozilik. */
export function mockPendingOf(account: Pick<MockAccount, 'id' | 'role'>, at = Date.now()): Array<{ type: MockLegalType; version: string }> {
  ensureMockAcceptances(account);
  return SELLER_TYPES.flatMap((type) => {
    const doc = currentLegalRow(type, at);
    if (!doc?.sections.length) return [];
    const accepted = legalState.acceptances.some((row) => row.userId === account.id && row.type === type && row.version === doc.version);
    return accepted ? [] : [{ type, version: doc.version }];
  });
}

/**
 * BE-140 `pendingAccountGate` (oferta qismi): e'lon qilingan oferta yoki rozilik turini sotuvchi hech qabul qilmagan —
 * kabinet yopiq (403 `OFFER_NOT_ACCEPTED`). Bir marta qabul qilgan sotuvchini yangi versiya to'xtatmaydi (banner).
 */
export function mockOfferNeverAccepted(account: Pick<MockAccount, 'id' | 'role'>, at = Date.now()): boolean {
  if (account.role !== 'AFFILIATE') return false;
  ensureMockAcceptances(account);
  return SELLER_TYPES.some((type) => Boolean(currentLegalRow(type, at)?.sections.length) && !legalState.acceptances.some((row) => row.userId === account.id && row.type === type));
}

/** Jurnal uchun: hamma sotuvchi hisoblari (o'chirilmagan) — qabul qatorlari bilan. */
export function mockSellerAccounts(): MockAccount[] {
  const sellers = allMockAccounts().filter((account) => account.role === 'AFFILIATE' && !account.isDeleted);
  sellers.forEach(ensureMockAcceptances);
  return sellers;
}

export const acceptancesOf = (userId: string, type: MockLegalType) =>
  legalState.acceptances.filter((row) => row.userId === userId && row.type === type).sort((a, b) => Date.parse(b.acceptedAt) - Date.parse(a.acceptedAt) || b.id - a.id);
