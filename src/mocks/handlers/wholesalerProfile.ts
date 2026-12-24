import { http, type HttpHandler } from 'msw';
import { db } from '../db';
import type { components } from '../../generated/api-types';
import { mockBankChangeView, type MockInboundWholesaler } from '../fixtures/inbound';
import { findMockUser, moveMockAccountPhone } from '../fixtures/users';
import { MOCK_PROFILE_CODE, nextProfileId, PROFILE_CODE_TTL_MS, profileStore, type MockCodeChallenge, type MockRequisitesChange } from '../fixtures/wholesalerProfile';
import { smsClosed } from '../passwordLogin';
import { API, fail, ok } from '../utils';
import { guard } from './wholesalerCabinet';

/**
 * Optovik kabineti (FE-23) — profil sahifasining endpointlari (BE-25, backend dev be908a7): rekvizit va bank
 * o'zgarishi so'rovi (admin tasdiqlaydi), kirish raqamini almashtirish (mock SMS kodi 123456). Backend kabi: so'rovni
 * faqat faol optovik yuboradi (bekor qilish va raqam almashtirish — har qanday holatda), xato kodlari va javob
 * shakli — `Wholesaler*ChangeViewDto`, `WholesalerChangeChallengeDto`, `WholesalerChangeCancelResultDto`.
 * `wholesalerCabinetHandlers` dan oldin ro'yxatga olingan.
 */
type Schemas = components['schemas'];
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const invalid = (field: string, message: string) => fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, message }] });

/** Asos hujjat yoki bank xati — shu optovik yuklagan yopiq hujjat (`POST /wholesaler/documents`). */
const ownDocument = (wholesaler: MockInboundWholesaler, id: unknown) =>
  db.cabinetDocuments.find((item) => item.wholesalerId === wholesaler.id && item.id === text(id)) ?? null;

/** Kod tekshiruvi (identity OTP): muddati o'tgan — 410 `OTP_EXPIRED`, noto'g'ri — 400 `OTP_INVALID`. */
function checkCode(challenge: MockCodeChallenge, code: unknown): Response | null {
  if (!/^\d{6}$/.test(text(code))) return invalid('code', 'Kod 6 raqamdan iborat');
  if (Date.parse(challenge.expiresAt) <= Date.now()) return fail(410, 'OTP_EXPIRED', 'Kod muddati o‘tgan yoki so‘ralmagan — yangi kod so‘rang');
  if (text(code) !== MOCK_PROFILE_CODE) return fail(400, 'OTP_INVALID', 'Kod noto‘g‘ri', undefined, { attemptsLeft: 2 });
  return null;
}

const challengeView = (challenge: MockCodeChallenge) =>
  ({ requestId: challenge.requestId, sentTo: challenge.sentTo, expiresAt: challenge.expiresAt }) satisfies Schemas['WholesalerChangeChallengeDto'];

export const wholesalerProfileHandlers: HttpHandler[] = [
  // Rekvizit o'zgarishi so'rovi: nom va rahbar majburiy, STIR o'zgarmaydi; o'zgarish yo'q — 400; ochiq so'rov — 409.
  http.post(`${API}/wholesaler/profile/requisites-change`, async ({ request, cookies }) => {
    const { denied, wholesaler } = guard(request, cookies, { active: true });
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const name = text(body.name);
    const directorName = text(body.directorName);
    const address = text(body.address) || null;
    if (!name) return invalid('name', 'Kompaniya nomini yozing');
    if (name.length > 255) return invalid('name', 'Kompaniya nomi 255 belgidan oshmasin');
    if (!directorName) return invalid('directorName', 'Rahbar F.I.Sh. ni yozing');
    if (directorName.length > 255) return invalid('directorName', 'Rahbar F.I.Sh. 255 belgidan oshmasin');
    if ('tin' in body) return invalid('tin', 'STIR o‘zgarmaydi — boshqa STIR bilan yangi ariza beriladi');
    if (address && address.length > 1000) return invalid('address', 'Manzil 1000 belgidan oshmasin');
    const document = body.documentId === undefined ? null : ownDocument(wholesaler, body.documentId);
    if (body.documentId !== undefined && !document) return invalid('documentId', 'Asos hujjat topilmadi — qayta yuklang');
    const unchanged = name === wholesaler.name && directorName === (wholesaler.directorName ?? '') && (address === null || address === wholesaler.address);
    if (unchanged && !document) return fail(400, 'VALIDATION_ERROR', 'Rekvizitlarda o‘zgarish yo‘q');
    if (profileStore.requisites.get(wholesaler)?.status === 'PENDING') return fail(409, 'CHANGE_REQUEST_PENDING', 'Oldingi so‘rov hali tekshiruvda');
    const file = document ? { id: document.id, fileName: document.fileName } : null;
    const change: MockRequisitesChange = {
      id: nextProfileId('RQ'), status: 'PENDING', name, directorName, address, file, fileName: file?.fileName ?? null,
      requestedAt: new Date().toISOString(), note: null, decidedAt: null,
    };
    profileStore.requisites.set(wholesaler, change);
    return ok(change, 201);
  }),

  // Tekshiruvdagi so'rov — CANCELLED; rad etilgani — kabinetdan yopiladi (holati o'zgarmaydi).
  http.delete(`${API}/wholesaler/profile/requisites-change/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const change = profileStore.requisites.get(wholesaler);
    if (!change || change.id !== String(params.id)) return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
    profileStore.requisites.delete(wholesaler);
    return ok({ id: change.id, status: change.status === 'REJECTED' ? 'REJECTED' : 'CANCELLED' } satisfies Schemas['WholesalerChangeCancelResultDto']);
  }),

  // Bank o'zgarishi, 1-qadam: yangi hisob + bank xati → kirish raqamiga SMS kod. Avval so'rov tekshiriladi.
  http.post(`${API}/wholesaler/profile/bank-change`, async ({ request, cookies }) => {
    const { denied, user, wholesaler } = guard(request, cookies, { active: true });
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const bankName = text(body.bankName);
    const bankMfo = typeof body.bankMfo === 'string' ? body.bankMfo : '';
    const bankAccount = typeof body.bankAccount === 'string' ? body.bankAccount : '';
    if (!bankName) return invalid('bankName', 'Bank nomini yozing');
    if (bankName.length > 255) return invalid('bankName', 'Bank nomi 255 belgidan oshmasin');
    if (!/^\d{5}$/.test(bankMfo)) return invalid('bankMfo', 'MFO 5 raqamdan iborat bo‘lishi kerak');
    if (!/^\d{20}$/.test(bankAccount)) return invalid('bankAccount', 'Hisob raqami 20 raqamdan iborat bo‘lishi kerak');
    if (body.documentId === undefined || body.documentId === null || body.documentId === '') return invalid('documentId', 'Bank xatini yuklang');
    if (bankAccount === wholesaler.bankAccount) return invalid('bankAccount', 'Bu hozirgi hisob — yangisini yozing');
    const document = ownDocument(wholesaler, body.documentId);
    if (!document) return invalid('documentId', 'Bank xati topilmadi — qayta yuklang');
    if (wholesaler.bankChangeRequest) return fail(409, 'CHANGE_REQUEST_PENDING', 'Oldingi bank so‘rovi hali tekshiruvda');
    // BE-140: SMS kod o'chiq — kod kutilmaydi, bank hisobini admin optovik kartasida o'zgartiradi.
    const smsOff = smsClosed('SMS kod vaqtincha o‘chiq — bank hisobini administrator o‘zgartiradi, unga murojaat qiling');
    if (smsOff) return smsOff;
    // Kod kutayotgan eski so'rov (va uning kodi) almashtiriladi — «Qayta yuborish» shu yo'lni qayta chaqiradi.
    for (const [id, item] of profileStore.challenges) if (item.kind === 'bank' && item.wholesalerId === wholesaler.id) profileStore.challenges.delete(id);
    const challenge: MockCodeChallenge = {
      kind: 'bank', requestId: nextProfileId('BC'), wholesalerId: wholesaler.id, sentTo: wholesaler.cabinet?.phone ?? user.phone,
      expiresAt: new Date(Date.now() + PROFILE_CODE_TTL_MS).toISOString(), bankName, bankMfo, bankAccount, documentId: document.id, fileName: document.fileName,
    };
    profileStore.challenges.set(challenge.requestId, challenge);
    return ok(challengeView(challenge), 201);
  }),

  // 2-qadam: SMS kod → so'rov adminga (admin-optovik-karta «Bank so‘rovi»); tasdiqlanguncha o'tkazma eski hisobga.
  http.post(`${API}/wholesaler/profile/bank-change/:id/confirm`, async ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies, { active: true });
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
    return ok(mockBankChangeView(change), 201);
  }),

  http.delete(`${API}/wholesaler/profile/bank-change/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const id = String(params.id);
    const rejected = profileStore.bankRejections.get(wholesaler);
    if (wholesaler.bankChangeRequest?.id === id) {
      wholesaler.bankChangeRequest = null;
      return ok({ id, status: 'CANCELLED' } satisfies Schemas['WholesalerChangeCancelResultDto']);
    }
    if (rejected?.change.id === id) {
      profileStore.bankRejections.delete(wholesaler);
      return ok({ id, status: 'REJECTED' } satisfies Schemas['WholesalerChangeCancelResultDto']);
    }
    // Kod kutayotgan (hali tasdiqlanmagan) so'rov ham bekor qilinadi.
    const challenge = profileStore.challenges.get(id);
    if (challenge?.kind === 'bank' && challenge.wholesalerId === wholesaler.id) {
      profileStore.challenges.delete(id);
      return ok({ id, status: 'CANCELLED' } satisfies Schemas['WholesalerChangeCancelResultDto']);
    }
    return fail(404, 'NOT_FOUND', 'So‘rov topilmadi');
  }),

  // Kirish raqami, 1-qadam: yangi raqamga SMS kod (5 daqiqa); optovikning har qanday holatida.
  http.post(`${API}/wholesaler/profile/phone-change`, async ({ request, cookies }) => {
    const { denied, user, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    // BE-140: SMS kod o'chiq — kirish raqami almashtirilmaydi (admin yo'li ham yo'q).
    const smsOff = smsClosed('SMS kod vaqtincha o‘chiq — kirish raqami hozircha almashtirilmaydi, administratorga murojaat qiling');
    if (smsOff) return smsOff;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const phone = text(body.phone);
    if (!/^\+998\d{9}$/.test(phone)) return invalid('phone', 'Raqam +998 va 9 raqam bo‘lishi kerak');
    if (phone === (wholesaler.cabinet?.phone ?? user.phone)) return invalid('phone', 'Bu hozirgi raqam — yangisini yozing');
    if (findMockUser(phone)) return fail(409, 'PHONE_ALREADY_REGISTERED', 'Bu raqam boshqa hisobga biriktirilgan');
    for (const [id, item] of profileStore.challenges) if (item.kind === 'phone' && item.userId === user.id) profileStore.challenges.delete(id);
    const challenge: MockCodeChallenge = {
      kind: 'phone', requestId: nextProfileId('PC'), wholesalerId: wholesaler.id, userId: user.id, sentTo: phone,
      expiresAt: new Date(Date.now() + PROFILE_CODE_TTL_MS).toISOString(),
    };
    profileStore.challenges.set(challenge.requestId, challenge);
    return ok(challengeView(challenge), 201);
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
    return ok({ phone: challenge.sentTo } satisfies Schemas['WholesalerPhoneChangeResultDto']);
  }),
];
