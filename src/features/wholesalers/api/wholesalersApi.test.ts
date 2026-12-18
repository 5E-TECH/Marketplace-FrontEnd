import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { getApiErrorFields } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import { cabinetState, hasContract, productBlock, suspendBody, validateWholesaler, wholesalerBody, wholesalerChanges, wholesalerInput } from '../lib/wholesalerRules';
import type { WholesalerInput } from '../model/wholesalerTypes';
import { createWholesaler, getAllWholesalers, getWholesaler, getWholesalerAttention, updateWholesaler, uploadWholesalerContract } from './wholesalersApi';

/** FE-25: optovik (BE-07, OPT-1) — mock orqali TC3, TC4 va forma qoidalari. */
const as = (role: string) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role as never))}`;
};

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

const input = (overrides: Partial<WholesalerInput> = {}): WholesalerInput => ({
  ...wholesalerInput(),
  name: 'Gadget Trade MChJ',
  tin: '305 123 456',
  phone: '+998 90 123 45 67',
  bankName: 'Kapitalbank',
  bankMfo: '01158',
  bankAccount: '2020 8000 9001 2345 6001',
  ...overrides,
});

/** Namuna Savdo MChJ (mock). */
const NAMUNA = '7';

describe('FE-25 optoviklar + MSW', () => {
  beforeEach(() => resetMockDb());
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('TC4: optovik saqlangach karta qayta ochilsa STIR va bank rekvizitlari saqlangan', async () => {
    as('ADMIN');
    const created = await createWholesaler(input({ contractNumber: 'K-2027/030', contractDate: '2027-01-12' }));
    expect(created.status).toBe('ACTIVE');
    const reopened = await getWholesaler(created.id);
    expect(reopened).toMatchObject({ tin: '305123456', bankName: 'Kapitalbank', bankMfo: '01158', bankAccount: '20208000900123456001', phone: '+998901234567' });
    expect(hasContract(reopened)).toBe(true);
  });

  it('BE-07: shartnoma raqami va sanasisiz optovik yaratilmaydi — 400, xato shartnoma maydonlarida', async () => {
    as('ADMIN');
    const missing = await rejected(createWholesaler(input()));
    expect((missing as { response?: { status?: number } }).response?.status).toBe(400);
    expect(getApiErrorFields(missing)).toEqual(expect.arrayContaining(['contractNumber', 'contractDate']));
  });

  it('TC3: shartnomasiz (eski) optovik — mahsulot qo‘shish yopiq; raqam/sana PATCH bilan ochiladi; skan alohida', async () => {
    as('ADMIN');
    const legacy = await getWholesaler('9');
    expect(productBlock(legacy)).toBe('CONTRACT');
    const patched = await updateWholesaler({ id: '9', changes: { contractNumber: 'K-2027/031', contractDate: '2027-01-12' } });
    expect(productBlock(patched)).toBeNull();
    const signed = await uploadWholesalerContract({ id: '9', file: new File(['%PDF'], 'shartnoma.pdf', { type: 'application/pdf' }), contractNumber: 'K-2027/031', contractDate: '2027-01-12' });
    expect(productBlock(signed)).toBeNull();
    // Fayl nomi jsdom → node yo'lida «blob» bo'ladi; brauzerdagi nomni e2e tekshiradi.
    expect(signed.contractFile).toMatchObject({ uploadedBy: expect.any(String) as string });
  });

  it('STIR takror — 409; noto‘g‘ri format — maydon ostida', async () => {
    as('ADMIN');
    const duplicate = await rejected(createWholesaler(input({ tin: '307418562', contractNumber: 'K-2027/033', contractDate: '2027-01-12' })));
    expect((duplicate as { response?: { status?: number } }).response?.status).toBe(409);
    const invalid = await rejected(createWholesaler(input({ bankAccount: '123', contractNumber: 'K-2027/034', contractDate: '2027-01-12' })));
    expect(getApiErrorFields(invalid)).toContain('bankAccount');
  });

  it('ro‘yxat: yig‘ma raqamlar ombor bilan bir xil; to‘xtatilgan optovikka mahsulot yopiq', async () => {
    as('ADMIN');
    const list = await getAllWholesalers();
    const namuna = list.find((item) => item.id === '7');
    expect(namuna?.stats?.stock).toEqual({ onHand: 206, available: 191, reserved: 15 });
    expect(namuna && cabinetState(namuna)).toBe('ACTIVE');
    const suspended = await updateWholesaler({ id: '7', changes: { status: 'SUSPENDED', reason: 'Sertifikat muddati o‘tgan' } });
    expect(productBlock(suspended)).toBe('SUSPENDED');
    expect((await getWholesalerAttention()).map((item) => item.kind)).toEqual(expect.arrayContaining(['SHIPMENT_DEFECT', 'OUT_OF_STOCK', 'DEFECT_NOT_RETURNED', 'SETTLEMENT_READY']));
  });

  it('QA 12-16: «Rahbar (F.I.Sh.)» yaratishda va tahrirda saqlanadi, bo‘sh — o‘chiradi', async () => {
    as('ADMIN');
    const body = wholesalerBody(input({ directorName: '  Karimov Akmal Botirovich ' }));
    expect(body.directorName).toBe('Karimov Akmal Botirovich');
    expect(wholesalerBody(input()).directorName).toBeUndefined();
    const created = await createWholesaler(input({ directorName: 'Karimov Akmal Botirovich', contractNumber: 'K-2027/035', contractDate: '2027-01-12' }));
    expect((await getWholesaler(created.id)).directorName).toBe('Karimov Akmal Botirovich');
    const initial = wholesalerInput(await getWholesaler(created.id));
    expect(initial.directorName).toBe('Karimov Akmal Botirovich');
    const renamed = wholesalerChanges({ ...initial, directorName: 'Yusupov Anvar Karimovich' }, initial);
    expect(renamed).toEqual({ directorName: 'Yusupov Anvar Karimovich' });
    expect((await updateWholesaler({ id: created.id, changes: renamed })).directorName).toBe('Yusupov Anvar Karimovich');
    const cleared = wholesalerChanges({ ...initial, directorName: '' }, initial);
    expect(cleared).toEqual({ directorName: '' });
    expect((await updateWholesaler({ id: created.id, changes: cleared })).directorName).toBeNull();
  });

  it('QA 12-16: to‘xtatish — sabab doim yuboriladi; sababsiz so‘rov ketmaydi, mock backenddagidek 400', async () => {
    as('ADMIN');
    expect(suspendBody('  ')).toBeNull();
    expect(suspendBody('x'.repeat(501))).toBeNull();
    expect(suspendBody('  Sertifikat muddati o‘tgan ')).toEqual({ status: 'SUSPENDED', reason: 'Sertifikat muddati o‘tgan' });
    // API qatlami ham sababsiz to'xtatishni yubormaydi (so'rovsiz xato).
    const local = await rejected(updateWholesaler({ id: '7', changes: { status: 'SUSPENDED', reason: ' ' } }));
    expect((local as { response?: unknown }).response).toBeUndefined();
    // Mock — backend `wholesaler.service` `apply` kabi: sababsiz — 400 `details[reason]`, bo'sh satr ham 400.
    const bare = await rejected(httpClient.patch(`/admin/wholesalers/${NAMUNA}`, { status: 'SUSPENDED' }));
    expect((bare as { response?: { status?: number } }).response?.status).toBe(400);
    expect(getApiErrorFields(bare)).toEqual(['reason']);
    expect(getApiErrorFields(await rejected(httpClient.patch(`/admin/wholesalers/${NAMUNA}`, { status: 'SUSPENDED', reason: '' })))).toEqual(['reason']);
    expect((await getWholesaler('7')).status).toBe('ACTIVE');
    const suspended = await updateWholesaler({ id: '7', changes: { status: 'SUSPENDED', reason: 'Sertifikat muddati o‘tgan' } });
    expect(suspended).toMatchObject({ status: 'SUSPENDED', suspendReason: 'Sertifikat muddati o‘tgan' });
  });

  it('QA 12-16: mock DTO da yo‘q maydonni backenddagidek 400 bilan rad etadi', async () => {
    as('ADMIN');
    const extra = await rejected(httpClient.post('/admin/wholesalers', { ...wholesalerBody(input({ contractNumber: 'K-2027/036', contractDate: '2027-01-12' })), slug: 'gadget' }));
    expect(getApiErrorFields(extra)).toEqual(['slug']);
    expect(getApiErrorFields(await rejected(httpClient.patch(`/admin/wholesalers/${NAMUNA}`, { createdBy: 'x' })))).toEqual(['createdBy']);
  });

  it('forma: majburiy maydonlar, formatlar va shartnoma raqami bilan sanasi birga', () => {
    expect(validateWholesaler(wholesalerInput())).toMatchObject({ name: 'required', tin: 'required', phone: 'required', bankAccount: 'required' });
    expect(validateWholesaler(input({ tin: '12345' }))).toEqual({ tin: 'format' });
    expect(validateWholesaler(input({ contractNumber: 'K-1' }))).toEqual({ contractDate: 'required' });
    expect(validateWholesaler(input())).toEqual({});
  });
});
