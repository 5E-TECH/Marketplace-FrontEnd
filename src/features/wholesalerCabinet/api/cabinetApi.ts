import axios from 'axios';
import { unwrapApiData } from '../../../shared/api/apiResponse';
import { downloadFile, type DownloadedFile } from '../../../shared/api/download';
import { httpClient } from '../../../shared/api/httpClient';
import { withOptionalBody } from '../../../shared/api/optionalParams';
import { readDto, readDtoList } from '../../../shared/api/readDto';
import { REQUEST_TIMEOUT } from '../../../shared/api/requestOptions';
import { asRecord } from '../../../shared/api/responseFields';
import type { LoginResponse } from '../../auth/model/authTypes';
import { readShipment } from '../../inbound/api/inboundApi';
import type {
  CabinetDocument,
  CabinetPricing,
  CabinetProduct,
  CabinetProductPage,
  CabinetSettlement,
  CabinetSettlementAct,
  CabinetShipment,
  CabinetShipmentStatus,
  CompleteProfileInput,
  DocumentKind,
  ProductReturns,
  ProductSales,
  RegisterWholesalerInput,
  SignedLink,
  StockLot,
  UploadedProductImage,
  UploadPolicy,
  WholesalerDashboard,
  WholesalerProfile,
} from '../model/cabinetTypes';

/**
 * Optovik kabineti API si (BE-30, `/wholesaler/*`). Optovik JWT dan aniqlanadi — ID so'rovda yuborilmaydi.
 * Backendda yo'qlari — taklif (docs/api-taklif/fe-23-optovik-kabineti.md, `contract/pending-endpoints.json`).
 */
const PROFILE_KEYS = ['id', 'name', 'status', 'tin', 'contractNumber', 'contractDate', 'contractVersion'] as const;

/** Profil: yozuv yo'q (ro'yxat yakunlanmagan) — `null` (backend 404). */
export async function getCabinetProfile(signal?: AbortSignal): Promise<WholesalerProfile | null> {
  try {
    const { data } = await httpClient.get<unknown>('/wholesaler/profile', { signal });
    return readDto<WholesalerProfile>(data, PROFILE_KEYS);
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

/** Taklif §1: rahbar F.I.Sh. — backend maydonni bilmasa (400 «should not exist») so'rov usiz qayta yuboriladi. */
const PROFILE_OPTIONAL = ['directorName'] as const;

/**
 * Ro'yxatni kabinetda yakunlash yoki rad etilgan arizani qayta yuborish (OPT-1): rekvizitlar, joriy shartnoma va
 * rozilik versiyasi. STIR band — 409.
 */
export async function completeCabinetProfile(input: CompleteProfileInput & { directorName?: string }): Promise<WholesalerProfile> {
  const { data } = await withOptionalBody(
    (body) => httpClient.post<unknown>('/wholesaler/profile', body, { timeout: REQUEST_TIMEOUT.action }),
    input,
    PROFILE_OPTIONAL,
  );
  return readDto<WholesalerProfile>(data.data, PROFILE_KEYS);
}

/**
 * SMS tasdig'idan keyin: optovik foydalanuvchisi + PENDING yozuv, sessiya ochiladi (cookie rejimida `accessToken` null).
 * Yozuv ochilmasa (masalan, STIR band) sessiya baribir beriladi — `profileError` bilan, kabinetda qayta yuboriladi.
 */
export async function registerWholesaler(input: RegisterWholesalerInput & { directorName?: string }): Promise<WholesalerRegistration> {
  const { data } = await withOptionalBody(
    (body) => httpClient.post<unknown>('/auth/register/wholesaler', body, { timeout: REQUEST_TIMEOUT.action }),
    input,
    PROFILE_OPTIONAL,
  );
  const record = asRecord(unwrapApiData(data.data));
  const token = record.accessToken;
  return {
    accessToken: typeof token === 'string' && token ? token : null,
    profileCompleted: record.profileCompleted !== false,
    profileError: typeof record.profileError === 'string' && record.profileError ? record.profileError : null,
  };
}

export interface WholesalerRegistration extends LoginResponse {
  profileCompleted: boolean;
  profileError: string | null;
}

/**
 * Taklif §3: admin kiritgan optovik kabinetda shartnomani elektron imzolaydi (M1 → M2) — `contractVersion` va
 * qabul vaqti yoziladi. Backendda yo'q: 404 bo'lsa sahifa qog'oz shartnoma bilan davom etishni taklif qiladi.
 */
export async function signCabinetContract(input: { contractVersion: string; consentVersion: string }): Promise<WholesalerProfile> {
  const { data } = await httpClient.post<unknown>('/wholesaler/contract/accept', input, { timeout: REQUEST_TIMEOUT.action });
  return readDto<WholesalerProfile>(data, PROFILE_KEYS);
}

/** Panel (OPT-3): mahsulotlar bo'yicha ombor raqamlari va pul (ombor va moliya hisobi bilan bir xil). */
export async function getCabinetDashboard(signal?: AbortSignal): Promise<WholesalerDashboard> {
  const { data } = await httpClient.get<unknown>('/wholesaler/dashboard', { signal });
  return readDto<WholesalerDashboard>(data, ['stock', 'stockTotals', 'money']);
}

/** Elektron shartnoma PDF — 10 daqiqalik havola. Qog'oz shartnomada 409. */
export async function getContractLink(): Promise<SignedLink> {
  const { data } = await httpClient.post<unknown>('/wholesaler/contract/link', undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<SignedLink>(data, ['url', 'expiresAt']);
}

// ── Mahsulotlar (OPT-2) ─────────────────────────────────────────────────────

const PRODUCT_KEYS = ['id', 'name', 'status'] as const;
const PAGE_LIMIT = 100;

const textOrNull = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const numberOrNull = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** Matn yoki son maydoni (ID, sana) — boshqa tur bo'lsa bo'sh. */
const scalar = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');
const idOrNull = (value: unknown) => scalar(value) || null;

export function readCabinetProduct(value: unknown): CabinetProduct {
  const raw = readDto<CabinetProduct>(value, PRODUCT_KEYS);
  const record = raw as unknown as Record<string, unknown>;
  return {
    ...raw,
    id: String(raw.id),
    shopId: scalar(record.shopId),
    categoryId: idOrNull(record.categoryId),
    description: textOrNull(record.description),
    imageUrl: textOrNull(record.imageUrl),
    images: Array.isArray(record.images) ? record.images.filter((url): url is string => typeof url === 'string') : [],
    basePrice: numberOrNull(record.basePrice),
    affiliateFee: numberOrNull(record.affiliateFee),
    approvedPrice: numberOrNull(record.approvedPrice),
    priceStatus: (record.priceStatus as CabinetProduct['priceStatus']) ?? null,
    weightGrams: numberOrNull(record.weightGrams),
    lengthMm: numberOrNull(record.lengthMm),
    widthMm: numberOrNull(record.widthMm),
    heightMm: numberOrNull(record.heightMm),
    moderationNote: textOrNull(record.moderationNote),
    isBlocked: record.isBlocked === true,
    createdAt: scalar(record.createdAt),
    updatedAt: scalar(record.updatedAt) || scalar(record.createdAt),
    listPrice: readListPrice(record.listPrice),
    maxSalePrice: numberOrNull(record.maxSalePrice),
  };
}

/** Taklif §4 `listPrice` — shakli to'g'ri bo'lmasa e'tiborsiz (null). */
function readListPrice(value: unknown): CabinetProduct['listPrice'] {
  if (!value || typeof value !== 'object') return null;
  const price = value as Record<string, unknown>;
  const customer = numberOrNull(price.customer);
  if (customer === null) return null;
  const mode = price.deliveryMode;
  return {
    customer,
    recommended: price.recommended === true,
    delivery: numberOrNull(price.delivery) ?? 0,
    deliveryMode: mode === 'FREE' || mode === 'PARTIAL' || mode === 'SEPARATE' ? mode : 'PARTIAL',
  };
}

function readProductPage(value: unknown): CabinetProductPage {
  const page = readDto<CabinetProductPage>(value, ['items', 'total']);
  return { ...page, items: page.items.map(readCabinetProduct) };
}

/**
 * Hamma o'z mahsulotlari (100 tadan sahifalab). Backend faqat `page/limit` beradi — holat yorliqlari, sonlar,
 * qidiruv va kategoriya filtri brauzerda (taklif §4: `status`, `q`, `categoryId`, `counts`).
 */
export async function getAllCabinetProducts(signal?: AbortSignal): Promise<CabinetProduct[]> {
  const items: CabinetProduct[] = [];
  for (let page = 1; ; page += 1) {
    const { data } = await httpClient.get<unknown>('/wholesaler/products', { params: { page, limit: PAGE_LIMIT }, signal });
    const result = readProductPage(data);
    items.push(...result.items);
    if (items.length >= result.total || result.items.length < PAGE_LIMIT) return items;
  }
}

export async function getCabinetProduct(id: string, signal?: AbortSignal): Promise<CabinetProduct> {
  const { data } = await httpClient.get<unknown>(`/wholesaler/products/${encodeURIComponent(id)}`, { signal });
  return readCabinetProduct(data);
}

/** Mahsulot taklifi (OPT-2): bazaviy narx, og'irlik (g) va o'lcham (mm), kamida bitta rasm URL. Natija PENDING_REVIEW. */
export interface ProductProposal {
  name: string;
  categoryId?: string;
  description?: string;
  basePrice: number;
  weightGrams: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  imageUrl?: string;
  images: string[];
}

export async function proposeProduct(proposal: ProductProposal): Promise<CabinetProduct> {
  const { data } = await httpClient.post<unknown>('/wholesaler/products', proposal, { timeout: REQUEST_TIMEOUT.action });
  return readCabinetProduct(data);
}

/** Rasmni taklifdan oldin yuklash (JPEG, PNG, WEBP, 10 MB): qaytgan `url` — taklifning `images` maydoniga. */
export async function uploadProductImage(file: File, onProgress?: (percent: number) => void, signal?: AbortSignal): Promise<UploadedProductImage> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await httpClient.post<unknown>('/wholesaler/products/media', form, {
    timeout: REQUEST_TIMEOUT.file,
    signal,
    onUploadProgress: (event) => onProgress?.(event.total ? Math.round((event.loaded / event.total) * 100) : 0),
  });
  return readDto<UploadedProductImage>(data, ['url', 'fileName']);
}

/** Narx hisobi (NRX-2): `price` berilsa — shu narxdagi taqsimot; bo'lmasa tasdiqlangan, u ham bo'lmasa tavsiya. */
export async function getCabinetPricing(id: string, price?: number, signal?: AbortSignal): Promise<CabinetPricing> {
  const { data } = await httpClient.get<unknown>(`/wholesaler/products/${encodeURIComponent(id)}/pricing`, {
    params: price === undefined ? undefined : { price },
    signal,
  });
  return readDto<CabinetPricing>(data, ['productId', 'calculation', 'evaluation']);
}

/**
 * Taklif §5: yaratishdan oldingi tizim hisobi (formada bazaviy narx, og'irlik va kategoriya bo'yicha). Backendda faqat
 * yaratilgan mahsulot uchun — 404 bo'lsa forma «yuborilgach hisoblanadi» deydi.
 */
export async function previewCabinetPricing(input: { basePrice: number; weightGrams: number; categoryId?: string }, signal?: AbortSignal): Promise<CabinetPricing> {
  const { data } = await httpClient.get<unknown>('/wholesaler/products/pricing-preview', { params: input, signal });
  return readDto<CabinetPricing>(data, ['calculation', 'evaluation']);
}

/** Taklif §7: mahsulot bo'yicha sotuv (davr) — backendda yo'q (404 → blok faqat panel raqamlari bilan). */
export async function getProductSales(id: string, period: { from: string; to: string }, signal?: AbortSignal): Promise<ProductSales> {
  const { data } = await httpClient.get<unknown>(`/wholesaler/products/${encodeURIComponent(id)}/sales`, { params: period, signal });
  return readDto<ProductSales>(data, ['orders', 'delivered', 'refused', 'credited']);
}

/** Taklif §7: mahsulotning hozirgi qaytishlari — backendda yo'q (404 → blok ko'rinmaydi). */
export async function getProductReturns(id: string, signal?: AbortSignal): Promise<ProductReturns> {
  const { data } = await httpClient.get<unknown>(`/wholesaler/products/${encodeURIComponent(id)}/returns`, { signal });
  return readDto<ProductReturns>(data, ['items']);
}

/** Taklif §8: partiyalar (postavka bo'yicha) va yaroqlilik muddati; `productId` — bitta mahsulot. */
export async function getStockLots(productId?: string, signal?: AbortSignal): Promise<StockLot[]> {
  const { data } = await httpClient.get<unknown>('/wholesaler/stock/lots', { params: productId ? { productId } : undefined, signal });
  return readDto<{ items: StockLot[] }>(data, ['items']).items;
}

// ── Postavkalar (OPT-4, OMB-1) ──────────────────────────────────────────────

/**
 * Postavka: ombor ko'rinishi (`readShipment`) + taklif §6 — optovik bekor qilgan ariza (`CANCELLED`, sabab va vaqt).
 * Backendda bekor qilish yo'q — bu holat faqat taklif qabul qilingach keladi.
 */
export function readCabinetShipment(value: unknown): CabinetShipment {
  const record = asRecord(unwrapApiData(value));
  const text = (key: string) => {
    const value = record[key];
    return typeof value === 'string' ? value : null;
  };
  // Taklif §6: «Jo'natdim» va qabul boshlangan vaqt — backendda hali yo'q, kelmasa `null`.
  const times = { inTransitAt: text('inTransitAt'), receivingStartedAt: record.receivedAt ? null : text('receivingStartedAt') };
  if (record.status !== 'CANCELLED') return { ...readShipment(record), cancelReason: null, cancelledAt: null, ...times };
  const shipment = readShipment({ ...record, status: 'DECLARED' });
  return { ...shipment, status: 'CANCELLED', cancelReason: text('cancelReason'), cancelledAt: text('cancelledAt'), ...times };
}

export interface CabinetShipmentParams {
  status?: CabinetShipmentStatus;
  search?: string;
  expectedFrom?: string;
  expectedTo?: string;
  page?: number;
  limit?: number;
}

export interface CabinetShipmentPage {
  items: CabinetShipment[];
  total: number;
  page: number;
  limit: number;
  /** Holatlar soni — `status` dan boshqa filtrlar bo'yicha (yorliqlar). */
  counts: Partial<Record<CabinetShipmentStatus, number>>;
}

export async function getCabinetShipments(params: CabinetShipmentParams = {}, signal?: AbortSignal): Promise<CabinetShipmentPage> {
  const query = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));
  const { data } = await httpClient.get<unknown>('/wholesaler/shipments', { params: query, signal });
  const record = asRecord(unwrapApiData(data));
  if (!Array.isArray(record.items)) throw new Error('Postavkalar ro‘yxati noto‘g‘ri formatda');
  const items = record.items.map(readCabinetShipment);
  const counts = asRecord(record.counts) as CabinetShipmentPage['counts'];
  return {
    items,
    total: typeof record.total === 'number' ? record.total : items.length,
    page: typeof record.page === 'number' ? record.page : params.page ?? 1,
    limit: typeof record.limit === 'number' ? record.limit : params.limit ?? items.length,
    counts,
  };
}

/** Hamma o'z postavkalari (100 tadan): bosh sahifa, ariza formasi va mahsulot kartasidagi «kelmoqda» izohlari uchun. */
export async function getAllCabinetShipments(signal?: AbortSignal): Promise<CabinetShipmentPage> {
  const first = await getCabinetShipments({ page: 1, limit: PAGE_LIMIT }, signal);
  const items = [...first.items];
  for (let page = 2; items.length < first.total; page += 1) {
    const next = await getCabinetShipments({ page, limit: PAGE_LIMIT }, signal);
    if (!next.items.length) break;
    items.push(...next.items);
  }
  return { ...first, items };
}

export async function getCabinetShipment(id: string, signal?: AbortSignal): Promise<CabinetShipment> {
  const { data } = await httpClient.get<unknown>(`/wholesaler/shipments/${encodeURIComponent(id)}`, { signal });
  return readCabinetShipment(data);
}

export interface ShipmentRequest {
  expectedAt: string;
  note?: string;
  /**
   * `batch` va `expiryDate` — taklif §6 (OMB-3): muddati kuzatiladigan kategoriyada partiya va yaroqlilik muddati.
   * Backend `forbidNonWhitelisted` — shuning uchun faqat muddatli qatorda yuboriladi.
   */
  items: { productId: string; quantity: number; batch?: string; expiryDate?: string }[];
}

/** Postavka arizasi: faqat faol (tasdiqlangan) optovik va admin tasdiqlagan o'z mahsulotlari; 1…100 qator. */
export async function declareCabinetShipment(request: ShipmentRequest): Promise<CabinetShipment> {
  const { data } = await httpClient.post<unknown>('/wholesaler/shipments', request, { timeout: REQUEST_TIMEOUT.action });
  return readCabinetShipment(data);
}

/** Qabul akti PDF (farq va brak bilan) — qabul qilingandan keyin. */
export function downloadCabinetShipmentAct(id: string, fallbackName: string): Promise<DownloadedFile> {
  return downloadFile(`/wholesaler/shipments/${encodeURIComponent(id)}/act.pdf`, fallbackName);
}

/** Taklif §6: optovik «Jo'natdim» — postavka «Yo'lda» (backendda faqat admin/omborchi `in-transit`). */
export async function markCabinetShipmentSent(id: string): Promise<CabinetShipment> {
  const { data } = await httpClient.post<unknown>(`/wholesaler/shipments/${encodeURIComponent(id)}/in-transit`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readCabinetShipment(data);
}

/** Taklif §6: e'lon qilingan arizani bekor qilish (sabab bilan). */
export async function cancelCabinetShipment({ id, reason }: { id: string; reason: string }): Promise<CabinetShipment> {
  const { data } = await httpClient.post<unknown>(`/wholesaler/shipments/${encodeURIComponent(id)}/cancel`, { reason }, { timeout: REQUEST_TIMEOUT.action });
  return readCabinetShipment(data);
}

/** Taklif §6: e'lon qilingan arizani tahrirlash (kelish sanasi, miqdor, izoh). */
export async function updateCabinetShipment({ id, ...request }: ShipmentRequest & { id: string }): Promise<CabinetShipment> {
  const { data } = await httpClient.patch<unknown>(`/wholesaler/shipments/${encodeURIComponent(id)}`, request, { timeout: REQUEST_TIMEOUT.action });
  return readCabinetShipment(data);
}

// ── Akt-sverka (BE-33, sahifasi — FE-24): bosh sahifa banneri va «Keyingi akt-sverka» ──

/** O'z akt-sverkalari (yangisi tepada) — bosh sahifada «AS-0001 tayyor» banneri uchun faqat oxirgi tayyorlari. */
export async function getCabinetSettlements(params: { status?: CabinetSettlement['status']; limit?: number } = {}, signal?: AbortSignal): Promise<CabinetSettlement[]> {
  const { data } = await httpClient.get<unknown>('/wholesaler/settlements', { params: { page: 1, limit: params.limit ?? 20, ...(params.status ? { status: params.status } : {}) }, signal });
  return readDto<{ items: CabinetSettlement[] }>(data, ['items']).items;
}

/** Akt va qabul holati — qabul qilingan akt banner bo'lib chiqmaydi. */
export async function getCabinetSettlement(id: string, signal?: AbortSignal): Promise<CabinetSettlementAct> {
  const { data } = await httpClient.get<unknown>(`/wholesaler/settlements/${encodeURIComponent(id)}`, { signal });
  return readDto<CabinetSettlementAct>(data, ['settlement', 'acceptedAt', 'disputes']);
}

// ── Yopiq hujjatlar (KYC, sertifikat) ───────────────────────────────────────

const DOCUMENT_KEYS = ['id', 'kind', 'fileName', 'size', 'createdAt'] as const;

export async function getCabinetDocuments(signal?: AbortSignal): Promise<CabinetDocument[]> {
  const { data } = await httpClient.get<unknown>('/wholesaler/documents', { signal });
  return readDtoList<CabinetDocument>(data, DOCUMENT_KEYS);
}

export async function getDocumentLink(id: string): Promise<SignedLink> {
  const { data } = await httpClient.post<unknown>(`/wholesaler/documents/${encodeURIComponent(id)}/link`, undefined, { timeout: REQUEST_TIMEOUT.action });
  return readDto<SignedLink>(data, ['url', 'expiresAt']);
}

/** Imzolangan POST policy bilan yopiq joyga yuklash (fayl serverdan o'tmaydi), keyin tasdiqlash. */
function postToStorage(policy: UploadPolicy, file: File, onProgress?: (percent: number) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(policy.fields).forEach(([key, value]) => form.append(key, String(value)));
    form.append('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', policy.url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.min(100, Math.round((event.loaded * 100) / event.total)));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Fayl yuklanmadi (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Aloqa uzildi — fayl yuklanmadi'));
    xhr.onabort = () => reject(new DOMException('Bekor qilindi', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(form);
  });
}

export interface DocumentUpload {
  kind: DocumentKind;
  file: File;
  /** Sertifikat qaysi mahsulotga (CERTIFICATE da majburiy). */
  productId?: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

/** Hujjat yuklash: policy → yopiq joyga POST → tasdiqlash (tur va tarkib serverda tekshiriladi). */
export async function uploadCabinetDocument({ kind, file, productId, onProgress, signal }: DocumentUpload): Promise<CabinetDocument> {
  const { data } = await httpClient.post<unknown>(
    '/wholesaler/documents/upload-policy',
    { kind, fileName: file.name, contentType: file.type, size: file.size },
    { timeout: REQUEST_TIMEOUT.action, signal },
  );
  const policy = readDto<UploadPolicy>(data, ['url', 'fields', 'objectKey']);
  await postToStorage(policy, file, onProgress, signal);
  const confirmed = await httpClient.post<unknown>(
    '/wholesaler/documents',
    { kind, objectKey: policy.objectKey, fileName: file.name, ...(productId ? { productId } : {}) },
    { timeout: REQUEST_TIMEOUT.action, signal },
  );
  return readDto<CabinetDocument>(confirmed.data, DOCUMENT_KEYS);
}
