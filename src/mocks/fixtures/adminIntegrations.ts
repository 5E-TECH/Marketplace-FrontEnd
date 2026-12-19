import type {
  AdminShipment,
  AttentionItem,
  CardPayout,
  DlqMessage,
  ElchiWebhook,
  IntegrationChannel,
  IntegrationDelivery,
  IntegrationSummary,
} from '../../features/adminIntegrations/model/integrationTypes';

/**
 * Admin «Integratsiyalar» mock'i (FE-37): admin-elchi-posilkalar va admin-integratsiya-jurnali dizaynidagi namunalar.
 * Vaqtlar «hozirdan N daqiqa oldin» — e2e soati 14.01.2027 14:37 ga qo'yilsa dizayndagi soatlar chiqadi.
 *
 * Ssenariylar (cookie `mockIntegrationScenario`): `default` — 29 posilka Elchi'da, 1 nomuvofiq, navbat bo'sh;
 * `empty` — pilotdan oldin; `down` — Elchi API javob bermayapti, 5 posilka navbatda (vaqt tugadi / 503);
 * `failed` — L-1188 ni Elchi rad etdi (400); `webhooks` — noma'lum posilka webhooki; `legacy` — faqat backend
 * (be908a7) maydonlari: taklif parametrlari 400, xulosa va jurnal 404.
 * Jurnal (cookie `mockJournalScenario`): `retrying` (sukut) | `ok` | `errors` | `failed` | `off`.
 */
export type IntegrationScenario = 'default' | 'empty' | 'down' | 'failed' | 'webhooks' | 'legacy';
export type JournalScenario = 'retrying' | 'ok' | 'errors' | 'failed' | 'off';
export const INTEGRATION_SCENARIOS: readonly IntegrationScenario[] = ['default', 'empty', 'down', 'failed', 'webhooks', 'legacy'];
export const JOURNAL_SCENARIOS: readonly JournalScenario[] = ['retrying', 'ok', 'errors', 'failed', 'off'];

const MINUTE = 60_000;
export const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();
const ahead = (minutes: number) => new Date(Date.now() + minutes * MINUTE).toISOString();

/** Aktlar (BE-19 `T-0228`…): 11.01 14:56, 12.01 15:02, 13.01 15:10 — 14.01 14:37 dan oldin. */
export const MOCK_ACTS = [
  { id: '230', parcelCount: 12, minutes: 1407 },
  { id: '229', parcelCount: 9, minutes: 2855 },
  { id: '228', parcelCount: 11, minutes: 4301 },
] as const;
const ACT = { '228': 4301, '229': 2855, '230': 1407 } as const;

const THERMOS = 'Bolalar termos shishasi';
const EARBUDS = 'Simsiz quloqchinlar';
const KETTLE = 'Elektr choynak';
const SCALE = 'Oshxona tarozisi';

interface Seed {
  id: string;
  name: string;
  product: string;
  region: string;
  district: string;
  cod: number;
  where?: 'CENTER' | 'ADDRESS';
  status: string;
  act?: keyof typeof ACT;
  elchi?: string;
  elchiAgo?: number;
  mismatch?: AdminShipment['mismatch'];
}

const STREET: Record<string, string> = { CENTER: 'Elchi filiali', ADDRESS: 'Mustaqillik ko‘chasi, 12-uy' };

function shipment(seed: Seed, index: number): AdminShipment {
  const where = seed.where ?? 'CENTER';
  const fee = where === 'ADDRESS' ? 50_000 : 30_000;
  const act = seed.act ? { id: seed.act, code: `T-0${seed.act}`, at: ago(ACT[seed.act]) } : null;
  const created = ago((seed.act ? ACT[seed.act] : 60) + 30);
  return {
    id: String(3000 + index),
    salesOrderId: seed.id,
    shopId: '1',
    elchiMarketId: '77',
    shipmentId: seed.act ? String(880000 + Number(seed.id)) : null,
    trackingUrl: seed.act ? `https://elchi.uz/t/${880000 + Number(seed.id)}` : null,
    status: 'PENDING',
    subtotal: seed.cod - fee,
    deliveryFee: fee,
    codAmount: seed.cod,
    orderStatus: seed.status,
    paymentMethod: 'cod',
    buyerName: seed.name,
    deliveryAddress: `${seed.region}, ${seed.district}, ${STREET[where]}`,
    whereDeliver: where,
    createdAt: created,
    updatedAt: seed.elchiAgo !== undefined ? ago(seed.elchiAgo) : created,
    elchiState: seed.act ? 'CREATED' : 'PENDING',
    elchiError: null,
    queue: seed.act ? { status: 'CREATED', attempts: 1, lastError: null, lastErrorCode: null, lastAttemptAt: created, nextAttemptAt: null } : null,
    productName: seed.product,
    productCount: 1,
    regionName: seed.region,
    districtName: seed.district,
    act,
    elchiStatus: seed.elchi ?? null,
    elchiStatusAt: seed.elchiAgo !== undefined ? ago(seed.elchiAgo) : null,
    mismatch: seed.mismatch ?? null,
  };
}

/** Dizayndagi «Elchi’da» jadvali (14.01.2027 14:37). */
const AT_ELCHI_SEEDS: Seed[] = [
  { id: '1081', name: 'Muqaddas', product: THERMOS, region: 'Navoiy viloyati', district: 'Karmana tumani', cod: 210_000, status: 'RETURNING', act: '228', elchi: 'returned_to_market', elchiAgo: 272, mismatch: { kind: 'RETURN_NOT_RECEIVED', since: ago(272) } },
  { id: '1166', name: 'Hilola', product: EARBUDS, region: 'Samarqand viloyati', district: 'Kattaqo‘rg‘on shahri', cod: 292_000, status: 'IN_TRANSIT', act: '230', elchi: 'on the road', elchiAgo: 4 },
  { id: '1171', name: 'Iroda', product: THERMOS, region: 'Buxoro viloyati', district: 'G‘ijduvon tumani', cod: 210_000, status: 'IN_TRANSIT', act: '230', elchi: 'waiting_customer', elchiAgo: 39 },
  { id: '1092', name: 'Gulchehra', product: EARBUDS, region: 'Sirdaryo viloyati', district: 'Guliston shahri', cod: 292_000, status: 'RETURNING', act: '229', elchi: 'cancelled (sent)', elchiAgo: 117 },
  { id: '1149', name: 'Doniyor', product: EARBUDS, region: 'Qashqadaryo viloyati', district: 'Shahrisabz shahri', cod: 317_000, status: 'IN_TRANSIT', act: '230', elchi: 'on the road', elchiAgo: 141 },
  { id: '1177', name: 'Javohir', product: KETTLE, region: 'Toshkent viloyati', district: 'Chirchiq shahri', cod: 368_000, where: 'ADDRESS', status: 'IN_TRANSIT', act: '230', elchi: 'on the road', elchiAgo: 169 },
  { id: '1153', name: 'Sanobar', product: THERMOS, region: 'Andijon viloyati', district: 'Xonobod shahri', cod: 210_000, status: 'HANDED_TO_ELCHI', act: '230', elchi: 'received', elchiAgo: 325 },
  { id: '1144', name: 'Ulug‘bek', product: EARBUDS, region: 'Xorazm viloyati', district: 'Urganch shahri', cod: 292_000, status: 'IN_TRANSIT', act: '229', elchi: 'on the road', elchiAgo: 342 },
  { id: '1126', name: 'Gavhar', product: THERMOS, region: 'Jizzax viloyati', district: 'Zomin tumani', cod: 210_000, status: 'IN_TRANSIT', act: '229', elchi: 'waiting', elchiAgo: 1217 },
  { id: '1115', name: 'Nodirbek', product: EARBUDS, region: 'Surxondaryo viloyati', district: 'Denov tumani', cod: 292_000, status: 'IN_TRANSIT', act: '228', elchi: 'on the road', elchiAgo: 1355 },
];

const MORE_NAMES = ['Shahzoda', 'Bekzod', 'Dilnoza', 'Sardor', 'Malika', 'Farrux', 'Zuhra', 'Anvar', 'Kamola', 'Sherali', 'Nilufar', 'Jasur', 'Mohinur', 'Rustam', 'Laylo', 'Otabek', 'Sevinch', 'Ilhom', 'Munisa'];
const MORE_PLACES = [
  ['Toshkent shahri', 'Yunusobod tumani'], ['Farg‘ona viloyati', 'Marg‘ilon shahri'], ['Namangan viloyati', 'Chust tumani'],
  ['Andijon viloyati', 'Asaka tumani'], ['Samarqand viloyati', 'Urgut tumani'], ['Buxoro viloyati', 'Kogon shahri'],
  ['Qashqadaryo viloyati', 'Qarshi shahri'], ['Xorazm viloyati', 'Xiva shahri'], ['Navoiy viloyati', 'Zarafshon shahri'],
] as const;
const MORE_PRODUCTS = [EARBUDS, THERMOS, KETTLE, SCALE];
const MORE_COD = [292_000, 210_000, 368_000, 266_000];

/** Qolgan 19 ta «Yo‘lda» (jami Elchi’da 29: 27 yo‘lda, 2 qaytmoqda). */
const MORE_AT_ELCHI: Seed[] = MORE_NAMES.map((name, index) => {
  const [region, district] = MORE_PLACES[index % MORE_PLACES.length];
  return {
    id: String(1100 + index), name, product: MORE_PRODUCTS[index % 4], region, district, cod: MORE_COD[index % 4],
    where: index % 5 === 2 ? 'ADDRESS' : 'CENTER', status: index % 6 === 0 ? 'HANDED_TO_ELCHI' : 'IN_TRANSIT',
    act: index % 3 === 0 ? '228' : index % 3 === 1 ? '229' : '230', elchi: index % 6 === 0 ? 'received' : 'on the road', elchiAgo: 1400 + index * 37,
  };
});

/** Yetkazilganlar — 19 ta (bugun 11 tasi). */
const DELIVERED: Seed[] = [
  { id: '1183', name: 'Mohira', product: EARBUDS, region: 'Toshkent shahri', district: 'Mirobod tumani', cod: 292_000, status: 'DELIVERED', act: '229', elchi: 'sold', elchiAgo: 55 },
  { id: '1157', name: 'Sarvinoz', product: EARBUDS, region: 'Qashqadaryo viloyati', district: 'Kitob tumani', cod: 317_000, status: 'DELIVERED', act: '229', elchi: 'sold', elchiAgo: 92 },
  ...['Aziza', 'Behruz', 'Charos', 'Diyor', 'Elyor', 'Fotima', 'Gulnoza', 'Hasan', 'Iqbol', 'Jahongir', 'Komil', 'Lobar', 'Mansur', 'Nasiba', 'Oydin', 'Pulat', 'Qodir'].map((name, index): Seed => {
    const [region, district] = MORE_PLACES[(index + 4) % MORE_PLACES.length];
    return { id: String(1040 + index), name, product: MORE_PRODUCTS[index % 4], region, district, cod: MORE_COD[index % 4], status: 'DELIVERED', act: index % 2 ? '228' : '229', elchi: 'sold', elchiAgo: index < 9 ? 100 + index * 31 : 1600 + index * 40 };
  }),
];

/** Navbat (yaratilmagan): «Elchi API ishlamayapti» (5 ta) va «Yaratish xatosi» (L-1188). */
const QUEUE_SEEDS: Array<Seed & { code: string; error: string; attempts: number }> = [
  { id: '1188', name: 'Otabek', product: SCALE, region: 'Toshkent shahri', district: 'Chilonzor tumani', cod: 266_000, where: 'ADDRESS', status: 'PACKED', code: 'TIMEOUT', error: 'vaqt tugadi (15 s)', attempts: 3 },
  { id: '1189', name: 'Oybek', product: EARBUDS, region: 'Andijon viloyati', district: 'Asaka tumani', cod: 292_000, status: 'PACKED', code: 'TIMEOUT', error: 'vaqt tugadi (15 s)', attempts: 3 },
  { id: '1191', name: 'Jamshid', product: KETTLE, region: 'Qashqadaryo viloyati', district: 'Qarshi shahri', cod: 368_000, where: 'ADDRESS', status: 'PICKING', code: '503', error: 'Service Unavailable', attempts: 3 },
  { id: '1192', name: 'Madina', product: EARBUDS, region: 'Farg‘ona viloyati', district: 'Quvasoy shahri', cod: 292_000, status: 'CONFIRMED', code: '500', error: 'Internal Server Error', attempts: 2 },
  { id: '1193', name: 'Kamila', product: SCALE, region: 'Namangan viloyati', district: 'Chust tumani', cod: 251_000, status: 'CONFIRMED', code: 'TIMEOUT', error: 'vaqt tugadi (15 s)', attempts: 3 },
];

/** Elchi rad etgan so'rov matni — backend `elchi_error` = «SABAB: xabar» (`elchi.parcel.failed`: ELCHI_REJECTED | INVALID_EVENT). */
export const ELCHI_REJECT_ERROR = 'ELCHI_REJECTED: Manzil Elchi ro‘yxatida topilmadi (district_id)';

function queueShipments(scenario: IntegrationScenario): AdminShipment[] {
  if (scenario === 'down') {
    return QUEUE_SEEDS.map((seed, index) => ({
      ...shipment(seed, 900 + index),
      createdAt: ago(9 + index),
      elchiState: 'PENDING' as const,
      queue: { status: 'PENDING' as const, attempts: seed.attempts, lastError: seed.error, lastErrorCode: seed.code, lastAttemptAt: ago(1 + (index % 2)), nextAttemptAt: ahead(2) },
    }));
  }
  const rejected: AdminShipment = {
    ...shipment(QUEUE_SEEDS[0], 900),
    createdAt: ago(12),
    elchiState: 'FAILED' as const,
    elchiError: ELCHI_REJECT_ERROR,
    queue: { status: 'FAILED' as const, attempts: 1, lastError: ELCHI_REJECT_ERROR.replace(/^ELCHI_REJECTED: /, ''), lastErrorCode: '400', lastAttemptAt: ago(0), nextAttemptAt: null },
  };
  if (scenario === 'failed') return [rejected];
  // Backend hozirgi shakli: ro'yxatda navbat maydonlari yo'q — xato faqat buyurtma kartasida (`parcel.state/error`);
  // 5xx/vaqt tugashi bilan navbatda qolgan so'rov xatosi hech qayerda ko'rinmaydi (taklif §1.4).
  if (scenario === 'legacy') return [rejected, { ...shipment(QUEUE_SEEDS[1], 901), createdAt: ago(20), elchiState: 'PENDING' as const }];
  return [];
}

export function mockShipments(scenario: IntegrationScenario): AdminShipment[] {
  if (scenario === 'empty') return [];
  return [
    ...AT_ELCHI_SEEDS.map(shipment),
    ...MORE_AT_ELCHI.map((seed, index) => shipment(seed, 20 + index)),
    ...DELIVERED.map((seed, index) => shipment(seed, 60 + index)),
    ...queueShipments(scenario),
  ];
}

// ── Webhook jurnali ──

interface HookSeed {
  order: string | null;
  raw: string;
  status: string;
  minutes: number;
  occurred: number;
  result: ElchiWebhook['result'];
  from?: string | null;
  to?: string | null;
  detail?: string | null;
  duplicateOf?: number;
  external?: string;
}

const HOOKS: HookSeed[] = [
  { order: '1166', raw: 'on the road', status: 'on_the_road', minutes: 4, occurred: 6, result: 'APPLIED', from: 'HANDED_TO_ELCHI', to: 'IN_TRANSIT' },
  { order: '1056', raw: 'returned_to_market', status: 'returned', minutes: 16, occurred: 16, result: 'NOOP', from: 'RETURNING' },
  { order: '1036', raw: 'returned_to_market', status: 'returned', minutes: 16.2, occurred: 16.2, result: 'NOOP', from: 'RETURNING' },
  { order: '1044', raw: 'returned_to_market', status: 'returned', minutes: 17, occurred: 17, result: 'NOOP', from: 'RETURNING' },
  { order: '1171', raw: 'waiting_customer', status: 'on_the_road', minutes: 39, occurred: 40, result: 'NOOP', from: 'IN_TRANSIT' },
  { order: '1183', raw: 'on the road', status: 'on_the_road', minutes: 53, occurred: 85, result: 'REJECTED', from: 'DELIVERED', to: 'IN_TRANSIT', detail: 'DELIVERED → IN_TRANSIT: faqat oldinga' },
  { order: '1183', raw: 'sold', status: 'sold', minutes: 55, occurred: 55, result: 'APPLIED', from: 'IN_TRANSIT', to: 'DELIVERED' },
  { order: '1157', raw: 'sold', status: 'sold', minutes: 91, occurred: 92, result: 'DUPLICATE', from: 'DELIVERED', duplicateOf: 92 },
  { order: '1157', raw: 'sold', status: 'sold', minutes: 92, occurred: 92, result: 'APPLIED', from: 'IN_TRANSIT', to: 'DELIVERED' },
  { order: '1092', raw: 'cancelled (sent)', status: 'cancelled', minutes: 117, occurred: 119, result: 'APPLIED', from: 'REFUSED', to: 'RETURNING' },
  { order: '1149', raw: 'on the road', status: 'on_the_road', minutes: 141, occurred: 142, result: 'APPLIED', from: 'HANDED_TO_ELCHI', to: 'IN_TRANSIT' },
  { order: '1177', raw: 'on the road', status: 'on_the_road', minutes: 169, occurred: 170, result: 'APPLIED', from: 'HANDED_TO_ELCHI', to: 'IN_TRANSIT' },
  { order: '1081', raw: 'returned_to_market', status: 'returned', minutes: 272, occurred: 272, result: 'NOOP', from: 'RETURNING' },
  { order: '1153', raw: 'received', status: 'received', minutes: 325, occurred: 326, result: 'NOOP', from: 'HANDED_TO_ELCHI', detail: 'holatga ta’siri yo‘q: received (HANDED_TO_ELCHI)' },
  { order: '1144', raw: 'on the road', status: 'on_the_road', minutes: 342, occurred: 343, result: 'APPLIED', from: 'HANDED_TO_ELCHI', to: 'IN_TRANSIT' },
];

function hook(seed: HookSeed, index: number): ElchiWebhook {
  const eventId = `evt_${(seed.duplicateOf ?? seed.minutes).toString().replace('.', '')}_${seed.order ?? 'x'}`;
  const shipmentId = seed.order ? String(880000 + Number(seed.order)) : '880999';
  const external = seed.external ?? (seed.order ? `mp-order:${seed.order}` : 'mp-order:1999');
  return {
    eventId,
    shipmentId,
    sellerOrderId: seed.order ? String(3000 + index) : null,
    status: seed.status,
    occurredAt: ago(seed.occurred),
    processedAt: ago(seed.minutes),
    result: seed.result,
    detail: seed.detail ?? null,
    orderId: seed.order,
    payload: { type: 'shipment.status_changed', status: seed.status, eventId, occurredAt: ago(seed.occurred), shipmentId, externalOrderId: external },
    id: `wh-${index + 1}`,
    rawStatus: seed.raw,
    fromStatus: seed.from ?? null,
    toStatus: seed.to ?? null,
    duplicateOf: seed.duplicateOf !== undefined ? ago(seed.duplicateOf) : null,
    externalOrderId: external,
    responseCode: seed.result === 'UNKNOWN_PARCEL' ? 404 : 201,
  };
}

export function mockWebhooks(scenario: IntegrationScenario): ElchiWebhook[] {
  if (scenario === 'empty') return [];
  const rows = HOOKS.map(hook);
  if (scenario === 'webhooks') {
    rows.unshift(hook({ order: null, raw: 'on the road', status: 'on_the_road', minutes: 1, occurred: 2, result: 'UNKNOWN_PARCEL', external: 'mp-order:1999' }, HOOKS.length));
  }
  return rows;
}

// ── Holat xulosasi ──

export function mockAttention(): AttentionItem[] {
  return [{
    orderId: '1081', kind: 'RETURN_NOT_RECEIVED', productName: THERMOS, since: ago(272), ourStatus: 'RETURNING', elchiStatus: 'returned_to_market', elchiStatusAt: ago(272),
    act: { code: 'QQ-0018', by: 'Otabek N.', at: ago(272) }, eventId: 'evt_272_1081', codAmount: 210_000,
  }];
}

export function mockSummary(scenario: IntegrationScenario): IntegrationSummary {
  if (scenario === 'empty') {
    return {
      api: { state: 'NOT_CONNECTED', errors5m: 0, alertThreshold: 10, downSince: null, checkedAt: null },
      queue: { pending: 0, failed: 0, since: null, failedOrderId: null },
      atElchi: { total: 0, inTransit: 0, returning: 0 },
      finishedToday: { total: 0, delivered: 0, refused: 0 },
      checksToday: { createFailed: 0, unknownParcel: 0, rejected: 0, rejectedOrderId: null, duplicate: 0, duplicateOrderId: null },
      attention: [],
    };
  }
  const down = scenario === 'down';
  return {
    api: { state: down ? 'DOWN' : 'UP', errors5m: down ? 12 : 0, alertThreshold: 10, downSince: down ? ago(3) : null, checkedAt: ago(down ? 0 : 1) },
    queue: { pending: down ? 5 : 0, failed: scenario === 'failed' ? 1 : 0, since: down ? ago(3) : scenario === 'failed' ? ago(0) : null, failedOrderId: scenario === 'failed' ? '1188' : null },
    atElchi: { total: 29, inTransit: 27, returning: 2 },
    finishedToday: { total: 13, delivered: 11, refused: 2 },
    checksToday: { createFailed: scenario === 'failed' ? 1 : 0, unknownParcel: scenario === 'webhooks' ? 1 : 0, rejected: 1, rejectedOrderId: '1183', duplicate: 1, duplicateOrderId: '1157' },
    attention: mockAttention(),
  };
}

// ── Jurnal ──

const TRACKER = 'tracker.example';

/** Yuborish qatori: holat ko'rsatilmasa — yuborildi (SENT, 200). */
function delivery(row: Partial<IntegrationDelivery> & Pick<IntegrationDelivery, 'id' | 'channel' | 'event'> & { minutes: number }): IntegrationDelivery {
  const { minutes, ...rest } = row;
  const postback = row.channel === 'POSTBACK';
  return {
    orderId: null, leadId: null, streamCode: null, sellerName: null,
    recipient: postback ? TRACKER : row.channel === 'CAPI' ? 'Meta piksel' : 'lid telefoni',
    status: 'SENT', attempts: 1, maxAttempts: postback ? 5 : 1, responseCode: 200, error: null, nextAttemptAt: null,
    createdAt: ago(minutes), updatedAt: ago(minutes),
    request: null, attemptLog: null,
    ...rest,
  };
}

export function mockDeliveries(scenario: JournalScenario): IntegrationDelivery[] {
  if (scenario === 'off') return [];
  const retrying = scenario === 'retrying' || scenario === 'errors';
  const rows: IntegrationDelivery[] = [];
  if (retrying) {
    rows.push(delivery({
      id: 'D-1287', channel: 'POSTBACK', event: 'lead', orderId: null, leadId: '1287', streamCode: 'd2h6va', sellerName: 'Sherzod A.', attempts: 2, responseCode: null, error: 'vaqt tugadi', status: 'PENDING', nextAttemptAt: ahead(2), minutes: 0,
      request: { url: `https://${TRACKER}/pb`, method: 'GET', params: { event: 'lead', lead_id: 'L-1287', stream: 'd2h6va', sub1: 'fb-reels-1' } },
      attemptLog: [
        { n: 1, at: ago(1), code: null, state: 'FAILED', error: 'javob yo‘q · vaqt chegarasi' },
        { n: 2, at: ago(0), code: null, state: 'FAILED', error: 'javob yo‘q · vaqt chegarasi' },
        { n: 3, at: ahead(2), code: null, state: 'WAITING', error: null },
        { n: 4, at: ahead(6), code: null, state: 'PLANNED', error: null },
        { n: 5, at: ahead(14), code: null, state: 'PLANNED', error: null },
      ],
    }));
  } else {
    rows.push(delivery({ id: 'D-1287', channel: 'POSTBACK', event: 'lead', leadId: '1287', streamCode: 'd2h6va', sellerName: 'Sherzod A.', attempts: 3, status: 'SENT', minutes: 0 }));
  }
  if (scenario === 'errors') {
    rows.push(delivery({ id: 'D-1289', channel: 'CAPI', event: 'Lead', leadId: '1289', streamCode: 'h2q7vz', sellerName: 'Firdavs O.', responseCode: 400, error: 'token yaroqsiz', status: 'FAILED', minutes: 0 }));
  }
  rows.push(
    delivery({
      id: 'D-1121', channel: 'POSTBACK', event: 'rejected', leadId: '1121', streamCode: 'k7m2qa', sellerName: 'Jasur T.', attempts: 5, responseCode: 500, error: 'Internal Server Error', status: 'FAILED', minutes: 1327,
      request: { url: `https://${TRACKER}/pb`, method: 'GET', params: { event: 'rejected', lead_id: 'L-1121', stream: 'k7m2qa' } },
      attemptLog: [1, 2, 3, 4, 5].map((n) => ({ n, at: ago(1342 - [0, 1, 3, 7, 15][n - 1]), code: 500, state: 'FAILED' as const, error: 'Internal Server Error' })),
    }),
    delivery({ id: 'D-T01', channel: 'POSTBACK', event: 'test', streamCode: 'k7m2qa', sellerName: 'Jasur T.', minutes: 1 }),
    delivery({ id: 'D-S1166', channel: 'SMS', event: 'order_shipped', orderId: '1166', recipient: 'lid telefoni', sellerName: null, minutes: 4 }),
    delivery({ id: 'D-1284', channel: 'POSTBACK', event: 'lead', leadId: '1284', streamCode: 'k7m2qa', sellerName: 'Jasur T.', minutes: 5 }),
    delivery({ id: 'D-C1284', channel: 'CAPI', event: 'Lead', leadId: '1284', streamCode: 'k7m2qa', sellerName: 'Jasur T.', minutes: 5.1 }),
    delivery({ id: 'D-S1262', channel: 'SMS', event: 'order_confirmed', orderId: '1262', minutes: 13 }),
    delivery({ id: 'D-S1232', channel: 'SMS', event: 'order_confirmed', orderId: '1232', minutes: 33 }),
    delivery({ id: 'D-S1276', channel: 'SMS', event: 'order_confirmed', orderId: '1276', minutes: 42 }),
    delivery({ id: 'D-1183', channel: 'POSTBACK', event: 'delivered', orderId: '1183', leadId: '1183', streamCode: 'k7m2qa', sellerName: 'Jasur T.', minutes: 55 }),
    ...Array.from({ length: 6 }, (_, index) => delivery({ id: `D-S${1200 + index}`, channel: 'SMS' as const, event: 'order_confirmed', orderId: String(1200 + index), minutes: 70 + index * 23 })),
  );
  return rows;
}

export function mockChannels(scenario: JournalScenario): IntegrationChannel[] {
  const base = { queued: 0, failed7d: 0, failedOrderId: null, queuedOwner: null, error: null, errorOrderId: null, messages: 0, oldestAt: null, oldestConsumer: null };
  const retrying = scenario === 'retrying' || scenario === 'errors';
  const failed = scenario === 'failed';
  return [
    { ...base, key: 'POSTBACK', state: retrying ? 'RETRYING' : 'OK', last: retrying ? { at: ago(1), event: 'test', orderId: null, code: 200 } : { at: ago(0), event: 'lead', orderId: '1287', code: 200 }, queued: retrying ? 1 : 0, queuedOwner: retrying ? 'Sherzod A.' : null, failed7d: 1, failedOrderId: '1121' },
    { ...base, key: 'CAPI', state: scenario === 'errors' ? 'ERROR' : 'OK', last: { at: ago(5), event: 'Lead', orderId: '1284', code: 200 }, error: scenario === 'errors' ? 'token yaroqsiz' : null, errorOrderId: scenario === 'errors' ? '1289' : null },
    { ...base, key: 'SMS', state: 'OK', last: { at: ago(4), event: 'order_shipped', orderId: '1166', code: 200 } },
    { ...base, key: 'CARD_PAYOUT', state: failed ? 'ERROR' : 'NOT_CONNECTED', last: null, failed7d: failed ? 1 : 0 },
    { ...base, key: 'DLQ', state: failed ? 'HAS_MESSAGES' : 'EMPTY', last: null, messages: failed ? 2 : 0, oldestAt: failed ? ago(33) : null, oldestConsumer: failed ? 'notification' : null },
  ];
}

export function mockCardPayouts(scenario: JournalScenario): CardPayout[] {
  if (scenario !== 'failed') return [];
  return [{ id: 'CP-41', at: ago(10), sellerName: 'Sherzod A.', requestedAt: ago(265), cardMasked: 'Humo ···· 4417', amount: 990_000, requested: 1_000_000, code: 'PROVIDER_DECLINED', error: 'Karta bloklangan', status: 'FAILED' }];
}

export function mockDlq(scenario: JournalScenario): DlqMessage[] {
  if (scenario !== 'failed') return [];
  return [
    { id: 'DLQ-1', at: ago(33), event: 'order.status.changed', orderId: '1166', note: 'Yo‘lda', consumer: 'notification-service', attempts: 5, error: 'SMS shabloni topilmadi' },
    { id: 'DLQ-2', at: ago(26), event: 'call.completed', orderId: '1279', note: '2-urinish', consumer: 'lead-service', attempts: 5, error: 'Lid bloklangan (timeout)' },
  ];
}

// ── Holat (har ssenariy alohida; `resetMockAdminIntegrations` bilan boshlang'ich holat) ──

export interface IntegrationStore {
  shipments: AdminShipment[];
  webhooks: ElchiWebhook[];
  deliveries: IntegrationDelivery[];
  dlq: DlqMessage[];
  /** Taklif §2: webhook natijasi qayta ishlanmagan dublikatlar ham yoziladi (sukut — yoqiq). */
  recordDuplicates: boolean;
}

let stores = new Map<string, IntegrationStore>();

export function integrationStore(scenario: IntegrationScenario, journal: JournalScenario): IntegrationStore {
  const key = `${scenario}|${journal}`;
  const existing = stores.get(key);
  if (existing) return existing;
  const created: IntegrationStore = {
    shipments: mockShipments(scenario),
    webhooks: mockWebhooks(scenario),
    deliveries: mockDeliveries(journal),
    dlq: mockDlq(journal),
    recordDuplicates: scenario !== 'legacy',
  };
  stores.set(key, created);
  return created;
}

export function resetMockAdminIntegrations(): void {
  stores = new Map();
}
