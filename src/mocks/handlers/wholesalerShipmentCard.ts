import { http, type HttpHandler } from 'msw';
import { db } from '../db';
import type { MockInboundWholesaler, MockShipment } from '../fixtures/inbound';
import { mockCardExtras, type MockCardExtras, type MockCardPerson } from '../fixtures/wholesalerShipmentCard';
import { API, fail, ok } from '../utils';
import { guard } from './wholesalerCabinet';

/**
 * Optovik kabineti (FE-23) — postavka kartasining taklif endpointlari va maydonlari (docs/api-taklif/fe-23-optovik-kabineti.md).
 * `wholesalerCabinetHandlers` dan oldin ro'yxatga olingan: `GET /wholesaler/shipments/:id` ga «Jo'natdim» vaqti, akt
 * vaqti, brak qaytarish va e'tiroz qo'shiladi; «Jo'natdim» vaqti yozib olinadi va so'rov asosiy handlerga o'tadi.
 */
interface MockDispute {
  id: string;
  text: string;
  createdAt: string;
  attachments: { name: string }[];
  answer: { text: string; author: MockCardPerson; at: string; attachments: { name: string }[]; actChanged: boolean } | null;
}

interface CardState {
  inTransitAt?: string;
  inTransitBy?: MockCardPerson;
  receivingStartedAt?: string;
  receivingBy?: MockCardPerson;
  dispute?: MockDispute;
}

/** Postavka obyektiga bog'langan holat — `resetMockDb()` dan keyin yangi postavkalar bilan o'z-o'zidan tozalanadi. */
const states = new WeakMap<MockShipment, CardState>();
const stateOf = (shipment: MockShipment) => {
  const current = states.get(shipment) ?? {};
  states.set(shipment, current);
  return current;
};

function ownShipment(wholesaler: MockInboundWholesaler, id: unknown) {
  const shipment = db.inbound.shipments.find((item) => item.id === String(id));
  return shipment && shipment.wholesalerId === wholesaler.id ? shipment : null;
}

function cardView(shipment: MockShipment) {
  const extras: MockCardExtras = mockCardExtras(shipment);
  const state = states.get(shipment) ?? {};
  return {
    ...shipment,
    ...extras,
    inTransitAt: state.inTransitAt ?? extras.inTransitAt,
    inTransitBy: state.inTransitBy ?? extras.inTransitBy,
    // Qabul boshlangan — faqat hali qabul qilinmagan arizada.
    receivingStartedAt: shipment.receivedAt ? null : state.receivingStartedAt ?? extras.receivingStartedAt,
    receivingBy: shipment.receivedAt ? null : state.receivingBy ?? extras.receivingBy,
    // Brak qaytarish — faqat brak bo'lsa.
    defectReturn: shipment.items.some((item) => (item.defectiveQty ?? 0) > 0) ? extras.defectReturn : null,
    dispute: state.dispute ?? null,
  };
}

/** Ro'yxat (`GET /wholesaler/shipments`) uchun ham: «Jo'natdim» va qabul boshlangan vaqt (taklif §6). */
export function mockShipmentTimes(shipment: MockShipment): { inTransitAt: string | null; receivingStartedAt: string | null } {
  const view = cardView(shipment);
  return { inTransitAt: view.inTransitAt, receivingStartedAt: view.receivingStartedAt };
}

const MAX_TEXT = 1000;
const MAX_FILES = 5;
const FILE_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

async function readDisputeBody(request: Request): Promise<{ text: string; files: { name: string; type: string; size: number }[] }> {
  if ((request.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    const form = await request.formData();
    const files = form.getAll('files').filter((item): item is File => typeof item !== 'string');
    const text = form.get('text');
    return { text: typeof text === 'string' ? text.trim() : '', files: files.map((file) => ({ name: file.name, type: file.type, size: file.size })) };
  }
  const body = (await request.json().catch(() => ({}))) as { text?: unknown };
  return { text: typeof body.text === 'string' ? body.text.trim() : '', files: [] };
}

export const wholesalerShipmentCardHandlers: HttpHandler[] = [
  // Taklif: «Jo'natdim» vaqti va kim bosgani — yozib olinadi, holatni asosiy handler o'zgartiradi (javob qaytarilmaydi).
  http.post(`${API}/wholesaler/shipments/:id/in-transit`, ({ request, cookies, params }) => {
    const { denied, wholesaler, user } = guard(request, cookies, { active: true });
    if (denied) return undefined;
    const shipment = ownShipment(wholesaler, params.id);
    if (shipment?.status === 'DECLARED') {
      Object.assign(stateOf(shipment), { inTransitAt: new Date().toISOString(), inTransitBy: { id: user.id, name: wholesaler.name, role: 'WHOLESALER' } });
    }
    return undefined;
  }),

  http.get(`${API}/wholesaler/shipments/:id`, ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const shipment = ownShipment(wholesaler, params.id);
    return shipment ? ok(cardView(shipment)) : fail(404, 'NOT_FOUND', 'Postavka topilmadi');
  }),

  // Taklif: qabul aktiga e'tiroz — bitta akt, bitta e'tiroz; javobni admin beradi (shu kartada ko'rinadi).
  http.post(`${API}/wholesaler/shipments/:id/disputes`, async ({ request, cookies, params }) => {
    const { denied, wholesaler } = guard(request, cookies);
    if (denied) return denied;
    const shipment = ownShipment(wholesaler, params.id);
    if (!shipment) return fail(404, 'NOT_FOUND', 'Postavka topilmadi');
    if (shipment.status !== 'RECEIVED' && shipment.status !== 'DISCREPANCY') return fail(409, 'CONFLICT', 'E’tiroz faqat qabul aktiga bildiriladi');
    const state = stateOf(shipment);
    if (state.dispute) return fail(409, 'CONFLICT', 'Bu aktga e’tiroz allaqachon yuborilgan');
    const { text, files } = await readDisputeBody(request);
    if (!text || text.length > MAX_TEXT) {
      return fail(400, 'VALIDATION_ERROR', `E’tiroz matni 1…${MAX_TEXT} belgi`, undefined, { details: [{ field: 'text', message: 'E’tiroz matnini yozing' }] });
    }
    if (files.length > MAX_FILES || files.some((file) => !FILE_TYPES.includes(file.type) || file.size > 10 * 1024 * 1024)) {
      return fail(400, 'VALIDATION_ERROR', 'Ko‘pi bilan 5 ta JPG, PNG yoki PDF, har biri 10 MB gacha');
    }
    state.dispute = { id: `E-${shipment.id}`, text, createdAt: new Date().toISOString(), attachments: files.map((file) => ({ name: file.name })), answer: null };
    return ok(state.dispute, 201);
  }),
];

/** Dev/e2e: omborchi qabulni boshladi (ombor «qabul boshlandi» taklifi hali yo'q — FE-16 dan keyin). */
export function startMockReceiving(shipmentId: string, minutesAgo = 25): boolean {
  const shipment = db.inbound.shipments.find((item) => item.id === shipmentId);
  if (!shipment || shipment.receivedAt) return false;
  Object.assign(stateOf(shipment), {
    receivingStartedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    receivingBy: { id: 'U-0005', name: 'Otabek Nurmatov', role: 'WAREHOUSE' },
  });
  return true;
}

/** Dev/e2e: admin javobini qo'yish (admin e'tirozlar oynasi hali yo'q — FE-26 dan keyin). */
export function answerMockDispute(shipmentId: string, text: string, attachments = 2): boolean {
  const shipment = db.inbound.shipments.find((item) => item.id === shipmentId);
  const dispute = shipment ? states.get(shipment)?.dispute : undefined;
  if (!dispute) return false;
  dispute.answer = {
    text,
    author: { id: 'U-0007', name: 'Nodira Karimova', role: 'ADMIN' },
    at: new Date().toISOString(),
    attachments: Array.from({ length: attachments }, (_, index) => ({ name: `rasm-${index + 1}.jpg` })),
    actChanged: false,
  };
  return true;
}
