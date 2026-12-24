import { http } from 'msw';
import { db } from '../db';
import {
  mockSettlementNumber,
  paymentsStore,
  settlementDto,
  type MockSettlement,
  type MockSettlementSettings,
} from '../fixtures/wholesalerPayments';
import { API, fail, ok } from '../utils';
import { pushMockWholesalerPaidNotification } from './common';
import { mockPaymentsNow, staff } from './wholesalerPayments';

/**
 * Moliya: optoviklar bilan haftalik hisob-kitob (FE-51) — BE-33 `admin/finance/settlements` qoidalari
 * (`admin-settlements.controller.ts`, `settlement.service.ts`, be908a7):
 *  - `run` (FINANCE, SUPERADMIN): kesish — shu haftaning dushanbasi 00:00 Toshkent; davr — oldingi dushanba–yakshanba.
 *    Bank fayli olingan davr yopiq (`PERIOD_ALREADY_EXPORTED`), muddat sozlanmagan — `RETURN_WINDOW_NOT_SET`. Aktga
 *    qaytarish muddati o'tgan yozuvlar kiradi; optovikning shu davr akti bor bo'lsa — yangi qatorlar keyingi haftaga.
 *  - `bank-file` (FINANCE, SUPERADMIN): to'lovchi rekvizitlari yetishmasa — 409 (qaysilari), optovik rekvizitlari — 409
 *    (kimniki); davrning READY aktlari muzlatiladi: 0 so'm — VOID, hammasi qarzga — NETTED, qolgani — EXPORTED; faylda
 *    davrning hamma EXPORTED aktlari (qayta yuklashda ham). Yo'q bo'lsa — 404. CSV: UTF-8 BOM, «;», CRLF, 16 ustun.
 *  - `:id/paid` (FINANCE, SUPERADMIN): faqat EXPORTED (aks holda 409 INVALID_STATE), PAID — o'sha natija; optovikka
 *    «Pul o‘tkazildi» bitta (`dedupeKey`).
 *  - `settings`: ko'rish — FINANCE, SUPERADMIN; o'zgartirish — faqat SUPERADMIN (`UpdateSettlementSettingsDto`).
 * Mock soddaligi: ledger yo'q — qaytgan tovar qarzi `paymentsStore.debts`, aktga kirmagan yozuvlar `paymentsStore.due`.
 */

const WRITE = ['FINANCE', 'SUPERADMIN'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HOUR = 3_600_000;
const DAY_MS = 24 * HOUR;
/** Kelajak lahzasi bilan ishga tushirib bo'lmaydi; soat farqi uchun 5 daqiqa (backend `CLOCK_SKEW_MS`). */
const CLOCK_SKEW_MS = 5 * 60_000;

type FieldError = { field: string; error: string };
/** class-validator xatosi: `message` — ro'yxat, `details` — maydonlar (backend `AllExceptionsFilter`). */
const validation = (errors: FieldError[]) =>
  fail(400, 'VALIDATION_ERROR', errors[0].error, undefined, { message: errors.map((item) => item.error), details: errors });
const invalidState = (message: string) => fail(409, 'INVALID_STATE', message);

/** Backend `validDay`: haqiqiy sana bo'lmasa — 400. */
function realDay(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return DAY.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const plusDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Toshkent haftasi: kesish — dushanba 00:00 (UTC+5), davr — oldingi dushanba–yakshanba. */
function weekOf(asOf: number) {
  const local = new Date(asOf + 5 * HOUR);
  const monday = plusDays(local.toISOString().slice(0, 10), -((local.getUTCDay() + 6) % 7));
  return { cutoff: Date.parse(`${monday}T00:00:00+05:00`), periodStart: plusDays(monday, -7), periodEnd: plusDays(monday, -1) };
}

const PAYER_LABELS: [keyof MockSettlementSettings, string][] = [
  ['payerName', 'nomi'],
  ['payerTin', 'STIR'],
  ['payerAccount', 'hisob raqami'],
  ['payerBankName', 'bank nomi'],
  ['payerMfo', 'MFO'],
  ['paymentPurposeCode', 'to‘lov maqsadi kodi'],
];

const wholesalerOf = (id: string) => db.inbound.wholesalers.find((entry) => entry.id === id);

/** Oluvchi rekvizitlari to'liq emas optoviklar (backend `payees`). */
function payeesMissing(ids: string[]): string[] {
  return ids.filter((id) => {
    const item = wholesalerOf(id);
    return !item || !item.tin?.trim() || !item.bankAccount?.trim() || !item.bankName?.trim() || !item.bankMfo?.trim() || !item.contractNumber?.trim() || !item.contractDate;
  }).map((id) => wholesalerOf(id)?.name ?? `#${id}`);
}

const itemsTotal = (item: MockSettlement) => (item.items.length ? item.items.reduce((sum, row) => sum + row.amount, 0) : item.totalAmount);

/** Tayyor aktni muzlatish: 0 so'm — VOID; qarz ushlanadi; qolgan summa — EXPORTED, hammasi qarzga — NETTED. */
function freeze(item: MockSettlement, now: string): void {
  if (item.status !== 'READY') return;
  const total = itemsTotal(item);
  item.totalAmount = total;
  if (total <= 0) {
    item.status = 'VOID';
    return;
  }
  const debt = Math.max(0, paymentsStore.debts[item.wholesalerId] ?? 0);
  const exported = Math.max(0, total - debt);
  // Yopilmagan qarz keyingi aktga o'tadi (backend `carried_debt`).
  const carriedDebt = debt - (total - exported);
  paymentsStore.debts[item.wholesalerId] = carriedDebt;
  if (exported > 0) Object.assign(item, { status: 'EXPORTED', exportedTotal: exported, debtDeducted: total - exported, carriedDebt, exportedAt: now });
  else Object.assign(item, { status: 'NETTED', debtDeducted: total, carriedDebt });
}

/** Bank fayli katagi: bir qator, formula emas (boshidagi = + - @ olib tashlanadi), «;» yoki «"» bo'lsa — qo'shtirnoq. */
function bankCell(value: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().replace(/^[=+\-@\s]+/, '');
  return /[;"]/.test(clean) ? `"${clean.replace(/"/g, '""')}"` : clean;
}

const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');

const BANK_HEADER = [
  'Hujjat', 'Hujjat raqami', 'Sana', 'To‘lovchi', 'To‘lovchi STIR', 'To‘lovchi h/r', 'To‘lovchi banki', 'To‘lovchi MFO', 'Oluvchi',
  'Oluvchi STIR', 'Oluvchi h/r', 'Oluvchi banki', 'Oluvchi MFO', 'Summa', 'To‘lov maqsadi kodi', 'To‘lov maqsadi',
];

function bankCsv(rows: MockSettlement[], settings: MockSettlementSettings, today: string): string {
  const lines = rows.map((item) => {
    const payee = wholesalerOf(item.wholesalerId);
    const contract = payee?.contractNumber?.trim()
      ? `${payee.contractNumber.trim()}-sonli${payee.contractDate ? ` ${dmy(payee.contractDate)} sanadagi` : ''} komissiya shartnomasi bo‘yicha `
      : '';
    return [
      'To‘lov topshiriqnomasi', item.number, today, settings.payerName ?? '', settings.payerTin ?? '', settings.payerAccount ?? '',
      settings.payerBankName ?? '', settings.payerMfo ?? '', payee?.name ?? '', payee?.tin ?? '', payee?.bankAccount ?? '', payee?.bankName ?? '',
      payee?.bankMfo ?? '', String(item.exportedTotal ?? 0), settings.paymentPurposeCode ?? '',
      `${contract}sotilgan tovarlar uchun, akt ${item.number}, ${dmy(item.periodStart)}–${dmy(item.periodEnd)}`,
    ].map(bankCell).join(';');
  });
  return `\uFEFF${[BANK_HEADER.join(';'), ...lines].join('\r\n')}\r\n`;
}

const money = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const SETTING_FIELDS = ['returnWindowDays', 'payerName', 'payerTin', 'payerAccount', 'payerMfo', 'payerBankName', 'paymentPurposeCode'] as const;

/**
 * `UpdateSettlementSettingsDto` (whitelist, forbidNonWhitelisted) + servis tekshiruvi. BE-27: `comment` majburiy —
 * trim, satr, 3–500 belgi (class-validator xatolari dekoratorlar teskari tartibida: max, min, satr).
 */
function settingsErrors(body: Record<string, unknown>): FieldError[] {
  const errors: FieldError[] = [];
  const known: readonly string[] = ['comment', ...SETTING_FIELDS];
  const comment = typeof body.comment === 'string' ? body.comment.trim() : body.comment;
  if (typeof comment !== 'string') {
    errors.push({ field: 'comment', error: 'comment must be shorter than or equal to 500 characters' });
    errors.push({ field: 'comment', error: 'comment must be longer than or equal to 3 characters' });
    errors.push({ field: 'comment', error: 'comment must be a string' });
  } else if (comment.length > 500) errors.push({ field: 'comment', error: 'comment must be shorter than or equal to 500 characters' });
  else if (comment.length < 3) errors.push({ field: 'comment', error: 'comment must be longer than or equal to 3 characters' });
  for (const key of Object.keys(body)) if (!known.includes(key)) errors.push({ field: key, error: `property ${key} should not exist` });
  const days = body.returnWindowDays;
  if (days !== undefined) {
    if (typeof days !== 'number' || !Number.isInteger(days)) errors.push({ field: 'returnWindowDays', error: 'returnWindowDays must be an integer number' });
    else if (days < 0) errors.push({ field: 'returnWindowDays', error: 'returnWindowDays must not be less than 0' });
    else if (days > 365) errors.push({ field: 'returnWindowDays', error: 'returnWindowDays must not be greater than 365' });
  }
  for (const key of ['payerName', 'payerBankName']) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'string') errors.push({ field: key, error: `${key} must be a string` });
    else if (value.length < 2) errors.push({ field: key, error: `${key} must be longer than or equal to 2 characters` });
    else if (value.length > 200) errors.push({ field: key, error: `${key} must be shorter than or equal to 200 characters` });
  }
  const patterns: [string, RegExp, string][] = [
    ['payerTin', /^\d{9}$/, 'STIR 9 raqam bo‘lishi kerak'],
    ['payerAccount', /^\d{20}$/, 'Hisob raqami 20 raqam bo‘lishi kerak'],
    ['payerMfo', /^\d{5}$/, 'MFO 5 raqam bo‘lishi kerak'],
    ['paymentPurposeCode', /^\d{5}$/, 'To‘lov maqsadi kodi 5 raqam bo‘lishi kerak'],
  ];
  for (const [key, pattern, error] of patterns) {
    const value = body[key];
    if (value !== undefined && (typeof value !== 'string' || !pattern.test(value))) errors.push({ field: key, error });
  }
  return errors;
}

export const financeSettlementHandlers = [
  http.get(`${API}/admin/finance/settlements/settings`, ({ request, cookies }) => {
    const { denied } = staff(request, cookies, WRITE);
    return denied ?? ok({ ...paymentsStore.settings });
  }),

  http.put(`${API}/admin/finance/settlements/settings`, async ({ request, cookies }) => {
    const { denied } = staff(request, cookies, ['SUPERADMIN']);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const errors = settingsErrors(body ?? {});
    if (errors.length) return validation(errors);
    // Gateway (BE-27): izoh faqat auditga; kamida bitta sozlama maydoni kerak
    if (!SETTING_FIELDS.some((key) => body[key] !== undefined)) return fail(400, 'VALIDATION_ERROR', 'O‘zgartiriladigan sozlama berilmagan (kamida bitta maydon kerak)');
    // Servis: nom va bank nomi trim dan keyin ham kamida 2 belgi
    for (const [key, column] of [['payerName', 'payer_name'], ['payerBankName', 'payer_bank_name']] as const) {
      const value = body[key];
      if (typeof value === 'string' && value.trim().length < 2) return fail(400, 'VALIDATION_ERROR', `${column}: qiymat noto‘g‘ri`);
    }
    const next = { ...paymentsStore.settings };
    for (const key of SETTING_FIELDS) {
      const value = body[key];
      if (value === undefined) continue;
      if (key === 'returnWindowDays') next.returnWindowDays = value as number;
      else next[key] = key === 'payerName' || key === 'payerBankName' ? (value as string).trim() : (value as string);
    }
    paymentsStore.settings = next;
    return ok({ ...next });
  }),

  http.post(`${API}/admin/finance/settlements/run`, async ({ request, cookies }) => {
    const { denied } = staff(request, cookies, WRITE);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as { asOf?: unknown };
    const now = mockPaymentsNow();
    let asOf = now;
    if (body?.asOf !== undefined) {
      if (typeof body.asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(body.asOf)) return validation([{ field: 'asOf', error: 'asOf must match /^\\d{4}-\\d{2}-\\d{2}T/ regular expression' }]);
      asOf = Date.parse(body.asOf);
      if (Number.isNaN(asOf)) return fail(400, 'VALIDATION_ERROR', 'asOf noto‘g‘ri');
      if (asOf > now + CLOCK_SKEW_MS) return fail(400, 'VALIDATION_ERROR', 'asOf kelajakda bo‘lishi mumkin emas');
    }
    const { cutoff, periodStart, periodEnd } = weekOf(asOf);
    if (paymentsStore.settlements.some((item) => item.periodEnd === periodEnd && item.status !== 'READY'))
      return ok({ periodEnd, skipped: 'PERIOD_ALREADY_EXPORTED', settlements: 0, items: 0 });
    const days = paymentsStore.settings.returnWindowDays;
    if (days === null) return ok({ periodEnd, skipped: 'RETURN_WINDOW_NOT_SET', settlements: 0, items: 0 });
    const due = paymentsStore.due.filter((entry) => Date.parse(entry.deliveredAt) + days * DAY_MS <= cutoff);
    const byWholesaler = new Map<string, typeof due>();
    for (const entry of due) byWholesaler.set(entry.wholesalerId, [...(byWholesaler.get(entry.wholesalerId) ?? []), entry]);
    let settlements = 0;
    let items = 0;
    for (const [wholesalerId, list] of [...byWholesaler].sort(([a], [b]) => Number(a) - Number(b))) {
      if (paymentsStore.settlements.some((item) => item.wholesalerId === wholesalerId && item.periodEnd === periodEnd)) continue;
      const id = String(Math.max(0, ...paymentsStore.settlements.map((item) => Number(item.id))) + 1);
      const rows = list.map(({ orderId, productId, quantity, amount, deliveredAt }) => ({ orderId, productId, quantity, amount, deliveredAt }));
      paymentsStore.settlements.unshift({
        id, number: mockSettlementNumber(id), wholesalerId, periodStart, periodEnd, returnWindowDays: days, status: 'READY',
        totalAmount: rows.reduce((sum, row) => sum + row.amount, 0), exportedTotal: null, debtDeducted: 0, carriedDebt: 0, exportedAt: null,
        createdAt: new Date(now).toISOString(), paidAt: null, paidBy: null, items: rows, pendingAmount: null, pendingQty: null,
        acceptedAt: null, acceptedBy: null, acceptedTotal: null, disputes: [],
      });
      paymentsStore.due = paymentsStore.due.filter((entry) => !list.includes(entry));
      settlements += 1;
      items += rows.length;
    }
    return ok({ periodEnd, skipped: null, settlements, items });
  }),

  http.get(`${API}/admin/finance/settlements/bank-file`, ({ request, cookies }) => {
    const { denied } = staff(request, cookies, WRITE);
    if (denied) return denied;
    const periodEnd = new URL(request.url).searchParams.get('periodEnd') ?? '';
    if (!DAY.test(periodEnd)) return validation([{ field: 'periodEnd', error: 'periodEnd must match /^\\d{4}-\\d{2}-\\d{2}$/ regular expression' }]);
    if (!realDay(periodEnd)) return fail(400, 'VALIDATION_ERROR', 'periodEnd: YYYY-MM-DD sana kerak');
    const settings = paymentsStore.settings;
    const missing = PAYER_LABELS.filter(([key]) => !settings[key]).map(([, label]) => label);
    if (missing.length) return invalidState(`To‘lovchi (platforma) rekvizitlari sozlanmagan: ${missing.join(', ')} (Moliya → Sozlamalar, EQ-05)`);
    const inPeriod = (status: MockSettlement['status']) =>
      paymentsStore.settlements.filter((item) => item.periodEnd === periodEnd && item.status === status).sort((a, b) => Number(a.id) - Number(b.id));
    const ready = inPeriod('READY').sort((a, b) => Number(a.wholesalerId) - Number(b.wholesalerId) || Number(a.id) - Number(b.id));
    const payees = payeesMissing([...new Set([...ready, ...inPeriod('EXPORTED')].map((item) => item.wholesalerId))]);
    if (payees.length) return invalidState(`Optovik rekvizitlari to‘liq emas (STIR, hisob raqami, bank nomi, MFO, shartnoma raqami va sanasi): ${payees.join(', ')}`);
    const now = new Date(mockPaymentsNow()).toISOString();
    for (const item of ready) freeze(item, now);
    const rows = inPeriod('EXPORTED');
    if (!rows.length) return fail(404, 'NOT_FOUND', 'Bu davrda to‘lanadigan akt yo‘q');
    const today = now.slice(0, 10);
    return new Response(bankCsv(rows, settings, today), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="bank-topshiriqnoma_${today}.csv"` },
    });
  }),

  http.post(`${API}/admin/finance/settlements/:id/paid`, ({ request, cookies, params }) => {
    const { denied, user } = staff(request, cookies, WRITE);
    if (denied) return denied;
    if (!/^\d{1,19}$/.test(String(params.id))) return fail(400, 'VALIDATION_ERROR', 'id musbat son bo‘lishi kerak');
    const item = paymentsStore.settlements.find((entry) => entry.id === String(params.id));
    if (!item) return fail(404, 'NOT_FOUND', 'Akt topilmadi');
    if (item.status !== 'PAID') {
      if (item.status !== 'EXPORTED') return invalidState(`Akt ${item.status} holatida — «To‘landi» faqat bank faylidan keyin`);
      Object.assign(item, { status: 'PAID', paidBy: user.id, paidAt: new Date(mockPaymentsNow()).toISOString() });
    }
    // BE-47: gateway har «To‘landi» da xabar yuboradi, notification-service `dedupeKey` bilan bittasini qoldiradi
    const owner = wholesalerOf(item.wholesalerId)?.ownerUserId;
    if (owner)
      pushMockWholesalerPaidNotification({
        userId: owner, type: 'wholesaler_paid', title: 'Pul o‘tkazildi', isRead: false, createdAt: item.paidAt ?? new Date(mockPaymentsNow()).toISOString(),
        body: `Elchi Market: ${item.periodStart} – ${item.periodEnd} davri uchun ${money(item.exportedTotal ?? item.totalAmount)} so‘m o‘tkazildi (akt ${item.number}).`,
        data: { settlementId: item.id, number: item.number },
      });
    return ok(settlementDto(item, true));
  }),
];
