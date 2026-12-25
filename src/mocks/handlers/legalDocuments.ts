import { http, HttpResponse } from 'msw';
import type { LegalAcceptance, LegalAcceptanceCounts } from '../../features/legalDocuments/model/legalTypes';
import { db } from '../db';
import { findMockUserById } from '../fixtures/users';
import {
  acceptancesOf,
  currentLegalRow,
  currentMockLegal,
  insertMockLegal,
  legalRowsOf,
  legalState,
  mockNowOf,
  mockSellerAccounts,
  type MockLegalType,
} from '../legalStore';
import { samplePdf } from '../samplePdf';
import { API, fail, ok } from '../utils';
import { currentMockUser } from './auth';

/**
 * Huquqiy hujjatlar (FE-49) — backend be908a7 `LegalDocumentsController` va identity `affiliate-auth` qoidalari:
 * - `GET /legal/documents/{type}` (kirishsiz) — joriy versiya; noto'g'ri tur — 400 (ParseEnumPipe), yo'q — 404;
 * - `GET /legal/documents/{type}/pdf` — joriy versiya PDF i; matnsiz — 404 «Hujjat matni hali e’lon qilinmagan»;
 * - `PUT /admin/legal/documents/{type}` — faqat SUPERADMIN (ADMIN — 403 «Bu amal uchun ruxsat yetarli emas»),
 *   `PublishLegalDocumentDto` (ValidationPipe: ortiqcha maydon — «property … should not exist»), takror versiya — 409
 *   «Bu versiya allaqachon e’lon qilingan»; audit `legal.document.publish` (`meta: { effectiveAt, ip }`); javob — joriy
 *   versiya (kelajakdagi vaqt bilan e'londa — hali eskisi).
 * Taklif (docs/api-taklif/fe-49-ofertalar.md): versiyalar ro'yxati, qabul jurnali va CSV, audit `meta.fromVersion`.
 * `mockLegalApi=real` cookie — hozirgi backend: taklif endpointlari 404 «Cannot GET», `fromVersion` yozilmaydi.
 */
const TYPES: readonly MockLegalType[] = ['affiliate-offer', 'personal-data-consent', 'wholesaler-contract'];
const FILE: Record<MockLegalType, string> = { 'affiliate-offer': 'sotuvchi-ofertasi', 'personal-data-consent': 'rozilik', 'wholesaler-contract': 'komissiya-shartnomasi', 'operator-offer': 'operator-ofertasi' };
const TITLE: Record<MockLegalType, string> = { 'affiliate-offer': 'Sotuvchi ofertasi', 'personal-data-consent': 'Shaxsiy malumotlarga rozilik', 'wholesaler-contract': 'Komissiya shartnomasi (optovik)', 'operator-offer': 'Operator ofertasi (YaTT)' };

type Cookies = Record<string, string>;
const realApi = (cookies: Cookies) => cookies.mockLegalApi === 'real';
const isType = (value: unknown): value is MockLegalType => typeof value === 'string' && (TYPES as readonly string[]).includes(value);
const notRoute = (request: Request) => fail(404, 'NOT_FOUND', `Cannot ${request.method} ${new URL(request.url).pathname}`);
/** Nest `ParseEnumPipe`: noto'g'ri tur — 400. */
const badType = () => fail(400, 'VALIDATION_ERROR', 'Validation failed (enum string is expected)');

const validation = (errors: string[]) => {
  // all-exceptions.filter `validationField`: «property X …» → X; aks holda boshidagi oddiy nom (nuqtali yo'l — bo'sh).
  const field = (message: string) => message.match(/^property\s+([^\s]+)\s+/)?.[1] ?? message.match(/^([A-Za-z_$][\w$]*)\s+/)?.[1] ?? '';
  return fail(400, 'VALIDATION_ERROR', errors[0], undefined, { message: errors, details: errors.map((error) => ({ field: field(error), error })) });
};

/** class-validator `IsDateString({ strict: true })`: ISO 8601, mavjud sana. */
const isIsoDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(value) && Number.isFinite(Date.parse(value));

const nestedErrors = (list: unknown, name: string, max: number, fields: Record<string, number>): string[] => {
  if (!Array.isArray(list)) return [`${name} must be an array`];
  const errors: string[] = [];
  if (list.length > max) errors.push(`${name} must contain no more than ${max} elements`);
  list.forEach((item: unknown, index) => {
    const row = typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : {};
    for (const key of Object.keys(row)) if (!(key in fields)) errors.push(`${name}.${index}.property ${key} should not exist`);
    for (const [key, limit] of Object.entries(fields)) {
      const value = row[key];
      if (typeof value !== 'string') errors.push(`${name}.${index}.${key} must be a string`);
      else if (value.length > limit) errors.push(`${name}.${index}.${key} must be shorter than or equal to ${limit} characters`);
    }
  });
  return errors;
};

/** `PublishLegalDocumentDto` (whitelist + forbidNonWhitelisted). */
function publishErrors(body: Record<string, unknown>): string[] {
  const errors = Object.keys(body).filter((key) => !['version', 'effectiveAt', 'summary', 'sections'].includes(key)).map((key) => `property ${key} should not exist`);
  if (typeof body.version !== 'string' || !/^\d{1,3}(\.\d{1,3}){0,2}$/.test(body.version)) errors.push('Versiya: 1.0, 1.1, 2.0.1 kabi');
  if (body.effectiveAt !== undefined && body.effectiveAt !== null && (typeof body.effectiveAt !== 'string' || !isIsoDate(body.effectiveAt))) {
    errors.push('effectiveAt must be a valid ISO 8601 date string');
  }
  errors.push(...nestedErrors(body.summary, 'summary', 20, { term: 100, text: 1000 }));
  errors.push(...nestedErrors(body.sections, 'sections', 100, { id: 40, title: 300, body: 50_000 }));
  return errors;
}

const staffGuard = (request: Request, cookies: Cookies, roles: readonly string[]) => {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas'), user: null };
  return { denied: null, user };
};

const startOf = (row: { effectiveAt: string | null; createdAt: string }) => Date.parse(row.effectiveAt ?? row.createdAt);

// ── Qabul jurnali (taklif) ──────────────────────────────────────────────────

function journalRows(type: MockLegalType, now: number): LegalAcceptance[] {
  const current = currentLegalRow(type, now)?.version ?? '';
  const statusOf = (version: string, blocked: boolean): LegalAcceptance['status'] => (blocked ? 'BLOCKED' : version === current ? 'CURRENT' : 'REACCEPT');
  if (type === 'wholesaler-contract') {
    // Optovik imzosi — optovik yozuvida (`contractVersion`, `contractAcceptedAt`), mock manbasi shu.
    return db.inbound.wholesalers
      .filter((item) => item.contractVersion && item.contractAcceptedAt)
      .map((item) => ({
        userId: item.id, name: item.name, role: 'WHOLESALER' as const, version: item.contractVersion as string, acceptedAt: item.contractAcceptedAt as string,
        source: 'CABINET' as const, status: statusOf(item.contractVersion as string, item.status === 'SUSPENDED'), previous: null,
      }));
  }
  const sellers = mockSellerAccounts();
  const others = [...new Set(legalState.acceptances.filter((row) => row.type === type).map((row) => row.userId))]
    .filter((id) => !sellers.some((account) => account.id === id))
    .map((id) => findMockUserById(id))
    .filter((account): account is NonNullable<typeof account> => account !== null && !account.isDeleted);
  return [...sellers, ...others].flatMap((account) => {
    const [latest, previous] = acceptancesOf(account.id, type);
    if (!latest) return [];
    const blocked = Boolean(account.isBlocked || account.seller?.block);
    return [{
      userId: account.id, name: account.name || account.phone, role: account.role === 'WHOLESALER' ? 'WHOLESALER' as const : 'AFFILIATE' as const,
      version: latest.version, acceptedAt: latest.acceptedAt, source: latest.source, status: statusOf(latest.version, blocked),
      previous: previous ? { version: previous.version, acceptedAt: previous.acceptedAt } : null,
    }];
  });
}

const countsOf = (rows: readonly LegalAcceptance[]): LegalAcceptanceCounts => ({
  all: rows.length,
  current: rows.filter((row) => row.status === 'CURRENT').length,
  reaccept: rows.filter((row) => row.status === 'REACCEPT').length,
  blocked: rows.filter((row) => row.status === 'BLOCKED').length,
});

function filtered(url: URL, type: MockLegalType, now: number) {
  const all = journalRows(type, now).sort((a, b) => Date.parse(b.acceptedAt) - Date.parse(a.acceptedAt));
  const status = url.searchParams.get('status');
  const q = (url.searchParams.get('q') ?? '').trim().toLocaleLowerCase('uz');
  const rows = all.filter((row) => (!status || row.status === status) && (!q || row.name.toLocaleLowerCase('uz').includes(q)));
  return { all, rows };
}

const SOURCE_CSV: Record<LegalAcceptance['source'], string> = { REGISTRATION: 'Ro‘yxatdan o‘tishda', CABINET: 'Kabinetda' };
const STATUS_CSV: Record<LegalAcceptance['status'], string> = { CURRENT: 'Joriy versiya', REACCEPT: 'Qayta qabul kerak', BLOCKED: 'Bloklangan' };

export const legalDocumentsHandlers = [
  http.get(`${API}/legal/documents/:type/pdf`, ({ params, cookies }) => {
    if (!isType(params.type)) return badType();
    const doc = currentMockLegal(params.type, mockNowOf(cookies));
    if (!doc) return fail(404, 'NOT_FOUND', 'Hujjat topilmadi');
    if (!doc.sections.length) return fail(404, 'NOT_FOUND', 'Hujjat matni hali e’lon qilinmagan');
    const pdf = samplePdf([`${TITLE[doc.type]} - ${doc.version}-versiya`, ...doc.sections.slice(0, 30).map((section) => section.title)]);
    return new HttpResponse(pdf.buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${FILE[doc.type]}-${doc.version}.pdf"`, 'Cache-Control': 'no-cache' },
    });
  }),

  http.get(`${API}/legal/documents/:type`, ({ params, cookies }) => {
    if (!isType(params.type)) return badType();
    const doc = currentMockLegal(params.type, mockNowOf(cookies));
    return doc ? ok(doc) : fail(404, 'NOT_FOUND', 'Hujjat topilmadi');
  }),

  http.put(`${API}/admin/legal/documents/:type`, async ({ request, params, cookies }) => {
    const { denied, user } = staffGuard(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    if (!isType(params.type)) return badType();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const errors = publishErrors(typeof body === 'object' && body !== null ? body : {});
    if (errors.length) return validation(errors);
    const now = mockNowOf(cookies);
    const before = currentLegalRow(params.type, now);
    const effectiveAt = typeof body.effectiveAt === 'string' ? new Date(body.effectiveAt).toISOString() : null;
    const row = insertMockLegal({
      type: params.type, version: body.version as string, effectiveAt,
      summary: body.summary as never, sections: body.sections as never, actor: { id: user.id, name: user.name }, at: now,
    });
    if (!row) return fail(409, 'CONFLICT', 'Bu versiya allaqachon e’lon qilingan');
    db.userAudit.unshift({
      id: `LG-${now.toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date(now).toISOString(), actorId: user.id, actorName: user.name,
      action: 'legal.document.publish', entityType: 'LegalDocument', entityId: `${params.type}@${row.version}`,
      meta: { effectiveAt: body.effectiveAt ?? null, ip: '127.0.0.1', ...(realApi(cookies) ? {} : { fromVersion: before?.version ?? null }) },
    });
    return ok(currentMockLegal(params.type, now));
  }),

  http.get(`${API}/admin/legal/documents/:type/versions`, ({ request, params, cookies }) => {
    if (realApi(cookies)) return notRoute(request);
    const { denied } = staffGuard(request, cookies, ['ADMIN', 'SUPERADMIN']);
    if (denied) return denied;
    if (!isType(params.type)) return badType();
    const type = params.type;
    const accepted = (version: string) => journalRows(type, mockNowOf(cookies)).filter((row) => row.version === version).length;
    const items = legalRowsOf(type)
      .sort((a, b) => startOf(b) - startOf(a) || b.id - a.id)
      .map((row) => ({
        version: row.version,
        effectiveAt: row.effectiveAt ?? (row.sections.length ? row.createdAt : null),
        createdAt: row.createdAt,
        createdBy: row.createdBy,
        acceptedCount: accepted(row.version),
        summary: row.summary,
        sections: row.sections,
      }));
    return ok({ items });
  }),

  http.get(`${API}/admin/legal/documents/:type/acceptances/export`, ({ request, params, cookies }) => {
    if (realApi(cookies)) return notRoute(request);
    const { denied } = staffGuard(request, cookies, ['ADMIN', 'SUPERADMIN']);
    if (denied) return denied;
    if (!isType(params.type)) return badType();
    const { rows } = filtered(new URL(request.url), params.type, mockNowOf(cookies));
    const csv = ['Foydalanuvchi;Versiya;Qabul qilindi;Qayerda;Holat', ...rows.map((row) => [row.name, row.version, row.acceptedAt, SOURCE_CSV[row.source], STATUS_CSV[row.status]].join(';'))].join('\n');
    return new HttpResponse(`\uFEFF${csv}`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="qabul-jurnali-${params.type}.csv"` } });
  }),

  http.get(`${API}/admin/legal/documents/:type/acceptances`, ({ request, params, cookies }) => {
    if (realApi(cookies)) return notRoute(request);
    const { denied } = staffGuard(request, cookies, ['ADMIN', 'SUPERADMIN']);
    if (denied) return denied;
    if (!isType(params.type)) return badType();
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '1');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    if (!Number.isInteger(page) || page < 1) return validation(['page must not be less than 1']);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return validation(['limit must not be greater than 100']);
    const { all, rows } = filtered(url, params.type, mockNowOf(cookies));
    const lastCurrent = all.find((row) => row.status === 'CURRENT') ?? null;
    return ok({
      items: rows.slice((page - 1) * limit, page * limit),
      total: rows.length,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(rows.length / limit)),
      counts: countsOf(all),
      last: lastCurrent ? { name: lastCurrent.name, acceptedAt: lastCurrent.acceptedAt } : null,
    });
  }),
];
