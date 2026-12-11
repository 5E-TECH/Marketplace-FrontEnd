import type { components } from '../../../generated/api-types';
import type { DeliveryMode, PriceEvaluation, PriceStatus, ProductPricing, ProductStatus } from '../../adminProducts/model/adminProductTypes';
import type { InboundShipment, ShipmentStatus } from '../../inbound/model/inboundTypes';

type Schemas = components['schemas'];

/**
 * Optovik kabineti (FE-23, TZ 6.9 OPT-1–4, NRX-2). Backend — BE-30 (`/wholesaler/*`): profil, panel, mahsulot taklifi,
 * narx hisobi, postavkalar, yopiq hujjatlar. Ixtiyoriy maydonlar — taklif (docs/api-taklif/fe-23-optovik-kabineti.md),
 * kelmasa UI zaxira qiymat ko'rsatadi. Alohida faylda: mock (`src/mocks`) ham ishlatadi.
 */
export type WholesalerProfile = Schemas['WholesalerProfileDto'] & CabinetProfileExtras;
export type WholesalerStatus = Schemas['WholesalerProfileDto']['status'];
export type WholesalerLegalType = Schemas['WholesalerProfileDto']['legalType'];

/** Taklif §1: admin kartasidagi maydonlar kabinetda ham (rahbar, kabinet, so'nggi faollik, hujjat so'rovi). */
export interface CabinetProfileExtras {
  directorName?: string | null;
  /** Kabinet: admin taklif yuborgan va optovik birinchi kirgan vaqt. */
  cabinet?: { phone: string; invitedAt: string; openedAt: string | null; lastActiveAt: string | null } | null;
  /** «Hujjat so'raldi» (PENDING + admin izohi) — taklif §2. */
  documentRequest?: { note: string; at: string } | null;
  /** To'xtatilgan: sabab, kim, qachon (fe-25 §1). */
  statusChangedAt?: string | null;
  statusChangedBy?: string | null;
  suspendReason?: string | null;
  /** Bank rekviziti o'zgarishi so'rovi — taklif §10 (admin tomoni fe-25 §8). */
  bankChangeRequest?: CabinetBankChange | null;
}

export interface CabinetBankChange {
  id: string;
  bankName: string;
  bankMfo: string;
  bankAccount: string;
  fileName: string | null;
  requestedAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  note?: string | null;
}

export type CompleteProfileInput = Schemas['CompleteWholesalerProfileDto'];
/** Rekvizitlar (OPT-1) — ro'yxat va qayta yuborishda bir xil; shartnoma va rozilik versiyalarisiz. */
export type ProfileInput = Omit<CompleteProfileInput, 'contractVersion' | 'consentVersion'>;
export type RegisterWholesalerInput = Schemas['RegisterWholesalerDto'];

/** Panel (OPT-3): `GET /wholesaler/dashboard`. */
export type WholesalerDashboard = Schemas['WholesalerDashboardDto'];
export type StockRow = Schemas['WholesalerStockRowDto'];
export type StockTotals = Schemas['WholesalerStockTotalsDto'];
export type CabinetMoney = Schemas['WholesalerMoneyDto'];

/** Akt-sverka (BE-33) — bosh sahifada banner va pul bloki; to'liq sahifa FE-24 («To'lovlar va aktlar»). */
export type CabinetSettlement = Omit<Schemas['WholesalerSettlementDto'], 'items'> & SettlementPending;
/** `GET /wholesaler/settlements/:id`: akt qatorlari bilan, qabul va e'tirozlar (BE-46). */
export type CabinetSettlementAct = Omit<Schemas['WholesalerActDto'], 'settlement'> & {
  settlement: CabinetSettlement & { items: Schemas['WholesalerSettlementItemDto'][] };
};

/**
 * Taklif (fe-24 §3): «Hisobga kirmadi» — davrda yetkazilgan, lekin qaytarish muddati o'tmagan sotuv. Backend bermasa
 * akt kartasida bu ko'rsatkich chiqmaydi.
 */
export interface SettlementPending {
  pendingAmount?: number | null;
  pendingQty?: number | null;
}

export type DocumentKind = Schemas['WholesalerDocumentDto']['kind'];
/** `reviewedAt` — taklif (FE-23 §2): admin hujjatni ko'rgan vaqt; backend bermasa «Admin ko'rgan» chiqmaydi. */
export type CabinetDocument = Schemas['WholesalerDocumentDto'] & { reviewedAt?: string | null };
export type SignedLink = Schemas['SignedLinkDto'];
export type UploadPolicy = Schemas['PrivateUploadPolicyResultDto'];
export type UploadedProductImage = Schemas['ProductMediaDto'];

/**
 * `GET /wholesaler/products` qatori — admin mahsulot qatori, bozor narxi va admin belgilarisiz (BE-25 misoli).
 * `price` — taklifda bazaviy narx; sotuv narxi — `approvedPrice`.
 */
export interface CabinetProduct {
  id: string;
  shopId: string;
  name: string;
  status: ProductStatus;
  categoryId: string | null;
  description: string | null;
  imageUrl: string | null;
  images: string[];
  basePrice: number | null;
  affiliateFee: number | null;
  approvedPrice: number | null;
  priceStatus: PriceStatus | null;
  weightGrams: number | null;
  lengthMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  moderationNote: string | null;
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
  /** Taklif (fe-12 §1): holat o'zgargan vaqt, yuborilgan vaqt, to'xtatish sababi. */
  statusChangedAt?: string | null;
  submittedAt?: string | null;
  blockReason?: string | null;
  /** Taklif §4: kim kiritgan — «pilotda admin kiritgan» yoki optovikning o'zi. */
  createdByName?: string | null;
  createdByRole?: string | null;
  /**
   * Taklif §4 (admin ro'yxatidagi `listPrice` kabi): «Narx — mijoz ko'radi» — tasdiqlangan narx yoki tizim tavsiyasi
   * (`recommended`), ko'rinadigan yetkazish va rejim. Kelmasa — faqat tasdiqlangan narx ko'rsatiladi.
   */
  listPrice?: { customer: number; recommended: boolean; delivery: number; deliveryMode: DeliveryMode } | null;
  /** Taklif §7: sotuvchi ustama bilan qo'ya oladigan eng yuqori narx — kartadagi «… so‘mgacha oshirishi mumkin». */
  maxSalePrice?: number | null;
}

export interface CabinetProductPage {
  items: CabinetProduct[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * `GET /wholesaler/products/{id}/pricing` (NRX-2) — admin hisobi (BE-09) bilan bir xil, lekin ichki siyosat
 * (`params`), Elchi tarifi va yaxlitlanmagan tavsiya berilmaydi.
 */
export interface CabinetPricing {
  productId: string;
  basePrice: number | null;
  affiliateFee: number | null;
  calculation: Omit<ProductPricing['calculation'], 'recommendedBaseExact'>;
  evaluation: Omit<PriceEvaluation, 'maxAffiliateFee'> | null;
  approvedPrice: number | null;
  priceStatus: PriceStatus | null;
}

/** Postavka holati: ombor holatlari + taklif §6 «Bekor qilindi» (optovik e'londan keyin bekor qilgan). */
export type CabinetShipmentStatus = ShipmentStatus | 'CANCELLED';

export type CabinetShipment = Omit<InboundShipment, 'status'> & {
  status: CabinetShipmentStatus;
  cancelReason: string | null;
  cancelledAt: string | null;
  /** Taklif §6: «Jo'natdim» bosilgan vaqt. */
  inTransitAt: string | null;
  /** Taklif §6: omborchi sanashni boshlagan vaqt (qabul tugagach `null`) — «keldi, hozir sanalmoqda». */
  receivingStartedAt: string | null;
};

/** Kabinet holati — profil yozuvidan (`GET /wholesaler/profile`). Karkassiz sahifalar shundan tanlanadi. */
export type CabinetGate =
  /** Yozuv yo'q (404): SMS bilan kirgan, rekvizitlar yuborilmagan — ro'yxatni yakunlash. */
  | { kind: 'register' }
  | { kind: 'pending'; profile: WholesalerProfile }
  | { kind: 'rejected'; profile: WholesalerProfile }
  | { kind: 'suspended'; profile: WholesalerProfile }
  /** Admin kiritgan, shartnoma qog'ozda (`contractVersion` null) — elektron imzo taklifi (M1 → M2). */
  | { kind: 'sign'; profile: WholesalerProfile }
  | { kind: 'open'; profile: WholesalerProfile };

// ── Taklif §7–§8 (optovik-mahsulot-karta, optovik-qoldiq): backendda yo'q — 404 bo'lsa blok qisqa ko'rinishda ──

/** `GET /wholesaler/products/{id}/sales?from&to`: shu mahsulot bo'yicha davr statistikasi (buyurtma = tasdiqlangan lid). */
export interface ProductSales {
  from: string;
  to: string;
  orders: number;
  delivered: number;
  /** Mijoz olmadi (rad) — optovikka yozuv yo'q. */
  refused: number;
  /** Yetkazilgan ÷ (yetkazilgan + rad), foiz; buyurtma yo'q bo'lsa null. */
  saleRate: number | null;
  inProgress: { warehouse: number; transit: number };
  cancelled: number;
  /** Sizga yozildi (davr): dona × bazaviy narx; keyin qaytarilganlar raqamlari. */
  credited: { amount: number; units: number; unitPrice: number; reversedOrders: string[] };
  /** Pilot boshidan yetkazilgan. */
  lifetime: { units: number; amount: number };
}

export type ProductReturnState = 'RESTOCKED' | 'SORTING' | 'AT_COURIER' | 'REFUNDED';

/** `GET /wholesaler/products/{id}/returns`: hozirgi qaytishlar (eng yangisi tepada) va brak soni. */
export interface ProductReturn {
  state: ProductReturnState;
  orders: string[];
  /** RESTOCKED/REFUNDED — voqea vaqti; SORTING — omborga kelgan; AT_COURIER — Elchi'da qachondan. */
  at: string;
  quantity: number;
  /** REFUNDED: teskari yozilgan summa. */
  amount: number | null;
}

export interface ProductReturns {
  items: ProductReturn[];
  defective: number;
}

export type StockLotStatus = 'COUNTING' | 'ON_SALE' | 'WITHDRAWN' | 'EMPTY';

/** `GET /wholesaler/stock/lots`: partiya = postavka; muddat faqat kuzatiladigan kategoriyada. */
export interface StockLot {
  id: string;
  number: string;
  shipmentId: string;
  productId: string;
  productName: string;
  receivedAt: string;
  declared: number;
  received: number;
  defective: number;
  onHand: number;
  status: StockLotStatus;
  expiryDate: string | null;
  /** Muddatgacha qolgan kun (Toshkent bugungi kunidan). */
  daysLeft: number | null;
  /** Sotuvdan chiqish sanasi: muddat − 60 kun. */
  saleUntil: string | null;
  cell: string | null;
}
