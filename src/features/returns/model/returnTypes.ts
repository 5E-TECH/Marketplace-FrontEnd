/**
 * Qaytganlar (FE-18): omborda saralash, Elchi kuryeridan qabul, brak aktlari va optovikka topshirish.
 * Real (BE-17/BE-19): `GET /warehouse/returns`, `POST /warehouse/returns/{orderId}/grade`, brak akti PDF.
 * Qolgani — taklif (docs/api-taklif/fe-18-ombor-qaytganlar.md): maydon kelmasa blok yashiriladi yoki oddiyroq ko'rinadi.
 */

/** Qaytish sababi (taklif): mijoz olmadi (REFUSED → RETURNING) yoki yetkazilgandan keyin qaytardi (RETURN_REQUESTED). */
export type ReturnReason = 'REFUSED' | 'CUSTOMER_RETURN';

export interface ReturnLine {
  variantId: string;
  productName: string;
  sku: string | null;
  barcode: string | null;
  quantity: number;
  /** Taklif: optovik (brak akti kimga), partiya, yacheyka va hozirgi qoldiq («mavjud 120 → 121»). */
  wholesalerName: string | null;
  lot: string | null;
  lotNote: string | null;
  cell: string | null;
  onHand: number | null;
}

/** `GET /warehouse/returns` qatori — «Qaytmoqda» posilka (BE-17 `WarehouseReturnView` + taklif maydonlari). */
export interface ReturnParcel {
  orderId: string;
  status: string;
  parcelId: string | null;
  shipmentId: string | null;
  trackingUrl: string | null;
  updatedAt: string;
  items: ReturnLine[];
  reason: ReturnReason | null;
  /** Mijoz olmagan payt yoki qaytarish so'rovi tasdiqlangan payt. */
  reasonAt: string | null;
  deliveredAt: string | null;
  /** Taklif: omborga kelgan payt (qabul aktidagi skan). Maydon umuman kelmasa — `arrived: true` (hammasi saralanadi). */
  arrivedAt: string | null;
  arrived: boolean;
  receiptId: string | null;
  qrCodeToken: string | null;
  scannedBy: string | null;
  /** Taklif: saralash muddati (qaytgan kunning oxiri). Kelmasa — qaytgan kunning 23:59 i (Toshkent). */
  sortDeadline: string | null;
}

/** Saralangan posilka (taklif `GET /warehouse/returns/graded?date=`; yo'q bo'lsa — shu qurilmada saqlangan). */
export interface GradedReturn {
  orderId: string;
  /** Posilka QR va Elchi treki — saralangach qayta skanerlansa ham tanib olinadi. */
  qrCodeToken: string | null;
  shipmentId: string | null;
  productName: string;
  quantity: number;
  reason: ReturnReason | null;
  reasonAt: string | null;
  arrivedAt: string | null;
  receiptId: string | null;
  sellable: number;
  defective: number;
  cell: string | null;
  defectAct: string | null;
  inspectedBy: string | null;
  inspectedAt: string;
}

/** BE-17 `ReturnInspectionDto` — saralash natijasi. */
export interface ReturnInspection {
  orderId: string;
  parcelId: string | null;
  items: Array<{ variantId: string; sellable: number; defective: number }>;
  comment: string | null;
  inspectedBy: string;
  inspectedAt: string;
  /** Taklif: brak akti raqami («BA-0043»); kelmasa — backend PDF dagi `BA-<ID>`. */
  defectAct: string | null;
  /** Taklif: saralagan omborchi ismi («Otabek N.»). */
  inspectedByName: string | null;
}

export interface GradeInput {
  orderId: string;
  items: Array<{ variantId: string; sellable: number; defective: number }>;
  comment?: string;
}

export type HandoverState = 'AWAITING_SIGNATURE' | 'HANDED' | 'NEXT';

/** Brak akti (taklif ro'yxat `GET /warehouse/defect-acts`; PDF — real `GET /warehouse/returns/{orderId}/defect-act.pdf`). */
export interface DefectAct {
  number: string;
  orderId: string;
  productName: string;
  quantity: number;
  createdAt: string;
  wholesalerActId: string | null;
  handoverState: HandoverState;
}

export type ReceiptStatus = 'OPEN' | 'DONE' | 'SHORT' | 'CANCELLED';

export interface ReceiptLine {
  orderId: string;
  productName: string;
  barcode: string | null;
  scannedAt: string | null;
}

/** Elchi kuryeridan qabul akti (QQ-…) — taklif `warehouse/return-receipts`. */
export interface ReturnReceipt {
  id: string;
  status: ReceiptStatus;
  arrivedAt: string;
  finishedAt: string | null;
  elchiListNo: string | null;
  /** Kuryer hujjatidagi posilkalar soni (qabul boshida kiritiladi); berilmasa — skanerlanganlar bilan yakunlanadi (DONE). */
  expectedCount: number | null;
  courierNote: string | null;
  /** Backend (BE-25 FE-18): faqat skanerlangan posilkalar; eski taklif mockida kutilganlar ham (`scannedAt: null`). */
  lines: ReceiptLine[];
}

/** `POST /warehouse/return-receipts` tanasi — ikkalasi ixtiyoriy (`CreateReturnReceiptDto`). */
export interface StartReceiptInput {
  elchiListNo?: string;
  /** 1…1000 */
  expectedCount?: number;
}

export interface ReceiptsDay {
  items: ReturnReceipt[];
  /** Elchi'da hali qaytmoqda (omborga kelmagan) posilkalar soni. */
  atCourier: number;
}

export type ReceiptScanResult = 'ACCEPTED' | 'DUPLICATE' | 'NOT_LISTED';

export interface ReceiptScan {
  result: ReceiptScanResult;
  orderId: string | null;
  receipt: ReturnReceipt;
}

/**
 * Qator manbai (BE-57): `INBOUND` — postavka qabulidagi brak (`RCV-…`), `RETURN` — qaytgan posilkani saralashdagi brak
 * (`RET-…`), `LOT_RETURN` — optovik so‘ragan partiyani qaytarib olish (`RR-…`, sotuvdagi tovar, brak emas).
 */
export type WholesalerLineSource = 'INBOUND' | 'RETURN' | 'LOT_RETURN';

/** Optovikka topshiriladigan qator (`GET /warehouse/wholesaler-returns` → `WholesalerReturnLineDto`). */
export interface WholesalerLine {
  /** Qator ID si: `RCV-12`, `RET-5`, `RR-000007` (akt tuzishda `lineIds` ga shu). */
  id: string;
  productName: string;
  sku: string;
  /** Skan kodi: shtrix-kod, yo'q bo'lsa SKU (bo'shliqsiz, katta harf) — backendda hech qachon bo'sh emas. */
  barcode: string | null;
  /** Partiya: postavka raqami (+ partiya); qaytgan tovarda null. */
  lot: string | null;
  source: WholesalerLineSource;
  /** Asos: `PS-…` (qabul), `BA-…` (brak akti) yoki `RR-…` (so‘rov). */
  basis: string;
  basisAt: string | null;
  orderId: string | null;
  note: string | null;
  quantity: number;
  /** Olib ketish kuni (`RR-` qatorida, belgilangan bo‘lsa), `YYYY-MM-DD`. */
  pickupDate: string | null;
  variantId: string;
}

export interface WholesalerGroup {
  wholesalerId: string;
  wholesalerName: string;
  lines: WholesalerLine[];
}

/** Akt holati: imzo kutilmoqda → topshirildi yoki bekor qilindi (ikkalasi yakuniy). */
export type WholesalerActStatus = 'AWAITING_SIGNATURE' | 'HANDED' | 'CANCELLED';

/** Ikki imzoli aktning yuklangan skani (bir marta; almashtirilmaydi). */
export interface WholesalerSignedScan {
  fileName: string;
  contentType: string;
  size: number;
  uploadedAt: string;
}

/** Tovarni optovikka topshirish akti (`OT-000001`, `WholesalerReturnActDto`). */
export interface WholesalerAct {
  /** Yo‘lga qo‘yiladigan ID — raqam bilan bir xil (`OT-000001`). */
  id: string;
  number: string;
  wholesalerId: string;
  wholesalerName: string;
  status: WholesalerActStatus;
  createdAt: string;
  createdBy: string | null;
  handedAt: string | null;
  handedBy: string | null;
  representative: string | null;
  proxyNo: string | null;
  objection: string | null;
  cancelledAt: string | null;
  /** Jami dona; brak (RCV + RET) va qaytarib olish (RR). */
  totalQuantity: number;
  defectQuantity: number;
  lotReturnQuantity: number;
  signedScan: WholesalerSignedScan | null;
  lines: WholesalerLine[];
}

/** Keyingi aktga tushadigan brak — backend hozir doim bo‘sh ro‘yxat beradi (blok yashirinadi). */
export interface WholesalerUpcoming {
  productName: string;
  quantity: number;
  basis: string;
}

export interface WholesalerBoard {
  ready: WholesalerGroup[];
  acts: WholesalerAct[];
  upcoming: WholesalerUpcoming[];
  /** Omborda saralanmagan qaytgan posilkalar — brak shu yerdan tushishi mumkin. */
  sortingReturns: number;
  /** Oxirgi 30 kunda topshirilganlar (50 tagacha). */
  handed: WholesalerAct[];
  /** Chegaraga yetib qisqartirildi (optovikda 200 qator, jami 2000, aktlar 100). */
  truncated: boolean;
}

/** Vakilga topshirish (`WholesalerReturnActHandoverDto`); `id` — yo‘l parametri. */
export interface HandoverInput {
  id: string;
  representative: string;
  proxyNo?: string;
  objection?: string;
  scans: Array<{ barcode: string; quantity: number }>;
}
