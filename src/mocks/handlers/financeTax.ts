import { http, HttpResponse, type HttpHandler } from 'msw';
import { buildTaxRegistry, isMonthKey, isYearKey, monthOf, periodRange, periodTotals, registryFileName } from '../../features/financeTax/lib/taxRegistry';
import type { SellerEntry } from '../../features/selfEmployedReview/model/selfEmployedTypes';
import { buildCsv, csvFileName, formatCsvDate } from '../../shared/lib/csv';
import { db } from '../db';
import { samplePdf } from '../samplePdf';
import { sampleXlsx, type XlsxCell } from '../sampleXlsx';
import { API, fail } from '../utils';
import { currentMockUser } from './auth';
import { mockTaxSources } from './financeWithdrawals';
import { mockSellerNow, mockSellerWithdrawals } from './sellerFinance';
import { guard } from './staff';

/**
 * FE-43 «Soliq hisobotlari» — BE-63 taklifi (docs/api-taklif/fe-43-soliq-hisobotlari.md): backendda hali yo'q, mock
 * taklif shaklida. Gateway qoidalari kabi: query da faqat ruxsat berilgan parametrlar (`forbidNonWhitelisted` — boshqasi
 * 400 «property … should not exist»), `month` — `YYYY-MM`, `period` — `YYYY-MM` yoki `YYYY`, rollar — 403.
 * Reestr manbai — pul yechish mock'i (`financeWithdrawals`): to'langan so'rovlar va amaldagi JShShIR arizalari.
 */
const FINANCE = ['FINANCE', 'SUPERADMIN'];

function unknownParams(url: URL, allowed: readonly string[]): Response | null {
  const extra = [...url.searchParams.keys()].filter((key) => !allowed.includes(key));
  if (!extra.length) return null;
  const messages = extra.map((key) => `property ${key} should not exist`);
  return fail(400, 'VALIDATION_ERROR', messages.join(', '), undefined, { details: extra.map((field) => ({ field, error: `property ${field} should not exist` })) });
}

const attachment = (name: string) => `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`;

const HEADERS = ['№', 'Sotuvchi (F.I.Sh.)', 'Sotuvchi ID', 'JShShIR', 'To‘lovlar soni', 'To‘langan daromad, so‘m', 'Ushlangan soliq 1%, so‘m', 'Kartaga o‘tkazilgan, so‘m', 'Birinchi to‘lov', 'Oxirgi to‘lov'];
const dayOf = (iso: string) => formatCsvDate(new Date(Date.parse(iso) + 5 * 3_600_000).toISOString().slice(0, 10));

export const financeTaxHandlers: HttpHandler[] = [
  // Taklif §2: reestr fayli — to'liq JShShIR, oxirida «Jami»; yuklab olish auditga yoziladi.
  http.get(`${API}/admin/finance/tax/registry/export`, ({ request, cookies }) => {
    const { actor, denied } = guard(request, cookies, FINANCE);
    if (denied) return denied;
    const url = new URL(request.url);
    const extra = unknownParams(url, ['month', 'format']);
    if (extra) return extra;
    const month = url.searchParams.get('month');
    const format = url.searchParams.get('format') ?? 'csv';
    if (!isMonthKey(month)) return fail(400, 'VALIDATION_ERROR', 'month: YYYY-MM kerak', undefined, { details: [{ field: 'month', error: 'month: YYYY-MM kerak' }] });
    if (format !== 'csv' && format !== 'xlsx') return fail(400, 'VALIDATION_ERROR', 'format: csv yoki xlsx', undefined, { details: [{ field: 'format', error: 'format must be one of the following values: csv, xlsx' }] });
    const { paid, applications } = mockTaxSources();
    const directory = new Map<string, SellerEntry>([...applications].map(([id, item]) => [id, item]));
    const registry = buildTaxRegistry(paid, directory, month);
    const rows: XlsxCell[][] = [
      HEADERS,
      ...registry.rows.map((row, index) => [
        index + 1, row.fullName ?? `Sotuvchi #${row.affiliateId}`, row.affiliateId, applications.get(row.affiliateId)?.pinfl ?? '',
        row.payouts, row.gross, row.tax, row.net, dayOf(row.firstPaidAt), dayOf(row.lastPaidAt),
      ]),
      ['Jami', registry.totals.sellers, '', '', registry.totals.payouts, registry.totals.gross, registry.totals.tax, registry.totals.net, '', ''],
    ];
    db.userAudit.unshift({
      id: `UA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(), actorId: actor.id, actorName: actor.name,
      action: 'tax-registry.export', entityType: 'TaxRegistry', entityId: month, meta: { month, format, rows: registry.rows.length, tax: registry.totals.tax },
    });
    if (format === 'xlsx') {
      const name = registryFileName('soliq-reestri', month, 'xlsx');
      return new HttpResponse(sampleXlsx(`1% ${month}`, rows).buffer as ArrayBuffer, {
        headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': attachment(name), 'Cache-Control': 'private, no-store' },
      });
    }
    const csv = buildCsv(HEADERS.map((header, index) => ({ header, value: (row: XlsxCell[]) => row[index] })), rows.slice(1));
    return new HttpResponse(csv, {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': attachment(csvFileName('soliq-reestri', registry.from, registry.to)), 'Cache-Control': 'private, no-store' },
    });
  }),

  // Taklif §3: sotuvchi daromad va soliq ma'lumotnomasi — oy (`2026-12`) yoki yil (`2026`); kelajak davr — 400.
  http.get(`${API}/affiliate/tax/income-statement`, ({ request, cookies }) => {
    const user = currentMockUser(request, cookies);
    if (!user) return fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan');
    if (user.role !== 'AFFILIATE') return fail(403, 'FORBIDDEN', 'Bu amal uchun ruxsat yetarli emas');
    const url = new URL(request.url);
    const extra = unknownParams(url, ['period']);
    if (extra) return extra;
    const period = url.searchParams.get('period');
    if (!isMonthKey(period) && !isYearKey(period)) return fail(400, 'VALIDATION_ERROR', 'period: YYYY-MM yoki YYYY kerak', undefined, { details: [{ field: 'period', error: 'period: YYYY-MM yoki YYYY kerak' }] });
    const current = monthOf(mockSellerNow());
    if ((isYearKey(period) ? `${period}-01` : period) > current) return fail(400, 'VALIDATION_ERROR', 'Davr hali kelmagan');
    const totals = periodTotals(mockSellerWithdrawals(user, cookies), period);
    const { from, to } = periodRange(period);
    const name = `daromad-malumotnomasi_${period}.pdf`;
    const pdf = samplePdf([
      'Sotuvchi daromadi va soliq ma\'lumotnomasi',
      user.name,
      `Davr: ${formatCsvDate(from)} - ${formatCsvDate(to)}`,
      `To'lovlar: ${totals.payouts}`,
      `To'langan daromad: ${totals.gross} so'm`,
      `Ushlangan soliq 1%: ${totals.tax} so'm`,
      `Kartaga o'tkazilgan: ${totals.net} so'm`,
    ]);
    return new HttpResponse(pdf.buffer as ArrayBuffer, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': attachment(name), 'Cache-Control': 'private, no-store' },
    });
  }),
];
