import type { CountLine, InventoryCount } from '../model/inventoryCountTypes';

/**
 * Tasdiqdagi qoldiq tuzatishi (taklif §5–§6, docs/api-taklif/fe-75-inventarizatsiya.md): server tasdig‘i ham, server
 * yo‘li yo‘qdagi `POST /admin/inventory/adjust` ham bir xil sabab matni va kalitni ishlatadi — harakatlar jurnalida
 * bir xil yozuv, qoldiq ikki marta o‘zgarmaydi.
 */
export function adjustReason(count: Pick<InventoryCount, 'number'>, line: Pick<CountLine, 'expected' | 'counted'>, comment: string): string {
  return `Inventarizatsiya ${count.number}: sanaldi ${String(line.counted)}, tizimda ${String(line.expected)} — ${comment.trim()}`.slice(0, 500);
}

/** Har qator tuzatishining barqaror kaliti (`idempotencyKey`): qayta urinish qoldiqni ikkinchi marta o‘zgartirmaydi. */
export const adjustKey = (countId: string, variantId: string) => `inventory-count:${countId}:${variantId}`;
