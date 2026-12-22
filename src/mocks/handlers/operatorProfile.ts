import { http, type HttpHandler } from 'msw';
import { db } from '../db';
import { periodOf } from '../fixtures/operatorDays';
import { mockOperatorStats } from '../fixtures/staff';
import { allMockAccounts, findMockUserById, isIndependentMockOperator, type MockAccount } from '../fixtures/users';
import { addDays, API, fail, ok, tashkentDate } from '../utils';
import { guard, invalid } from './staff';

/**
 * Nazoratchi — operator profili (FE-21, nazoratchi-operator-profili): hammasi taklif — docs/api-taklif/fe-21-operator-profili.md.
 * Dizayn lahzasi: Dilnoza R. (U-0003) bugun 38 urinish, 9 tasdiq (9 / 22), 7 kunda 94 tasdiq → mijoz oldi 18, olmadi 7
 * (rad foizi 28%), 4-kun oldin dam olish; Temur K. (U-1062) — soxta tasdiq shubhasi (42%, 8 / 19), hodisa kecha 18:00;
 * Sanjar B. (U-1058) — bonus qaytarib olingan. Jamoa 7 kunda: 72 / 244 (30%).
 */
const MINUTE = 60_000;
const STAFF = ['SUPERVISOR', 'ADMIN', 'SUPERADMIN'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 31;

interface ProfileStore {
  requests: Map<string, { id: string; at: string; status: 'PENDING'; incidentId: string; orderIds: string[]; reason: string; by: string }>;
}

let store: ProfileStore | null = null;
const current = (): ProfileStore => {
  store ??= { requests: new Map() };
  return store;
};

export function resetMockOperatorProfile(): void {
  store = null;
}

/** Toshkent kuni va soati → ISO («kecha 18:00»). */
const tashkentAt = (date: string, hour: number) => new Date(Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00+05:00`)).toISOString();

/** Soxta tasdiq shubhasi — Firibgarlik markazida ko'rib chiqilmoqda (E-Admin-Firibgarlik «Soxta tasdiq · Temur K. · 13.01, 18:00»). */
function openIncidentOf(id: string, today: string) {
  return id === 'U-1062' ? { id: 'FI-2041', rule: 'FAKE_CONFIRM', status: 'IN_REVIEW', openedAt: tashkentAt(addDays(today, -1), 18), orderIds: ['L-1258', 'L-1240'] } : null;
}

/** Bonus qaytarib olingan (holatlar 3): admin qarori, sabab — soxta tasdiq (TZ 7); summa — EQ-04 dan keyin. */
function revokedOf(id: string) {
  return id === 'U-1058'
    ? { at: new Date(Date.now() - 2 * 24 * 60 * MINUTE).toISOString(), decidedBy: 'Nodira Karimova', rule: 'FAKE_CONFIRM', reason: null, orderIds: ['L-1219'], amount: null }
    : null;
}

/** Shu nazoratchi jamoasidagi operator (admin — hamma); aks holda 404 — boshqa jamoa ko'rinmaydi. */
function operatorFor(actor: MockAccount, id: unknown): MockAccount | null {
  const target = typeof id === 'string' ? findMockUserById(id) : null;
  if (!target || target.isDeleted || target.role !== 'OPERATOR_LEAD') return null;
  if (actor.role !== 'SUPERVISOR') return target;
  const team = db.teams.find((item) => item.supervisorId === actor.id);
  return team && target.staff?.teamId === team.id ? target : null;
}

const notFound = () => fail(404, 'NOT_FOUND', 'Operator jamoangizda topilmadi');
/** Shtatdagi operatorlar; YaTT operatorlar (FE-57) jamoaga kirmaydi. */
const teamOperators = () => allMockAccounts().filter((account) => account.role === 'OPERATOR_LEAD' && !account.isDeleted && !isIndependentMockOperator(account));

function todayOf(account: MockAccount) {
  const stats = mockOperatorStats(account.id, false);
  if (!stats) return { attempts: 0, answered: 0, confirmed: 0, valid: 0, firstCallMedianMinutes: null, upsellRate: null, bonusAmount: null };
  return {
    attempts: stats.attempts, answered: stats.answered, confirmed: stats.confirmed, valid: stats.valid,
    firstCallMedianMinutes: stats.firstCallMedianMinutes, upsellRate: null, bonusAmount: null,
  };
}

function teamToday() {
  const rows = teamOperators().map((account) => mockOperatorStats(account.id, false)).filter((row) => row !== null);
  const medians = rows.map((row) => row.firstCallMedianMinutes).sort((a, b) => a - b);
  const middle = Math.floor(medians.length / 2);
  return {
    confirmed: rows.reduce((sum, row) => sum + row.confirmed, 0),
    valid: rows.reduce((sum, row) => sum + row.valid, 0),
    firstCallMedianMinutes: medians.length ? (medians.length % 2 ? medians[middle] : Math.round((medians[middle - 1] + medians[middle]) / 2)) : null,
  };
}

function profileOf(account: MockAccount) {
  const today = tashkentDate();
  const request = [...current().requests.values()].find((item) => item.id.startsWith(`${account.id}:`)) ?? null;
  return {
    operatorId: account.id,
    name: account.name,
    code: account.id,
    createdAt: account.staff?.createdAt ?? null,
    lastLoginAt: account.staff?.lastLoginAt ?? null,
    softphone: { account: account.id.replace(/^U-/, ''), workspace: account.staff?.workspace ?? 'BROWSER' },
    generatedAt: new Date().toISOString(),
    today: todayOf(account),
    team: teamToday(),
    openIncident: openIncidentOf(account.id, today),
    bonus: {
      revoked: revokedOf(account.id),
      request: request ? { id: request.id, at: request.at, status: request.status } : null,
    },
  };
}

export const operatorProfileHandlers: HttpHandler[] = [
  http.get(`${API}/supervisor/operators/:id/profile`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const account = operatorFor(actor, params.id);
    return account ? ok(profileOf(account)) : notFound();
  }),

  // Davr: kunlar (shu kuni tasdiqlangan buyurtmalar va ulardan yakunlanganlari), jami va jamoa rad foizi.
  http.get(`${API}/supervisor/operators/:id/stats`, ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, STAFF);
    if (denied) return denied;
    const account = operatorFor(actor, params.id);
    if (!account) return notFound();
    const url = new URL(request.url);
    const from = url.searchParams.get('from') ?? '';
    const to = url.searchParams.get('to') ?? '';
    if (!DATE.test(from) || !DATE.test(to)) return invalid('from', 'from va to — Toshkent sanasi (YYYY-MM-DD)');
    const days = Math.round((Date.parse(to) - Date.parse(from)) / (24 * 60 * MINUTE)) + 1;
    if (days < 1 || days > MAX_RANGE_DAYS) return invalid('to', `Davr 1–${MAX_RANGE_DAYS} kun`);
    return ok(periodOf(account, from, to, tashkentDate()));
  }),

  // Bonusni qaytarish so'rovi ([savol] p-n3 §9.6): ochiq hodisaga qo'shiladi; qarorni admin qiladi.
  http.post(`${API}/supervisor/operators/:id/bonus-revoke-requests`, async ({ request, cookies, params }) => {
    const { actor, denied } = guard(request, cookies, ['SUPERVISOR']);
    if (denied) return denied;
    const account = operatorFor(actor, params.id);
    if (!account) return notFound();
    const body = (await request.json().catch(() => ({}))) as { incidentId?: unknown; orderIds?: unknown; reason?: unknown };
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason) return invalid('reason', 'Sabab va dalilni yozing');
    if (reason.length > 1000) return invalid('reason', 'Sabab 1000 belgidan oshmasin');
    const orderIds = Array.isArray(body.orderIds) ? body.orderIds.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : null;
    if (!orderIds) return invalid('orderIds', 'orderIds — buyurtma raqamlari ro‘yxati');
    const incident = openIncidentOf(account.id, tashkentDate());
    if (!incident || body.incidentId !== incident.id) return fail(409, 'FRAUD_INCIDENT_CLOSED', 'Ochiq hodisa yo‘q — so‘rovni hodisaga qo‘shib bo‘lmaydi');
    const store = current();
    if ([...store.requests.values()].some((item) => item.id.startsWith(`${account.id}:`) && item.status === 'PENDING')) {
      return fail(409, 'CONFLICT', 'So‘rov allaqachon yuborilgan — admin javobini kuting');
    }
    const at = new Date().toISOString();
    const saved = { id: `${account.id}:BR-${(store.requests.size + 1).toString()}`, at, status: 'PENDING' as const, incidentId: incident.id, orderIds, reason, by: actor.id };
    store.requests.set(saved.id, saved);
    db.userAudit.unshift({
      id: `BR-${Date.now().toString(36)}-${db.userAudit.length.toString()}`,
      createdAt: at,
      actorId: actor.id,
      actorName: actor.name,
      action: 'operator.bonus.revoke-request',
      entityType: 'User',
      entityId: account.id,
      meta: { ip: '127.0.0.1', targetName: account.name, incidentId: incident.id, orderIds, reason },
    });
    return ok({ id: saved.id, at, status: saved.status }, 201);
  }),
];
