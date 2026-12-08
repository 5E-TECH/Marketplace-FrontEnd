import { describe, expect, it } from 'vitest';
import type { OrderDetail, OrderHistoryEntry, OrderListItem } from '../model/orderTypes';
import { shortOrderDetailNames, shortOrderListNames } from './orderPeople';

const history = (actorName: string, actorType: string, actorId: string | null): OrderHistoryEntry => ({
  fromStatus: null, toStatus: 'CONFIRMED', accepted: true, actorType, actorId, actorRole: null, reason: null, createdAt: '2026-12-07T10:00:00Z', actorName,
});

describe('buyurtma: xodim va sotuvchi ismi qisqa (dizayn «Dilnoza R.»)', () => {
  it('ro‘yxat qatori: sotuvchi va tasdiqlagan operator; mijoz ismi o‘zgarmaydi', () => {
    const item = { id: '1', buyerName: 'Rustam Karimov', affiliateName: 'Jasur Toshmatov', confirmedBy: { name: 'Dilnoza Rahimova', at: 't' } } as OrderListItem;
    expect(shortOrderListNames(item)).toMatchObject({ buyerName: 'Rustam Karimov', affiliateName: 'Jasur T.', confirmedBy: { name: 'Dilnoza R.', at: 't' } });
    expect(shortOrderListNames({ ...item, affiliateName: null, confirmedBy: null })).toMatchObject({ affiliateName: null, confirmedBy: null });
  });

  it('karta: manzil tuzatgan, tasdiqlagan, bekor qilgan, tarix — odam qisqa; Elchi webhooki va «Tizim» o‘zgarmaydi', () => {
    const order = {
      id: '47', status: 'CANCELLED', buyerName: 'Rustam Karimov',
      lead: { statusHistory: [history('Dilnoza Rahimova', 'USER', null), history('Elchi webhook', 'WEBHOOK', null), history('Shohruh Mirzayev', 'OPERATOR', 'U-9'), history('Tizim', 'SYSTEM', null)] },
      customer: { regionName: 'Toshkent', districtName: 'Chilonzor', addressLine: '-', addressEditedBy: { name: 'Dilnoza Rahimova', at: 't' }, addressConfirmedBy: { name: '+998901234567', at: 't' } },
      stream: { code: 'k7m2qa', affiliateName: null, affiliateId: null, sub1: null, leadCreatedAt: null },
      confirmedByActor: { name: 'Dilnoza Rahimova', at: 't' },
      parcel: { track: null, createdAt: null, act: null, label: { printedAt: 't', by: 'Otabek Nurmatov', count: 1 } },
      cancel: { by: 'Admin', at: 't', reason: 'r', byRole: 'ADMIN' },
      returnRequest: { at: 't', by: 'Nodira Karimova', reason: 'r' },
    } as unknown as OrderDetail;
    const short = shortOrderDetailNames(order);
    expect(short.buyerName).toBe('Rustam Karimov');
    expect(short.lead?.statusHistory.map((entry) => entry.actorName)).toEqual(['Dilnoza R.', 'Elchi webhook', 'Shohruh M.', 'Tizim']);
    expect(short.customer?.addressEditedBy?.name).toBe('Dilnoza R.');
    expect(short.customer?.addressConfirmedBy?.name).toBe('+998901234567');
    expect(short.stream?.affiliateName).toBeNull();
    expect(short.confirmedByActor?.name).toBe('Dilnoza R.');
    expect(short.parcel?.label?.by).toBe('Otabek N.');
    expect(short.cancel?.by).toBe('Admin');
    expect(short.returnRequest?.by).toBe('Nodira K.');
  });
});
