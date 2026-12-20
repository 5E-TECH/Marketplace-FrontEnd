import type { LegalDocument } from '../../sellerAuth/api/sellerAuthApi';
import type {
  LegalPublishEntry,
  LegalSection,
  LegalSummaryItem,
  LegalType,
  LegalVersionInfo,
  PublishLegalInput,
  VersionRow,
} from '../model/legalTypes';

/**
 * Ofertalar (FE-49) qoidalari — sof funksiyalar. Backend cheklovlari `PublishLegalDocumentDto` dan (be908a7):
 * versiya `^\d{1,3}(\.\d{1,3}){0,2}$`, xulosa 20 tagacha (atama ≤ 100, matn ≤ 1000), bo'limlar 100 tagacha
 * (id ≤ 40, sarlavha ≤ 300, matn ≤ 50 000). Ekran qo'shimcha talab qiladi: matnsiz va xulosasiz versiya e'lon
 * qilinmaydi (dizayn holati 2), versiya avvalgilaridan katta, belgilangan vaqt — kelajakda.
 */
export const VERSION_RE = /^\d{1,3}(\.\d{1,3}){0,2}$/;

export const LEGAL_LIMITS = {
  summaryItems: 20,
  term: 100,
  text: 1000,
  sections: 100,
  sectionId: 40,
  title: 300,
  body: 50_000,
} as const;

const parts = (version: string) => version.split('.').map((part) => Number(part) || 0);

/** `1.10` > `1.9`; yetishmagan qism — 0 (`1` = `1.0`). */
export function compareVersions(a: string, b: string): number {
  const left = parts(a);
  const right = parts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function maxVersion(versions: readonly string[]): string | null {
  return versions.reduce<string | null>((best, version) => (best === null || compareVersions(version, best) > 0 ? version : best), null);
}

/** Taklif qilinadigan keyingi versiya: `1.0` → `1.1`, `1.9` → `1.10`, `2.0.1` → `2.1`, `1.999` → `2.0`. */
export function nextVersion(versions: readonly string[]): string {
  const top = maxVersion(versions);
  if (!top) return '1.0';
  const [major = 1, minor = 0] = parts(top);
  return minor >= 999 ? `${major + 1}.0` : `${major}.${minor + 1}`;
}

/** Audit `entityId` — `affiliate-offer@1.1`. */
export function parseLegalEntityId(entityId: string): { type: string; version: string } | null {
  const at = entityId.lastIndexOf('@');
  if (at <= 0 || at === entityId.length - 1) return null;
  return { type: entityId.slice(0, at), version: entityId.slice(at + 1) };
}

/** Toshkent sanasi va vaqti (`2026-12-21`, `09:00`) → ISO (UTC). */
export const tashkentInstant = (date: string, time: string) => new Date(`${date}T${time}:00+05:00`).toISOString();

// ── Qoralama ────────────────────────────────────────────────────────────────

export interface DraftSummaryRow {
  key: string;
  term: string;
  text: string;
}

export interface DraftSection {
  key: string;
  /** Joriy matndan ko'chirilgan bo'limning `id` si; yangisi — e'londa beriladi. */
  id: string | null;
  title: string;
  body: string;
}

/** Superadmin qoralamasi — faqat shu brauzerda (serverda qoralama yo'q). */
export interface LegalDraft {
  type: LegalType;
  version: string;
  later: boolean;
  /** Toshkent sanasi `YYYY-MM-DD` va vaqti `HH:mm` (belgilangan vaqtda). */
  date: string | null;
  time: string | null;
  summary: DraftSummaryRow[];
  sections: DraftSection[];
  openedAt: string;
  savedAt: string | null;
}

let keySeed = 0;
export const draftKey = (prefix: string) => {
  keySeed += 1;
  return `${prefix}${keySeed.toString(36)}`;
};

/** Yangi qoralama — joriy matndan nusxa (tuzatish odatda joriy matn ustida), versiya — keyingisi. */
export function draftFromDocument(type: LegalType, document: LegalDocument | undefined, known: readonly string[], now: number): LegalDraft {
  return {
    type,
    version: nextVersion(known),
    later: false,
    date: null,
    time: null,
    summary: (document?.summary ?? []).map((item) => ({ key: draftKey('m'), term: item.term, text: item.text })),
    sections: (document?.sections ?? []).map((section) => ({ key: draftKey('b'), id: section.id, title: section.title, body: section.body })),
    openedAt: new Date(now).toISOString(),
    savedAt: null,
  };
}

export type FieldError = 'required' | 'long';

export interface DraftErrors {
  version?: 'required' | 'format' | 'taken' | 'lower';
  when?: 'required' | 'past';
  summary?: 'empty' | 'tooMany';
  sections?: 'empty' | 'tooMany';
  summaryRows: Record<string, { term?: FieldError; text?: FieldError }>;
  sectionRows: Record<string, { title?: FieldError; body?: FieldError }>;
}

const check = (value: string, max: number): FieldError | undefined => (!value.trim() ? 'required' : value.length > max ? 'long' : undefined);

/** Belgilangan vaqt (ISO) yoki null — darhol. */
export function draftEffectiveAt(draft: Pick<LegalDraft, 'later' | 'date' | 'time'>): string | null {
  return draft.later && draft.date && draft.time ? tashkentInstant(draft.date, draft.time) : null;
}

/**
 * `known` — serverda bor versiyalar (joriy, audit, ro'yxat): takror — «allaqachon e'lon qilingan» (server ham 409),
 * kichigi — «avvalgisidan katta bo'lsin». `now` — oyna ochilgan payt.
 */
export function validateDraft(draft: LegalDraft, known: readonly string[], now: number): DraftErrors {
  const errors: DraftErrors = { summaryRows: {}, sectionRows: {} };
  const version = draft.version.trim();
  const top = maxVersion(known);
  if (!version) errors.version = 'required';
  else if (!VERSION_RE.test(version)) errors.version = 'format';
  else if (known.includes(version)) errors.version = 'taken';
  else if (top && compareVersions(version, top) <= 0) errors.version = 'lower';

  if (draft.later) {
    const at = draftEffectiveAt(draft);
    if (!at) errors.when = 'required';
    else if (Date.parse(at) <= now) errors.when = 'past';
  }

  if (!draft.summary.length) errors.summary = 'empty';
  else if (draft.summary.length > LEGAL_LIMITS.summaryItems) errors.summary = 'tooMany';
  for (const row of draft.summary) {
    const term = check(row.term, LEGAL_LIMITS.term);
    const text = check(row.text, LEGAL_LIMITS.text);
    if (term || text) errors.summaryRows[row.key] = { ...(term ? { term } : {}), ...(text ? { text } : {}) };
  }

  if (!draft.sections.length) errors.sections = 'empty';
  else if (draft.sections.length > LEGAL_LIMITS.sections) errors.sections = 'tooMany';
  for (const row of draft.sections) {
    const title = check(row.title, LEGAL_LIMITS.title);
    const body = check(row.body, LEGAL_LIMITS.body);
    if (title || body) errors.sectionRows[row.key] = { ...(title ? { title } : {}), ...(body ? { body } : {}) };
  }
  return errors;
}

export function draftErrorCount(errors: DraftErrors): number {
  const rowCount = (rows: Record<string, object>) => Object.values(rows).reduce((sum, row) => sum + Object.keys(row).length, 0);
  return (errors.version ? 1 : 0) + (errors.when ? 1 : 0) + (errors.summary ? 1 : 0) + (errors.sections ? 1 : 0)
    + rowCount(errors.summaryRows) + rowCount(errors.sectionRows);
}

/** Bo'lim `id` lari: ko'chirilgani saqlanadi (takrorlanmasa), yangisiga `s<N>`. */
function sectionIds(sections: readonly DraftSection[]): string[] {
  const used = new Set<string>();
  const ids = sections.map((section) => {
    const id = section.id && section.id.length <= LEGAL_LIMITS.sectionId && !used.has(section.id) ? section.id : null;
    if (id) used.add(id);
    return id;
  });
  let counter = 1;
  return ids.map((id) => {
    if (id) return id;
    while (used.has(`s${counter}`)) counter += 1;
    const next = `s${counter}`;
    used.add(next);
    return next;
  });
}

/** Qoralama → `PublishLegalDocumentDto`: darhol bo'lsa `effectiveAt` yuborilmaydi (backend — e'lon paytidan). */
export function toPublishInput(draft: LegalDraft): PublishLegalInput {
  const ids = sectionIds(draft.sections);
  const effectiveAt = draftEffectiveAt(draft);
  return {
    version: draft.version.trim(),
    ...(effectiveAt ? { effectiveAt } : {}),
    summary: draft.summary.map((row) => ({ term: row.term.trim(), text: row.text.trim() })),
    sections: draft.sections.map((row, index) => ({ id: ids[index], title: row.title.trim(), body: row.body.trim() })),
  };
}

/** Qoralama → hujjat ko'rinishi (oldindan ko'rish — sotuvchi ko'radigan oyna). */
export function draftAsDocument(draft: LegalDraft): LegalDocument {
  const input = toPublishInput(draft);
  return { type: draft.type, version: input.version, effectiveAt: input.effectiveAt ?? null, summary: input.summary, sections: input.sections };
}

// ── Xulosa va matn farqi ────────────────────────────────────────────────────

export type ChangeKind = 'NEW' | 'CHANGED' | 'SAME';

const norm = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('uz');

/** Xulosa bandi oldingi versiyaga nisbatan: atama yo'q — «Yangi», matni boshqa — «O‘zgardi». */
export function summaryKind(item: Pick<LegalSummaryItem, 'term' | 'text'>, previous: readonly LegalSummaryItem[]): ChangeKind {
  const match = previous.find((row) => norm(row.term) === norm(item.term));
  if (!match) return 'NEW';
  return norm(match.text) === norm(item.text) ? 'SAME' : 'CHANGED';
}

export interface SectionDiff {
  key: string;
  title: string;
  kind: ChangeKind | 'REMOVED';
  left: string | null;
  right: string | null;
}

/** Ikki versiya bo'limlari (sarlavha bo'yicha): o'ng tomondagi tartibda, olib tashlanganlari oxirida. */
export function diffSections(left: readonly LegalSection[], right: readonly LegalSection[]): SectionDiff[] {
  const rows: SectionDiff[] = right.map((section) => {
    const match = left.find((item) => norm(item.title) === norm(section.title));
    const kind: ChangeKind = !match ? 'NEW' : norm(match.body) === norm(section.body) ? 'SAME' : 'CHANGED';
    return { key: `r:${section.id}`, title: section.title, kind, left: match?.body ?? null, right: section.body };
  });
  for (const section of left) {
    if (!right.some((item) => norm(item.title) === norm(section.title))) {
      rows.push({ key: `l:${section.id}`, title: section.title, kind: 'REMOVED', left: section.body, right: null });
    }
  }
  return rows;
}

// ── Versiyalar ──────────────────────────────────────────────────────────────

interface Candidate {
  version: string;
  publishedAt: string | null;
  publishedBy: string | null;
  start: string | null;
  previous: string | null;
  acceptedCount: number | null;
  text: VersionRow['text'];
}

const time = (value: string | null) => (value ? Date.parse(value) : Number.NEGATIVE_INFINITY);

/**
 * «Versiyalar»: versiyalar ro'yxati (taklif) bo'lsa — undan; yo'q bo'lsa — audit `legal.document.publish` yozuvlari va
 * joriy hujjatdan. Holat: joriy versiya — «Amalda» (matnsiz — «Matn e'lon qilinmagan»), kuchga kirish vaqti kelajakda —
 * «E'lon qilinadi», qolgani — «Eskirgan». Tartib — kuchga kirish vaqti bo'yicha (yangisi tepada).
 */
export function buildVersionRows(input: {
  current: LegalDocument | null;
  entries: readonly LegalPublishEntry[];
  versions: readonly LegalVersionInfo[] | null;
  now: number;
}): VersionRow[] {
  const { current, entries, versions, now } = input;
  const candidates: Candidate[] = versions
    ? versions.map((item) => ({
      version: item.version,
      publishedAt: item.createdAt,
      publishedBy: item.createdBy?.name ?? null,
      start: item.effectiveAt ?? (item.sections.length ? item.createdAt : null),
      previous: null,
      acceptedCount: item.acceptedCount,
      text: { summary: item.summary, sections: item.sections },
    }))
    : entries.map((entry) => ({
      version: entry.version,
      publishedAt: entry.publishedAt,
      publishedBy: entry.actorName,
      start: entry.effectiveAt ?? entry.publishedAt,
      previous: entry.fromVersion,
      acceptedCount: null,
      text: null,
    }));
  if (current && !candidates.some((item) => item.version === current.version)) {
    candidates.push({ version: current.version, publishedAt: null, publishedBy: null, start: current.effectiveAt, previous: null, acceptedCount: null, text: null });
  }
  if (current) {
    const own = candidates.find((item) => item.version === current.version);
    if (own) {
      own.text = { summary: current.summary, sections: current.sections };
      // Joriy versiya — server aytgan kuchga kirish vaqti (sanasiz e'londa — e'lon vaqti).
      own.start = current.effectiveAt ?? own.start;
    }
  }
  candidates.sort((a, b) => time(b.start) - time(a.start) || time(b.publishedAt) - time(a.publishedAt) || compareVersions(b.version, a.version));

  const rows: VersionRow[] = candidates.map((item) => {
    const status: VersionRow['status'] = current && item.version === current.version
      ? (current.sections.length ? 'CURRENT' : 'NO_TEXT')
      : item.start && Date.parse(item.start) > now ? 'SCHEDULED' : 'OUTDATED';
    return { version: item.version, status, publishedAt: item.publishedAt, publishedBy: item.publishedBy, from: item.start, to: null, previous: item.previous, acceptedCount: item.acceptedCount, text: item.text };
  });
  // Oldingi versiya va «gacha»: kuchga kirgan qatorlar ketma-ketligida keyingi (yangiroq) qatorning boshlanishi.
  const effective = rows.filter((row) => row.status !== 'SCHEDULED');
  effective.forEach((row, index) => {
    if (row.status === 'OUTDATED' && index > 0) row.to = effective[index - 1].from;
  });
  rows.forEach((row, index) => {
    if (!row.previous) row.previous = rows[index + 1]?.version ?? null;
  });
  return rows;
}

/**
 * Rejalashtirilgan (kuchga kirishi kelajakda) eng yaqin versiya.
 * Bir vaqtga bir nechta e'lon bo'lsa — eng so'nggi e'lon qilingani (u avvalgisini almashtiradi);
 * qatorlar boshlanish, keyin e'lon vaqti bo'yicha kamayish tartibida, shuning uchun shu vaqtdagi birinchisi olinadi.
 */
export function scheduledRow(rows: readonly VersionRow[]): VersionRow | null {
  const scheduled = rows.filter((row) => row.status === 'SCHEDULED');
  if (!scheduled.length) return null;
  const nearest = time(scheduled[scheduled.length - 1].from);
  return scheduled.find((row) => time(row.from) === nearest) ?? null;
}

/** Serverda bor versiyalar (qoralama raqami shular bilan solishtiriladi). */
export const knownVersions = (rows: readonly VersionRow[]) => rows.map((row) => row.version);
