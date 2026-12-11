import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetMockDb } from '../../../mocks/db';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { bookMockLead, MOCK_SITE_CART_LEAD, mockStock, seedMockSiteCartLead, setMockStock, setMockUpsellWindow } from '../../../mocks/handlers/operator';
import { orderStore } from '../../../mocks/orderStore';
import { getApiErrorCode, getApiErrorStatus } from '../../../shared/api/apiError';
import { httpClient } from '../../../shared/api/httpClient';
import {
  addLeadItem,
  confirmLeadAddress,
  declineLeadUpsell,
  getLeadCard,
  getLeadUpsell,
  quoteLeadItem,
  quoteLeadPrice,
  removeLeadItem,
  submitLeadResult,
  updateLeadItem,
} from './operatorApi';

/**
 * FE-29: ko'p tovarli lid (BE-34) va qo'shimcha taklif (BE-45) — mock backend formulasi bilan. Posilka yetkazishi
 * jami og'irlik bo'yicha: quloqchin 262 000 (0.3 kg) + oshxona tarozisi 189 000 (1.2 kg).
 */
const AZIZA = 'L-1284';
const LAYLO = MOCK_SITE_CART_LEAD;
const olmazor = { regionSoato: '1726', districtSoato: '1726280', addressLine: 'Qorasaroy ko‘chasi, 12-uy', whereDeliver: 'CENTER' as const };

async function rejected(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('So‘rov rad etilishi kerak edi');
}

describe('FE-29 ko‘p tovarli buyurtma + MSW', () => {
  beforeEach(() => {
    resetMockDb();
    httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole('OPERATOR_LEAD'))}`;
  });
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('TC1: saytdagi savat — 2 qator, bitta posilka: 451 000 + 30 000 = 481 000', async () => {
    seedMockSiteCartLead({ booked: true });
    const card = await getLeadCard(LAYLO);
    expect(card.source).toBe('SITE');
    expect(card.items.map(({ name, quantity, unitPrice, upsell }) => ({ name, quantity, unitPrice, upsell }))).toEqual([
      { name: 'Simsiz quloqchinlar', quantity: 1, unitPrice: 262_000, upsell: false },
      { name: 'Oshxona tarozisi', quantity: 1, unitPrice: 189_000, upsell: false },
    ]);
    expect(card.items[1]).toMatchObject({ weightGrams: 1_200, available: 45 });
    expect(card.price).toMatchObject({ subtotal: 451_000, deliveryFee: 30_000, totalAmount: 481_000, weightGrams: 1_500, deliveryFormula: null, deliveryOptions: null });
    expect(card.callScript).toContain('Tovarlar 451 000 so‘m');
  });

  it('TC2: birinchi tovar 7 dona — 3.3 kg, yetkazish 30 000 → 34 000 (faqat birinchi qator soni o‘zgaradi)', async () => {
    seedMockSiteCartLead({ booked: true });
    expect(await quoteLeadPrice(LAYLO, 7, 'CENTER')).toMatchObject({ weightGrams: 3_300, subtotal: 2_023_000, deliveryFee: 34_000, totalAmount: 2_057_000 });
    expect(await quoteLeadPrice(LAYLO, 1, 'ADDRESS')).toMatchObject({ deliveryFee: 50_000, totalAmount: 501_000 });
  });

  it('TC3: manzil tasdiqlandi → bitta buyurtma ikkala tovar bilan, ikkalasi omborda band', async () => {
    seedMockSiteCartLead({ booked: true });
    await confirmLeadAddress(LAYLO, olmazor);
    expect(await submitLeadResult(LAYLO, { outcome: 'CONFIRMED', quantity: 1 })).toMatchObject({ status: 'CONFIRMED', stockAvailable: 119 });
    const orders = [...orderStore().orders.values()].filter((order) => order.leadId === LAYLO);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ quantity: 1, unitPrice: 262_000, deliveryFee: 30_000, extraItems: [{ productId: '502', quantity: 1, unitPrice: 189_000, upsell: false }] });
    expect(mockStock('502')).toBe(44);
  });

  it('TC5: qo‘shimcha taklif — juftlik, qo‘shish, «lidda bor», olib tashlash', async () => {
    const upsell = await getLeadUpsell(AZIZA);
    expect(upsell).toMatchObject({ window: null, lines: [], declinedAt: null, pair: { productId: '502', price: 189_000, stock: 45, weightGrams: 1_200, unavailableReason: null } });

    const card = await addLeadItem(AZIZA, { productId: '502', quantity: 1 });
    expect(card.items.map((item) => [item.productId, item.quantity, item.upsell])).toEqual([['501', 1, false], ['502', 1, true]]);
    expect(card.price).toMatchObject({ subtotal: 451_000, deliveryFee: 30_000, totalAmount: 481_000 });
    expect(card.history.at(-1)?.note).toBe('Qo‘shimcha tovar qo‘shildi: Oshxona tarozisi × 1, 189 000 so‘m');
    expect((await getLeadUpsell(AZIZA)).pair?.unavailableReason).toBe('IN_LEAD');
    expect(getApiErrorStatus(await rejected(addLeadItem(AZIZA, { productId: '502', quantity: 1 })))).toBe(409);
    expect(getApiErrorStatus(await rejected(addLeadItem(AZIZA, { productId: '501', quantity: 1 })))).toBe(409);

    const back = await removeLeadItem(AZIZA, card.items[1].itemId);
    expect(back.items).toEqual([]);
    expect(back.price).toMatchObject({ subtotal: 262_000, totalAmount: 292_000 });
  });

  it('TC5: 12-qoida oynasidan tashqari — qo‘shish 400, blokda oyna', async () => {
    setMockUpsellWindow({ from: '09:00', to: '18:00', open: false });
    expect((await getLeadUpsell(AZIZA)).window).toEqual({ from: '09:00', to: '18:00', open: false });
    const error = await rejected(addLeadItem(AZIZA, { productId: '502', quantity: 1 }));
    expect(getApiErrorCode(error)).toBe('VALIDATION_ERROR');
  });

  it('qoldiq tugagan juftlik — OUT_OF_STOCK, qo‘shish 400; «Mijoz olmadi» — declinedAt', async () => {
    setMockStock('502', 0);
    expect((await getLeadUpsell(AZIZA)).pair?.unavailableReason).toBe('OUT_OF_STOCK');
    expect(getApiErrorStatus(await rejected(addLeadItem(AZIZA, { productId: '502', quantity: 1 })))).toBe(400);
    setMockStock('502', 45);
    expect((await declineLeadUpsell(AZIZA)).declinedAt).toBeTruthy();
  });

  it('taklif §1: qo‘shimcha tovar bilan posilka summasi — lid o‘zgarmaydi', async () => {
    expect(await quoteLeadItem(AZIZA, { productId: '502', quantity: 1, leadQuantity: 7, whereDeliver: 'CENTER' })).toMatchObject({ subtotal: 2_023_000, deliveryFee: 34_000, totalAmount: 2_057_000 });
    expect((await getLeadCard(AZIZA)).items).toEqual([]);
  });

  it('taklif §2: savatdagi ikkinchi qator soni — posilka qayta hisoblanadi; birinchi qator — 400', async () => {
    seedMockSiteCartLead({ booked: true });
    const card = await getLeadCard(LAYLO);
    const updated = await updateLeadItem(LAYLO, card.items[1].itemId, 2);
    expect(updated.items[1]).toMatchObject({ quantity: 2, lineTotal: 378_000 });
    expect(updated.price).toMatchObject({ subtotal: 640_000, weightGrams: 2_700, deliveryFee: 30_000 });
    expect(getApiErrorStatus(await rejected(updateLeadItem(LAYLO, card.items[0].itemId, 2)))).toBe(400);
  });

  it('tasdiqlanmagan natija — qo‘shimcha qator o‘chadi; tasdiqda qoldig‘i yetmasa — 409 CONFLICT', async () => {
    await addLeadItem(AZIZA, { productId: '502', quantity: 1 });
    await submitLeadResult(AZIZA, { outcome: 'THINKING' });
    bookMockLead(AZIZA);
    expect((await getLeadCard(AZIZA)).items).toEqual([]);

    const card = await addLeadItem(AZIZA, { productId: '502', quantity: 2 });
    expect(card.items).toHaveLength(2);
    setMockStock('502', 1);
    await confirmLeadAddress(AZIZA, { regionSoato: '1730', districtSoato: '1730412', addressLine: 'Turkiston ko‘chasi, 27-uy', whereDeliver: 'CENTER' });
    const error = await rejected(submitLeadResult(AZIZA, { outcome: 'CONFIRMED', quantity: 1 }));
    expect(getApiErrorCode(error)).toBe('CONFLICT');
    expect((await getLeadCard(AZIZA)).status).toBe('BOOKED');
  });
});
