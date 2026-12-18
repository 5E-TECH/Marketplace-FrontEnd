import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import type { ShipmentAuthorRole, ShipmentPerson } from '../../inbound/model/inboundTypes';
import type { CabinetShipment } from '../model/cabinetTypes';
import { readCabinetShipment } from './cabinetApi';

/**
 * Postavka kartasi (optovik-postavka-karta): `GET /wholesaler/shipments/{id}` ning taklif maydonlari bilan ko'rinishi.
 * Backendda bu maydonlar hali yo'q — kelmasa karta ularsiz ishlaydi (bosqich vaqti «—», brak qaytarish ma'lumotsiz,
 * e'tiroz bo'limi yo'q).
 */
export type DefectReturnStatus = 'AWAITING_SIGNATURE' | 'SIGNED' | 'HANDED_OVER';

export interface ShipmentDefectReturn {
  /** Brakni optovikka topshirish akti (OT-0001) — qaytgan tovar braki bilan bitta akt. */
  actNumber: string;
  actAt: string | null;
  status: DefectReturnStatus;
  /** Aktdagi jami brak (shu postavka + qaytgan tovar braki). */
  totalQuantity: number;
  /** Shu aktdagi boshqa mahsulotlar braki: «yana 2 dona qaytgan tovar braki bor (tarozi, choynak)». */
  otherItems: { productName: string; quantity: number }[];
}

export interface ShipmentDisputeAnswer {
  text: string;
  author: ShipmentPerson | null;
  at: string;
  attachments: number;
  /** Javobdan keyin akt sonlari o'zgardimi — «Akt o'zgarmaydi: …». */
  actChanged: boolean;
}

export interface ShipmentDispute {
  id: string;
  text: string;
  createdAt: string;
  attachments: string[];
  answer: ShipmentDisputeAnswer | null;
}

export type ShipmentCardView = CabinetShipment & {
  /** «Jo'natdim» bosilgan vaqt va kim bosgan (taklif). */
  inTransitAt: string | null;
  inTransitBy: ShipmentPerson | null;
  /** Omborchi qabulni boshlagan (sanamoqda) — holat hali «E'lon qilindi» yoki «Yo'lda» (taklif). */
  receivingStartedAt: string | null;
  receivingBy: ShipmentPerson | null;
  /** Akt tuzilgan vaqt; kelmasa — `receivedAt`. */
  actAt: string | null;
  defectReturn: ShipmentDefectReturn | null;
  dispute: ShipmentDispute | null;
};

const AUTHOR_ROLES: readonly ShipmentAuthorRole[] = ['WHOLESALER', 'ADMIN', 'SUPERADMIN', 'WAREHOUSE'];
const RETURN_STATUSES: readonly DefectReturnStatus[] = ['AWAITING_SIGNATURE', 'SIGNED', 'HANDED_OVER'];

const textOrNull = (record: UnknownRecord, key: string) => readText(record, key) || null;

/** `{ id, name, role }` obyekti yoki tekis `…By`, `…ByName`, `…ByRole` maydonlari. */
function readPerson(record: UnknownRecord, key: string): ShipmentPerson | null {
  const nested = asRecord(record[key]);
  const id = readText(nested, 'id') || readText(record, key);
  const name = textOrNull(nested, 'name') ?? textOrNull(record, `${key}Name`);
  if (!id && !name) return null;
  const rawRole = nested.role ?? record[`${key}Role`];
  return { id, name, role: AUTHOR_ROLES.find((role) => role === rawRole) ?? null };
}

function readDefectReturn(value: unknown): ShipmentDefectReturn | null {
  const record = asRecord(value);
  const actNumber = readText(record, 'actNumber');
  if (!actNumber) return null;
  return {
    actNumber,
    actAt: textOrNull(record, 'actAt'),
    status: RETURN_STATUSES.find((status) => status === record.status) ?? 'AWAITING_SIGNATURE',
    totalQuantity: readNumber(record, ['totalQuantity'], 0),
    otherItems: (readItems(record.otherItems) ?? []).map((item) => {
      const row = asRecord(item);
      return { productName: readText(row, 'productName'), quantity: readNumber(row, ['quantity'], 0) };
    }).filter((row) => row.productName && row.quantity > 0),
  };
}

const fileNames = (value: unknown) => (readItems(value) ?? []).map((item) => (typeof item === 'string' ? item : readText(asRecord(item), 'name', 'fileName'))).filter(Boolean);

function readDispute(value: unknown): ShipmentDispute | null {
  const record = asRecord(value);
  const text = readText(record, 'text');
  const createdAt = readText(record, 'createdAt');
  if (!text || !createdAt) return null;
  const answer = asRecord(record.answer);
  const answerText = readText(answer, 'text');
  return {
    id: readText(record, 'id'),
    text,
    createdAt,
    attachments: fileNames(record.attachments),
    answer: answerText
      ? { text: answerText, author: readPerson(answer, 'author'), at: readText(answer, 'at', 'createdAt'), attachments: fileNames(answer.attachments).length, actChanged: answer.actChanged === true }
      : null,
  };
}

export function readShipmentCard(value: unknown): ShipmentCardView {
  const record = asRecord(unwrapApiData(value));
  return {
    ...readCabinetShipment(record),
    inTransitAt: textOrNull(record, 'inTransitAt'),
    inTransitBy: readPerson(record, 'inTransitBy'),
    receivingStartedAt: textOrNull(record, 'receivingStartedAt'),
    receivingBy: readPerson(record, 'receivingBy'),
    actAt: textOrNull(record, 'actAt'),
    defectReturn: readDefectReturn(record.defectReturn),
    dispute: readDispute(record.dispute),
  };
}

export async function getShipmentCard(id: string, signal?: AbortSignal): Promise<ShipmentCardView> {
  const { data } = await httpClient.get<unknown>(`/wholesaler/shipments/${encodeURIComponent(id)}`, { signal });
  return readShipmentCard(data);
}

export interface ShipmentDisputeRequest {
  id: string;
  text: string;
  files: File[];
}

/**
 * Qabul aktiga e'tiroz (BE-25, FE-23 §6.5) — matn (1…1000) va 0…5 ta rasm yoki PDF (har biri 10 MB gacha),
 * `multipart/form-data`. Javob — `ShipmentDisputeDto` (ilovalar nomi `name` dan o'qiladi).
 */
export async function sendShipmentDispute({ id, text, files }: ShipmentDisputeRequest): Promise<ShipmentDispute> {
  const form = new FormData();
  form.append('text', text);
  files.forEach((file) => form.append('files', file));
  const { data } = await httpClient.post<unknown>(`/wholesaler/shipments/${encodeURIComponent(id)}/disputes`, form, { timeout: REQUEST_TIMEOUT.file });
  const dispute = readDispute(unwrapApiData(data));
  if (!dispute) throw new Error('E’tiroz javobi noto‘g‘ri formatda');
  return dispute;
}
