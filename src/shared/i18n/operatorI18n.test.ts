import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { translations } from './translations';

/**
 * FE-65 (OPR-10, TC2): operator sahifalarida tarjimasiz kalit va qattiq yozilgan o'zbekcha matn qolmasin.
 * Operator sahifalaridan (ish joyi, natija, buyurtma formasi, qo'ng'iroqlar, statistika, profil, karkas) statik
 * importlar bo'yicha modul grafi yig'iladi; undagi har tarjima kaliti ru (va uz) lug'atda o'z matni bilan bo'lishi,
 * ru matni o'zbekchaning nusxasi bo'lmasligi va komponentlarda tarjimasiz o'zbekcha satr qolmasligi tekshiriladi.
 */

const ROOT = resolve(process.cwd(), 'src');

/** Operator kiradigan sahifalar va karkas (routeManifest: OPERATOR_LEAD yo'llari, `/profile`, `/settings`). */
const ENTRIES = [
  'pages/OperatorHomePage/OperatorHomePage.tsx',
  'pages/OperatorCallbacksPage/OperatorCallbacksPage.tsx',
  'pages/OperatorCallsPage/OperatorCallsPage.tsx',
  'pages/OperatorOrdersPage/OperatorOrdersPage.tsx',
  'pages/OperatorShiftPage/OperatorShiftPage.tsx',
  'pages/OperatorStatsPage/OperatorStatsPage.tsx',
  'pages/OperatorEvaluationsPage/OperatorEvaluationsPage.tsx',
  // FE-57: YaTT operator kabineti, arizasi (darvoza) va ro'yxati.
  'pages/OperatorCabinetPage/OperatorCabinetPage.tsx',
  'pages/OperatorApplicationPage/OperatorApplicationPage.tsx',
  'pages/OperatorRegisterPage/OperatorRegisterPage.tsx',
  'pages/ProfilePage/ProfilePage.tsx',
  'pages/SettingsPage/SettingsPage.tsx',
  'layouts/AppShell/AppShell.tsx',
];

/**
 * Operator ko'rmaydigan modullar: marshrut manifesti (hamma sahifa), boshqa rollarning karkas elementlari va
 * nazoratchi ish joyi (`SupervisorDesk` — faqat SUPERVISOR).
 */
const SKIP = [
  /^app\/router\//,
  /^generated\//,
  /^features\/affiliate\//,
  /^features\/adminProducts\//,
  /^features\/categories\//,
  /^features\/staff\/api\//,
  /^features\/sellerProfile\//,
  /^features\/warehouse\//,
  /^features\/supervisor\/ui\//,
  /^pages\/SellerProfilePage\//,
  /^pages\/OperatorHomePage\/SupervisorDesk\.tsx$/,
  /^shared\/i18n\/[A-Za-z]*[Tt]ranslations\.ts$/,
  /^mocks\//,
  /\.test\.tsx?$/,
];

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(join(ROOT, from)), spec);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (/\.(ts|tsx)$/.test(candidate) && existsSync(candidate)) return relative(ROOT, candidate);
  }
  return null;
}

interface Literal {
  value: string;
  /** Satrdan oldingi kod (izohsiz) — `new Error(`, `console.error(` kabi joylarni ajratish uchun. */
  before: string;
}

/** Regex literal boshlanishi mumkin bo'lgan joy: oldingi belgi operator yoki qavs (bo'lish belgisi va JSX yopuvchi `</` emas). */
const REGEX_START = /(?:^|[(,=:[!&|?{};+\-*%>~^]|\breturn|\btypeof)\s*$/;

/** `${` dan keyingi ifoda oxiri (yopuvchi `}` dan keyingi indeks): ichki qavslar, satrlar va shablonlar hisobga olinadi. */
function skipExpression(source: string, start: number): number {
  let depth = 1;
  let j = start;
  while (j < source.length && depth > 0) {
    const c = source[j];
    if (c === '\'' || c === '"') {
      j += 1;
      while (j < source.length && source[j] !== c && source[j] !== '\n') j += source[j] === '\\' ? 2 : 1;
    } else if (c === '`') {
      j = readTemplate(source, j + 1).end;
    } else if (c === '{') {
      depth += 1;
    } else if (c === '}') {
      depth -= 1;
    }
    j += 1;
  }
  return j;
}

/** Shablon matni (`${…}` o'rnida `${}`), ichidagi ifodalar va yopuvchi backtick indeksi. */
function readTemplate(source: string, start: number): { value: string; expressions: string[]; end: number } {
  let value = '';
  const expressions: string[] = [];
  let j = start;
  while (j < source.length && source[j] !== '`') {
    if (source[j] === '\\') {
      value += source[j + 1] ?? '';
      j += 2;
    } else if (source[j] === '$' && source[j + 1] === '{') {
      const end = skipExpression(source, j + 2);
      expressions.push(source.slice(j + 2, end - 1));
      value += '${}';
      j = end;
    } else {
      value += source[j];
      j += 1;
    }
  }
  return { value, expressions, end: j };
}

/** Izohlarsiz kod, satrlar (oddiy va shablon), regex literallar o'tkazib yuboriladi; JSX matnlari. */
function tokenize(source: string) {
  const strings: Literal[] = [];
  const templates: Literal[] = [];
  // Kod bo'laklari massivda, oxirgi 40 belgi alohida: katta faylda butun satrni kesish xotirani to'ldiradi.
  const out: string[] = [];
  let tail = '';
  const emit = (chunk: string) => {
    out.push(chunk);
    tail = (tail + chunk).slice(-40);
  };
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    const next = source[i + 1];
    if (char === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 2;
      continue;
    }
    if (char === '/' && REGEX_START.test(tail.slice(-12))) {
      let j = i + 1;
      let inClass = false;
      while (j < source.length && source[j] !== '\n') {
        const c = source[j];
        if (c === '\\') { j += 2; continue; }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) break;
        j += 1;
      }
      emit(' /re/ ');
      i = j + 1;
      continue;
    }
    if (char === '`') {
      // Shablon: `${…}` ichidagi ifoda alohida tahlil qilinadi (ichidagi kalitlar ham sanaladi), matnda — `${}`.
      const template = readTemplate(source, i + 1);
      templates.push({ value: template.value, before: tail });
      for (const expression of template.expressions) {
        const inner = tokenize(expression);
        strings.push(...inner.strings);
        templates.push(...inner.templates);
      }
      emit(' "" ');
      i = template.end + 1;
      continue;
    }
    if (char === '\'' || char === '"') {
      let j = i + 1;
      let value = '';
      while (j < source.length && source[j] !== char && source[j] !== '\n') {
        if (source[j] === '\\') { value += source[j + 1] ?? ''; j += 2; continue; }
        value += source[j];
        j += 1;
      }
      strings.push({ value, before: tail });
      emit(' "" ');
      i = j + 1;
      continue;
    }
    emit(char);
    i += 1;
  }
  const code = out.join('');
  // JSX matni: teglar orasidagi oddiy so'zlar (kod bo'laklari — operator, qavs, nuqtali vergul bilan — emas).
  const jsxText = [...code.matchAll(/>([^<>{}]*)</g)]
    .map((match) => match[1].trim())
    .filter((text) => /\p{L}{2,}/u.test(text) && !/[;=()&|?:[\]]/.test(text));
  return { code, strings, templates, jsxText };
}

function collectGraph(): Map<string, ReturnType<typeof tokenize>> {
  const seen = new Map<string, ReturnType<typeof tokenize>>();
  const queue = [...ENTRIES];
  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file) || SKIP.some((pattern) => pattern.test(file))) continue;
    const source = readFileSync(join(ROOT, file), 'utf8');
    seen.set(file, tokenize(source));
    for (const match of source.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+'(\.[^']+)'/g)) {
      const target = resolveImport(file, match[1]);
      if (target) queue.push(target);
    }
    for (const match of source.matchAll(/(?:^|\n)\s*import\s+'(\.[^']+)'/g)) {
      const target = resolveImport(file, match[1]);
      if (target) queue.push(target);
    }
  }
  return seen;
}

const uz = translations.uz as Record<string, string>;
const ru = translations.ru as Record<string, string>;
const UZ_KEYS = Object.keys(uz);

/** Ru matni uz bilan bir xil bo'lishi mumkin: raqam, belgi, qisqartma yoki nom (SMS, ID, Click). */
function neutral(value: string): boolean {
  const words = value.replace(/\{[^}]+\}/g, ' ').match(/\p{L}+/gu) ?? [];
  return words.every((word) => /^[A-Z0-9]{1,6}$/.test(word) || NEUTRAL_WORDS.has(word));
}
const NEUTRAL_WORDS = new Set(['Click', 'Payme', 'Uzum', 'Elchi', 'MarketHub', 'Telegram', 'WebRTC', 'Wi', 'Fi', 'min', 'max', 'WhatsApp', 'Google', 'Authenticator', 'Email', 'Instagram', 'Facebook', 'TikTok', 'YouTube']);

/** O'zbekcha matn belgisi: o‘/g‘ harflari yoki tez-tez uchraydigan so'zlar. */
const UZBEK = /([oOgG][‘’ʻ'`])|\b(va|yoki|bilan|uchun|emas|yo‘q|bor|kerak|bo‘lsa|qiling|kiriting|tanlang|bosing|lid|lidlar|daqiqa|soat|kun|bugun|kecha|hafta|oy|jami|holat|natija|operator|mijoz|manzil|tovar|buyurtma|narx|summa|qo‘ng‘iroq|qayta|yangi|ochish|yopish|saqlash|bekor|orqaga|keyingi|tasdiqlash|xato)\b/i;

/**
 * Foydalanuvchiga ko'rinmaydigan matnlar: dasturchi xatolari (`new Error(…)` — server javobi buzilganda format xatosi),
 * konsol yozuvlari. Til nomlari o'z tilida yoziladi («O‘zbekcha», «Русский») — tarjima qilinmaydi.
 */
const DEVELOPER_TEXT = /(?:new \w*Error\(|super\(|console\.\w+\()\s*$/;
const NATIVE_NAMES = new Set(['shared/ui/LanguageSwitcher/languageOptions.ts']);
/** Bazaga yoziladigan matn qolipi (interfeys emas): shikoyat matni har tilda o'zbekcha yoziladi va admin ro'yxati sababni shu qatordan taniydi (FE-47). */
const STORED_TEXT = new Set(['features/complaints/lib/complaintRules.ts']);

const graph = collectGraph();

function usedKeys(): { keys: Set<string>; prefixes: Set<string> } {
  const keys = new Set<string>();
  const prefixes = new Set<string>();
  for (const { strings, templates } of graph.values()) {
    for (const { value } of strings) if (Object.hasOwn(uz, value)) keys.add(value);
    for (const { value } of templates) {
      if (!value.includes('${')) { if (Object.hasOwn(uz, value)) keys.add(value); continue; }
      const prefix = value.slice(0, value.indexOf('${'));
      if (/^[a-zA-Z]+\.[\w.]*$/.test(prefix) && UZ_KEYS.some((key) => key.startsWith(prefix))) prefixes.add(prefix);
    }
  }
  for (const prefix of prefixes) for (const key of UZ_KEYS) if (key.startsWith(prefix)) keys.add(key);
  return { keys, prefixes };
}

describe('FE-65: operator sahifalari rus tilida (TC2 — tarjimasiz kalit 0)', () => {
  const { keys } = usedKeys();

  it('operator grafi yig‘ildi (sahifalar va karkas)', () => {
    for (const entry of ENTRIES) expect(graph.has(entry), entry).toBe(true);
    expect(graph.size).toBeGreaterThan(40);
    expect(keys.size).toBeGreaterThan(300);
  });

  it('har kalitning ru matni bor va bo‘sh emas', () => {
    const missing = [...keys].filter((key) => !Object.hasOwn(ru, key) || !ru[key].trim());
    expect(missing).toEqual([]);
  });

  it('ru matni o‘zbekchaning nusxasi emas va o‘zbekcha so‘z qolmagan', () => {
    const copies = [...keys].filter((key) => Object.hasOwn(ru, key) && ru[key] === uz[key] && !neutral(uz[key]));
    const uzbekInRu = [...keys].filter((key) => Object.hasOwn(ru, key) && /\p{Script=Latin}/u.test(ru[key]) && UZBEK.test(ru[key].replace(/\{[^}]+\}/g, '')));
    expect(copies).toEqual([]);
    expect(uzbekInRu).toEqual([]);
  });

  it('komponentlarda tarjimasiz o‘zbekcha satr yo‘q', () => {
    const hardcoded: string[] = [];
    for (const [file, { strings, templates, jsxText }] of graph) {
      if (NATIVE_NAMES.has(file) || STORED_TEXT.has(file)) continue;
      const literals = [...strings, ...templates.map((item) => ({ ...item, value: item.value.replace(/\$\{[^}]*\}/g, ' ') }))]
        .filter(({ before }) => !DEVELOPER_TEXT.test(before))
        .map(({ value }) => value);
      for (const value of [...literals, ...jsxText]) {
        const text = value.trim();
        if (Object.hasOwn(uz, text) || /^[./]/.test(text) || (!/\s/.test(text) && !/[‘’ʻ]/.test(text))) continue;
        if (UZBEK.test(text) && /\p{L}{3,}/u.test(text)) hardcoded.push(`${file}: ${text.slice(0, 90)}`);
      }
    }
    expect(hardcoded).toEqual([]);
  });
});
