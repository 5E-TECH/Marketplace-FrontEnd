import { addDays, seeded, tashkentDate } from '../utils';

/**
 * Elchi sverkasi (FE-19) namunasi — dizayn `moliya-sverka` raqamlari bugungi kunga nisbatan: T — bugun (kutilmoqda),
 * T−1 — farq bor (L-1049, −4 000; kun jami 3 303 000 / 504 000 / 80 000 / 2 719 000), T−2 — mos (2 451 000),
 * T−3 — hal qilingan farq, undan oldingi kunlar — mos. Ssenariylar (`mockReconScenario` cookie): `partial`, `late`,
 * `mixed` (BE-25 aralash kun: o'tkazmaga kirmagan + farq + kechikkan), `many` (125 posilkali kun), `empty`;
 * tekshiruv (`mockElchiCheck`): `running`, `none`, `failed`, `truncated`, `unread`, `clean`.
 * Kun tarkibi BE-25 (14-tur) kabi: `notIncluded` — Elchi o'tkazmasiga kirmagan yetkazilgan posilka (`awaiting-<id>`).
 */

export type MockMatch = 'MATCHED' | 'PARTIAL' | 'MISMATCH' | 'PENDING';

export interface MockResolution {
  comment: string;
  by: string;
  byName: string;
  at: string;
}

export interface MockRemittance {
  /** `remittance_item.id` — tartib: farqlilar birinchi, keyin id kamayishi. */
  id: string;
  /** O'tkazma kelgan kun (Toshkent). */
  day: string;
  receivedAt: string;
  orderId: string;
  shipmentId: string;
  productName: string;
  deliveryMode: 'CENTER' | 'DOOR';
  weightGrams: number;
  kind: 'DELIVERED' | 'REFUSED';
  finishedAt: string;
  elchiStatus: string;
  // Elchi hisobi
  collected: number;
  elchiFee: number | null;
  refusalFee: number | null;
  marketPaid: number | null;
  // Tizim hisobi (buyurtmaga muhrlangan narx va tarif); buyurtma fakti yo'q bo'lsa — null (backend kabi)
  sysCollected: number | null;
  sysFee: number | null;
  sysRefusal: number | null;
  /** Yetkazilgan — kutilgan o'tkazma; rad etilgan — kutilgan rad to'lovi (BE-22 `expected_amount`). */
  expected: number;
  match: MockMatch;
  resolution: MockResolution | null;
  /** BE-25: o'tkazma kuniga qo'shilgan, Elchi o'tkazmasiga kirmagan yetkazilgan posilka — Elchi ustunlari yo'q. */
  notIncluded?: boolean;
  /** Kechikkan — `markLate` (backend qoidasi) qo'yadi. */
  lateDays?: number;
}

export interface MockAwaitingDay {
  day: string;
  finishedOn: string;
  missed: boolean;
  items: MockRemittance[];
}

export interface MockCheckItem {
  id: string;
  runId: string;
  orderId: string;
  shipmentId: string;
  productName: string;
  state: 'DIFF' | 'FAILED';
  reasons: string[];
  orderStatus: string;
  elchiStatus: string | null;
  codAmount: number;
  elchiCollected: number | null;
  elchiFee: number | null;
  elchiMarketPaid: number | null;
  elchiExtraCost: number | null;
  recordedCollected: number | null;
  recordedFee: number | null;
  recordedMarketPaid: number | null;
  recordedRefusalFee: number | null;
  error: string | null;
  resolution: (MockResolution & { carried: boolean }) | null;
}

export interface MockCheckRun {
  id: string;
  date: string;
  trigger: 'CRON' | 'MANUAL';
  startedAt: string;
  finishedAt: string | null;
  checked: number;
  matched: number;
  failed: number;
  truncated: boolean;
  error: string | null;
  alertedAt: string | null;
}

export interface MockReconciliation {
  remittances: MockRemittance[];
  awaiting: MockAwaitingDay[];
  runs: MockCheckRun[];
  checkItems: MockCheckItem[];
  /** «Hozir tekshirish» bosilgan vaqt: 2 s davomida tekshiruv «ishlamoqda». */
  manualStartedAt: number | null;
}

export const FINANCE_USER = { id: 'U-0006', name: 'Gulnora Saidova' };

/** Toshkent vaqti → ISO: `at('2027-01-13', '16:05')`. */
export const at = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:00`).toISOString();

const QUL = 'Simsiz quloqchinlar';
const TERMOS = 'Bolalar termos shishasi';

type Parcel = [order: string, product: string, mode: 'CENTER' | 'DOOR' | 'REFUSED', collected: number];

/** Yetkazilgan: tarif markazgacha 40 000, eshikkacha 60 000; rad — 20 000. Elchi hisobi tizimnikiga teng (mos). */
function parcel(day: string, id: number, [order, product, mode, collected]: Parcel, finishedOn: string, clock: string, receivedClock = '16:05'): MockRemittance {
  const refused = mode === 'REFUSED';
  const fee = refused ? null : mode === 'DOOR' ? 60_000 : 40_000;
  return {
    id: String(id),
    day,
    receivedAt: at(day, receivedClock),
    orderId: order.replace(/^L-/, ''),
    shipmentId: `E-${58_000 + Number(order.replace(/\D/g, ''))}`,
    productName: product,
    deliveryMode: mode === 'DOOR' ? 'DOOR' : 'CENTER',
    weightGrams: product === TERMOS ? 450 : 300,
    kind: refused ? 'REFUSED' : 'DELIVERED',
    finishedAt: at(finishedOn, clock),
    elchiStatus: refused ? 'cancelled' : 'paid',
    collected: refused ? 0 : collected,
    elchiFee: fee,
    refusalFee: refused ? 20_000 : null,
    marketPaid: refused ? null : collected - (fee ?? 0),
    sysCollected: refused ? 0 : collected,
    sysFee: fee,
    sysRefusal: refused ? 20_000 : null,
    expected: refused ? 20_000 : collected - (fee ?? 0),
    match: 'MATCHED',
    resolution: null,
  };
}

const CLOCKS = ['09:40', '10:12', '10:55', '11:30', '12:05', '12:44', '13:25', '14:05', '14:50', '15:15', '15:40', '15:55', '16:30', '17:05', '17:40', '18:10'];

/** 13.01 (T−1) — dizayndagi 16 posilka; L-1049 — Elchi 4 000 ortiqcha haq ushlagan (og'irlik xato kiritilgan). */
function diffDay(day: string): MockRemittance[] {
  const finishedOn = addDays(day, -1);
  // Dizayn tartibi (farqli birinchi, keyin id kamayishi bo'yicha) — id lar shu tartibda kamayadi.
  const shown: Parcel[] = [
    ['L-1049', QUL, 'CENTER', 292_000], ['L-1052', TERMOS, 'CENTER', 210_000], ['L-1032', QUL, 'CENTER', 317_000],
    ['L-1058', QUL, 'DOOR', 312_000], ['L-1064', QUL, 'CENTER', 292_000], ['L-1071', QUL, 'CENTER', 292_000],
    ['L-1041', TERMOS, 'CENTER', 210_000], ['L-1029', QUL, 'REFUSED', 0], ['L-1044', QUL, 'REFUSED', 0],
    ['L-1060', QUL, 'CENTER', 292_000], ['L-1035', QUL, 'CENTER', 292_000], ['L-1038', QUL, 'CENTER', 292_000],
    ['L-1046', QUL, 'CENTER', 292_000], ['L-1055', TERMOS, 'CENTER', 210_000], ['L-1033', TERMOS, 'REFUSED', 0],
    ['L-1062', QUL, 'REFUSED', 0],
  ];
  const rows = shown.map((item, index) => parcel(day, 5200 - index, item, finishedOn, CLOCKS[index]));
  const l1049 = rows[0];
  Object.assign(l1049, { elchiFee: 44_000, marketPaid: 248_000, match: 'MISMATCH' as const });
  return rows;
}

/** 12.01 (T−2) — 16 posilka, 2 451 000: 7×252, 3×170, 1×277, 5 rad. */
function matchedDay(day: string, base: number): MockRemittance[] {
  const finishedOn = addDays(day, -1);
  const list: Parcel[] = [
    ['L-1001', QUL, 'CENTER', 292_000], ['L-1002', QUL, 'CENTER', 292_000], ['L-1003', TERMOS, 'CENTER', 210_000],
    ['L-1004', QUL, 'REFUSED', 0], ['L-1005', QUL, 'CENTER', 317_000], ['L-1006', QUL, 'CENTER', 292_000],
    ['L-1007', TERMOS, 'CENTER', 210_000], ['L-1008', QUL, 'REFUSED', 0], ['L-1009', QUL, 'DOOR', 312_000],
    ['L-1010', QUL, 'CENTER', 292_000], ['L-1011', TERMOS, 'REFUSED', 0], ['L-1012', QUL, 'CENTER', 292_000],
    ['L-1013', TERMOS, 'CENTER', 210_000], ['L-1014', QUL, 'REFUSED', 0], ['L-1015', QUL, 'CENTER', 292_000],
    ['L-1016', QUL, 'REFUSED', 0],
  ];
  return list.map((item, index) => parcel(day, base - index, item, finishedOn, CLOCKS[index], '15:50'));
}

/** 11.01 (T−3) — 15 posilka; bitta farq hal qilingan (Elchi eshikkacha tarifini qo'ygan, 20 000). */
function resolvedDay(day: string, base: number): MockRemittance[] {
  const finishedOn = addDays(day, -1);
  const list: Parcel[] = [
    ['L-0981', QUL, 'CENTER', 292_000], ['L-0982', QUL, 'CENTER', 292_000], ['L-0983', TERMOS, 'CENTER', 210_000],
    ['L-0984', QUL, 'REFUSED', 0], ['L-0985', QUL, 'CENTER', 317_000], ['L-0986', QUL, 'CENTER', 292_000],
    ['L-0987', TERMOS, 'CENTER', 210_000], ['L-0988', QUL, 'REFUSED', 0], ['L-0989', QUL, 'CENTER', 292_000],
    ['L-0990', QUL, 'CENTER', 292_000], ['L-0991', QUL, 'CENTER', 292_000], ['L-0992', QUL, 'REFUSED', 0],
    ['L-0993', QUL, 'CENTER', 292_000], ['L-0994', QUL, 'CENTER', 292_000], ['L-0995', QUL, 'CENTER', 292_000],
  ];
  const rows = list.map((item, index) => parcel(day, base - index, item, finishedOn, CLOCKS[index], '16:40'));
  Object.assign(rows[0], {
    elchiFee: 60_000, marketPaid: 232_000, match: 'MISMATCH' as const,
    resolution: { comment: 'Elchi eshikkacha tarifini qo‘ygan, posilka markazgacha edi. Farq keyingi o‘tkazmada qaytariladi.', by: FINANCE_USER.id, byName: FINANCE_USER.name, at: at(addDays(day, 1), '10:15') },
  });
  return rows;
}

/** Oldingi kunlar — mos, 10–17 posilka (sana bo'yicha barqaror). */
function olderDay(day: string, base: number): MockRemittance[] {
  const count = seeded(`recon:${day}`, 10, 17);
  const finishedOn = addDays(day, -1);
  return Array.from({ length: count }, (_, index) => {
    const order = `L-${600 + seeded(day, 0, 280) + index}`;
    const roll = seeded(`${day}:${index}`, 0, 9);
    const item: Parcel = roll < 2 ? [order, QUL, 'REFUSED', 0] : roll < 4 ? [order, TERMOS, 'CENTER', 210_000] : roll < 5 ? [order, QUL, 'DOOR', 312_000] : [order, QUL, 'CENTER', 292_000];
    return parcel(day, base - index, item, finishedOn, CLOCKS[index % CLOCKS.length], '16:20');
  });
}

/** Bugun kutilayotgan o'tkazma: kecha yakunlangan 11 posilka (8 yetkazildi, 3 rad) — 1 899 000. */
function awaitingParcels(day: string): MockRemittance[] {
  const finishedOn = addDays(day, -1);
  const list: Array<[Parcel, string]> = [
    [['L-1086', QUL, 'CENTER', 292_000], '10:12'], [['L-1078', QUL, 'REFUSED', 0], '11:10'], [['L-1097', QUL, 'CENTER', 292_000], '11:30'],
    [['L-1099', QUL, 'CENTER', 292_000], '12:44'], [['L-1081', TERMOS, 'REFUSED', 0], '13:25'], [['L-1108', QUL, 'CENTER', 292_000], '14:05'],
    [['L-1088', QUL, 'CENTER', 317_000], '15:15'], [['L-1104', QUL, 'CENTER', 292_000], '15:40'], [['L-1093', QUL, 'CENTER', 292_000], '15:55'],
    [['L-1110', TERMOS, 'CENTER', 210_000], '16:30'], [['L-1101', QUL, 'REFUSED', 0], '17:05'],
  ];
  return list.map(([item, clock], index) => ({
    ...parcel(day, 6000 + index, item, finishedOn, clock),
    receivedAt: '',
    elchiStatus: item[2] === 'REFUSED' ? 'cancelled' : 'sold',
    marketPaid: null,
    match: 'PENDING' as const,
  }));
}

/**
 * 14.01 o'tkazmasi keldi (partly_paid): 1 600 000 — L-1108 qisman (123 000 / 252 000), L-1110 o'tkazmaga kirmadi
 * (BE-25: kunga `awaiting-1110` qatori bo'lib qo'shiladi, tizim hisobi alohida).
 */
function partialDay(day: string): MockRemittance[] {
  const rows = awaitingParcels(day).map((item, index) => ({
    ...item, id: String(6100 - index), receivedAt: at(day, '16:20'), elchiStatus: item.kind === 'REFUSED' ? 'cancelled' : 'paid',
    marketPaid: item.kind === 'REFUSED' ? null : item.expected, match: 'MATCHED' as const,
  }));
  const l1108 = rows.find((item) => item.orderId === '1108');
  const l1110 = rows.find((item) => item.orderId === '1110');
  if (l1108) Object.assign(l1108, { id: '6200', marketPaid: 123_000, match: 'PARTIAL' as const, elchiStatus: 'partly_paid' });
  // O'tkazmaga kirmagan posilka (`awaiting-1110`) — backend kabi Elchi holati, kelgan vaqti va summalari yo'q (`itemView` da null).
  if (l1110) Object.assign(l1110, { id: '6199', marketPaid: null, match: 'PENDING' as const, notIncluded: true, receivedAt: '' });
  return rows;
}

/**
 * Aralash kun (QA 12-16, BE-25): (a) L-1123 — kecha yetkazilgan, o'tkazmaga kirmagan; (b) L-1121 — Elchi 4 000
 * ortiqcha haq ushlagan (MISMATCH); (c) L-1122 — 4 kun oldin yetkazilgan, qisman to'langan (90 000 / 170 000) —
 * kechikkan; qolgan 4 tasi mos (bittasi rad).
 * Tizim (o'tkazmadagi): 1 316 000 − 220 000 − 20 000 = 1 076 000; kirmagan (1 ta): 292 000 − 40 000 − 0 = 252 000;
 * Elchi: 1 316 000 / 224 000 / 20 000 / 992 000; farq: 0 / +4 000 / 0 / −84 000; ochiq farq −4 000.
 */
function mixedDay(day: string): MockRemittance[] {
  const previous = addDays(day, -1);
  const list: Array<[Parcel, string]> = [
    [['L-1121', QUL, 'CENTER', 292_000], '10:12'], [['L-1122', TERMOS, 'CENTER', 210_000], '11:30'], [['L-1123', QUL, 'CENTER', 292_000], '12:05'],
    [['L-1124', QUL, 'CENTER', 292_000], '12:44'], [['L-1125', TERMOS, 'CENTER', 210_000], '13:25'], [['L-1126', QUL, 'DOOR', 312_000], '14:05'],
    [['L-1127', QUL, 'REFUSED', 0], '15:15'],
  ];
  const rows = list.map(([item, clock], index) => parcel(day, 7100 - index, item, previous, clock, '16:10'));
  const [mismatch, partial, notIncluded] = rows;
  Object.assign(mismatch, { elchiFee: 44_000, marketPaid: 248_000, match: 'MISMATCH' as const });
  Object.assign(partial, { marketPaid: 90_000, match: 'PARTIAL' as const, elchiStatus: 'partly_paid', finishedAt: at(addDays(day, -3), '11:30') });
  Object.assign(notIncluded, { marketPaid: null, match: 'PENDING' as const, notIncluded: true });
  return rows;
}

/** 125 posilkali kun (telefon «Yana 10 ta posilka» — 100 dan oshganda ham `limit` ≤ 100). */
function manyDay(day: string): MockRemittance[] {
  const finishedOn = addDays(day, -1);
  return Array.from({ length: 125 }, (_, index) => parcel(day, 8000 - index, [`L-${2000 + index}`, index % 3 ? QUL : TERMOS, 'CENTER', index % 3 ? 292_000 : 210_000], finishedOn, CLOCKS[index % CLOCKS.length]));
}

/** Toshkent kunlari orasidagi kalendar kunlar. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Backend kechikish qoidasi (BE-25 §5): yetkazilgan; ochiq qisman yoki kutilmoqda (o'tkazmaga kirmagan ham); qoldiq
 * > 0; yakunlanganidan beri 2 kalendar kundan ko'p. Farq (MISMATCH), hal qilingan, mos va rad etilgan — kechikmaydi.
 */
export function markLate(rows: readonly MockRemittance[], today: string): void {
  for (const row of rows) {
    const waiting = row.kind === 'DELIVERED' && !row.resolution && (row.match === 'PARTIAL' || row.match === 'PENDING');
    const remaining = row.expected - (row.marketPaid ?? 0);
    const days = daysBetween(tashkentDate(Date.parse(row.finishedAt)), today);
    row.lateDays = waiting && remaining > 0 && days > 2 ? days : undefined;
  }
}

function checkItems(runId: string, today: string, unread: boolean): MockCheckItem[] {
  const base = {
    runId, elchiCollected: null, elchiFee: null, elchiMarketPaid: null, elchiExtraCost: null,
    recordedCollected: null, recordedFee: null, recordedMarketPaid: null, recordedRefusalFee: null, error: null, resolution: null,
  };
  const items: MockCheckItem[] = [
    {
      ...base, id: '903', orderId: '1097', shipmentId: 'E-59097', productName: QUL, state: 'DIFF', reasons: ['EXTRA_COST'],
      orderStatus: 'DELIVERED', elchiStatus: 'sold', codAmount: 292_000, elchiCollected: 292_000, elchiFee: 40_000, elchiExtraCost: 15_000,
    },
    {
      ...base, id: '902', orderId: '1081', shipmentId: 'E-59081', productName: TERMOS, state: 'DIFF', reasons: ['REFUSAL_FEE'],
      orderStatus: 'RETURNING', elchiStatus: 'cancelled', codAmount: 210_000, elchiExtraCost: 20_000,
    },
    {
      ...base, id: '901', orderId: '1052', shipmentId: 'E-59052', productName: TERMOS, state: 'DIFF', reasons: ['NO_REMITTANCE', 'STATUS'],
      orderStatus: 'DELIVERED', elchiStatus: 'paid', codAmount: 210_000, elchiCollected: 210_000, elchiFee: 40_000, elchiMarketPaid: 170_000, elchiExtraCost: 0,
      resolution: { comment: 'Elchi xabari kelmagan edi — Elchi qayta yubordi, o‘tkazma yozildi.', by: FINANCE_USER.id, byName: FINANCE_USER.name, at: at(today, '11:20'), carried: false },
    },
  ];
  if (unread) {
    items.unshift({
      ...base, id: '904', orderId: '1099', shipmentId: 'E-59099', productName: QUL, state: 'FAILED', reasons: [],
      orderStatus: 'DELIVERED', elchiStatus: null, codAmount: 292_000, error: 'Elchi javob bermadi (timeout)',
    });
  }
  return items;
}

/** Tekshiruv soati: bugun 10:00 (o'tgan bo'lsa), aks holda kecha 10:00. */
function checkDay(now: number): string {
  const today = tashkentDate(now);
  return Date.parse(at(today, '10:00')) <= now ? today : addDays(today, -1);
}

export type ReconScenario = 'partial' | 'late' | 'mixed' | 'many' | 'empty';
export type CheckScenario = 'running' | 'none' | 'failed' | 'truncated' | 'unread' | 'clean';

export function mockReconciliation(scenario: ReconScenario | null = null, check: CheckScenario | null = null, now = Date.now()): MockReconciliation {
  const today = tashkentDate(now);
  const day = (offset: number) => addDays(today, -offset);
  let remittances: MockRemittance[] = [];
  let awaiting: MockAwaitingDay[] = [];

  if (scenario === 'partial') {
    const diff = diffDay(day(1));
    Object.assign(diff[0], { resolution: { comment: 'Elchi bilan gaplashildi: ularning tizimida og‘irlik xato kiritilgan, buyurtmada 0.3 kg. Elchi xatoni tan oldi.', by: FINANCE_USER.id, byName: FINANCE_USER.name, at: at(today, '14:38') } });
    remittances = [...partialDay(today), ...diff, ...matchedDay(day(2), 4000), ...resolvedDay(day(3), 3000)];
  } else if (scenario === 'late') {
    // 16.01: bugun kutilmoqda, kecha o'tkazma kelmadi, 14.01 da qolgan 2 posilka — kechikkan (3 kun).
    remittances = [...partialDay(day(2)), ...diffDay(day(3)).map((item) => ({ ...item, resolution: item.match === 'MISMATCH' ? { comment: 'Elchi xatoni tan oldi.', by: FINANCE_USER.id, byName: FINANCE_USER.name, at: at(day(2), '14:38') } : null }))];
    awaiting = [
      { day: today, finishedOn: day(1), missed: false, items: [] },
      { day: day(1), finishedOn: day(2), missed: true, items: awaitingParcels(day(1)).slice(0, 7) },
    ];
  } else if (scenario === 'mixed') {
    remittances = [...mixedDay(day(1)), ...matchedDay(day(2), 4000), ...resolvedDay(day(3), 3000)];
    awaiting = [{ day: today, finishedOn: day(1), missed: false, items: awaitingParcels(today) }];
  } else if (scenario === 'many') {
    remittances = [...manyDay(day(1)), ...matchedDay(day(2), 4000)];
  } else if (scenario !== 'empty') {
    remittances = [...diffDay(day(1)), ...matchedDay(day(2), 4000), ...resolvedDay(day(3), 3000)];
    for (let offset = 4; offset <= 40; offset += 1) remittances.push(...olderDay(day(offset), 2900 - offset * 40));
    awaiting = [{ day: today, finishedOn: day(1), missed: false, items: awaitingParcels(today) }];
  }

  markLate(remittances, today);
  for (const entry of awaiting) markLate(entry.items, today);

  const runDay = checkDay(now);
  const runs: MockCheckRun[] = [];
  let items: MockCheckItem[] = [];
  if (scenario !== 'empty' && check !== 'none') {
    const completed: MockCheckRun = {
      id: '41', date: runDay, trigger: 'CRON', startedAt: at(runDay, '10:00'), finishedAt: new Date(Date.parse(at(runDay, '10:00')) + 42_000).toISOString(),
      checked: 148, matched: 145, failed: 0, truncated: check === 'truncated', error: null, alertedAt: at(runDay, '10:01'),
    };
    if (check === 'clean') Object.assign(completed, { matched: 148 });
    if (check === 'unread') Object.assign(completed, { checked: 149, failed: 1 });
    runs.push(completed);
    items = check === 'clean' ? [] : checkItems(completed.id, runDay, check === 'unread');
    if (check === 'running') runs.push({ ...completed, id: '42', trigger: 'MANUAL', startedAt: new Date(now - 60_000).toISOString(), finishedAt: null, checked: 0, matched: 0, alertedAt: null, truncated: false });
    if (check === 'failed') {
      const next = addDays(runDay, 1) <= today && Date.parse(at(addDays(runDay, 1), '10:00')) <= now ? addDays(runDay, 1) : runDay;
      runs.push({ ...completed, id: '42', date: next, startedAt: new Date(now - 30 * 60_000).toISOString(), finishedAt: new Date(now - 29 * 60_000).toISOString(), checked: 0, matched: 0, alertedAt: null, error: 'Elchi javob bermadi — tekshiruv to‘xtatildi', truncated: false });
    }
  }
  return { remittances, awaiting, runs, checkItems: items, manualStartedAt: null };
}
