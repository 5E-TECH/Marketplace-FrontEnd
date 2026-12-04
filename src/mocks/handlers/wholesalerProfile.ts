import { http, type HttpHandler } from 'msw';
import { db } from '../db';
import type { MockInboundWholesaler } from '../fixtures/inbound';
import { findMockUser, moveMockAccountPhone } from '../fixtures/users';
import { MOCK_PROFILE_CODE, nextProfileId, PROFILE_CODE_TTL_MS, profileStore, type MockCodeChallenge } from '../fixtures/wholesalerProfile';
import { API, fail, ok } from '../utils';
import { guard } from './wholesalerCabinet';

/**
 * Optovik kabineti (FE-23) — profil sahifasining taklif endpointlari (docs/api-taklif/fe-23-optovik-kabineti.md):
 * rekvizit va bank o'zgarishi so'rovi (admin tasdiqlaydi), kirish raqamini almashtirish (SMS kod 123456).
 * `wholesalerCabinetHandlers` dan oldin ro'yxatga olingan.
 */
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const invalid = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, message }] });

/** Asos hujjat yoki bank xati — shu optovik yuklagan yopiq hujjat (`POST /wholesaler/documents`). */
const ownDocument = (wholesaler: MockInboundWholesaler, id: unknown) =>
  db.cabinetDocuments.find((item) => item.wholesalerId === wholesaler.id && item.id === text(id)) ?? null;

/** Kod tekshiruvi: muddati o'tgan — 410, noto'g'ri — 400 (kirish kodi bilan bir xil xato kodlari). */
function checkCode(challenge: MockCodeChallenge, code: unknown): Response | null {
  if (Date.parse(challenge.expiresAt) <= Date.now()) return fail(410, 'CODE_EXPIRED', 'Kod muddati o‘tdi — qayta so‘rang');
  if (text(code) !== MOCK_PROFILE_CODE) return fail(400, 'INVALID_CODE', 'Kod noto‘g‘ri');
  return null;
}

export const wholesalerProfileHandlers: HttpHandler[] = [
  // Rekvizit o'zgarishi so'rovi: nom va rahbar majburiy, STIR o'zgarmaydi; ochiq so'rov bo'lsa — 409.
  http.post(`${API}/wholesaler/profile/requisites-change`, async ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (!text(body.name)) return invalid('name', 'Kompaniya nomini yozing');
    if (!text(body.directorName)) return invalid('directorName', 'Rahbar F.I.Sh. ni yozing');
    if ('tin' in body) return invalid('tin', 'STIR o‘zgarmaydi — boshqa STIR bilan yangi ariza beriladi');
    const document = body.documentId === undefined ? null : ownDocument(wholesaler, body.documentId);
    if (body.documentId !== undefined && !document) return invalid('documentId', 'Asos hujjat topilmadi — qayta yuklang');
    if (profileStore.requisites.get(wholesaler)?.status === 'PENDING') return fail(409, 'CONFLICT', 'Oldingi so‘rov hali tekshiruvda');
    const change = {
      id: nextProfileId('RQ'), name: text(body.name), directorName: text(body.directorName), address: text(body.address) || null,
      fileName: document?.fileName ?? null, requestedAt: new Date().toISOString(), status: 'PENDING' as const, note: null,
    };
    profileStore.requisites.set(wholesaler, change);
    return ok(change, 201);
  }),

  http.delete(`${API}/wholesaler/profile/requisites-change/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const change = profileStore.requisites.get(wholesaler);
    if (!change || change.id !== String(params.id)) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    profileStore.requisites.delete(wholesaler);
    return ok({ id: change.id });
  }),

  // Bank o'zgarishi, 1-qadam: yangi hisob + bank xati → kirish raqamiga SMS kod.
  http.post(`${API}/wholesaler/profile/bank-change`, async ({ request, cookies }) => {
    const { denied, user, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const bankName = text(body.bankName);
    const bankMfo = text(body.bankMfo);
    const bankAccount = text(body.bankAccount);
    if (!bankName) return invalid('bankName', 'Bank nomini yozing');
    if (!/^\d{5}$/.test(bankMfo)) return invalid('bankMfo', 'MFO — 5 raqam');
    if (!/^\d{20}$/.test(bankAccount)) return invalid('bankAccount', 'Hisob raqami — 20 raqam');
    if (bankAccount === wholesaler.bankAccount) return invalid('bankAccount', 'Bu hozirgi hisob — yangisini yozing');
    const document = ownDocument(wholesaler, body.documentId);
    if (!document) return invalid('documentId', 'Bank xatini yuklang');
    if (wholesaler.bankChangeRequest) return fail(409, 'CONFLICT', 'Oldingi bank so‘rovi hali tekshiruvda');
    const challenge: MockCodeChallenge = {
      kind: 'bank', requestId: nextProfileId('BC'), wholesalerId: wholesaler.id, sentTo: wholesaler.cabinet?.phone ?? user.phone,
      expiresAt: new Date(Date.now() + PROFILE_CODE_TTL_MS).toISOString(), bankName, bankMfo, bankAccount, documentId: document.id, fileName: document.fileName,
    };
    profileStore.challenges.set(challenge.requestId, challenge);
    return ok({ requestId: challenge.requestId, sentTo: challenge.sentTo, expiresAt: challenge.expiresAt }, 201);
  }),

  // 2-qadam: SMS kod → so'rov adminga (admin-optovik-karta «Bank so‘rovi»); tasdiqlanguncha o'tkazma eski hisobga.
  http.post(`${API}/wholesaler/profile/bank-change/:id/confirm`, async ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const challenge = profileStore.challenges.get(String(params.id));
    if (!challenge || challenge.kind !== 'bank' || challenge.wholesalerId !== wholesaler.id) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const problem = checkCode(challenge, body.code);
    if (problem) return problem;
    profileStore.challenges.delete(challenge.requestId);
    const change = {
      id: challenge.requestId, requestedAt: new Date().toISOString(), bankName: challenge.bankName, bankMfo: challenge.bankMfo, bankAccount: challenge.bankAccount,
      file: { id: challenge.documentId, fileName: challenge.fileName },
    };
    wholesaler.bankChangeRequest = change;
    profileStore.bankRejections.delete(wholesaler);
    return ok({ ...change, fileName: challenge.fileName, status: 'PENDING', note: null }, 201);
  }),

  http.delete(`${API}/wholesaler/profile/bank-change/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    if (!wholesaler.bankChangeRequest || wholesaler.bankChangeRequest.id !== String(params.id)) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    wholesaler.bankChangeRequest = null;
    return ok({ id: String(params.id) });
  }),

  // Kirish raqami, 1-qadam: yangi raqamga SMS kod (5 daqiqa).
  http.post(`${API}/wholesaler/profile/phone-change`, async ({ request, cookies }) => {
    const { denied, user, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const phone = text(body.phone);
    if (!/^\+998\d{9}$/.test(phone)) return invalid('phone', 'Raqam +998 va 9 raqam bo‘lishi kerak');
    if (phone === (wholesaler.cabinet?.phone ?? user.phone)) return invalid('phone', 'Bu hozirgi raqam');
    if (findMockUser(phone)) return fail(409, 'CONFLICT', 'Bu raqam boshqa hisobga biriktirilgan');
    const challenge: MockCodeChallenge = {
      kind: 'phone', requestId: nextProfileId('PC'), wholesalerId: wholesaler.id, userId: user.id, sentTo: phone,
      expiresAt: new Date(Date.now() + PROFILE_CODE_TTL_MS).toISOString(),
    };
    profileStore.challenges.set(challenge.requestId, challenge);
    return ok({ requestId: challenge.requestId, sentTo: phone, expiresAt: challenge.expiresAt }, 201);
  }),

  // 2-qadam: raqam almashadi, hamma sessiyalar yopiladi (mock: sessiya avlodi +1 — eski cookie bilan refresh 401).
  http.post(`${API}/wholesaler/profile/phone-change/:id/confirm`, async ({ request, cookies, params }) => {
    const { denied, user, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const challenge = profileStore.challenges.get(String(params.id));
    if (!challenge || challenge.kind !== 'phone' || challenge.userId !== user.id) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const problem = checkCode(challenge, body.code);
    if (problem) return problem;
    profileStore.challenges.delete(challenge.requestId);
    moveMockAccountPhone(user, challenge.sentTo);
    user.sessionEpoch += 1;
    if (wholesaler.cabinet) wholesaler.cabinet = { ...wholesaler.cabinet, phone: challenge.sentTo };
    return ok({ phone: challenge.sentTo });
  }),
];
