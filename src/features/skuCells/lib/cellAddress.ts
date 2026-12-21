/**
 * Yacheyka manzili (OMB-2, ombor-yacheykalar): zona harfi — javon raqami (2 xona) — qavat, masalan «B-02-1» =
 * B zona · 2-javon · 1-qavat. Qavatlar pastdan yuqoriga sanaladi. Backend (BE-17) qabulda istalgan
 * `^[A-Za-z0-9][A-Za-z0-9-]{0,31}$` manzilni qabul qiladi — bu shaklga tushmagan manzil ham ko'rsatiladi, faqat
 * zona/javon/qavatga bo'linmaydi.
 */
export interface CellParts {
  zone: string;
  rack: number;
  level: number;
}

const PATTERN = /^([A-Z])-(\d{2})-(\d{1,2})$/;

/** Skaner yoki qo'lda kiritilgan manzil: bo'sh joysiz, katta harf. */
export const normalizeCell = (value: string) => value.replace(/\s+/g, '').toUpperCase();

export function parseCell(code: string): CellParts | null {
  const match = PATTERN.exec(normalizeCell(code));
  if (!match) return null;
  const rack = Number(match[2]);
  const level = Number(match[3]);
  if (rack < 1 || level < 1) return null;
  return { zone: match[1], rack, level };
}

export const cellCode = ({ zone, rack, level }: CellParts) => `${zone}-${String(rack).padStart(2, '0')}-${level}`;

/** Qo'shish oynasi: zona, javon (1–99), qavatlar oralig'i (1–20) — manzillar ro'yxati; noto'g'ri bo'lsa bo'sh. */
export function cellRange(zone: string, rack: number, levelFrom: number, levelTo: number = levelFrom): string[] {
  if (!/^[A-Z]$/.test(zone) || !Number.isInteger(rack) || rack < 1 || rack > 99) return [];
  if (!Number.isInteger(levelFrom) || !Number.isInteger(levelTo) || levelFrom < 1 || levelTo > 20 || levelTo < levelFrom) return [];
  return Array.from({ length: levelTo - levelFrom + 1 }, (_, index) => cellCode({ zone, rack, level: levelFrom + index }));
}

/** Tartib: zona, javon, qavat; shaklga tushmaganlar oxirida (alifbo bo'yicha). */
export function compareCells(a: string, b: string): number {
  const left = parseCell(a);
  const right = parseCell(b);
  if (left && right) return left.zone.localeCompare(right.zone) || left.rack - right.rack || left.level - right.level;
  if (left) return -1;
  if (right) return 1;
  return a.localeCompare(b);
}

export interface RackGroup<T> {
  zone: string;
  rack: number;
  /** Yuqori qavat tepada (xaritada qavatlar pastdan yuqoriga). */
  cells: T[];
}

/** Xarita: har javon — bitta ustun; shaklga tushmagan manzillar xaritaga kirmaydi (jadvalda bor). */
export function groupByRack<T extends { code: string }>(cells: readonly T[]): RackGroup<T>[] {
  const groups = new Map<string, RackGroup<T>>();
  for (const cell of cells) {
    const parts = parseCell(cell.code);
    if (!parts) continue;
    const key = `${parts.zone}-${parts.rack}`;
    const group = groups.get(key) ?? { zone: parts.zone, rack: parts.rack, cells: [] };
    group.cells.push(cell);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => a.zone.localeCompare(b.zone) || a.rack - b.rack)
    .map((group) => ({ ...group, cells: [...group.cells].sort((a, b) => compareCells(b.code, a.code)) }));
}

/** Zonalar ro'yxati (filtr, qo'shish oynasi). */
export const zonesOf = (codes: readonly string[]) => [...new Set(codes.map((code) => parseCell(code)?.zone).filter((zone): zone is string => Boolean(zone)))].sort();
