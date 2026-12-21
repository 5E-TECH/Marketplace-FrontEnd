import type { MockShipment } from './inbound';

/**
 * Postavka kartasining taklif maydonlari (optovik-postavka-karta, FE-23): «Jo'natdim» vaqti, akt vaqti va brakni
 * qaytarish akti — `mockInbound()` postavkalari bilan bir xil raqamlar (P-0098: 63 / 61 / 2, OT-000001).
 */
export interface MockCardPerson {
  id: string;
  name: string;
  role: 'WHOLESALER' | 'ADMIN' | 'WAREHOUSE';
}

export interface MockCardExtras {
  inTransitAt: string | null;
  inTransitBy: MockCardPerson | null;
  receivingStartedAt: string | null;
  receivingBy: MockCardPerson | null;
  actAt: string | null;
  defectReturn: {
    actNumber: string;
    actAt: string;
    status: 'AWAITING_SIGNATURE' | 'SIGNED' | 'HANDED_OVER';
    totalQuantity: number;
    otherItems: { productName: string; quantity: number }[];
  } | null;
}

export const MOCK_CARD_OWNER: MockCardPerson = { id: 'U-0002', name: 'Namuna Savdo MChJ', role: 'WHOLESALER' };
const ADMIN: MockCardPerson = { id: 'U-0007', name: 'Nodira Karimova', role: 'ADMIN' };

const minutesBefore = (iso: string | null, minutes: number) => (iso ? new Date(Date.parse(iso) - minutes * 60_000).toISOString() : null);

/** Fixtura postavkalari uchun: P-0113 (yo'lda), P-0110 (yo'lda → qabul), P-0098 (admin jo'natgan, farq akti, brak qaytarish). */
export function mockCardExtras(shipment: MockShipment): MockCardExtras {
  const base: MockCardExtras = { inTransitAt: null, inTransitBy: null, receivingStartedAt: null, receivingBy: null, actAt: shipment.receivedAt, defectReturn: null };
  switch (shipment.id) {
    case '113':
      return { ...base, inTransitAt: new Date(Date.now() - 3 * 60 * 60_000).toISOString(), inTransitBy: MOCK_CARD_OWNER };
    case '112':
      // optovik-postavkalar: P-0112 «keldi, hozir sanalmoqda» — omborchi 25 daqiqa oldin sanashni boshlagan.
      return shipment.receivedAt ? base : { ...base, receivingStartedAt: new Date(Date.now() - 25 * 60_000).toISOString(), receivingBy: { id: 'U-0005', name: 'Otabek Nurmatov', role: 'WAREHOUSE' } };
    case '110':
      return { ...base, inTransitAt: minutesBefore(shipment.receivedAt, 70), inTransitBy: MOCK_CARD_OWNER };
    case '98':
      return {
        ...base,
        inTransitAt: minutesBefore(shipment.receivedAt, 7 * 60 + 15),
        inTransitBy: ADMIN,
        defectReturn: {
          actNumber: 'OT-000001',
          actAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
          status: 'AWAITING_SIGNATURE',
          totalQuantity: 4,
          otherItems: [{ productName: 'Oshxona tarozisi', quantity: 1 }, { productName: 'Elektr choynak', quantity: 1 }],
        },
      };
    default:
      return base;
  }
}
