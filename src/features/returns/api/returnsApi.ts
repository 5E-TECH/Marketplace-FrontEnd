import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { fetchFile, type FetchedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord, readItems, readNumber, readText, type UnknownRecord } from '../../../shared/api/responseFields';
import type {
  DefectAct, GradedReturn, GradeInput, HandoverInput, HandoverState, ReceiptLine, ReceiptScan, ReceiptScanResult, ReceiptsDay, ReceiptStatus,
  ReturnInspection, ReturnLine, ReturnParcel, ReturnReason, ReturnReceipt, WholesalerAct, WholesalerBoard, WholesalerLine, WholesalerLineSource,
} from '../model/returnTypes';

/**
 * Qaytganlarni saralash (FE-18). Real BE-17: `GET /warehouse/returns`, `POST /warehouse/returns/{orderId}/grade`,
 * `GET /warehouse/returns/{orderId}/defect-act.pdf` (ADMIN, WAREHOUSE, SUPERADMIN; saralash — WAREHOUSE, SUPERADMIN).
 * Taklif — docs/api-taklif/fe-18-ombor-qaytganlar.md: backendda yo'q (404) bo'lsa `null` — sahifa blokni yashiradi.
 */
const REASONS: readonly ReturnReason[] = ['REFUSED', 'CUSTOMER_RETURN'];
const RECEIPT_STATUSES: readonly ReceiptStatus[] = ['OPEN', 'DONE', 'SHORT', 'CANCELLED'];
const SCAN_RESULTS: readonly ReceiptScanResult[] = ['ACCEPTED', 'DUPLICATE', 'NOT_LISTED'];
const HANDOVER_STATES: readonly HandoverState[] = ['AWAITING_SIGNATURE', 'HANDED', 'NEXT'];

const text = (record: UnknownRecord, key: string): string | null => {
  const value = record[key];
  return typeof value === 'string' && value ? value : typeof value === 'number' ? String(value) : null;
};
const date = (record: UnknownRecord, key: string): string | null => {
  const value = text(record, key);
  return value && !Number.isNaN(Date.parse(value)) ? value : null;
};
const count = (record: UnknownRecord, key: string): number | null => {
  const value = record[key];
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
};
const reasonOf = (value: unknown): ReturnReason | null => REASONS.find((item) => item === value) ?? null;

/** Taklif endpointi backendda hali yo'q — xato emas, `null` (blok yashiriladi). */
export async function unlessMissing<T>(request: () => Promise<T>): Promise<T | null> {
  try {
    return await request();
  } catch (error) {
    if (axios.isAxiosError(error) && [404, 405, 501].includes(error.response?.status ?? 0)) return null;
    throw error;
  }
}

function readLine(value: unknown): ReturnLine {
  const line = asRecord(value);
  return {
    variantId: readText(line, 'variantId'),
    productName: readText(line, 'productName'),
    sku: text(line, 'sku'),
    barcode: text(line, 'barcode'),
    quantity: readNumber(line, ['quantity']),
    wholesalerName: text(line, 'wholesalerName'),
    lot: text(line, 'lot'),
    lotNote: text(line, 'lotNote'),
    cell: text(line, 'cell'),
    onHand: count(line, 'onHand'),
  };
}

export function parseReturnParcel(value: unknown): ReturnParcel {
  const record = asRecord(value);
  const orderId = readText(record, 'orderId');
  const items = readItems(record, 'items');
  if (!orderId || !items) throw new Error('Qaytgan posilka noto‘g‘ri formatda');
  return {
    orderId,
    status: readText(record, 'status'),
    parcelId: text(record, 'parcelId'),
    shipmentId: text(record, 'shipmentId'),
    trackingUrl: text(record, 'trackingUrl'),
    updatedAt: readText(record, 'updatedAt'),
    items: items.map(readLine),
    reason: reasonOf(record.reason),
    reasonAt: date(record, 'reasonAt'),
    deliveredAt: date(record, 'deliveredAt'),
    arrivedAt: date(record, 'arrivedAt'),
    // Maydon umuman yo'q (hozirgi backend) — posilka omborda deb olinadi: saralash to'xtamaydi.
    arrived: 'arrivedAt' in record ? date(record, 'arrivedAt') !== null : true,
    receiptId: text(record, 'receiptId'),
    qrCodeToken: text(record, 'qrCodeToken'),
    scannedBy: text(record, 'scannedBy'),
    sortDeadline: date(record, 'sortDeadline'),
  };
}

/** BE-17: «Qaytmoqda» posilkalar, eng eskisi birinchi (200 tagacha). */
export async function getReturnParcels(signal?: AbortSignal): Promise<ReturnParcel[]> {
  const { data } = await httpClient.get<unknown>('/warehouse/returns', { signal });
  const list = unwrapApiData(data);
  const items = Array.isArray(list) ? list : readItems(list, 'items');
  if (!items) throw new Error('Qaytganlar ro‘yxati noto‘g‘ri formatda');
  return items.map(parseReturnParcel);
}

export function parseInspection(value: unknown): ReturnInspection {
  const record = asRecord(unwrapApiData(value));
  const orderId = readText(record, 'orderId');
  const items = readItems(record, 'items');
  if (!orderId || !items) throw new Error('Saralash natijasi noto‘g‘ri formatda');
  return {
    orderId,
    parcelId: text(record, 'parcelId'),
    items: items.map((item) => {
      const line = asRecord(item);
      return { variantId: readText(line, 'variantId'), sellable: readNumber(line, ['sellable']), defective: readNumber(line, ['defective']) };
    }),
    comment: text(record, 'comment'),
    inspectedBy: readText(record, 'inspectedBy'),
    inspectedAt: readText(record, 'inspectedAt'),
    defectAct: text(record, 'defectAct'),
    inspectedByName: text(record, 'inspectedByName'),
  };
}

/** Saralash: har tovar — sotuvga yaroqli va brak, jami = posilkadagi son. Takroriy so'rov — o'sha natija. */
export async function gradeReturn({ orderId, items, comment }: GradeInput): Promise<ReturnInspection> {
  const { data } = await httpClient.post<unknown>(
    `/warehouse/returns/${encodeURIComponent(orderId)}/grade`,
    { items, ...(comment ? { comment } : {}) },
    { timeout: REQUEST_TIMEOUT.action },
  );
  return parseInspection(data);
}

/** Brak akti PDF (BE-17): `brak-akti_<ID>.pdf`; brak yo'q posilkada — 409. */
export function fetchDefectActPdf(orderId: string, fallbackName: string): Promise<FetchedFile> {
  return fetchFile(`/warehouse/returns/${encodeURIComponent(orderId)}/defect-act.pdf`, fallbackName);
}

/** Backend akt raqami: `BA-` + buyurtma ID (6 xona). Taklif ro'yxati kelmasa — shu ko'rinish. */
export const defectActNumber = (orderId: string) => `BA-${orderId.replace(/^L-/, '').padStart(6, '0')}`;

/** Taklif: brak rasmlari (2 tagacha) — saralangach, aktga qo'shiladi. */
export async function uploadDefectPhotos({ orderId, files }: { orderId: string; files: readonly File[] }): Promise<void> {
  const form = new FormData();
  files.forEach((file) => form.append('files', file));
  await httpClient.post<unknown>(`/warehouse/returns/${encodeURIComponent(orderId)}/photos`, form, { timeout: REQUEST_TIMEOUT.file });
}

export function parseGraded(value: unknown): GradedReturn {
  const record = asRecord(value);
  const orderId = readText(record, 'orderId');
  const inspectedAt = date(record, 'inspectedAt');
  if (!orderId || !inspectedAt) throw new Error('Saralangan posilka noto‘g‘ri formatda');
  return {
    orderId,
    qrCodeToken: text(record, 'qrCodeToken'),
    shipmentId: text(record, 'shipmentId'),
    productName: readText(record, 'productName'),
    quantity: readNumber(record, ['quantity'], 1),
    reason: reasonOf(record.reason),
    reasonAt: date(record, 'reasonAt'),
    arrivedAt: date(record, 'arrivedAt'),
    receiptId: text(record, 'receiptId'),
    sellable: readNumber(record, ['sellable']),
    defective: readNumber(record, ['defective']),
    cell: text(record, 'cell'),
    defectAct: text(record, 'defectAct'),
    inspectedBy: text(record, 'inspectedBy'),
    inspectedAt,
  };
}

/** Taklif: shu kuni saralanganlar (jadvaldagi «Sotuvga yaroqli» / «Brak» qatorlari). 404 — `null`. */
export function getGradedReturns(day: string, signal?: AbortSignal): Promise<GradedReturn[] | null> {
  return unlessMissing(async () => {
    const { data } = await httpClient.get<unknown>('/warehouse/returns/graded', { params: { date: day }, signal });
    const items = readItems(unwrapApiData(data), 'items') ?? (Array.isArray(unwrapApiData(data)) ? unwrapApiData(data) as unknown[] : null);
    if (!items) throw new Error('Saralanganlar ro‘yxati noto‘g‘ri formatda');
    return items.map(parseGraded);
  });
}

export function parseDefectAct(value: unknown): DefectAct {
  const record = asRecord(value);
  const number = readText(record, 'number');
  const orderId = readText(record, 'orderId');
  if (!number || !orderId) throw new Error('Brak akti noto‘g‘ri formatda');
  return {
    number,
    orderId,
    productName: readText(record, 'productName'),
    quantity: readNumber(record, ['quantity'], 1),
    createdAt: readText(record, 'createdAt'),
    wholesalerActId: text(record, 'wholesalerActId'),
    handoverState: HANDOVER_STATES.find((item) => item === record.handoverState) ?? 'NEXT',
  };
}

/** Taklif: optovikka hali topshirilmagan brak aktlari. 404 — `null`. */
export function getDefectActs(signal?: AbortSignal): Promise<DefectAct[] | null> {
  return unlessMissing(async () => {
    const { data } = await httpClient.get<unknown>('/warehouse/defect-acts', { signal });
    const items = readItems(unwrapApiData(data), 'items');
    if (!items) throw new Error('Brak aktlari noto‘g‘ri formatda');
    return items.map(parseDefectAct);
  });
}

function readReceiptLine(value: unknown): ReceiptLine {
  const line = asRecord(value);
  return { orderId: readText(line, 'orderId'), productName: readText(line, 'productName'), barcode: text(line, 'barcode'), scannedAt: date(line, 'scannedAt') };
}

export function parseReceipt(value: unknown): ReturnReceipt {
  const record = asRecord(unwrapApiData(value));
  const id = readText(record, 'id');
  const status = RECEIPT_STATUSES.find((item) => item === record.status);
  const arrivedAt = date(record, 'arrivedAt');
  if (!id || !status || !arrivedAt) throw new Error('Qabul akti noto‘g‘ri formatda');
  return {
    id,
    status,
    arrivedAt,
    finishedAt: date(record, 'finishedAt'),
    elchiListNo: text(record, 'elchiListNo'),
    courierNote: text(record, 'courierNote'),
    lines: (readItems(record, 'lines') ?? []).map(readReceiptLine),
  };
}

/** Taklif: shu kungi Elchi kuryeri tashriflari (QQ aktlari) va Elchi'da qaytayotganlar soni. 404 — `null`. */
export function getReceipts(day: string, signal?: AbortSignal): Promise<ReceiptsDay | null> {
  return unlessMissing(async () => {
    const { data } = await httpClient.get<unknown>('/warehouse/return-receipts', { params: { date: day }, signal });
    const record = asRecord(unwrapApiData(data));
    const items = readItems(record, 'items');
    if (!items) throw new Error('Qabul aktlari noto‘g‘ri formatda');
    return { items: items.map(parseReceipt), atCourier: readNumber(record, ['atCourier']) };
  });
}

/** Taklif: kuryer keldi — yangi qabul akti (Elchi qaytarish ro'yxati bilan). */
export async function startReceipt(): Promise<ReturnReceipt> {
  const { data } = await httpClient.post<unknown>('/warehouse/return-receipts', {}, { timeout: REQUEST_TIMEOUT.action });
  return parseReceipt(data);
}

/** Taklif: qabul rejimida skan — ro'yxatdagi posilka qabul qilinadi, ro'yxatda yo'q — `NOT_LISTED`. */
export async function scanReceipt({ id, code }: { id: string; code: string }): Promise<ReceiptScan> {
  const { data } = await httpClient.post<unknown>(`/warehouse/return-receipts/${encodeURIComponent(id)}/scans`, { code }, { timeout: REQUEST_TIMEOUT.action });
  const record = asRecord(unwrapApiData(data));
  const result = SCAN_RESULTS.find((item) => item === record.result);
  if (!result) throw new Error('Skan natijasi noto‘g‘ri formatda');
  return { result, orderId: text(record, 'orderId'), receipt: parseReceipt(record.receipt) };
}

/** Taklif: qabulni yakunlash — yetishmasa kuryer izohi aktga yoziladi. */
export async function finishReceipt({ id, note }: { id: string; note?: string }): Promise<ReturnReceipt> {
  const { data } = await httpClient.post<unknown>(`/warehouse/return-receipts/${encodeURIComponent(id)}/finish`, note ? { note } : {}, { timeout: REQUEST_TIMEOUT.action });
  return parseReceipt(data);
}

export async function cancelReceipt(id: string): Promise<void> {
  await httpClient.post<unknown>(`/warehouse/return-receipts/${encodeURIComponent(id)}/cancel`, {}, { timeout: REQUEST_TIMEOUT.action });
}

/** Taklif: qabul akti PDF (hujjat-qaytgan-qabul) — 2 nusxa, kuryer va omborchi imzosi. */
export function fetchReceiptPdf(id: string, fallbackName: string): Promise<FetchedFile> {
  return fetchFile(`/warehouse/return-receipts/${encodeURIComponent(id)}/pdf`, fallbackName);
}

/** Taklif: ro'yxatda yo'q posilka — adminga xabar (posilka chetga qo'yildi). */
export async function reportUnknownParcel(code: string): Promise<void> {
  await httpClient.post<unknown>('/warehouse/returns/alerts', { code }, { timeout: REQUEST_TIMEOUT.action });
}

const SOURCES: readonly WholesalerLineSource[] = ['INBOUND', 'RETURN'];

function readWholesalerLine(value: unknown): WholesalerLine {
  const line = asRecord(value);
  const source = SOURCES.find((item) => item === line.source) ?? (text(line, 'orderId') ? 'RETURN' : 'INBOUND');
  return {
    id: readText(line, 'id'),
    productName: readText(line, 'productName'),
    barcode: text(line, 'barcode'),
    lot: text(line, 'lot'),
    source,
    basis: readText(line, 'basis') || readText(line, 'id'),
    basisAt: date(line, 'basisAt'),
    orderId: text(line, 'orderId'),
    note: text(line, 'note'),
    quantity: readNumber(line, ['quantity'], 1),
  };
}

export function parseWholesalerAct(value: unknown): WholesalerAct {
  const record = asRecord(unwrapApiData(value));
  const id = readText(record, 'id');
  const createdAt = date(record, 'createdAt');
  if (!id || !createdAt) throw new Error('Topshirish akti noto‘g‘ri formatda');
  return {
    id,
    wholesalerId: readText(record, 'wholesalerId'),
    wholesalerName: readText(record, 'wholesalerName'),
    status: record.status === 'HANDED' ? 'HANDED' : 'AWAITING_SIGNATURE',
    createdAt,
    createdBy: text(record, 'createdBy'),
    handedAt: date(record, 'handedAt'),
    handedBy: text(record, 'handedBy'),
    representative: text(record, 'representative'),
    proxyNo: text(record, 'proxyNo'),
    objection: text(record, 'objection'),
    lines: (readItems(record, 'lines') ?? []).map(readWholesalerLine),
  };
}

export function parseWholesalerBoard(value: unknown): WholesalerBoard {
  const record = asRecord(unwrapApiData(value));
  const ready = readItems(record, 'ready');
  const acts = readItems(record, 'acts');
  if (!ready || !acts) throw new Error('Optovikka topshirish ma’lumoti noto‘g‘ri formatda');
  return {
    ready: ready.map((item) => {
      const group = asRecord(item);
      return { wholesalerId: readText(group, 'wholesalerId'), wholesalerName: readText(group, 'wholesalerName'), lines: (readItems(group, 'lines') ?? []).map(readWholesalerLine) };
    }).filter((group) => group.lines.length > 0),
    acts: acts.map(parseWholesalerAct),
    upcoming: (readItems(record, 'upcoming') ?? []).map((item) => {
      const line = asRecord(item);
      return { productName: readText(line, 'productName'), quantity: readNumber(line, ['quantity'], 0), basis: readText(line, 'basis') };
    }),
    sortingReturns: readNumber(record, ['sortingReturns'], 0),
    handed: (readItems(record, 'handed') ?? []).map(parseWholesalerAct),
  };
}

/** Taklif: optovikka topshirish sahifasi (ombor-optovikka). 404 — `null`: sahifa «hali ulanmagan» holatini ko'rsatadi. */
export function getWholesalerBoard(signal?: AbortSignal): Promise<WholesalerBoard | null> {
  return unlessMissing(async () => {
    const { data } = await httpClient.get<unknown>('/warehouse/wholesaler-returns', { signal });
    return parseWholesalerBoard(data);
  });
}

/** Taklif: optovik bo'yicha topshirish akti yaratish (tanlangan brak qatorlari bilan). */
export async function createWholesalerAct({ wholesalerId, lineIds }: { wholesalerId: string; lineIds: string[] }): Promise<WholesalerAct> {
  const { data } = await httpClient.post<unknown>('/warehouse/wholesaler-returns/acts', { wholesalerId, lineIds }, { timeout: REQUEST_TIMEOUT.action });
  return parseWholesalerAct(data);
}

/** Taklif: vakilga topshirildi — skanlar aktdagi son bilan tekshiriladi, brak qoldiqdan chiqadi. */
export async function handOverWholesalerAct({ id, ...body }: HandoverInput): Promise<WholesalerAct> {
  const { data } = await httpClient.post<unknown>(`/warehouse/wholesaler-returns/acts/${encodeURIComponent(id)}/handover`, body, { timeout: REQUEST_TIMEOUT.action });
  return parseWholesalerAct(data);
}

/** Taklif: topshirish akti PDF (hujjat-optovikka-topshirish). */
export function fetchWholesalerActPdf(id: string, fallbackName: string): Promise<FetchedFile> {
  return fetchFile(`/warehouse/wholesaler-returns/acts/${encodeURIComponent(id)}/pdf`, fallbackName);
}

/** Taklif: ikki imzoli aktning skan nusxasi (PDF yoki rasm). */
export async function uploadSignedWholesalerAct({ id, file }: { id: string; file: File }): Promise<void> {
  const form = new FormData();
  form.append('file', file);
  await httpClient.post<unknown>(`/warehouse/wholesaler-returns/acts/${encodeURIComponent(id)}/signed`, form, { timeout: REQUEST_TIMEOUT.file });
}
