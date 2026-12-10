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
  courierNote: string | null;
  lines: ReceiptLine[];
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

/** Brak manbai: postavka qabulida topilgan yoki qaytgan posilkadan. */
export type WholesalerLineSource = 'INBOUND' | 'RETURN';

/** Optovikka qaytariladigan brak qatori (taklif `GET /warehouse/wholesaler-returns`). */
export interface WholesalerLine {
  /** Asos raqami: brak akti («BA-0041») yoki postavka qabul akti («P-0098»). */
  id: string;
  productName: string;
  barcode: string | null;
  lot: string | null;
  source: WholesalerLineSource;
  basis: string;
  basisAt: string | null;
  orderId: string | null;
  note: string | null;
  quantity: number;
}

export interface WholesalerGroup {
  wholesalerId: string;
  wholesalerName: string;
  lines: WholesalerLine[];
}

export type WholesalerActStatus = 'AWAITING_SIGNATURE' | 'HANDED';

/** Tovarni optovikka topshirish akti (OT-…). */
export interface WholesalerAct {
  id: string;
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
  lines: WholesalerLine[];
}

/** Keyingi aktga tushadigan brak (masalan, qabuli yakunlanmagan postavkada). */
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
  handed: WholesalerAct[];
}

export interface HandoverInput {
  id: string;
  representative: string;
  proxyNo?: string;
  objection?: string;
  scans: Array<{ barcode: string; quantity: number }>;
}
