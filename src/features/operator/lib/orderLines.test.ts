import { describe, expect, it } from 'vitest';
import type { LeadCard, LeadItem, LeadProductInfo, LeadUpsell, LeadUpsellOffer } from '../model/operatorTypes';
import { isMultiItem, linesKey, orderLines, overStock, parcelKg, upsellView, weightParts } from './orderLines';

const item = (patch: Partial<LeadItem>): LeadItem => ({ itemId: '1', productId: '501', name: 'Simsiz quloqchinlar', quantity: 1, unitPrice: 262_000, lineTotal: 262_000, upsell: false, ...patch });

const card = (items: LeadItem[]): LeadCard => ({
  id: 'L-1292', status: 'BOOKED', source: 'SITE', customerName: 'Laylo', phoneMasked: '+998 ** *** 11 22', phone: null,
  product: { id: '501', name: 'Simsiz quloqchinlar', salePrice: 262_000 }, quantity: 1, items, confirmMode: 'CALL', address: null,
  price: { unitPrice: 262_000, quantity: 1, subtotal: 262_000, whereDeliver: 'CENTER', deliveryFee: 30_000, totalAmount: 292_000 },
  rejectReason: null, callScript: null, callScriptLanguage: null, operatorLanguage: 'uz', stockShortage: false, blacklistRejections: null, attemptsCount: 0, bookedUntil: null,
  nextAttemptAt: null, orderId: null, attempts: [], history: [], previousLeads: [], createdAt: '2027-01-14T09:45:00.000Z',
});

const product = { available: 120, weightKg: 0.3, salePrice: 262_000 } as LeadProductInfo;
const pair: LeadUpsellOffer = { productId: '502', name: 'Oshxona tarozisi', price: 189_000, stock: 45, weightGrams: 1_200, image: null, unavailableReason: null };
const upsell = (patch: Partial<LeadUpsell> = {}): LeadUpsell => ({ pair, window: null, lines: [], declinedAt: null, ...patch });

describe('FE-29 buyurtma qatorlari', () => {
  it('bitta tovarli lid — bitta qator: qoralama soni, «Mahsulot ma’lumoti» qoldig‘i va og‘irligi', () => {
    const single = card([]);
    expect(isMultiItem(single)).toBe(false);
    expect(linesKey(single)).toBe('');
    expect(orderLines(single, 3, product)).toEqual([
      { key: '501', itemId: null, productId: '501', name: 'Simsiz quloqchinlar', unitPrice: 262_000, quantity: 3, first: true, upsell: false, weightGrams: 300, available: 120 },
    ]);
  });

  it('ko‘p tovarli lid — birinchi qator qoralama soni bilan, qolganlari server soni; qo‘shimcha tovar og‘irligi juftlikdan', () => {
    const multi = card([item({ itemId: '9001' }), item({ itemId: '9002', productId: '502', name: 'Oshxona tarozisi', quantity: 2, unitPrice: 189_000, upsell: true })]);
    expect(isMultiItem(multi)).toBe(true);
    expect(linesKey(multi)).toBe('9002:2');
    const [first, second] = orderLines(multi, 7, product, pair);
    expect(first).toMatchObject({ itemId: '9001', quantity: 7, first: true, weightGrams: 300, available: 120 });
    expect(second).toMatchObject({ itemId: '9002', quantity: 2, first: false, upsell: true, weightGrams: 1_200, available: 45 });
  });

  it('taklif maydonlari (fe-29 §3) bo‘lsa — qatordagi og‘irlik va qoldiq ustun', () => {
    const multi = card([item({ itemId: '1' }), item({ itemId: '2', productId: '502', weightGrams: 1_250, available: 3 })]);
    expect(orderLines(multi, 1, product, pair)[1]).toMatchObject({ weightGrams: 1_250, available: 3 });
  });

  it('og‘irlik qismlari — hammasi ma’lum bo‘lsa; qoldiqdan oshgan qator (birinchisidan boshqa)', () => {
    const multi = card([item({ itemId: '1' }), item({ itemId: '2', productId: '503', name: 'Elektr choynak', quantity: 4 })]);
    const lines = orderLines(multi, 7, product, null);
    expect(weightParts(lines)).toBeNull();
    const known = orderLines(card([item({ itemId: '1' }), item({ itemId: '2', productId: '502', quantity: 4, weightGrams: 1_200, available: 3 })]), 7, product);
    expect(weightParts(known)).toEqual([2_100, 4_800]);
    expect(overStock(known)?.itemId).toBe('2');
    expect(overStock(orderLines(card([]), 500, product))).toBeNull();
  });
});

describe('FE-29 posilka og‘irligi', () => {
  const t = (_key: 'opm.weightParts', params: { parts: string; total: string }) => `${params.parts} = ${params.total}`;

  it('qismlar ma’lum — «0.3 kg + 1.2 kg = 1.5 kg»; bitta qator — faqat jami; noma’lum — server og‘irligi', () => {
    const multi = card([item({ itemId: '1' }), item({ itemId: '2', productId: '502', weightGrams: 1_200 })]);
    expect(parcelKg(orderLines(multi, 1, product), null, t)).toEqual({ text: '0.3 kg + 1.2 kg = 1.5 kg', grams: 1_500 });
    expect(parcelKg(orderLines(card([]), 2, product), 999, t)).toEqual({ text: '0.6 kg', grams: 600 });
    const unknown = card([item({ itemId: '1' }), item({ itemId: '2', productId: '503' })]);
    expect(parcelKg(orderLines(unknown, 1, product), 2_700, t)).toEqual({ text: '2.7 kg', grams: 2_700 });
    expect(parcelKg(orderLines(unknown, 1, product), null, t)).toBeNull();
  });
});

describe('FE-29 «Qo‘shimcha taklif» bloki', () => {
  it('juftlik yo‘q, taklif, mijoz olmadi', () => {
    expect(upsellView(upsell({ pair: null }), [])).toEqual({ kind: 'none' });
    expect(upsellView(upsell(), [])).toEqual({ kind: 'offer', pair });
    expect(upsellView(upsell({ declinedAt: '2027-01-14T09:40:00.000Z' }), []).kind).toBe('declined');
  });

  it('12-qoida oynasidan tashqari — yopiq; qo‘shilgan qator esa oyna yopilsa ham ko‘rinadi', () => {
    const closed = upsell({ window: { from: '09:00', to: '18:00', open: false } });
    expect(upsellView(closed, [])).toEqual({ kind: 'closed', from: '09:00', to: '18:00' });
    expect(upsellView(closed, [{ productId: '502', upsell: true }]).kind).toBe('added');
  });

  it('qoldiq tugagan yoki sotuvda emas — taklif qilinmaydi; savatda bor — qayta taklif qilinmaydi', () => {
    expect(upsellView(upsell({ pair: { ...pair, unavailableReason: 'OUT_OF_STOCK' } }), [])).toMatchObject({ kind: 'unavailable', reason: 'OUT_OF_STOCK' });
    expect(upsellView(upsell({ pair: { ...pair, unavailableReason: 'NO_PRICE' } }), [])).toMatchObject({ kind: 'unavailable', reason: 'NO_PRICE' });
    expect(upsellView(upsell({ pair: { ...pair, unavailableReason: 'IN_LEAD' } }), [{ productId: '502', upsell: false }]).kind).toBe('inLead');
  });
});
