import type { MetricsRow } from '../model/metricsTypes';

/**
 * Operatorlar KPI fayli (OPR-7, BE-79 `GET /admin/metrics/operators/export`) — backend formati aynan:
 * `apps/api-gateway/src/exports/metrics-report.ts` (`operatorKpiTable`) va `report-file.ts` (`reportCsv`):
 * UTF-8 BOM, «;» ajratgich, CRLF (oxirida ham), birinchi qator — ustun nomlari, keyin operatorlar, oxirida «Jami».
 * Sonlar xom: butun — o'zicha, kasr — vergul bilan («4,5»); yo'q — bo'sh katak. Matn kataklari formula sifatida
 * ochilmasin — `csvCell` (backend `libs/common/src/files/csv.ts`).
 *
 * Nazoratchi uchun fayl hozir brauzerda shu funksiya bilan tuziladi (server eksporti faqat ADMIN/SUPERADMIN).
 * Taklif `GET /supervisor/metrics/operators/export` (docs/api-taklif/fe-54-nazoratchi-hisobot.md) backendga qo'shilgach,
 * nazoratchi ham server faylini oladi (auditga yoziladi) va bu funksiya faqat testlarda qoladi.
 */

/** Ustunlar tartibi va nomlari — backend `operatorKpiTable` bilan bir xil. */
export const OPERATOR_KPI_COLUMNS = [
  'Operator ID si',
  'Operator',
  'Urinishlar',
  'Ishlagan yaroqli lidlar',
  'Tasdiqlangan',
  'Sotuv (mijoz oldi)',
  'Rad etilgan',
  'Tasdiq, %',
  'Sotilish, %',
  'Birinchi qo‘ng‘iroq (median), daq',
  'Upsell, %',
  'Upsell bonusi, so‘m',
  'Upsell bonusi, dona',
] as const;

/** Son ustunlari: ID va ism — matn, qolgani son (backend `numeric: true`). */
const TEXT_COLUMNS = 2;

/** Operator kesimi ko'rsatkichlari (backend `OPERATOR` ro'yxati) — fayldagi tartibda. */
const METRICS = ['attempts', 'worked', 'confirmed', 'delivered', 'refused', 'approveRate', 'saleRate', 'firstCallMedianMinutes'] as const;

/** Operatorning upsell ko'rsatkichlari (backend: operator «Mening statistikam» bilan bir RPC). */
export interface OperatorKpiUpsell {
  upsellRate: number | null;
  upsellBonus: number;
  upsellBonusCount: number;
}

type Cell = string | number | null;

export interface OperatorKpiInput {
  from: string;
  to: string;
  /** `groupBy=OPERATOR` qatorlari (davrda ishlagan operatorlar) — `name` bo'lmasa `#ID`. */
  rows: readonly MetricsRow[];
  totals: MetricsRow;
  /**
   * Upsell ma'lumoti (admin server faylida bor). `null` — ma'lumot yo'q (nazoratchi): upsell kataklari va jamidagi
   * yig'indilar bo'sh qoladi — taxminiy nol yozilmaydi.
   */
  upsell: ReadonlyMap<string, OperatorKpiUpsell> | null;
}

// Formula belgisi (`= + - @`) bo'lak boshida: katak boshi yoki vergul, «;», tab, CR, LF dan keyin (backend bilan bir xil).
const FORMULA_START = /(^|[,;\t\r\n])([ \t"]*)(?=[=+\-@])/g;

/** Matn katagi (backend `csvCell`): formula belgisi oldiga «'», «;», qo'shtirnoq yoki qator ko'chishi — qo'shtirnoqda. */
export function csvCell(value: string): string {
  let text = value.replace(FORMULA_START, "$1$2'");
  if (/^[\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Son: butun — o'zicha, kasr — vergul bilan (o'zbek/rus Excel; nuqta bilan sana bo'lib ochilardi). */
function numberText(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
}

function cellText(value: Cell, numeric: boolean): string {
  if (value === null || value === undefined) return '';
  if (numeric && typeof value === 'number') return numberText(value);
  return csvCell(String(value));
}

const metricCells = (row: MetricsRow): Cell[] => METRICS.map((key) => row[key] ?? null);

/** Fayl nomi — backend `Content-Disposition` dagi bilan bir xil: `operatorlar-kpi_2027-01-08_2027-01-14.csv`. */
export const operatorKpiFileName = (from: string, to: string) => `operatorlar-kpi_${from}_${to}.csv`;

/** Jadval (qatorlar va jami) — backend `operatorKpiTable`. */
export function operatorKpiTable({ rows, totals, upsell }: OperatorKpiInput): { rows: Cell[][]; total: Cell[] } {
  const body = rows.map((row) => {
    const key = String(row.key);
    const item = upsell?.get(key);
    return [key, row.name || `#${key}`, ...metricCells(row), item?.upsellRate ?? null, item?.upsellBonus ?? null, item?.upsellBonusCount ?? null];
  });
  const sum = (field: 'upsellBonus' | 'upsellBonusCount') => (upsell ? rows.reduce((total, row) => total + (upsell.get(String(row.key))?.[field] ?? 0), 0) : null);
  // Jami upsell foizi operator foizlaridan chiqarilmaydi (maxrajlar har xil) — bo'sh.
  return { rows: body, total: ['Jami', '', ...metricCells(totals), null, sum('upsellBonus'), sum('upsellBonusCount')] };
}

/** CSV matni (BOM bilan) va fayl nomi. */
export function operatorKpiCsv(input: OperatorKpiInput): { fileName: string; csv: string } {
  const table = operatorKpiTable(input);
  const line = (cells: readonly Cell[]) => cells.map((cell, index) => cellText(cell, index >= TEXT_COLUMNS)).join(';');
  const lines = [OPERATOR_KPI_COLUMNS.map((title) => csvCell(title)).join(';'), ...table.rows.map(line), line(table.total)];
  return { fileName: operatorKpiFileName(input.from, input.to), csv: `\uFEFF${lines.join('\r\n')}\r\n` };
}
