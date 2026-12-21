/**
 * Backend `StockMovementType` (BE-16, BE-57): qaytdi, brak, hisobdan chiqarish va optovikka qaytarish (`RETURN_TO_SUPPLIER`
 * — OT-akt vakilga topshirilganda) ham filtrda.
 */
export type StockMovementType = 'INBOUND' | 'OUTBOUND' | 'RESERVE' | 'RELEASE' | 'COMMIT' | 'ADJUST' | 'TRANSFER' | 'RETURN' | 'DEFECT' | 'WRITE_OFF' | 'RETURN_TO_SUPPLIER';
export const stockMovementTypes: StockMovementType[] = ['INBOUND', 'OUTBOUND', 'RESERVE', 'RELEASE', 'COMMIT', 'ADJUST', 'TRANSFER', 'RETURN', 'DEFECT', 'WRITE_OFF', 'RETURN_TO_SUPPLIER'];

export interface AdminStockListParams {
  page: number;
  limit: number;
  shopId?: string;
  /** Bitta mahsulot (admin mahsulot kartasidagi «Qoldiq», FE-12). */
  productId?: string;
  search?: string;
  /** true — faqat faol, false — faqat o‘chirilgan omborlar; berilmasa hammasi. */
  warehouseActive?: boolean;
  lowOnly?: boolean;
}

export interface AdminMovementListParams {
  page: number;
  limit: number;
  shopId?: string;
  type?: StockMovementType;
  warehouseActive?: boolean;
  dateFrom?: string;
  dateTo?: string;
}

/** Katalog ma’lumoti: katalog javob bermasa yoki variant o‘chirilgan bo‘lsa null. */
export interface AdminVariantInfo {
  variantId: string;
  productName: string | null;
  variantName: string | null;
  sku: string | null;
  catalogMissing: boolean;
}

export interface AdminStockItem extends AdminVariantInfo {
  shopId: string;
  warehouseId: string;
  warehouseName: string;
  warehouseActive: boolean;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  /** BE-16/17: SKU shtrix-kodi va yacheykasi (mahsulot kartasidagi «Qoldiq» — bitta SKU bo'lsa). */
  barcode: string | null;
  cell: string | null;
  /** BE-57: optovikka hali topshirilmagan brak (qoldiqqa kirmaydi); OT-akt topshirilganda kamayadi. */
  defect: number;
}

export interface AdminStockMovement extends AdminVariantInfo {
  id: string;
  shopId: string;
  warehouseName: string;
  warehouseActive: boolean;
  type: string;
  quantity: number;
  onHandAfter: number;
  reservedAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminCatalogWarning {
  shopId: string;
  reason: string;
}

export interface AdminInventoryPage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Katalogi javob bermagan do‘konlar — ularning qatorlari nomsiz. */
  warnings: AdminCatalogWarning[];
  searchTruncated: boolean;
}
